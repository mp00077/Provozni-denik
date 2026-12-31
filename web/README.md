# Provozní deník — webová aplikace

Samostatná webová verze v **Node.js, Next.js App Router, Reactu a PostgreSQL**.
Zdrojový kód je JavaScript/JSX. Python a PySide6 nejsou pro web potřeba;
desktopová verze v nadřazeném adresáři zůstává nezávislá.

Návod popisuje instalaci závislostí, spuštění ve Windows, provoz na Debianu
a samostatný server na Windows nebo Debianu. Produkční build lze spustit ručně
nebo přes PowerShell start skript, který jej provede jen při potřebné aktualizaci.

## Obsah

- [Funkce](#funkce)
- [Požadavky a závislosti](#požadavky-a-závislosti)
- [PowerShell: inicializace a start jedním příkazem](#powershell-inicializace-a-start-jedním-příkazem)
- [Windows: instalace a první spuštění](#windows-instalace-a-první-spuštění)
- [Konfigurace a účty](#konfigurace-a-účty)
- [Správa uživatelů v aplikaci](#správa-uživatelů-v-aplikaci)
- [Active Directory on-premis](#active-directory-on-premis)
- [Windows: alternativa s Dockerem](#windows-alternativa-s-dockerem)
- [Build a produkční spuštění](#build-a-produkční-spuštění)
- [Veřejná IP a název serveru ve Windows](#veřejná-ip-a-název-serveru-ve-windows)
- [Debian: instalace a služba](#debian-instalace-a-služba)
- [Import desktopových dat](#import-desktopových-dat)
- [Zálohování a obnova](#zálohování-a-obnova)
- [Testy a údržba](#testy-a-údržba)
- [Řešení problémů](#řešení-problémů)
- [Struktura a omezení](#struktura-a-omezení)

## PowerShell: inicializace a start jedním příkazem

Skripty jsou v adresáři **`web`** a podporují Windows PowerShell **5.1** i
PowerShell **7**. Cesty si odvozují od umístění skriptu, takže je lze zavolat
i z jiného pracovního adresáře. Instalujte **Node.js 24 LTS** a otevřete nový
terminál. PostgreSQL server ani Docker se neinstalují prostřednictvím npm.

### První inicializace

V adresáři `web` spusťte:

```powershell
.\initialize.ps1
```

Pokud Windows blokuje spuštění staženého skriptu, lze pro tento jediný proces použít:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\initialize.ps1
```

Průvodce u každého dotazu vysvětlí potřebnou hodnotu. Nabízí tři způsoby PostgreSQL:

1. **Existující databáze** – zadáte server, port, databázi, aplikační účet a heslo.
   Účet musí mít práva pro migrace. Průvodce ověří spojení a aplikuje migrace.
2. **Nová role a databáze na běžícím PostgreSQL** – PostgreSQL musí být již
   nainstalovaný a spuštěný. Zadáte také správce, typicky `postgres`, s právy
   vytvářet role a databáze. Jeho heslo se neukládá. Vytvoří se nová role bez
   superuser práv a databáze vlastněná touto rolí. Pokud role nebo databáze již
   existuje, operace se zastaví a použijte režim 1; hesla a vlastnictví se nemění.
   Pokud založení databáze selže po vytvoření role, role může zůstat vytvořená;
   správce dokončí přípravu databáze a dále použije režim 1.
3. **Nový PostgreSQL v Dockeru** – vyžaduje spuštěný Docker Desktop s Linux
   kontejnery nebo Docker Engine a Compose s podporou `up --wait`. Skript spustí
   dodanou konfiguraci PostgreSQL 17, vyčká na připravenost a vytvoří schéma.
   Použije účet a databázi `denik`, adresu `127.0.0.1:5432` a data
   `web/db/postgres`. Port 5432 musí být volný. Již inicializovaná data se
   nepřepisují; použijte režim 1 s jejich skutečnými přihlašovacími údaji.

Dále zadáte port a naslouchací adresu Node.js, `APP_ORIGIN` (přesnou URL v
prohlížeči), jméno a heslo prvního lokálního správce a volitelně URL AD a CA soubor.
Hesla se zadávají skrytě a předávají pomocnému procesu přes standardní vstup.
Heslo správce se ukládá jen jako scrypt hash; `SESSION_SECRET` se generuje náhodně.
Výsledkem je **`web/.env.local`**, provedené migrace a založený první správce.
Docker potřebuje v konfiguraci také své databázové heslo. Pro hodnoty přímo
zapisované do dotenv nepoužívejte apostrofy ani nové řádky; hesla nativní DB jsou
v URL zakódována. Konfiguraci ani zálohy nezveřejňujte a omezte jejich čtení
na účet správce a služby.

Existující `.env.local` průvodce přepíše až po zadání **ANO** a vytvoří zálohu
`.env.local.backup-…`. Nový `SESSION_SECRET` odhlásí staré relace. Pokud je databáze
již inicializovaná, původní účty a hesla zůstanou zachované; zadání nového správce
je nepřepíše. Při chybě spojení zůstane konfigurace uložená pro opravu; její
existence sama nepotvrzuje úspěšné dokončení inicializace. Průvodce nespouští
web ani produkční build a neinstaluje HTTPS proxy či Windows službu.

### Vývojové a produkční spuštění

```powershell
# Vývoj: průběžná kompilace, bez produkčního buildu
.\start.ps1 -Mode Development

# Produkce: sestaví pouze chybějící nebo neaktuální build
.\start.ps1 -Mode Production

# Vynucený produkční build
.\start.ps1 -Mode Production -ForceBuild

# Bez parametru zobrazí výběr prostředí
.\start.ps1
```

Start skript zkontroluje verzi Node.js, podle potřeby provede `npm ci --include=dev`, spustí
Docker databázi, pokud ji zvolil průvodce, a provede dosud neprovedené migrace.
Existující nativní či vzdálený PostgreSQL musí být již spuštěný. Před aktualizací
produkce proto zálohujte databázi a zastavte předchozí web; migrace mohou změnit
schéma. Při chybě instalace, databáze nebo buildu se server nespustí.

Při již ručně nastavené konfiguraci není nutné opakovat inicializaci. Pro dodaný
Docker doplňte `WEB_DATABASE_MODE=docker`, pro nativní/vzdálený PostgreSQL ponechte
`existing` nebo proměnnou vynechte. Instalují se i vývojové závislosti potřebné
pro sestavení, rovněž když prostředí nastavuje `NODE_ENV=production`.

V produkci se otiskem obsahu porovnávají zdroje, statické soubory, build skripty,
konfigurace `.env*`, `package.json`/lock, verze Node.js, platforma a Git commit/tag.
Zohledňují se i `NEXT_PUBLIC_*` z prostředí. Chybějící build nebo změna vstupů
vyvolá `npm run build`; po úspěchu se uloží `.next/denik-build.sha256`.
První spuštění skriptu provede kontrolovaný build i po předchozím ručním sestavení,
protože ruční build nemá tento otisk. README a testy samy nový build nevyvolávají.
Neúspěšný build se neoznačí jako aktuální. Změny zdrojů během buildu způsobí
zastavení startu a vyžadují jeho opakování. Souběžně nespouštějte více start/build
procesů stejného projektu.

Oba režimy automaticky používají systémové CA a respektují `PORT` a `HOSTNAME`
z `.env.local`. Vývojový režim vyžaduje odpovídající HTTP `APP_ORIGIN`; produkce
používá Secure cookies a má být dostupná přes HTTPS proxy s odpovídající veřejnou
URL. Při změně režimu upravte `APP_ORIGIN`, pokud se adresa mění. Skript ji sám
nepřepisuje. Terminál zůstává otevřený do ukončení **Ctrl+C**; PostgreSQL se
nezastavuje. Příkazy `npm run dev`, `npm run build` a `npm run start` zůstávají
dostupné pro ruční použití. Systemd služba nadále očekává předem připravený build.

Na Debianu s nainstalovaným PowerShell 7 lze použít
`pwsh ./initialize.ps1` a `pwsh ./start.ps1 -Mode Production`; jinak platí ruční
postup níže.

## Funkce

- Individuální účty a role správce, operátora a auditora, ověřované na serveru.
- Správa uživatelů pro správce: založení a smazání účtu v databázi.
- Příchody, odchody, serverovna, účel návštěvy a případný doprovod.
- Opravy s povinným důvodem, audit původních/nových hodnot a autora změny.
- Atomický zápis návštěvy a auditu; ochrana duplicitních otevřených návštěv.
- Přehled přítomných osob, hledání, filtrování a obnova každých 30 sekund.
- CSV export všech návštěv a konzistentní JSON záloha evidence pro správce.
- Responzivní české rozhraní, lazy dialogy, výchozí serverovna v prohlížeči.
- O aplikaci: autor s odkazem, datum sestavení, Git tag, commit a verze Node.js.

Data jsou společná pro všechny stanice a uložená na serveru v PostgreSQL.
Prohlížeč neukládá databázi ani hesla. Časy se zobrazují v **Europe/Prague**.

## Požadavky a závislosti

### Systémové instalace

| Součást                 | Verze / použití                                              |
| ----------------------- | ------------------------------------------------------------ |
| Node.js                 | Doporučeno **24 LTS**, podporováno 22.19+ v řadě 22 nebo 24+ |
| npm                     | Součást standardní instalace Node.js                         |
| PostgreSQL              | **17 nebo novější**, lokální nebo vzdálený server            |
| Prohlížeč               | Aktuální Edge, Chrome, Firefox nebo Safari                   |
| Git                     | Volitelný při stažení ZIP; slouží k aktualizacím a metadatům |
| Docker Desktop / Engine | Volitelná alternativa instalace PostgreSQL                   |

Node.js a PostgreSQL jsou dvě samostatné instalace. `npm ci` **nenainstaluje
PostgreSQL server**. Docker nepotřebujete, pokud databázi nainstalujete přímo
nebo použijete vzdálenou službu.

Oficiální stažení: [Node.js](https://nodejs.org/en/download),
[PostgreSQL Windows](https://www.postgresql.org/download/windows/),
[Git Windows](https://git-scm.com/downloads/win),
[Docker Desktop Windows](https://docs.docker.com/desktop/setup/install/windows-install/).

### Balíčky projektu

`npm ci` instaluje verze podle přiloženého `package-lock.json`:

| Balíček                  | Úloha                                   |
| ------------------------ | --------------------------------------- |
| `next`                   | Server, routing a produkční sestavení   |
| `react`, `react-dom`     | Uživatelské rozhraní                    |
| `pg`                     | PostgreSQL klient a pool spojení        |
| `@electric-sql/pglite`   | PostgreSQL engine pro automatické testy |
| `playwright`             | Prohlížečové testy                      |
| `typescript`, `@types/*` | Kontrola JS/JSX a podklady pro editor   |
| `prettier`               | Jednotné formátování kódu               |

Před buildem nevynechávejte vývojové závislosti. Prohlížeč Playwrightu se
instaluje zvlášť až při potřebě prohlížečových testů. Next.js a React
neinstalujte globálně.

Pro Active Directory se navíc instaluje balíček **`ldapts`**. Je součástí
`package-lock.json`, takže stačí standardní `npm ci`; pro lokální účty nemusíte
konfiguraci AD vyplňovat. Server potřebuje síťový přístup k databázi a případně
místnímu řadiči domény.

## Windows: instalace a první spuštění

Postup používá **PowerShell** a PostgreSQL nainstalovaný přímo ve Windows.
Pro místní vývoj nejsou nutné IIS ani Docker.

### 1. Node.js a npm

1. Z [oficiální stránky](https://nodejs.org/en/download) stáhněte instalátor
   Node.js **24 LTS** pro Windows a architekturu počítače, obvykle x64.
   Případně winget install OpenJS.NodeJS.LTS
2. Ponechte instalaci npm a přidání do `PATH`.
3. Po instalaci znovu otevřete terminál, případně i editor.
4. Ověřte:

```powershell
node --version
npm.cmd --version
```

První příkaz má vypsat například `v24.x.x`, druhý verzi npm. Ve Windows návodech
používáme `npm.cmd`, aby nevadila případná blokace `npm.ps1` zásadami PowerShellu.
Není nutné měnit Execution Policy.

### 2. PostgreSQL

1. Otevřete [PostgreSQL Windows installers](https://www.postgresql.org/download/windows/)
   a zvolte instalátor EDB pro PostgreSQL 17 nebo novější.
2. Nainstalujte server a příkazové nástroje. pgAdmin je volitelný grafický správce.
3. Poznamenejte si heslo správce `postgres`, port (výchozí `5432`) a cestu instalace.
4. PostgreSQL nechte běžet jako službu Windows.

Příklady používají `C:\Program Files\PostgreSQL\17`. U jiné verze cestu upravte:

```powershell
& 'C:\Program Files\PostgreSQL\17\bin\psql.exe' --version
Get-Service -Name '*postgres*'
Test-NetConnection 127.0.0.1 -Port 5432
```

Služba má mít stav `Running`, test portu `TcpTestSucceeded: True`.
Databázový server nemusí být dostupný z internetu.

### 3. Databáze a databázový účet

Připojte se jako správce. Heslo zadáte do výzvy, není součástí příkazu:

```powershell
& 'C:\Program Files\PostgreSQL\17\bin\psql.exe' -h 127.0.0.1 -p 5432 -U postgres -d postgres -W
```

V konzoli `psql` spusťte:

```sql
CREATE ROLE denik LOGIN;
\password denik
CREATE DATABASE denik OWNER denik;
\q
```

Po `\password denik` zadejte nové silné heslo a potvrďte je. Toto heslo použijete
v `DATABASE_URL`. Pokud databáze či účet existují, nevytvářejte je znovu;
použijte jejich platné údaje.

**Databázový účet `denik` není přihlášení operátora do webu.** Webové účty se
nastavují samostatně v `APP_USERS_JSON`.

### 4. Zdrojové kódy a npm závislosti

Stáhněte repozitář přes Git nebo ZIP a přejděte do jeho složky `web`:

```powershell
Set-Location -LiteralPath 'C:\Users\mp\Documents\GitHub\Provozní deník\web'
Test-Path -LiteralPath package.json
npm.cmd ci
```

Cestu upravte podle svého umístění. `Test-Path` musí vrátit `True`.
Instalace vytvoří `node_modules` a potřebuje přístup k `https://registry.npmjs.org`.
Pythonové `venv`, `pip`, `pyside6-uic` ani desktopový `scripts/build.py` web nepoužívá.

### 5. Konfigurace, tajemství a účet správce

Pokud `.env.local` ještě nemáte:

```powershell
Copy-Item -LiteralPath .env.example -Destination .env.local
notepad .env.local
```

Při aktualizaci existující konfiguraci nepřepisujte ukázkou.
Hodnoty doplňte podle [Konfigurace a účty](#konfigurace-a-účty).
Tajemství podpisu relací vygenerujte:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Celý výsledek vložte do `SESSION_SECRET`. Hash hesla správce vytvořte:

```powershell
npm.cmd run user:hash
```

Zadejte nejméně 12 znaků a Enter. Heslo se během psaní nezobrazuje.
Celý výsledek `scrypt:...:...` vložte do `passwordHash` účtu.
Nevkládejte původní heslo ani doslovné výpustky.

### 6. Ověření spojení a migrace

```powershell
& 'C:\Program Files\PostgreSQL\17\bin\psql.exe' -h 127.0.0.1 -p 5432 -U denik -d denik -W -c 'SELECT current_database(), current_user;'
npm.cmd run db:migrate
```

Migrace vytvoří `visits`, `audit_events`, `auth_attempts`, `schema_migrations`
a tabulky účtů `app_users`, `user_initialization`, `user_events`.
Výstup například `Migrace: 001_initial.sql` oznámí úspěšně aplikovanou migraci.
Opakované spuštění již hotové migrace přeskočí. Migrace nemění desktopovou SQLite
a nespouštějí se automaticky při otevření stránky.

### 7. Spuštění a první návštěva

```powershell
npm.cmd run dev
```

Terminál ponechte otevřený a otevřete [http://localhost:3000](http://localhost:3000).
Přihlaste se jménem z `APP_USERS_JSON` a původním heslem, ze kterého vznikl hash.
Při prvním otevření Next.js chvíli připravuje stránku.

1. Přes **Zapsat příchod** přidejte návštěvu s osobou, serverovnou a účelem.
2. Vyberte řádek, otevřete **Historie** a ověřte autora záznamu.
3. Zapište odchod a ověřte stav **Uzavřeno**.
4. Opravy provádějte přes **Opravit** s uvedením důvodu.

`Ctrl+C` server ukončí, data v PostgreSQL zůstanou. Příště stačí běžící databáze
a `npm.cmd run dev`. Vývojový server standardně poslouchá jen na místním rozhraní.

## Konfigurace a účty

### Soubor prostředí

Konfigurace musí být přesně **`web/.env.local`**, vedle `package.json`, v UTF-8.
Ověřte, že Poznámkový blok nepřidal `.txt`. Soubor se nevkládá do Gitu.

Next.js načítá `.env.local` pro vývoj a běžný start; CLI migrace/importu jej
načítají přes Node `--env-file-if-exists`. U standalone/systemd používá tento
návod explicitní serverový EnvironmentFile.

```dotenv
DATABASE_URL=postgresql://denik:VLOZTE_DATABAZOVE_HESLO@127.0.0.1:5432/denik
APP_ORIGIN=http://localhost:3000
SESSION_SECRET=VLOZTE_CELY_VYGENEROVANY_NAHODNY_RETEZEC
APP_USERS_JSON=[{"username":"spravce","name":"Správce","role":"admin","passwordHash":"VLOZTE_CELY_VYGENEROVANY_HASH"}]
```

Všechny hodnoty `VLOZTE_...` nahraďte skutečnými. Neexistuje společné výchozí
heslo. Pro nativní PostgreSQL bez Dockeru nepotřebujete `POSTGRES_PASSWORD`.

| Proměnná            | Význam                                                                    |
| ------------------- | ------------------------------------------------------------------------- |
| `DATABASE_URL`      | Databázový host, port, uživatel, heslo a název databáze                   |
| `APP_ORIGIN`        | Přesný origin webu včetně schématu a případného portu                     |
| `SESSION_SECRET`    | Náhodné tajemství alespoň 32 znaků; použijte uvedený generátor            |
| `APP_USERS_JSON`    | Počáteční účty pro jednorázový převod do databáze; musí obsahovat správce |
| `POSTGRES_PASSWORD` | Pouze inicializační heslo PostgreSQL v Compose                            |
| `PORT`              | Volitelný port serveru; jeho změna nenahrazuje změnu originu              |

JSON pište pro jednoduchost na **jeden řádek** s běžnými uvozovkami.
Hashe používají dvojtečky, aby se při načítání `.env` neexpandovaly přes znak `$`.

### Role a další účty

| Role       | Čtení, historie, CSV | Příchod, odchod, oprava | JSON záloha |
| ---------- | -------------------- | ----------------------- | ----------- |
| `admin`    | Ano                  | Ano                     | Ano         |
| `operator` | Ano                  | Ano                     | Ne          |
| `auditor`  | Ano                  | Ne                      | Ne          |

Příklad struktury, v němž nahraďte zástupné hashe celými výsledky generátoru:

```json
[
  { "username": "spravce", "name": "Správce", "role": "admin", "passwordHash": "scrypt:...:..." },
  {
    "username": "novak",
    "name": "Jan Novák",
    "role": "operator",
    "passwordHash": "scrypt:...:..."
  },
  { "username": "auditor", "name": "Auditor", "role": "auditor", "passwordHash": "scrypt:...:..." }
]
```

`username` musí být jedinečné, nejvýše 100 znaků; povolena jsou písmena, číslice,
`_`, `.`, `@` a `-`. Volitelné `name` je zobrazované jméno do 150 znaků.
Audit používá stabilní `username`. Každý operátor má mít vlastní účet.

`APP_USERS_JSON` je nyní **jen počáteční konfigurace**. Při prvním přihlášení
se účty jednorázově zkopírují do PostgreSQL. Musí obsahovat alespoň jednoho správce.
Příznak inicializace je v databázi: smazaný účet se při restartu neobnoví.
Po převzetí lze `APP_USERS_JSON` z prostředí odstranit; pozdější změny JSON již
účty nemění. Nové účty vytvářejte přes **Správa uživatelů**.
Změna hesla v DB zneplatní jeho relace, změna `SESSION_SECRET` všech účtů.
Jinak relace platí osm hodin.

### Hesla v URL a origin

Speciální znaky databázového hesla, například `@`, `:`, `/`, `#`, `?` a `%`,
musí být v URL percent-encoded: heslo `A@B` se zapíše jako `A%40B`.
Samotné heslo v PostgreSQL se tím nemění.

`http://localhost:3000` a `http://127.0.0.1:3000` jsou různé originy.
Při změně portu, domény nebo síťové IP upravte `APP_ORIGIN` a server restartujte.
Konfigurace patří jen na server; nepoužívejte prefix `NEXT_PUBLIC_`.

## Správa uživatelů v aplikaci

### Aktualizace již fungující instalace

Po aktualizaci zdrojů z adresáře `web` proveďte:

```powershell
npm.cmd run db:migrate
```

Tím se doplní `002_users.sql` a `003_active_directory.sql`. Dosavadní návštěvy,
audit a lokální účty se nemažou. Migrace 003 zneplatní staré relace; přihlaste se znovu.
Dosavadní `APP_USERS_JSON` ponechte do prvního úspěšného přihlášení; účty se
převezmou se stejnými jmény, rolemi a hashi. Převod může spustit také existující
platná relace. V produkci následně ručně proveďte nový build a restart serveru;
na vlastním serveru restartujte službu.

### Vytvoření a smazání

1. Přihlaste se správcem a v menu otevřete **Správa uživatelů**.
2. Zadejte jedinečné uživatelské jméno, případně zobrazované jméno, roli,
   heslo nejméně na 12 znaků a jeho potvrzení.
3. Zvolte **Vytvořit uživatele**. Účet funguje okamžitě, bez restartu.
4. Pro odebrání zvolte u účtu **Smazat** a **Potvrdit smazání**.

API nevrací hesla ani hashe. Operátor ani auditor tuto nabídku nemají a jejich
přímé požadavky server odmítá. Smazání ruší přístup i staré relace při dalším
serverovém požadavku. Historické návštěvy a jejich původní autoři zůstanou.
Vlastní přihlášený účet ani posledního správce nelze smazat.

Založení a smazání se eviduje v `user_events` bez hesel a hashů. JSON snapshot
evidence nezahrnuje účty ani jejich audit; úplný PostgreSQL dump je zahrnuje.

### Zapomenuté heslo

Správce serveru s přístupem k databázi a konfiguraci může z `web` spustit:

```powershell
npm.cmd run user:reset-password -- spravce
```

Nové heslo zadejte do skryté výzvy. Změna ruší staré relace a nevyžaduje restart.
Nástroj používejte v důvěryhodném serverovém prostředí; není veřejným webovým API.
Na Debianu použijte stejný příkaz s `npm`.

## Jednotné přihlášení přes authentik

### Vytvoření aplikace a poskytovatele

1. Přihlaste se do **Admin interface → Applications → Applications → Create with Provider**.
   Jako název zadejte například **Provozní deník** a jako slug `denik`.
2. Vyberte **OAuth2/OpenID Provider**, typ klienta **Confidential** a autorizační
   tok s implicitním souhlasem, pokud mají již přihlášení uživatelé projít bez dotazu.
   Zkopírujte vygenerované **Client ID** a **Client Secret** pro konfiguraci serveru.
3. V **Redirect URIs** zvolte **Strict** a zadejte přesně
   `https://denik.firma.cz/api/authentik/callback`. Nahraďte doménu skutečnou
   veřejnou HTTPS adresou deníku. Vyberte **Signing Key**, povolte rozsah
   `openid` a v **Subject mode** ponechte stabilní identifikátor uživatele.
4. Dokončete průvodce a v **Policy / Group / User Bindings** aplikace přiřaďte
   oprávněnou skupinu nebo uživatele. V detailu poskytovatele otevřete odkaz
   **OpenID Configuration** a z JSON zkopírujte přesnou hodnotu `issuer`
   do `AUTHENTIK_ISSUER`. [Dokumentace poskytovatele](https://docs.goauthentik.io/add-secure-apps/providers/oauth2)

### Kde získat sub konkrétního uživatele

1. V authentiku otevřete **Admin interface → Applications → Providers** a klikněte
   na název **poskytovatele deníku**. V náhledu dat uživatele (**Preview**) vyberte
   účet osoby, kterou chcete propojit. Před kopírováním ověřte vybraného uživatele,
   protože výchozí náhled může zobrazovat přihlášeného správce.
2. Ve výsledném JSON najděte položku **`sub`**. Zkopírujte celou hodnotu mezi
   uvozovkami včetně případných pomlček. Její formát závisí na **Subject mode**.
3. Pokud vaše verze rozhraní nenabízí výběr uživatele, použijte ve stejném
   prohlížeči přihlášeném jako správce API své instance. V
   `/api/v3/providers/oauth2/` najděte poskytovatele podle jména a opište jeho
   číselné `pk`. V `/api/v3/core/users/?username=novak` ověřte hledaný účet
   a opište jeho číselné `pk`. Pro poskytovatele s `pk=12` a uživatele s
   `pk=34` otevřete následující adresu a nahraďte hostitele i obě čísla.

   ```text
   https://auth.firma.cz/api/v3/providers/oauth2/12/preview_user/?for_user=34
   ```

   Z odpovědi vezměte **`preview.sub`**. Parametr `for_user` ponechte vyplněný,
   jinak API vrátí náhled účtu přihlášeného správce. Správce potřebuje oprávnění
   zobrazit poskytovatele a náhled zvoleného uživatele.
   [Implementace náhledu v authentiku](https://github.com/goauthentik/authentik/blob/main/authentik/providers/oauth2/api/providers.py)

4. V deníku otevřete **Správa uživatelů**, vyberte nebo vytvořte místní účet
   a ověřte jeho roli. Například pro výsledek `{"preview":{"sub":"abc123"}}`
   zapište u účtu `novak` do pole **authentik sub** hodnotu `abc123` a klikněte na
   **Uložit propojení**. Vymazáním pole a uložením vazbu zrušíte. Změna platí okamžitě
   a ukončí dosavadní relace tohoto účtu.

### Konfigurace a ověření přihlášení

Do `web/.env.local` nebo prostředí služby doplňte hodnoty ze svého poskytovatele.

```dotenv
APP_ORIGIN=https://denik.firma.cz
AUTHENTIK_ISSUER=https://auth.firma.cz/application/o/denik/
AUTHENTIK_CLIENT_ID=denik
AUTHENTIK_CLIENT_SECRET=SEM_VLOZTE_TAJNY_KLIC
```

Issuer zkopírujte přesně včetně koncového lomítka. Při první migraci 004 ponechte
původní `AUTHENTIK_USERS_JSON` dostupné procesu migrace. Ověřte převedené vazby
ve Správě uživatelů a poté můžete proměnnou odstranit.
Po aktualizaci kódu spusťte `.\start.ps1 -Mode Production`.
Pro kontrolu otevřete soukromé okno, přihlaste se v něm do authentiku jako
propojený uživatel a ve stejném okně otevřete veřejnou adresu deníku. Ověřte
jméno a roli v deníku. Při odmítnutí přístupu porovnejte `preview.sub` s hodnotou u účtu.
Při **Redirect URI error** otevřete deník na `/?sso=manual`, přihlaste se jako správce
a zkopírujte **Redirect URI** ze Správy uživatelů do **Applications → Providers →
poskytovatel deníku → Edit → Redirect URIs** v režimu **Strict**. Pokud pole ukazuje
interní adresu nebo HTTP, nastavte `APP_ORIGIN` na veřejnou HTTPS adresu deníku
včetně případného nestandardního portu a restartujte web. Registrovaná URI musí
přesně odpovídat hodnotě parametru `redirect_uri` požadavku, včetně cesty a koncového lomítka.

Při otevření webu se deník jednou pokusí využít aktivní relaci authentiku
bez zadávání hesla. Vyžaduje-li authentik přihlášení, MFA nebo souhlas, pokračujte
tlačítkem na formuláři. Adresa `/?sso=manual` přeskočí automatické přesměrování.
Odhlášení ukončí relaci deníku, relace authentiku zůstane aktivní. Relace deníku
platí nejvýše osm hodin, odebrání přístupu pouze v authentiku ji ihned nezruší.
Bez `AUTHENTIK_ISSUER` zůstane SSO vypnuté. Desktop používá původní přihlášení.

## Active Directory on-premis

Účty mohou používat lokální heslo nebo ověření proti **Active Directory Domain
Services na Windows Serveru on-premis**. Podporováno je přihlášení heslem přes
LDAP nebo LDAPS, nikoli automatické Windows SSO nebo Entra ID. Na Debianu platí stejný
postup a server musí mít privátní síťový přístup k řadiči.

1. Na řadiči připravte LDAPS s důvěryhodným certifikátem pro jeho FQDN.
2. Do `.env.local` či EnvironmentFile nastavte:

```dotenv
AD_LDAP_URL=ldaps://dc01.firma.cz:636
AD_CA_FILE=C:/Aplikace/ProvozniDenik/certs/ad-ca.pem
```

Na Debianu použijte například `/etc/provozni-denik/ad-ca.pem`. Jde o veřejný
CA certifikát v PEM, nikoli privátní klíč řadiče. Soubor musí číst účet Node služby.
Po změně konfigurace restartujte server.

Pro připojení bez TLS použijte `AD_LDAP_URL=ldap://dc01.firma.cz:389`.
`AD_CA_FILE` se pro LDAP ignoruje. Heslo se přenáší bez ochrany TLS; tento režim
používejte jen v chráněné síti. Řadič musí nešifrovaný simple bind povolovat.
Nedochází k automatickému přechodu z LDAPS na LDAP. Po změně restartujte server.

3. Ve **Správě uživatelů** vyberte ověření **Active Directory (LDAP / LDAPS)**,
   aplikační jméno, roli a UPN existujícího doménového uživatele, například
   `novak@firma.cz`. Doménové heslo se při založení nezadává ani neukládá.
4. Uživatel se přihlásí běžným formulářem aplikačním jménem a svým AD heslem.

Role je aplikační oprávnění; nepřebírá se automaticky ze skupin AD. Smazání
v aplikaci nemaže doménový účet. Při nedostupnosti AD není povolen lokální
fallback pro AD účet, ale samostatný lokální správce se přihlásit může.
Lokální reset hesla na AD účty neplatí; hesla měňte v doméně.

Zákaz účtu pouze v AD nemusí ihned zrušit již vydanou osmihodinovou relaci.
Pro okamžité odebrání přístupu smažte i aplikační účet. Podrobná dokumentace:
[Active Directory](../docs/active_directory.md).

Při nedostupnosti AD přihlašovací formulář zobrazí konkrétní typ/kód chyby
spojení, TLS či LDAP a diagnostickou zprávu. Zadané heslo se maskuje.

**`UNABLE_TO_VERIFY_LEAF_SIGNATURE`:** Node.js nedokáže ověřit řetězec
certifikátu řadiče. Členství serveru v doméně samo nestačí. `npm run start`,
`npm run dev` i dodaná systemd služba automaticky používají systémové CA
přepínačem `--use-system-ca`. `NODE_USE_SYSTEM_CA=1` není nutné zadávat.
Pro důvěru Windows odstraňte `AD_CA_FILE` z `.env.local` i prostředí.
Pokud CA v systémové důvěře není
nebo chybí řetězec, nastavte `AD_CA_FILE` na PEM soubor kořenové a mezilehlých CA.
Podrobný [návod k exportu certifikátů a ověření řetězce](../docs/active_directory.md#chyba-unable_to_verify_leaf_signature-a-získání-certifikátů)
popisuje obě varianty. Změna důvěry vyžaduje restart, nikoli nový build.

## Windows: alternativa s Dockerem

Docker **nahrazuje nativní instalaci PostgreSQL**, nikoli Node.js.
Nepouštějte zároveň jiný PostgreSQL na stejném portu `5432`.

1. Nainstalujte [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/)
   podle požadavků pro Windows a WSL 2. Případné zapnutí WSL a restart systému
   proveďte podle jeho průvodce.
2. Spusťte Docker Desktop, zvolte Linux containers a počkejte na běžící engine.
3. Ověřte `docker version` a `docker compose version`.
4. Připravte `.env.local`, účty a tajemství jako výše. Databázové hodnoty musí odpovídat:

```dotenv
POSTGRES_PASSWORD=VLOZTE_DATABAZOVE_HESLO
DATABASE_URL=postgresql://denik:VLOZTE_DATABAZOVE_HESLO@127.0.0.1:5432/denik
```

Heslo v URL případně zakódujte. Potom z `web`:

```powershell
docker compose --env-file .env.local -f deploy/compose.yaml up -d
docker compose --env-file .env.local -f deploy/compose.yaml ps
docker compose --env-file .env.local -f deploy/compose.yaml logs --tail 50 database
```

Počkejte na připravenou databázi (`healthy`), potom:

```powershell
npm.cmd run db:migrate
npm.cmd run dev
```

Compose vytvoří databázi i uživatele `denik`; `CREATE ROLE` a `CREATE DATABASE`
z nativního postupu zde neprovádějte. Port je vystaven jen na `127.0.0.1`.
Data se ukládají do **`web/db/postgres`** a restart kontejneru je nemaže.

Změna `POSTGRES_PASSWORD` po prvním vytvoření úložiště **nezmění heslo existující
databáze**. To změňte přes PostgreSQL a upravte také `DATABASE_URL`.
Pozastavení a opětovné spuštění:

```powershell
docker compose --env-file .env.local -f deploy/compose.yaml stop
docker compose --env-file .env.local -f deploy/compose.yaml start
```

Compose spouští pouze databázi, Next.js běží zvlášť přes npm.

## Datum a čas návštěvy

Při zápisu příchodu i odchodu je k dispozici upravitelné pole data a času,
předvyplněné aktuálním okamžikem při otevření formuláře. Zadává se v místním
časovém pásmu prohlížeče, do databáze se převádí na UTC. Přehled návštěv používá
pásmo Europe/Prague. Odchod před příchodem server odmítne bez změny záznamu.
Audit zachovává zadané časy návštěvy i samostatný skutečný okamžik zápisu.
Migrace databáze není potřeba.

## Build a produkční spuštění

| Režim      | Příkaz                       | Význam                                                |
| ---------- | ---------------------------- | ----------------------------------------------------- |
| Vývoj      | `npm run dev`                | Průběžná kompilace a načítání změn                    |
| Build      | `npm run build`              | Ruční příprava produkčních souborů do `.next`         |
| Produkce   | `npm run start`              | Spuštění již sestavené aplikace                       |
| Standalone | `npm run prepare:standalone` | Doplnění souborů pro samostatný Node server po buildu |

Build nejprve automaticky spustí `prebuild` s metadaty autora, data, tagu,
commitu a Node.js. Tag je volitelný a libovolného formátu. Databáze nemusí být
dostupná při samotném buildu, ale musí při přihlášení a práci s evidencí.

Windows, z adresáře `web`:

```powershell
npm.cmd ci
npm.cmd run db:migrate
npm.cmd run build
npm.cmd run start
```

Terminál ponechte otevřený. Změny zdrojů vyžadují nový build a restart.
Pythonový build a jeho čištění `dist` tento web neobsluhují.

Produkce nastavuje **Secure cookies**. Pro spolehlivé přihlášení ji provozujte
přes **HTTPS**, obvykle prostřednictvím reverzní proxy (IIS, nginx apod.).
Pro místní HTTP vývoj použijte `npm.cmd run dev`. Proxy musí přepisovat
`X-Real-IP`, aby správně fungoval přihlašovací limit.

`npm run start` automaticky doplní statické soubory a metadata do standalone
adresáře, načte `web/.env.local` a spustí `.next/standalone/server.js`.
Výchozí adresa je `127.0.0.1:3000`. Build tento příkaz neprovádí.
Nepoužívejte `next start`, protože projekt používá `output: 'standalone'`.
Pro změnu adresy a portu nastavte v `.env.local` (nebo prostředí služby):

```dotenv
HOSTNAME=127.0.0.1
PORT=3000
```

Pro další stanice nastavte veřejný HTTPS `APP_ORIGIN`, proxy a firewall.
PostgreSQL nemusíte klientům vystavovat. Projekt zatím nemá instalátor Windows
služby ani hotovou konfiguraci IIS.

Jiný vývojový port: změňte `APP_ORIGIN=http://localhost:3001` a spusťte:

```powershell
npm.cmd run dev -- --port 3001
```

Přepínač portu origin automaticky nezmění.

## Veřejná IP a název serveru ve Windows

Níže jsou ukázkové adresy: veřejná IP **203.0.113.10**, vnitřní IP serveru
**192.168.1.20**, veřejný název **denik.example.cz** a název počítače **SERVER01**.
Nahraďte je skutečnými hodnotami. Příklad IP 203.0.113.10 je dokumentační,
není určený ke skutečnému připojení.

### 1. DNS a síť

- V DNS své domény vytvořte záznam **A** pro `denik.example.cz` na veřejnou IP.
  Záznam AAAA přidávejte jen tehdy, pokud skutečně poskytujete funkční IPv6.
- Je-li Windows server za routerem, přesměrujte veřejné TCP **80 a 443**
  na stejné porty jeho vnitřní IP. Té nastavte rezervaci DHCP nebo pevnou adresu.
- Je-li IP přímo na serveru, NAT není potřeba. U CGNAT samotné přesměrování
  na domácím routeru nestačí: potřebujete dosažitelnou veřejnou adresu
  nebo infrastrukturu zajišťující příchozí spojení.
- Název z příkazu `hostname` automaticky nevytváří veřejné DNS.
  Krátký `SERVER01` funguje jen tam, kde jej klientská síť umí přeložit.
  Pro internet použijte plný DNS název.

```powershell
hostname
Resolve-DnsName denik.example.cz
```

### 2. Produkční Node server jen na místním rozhraní

V `.env.local` nastavte kanonickou adresu:

```dotenv
APP_ORIGIN=https://denik.example.cz
```

V adresáři `web` proveďte migrace a ruční build, potom spusťte server:

```powershell
npm.cmd run db:migrate
npm.cmd run build
npm.cmd run start
```

Terminál nechte běžet. Port `3000` ani PostgreSQL `5432` neotevírejte do internetu.
Zvenku se bude přistupovat přes HTTPS proxy. Produkční přihlašovací cookies
jsou Secure; veřejné HTTP na samotném Node serveru proto není vhodný postup.

### 3. HTTPS proxy Caddy ve Windows

Jednoduchá možnost bez IIS je [Caddy](https://caddyserver.com/download).
Stáhněte Windows verzi pro architekturu serveru, uložte ji například jako
`C:\Tools\Caddy\caddy.exe` a ověřte:

```powershell
& 'C:\Tools\Caddy\caddy.exe' version
```

V projektu je připravený **`deploy/Caddyfile`**:

```caddyfile
denik.example.cz {
    reverse_proxy 127.0.0.1:3000 {
        header_up X-Real-IP {remote_host}
    }
}
```

Doménu nahraďte vlastní. Caddy přepíše IP hlavičku a předává provoz místnímu
Node serveru. Při správném veřejném DNS a dosažitelných portech automaticky
spravuje HTTPS certifikát pro doménu a přesměrování z HTTP.
Porty nesmí současně zabírat jiná proxy nebo IIS.

Z dalšího PowerShellu v adresáři `web`:

```powershell
& 'C:\Tools\Caddy\caddy.exe' validate --config .\deploy\Caddyfile --adapter caddyfile
& 'C:\Tools\Caddy\caddy.exe' run --config .\deploy\Caddyfile --adapter caddyfile
```

Ve firewallu serveru povolte v administrátorském PowerShellu:

```powershell
New-NetFirewallRule -DisplayName 'Provozni denik HTTPS proxy' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 80,443
```

Stejné porty musí povolit také router či firewall poskytovatele. Node a Caddy
pro tento ruční postup potřebují oba běžet. Pro nepřetržitý provoz je spusťte
pod řízenými Windows službami s automatickým startem; samotné zavřené okno
PowerShellu proces neudržuje. Instalátor Windows služeb projekt zatím neobsahuje.

### 4. Přístup přímo přes veřejnou IP

Doporučená adresa pro přihlášení je `https://denik.example.cz`.
Pro pohodlný vstup přes HTTP IP lze do Caddyfile doplnit:

```caddyfile
http://203.0.113.10 {
    redir https://denik.example.cz{uri} permanent
}
```

Při otevření `http://203.0.113.10` se klient přesměruje na doménu s HTTPS.
`APP_ORIGIN` zůstane doménový. Přístup na **HTTPS IP** je jiný případ: certifikát
pro doménu s IP nesouhlasí a HTTP přesměrování tuto TLS chybu nevyřeší.

Pokud požadujete přihlašování přímo na `https://203.0.113.10`, potřebujete
certifikát zahrnující tuto IP v SAN a důvěryhodný pro klienty. Proxy pak může
mít například následující alternativní blok s vaším certifikátem a klíčem:

```caddyfile
https://203.0.113.10 {
    tls C:/certs/server.crt C:/certs/server.key
    reverse_proxy 127.0.0.1:3000 {
        header_up X-Real-IP {remote_host}
    }
}
```

V tom případě nastavte `APP_ORIGIN=https://203.0.113.10` a server restartujte.
Aplikace má jeden kanonický origin; IP a doménu nepoužívejte jako dvě nezávislé
přihlašovací adresy. Ostatní názvy přesměrujte na zvolenou adresu.

### 5. Interní jméno serveru a ověření

Pro LAN můžete zřídit interní DNS, například `server01.firma.example`, směřující
na vnitřní IP. Klienti jej musí umět přeložit a důvěřovat jeho TLS certifikátu.
Pro nepublikované interní názvy použijte interní CA, případně Caddy `tls internal`
s distribucí jeho kořenového certifikátu podle pravidel organizace.
Pouhé přejmenování Windows počítače tyto kroky nenahrazuje.

Pro stejnou veřejnou doménu uvnitř sítě lze použít split DNS na vnitřní IP
nebo NAT loopback. Stále se přihlašujete stejným doménovým originem.

Ověřte z jiného počítače, pro veřejný přístup také z jiné sítě:

```powershell
Resolve-DnsName denik.example.cz
Test-NetConnection denik.example.cz -Port 443
```

V prohlížeči otevřete `https://denik.example.cz`, ověřte důvěryhodný certifikát,
přihlášení, příchod a historii. Při chybě „nepovolený původ“ porovnejte přesnou
URL s `APP_ORIGIN`, včetně případného nestandardního portu.

Podklady: [Caddy HTTPS](https://caddyserver.com/docs/quick-starts/https),
[Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy),
[Windows firewall](https://learn.microsoft.com/en-us/powershell/module/netsecurity/new-netfirewallrule).

## Debian: instalace a služba

### 1. Systém a Node.js

```sh
sudo apt update
sudo apt install -y git ca-certificates xz-utils postgresql postgresql-client nginx nano
```

Ověřte PostgreSQL 17+. Případně použijte
[oficiální PostgreSQL repozitář](https://www.postgresql.org/download/linux/debian/).
Node.js 24 nainstalujte podle [oficiálního návodu](https://nodejs.org/en/download)
pro architekturu serveru tak, aby byl dostupný i systémové službě.
Výchozí apt balíček některých Debianů může být starší než minimum projektu.

```sh
node --version
npm --version
command -v node
psql --version
```

Npm závislosti instalujte jako vlastník projektu, nikoli `sudo npm ci`.

### 2. Databáze a systémový účet

```sh
sudo systemctl enable --now postgresql
sudo -u postgres psql
```

V `psql`:

```sql
CREATE ROLE denik LOGIN;
\password denik
CREATE DATABASE denik OWNER denik;
\q
```

Systémový účet služby je oddělený od databázového uživatele:

```sh
sudo useradd --system --user-group --home-dir /opt/provozni-denik --shell /usr/sbin/nologin denik
sudo mkdir -p /opt/provozni-denik
sudo chown denik:denik /opt/provozni-denik
```

Repozitář umístěte do `/opt/provozni-denik`, aby existoval
`/opt/provozni-denik/web/package.json`. Nahraďte zástupnou URL skutečnou:

```sh
sudo -u denik git clone URL_VASEHO_REPOZITARE /opt/provozni-denik
cd /opt/provozni-denik/web
sudo -u denik npm ci
sudo -u denik cp .env.example .env.local
sudo -u denik nano .env.local
```

Nastavte databázi, účty, tajemství a HTTPS origin. Hash i tajemství vytvoříte
stejnými příkazy jako ve Windows, pouze `npm` místo `npm.cmd`.

### 3. Migrace a ruční sestavení

```sh
sudo -u denik npm run db:migrate
sudo -u denik npm run build
sudo -u denik npm run prepare:standalone
```

Poslední příkaz doplní veřejné soubory, statické soubory a metadata do
`.next/standalone`; používá se až po úspěšném buildu.

### 4. systemd

```sh
sudo install -m 600 -o root -g root .env.local /etc/provozni-denik.env
sudo cp deploy/provozni-denik.service /etc/systemd/system/provozni-denik.service
sudo systemctl edit --full provozni-denik.service
```

Zkontrolujte pracovní adresář, účet, EnvironmentFile a `ExecStart`. Vzor používá
`/usr/bin/node`; skutečnou cestu zjistěte přes `command -v node` a případně upravte.

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now provozni-denik
sudo systemctl status provozni-denik
sudo journalctl -u provozni-denik -n 100 --no-pager
```

Služba používá produkci, `HOSTNAME=127.0.0.1`, `PORT=3000` a nezávisí na terminálu.
Při změně prostředí synchronizujte konfiguraci CLI i služby a službu restartujte.

### 5. nginx a HTTPS

```sh
sudo cp deploy/nginx.conf /etc/nginx/sites-available/provozni-denik
sudo nano /etc/nginx/sites-available/provozni-denik
```

Změňte `server_name` na vlastní doménu s DNS směřujícím na server.
Při prvním nastavení aktivujte konfiguraci:

```sh
sudo ln -s /etc/nginx/sites-available/provozni-denik /etc/nginx/sites-enabled/provozni-denik
sudo nginx -t
sudo systemctl reload nginx
```

Existující symlink podruhé nevytvářejte. Vzor zatím poskytuje HTTP.
Pro veřejnou doménu lze doplnit certifikát například:

```sh
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d denik.example.cz
```

Doménu nahraďte skutečnou, nastavte přesměrování na HTTPS a ověřte `APP_ORIGIN`.
Pro interní doménu použijte interní CA podle pravidel organizace. Další proxy
před nginx vyžaduje konfiguraci důvěryhodných adres pro správnou IP klienta.

## Import desktopových dat

Nejprve připravte prázdnou PostgreSQL a proveďte migrace. Potom z `web`:

```powershell
npm.cmd run db:import-sqlite -- '..\db\denik.sqlite3'
```

Debian:

```sh
npm run db:import-sqlite -- ../db/denik.sqlite3
```

Lze zadat jinou absolutní cestu; cestu s mezerami uzavřete do uvozovek.
`node:sqlite` může na některých verzích Node vypsat experimental warning;
ten sám o sobě není chybou importu.

Zdroj se otevírá jen pro čtení konzistentního snapshotu. Zachovají se ID, časy,
operátoři a celý audit. Cíl se během importu uzamkne; neprázdný cíl či nepodporované
schéma se odmítne. Při chybě se transakce vrátí zpět.

Před přechodem zálohujte a zastavte desktopové zápisy. Import není synchronizace
a desktop se sám nepřepne na PostgreSQL. Webové účty vytvořte zvlášť.

## Zálohování a obnova

### Export z webu

- CSV obsahuje všechny návštěvy, ne jen filtr, ale neobsahuje audit.
- JSON záloha správce obsahuje návštěvy i audit z jedné read-only transakce.
- JSON nezahrnuje účty ani konfiguraci a zatím nemá obnovu přes web.
- Úplný PostgreSQL dump zahrnuje účty, jejich hashe, AD mapování i audit správy
  uživatelů. Chraňte jej jako citlivá data; certifikáty a prostředí zálohujte zvlášť.

### Úplná databázová záloha

Použijte `pg_dump` s vlastním formátem archivu. Verzi nástroje volte pro server
nebo podle jejich kompatibility. Windows, příklad PostgreSQL 17:

```powershell
New-Item -ItemType Directory -Force -Path backups
& 'C:\Program Files\PostgreSQL\17\bin\pg_dump.exe' -h 127.0.0.1 -U denik -d denik -W -Fc -f '.\backups\denik.dump'
```

Debian:

```sh
mkdir -p backups
pg_dump -h 127.0.0.1 -U denik -d denik -W -Fc -f backups/denik.dump
```

`-f` místo přesměrování chrání binární archiv před změnou kódování PowerShellem.
Pro běžný provoz volte datované soubory a kopie mimo server. Zvlášť uchovejte
chráněnou konfiguraci účtů a prostředí.

Obnovu ověřujte **do samostatné prázdné databáze**, například `denik_obnova`,
nejprve vytvořené s vlastníkem `denik`:

```powershell
& 'C:\Program Files\PostgreSQL\17\bin\pg_restore.exe' -h 127.0.0.1 -U denik -d denik_obnova -W --no-owner --exit-on-error '.\backups\denik.dump'
```

Na Debianu použijte `pg_restore` se stejnými přepínači. Dump zahrnuje stav migrací;
tabulky před obnovou nevytvářejte ručně. Externí databáze může poskytovat snapshoty/PITR.

## Testy a údržba

Po `npm ci` tyto kontroly nepotřebují běžící PostgreSQL ani provozní účty:

```powershell
npm.cmd test
npm.cmd run check
npm.cmd run format:check
```

Na Debianu použijte `npm` místo `npm.cmd`.

- `test`: evidence, transakce, audit, API, role, přihlášení, migrace a import
  nad dočasným PostgreSQL enginem PGlite.
- `check`: kontrola syntaxe JS/JSX, nikoli plné přísné typování.
- `format:check`: kontrola stylu; `npm run format` zdroje přeformátuje.

Prohlížečové ověření:

```powershell
npx.cmd playwright install chromium
npm.cmd run test:ui
```

Alternativně použijte již instalovaný Edge; cestu případně upravte:

```powershell
$env:PLAYWRIGHT_EXECUTABLE_PATH = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
npm.cmd run test:ui
Remove-Item Env:PLAYWRIGHT_EXECUTABLE_PATH
```

Test spustí dev server na portu `3117` s ukázkovým API a uloží náhledy do
`web/docs/images`. Jiný `next dev` stejného projektu předtím ukončete.
Neprovádí produkční build ani zápisy do provozní databáze. Nenahrazuje ověření
konkrétního cílového PostgreSQL serveru.

### Aktualizace aplikace

1. Zálohujte databázi a konfiguraci.
2. Při koordinovaném nasazení zastavte web, PostgreSQL nechte běžet.
3. Aktualizujte zdroje, například `git pull`.
4. V `web` proveďte `npm ci` a `npm run db:migrate`.
5. Ve vývoji opět `npm run dev`.
6. V produkci ručně `npm run build`, potom `npm run start`. Při provozu přes
   systemd spusťte po buildu `npm run prepare:standalone` a restartujte službu.
7. Ověřte přihlášení, evidenci a zápis s auditem.

Vlastní `.env.local` a EnvironmentFile nepřepisujte ukázkou. Migrace koordinujte s nasazením, neprovádějte je při každém HTTP požadavku.
Pro změny závislostí slouží `npm install` a verzování `package-lock.json`;
pro běžnou instalaci podle zámku `npm ci`.

## Řešení problémů

| Projev                                | Co ověřit                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------------- |
| `node` či `npm.cmd` není rozpoznán    | Instalaci, `PATH`, znovu otevřený terminál a `Get-Command node, npm.cmd`.          |
| Blokovaný `npm.ps1`                   | Použijte `npm.cmd` nebo `npx.cmd`, bez změny systémových zásad.                    |
| `ENOENT ... package.json`             | Pracovní adresář musí být `web`.                                                   |
| `ENOTFOUND registry.npmjs.org`        | DNS, internet, firemní proxy a npm registr.                                        |
| `ECONNREFUSED` databáze               | Službu, host/port URL, případně stav kontejneru.                                   |
| `password authentication failed`      | Databázové heslo, ne webové; ověřte přes `psql`.                                   |
| Databáze neexistuje                   | Vytvoření databáze a její název v URL.                                             |
| `relation visits does not exist`      | Proveďte migrace proti stejné databázi jako web.                                   |
| `permission denied for schema public` | Vlastníka databáze a právo tvořit tabulky.                                         |
| Přihlášení není nakonfigurované       | Neprázdný `APP_USERS_JSON`, skutečný `.env.local` bez `.txt`.                      |
| Konfigurace účtů není platná          | Jedinečná jména, role, JSON a celé vygenerované hashe.                             |
| Chybí bezpečný `SESSION_SECRET`       | Celý náhodný řetězec alespoň 32 znaků a restart.                                   |
| Nesprávné jméno/heslo                 | Webový `username` a původní heslo, nikoli hash nebo PostgreSQL účet.               |
| Příliš mnoho pokusů                   | Počkejte 15 minut, ověřte IP hlavičky proxy.                                       |
| Nepovolený původ požadavku            | Přesnou shodu `APP_ORIGIN`, URL, schématu a portu.                                 |
| Produkční přihlášení se neudrží       | HTTPS, Secure cookie, proxy a origin; pro místní HTTP použijte dev.                |
| Obsazený port 3000                    | Ukončete příslušný server nebo změňte port i origin.                               |
| Obsazený port 5432                    | Nativní PostgreSQL může kolidovat s Dockerem; vyberte variantu nebo upravte porty. |
| Jiný `next dev` již běží              | Ukončete předchozí server stejného projektu přes `Ctrl+C`.                         |
| Chybí produkční build                 | Před `start` musí úspěšně proběhnout ruční `build`.                                |
| Import odmítá neprázdný cíl           | Import nepřepisuje existující evidenci.                                            |
| Git tag není dostupný                 | Není součástí checkoutu; build to nezastaví.                                       |

Obecné chyby kontrolujte v terminálu Next.js, na Debianu v
`journalctl -u provozni-denik`, na Windows v terminálu Node nebo logu služby.
Do hlášení chyb nevkládejte hesla, celé `DATABASE_URL`, tajemství ani `.env.local`.

## Struktura a omezení

```text
web/
├── app/                    # Stránky, styly, loading/error a HTTP API
├── components/             # Přehled, formuláře a lazy dialogy
├── lib/                    # Autentizace, pravidla, PostgreSQL, CSV a import
├── db/migrations/          # Verzované SQL schéma
├── db/postgres/            # Data místního Compose; mimo Git
├── deploy/                 # Compose, systemd, nginx
├── scripts/                # Migrace, hesla, metadata, import, UI test
├── tests/                  # Automatické testy
├── public/icon.png         # Ikona aplikace
├── generated/              # Metadata z buildu
├── .env.example            # Vzor konfigurace
├── .env.local              # Vlastní konfigurace; mimo Git
├── package.json
└── package-lock.json
```

Nativní PostgreSQL ukládá fyzická data v datovém adresáři své služby,
nikoli v `web/db/postgres`. U vzdálené PostgreSQL jsou data na databázovém serveru.
Aplikace vyžaduje Node backend; nestačí zkopírovat HTML na statický hosting
nebo GitHub Pages.

Vlastník databáze může změnit ochranný auditní trigger. Nejde o kryptograficky
neměnný audit ani potvrzení právního souladu. Retence, MFA, SSO, číselníky,
obnova JSON a stránkování velké evidence nejsou implementované.
Pro velké CSV/JSON exporty zohledněte paměť a timeout reverzní proxy; pro rozsáhlé zálohy používejte databázové nástroje. Odhlášení maže cookie v prohlížeči; případná odcizená kopie platí do
expirace nebo zneplatnění změnou hesla, role či tajemství.

### Oficiální podklady

- [Instalace Node.js a npm](https://docs.npmjs.com/downloading-and-installing-node-js-and-npm/)
- [PostgreSQL Windows instalátory](https://www.postgresql.org/download/windows/)
- [Docker Desktop Windows](https://docs.docker.com/desktop/setup/install/windows-install/)
- [Next.js deployment](https://nextjs.org/docs/app/getting-started/deploying)
- [Next.js prostředí](https://nextjs.org/docs/app/guides/environment-variables)
- [PostgreSQL pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html)
- [PostgreSQL pg_restore](https://www.postgresql.org/docs/current/app-pgrestore.html)
