# Přehled změn

Změny jsou řazené od nejnovějšího data. Datum odpovídá dni provedení změny
v časovém pásmu Europe/Prague. Starší záznamy byly doplněny zpětně podle průběhu
vývoje v této konverzaci; datum změny se může lišit od data Git commitu.

## 2026-12-31

- Správce webu může přidat, změnit nebo odebrat jedinečný authentik sub u účtu. Migrace převádí původní konfiguraci do PostgreSQL. Správa uživatelů zobrazuje URI odesílanou poskytovateli a README popisuje opravu chybného přesměrování. Aktualizovány testy migrací a SSO.

- Webový README popisuje nastavení poskytovatele v authentiku, získání identifikátoru `sub` přes náhled vybraného uživatele i přes API, propojení s účtem deníku a kontrolu přihlášení.

## 2026-12-30

- Web podporuje volitelné přihlášení přes authentik pomocí OpenID Connect a knihovny openid-client. Aktivní relaci využije automaticky, při potřebě interakce nabídne tlačítko a běžný formulář. Odhlášení ukončuje místní relaci.
- Přístup vyžaduje výslovné propojení ověřeného identifikátoru sub s existujícím účtem deníku. Doplněna kontrola podpisu, PKCE, state a nonce, ukázka konfigurace, oba návody a testy přihlášení i odmítnutí nepovolených účtů.

## 2026-12-02

- Přidán PowerShell start webu `web/start.ps1` s volbou vývoj/produkce, instalací závislostí podle změn, startem Docker databáze z konfigurace a migracemi. Produkce spouští build pouze při chybějících artefaktech nebo změně otisku vstupů; podporuje vynucení a při selhání či změnách během buildu server nespustí.
- Přidán průvodce `web/initialize.ps1` s vysvětlenými dotazy, skrytým zadáváním hesel, vytvořením `.env.local`, náhodným SESSION_SECRET, hashováním hesla a založením prvního správce. Podporuje existující PostgreSQL, vytvoření nové role/databáze přes dočasné správcovské připojení nebo nový PostgreSQL v Dockeru. Existující účty/data nepřepisuje, přepsání konfigurace vyžaduje potvrzení a vytváří zálohu.
- Pomocné skripty bezpečně předávají tajné vstupy přes stdin, používají systémové CA a respektují port a adresu vývojového serveru. PowerShell skripty jsou připraveny pro Windows PowerShell 5.1 i PowerShell 7 s českými texty v UTF-8 BOM.
- Doplněny oba README včetně požadavků, spuštění, výběru PostgreSQL, HTTPS, aktualizací a chybových stavů. Přidány testy konfigurace, hashování, SQL provisioning, otisků a spuštění PowerShellu na dočasné testovací aplikaci. Produkční build projektu ani inicializace provozní databáze nebyly spuštěny.
- Ukázková konfigurace uvádí port, naslouchací adresu a způsob spouštění PostgreSQL. Prošlo všech 50 webových testů, kontrola TypeScriptu, formátování nových JavaScript souborů a syntaxe PowerShell 5.1. Testy startu používají náhradní build/server v dočasném adresáři; vytvoření databáze se ověřuje náhradou SQL klienta, nikoli změnou provozního PostgreSQL.

## 2026-11-30

