import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import time
from datetime import datetime, timezone
from provozni_denik.domain.errors import ValidationError

ROLES = ("admin", "operator", "auditor")


def password_hash(password: str) -> str:
    if not isinstance(password, str) or not 12 <= len(password) <= 1024:
        raise ValidationError("Heslo musí mít 12–1024 znaků.")
    salt = secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=64).hex()
    return f"scrypt:{salt}:{digest}"


def verify_password(password: str, encoded: str) -> bool:
    if not password or len(password) > 1024:
        return False
    try:
        scheme, salt, digest = encoded.split(":")
        if scheme != "scrypt" or len(salt) != 32 or len(digest) != 128:
            return False
        actual = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=64).hex()
        return hmac.compare_digest(actual, digest)
    except (ValueError, TypeError):
        return False


def public(user):
    return {key: user[key] for key in ("username", "name", "role", "auth_provider", "directory_upn", "created_at")}


class UserService:
    def __init__(self, connection, ad_settings=None):
        self.connection = connection
        self.ad_settings = ad_settings or {}
        self.session = None

    def has_users(self):
        return self.connection.execute("SELECT 1 FROM app_users LIMIT 1").fetchone() is not None

    def _get(self, username):
        row = self.connection.execute("SELECT * FROM app_users WHERE username=?", (username,)).fetchone()
        return dict(row) if row else None

    def current(self):
        if not self.session or self.session.get("expires_at", 0) <= time.time():
            raise ValidationError("Přihlaste se prosím.")
        user = self._get(self.session["username"])
        if not user or user["session_revision"] != self.session["session_revision"]:
            self.session = None
            raise ValidationError("Platnost přihlášení skončila. Přihlaste se znovu.")
        return public(user)

    def activate(self, authenticated):
        user = self._get(authenticated["username"])
        if not user or user["session_revision"] != authenticated["session_revision"]:
            raise ValidationError("Účet byl během přihlášení změněn.")
        self.session = {"username": user["username"], "session_revision": user["session_revision"], "expires_at": time.time() + 8 * 3600}

    def require_roles(self, roles=ROLES):
        user = self.current()
        if user["role"] not in roles:
            raise ValidationError("K této operaci nemáte oprávnění.")
        return user

    def current_actor(self):
        return self.current()["username"]

    def list_users(self):
        self.require_roles(("admin",))
        return [public(dict(row)) for row in self.connection.execute("SELECT * FROM app_users ORDER BY username")]

    def _event(self, username, actor, kind, details):
        self.connection.execute("INSERT INTO user_events(username,actor,event_type,occurred_at,details) VALUES(?,?,?,?,?)",
                                (username, actor, kind, datetime.now(timezone.utc).isoformat(), json.dumps(details, ensure_ascii=False)))

    def create(self, username, name, role, password="", auth_provider="local", directory_upn="", initial=False):
        actor = "initial-setup" if initial else self.require_roles(("admin",))["username"]
        username, name = username.strip(), name.strip() or username.strip()
        if not re.fullmatch(r"[\w.@-]{1,100}", username) or len(name) > 150 or role not in ROLES:
            raise ValidationError("Neplatné uživatelské jméno, zobrazované jméno nebo role.")
        if auth_provider not in ("local", "ad"):
            raise ValidationError("Neplatný způsob ověření.")
        upn = directory_upn.strip().lower() if auth_provider == "ad" else None
        if auth_provider == "ad" and (not re.fullmatch(r"[^@\s\x00]+@[^@\s\x00]+", upn) or len(upn) > 254):
            raise ValidationError("Zadejte AD UPN, například novak@firma.cz.")
        hashed = password_hash(password) if auth_provider == "local" else None
        try:
            with self.connection:
                self.connection.execute("BEGIN IMMEDIATE")
                if initial and (self.has_users() or role != "admin" or auth_provider != "local"):
                    raise ValidationError("Prvního správce již nelze vytvořit tímto způsobem.")
                self.connection.execute("INSERT INTO app_users VALUES(?,?,?,?,?,?,?,?)",
                    (username, name, role, auth_provider, upn, hashed, secrets.token_hex(16), datetime.now(timezone.utc).isoformat()))
                self._event(username, actor, "created", {"name": name, "role": role, "auth_provider": auth_provider, "directory_upn": upn})
        except sqlite3.IntegrityError:
            raise ValidationError("Uživatelské jméno nebo AD UPN již existuje.") from None

    def remove(self, username):
        actor = self.require_roles(("admin",))["username"]
        if username == actor:
            raise ValidationError("Nemůžete smazat vlastní přihlášený účet.")
        with self.connection:
            self.connection.execute("BEGIN IMMEDIATE")
            user = self._get(username)
            if not user:
                raise ValidationError("Uživatel nebyl nalezen.")
            if user["role"] == "admin" and self.connection.execute("SELECT COUNT(*) FROM app_users WHERE role='admin'").fetchone()[0] <= 1:
                raise ValidationError("Posledního správce nelze smazat.")
            self.connection.execute("DELETE FROM app_users WHERE username=?", (username,))
            self._event(username, actor, "deleted", public(user))

    def authenticate(self, username, password):
        if not isinstance(username, str) or len(username) > 100 or not isinstance(password, str) or len(password) > 1024:
            raise ValidationError("Nesprávné jméno nebo heslo.")
        now = time.time()
        with self.connection:
            self.connection.execute("INSERT INTO auth_attempts VALUES(?,1,?) ON CONFLICT(username) DO UPDATE SET attempts=CASE WHEN resets_at<? THEN 1 ELSE attempts+1 END, resets_at=CASE WHEN resets_at<? THEN ? ELSE resets_at END",
                                    (username, now + 900, now, now, now + 900))
        if self.connection.execute("SELECT attempts FROM auth_attempts WHERE username=?", (username,)).fetchone()[0] > 20:
            raise ValidationError("Příliš mnoho pokusů. Zkuste přihlášení za 15 minut.")
        user = self._get(username)
        if user and user["auth_provider"] == "ad":
            from provozni_denik.infrastructure.identity.active_directory import authenticate_ad
            valid = authenticate_ad(user["directory_upn"], password, self.ad_settings)
        else:
            valid = verify_password(password, user["password_hash"] if user else "scrypt:" + "0" * 32 + ":" + "0" * 128)
        if not user or not valid:
            raise ValidationError("Nesprávné jméno nebo heslo.")
        return {"username": user["username"], "session_revision": user["session_revision"]}

    def reset_password(self, username, password):
        """Obnova správcem serveru z CLI s přístupem k souboru DB."""
        hashed = password_hash(password)
        with self.connection:
            result = self.connection.execute("UPDATE app_users SET password_hash=?,session_revision=? WHERE username=? AND auth_provider='local'",
                                             (hashed, secrets.token_hex(16), username))
            if result.rowcount != 1:
                raise ValidationError("Lokální účet nebyl nalezen. AD heslo změňte v doméně.")
            self._event(username, "server-admin", "password_reset", {})
