#requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('Production', 'Development')][string]$Mode,
    [switch]$ForceBuild
)
. (Join-Path $PSScriptRoot 'scripts/powershell-common.ps1')
Push-Location $PSScriptRoot
try {
    Assert-DenikNode
    if (-not (Test-Path -LiteralPath '.env.local')) { throw 'Chybí .env.local. Nejprve spusťte .\initialize.ps1.' }
    if (-not $Mode) {
        Write-Host '1 = produkce (build podle potřeby, HTTPS přes proxy), 2 = vývoj (živé načítání změn).'
        do { $choice = Read-Host 'Vyberte prostředí [1/2]' } until ($choice -in @('1', '2'))
        $Mode = if ($choice -eq '1') { 'Production' } else { 'Development' }
    }
    if ($ForceBuild -and $Mode -eq 'Development') { throw '-ForceBuild patří k produkčnímu režimu. Vývoj kompiluje průběžně.' }
    Initialize-DenikDependencies
    Start-DenikDatabase
    Write-Host 'Kontroluji databázi a aplikuji dosud neprovedené migrace.'
    Invoke-DenikNpm -NpmArguments @('run', 'db:migrate')
    if ($Mode -eq 'Development') {
        Write-Host 'Spouštím vývoj. Ukončení: Ctrl+C.'
        # Node načte PORT a HOSTNAME před startem Next dev.
        & node --use-system-ca --env-file-if-exists=.env.local scripts/dev.mjs
        if ($LASTEXITCODE -ne 0) { throw "Vývojový server skončil s kódem $LASTEXITCODE." }
    } else {
        if ($ForceBuild -or (Get-DenikState 'build-check') -eq 'build') {
            Write-Host 'Produkční build chybí nebo se změnily jeho vstupy. Spouštím npm run build.'
            $fingerprint = Get-DenikState 'fingerprint'
            if (Test-Path -LiteralPath '.next/denik-build.sha256') { Remove-Item -LiteralPath '.next/denik-build.sha256' }
            Invoke-DenikNpm -NpmArguments @('run', 'build')
            & node scripts/launch-state.mjs build-mark $fingerprint
            if ($LASTEXITCODE -ne 0) { throw 'Build nebyl označen jako aktuální. Server se nespustí.' }
        } else { Write-Host 'Produkční build je aktuální, sestavení přeskakuji.' }
        Write-Host 'Spouštím produkci. Ukončení: Ctrl+C. PostgreSQL zůstane spuštěný.'
        Invoke-DenikNpm -NpmArguments @('run', 'start')
    }
} finally { Pop-Location }