- Web zapíná systémovou důvěru CA automaticky při `npm run start`, `npm run dev`, browser testu i v dodané systemd službě pomocí `--use-system-ca`; ruční `NODE_USE_SYSTEM_CA=1` není nutné. Sjednoceny požadavky na Node.js v package.json/lock (řada 22 od 22.19 nebo 24+) a návody včetně aktualizace již instalované služby. Explicitní `AD_CA_FILE` zůstává podporován.
- Test spouštění ověřuje zapnutí systémových CA bez proměnné prostředí na dočasném serveru a konfiguraci vývojového i systemd příkazu. Build nebyl spuštěn.
- Ověření automatické důvěry: prošly všechny tři testy standalone spouštění a kontrola TypeScriptu.
- Doplněna diagnostika `UNABLE_TO_VERIFY_LEAF_SIGNATURE`: vysvětlení důvěry LDAPS na doménovém serveru, použití systémových CA v podporovaných verzích Node.js a podrobný export kořenových/mezilehlých CA přes Windows MMC do PEM pro obě aplikace. Návod zahrnuje konverzi DER, ověření řetězce, FQDN, restart služby a rozdíl mezi CA a certifikátem řadiče. Aktualizovány oba README i komentáře ukázkové konfigurace; běhový kód se nemění a build nebyl spuštěn.
- Pythonová i webová verze při nedostupnosti AD zobrazují konkrétní typ/kód chyby, řadič a diagnostickou zprávu spojení, TLS nebo LDAP výsledku. Zadané heslo a přihlašovací údaje v LDAP URL se maskují; délka zprávy je omezena. Chyba odpojení nezakrývá příčinu selhání. LDAP 49 zachovává standardní zamítnutí přihlášení.
- Doplněn návod k diagnostice a testy konkrétních chyb spojení, DNS, certifikátu a požadavku na podepisování LDAP včetně maskování hesla a selhání odpojení.
- Pro diagnostiku AD prošlo sedm Pythonových a tři webové testy i kontrola TypeScriptu; skutečný řadič nebyl dostupný k ověření. README obou verzí vysvětlují nové hlášení; Qt zobrazuje diagnostiku jako prostý text. Build nebyl spuštěn.
- Ověřování AD v Pythonu i Node.js podporuje explicitní `ldap://` bez TLS s výchozím portem 389 i vlastní port; `ldaps://` zachovává ověření certifikátu. LDAP nepoužívá CA ani StartTLS a nedochází k automatickému přechodu z LDAPS. Výběr poskytovatele v obou rozhraních nyní uvádí LDAP / LDAPS.
- Doplněny návody pro konfiguraci obou režimů, ukázka proměnných prostředí, informace o přenosu hesla bez TLS a požadavcích řadiče. Testy ověřují nešifrovaný transport, ignorování CA, vlastní port a zachování ochrany LDAPS.
- Ověření změny LDAP: prošlo pět cílených Pythonových testů, dva webové testy AD a kontrola TypeScriptu. Testy používají náhrady LDAP klientů; připojení ke skutečnému řadiči nebylo ověřeno. Build nebyl spuštěn.
- Pythonová i webová verze umožňují při zápisu příchodu a odchodu upravit datum a čas předvyplněné aktuálním okamžikem otevření dialogu. Python používá Qt pole s kalendářem a odchod potvrzuje ve vlastním formuláři.
- Zvolené časy se ukládají v UTC, odchod před příchodem se odmítá bez zápisu návštěvy či auditu. Audit nadále uchovává skutečný okamžik zápisu odděleně od času návštěvy. Stávající databáze nevyžadují migraci.
- Doplněny návody pro obě verze a testy ručních časů, časových pásem, neplatných hodnot, pořadí příchodu a odchodu, auditu a předvyplnění Qt formulářů. Produkční build nebyl spuštěn.
- Nová Qt pole přebírají vzhled ostatních vstupů. Prošlo 45 Pythonových a 41 webových testů, kontrola TypeScriptu a test webu v Edge včetně předvyplnění a odeslání upravených časů. Aktualizovány webové náhledy formuláře příchodu a historie.

## 2026-11-29

- Webové `npm run start` spouští standalone server místo nekompatibilního `next start`, načítá `.env.local` a automaticky připravuje statické soubory a metadata. Výchozí naslouchání je `127.0.0.1:3000`, s možností nastavit `HOSTNAME` a `PORT`.
- Příprava standalone používá cesty odvozené od umístění skriptu a při chybějícím buildu zobrazí pokyn k ručnímu sestavení. Návod pro Windows a aktualizace aplikace odpovídá tomuto spuštění.
- Dva automatické testy ověřují chybějící build a spuštění s konfigurací, statickými soubory a metadaty na dočasné testovací aplikaci; oba prošly stejně jako kontrola TypeScriptu. Produkční build nebyl spuštěn.

## 2026-11-28

