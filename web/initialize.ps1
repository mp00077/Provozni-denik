#requires -Version 5.1
[CmdletBinding()]
param()
. (Join-Path $PSScriptRoot 'scripts/powershell-common.ps1')

function Read-Setting {
    param([string]$Question, [string]$Explanation, [string]$Default = '')
    Write-Host $Explanation -ForegroundColor DarkCyan
    while ($true) {
        $suffix = if ($Default) { " [$Default]" } else { '' }
        $value = Read-Host ($Question + $suffix)
        if (-not $value) { $value = $Default }
        if ($value) { return $value.Trim() }
        Write-Host 'Hodnota je povinná.'
    }
}
function Read-Port {
    param([string]$Question, [string]$Explanation, [int]$Default)
    while ($true) {
        $value = Read-Setting $Question $Explanation ([string]$Default)
        $parsed = 0
        if ([int]::TryParse($value, [ref]$parsed) -and $parsed -ge 1 -and $parsed -le 65535) { return $parsed }
        Write-Host 'Zadejte celé číslo od 1 do 65535.'
    }
}
function Read-Secret {
    param([string]$Question, [int]$Minimum = 1, [switch]$Confirm)
    Write-Host 'Vstup se nezobrazuje a nezapisuje do historie příkazů.'
    while ($true) {
        $secure = Read-Host $Question -AsSecureString
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        try { $value = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer); $secure.Dispose() }
        if ($value.Length -lt $Minimum) { Write-Host "Heslo musí mít nejméně $Minimum znaků."; continue }
        if ($Confirm) {
            $repeated = Read-Secret 'Zopakujte stejné heslo'
            if ($value -cne $repeated) { Write-Host 'Hesla se neshodují.'; continue }
        }
        return $value
    }
}
Push-Location $PSScriptRoot
try {
    Assert-DenikNode
    Write-Host 'První inicializace webového provozního deníku. Produkční build se zde neprovádí.'
    $overwrite = $false
    if (Test-Path -LiteralPath '.env.local') {
        Write-Host '.env.local již existuje. Přepsání vytvoří zálohu, změní SESSION_SECRET a odhlásí relace. Účty existující DB se neresetují.'
        if ((Read-Host 'Chcete pokračovat a nahradit konfiguraci? Napište ANO') -cne 'ANO') { return }
        $overwrite = $true
    }
    Write-Host 'PostgreSQL: 1 = existující databáze; 2 = vytvořit roli a DB na běžícím PostgreSQL; 3 = nový PostgreSQL v Dockeru.'
    Write-Host 'Režim 2 vyžaduje již nainstalovaný server a správcovský účet. Režim 3 vyžaduje spuštěný Docker Desktop/Engine s Compose.'
    do { $choice = Read-Host 'Vyberte způsob databáze [1/2/3]' } until ($choice -in @('1', '2', '3'))
    $mode = if ($choice -eq '3') { 'docker' } else { 'existing' }
    $admin = @{}
    if ($mode -eq 'docker') {
        if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Nainstalujte a spusťte Docker Desktop s Linux kontejnery. Potom opakujte průvodce.' }
        if (Test-Path -LiteralPath 'db/postgres/PG_VERSION') { throw 'Docker data již existují. Použijte režim 1 se skutečným heslem; existující databáze se nepřepisuje.' }
        Write-Host 'Docker použije 127.0.0.1:5432, databázi a účet denik. Port 5432 musí být volný. Data: web/db/postgres.'
        $db = @{ host = '127.0.0.1'; port = 5432; database = 'denik'; user = 'denik'; password = (Read-Secret 'Nové heslo PostgreSQL (nejméně 12 znaků)' 12 -Confirm) }
    } else {
        $db = @{
            host = (Read-Setting 'Server PostgreSQL' 'DNS název nebo IP stroje s již spuštěným PostgreSQL.' '127.0.0.1')
            port = (Read-Port 'Port PostgreSQL' 'Výchozí port databáze je 5432, nejde o port webu.' 5432)
            database = (Read-Setting 'Název databáze' 'Samostatná databáze pro provozní deník.' 'denik')
            user = (Read-Setting 'Aplikační databázový účet' 'Účet musí vlastnit databázi/schéma a mít právo provádět migrace.' 'denik')
            password = (Read-Secret 'Heslo aplikačního databázového účtu')
        }
        if ($choice -eq '2') {
            Write-Host 'Vytvoří se nová role bez superuser práv a nová databáze. Existující role ani databáze se nemění.'
            $admin = @{
                user = (Read-Setting 'Správce PostgreSQL' 'Účet s oprávněními CREATE ROLE a CREATE DATABASE.' 'postgres')
                password = (Read-Secret 'Heslo správce PostgreSQL (neukládá se)')
                database = (Read-Setting 'Administrativní databáze' 'Existující databáze pro připojení správce.' 'postgres')
            }
        }
    }
    $port = Read-Port 'Port webové aplikace' 'Na tomto portu bude naslouchat Node.js; proxy musí cílit na stejný port.' 3000
    $hostname = Read-Setting 'Naslouchací adresa webu' '127.0.0.1 pro místní proxy; 0.0.0.0 pro všechna IPv4 rozhraní.' '127.0.0.1'
    $origin = Read-Setting 'Adresa aplikace v prohlížeči (APP_ORIGIN)' 'Vývoj: http://localhost:port. Produkce: https://denik.firma.cz přes HTTPS proxy; Secure cookies vyžadují HTTPS.' "http://localhost:$port"
    $username = Read-Setting 'Přihlašovací jméno prvního správce' 'Lokální účet aplikace, nezávislý na PostgreSQL i AD; písmena/číslice a _ . @ -.' 'spravce'
    $name = Read-Setting 'Zobrazované jméno správce' 'Jméno zobrazované v aplikaci.' 'Správce'
    $adminPassword = Read-Secret 'Heslo prvního správce (nejméně 12 znaků)' 12 -Confirm
    Write-Host 'AD je volitelné. LDAPS používá systémovou důvěru CA automaticky; ldap:// znamená přenos bez TLS.'
    $adUrl = Read-Host 'URL řadiče (např. ldaps://dc01.firma.cz:636); Enter = pouze lokální účty'
    $caFile = ''
    if ($adUrl -like 'ldaps://*') {
        $caFile = Read-Host 'Volitelná absolutní cesta k CA PEM; Enter = systémová důvěra Windows'
        if ($caFile -and -not (Test-Path -LiteralPath $caFile -PathType Leaf)) { throw 'Zadaný CA soubor neexistuje.' }
    }
    $payload = @{ mode = $mode; db = $db; admin = $admin; port = $port; hostname = $hostname; origin = $origin; username = $username; name = $name; adminPassword = $adminPassword; adUrl = $adUrl; caFile = $caFile; overwrite = $overwrite }
    Initialize-DenikDependencies
    # Zvaliduje i zhasheuje vstupy před zápisem konfigurace a před změnou PostgreSQL.
    Write-Host (Invoke-DenikSetup 'configure' $payload)
    if ($choice -eq '2') { Write-Host (Invoke-DenikSetup 'provision' $payload) }
    Start-DenikDatabase
    Write-Host (Invoke-DenikSetup 'finish')
    Write-Host 'Hotovo. Vývoj: .\start.ps1 -Mode Development; produkce: .\start.ps1 -Mode Production.'
    Write-Host 'Produkční start podle potřeby provede build. Konfigurace obsahuje tajné údaje; nepřidávejte ji ani její zálohy do Gitu.'
} finally {
    $adminPassword = $null; $payload = $null; $db = $null; $admin = $null
    Pop-Location
}
