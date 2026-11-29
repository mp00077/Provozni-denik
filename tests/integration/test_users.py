import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from provozni_denik.infrastructure.database.connection import connect
from provozni_denik.services.user_service import UserService
from provozni_denik.services.access_service import AccessService
from provozni_denik.infrastructure.database.repositories import SqliteVisitRepository
from provozni_denik.domain.errors import ValidationError


class UserTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.connection = connect(Path(self.temp.name) / "denik.sqlite3")
        self.users = UserService(self.connection)
        self.users.create("admin", "Správce", "admin", "admin-password-long", initial=True)
        self.users.activate(self.users.authenticate("admin", "admin-password-long"))

    def tearDown(self):
        self.connection.close()
        self.temp.cleanup()

    def test_local_accounts_roles_and_deletion_keep_history(self):
        self.users.create("operator", "Operátor", "operator", "operator-password-long")
        operator = UserService(self.connection)
        operator.activate(operator.authenticate("operator", "operator-password-long"))
        access = AccessService(SqliteVisitRepository(self.connection), operator)
        visit_id = access.arrive("Návštěvník", "S1", "Kontrola")
        with self.assertRaises(ValidationError):
            operator.list_users()
        self.users.remove("operator")
        with self.assertRaises(ValidationError):
            operator.current_actor()
        self.assertEqual(self.connection.execute("SELECT actor FROM audit_events WHERE visit_id=?", (visit_id,)).fetchone()[0], "operator")
        with self.assertRaises(ValidationError):
            self.users.remove("admin")

    def test_auditor_cannot_write_or_create_users(self):
        self.users.create("auditor", "Auditor", "auditor", "auditor-password-long")
        auditor = UserService(self.connection)
        auditor.activate(auditor.authenticate("auditor", "auditor-password-long"))
        access = AccessService(SqliteVisitRepository(self.connection), auditor)
        self.assertEqual(access.list_visits(), [])
        with self.assertRaises(ValidationError):
            access.arrive("Osoba", "S1", "Kontrola")
        with self.assertRaises(ValidationError):
            auditor.create("other", "Jiný", "admin", "other-password-long")

    def test_ad_uses_stored_upn_and_never_a_local_fallback(self):
        self.users.create("novak", "Novák", "operator", auth_provider="ad", directory_upn="Novak@Firma.cz")
        row = self.connection.execute("SELECT * FROM app_users WHERE username='novak'").fetchone()
        self.assertIsNone(row["password_hash"])
        with patch("provozni_denik.infrastructure.identity.active_directory.authenticate_ad", return_value=True) as verify:
            login = self.users.authenticate("novak", "domain-password")
            verify.assert_called_once_with("novak@firma.cz", "domain-password", {})
            self.assertNotIn("password", json.dumps(login))
        with patch("provozni_denik.infrastructure.identity.active_directory.authenticate_ad", return_value=False):
            with self.assertRaises(ValidationError):
                self.users.authenticate("novak", "wrong")
        with patch("provozni_denik.infrastructure.identity.active_directory.authenticate_ad", side_effect=ValidationError("AD nedostupné")):
            with self.assertRaisesRegex(ValidationError, "AD nedostupné"):
                self.users.authenticate("novak", "domain-password")

    def test_audit_failure_rolls_back_account_and_hash_is_not_public(self):
        with patch.object(self.users, "_event", side_effect=RuntimeError("audit failed")):
            with self.assertRaises(RuntimeError):
                self.users.create("other", "Jiný", "operator", "other-password-long")
        self.assertEqual(len(self.users.list_users()), 1)
        text = json.dumps(self.users.list_users())
        self.assertNotIn("scrypt", text)
        with self.assertRaises(sqlite3.IntegrityError):
            with self.connection:
                self.connection.execute("DELETE FROM user_events")

    def test_initial_setup_is_one_time_and_revision_prevents_session_reuse(self):
        with self.assertRaises(ValidationError):
            self.users.create("second", "Druhý", "admin", "second-password-long", initial=True)
        self.users.create("user", "Uživatel", "operator", "operator-password-long")
        token = self.users.authenticate("user", "operator-password-long")
        self.users.remove("user")
        self.users.create("user", "Uživatel", "operator", "operator-password-long")
        with self.assertRaises(ValidationError):
            UserService(self.connection).activate(token)

    def test_login_attempt_limit(self):
        for _ in range(20):
            with self.assertRaises(ValidationError):
                self.users.authenticate("admin", "wrong")
        with self.assertRaisesRegex(ValidationError, "Příliš mnoho"):
            self.users.authenticate("admin", "admin-password-long")

    def test_password_reset_revokes_local_session_but_not_ad_password(self):
        self.users.reset_password("admin", "new-admin-password-long")
        with self.assertRaises(ValidationError):
            self.users.current_actor()
        self.users.activate(self.users.authenticate("admin", "new-admin-password-long"))
        self.users.create("novak", "Novák", "operator", auth_provider="ad", directory_upn="novak@firma.cz")
        with self.assertRaises(ValidationError):
            self.users.reset_password("novak", "new-admin-password-long")
        self.assertIsNone(self.users._get("novak")["password_hash"])