- Do desktopu Python/PySide6 přidáno přihlášení, prvotní založení správce,
  role admin/operator/auditor, odhlášení a správa lokálních i AD účtů.
  SQLite migrace 002 zachovává původní návštěvy a audit; hesla jsou scrypt hashe.
- Obě verze ověřují registrované AD UPN proti on-premis řadiči přes LDAPS
  s kontrolou certifikátu, časovým limitem a bez ukládání doménových hesel.
  Role jsou přiřazované v aplikaci; bez automatického SSO nebo synchronizace skupin.
- Webová migrace 003 přidává typ ověření, UPN a revizi relace. Staré relace
  vyžadují nové přihlášení; smazání a opětovné založení AD účtu neobnoví starou relaci.
- Přidány knihovny ldap3 a ldapts, konfigurační příklady, CLI obnovy lokálního
  desktopového hesla a testy rolí, LDAP chyb, migrací a dialogů správy uživatelů.
- Odstraněny větve konfigurace a metadat pro Vercel. Web je určen pro vlastní
  Windows/Debian servery; návody upraveny v README projektu, webu i ikon.
- Doplněn společný návod `docs/active_directory.md` pro certifikáty, síť,
  konfiguraci, registraci účtů, omezení relací a ověření u skutečného řadiče.
- Zachovány lazy importy a ruční buildy. Přihlášení desktopu používá pracovní
  vlákno s vlastním SQLite spojením, aby ověřování nezablokovalo GUI.
- Doplněny Designer formuláře a oddělené záložky přehledu a vytvoření účtu,
  aktualizovány náhledy oken a prohlížečový scénář registrace AD účtu.
- Ověřeno odmítání prázdného hesla a nešifrovaného LDAP, kontrola důvěry TLS,
  zneplatnění relací po resetu/smazání, role a zachování původní auditní historie.
  Testy LDAPS používají náhrady řadiče; ověření konkrétní on-premis AD je na správci.

## 2026-11-27

### Veřejný přístup a správa uživatelů

- Doplněn postup Windows pro veřejnou IP, doménu/název serveru, DNS, NAT,
  HTTPS proxy Caddy, firewall, kanonický origin a ověření z dalších stanic.
  Přidán vzor `web/deploy/Caddyfile`; popsán i přístup přes IP a interní DNS.
- Přidána nabídka „Správa uživatelů“ pro správce s přehledem účtů, vytvořením
  uživatele s rolí a heslem a potvrzeným smazáním; dialog se načítá lazy.
- Doplněna migrace `002_users.sql`. Účty jsou v PostgreSQL a stávající
  `APP_USERS_JSON` se převezme jednorázově; smazané účty se po restartu neobnoví.
- Každé ověření relace kontroluje živý databázový účet. Smazání ruší jeho přístup,
  historie evidence zůstává; nelze smazat sebe ani posledního správce.
- Založení/smazání a reset hesla se transakčně auditují bez hesel a hashů.
  Přidán serverový příkaz `user:reset-password` pro obnovu přístupu.
- Aktualizovány instalační instrukce, konfigurace a testy migrací, přihlášení,
  oprávnění a správy účtů, včetně prohlížečového scénáře založení a smazání.
- Opravena maximální šířka širokých dialogů na mobilu a doplněna její kontrola
  v prohlížečovém testu; správa účtů je na úzké obrazovce svisle posuvná.

### Instalační dokumentace webu

- Rozšířen `web/README.md` o podrobný postup Windows/PowerShell: instalaci Node.js
  a npm, nativní PostgreSQL, vytvoření databáze, `npm ci`, konfiguraci a první spuštění.
- Popsána alternativa s Docker Desktop/WSL 2, uložení dat a rozdíl mezi
  databázovým účtem a webovými operátory; doplněny tabulky závislostí a rolí.
- Doplněno vytváření hashů a tajemství, přesné umístění `.env.local`, porty,
  origin, produkční HTTPS, ruční build a lokální/síťový provoz ve Windows.
- Rozpracovány instalace na Debianu, systemd, nginx/TLS, Vercel, migrace,
  převod desktopových dat, PostgreSQL zálohy a obnova do samostatné databáze.
