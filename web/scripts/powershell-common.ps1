Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Invoke-DenikNpm {
    param([string[]]$NpmArguments)
    $npmName = if ($env:OS -eq 'Windows_NT') { 'npm.cmd' } else { 'npm' }
    $npmCommand = Get-Command $npmName -ErrorAction Stop
    & $npmCommand.Source @NpmArguments
    if ($LASTEXITCODE -ne 0) { throw "npm $($NpmArguments -join ' ') selhalo (kód $LASTEXITCODE)." }
}

function Get-DenikState {
    param([string]$Command)
    $result = & node (Join-Path $PSScriptRoot 'launch-state.mjs') $Command
    if ($LASTEXITCODE -ne 0) { throw 'Kontrola prostředí selhala.' }
    return ($result -join '').Trim()
}

function Initialize-DenikDependencies {
    if ((Get-DenikState 'deps-check') -ne 'ready') {
        Write-Host 'Instaluji závislosti přes npm ci (první spuštění nebo změněný package-lock/Node.js).'
        Invoke-DenikNpm -NpmArguments @('ci', '--include=dev')
        $null = Get-DenikState 'deps-mark'
    }
}

function Assert-DenikNode {
    $versionText = & node -p 'process.versions.node'
    if ($LASTEXITCODE -ne 0) { throw 'Nainstalujte Node.js 24 LTS a znovu otevřete terminál.' }
    $version = [version]$versionText
    if (($version.Major -eq 22 -and $version -ge [version]'22.19.0') -or $version.Major -ge 24) { return }
    throw 'Je potřeba Node.js 22.19+ v řadě 22 nebo 24+. Doporučeno 24 LTS.'
}

function Invoke-DenikSetup {
    param([string]$Action, [hashtable]$Payload = @{})
    # Tajné hodnoty jdou přes stdin, nikoli do argumentů procesu nebo souboru.
    $processInfo = New-Object System.Diagnostics.ProcessStartInfo
    $processInfo.FileName = (Get-Command node -ErrorAction Stop).Source
    $scriptPath = Join-Path $PSScriptRoot 'setup.mjs'
    $processInfo.Arguments = '--use-system-ca "' + $scriptPath + '" ' + $Action
    $processInfo.UseShellExecute = $false
    $processInfo.RedirectStandardInput = $true
    $processInfo.RedirectStandardOutput = $true
    $processInfo.RedirectStandardError = $true
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    $processInfo.StandardOutputEncoding = $utf8
    $processInfo.StandardErrorEncoding = $utf8
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $processInfo
    try {
        $null = $process.Start()
        $outputTask = $process.StandardOutput.ReadToEndAsync()
        $errorTask = $process.StandardError.ReadToEndAsync()
        $inputWriter = New-Object System.IO.StreamWriter($process.StandardInput.BaseStream, $utf8)
        $inputWriter.Write(($Payload | ConvertTo-Json -Depth 6 -Compress))
        $inputWriter.Dispose()
        $process.WaitForExit()
        $output = $outputTask.GetAwaiter().GetResult()
        $errorOutput = $errorTask.GetAwaiter().GetResult()
        if ($process.ExitCode -ne 0) { throw $errorOutput.Trim() }
        return $output.Trim()
    } finally { $process.Dispose() }
}

function Start-DenikDatabase {
    $mode = Invoke-DenikSetup 'database-mode'
    if ($mode -eq 'docker') {
        Write-Host 'Spouštím PostgreSQL v Docker Compose a čekám na připravenost (nejvýše 120 s).'
        & docker compose --env-file .env.local -f deploy/compose.yaml up -d --wait --wait-timeout 120 database
        if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL v Dockeru se nepodařilo spustit. Ověřte Docker a obsazení portu 5432.' }
    }
}
