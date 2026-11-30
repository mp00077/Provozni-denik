import ssl
import unittest
from unittest.mock import patch, MagicMock
from provozni_denik.infrastructure.identity.active_directory import authenticate_ad
from provozni_denik.domain.errors import ValidationError


class ActiveDirectoryTests(unittest.TestCase):
    def setUp(self):
        self.environment = patch.dict("os.environ", {"AD_CA_FILE": ""})
        self.environment.start()
        self.addCleanup(self.environment.stop)

    def test_empty_password_never_creates_connection(self):
        with patch("ldap3.Connection") as connection:
            self.assertFalse(authenticate_ad("novak@firma.cz", "", {"url": "ldaps://dc.firma.cz:636"}))
            connection.assert_not_called()

    def test_plain_ldap_has_no_tls_and_ignores_ca(self):
        connection = MagicMock()
        connection.bind.return_value = True
        for url, port in (("ldap://dc.firma.cz", 389), ("ldap://dc.firma.cz:1389", 1389)):
            with self.subTest(url=url), patch("ldap3.Tls") as tls, patch("ldap3.Server") as server, patch("ldap3.Connection", return_value=connection) as factory:
                self.assertTrue(authenticate_ad("novak@firma.cz", "password", {"url": url, "ca_file": "missing.pem"}))
                tls.assert_not_called()
                self.assertFalse(server.call_args.kwargs["use_ssl"])
                self.assertEqual(server.call_args.kwargs["port"], port)
                self.assertIsNone(server.call_args.kwargs["tls"])
                self.assertFalse(factory.call_args.kwargs["auto_referrals"])
                connection.start_tls.assert_not_called()
        self.assertEqual(connection.unbind.call_count, 2)

    def test_unsupported_url_is_rejected(self):
        for url in ("https://dc.firma.cz", "ldap://user:password@dc.firma.cz", "ldap://dc.firma.cz/search"):
            with self.subTest(url=url), self.assertRaises(ValidationError):
                authenticate_ad("novak@firma.cz", "password", {"url": url})

    def test_validated_tls_no_referrals_and_cleanup(self):
        connection = MagicMock()
        connection.bind.return_value = True
        with patch("ldap3.Tls") as tls, patch("ldap3.Server") as server, patch("ldap3.Connection", return_value=connection) as factory:
            self.assertTrue(authenticate_ad("novak@firma.cz", "password", {"url": "ldaps://dc.firma.cz:636"}))
            self.assertEqual(tls.call_args.kwargs["validate"], ssl.CERT_REQUIRED)
            self.assertTrue(server.call_args.kwargs["use_ssl"])
            self.assertEqual(server.call_args.kwargs["port"], 636)
            self.assertFalse(factory.call_args.kwargs["auto_referrals"])
            connection.unbind.assert_called_once()

    def test_bad_credentials_and_transport_error_are_sanitized(self):
        connection = MagicMock()
        connection.bind.return_value = False
        connection.result = {"result": 49}
        with patch("ldap3.Connection", return_value=connection):
            self.assertFalse(authenticate_ad("novak@firma.cz", "password", {"url": "ldaps://dc.firma.cz"}))
        with patch("ldap3.Connection", side_effect=RuntimeError("secret-password")):
            with self.assertRaises(ValidationError) as caught:
                authenticate_ad("novak@firma.cz", "password", {"url": "ldaps://dc.firma.cz"})
            self.assertNotIn("secret-password", str(caught.exception))

    def test_ldap_result_includes_diagnostic_and_preserves_original_error(self):
        connection = MagicMock()
        connection.bind.return_value = False
        connection.result = {"result": 8, "description": "strongerAuthRequired",
                             "message": "Signing required; password=top-secret"}
        connection.unbind.side_effect = RuntimeError("cleanup failed")
        with patch("ldap3.Connection", return_value=connection):
            with self.assertRaises(ValidationError) as caught:
                authenticate_ad("novak@firma.cz", "top-secret", {"url": "ldap://dc.firma.cz"})
        message = str(caught.exception)
        self.assertIn("LDAP 8 strongerAuthRequired", message)
        self.assertIn("Signing required", message)
        self.assertNotIn("top-secret", message)
        self.assertNotIn("cleanup failed", message)

    def test_transport_details_are_visible_but_password_is_redacted(self):
        with patch("ldap3.Connection", side_effect=OSError("connection refused: top-secret")):
            with self.assertRaises(ValidationError) as caught:
                authenticate_ad("novak@firma.cz", "top-secret", {"url": "ldap://dc.firma.cz"})
        self.assertIn("OSError: connection refused", str(caught.exception))
        self.assertIn("dc.firma.cz", str(caught.exception))
        self.assertNotIn("top-secret", str(caught.exception))