- Přidány příkazy pro aktualizace, testy, formátování a přehled častých chyb
  s konkrétními kontrolami. Ověřeny odkazy v obsahu a formátování dokumentace.

### Webová verze — Node.js a Next.js

- Vytvořena samostatná aplikace v `web` (JavaScript/JSX, Next.js App Router,
  React a Node.js). Desktopový Python projekt zůstává zachovaný.
- Převedeny příchody, odchody, opravy s důvodem, audit původních/nových hodnot,
  hledání, filtr přítomnosti, přehledové karty, nastavení výchozí serverovny,
  CSV export a konzistentní JSON záloha evidence pro správce.
- Přidána PostgreSQL databáze se schématem, verzovanými transakčními migracemi,
  zámky při změnách, unikátní otevřenou návštěvou a SQL ochranou auditu.
  Stejné úložiště funguje na Vercelu i Debianu; lokální Compose ukládá data do `web/db`.
- Přidáno přihlášení s individuálními účty, role správce/operátor/auditor,
  scrypt hashe hesel, podepsané HttpOnly cookies, ochrana originu a databázový
  limit pokusů. Autor zápisu se určuje na serveru z ověřené relace.
- Vytvořeno responzivní české rozhraní s původní ikonou, načítáním, lazy importy
  dialogů, automatickým obnovením evidence a ovládáním dialogů klávesnicí.
- Doplněno „O aplikaci“ s autorem a odkazem, datem sestavení, libovolným Git
  tagem, krátkým commitem a verzí Node.js. Metadata vznikají při ručním buildu.
- Přidán jednorázový read-only import původní SQLite evidence do prázdné PostgreSQL
  včetně identifikátorů a auditní historie; při chybě se zápis vrátí zpět.
- Doplněny příklady prostředí, Compose pro PostgreSQL, nginx, systemd a příprava
  standalone výstupu. Návod popisuje Vercel, Debian, migrace, zálohování a omezení.
- Přidány testy nad PostgreSQL enginem PGlite pro pravidla evidence, transakce,
  audit, CSV, snapshot, přihlášení a oprávnění HTTP API a kontrola JS/JSX.
- Doplněno prohlížečové ověření přes Playwright proti vývojovému Next.js serveru
  s ukázkovými API daty, včetně příchodu, opravy, historie, odchodu, hledání,
  informací o aplikaci a mobilní šířky. Uloženy náhledy v `web/docs/images`.
- Přidány testy opakovaného spuštění migrací a převodu skutečné dočasné SQLite
  databáze do PostgreSQL, zachování ID a odmítnutí opakovaného importu.
- Přihlášení používá hashe ve formátu s dvojtečkami, aby se při načítání `.env`
  v Next.js nebo Compose neexpandovaly části hashe jako proměnné prostředí.
- Upraveno ignorování databázových dat tak, aby verzování zahrnovalo SQL migrace
  webu; skutečné PostgreSQL soubory, závislosti, prostředí a výstupy se necommitují.
- Přidán Prettier a příkazy pro jednotné formátování a jeho kontrolu v projektu webu.

## 2026-10-06

### Vzhled a ovládání

- Přidáno úvodní okno „Načítá se aplikace…“ s ikonou, indikátorem průběhu
  a aktuálním krokem inicializace. Po dokončení se nahradí hlavním oknem.
- Bootstrap spouští inicializaci až po otevření úvodního okna a mezi jednotlivými
  kroky vrací řízení Qt. Databáze, služby a hlavní okno se načítají přes lazy importy.
- Při chybě startu se zavře úvodní okno i databázové spojení a zobrazí se chyba.
- Přidán Designer formulář úvodního okna a jeho zahrnutí do konfigurace balení,
  doplněny testy inicializace a dokumentace startu.
- Vytvořena ikona aplikace se serverovým rackem, štítem a značkou ověřeného
  přístupu. Připraveny formáty PNG, ICO a ICNS a nástroj pro jejich převod.
