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

    def test_plain_ldap_is_rejected(self):
        with self.assertRaises(ValidationError):
            authenticate_ad("novak@firma.cz", "password", {"url": "ldap://dc.firma.cz"})

    def test_validated_tls_no_referrals_and_cleanup(self):
        connection = MagicMock()
        connection.bind.return_value = True
        with patch("ldap3.Tls") as tls, patch("ldap3.Server"), patch("ldap3.Connection", return_value=connection) as factory:
            self.assertTrue(authenticate_ad("novak@firma.cz", "password", {"url": "ldaps://dc.firma.cz:636"}))
            self.assertEqual(tls.call_args.kwargs["validate"], ssl.CERT_REQUIRED)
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
