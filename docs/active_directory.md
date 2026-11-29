# Active Directory on-premis — Python a Node.js

Obě aplikace podporují **interaktivní ověření heslem přes LDAPS** proti
Active Directory Domain Services na vlastním Windows Serveru. Fungují na Windows
i Debianu. Nejde o Entra ID, cloudové přihlášení ani automatické Kerberos/NTLM SSO.
Počítač nemusí být členem domény, ale musí mít DNS a síťový přístup k řadiči.

## Co připravit na řadiči domény

1. Zjistěte skutečný FQDN řadiče, například `dc01.firma.cz`, a UPN uživatelů.
   UPN je například `novak@firma.cz`, nemusí odpovídat e-mailové adrese.
2. Na řadiči zprovozněte LDAPS s platným certifikátem pro jeho FQDN a použitím
   Server Authentication. Certifikát musí mít privátní klíč na řadiči.
3. Z aplikace povolte spojení na řadič **TCP 636**. Řadič ani LDAP nevystavujte
   veřejnému internetu; vzdálený aplikační server připojte privátní sítí nebo VPN.
4. Připravte veřejný kořenový/případné mezilehlé certifikáty vydávající CA v PEM.
   Do aplikace nekopírujte privátní klíč řadiče ani CA.
5. Ověřte správný čas, platnost řetězce a shodu DNS jména s certifikátem.

Postup Microsoftu:
[certifikáty LDAPS](https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/configure-ldap-signing-certificates),
[požadavky na certifikát](https://learn.microsoft.com/en-us/troubleshoot/windows-server/identity/enable-ldap-over-ssl-3rd-certification-authority).

## Konfigurace desktopu Python

Knihovna `ldap3` je v `pyproject.toml`; po aktualizaci instalujte závislosti:

```powershell
python -m pip install -e ".[build]"
```

Zkopírujte `config.example.json` do **`config.json` v kořeni aplikace**, například:

```json
{
  "active_directory": {
    "url": "ldaps://dc01.firma.cz:636",
    "ca_file": "certs/ad-ca.pem"
  }
}
```

Relativní cesta CA se vyhodnocuje od kořene aplikace, ne pracovního adresáře.
Ve zdrojovém spuštění je to kořen projektu; v balíčku adresář instalace.
Na Windows lze použít `C:/Aplikace/ProvozniDenik/certs/ad-ca.pem`,
na Debianu například `/opt/provozni-denik/certs/ad-ca.pem`.

Alternativní proměnné prostředí `AD_LDAP_URL` a `AD_CA_FILE` se použijí,
pokud příslušná hodnota není v JSON. Není-li `ca_file` nastavena, Python použije
systémovou důvěru. Doporučená explicitní cesta usnadňuje provoz na obou systémech.
Po změně konfigurace restartujte aplikaci. Prvního správce vytvořte lokálně.

V **Účet → Správa uživatelů** zvolte ověření **Active Directory (LDAPS)**,
aplikační jméno (např. `novak`), UPN `novak@firma.cz` a roli.
Lokální heslo se pro tento účet nezadává. Potom se odhlaste a přihlaste účtem
`novak` s jeho doménovým heslem.

## Konfigurace webu Node.js

Po aktualizaci z adresáře `web`:

```powershell
npm.cmd ci
npm.cmd run db:migrate
```

Migrace `003_active_directory.sql` zachová dosavadní účty a přidá poskytovatele
ověření, UPN a revizi relace. **Staré relace se zneplatní**, uživatelé se znovu
přihlásí. Pro produkci uživatel poté ručně provede build a restart serveru.

Do `web/.env.local` (nebo systemd EnvironmentFile) přidejte:

```dotenv
AD_LDAP_URL=ldaps://dc01.firma.cz:636
AD_CA_FILE=C:/Aplikace/ProvozniDenik/certs/ad-ca.pem
```

Na Debianu použijte například `AD_CA_FILE=/etc/provozni-denik/ad-ca.pem`.
Soubor musí být čitelný účtem služby; Node.js důvěru Windows nemusí přebírat
stejně jako prohlížeč, proto je explicitní PEM soubor nejpředvídatelnější volba.
Bez `AD_CA_FILE` se použije standardní sada důvěry Node.js.
Pro standalone je CA externí konfigurační soubor; musí existovat i v instalaci.

V menu **Správa uživatelů** vyberte **Active Directory (LDAPS)**, doplňte UPN,
aplikační jméno a roli. AD účty nepřebírejte přes `APP_USERS_JSON`; ten slouží
k prvotnímu založení lokálního správce. Po vytvoření se uživatel přihlásí stejným
webovým formulářem, se svým aplikačním jménem a doménovým heslem.
Web obsluhujte přes HTTPS, aby byl chráněný i úsek prohlížeč → aplikace.

## Chování a omezení

- Podporován je pouze `ldaps://`; nešifrovaný LDAP ani anonymní bind nejsou povoleny.
  Ověřuje se důvěryhodnost certifikátu a jméno serveru. TLS kontrolu nevypínejte.
- Bind probíhá pod **předem registrovaným UPN**. Aplikace nepotřebuje servisní
  účet, neprohledává celý adresář a nedělá žádné změny v AD.
- Uživatel musí existovat v AD i v aplikační evidenci. Členství v doméně samo
  nedává přístup. Role spravuje lokální správce aplikace, ne členství ve skupinách AD.
- Smazání aplikačního účtu nemaže AD uživatele. Založení aplikačního účtu
  nevytváří uživatele v doméně. Stejný UPN nelze v jedné aplikaci registrovat dvakrát.
- Doménové heslo se neukládá ani nehashuje do aplikační DB. Lokální fallback
  pro AD účet neexistuje. Při výpadku AD zůstávají funkční lokální účty.
- Ponechte si alespoň jednoho lokálního správce pro řešení výpadku domény.
  Limity chybných hesel AD platí vedle aplikačního limitu 20 pokusů/15 minut;
  opakované pokusy mohou doménový účet podle politiky AD uzamknout dříve.
- AD se ověřuje při přihlášení. Již vydaná relace trvá nejvýše osm hodin;
  zákaz nebo změna hesla jen v AD nezneplatňuje okamžitě existující aplikační
  relaci. Pro okamžité odebrání přístupu smažte i aplikační účet.
- Správa a zálohy Python SQLite a webové PostgreSQL jsou samostatné; účty ani
  role se mezi nimi automaticky nesynchronizují. Import SQLite do webu převádí
  návštěvy a jejich audit, nikoli účty nebo hesla.

## Ověření na místní síti

Windows:

```powershell
Resolve-DnsName dc01.firma.cz
Test-NetConnection dc01.firma.cz -Port 636
```

Pro kontrolu TLS v Debianu, případně prostředí s OpenSSL:

```sh
openssl s_client -connect dc01.firma.cz:636 -servername dc01.firma.cz -CAfile /etc/provozni-denik/ad-ca.pem -verify_hostname dc01.firma.cz -verify_return_error
```

Otevřený port sám nepotvrzuje funkční LDAPS. Ověřte úspěšné přihlášení známým
účtem, odmítnutí špatného hesla, odmítnutí nedůvěryhodného certifikátu, správnou
roli a zachování lokálního přihlášení při odpojení AD. Konkrétní doména a její
politiky nejsou automatickými testy projektu ověřené.