- Ikona se zobrazuje v oknech aplikace a přidává se při sestavení do Windows EXE
  a macOS balíčku. PNG je přibalena pro všechny podporované platformy.
- Okna přepracována do jednotného světlého motivu s tyrkysovými hlavními akcemi,
  sjednocenou typografií, rozestupy, rámečky a stavy ovládacích prvků.
- Hlavní okno doplněno o přehled přítomných osob, celkového počtu návštěv
  a uzavřených návštěv. Upraveno rozložení akcí, filtru a tabulky.
- Doplněn počet zobrazených záznamů a informace při prázdné evidenci nebo
  hledání bez výsledků. Přehled přítomnosti počítá unikátní jména přítomných osob.
- Dialogy příchodu, opravy, historie a nastavení dostaly sjednocený vzhled,
  nadpisy, vysvětlující texty a zřetelná tlačítka pro uložení.
- Upraveny výšky řádků, šířky sloupců a formát zobrazení časů. Plné časové údaje
  s UTC offsetem a celé hodnoty buněk jsou dostupné v popiscích po najetí myší.
- Auditní historie zobrazuje původní a nové hodnoty s českými názvy polí
  místo surového JSON.
- Přidán skript pro vykreslení náhledů oken s dočasnými ukázkovými daty
  a uložené náhledy v `docs/images/`.
- Přidáno menu **Nápověda → O aplikaci** s autorem, datem a časem sestavení,
  Git tagem, Git commitem a verzí Pythonu použitého při sestavení.
- Při spuštění ze zdrojů dialog označuje datum jako „Nesestaveno“ a zobrazuje
  dostupné údaje vývojového prostředí. Zabalená aplikace čte přibalená metadata.
- Git commit v dialogu zkrácen na 7 znaků; celý hash je dostupný po najetí myší.
- Jméno autora v dialogu změněno na odkaz na https://mp00077.github.io.
  Odkaz se otevírá ve výchozím prohlížeči.

### Build a metadata

- Do Windows EXE přidána položka „Autorská práva“ (`LegalCopyright`)
  s hodnotou „M. Pospíšil“; ověřena v testu Windows version resource.
- Doplněna metadata Windows EXE: autor a společnost **Miroslav Pospíšil**,
  popis souboru **provozní deník serverovny** a textová verze z Git tagu.
- Doplněno generování metadat sestavení: datum a čas v UTC, celý Git commit,
  Git tag a verze Pythonu. Datum se v dialogu převádí do místního časového pásma.
- Verze z Gitu se získává z nejbližšího dostupného tagu v historii HEAD.
  Chybějící Git nebo tag již nezastaví build; textová verze se vynechá.
- Odstraněno odmítání tagů podle syntaxe. Libovolný tag se zachová jako textová
  verze. Číselná verze OS se odvozuje z číslic; při nemožném převodu se použije
  `0.0.0.0` bez zastavení buildu.
- Verze v informacích sestavené aplikace odpovídá tagu; bez tagu se zobrazí
  „bez verze“. Vývojové spuštění používá výchozí verzi `0.1.0`.
- Odstraněn podadresář platformy z výstupu. Windows výstup je nyní
  `dist/provozní deník/ProvozniDenik.exe`; macOS vytváří také
  `dist/provozní deník.app`.
- Přidáno čištění starých výstupů před sestavením. Aktuální chování odstraní
  celý adresář `build` a pouze `dist/provozní deník`; ostatní obsah `dist` zachová.
- Před mazáním se ověřují cílové cesty i rodičovský adresář `dist`.
  Symbolické odkazy, junctions a neadresářové cíle se odmítají.
- Aktualizována dokumentace sestavení, metadat, ikon a výstupních cest.
  Build zůstává ručně spouštěný.

### Umístění dat

- Databáze přesunuta z uživatelského profilu do `db/denik.sqlite3` u aplikace.
  Windows a Linux používají adresář vedle spustitelného souboru, macOS vedle
  `.app` a vývojové spuštění kořen projektu.
- Cesty k datům nezávisejí na aktuálním pracovním adresáři ani dočasném
  adresáři rozbalení PyInstalleru.
