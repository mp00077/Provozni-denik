# Provozní deník — webová aplikace

Samostatný port desktopové aplikace do **Node.js, Next.js App Router a Reactu**.
Zdrojový kód je JavaScript/JSX. Desktopová verze v rodičovském adresáři zůstává
nezávislá. Aplikace je připravena pro Vercel i vlastní Debian server.

## Funkce

- Přihlášení jednotlivých operátorů, scrypt hashe hesel, podepsaná osmihodinová
  HttpOnly relace a databázový limit pokusů o přihlášení.
- Role `admin` (vše), `operator` (evidence, audit a CSV), `auditor` (čtení a CSV).
  Oprávnění kontroluje server, ne pouze uživatelské rozhraní.
- Příchody, odchody, opravy s důvodem, původní a nové hodnoty v auditní historii.
- Atomický zápis návštěvy a auditu, zámky při odchodu a opravě, ochrana proti
  duplicitní otevřené návštěvě stejné osoby ve stejné serverovně.
- Přehled přítomných osob, vyhledávání, filtr přítomnosti, obnova každých 30 sekund.
- CSV export všech návštěv s ochranou proti vzorcům. Záloha správce obsahuje
  konzistentní JSON snapshot návštěv i auditu z jedné read-only transakce.
- Výchozí serverovna uložená v prohlížeči. Lazy načítané dialogy historie,
  návštěvy a informací o aplikaci. Úvodní stav načítání.
- Autor s odkazem, datum sestavení, libovolný Git tag, krátký commit s plným
  hashem v tooltipu a verze Node.js v informacích o aplikaci.
- Responzivní české rozhraní, ovládání klávesnicí, modální dialogy s focus trapem.

V prohlížeči se neukládá databáze ani hesla. Záznamy jsou společné pro všechny
stanice a uložené v PostgreSQL. Časy jsou v databázi UTC, zobrazení Europe/Prague.
Osoba a serverovna jsou zatím přesně porovnávané textové identifikátory.

## Proč PostgreSQL

Vercel Functions nemají trvalý zapisovatelný souborový systém pro SQLite.
Stejná PostgreSQL implementace proto běží na Vercelu s externí databází a na
Debianu s lokální nebo externí databází. Na Debianu přiložený Compose ukládá
databázové soubory do **`web/db/postgres`**; SQL migrace jsou v `web/db/migrations`.
Používejte PostgreSQL 17 nebo novější a Node.js 22.13+ (doporučeno Node.js 24 LTS).

## První spuštění

Příkazy provádějte v adresáři `web`. Build spouští uživatel ručně.

```sh
npm ci
cp .env.example .env.local
```

Na Windows lze místo `cp` použít `Copy-Item .env.example .env.local`.
Upravte `DATABASE_URL`, `APP_ORIGIN`, `SESSION_SECRET`, `APP_USERS_JSON`.
Tajemství vytvoříte například:

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
npm run user:hash
```

Generátor hesla vyžaduje nejméně 12 znaků a v terminálu heslo nevypisuje.
Výsledný hash vložte do JSON konfigurace. Například dva účty:

```json
[
  { "username": "spravce", "name": "Správce", "role": "admin", "passwordHash": "scrypt:...:..." },
  { "username": "novak", "name": "Jan Novák", "role": "operator", "passwordHash": "scrypt:...:..." }
]
```

Nedoplňujte ukázkové `...` — použijte celé vygenerované hashe. Pole `name` je
zobrazované jméno, do auditu se ukládá stabilní `username`. Změna hesla nebo role
zneplatní dřívější relace daného účtu. Účty se spravují v serverové konfiguraci;
webové rozhraní pro správu účtů není implementované.

Lokální PostgreSQL přes Docker (volitelné):

```sh
docker compose --env-file .env.local -f deploy/compose.yaml up -d
npm run db:migrate
npm run dev
```

Otevřete `http://localhost:3000`. Použijte přesně stejný origin jako v `APP_ORIGIN`.
Next.js načítá `.env.local` automaticky; CLI migrace a importu používají Node
`--env-file-if-exists`. Heslo pro Compose i URL musí být totožné. Speciální znaky
v hesle pro `DATABASE_URL` musí být URL-encoded. Pokud PostgreSQL již provozujete,
stačí nastavit jeho URL a spustit migrace. Migrace se nespouští z HTTP požadavků.

## Převod desktopových dat

Po migraci schématu lze převést existující SQLite databázi **do prázdné PostgreSQL**:

```sh
npm run db:import-sqlite -- ../db/denik.sqlite3
```

Používá Node `node:sqlite` (na některých verzích Node vypisuje experimental warning).
Zdroj se otevírá pouze pro čtení a konzistentní snapshot, nepřepisuje se. Import
zachová ID, časové údaje, operátory i kompletní audit. Cíl se po dobu importu
uzamkne; neprázdný cíl se odmítne. Při chybě se celá transakce vrátí zpět.
Před přechodem proveďte finální zálohu a zastavte desktopové zápisy, jinak se
po importu další desktopové záznamy do webu automaticky nepřenesou.

## Vercel

1. Importujte repozitář do Vercelu a nastavte **Root Directory: `web`**,
   Framework: Next.js, Node.js 24.
