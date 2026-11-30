"""Explicitní UPN bind přes LDAP nebo LDAPS; žádné ukládání hesel."""
import os
import ssl
from pathlib import Path
from urllib.parse import urlparse
from provozni_denik.domain.errors import ValidationError


def authenticate_ad(upn: str, password: str, settings: dict | None = None) -> bool:
    if not password or len(password) > 1024:
        return False
    settings = settings or {}
    url = settings.get("url") or os.environ.get("AD_LDAP_URL", "")
    ca_file = settings.get("ca_file") or os.environ.get("AD_CA_FILE") or None
    if ca_file and not Path(ca_file).is_absolute():
        from provozni_denik.core.paths import application_directory
        ca_file = application_directory() / ca_file
    parsed = urlparse(url)
    if (parsed.scheme not in ("ldap", "ldaps") or not parsed.hostname or parsed.username or parsed.password
            or parsed.path not in ("", "/") or parsed.query or parsed.fragment):
        raise ValidationError("Active Directory vyžaduje URL ldaps://dc.firma.cz:636 nebo ldap://dc.firma.cz:389.")
    try:
        import ldap3
        secure = parsed.scheme == "ldaps"
        tls = ldap3.Tls(validate=ssl.CERT_REQUIRED, ca_certs_file=str(Path(ca_file).resolve()) if ca_file else None, sni=parsed.hostname) if secure else None
        server = ldap3.Server(parsed.hostname, port=parsed.port or (636 if secure else 389), use_ssl=secure,
                              tls=tls, connect_timeout=5, get_info=ldap3.NONE)
        connection = ldap3.Connection(server, user=upn, password=password,
                                      authentication=ldap3.SIMPLE, auto_referrals=False,
                                      receive_timeout=8, raise_exceptions=False)
        try:
            if connection.bind():
                return True
            if connection.result.get("result") == 49:
                return False
            raise ValidationError("Ověření AD není dostupné. Kontaktujte správce.")
        finally:
            connection.unbind()
    except ValidationError:
        raise
    except Exception:
        raise ValidationError("Ověření AD není dostupné. Zkontrolujte spojení, zásady řadiče a u LDAPS důvěryhodnost certifikátu.") from None