- Technické logy se ukládají do sousedního adresáře `logs`.
- Adresáře `db` a `logs` přidány do `.gitignore`. Starší databáze v profilu
  se automaticky nepřesouvá ani nemaže.

### Ověření a dokumentace

- Doplněny testy metadat, libovolných a chybějících tagů, Windows version resource,
  zachování autora bez verze a výběru ikon podle platformy.
- Doplněny testy čištění výstupů v dočasných adresářích včetně zachování
  ostatního obsahu `dist` a odmítnutí odkazů.
- Doplněny testy cest databáze pro zdrojové spuštění, Windows a macOS.
- Doplněny testy otevření dialogu z menu, údajů sestavení, chybějících Git údajů,
  krátkého commitu a odkazu autora.
- Vytvořen tento `changelog.md` v kořeni projektu a zpětně zaznamenán dosavadní vývoj.
- Přidány pokyny projektu pro průběžné zapisování dalších změn pod aktuální datum.

## 2026-10-01

### Základ projektu

- Navržena a vytvořena struktura Python projektu s balíčkem `provozni_denik`
  v `src`, konfigurací `pyproject.toml`, dokumentací a testy.
- Odděleny doména, aplikační služby, rozhraní úložiště, infrastruktura a GUI.
  Doména nevyžaduje Qt ani SQLite.
- Přidán bootstrap pro inicializaci QApplication, konfigurace a logování
  a sestavení konkrétních služeb při startu.
- Přidáno spuštění pomocí `python -m provozni_denik` a vstupní bod pro balení.
- Vytvořeny Qt Designer formuláře a oddělené třídy hlavního okna a dialogů.
- Přidáno generování formulářů pomocí `pyside6-uic`, podpora resources přes
  `pyside6-rcc` a adresář pro generovaný kód.
- Použity lazy importy méně používaných dialogů, exportu a záloh.
- Připraven ruční nativní build pomocí PyInstalleru pro Windows, macOS a Linux
  v režimu `onedir`, včetně migrací a dynamicky načítaných modulů.

### Evidence a úložiště

- Implementována lokální SQLite databáze, první transakční migrace a kontrola
  verze schématu. Aktivovány cizí klíče a režim WAL.
- Implementovány příchody a odchody s osobou, serverovnou, účelem návštěvy,
  volitelným doprovodem a operátorem převzatým z účtu OS.
- Přidána validace povinných údajů a omezení délek polí.
- Doplněna ochrana před duplicitní otevřenou návštěvou stejné osoby v serverovně
  a před opakovaným zapsáním odchodu.
- Implementovány opravy údajů s povinným důvodem a auditní historie
  s původními a novými hodnotami.
- Změny návštěv a auditní události se ukládají společně v jedné transakci.
  SQL triggery zakazují běžnou aktualizaci a mazání auditních řádků.
- Před odchodem a opravou se získává databázový zámek pro zápis.
- Časy ukládány v UTC a zobrazovány v místním časovém pásmu.
- Technické logování odděleno od auditní evidence a doplněna rotace logů.

### Funkce GUI a ověření

- Přidáno hledání, řazení návštěv, filtr přítomných osob a výchozí serverovna
  uložená přes QSettings.
- Implementován CSV export všech návštěv včetně ochrany buněk před běžnými vzorci.
- Implementována konzistentní ruční záloha přes SQLite backup API
  s odmítnutím zálohy do provozního databázového souboru.
- Export a zálohování přesunuty do pracovních úloh na pozadí.
  Záloha používá vlastní databázové spojení a export snapshot dat.
- Během úlohy se blokuje souběžné spuštění dalšího exportu či zálohy a zavření okna.
- Doplněno zobrazení chyb a bezpečné uzavření databázového spojení.
- Vytvořeny testy evidence, auditních transakcí a rollbacku, oprav, CSV exportu,
  záloh, migrace, filtrování a práce s okny.
- Doplněna dokumentace architektury, datového modelu, sestavení a otevřených
  bezpečnostních požadavků. Lokální verze nemá samostatné přihlášení, role,
  centrální server ani potvrzení právního souladu.