2. Připojte PostgreSQL (například prostřednictvím Vercel Marketplace). Nastavte
   `DATABASE_URL` na pooled URL vhodnou pro serverless provoz. TLS řešte pomocí
   doporučeného connection stringu poskytovatele; aplikace nevypíná ověřování TLS.
3. Do Environment Variables přidejte `APP_ORIGIN` (např.
   `https://vase-aplikace.vercel.app`), `SESSION_SECRET`, `APP_USERS_JSON`.
   Pro preview používejte samostatnou databázi a odpovídající origin.
4. Proveďte migrace z důvěryhodného prostředí s přístupem do databáze:
   `npm run db:migrate`. Pro migrace můžete použít přímou URL místo pooleru.
5. Standardní Build Command je `npm run build`; Vercel zajistí serverové funkce.

V produkci mají cookies příznak Secure: používejte HTTPS. Serverové tajné údaje
nikdy nepatří do proměnných `NEXT_PUBLIC_*`. Git tag je volitelný a nevaliduje se;
při mělkém checkoutu bez tagů bude uvedeno „Není dostupný“. Commit může dodat
Vercel přes `VERCEL_GIT_COMMIT_SHA`. Vercel nevyžaduje lokální `db` adresář.

## Debian + systemd + nginx

1. Připravte Node.js 24, PostgreSQL 17+, nginx a systémového uživatele `denik`.
   Projekt umístěte do `/opt/provozni-denik/web` a nainstalujte závislosti přes `npm ci`.
2. Konfiguraci uložte do `.env.local` pro migrace a do
   `/etc/provozni-denik.env` pro systemd. Tajný konfigurační soubor omezte na root
   (např. režim 600). Nastavte veřejný HTTPS `APP_ORIGIN`.
3. Spusťte ručně:

```sh
npm run db:migrate
npm run build
npm run prepare:standalone
```

4. Nainstalujte `deploy/provozni-denik.service` do `/etc/systemd/system/`,
   upravte cestu k Node podle instalace a aktivujte službu přes systemctl.
5. V nginx použijte `deploy/nginx.conf`, nastavte doménu a TLS certifikát.
   Veřejný provoz přesměrujte na HTTPS. Node poslouchá na 127.0.0.1:3000;
   proxy přepisuje X-Real-IP. Pokud před nginx přidáte další proxy, nakonfigurujte
   důvěryhodné adresy, aby nebylo možné podvrhnout zdrojovou IP.

Pro jednodušší provoz bez standalone balíčku lze použít `npm run start` s `.env.local`
a reverzní proxy. Produkční build nevyžaduje dostupnou databázi; aplikace se
k ní připojuje až při serverových požadavcích. Standardní build desktopové aplikace
web nesestavuje a nepřesouvá.

## Zálohy, obnova a hranice

Webový JSON export je přenositelný snapshot evidence, nikoli úplná systémová záloha.
Pro provozní zálohy PostgreSQL používejte `pg_dump`, nebo snapshoty/PITR poskytovatele,
a ověřujte obnovu přes `pg_restore`. Obnovu JSON přes web neposkytujeme. JSON export
neobsahuje účty, konfiguraci ani tabulky přihlašovacích limitů. Na Vercelu mohou
velké CSV/JSON exporty narazit na limit velikosti odpovědi; pro velkou evidenci
použijte databázové nástroje nebo později streamovaný export do object storage.

Auditní SQL trigger brání UPDATE/DELETE přes běžné dotazy, ale vlastník databáze
jej může vypnout. Nejde o neměnný kryptografický audit ani potvrzení souladu se
zákonem. Výmaz, automatická retence, MFA, SSO, správa číselníků a stránkování
velké evidence nejsou v této verzi implementované. Po odhlášení se cookie smaže;
odcizená kopie podepsané relace je platná do expirace nebo změny hesla/role/tajemství.

## Ověření bez buildu

```sh
npm test
npm run check
```

Testy běží nad PGlite (skutečný PostgreSQL engine v paměti, ne produkční data)
a kontrolují životní cyklus návštěvy, SQL triggery, rollback auditu, CSV, zálohu,
session podpisy/expiraci, oprávnění, CSRF, přihlašovací limit a HTTP API.
Kontrola `check` ověřuje syntaxi JS/JSX přes TypeScript; projekt nepoužívá přísné
TypeScript typování. Integrační testy nenahrazují test na cílovém PostgreSQL/Vercelu.

Prohlížečové ověření (vývojový server, ukázkové API odpovědi, žádný produkční build):

```sh
npx playwright install chromium
npm run test:ui
```

Alternativně lze nastavit `PLAYWRIGHT_EXECUTABLE_PATH` na instalovaný Chrome/Edge.
Test pokrývá formuláře příchodu a opravy, historii, odchod, přihlášení/odhlášení,
hledání a mobilní šířku. Náhledy s ukázkovými daty ukládá do `web/docs/images`.

Oficiální podklady: [Next.js deployment](https://nextjs.org/docs/app/getting-started/deploying),
[Vercel runtimes](https://vercel.com/docs/functions/runtimes),
[Vercel storage](https://vercel.com/docs/storage).
