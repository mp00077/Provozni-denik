# Provozní deník

Webová verze v **Node.js a Next.js** je v adresáři [web](web/README.md).
Obsahuje samostatnou evidenci s PostgreSQL a přihlášením. Obě verze jsou určené
pro vlastní provoz na **Windows nebo Debianu**, včetně místní Active Directory.
Web podporuje i [jednotné přihlášení přes authentik](web/README.md#jednotné-přihlášení-přes-authentik).

Pro web je připraven PowerShell průvodce `web/initialize.ps1` pro konfiguraci
a PostgreSQL a `web/start.ps1 -Mode Development` nebo `-Mode Production` pro start.
Produkční start podle potřeby sám sestaví aplikaci; podrobnosti a dotazy průvodce
popisuje [webový README](web/README.md#powershell-inicializace-a-start-jedním-příkazem).

Základ lokální desktopové aplikace PySide6 pro evidenci přístupů do serverovny.
Podporuje příchody, odchody, opravy s důvodem, auditní historii, hledání,
filtr přítomných osob, export všech záznamů do CSV a konzistentní zálohu SQLite.
Desktop má také přihlášení a **Účet → Správa uživatelů** pro vytvoření/smazání
lokálního či AD účtu a přiřazení role. Správce má všechna práva, operátor zapisuje
a exportuje, auditor čte a exportuje. Zálohu a správu účtů provádí správce.

Rozhraní používá jednotný světlý motiv s tyrkysovými hlavními akcemi, přehledem
přítomných osob a návštěv a přehlednými dialogy. Náhledy s ukázkovými daty jsou
v `docs/images/`; obnovíte je příkazem `python scripts/preview_ui.py`.
Při startu se nejprve zobrazí okno „Načítá se aplikace…“. Bootstrap poté postupně
načte databázi, služby a hlavní okno pomocí lazy importů.
Menu **Nápověda → O aplikaci** zobrazuje autora, datum sestavení, Git tag,
krátký Git commit (celý po najetí myší) a verzi Pythonu použitého při sestavení.
Jméno autora je odkaz na https://mp00077.github.io.

## Vývojové spuštění

Python 3.11 nebo novější. Příkazy spusťte v kořeni projektu ve stejném prostředí:

```shell
python -m venv .venv
```

Aktivace na Windows (PowerShell): `.venv\Scripts\Activate.ps1`.
Na Debianu: `source .venv/bin/activate`.

```shell
python -m pip install -e ".[build]"
python scripts/generate_ui.py
python -m provozni_denik
```

Na Debianu může GUI vyžadovat systémové Qt/XCB knihovny, například
`sudo apt install libxcb-cursor0 libegl1 libxkbcommon-x11-0`.
Při prvním spuštění vytvořte v přihlašovacím dialogu **prvního lokálního správce**
s heslem nejméně na 12 znaků. Žádné výchozí heslo ani automatická administrátorská
práva podle účtu OS se nepoužívají. Poté přidejte další účty přes nabídku **Účet**.
Přihlášení platí osm hodin a lze se odhlásit a přihlásit jiným účtem.

## Správa uživatelů a Active Directory

- **Lokální účet:** správce zadá jméno, roli a heslo s potvrzením. V DB je jen scrypt hash.
- **Active Directory:** správce zvolí tento typ ověření a UPN, například
  `novak@firma.cz`. Účet musí skutečně existovat v on-premis AD. Doménové heslo se
  neukládá; při přihlášení se ověří přes LDAP nebo LDAPS podle URL řadiče. Role je místní oprávnění aplikace.
- Smazání ruší přístup a zachovává původní autory a audit. Vlastní účet ani posledního
  správce nelze smazat. Správa účtů se audituje bez hesel a hashů.
- Účty desktopu a webu jsou nezávislé. Mohou používat stejné AD UPN, ale registrují
  se a dostávají role v každé aplikaci samostatně.

Pro desktop zkopírujte `config.example.json` jako `config.json` ke kořeni aplikace
a nastavte URL řadiče a veřejný CA certifikát. Alternativou jsou proměnné
`AD_LDAP_URL` a `AD_CA_FILE`. Podrobný návod pro obě verze:
[Active Directory on-premis](docs/active_directory.md).

Při nedostupnosti AD přihlašovací okno zobrazí konkrétní typ/kód chyby a zprávu
LDAP klienta či řadiče. Zadané heslo se ve zprávě maskuje.

Pro chyby důvěry LDAPS je doplněn
[postup získání CA certifikátů](docs/active_directory.md#chyba-unable_to_verify_leaf_signature-a-získání-certifikátů).
Členství v doméně nenahrazuje ověření certifikátu řadiče; pro Python lze zadat
veřejný CA řetězec v PEM přes `ca_file`.
Web při `npm run start` a `npm run dev` zapíná systémovou důvěru CA automaticky;
`NODE_USE_SYSTEM_CA=1` není třeba ručně nastavovat.

Pro LDAP bez TLS nastavte `active_directory.url` na `ldap://dc01.firma.cz:389`
(nebo `AD_LDAP_URL`, pokud URL není v JSON). CA certifikát se v tomto režimu
nepoužívá. LDAP přenáší heslo bez ochrany TLS; používejte jej jen v chráněné síti.
Řadič musí nešifrovaný simple bind povolovat. Automatický přechod z LDAPS na LDAP
aplikace neprovádí. Po změně konfigurace ji restartujte.

Zapomenuté **lokální** heslo obnoví správce s přístupem k databázi:

```shell
python scripts/reset_password.py spravce
```

Pro jinou instalaci přidejte `--database "C:/Aplikace/ProvozniDenik/db/denik.sqlite3"`.
Heslo se zadává skrytě. AD heslo se mění v doméně, tímto nástrojem se nenahrazuje.

## Aktualizace desktopu

Před aktualizací zálohujte `db/denik.sqlite3` (ideálně vestavěnou zálohou),
konfiguraci a certifikáty. SQLite se při startu automaticky transakčně převede
z verze 1 na verzi 2; návštěvy a audit zůstávají. Po přechodu ze staré verze
bez přihlášení vytvořte prvního správce. Starší aplikace nové schéma odmítne.

Pro dlouhodobý provoz kopírujte hotový build do stálého instalačního adresáře
mimo `dist`. Build skript čistí svůj výstupní adresář; neuchovávejte v něm jedinou
kopii živé databáze. Při výměně souborů instalace zachovejte `db`, `logs`,
`config.json` a CA certifikáty. Build nadále spouští uživatel ručně.

Generované Python formuláře jsou součástí projektu, ale změny rozhraní se dělají
v `.ui` souborech. Po úpravě formulářů je znovu vygenerujte.

## Ověření

```shell
python -m unittest discover -s tests -v
```

Testy používají dočasnou databázi. GUI testy pracují v režimu `offscreen`.

## Ruční build

```shell
python scripts/build.py
```

Build nejprve volá `pyside6-uic` (a pro případné `.qrc` také `pyside6-rcc`),
potom PyInstaller. Výstup vznikne v `dist/provozní deník/`
(na macOS také balíček `dist/provozní deník.app`).
Git tag (např. `v0.1.0`) je volitelný; bez tagu build pokračuje bez verze z Gitu.
Windows EXE obsahuje ikonu, autora Miroslav Pospíšil, popis souboru
„provozní deník serverovny“ a verzi podle Git tagu. Podrobnosti: [build](docs/build.md).
Windows, macOS a Linux se sestavují každý na svém systému. Build není automaticky
spouštěn při startu aplikace ani při testech.

## Data a současné hranice

Databáze je v `db/denik.sqlite3` v kořenovém adresáři aplikace:

- Windows a Linux: adresář `db` vedle spustitelného souboru.
- macOS: adresář `db` vedle balíčku `.app`.
- Spuštění ze zdrojů: adresář `db` v kořeni projektu.

Technické logy se ukládají do sousedního adresáře `logs`. Aplikace potřebuje
právo zápisu v tomto umístění. Cesty nezávisejí na pracovním adresáři.
Starší databáze v profilu uživatele se automaticky nepřesouvá ani nemaže.

Databáze obsahuje UTC časy; okna je zobrazují v časovém pásmu počítače.
Při zápisu příchodu i odchodu lze upravit datum a čas, předvyplněné aktuálním
okamžikem při otevření dialogu. Odchod nesmí předcházet příchodu. Audit ukládá
zvolený čas návštěvy a samostatně skutečný okamžik zápisu. Změna nevyžaduje
migraci databáze.
Operátor je přihlášený aplikační účet. Šifrování SQLite, centrální server desktopu,
automatická retence ani PDF export nejsou implementované.
SQLite soubor je určen pro lokální používání, nikoli společnou síťovou složku.
Export CSV obsahuje všechny návštěvy, nikoli aktuální filtr ani auditní historii;
úplnou evidenci včetně auditu obsahuje záloha databáze.

Jde o technický základ, nikoli potvrzení souladu s právními požadavky.
Podrobnosti: [architektura](docs/architecture.md), [datový model](docs/data_model.md),
[bezpečnostní požadavky](docs/security_requirements.md), [build](docs/build.md).
