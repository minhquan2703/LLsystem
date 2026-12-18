param(
    [string]$Action = ""
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$AppName = "LLSYSTEM"
$Root = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $Root "backend-official"
$FrontendDir = Join-Path $Root "frontend"
$GatewayProject = Join-Path $PSScriptRoot "LLsystem.Gateway\LLsystem.Gateway.csproj"
$SiteDir = Join-Path $Root ".local\iis-site"
$LogDir = Join-Path $Root ".local\logs"
$PidDir = Join-Path $Root ".local\pids"
$PgBin = Join-Path $Root ".local\pg\.venv\Lib\site-packages\pgserver\pginstall\bin"
$PgData = Join-Path $Root ".local\pg\data"
$DevEnvFile = Join-Path $Root ".local\dev.env"
$InitSql = Join-Path $Root ".local\init-db.sql"
$IISExpress = "C:\Program Files\IIS Express\iisexpress.exe"
$IisTemplate = "C:\Program Files\IIS Express\config\templates\PersonalWebServer\applicationhost.config"
$IisConfigDir = Join-Path $Root ".local\iis"
$IisConfig = Join-Path $IisConfigDir "applicationhost.config"
$Node = (Get-Command node -ErrorAction SilentlyContinue).Source

$PgPort = 5433
$BackendPort = 8080
$WebPort = 3000
$GatewayPort = 8610
$Url = "http://localhost:$GatewayPort/"

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
New-Item -ItemType Directory -Force -Path $PidDir | Out-Null

function Read-DevEnv {
    $values = @{}
    if (Test-Path $DevEnvFile) {
        foreach ($line in Get-Content $DevEnvFile) {
            if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$') {
                $values[$matches[1]] = $matches[2]
            }
        }
    }
    return $values
}

function Use-LocalDatabase {
    $values = Read-DevEnv
    return ($values["DB_HOST"] -eq "127.0.0.1" -or $values["DB_HOST"] -eq "localhost")
}

function Use-LocalStorage {
    $values = Read-DevEnv
    return ($values["LISTENING_STORAGE_DRIVER"] -eq "local")
}

function Set-DevEnvironment {
    foreach ($entry in (Read-DevEnv).GetEnumerator()) {
        Set-Item -Path ("Env:" + $entry.Key) -Value $entry.Value
    }
}

function Test-PortListening($Port) {
    return [bool](Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}

function Get-PortPid($Port) {
    $connection = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($connection) { return $connection.OwningProcess }
    return $null
}

function Wait-Port($Port, $Seconds) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-PortListening $Port) { return $true }
        Start-Sleep -Milliseconds 500
    }
    return $false
}

function Save-Pid($Name, $ProcessId) {
    Set-Content -Path (Join-Path $PidDir "$Name.pid") -Value $ProcessId
}

function Stop-ByPidFile($Name) {
    $file = Join-Path $PidDir "$Name.pid"
    if (-not (Test-Path $file)) { return $false }
    $stored = [int](Get-Content $file -ErrorAction SilentlyContinue)
    Remove-Item $file -ErrorAction SilentlyContinue
    if ($stored -and (Get-Process -Id $stored -ErrorAction SilentlyContinue)) {
        & taskkill /PID $stored /T /F | Out-Null
        return $true
    }
    return $false
}

function Invoke-Psql($Database, $Sql) {
    $result = & "$PgBin\psql.exe" -h 127.0.0.1 -p $PgPort -U postgres -d $Database -t -A -c $Sql 2>$null
    return $result
}

function Start-Postgres {
    if (Test-PortListening $PgPort) {
        Write-Host "Postgres dang chay (cong $PgPort)" -ForegroundColor Yellow
        return $true
    }
    if (-not (Test-Path "$PgBin\pg_ctl.exe")) {
        Write-Host "Chua cai Postgres di dong o .local\pg. Xem README trong thu muc iis." -ForegroundColor Red
        return $false
    }
    Remove-Item (Join-Path $PgData "postmaster.pid") -ErrorAction SilentlyContinue
    $arguments = @("-D", "`"$PgData`"", "-o", "`"-p $PgPort`"", "-l", "`"$(Join-Path $LogDir 'postgres.log')`"", "start")
    Start-Process -FilePath "$PgBin\pg_ctl.exe" -ArgumentList $arguments -WindowStyle Hidden -RedirectStandardOutput (Join-Path $LogDir "pg_ctl.out.log") -RedirectStandardError (Join-Path $LogDir "pg_ctl.err.log") | Out-Null
    if (-not (Wait-Port $PgPort 40)) {
        Write-Host "Postgres khong khoi dong duoc, xem .local\logs\postgres.log" -ForegroundColor Red
        return $false
    }
    Start-Sleep -Seconds 2
    $exists = Invoke-Psql "postgres" "SELECT 1 FROM pg_database WHERE datname = 'llsystem'"
    if (-not $exists) {
        Invoke-Psql "postgres" "CREATE DATABASE llsystem ENCODING 'UTF8' TEMPLATE template0" | Out-Null
    }
    if (Test-Path $InitSql) {
        & "$PgBin\psql.exe" -h 127.0.0.1 -p $PgPort -U postgres -d llsystem -q -f $InitSql 2>$null | Out-Null
    }
    Write-Host "Da khoi dong Postgres (cong $PgPort)" -ForegroundColor Green
    return $true
}

function Start-Backend {
    if (Test-PortListening $BackendPort) {
        Write-Host "Backend dang chay (cong $BackendPort)" -ForegroundColor Yellow
        return $true
    }
    if (-not (Test-Path (Join-Path $BackendDir "dist\main.js"))) {
        Write-Host "Chua co dist cua backend, dang build..." -ForegroundColor Cyan
        Build-Backend | Out-Null
    }
    Set-DevEnvironment
    $process = Start-Process -FilePath $Node -ArgumentList @("dist/main") -WorkingDirectory $BackendDir -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $LogDir "backend.out.log") -RedirectStandardError (Join-Path $LogDir "backend.err.log")
    Save-Pid "backend" $process.Id
    if (-not (Wait-Port $BackendPort 120)) {
        Write-Host "Backend khong len duoc, xem .local\logs\backend.err.log" -ForegroundColor Red
        return $false
    }
    Write-Host "Da khoi dong Backend (cong $BackendPort)" -ForegroundColor Green
    return $true
}

function Start-Web {
    if (Test-PortListening $WebPort) {
        Write-Host "Web dang chay (cong $WebPort)" -ForegroundColor Yellow
        return $true
    }
    if (-not (Test-Path (Join-Path $FrontendDir ".next\BUILD_ID"))) {
        Write-Host "Chua co ban build cua web, dang build..." -ForegroundColor Cyan
        Build-Frontend | Out-Null
    }
    $env:AUTH_TRUST_HOST = "true"
    $env:NODE_ENV = "production"
    $next = Join-Path $FrontendDir "node_modules\next\dist\bin\next"
    $process = Start-Process -FilePath $Node -ArgumentList @($next, "start", "-p", "$WebPort") -WorkingDirectory $FrontendDir -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $LogDir "web.out.log") -RedirectStandardError (Join-Path $LogDir "web.err.log")
    Save-Pid "web" $process.Id
    if (-not (Wait-Port $WebPort 90)) {
        Write-Host "Web khong len duoc, xem .local\logs\web.err.log" -ForegroundColor Red
        return $false
    }
    Write-Host "Da khoi dong Web (cong $WebPort)" -ForegroundColor Green
    return $true
}

function Ensure-IisConfig {
    New-Item -ItemType Directory -Force -Path $IisConfigDir | Out-Null
    $text = [System.IO.File]::ReadAllText($IisTemplate)
    $text = $text.Replace('<section name="handlers" overrideModeDefault="Deny" />', '<section name="handlers" overrideModeDefault="Allow" />' + [Environment]::NewLine + '            <section name="aspNetCore" overrideModeDefault="Allow" />')
    $text = $text.Replace('</globalModules>', '    <add name="AspNetCoreModuleV2" image="%IIS_BIN%\Asp.Net Core Module\V2\aspnetcorev2.dll" />' + [Environment]::NewLine + '        </globalModules>')
    $text = $text.Replace('<add name="RewriteModule" />', '<add name="RewriteModule" />' + [Environment]::NewLine + '                <add name="AspNetCoreModuleV2" />')
    $text = $text.Replace('physicalPath="%IIS_SITES_HOME%\WebSite1"', 'physicalPath="' + $SiteDir + '"')
    $text = $text.Replace('bindingInformation=":8080:localhost"', 'bindingInformation="*:' + $GatewayPort + ':localhost"')
    [System.IO.File]::WriteAllText($IisConfig, $text, (New-Object System.Text.UTF8Encoding($false)))
}

function Start-Gateway {
    if (Test-PortListening $GatewayPort) {
        Write-Host "IIS Express dang chay (cong $GatewayPort)" -ForegroundColor Yellow
        return $true
    }
    if (-not (Test-Path (Join-Path $SiteDir "LLsystem.Gateway.dll"))) {
        Write-Host "Chua publish gateway, dang publish..." -ForegroundColor Cyan
        Build-Gateway | Out-Null
    }
    $env:LLSYSTEM_BACKEND_URL = "http://127.0.0.1:$BackendPort"
    $env:LLSYSTEM_WEB_URL = "http://127.0.0.1:$WebPort"
    Ensure-IisConfig
    $process = Start-Process -FilePath $IISExpress -ArgumentList @("/config:`"$IisConfig`"", "/site:WebSite1") -WindowStyle Hidden -PassThru
    Save-Pid "iis" $process.Id
    if (-not (Wait-Port $GatewayPort 40)) {
        Write-Host "IIS Express khong len duoc tren cong $GatewayPort" -ForegroundColor Red
        return $false
    }
    Write-Host "Da khoi dong IIS Express tai $Url" -ForegroundColor Green
    return $true
}

function Start-All {
    if (Use-LocalDatabase) {
        if (-not (Start-Postgres)) { return }
    }
    if (-not (Start-Backend)) { return }
    if (-not (Start-Web)) { return }
    if (-not (Start-Gateway)) { return }
    Write-Host ""
    Write-Host "$AppName dang chay tai $Url" -ForegroundColor Green
}

function Stop-All {
    $stopped = $false
    foreach ($name in @("iis", "web", "backend")) {
        if (Stop-ByPidFile $name) { $stopped = $true }
    }
    foreach ($port in @($GatewayPort, $WebPort, $BackendPort)) {
        $owner = Get-PortPid $port
        if ($owner) {
            $commandLine = (Get-CimInstance Win32_Process -Filter "ProcessId=$owner" -ErrorAction SilentlyContinue).CommandLine
            if ($commandLine -and $commandLine -like "*$Root*") {
                & taskkill /PID $owner /T /F | Out-Null
                $stopped = $true
            }
        }
    }
    if (Test-PortListening $PgPort) {
        Start-Process -FilePath "$PgBin\pg_ctl.exe" -ArgumentList @("-D", "`"$PgData`"", "-m", "fast", "-w", "stop") -WindowStyle Hidden -Wait -RedirectStandardOutput (Join-Path $LogDir "pg_stop.out.log") -RedirectStandardError (Join-Path $LogDir "pg_stop.err.log") | Out-Null
        $stopped = $true
    }
    if ($stopped) { Write-Host "Da dung $AppName." -ForegroundColor Green } else { Write-Host "$AppName hien khong chay." -ForegroundColor Yellow }
}

function Restart-All {
    Stop-All
    Start-Sleep -Seconds 2
    Start-All
}

function Show-Status {
    $components = @(
        @{ Name = "Backend (Nest)"; Port = $BackendPort },
        @{ Name = "Web (Next.js) "; Port = $WebPort },
        @{ Name = "IIS Express   "; Port = $GatewayPort }
    )
    if (Use-LocalDatabase) {
        $components = @(@{ Name = "Postgres      "; Port = $PgPort }) + $components
        Write-Host "  Che do: Postgres cuc bo (.local\dev.env)" -ForegroundColor Cyan
    } else {
        Write-Host "  Che do: Supabase (backend-official\.env)" -ForegroundColor Cyan
    }
    foreach ($component in $components) {
        if (Test-PortListening $component.Port) {
            Write-Host ("  {0} cong {1}: CHAY (PID {2})" -f $component.Name, $component.Port, (Get-PortPid $component.Port)) -ForegroundColor Green
        } else {
            Write-Host ("  {0} cong {1}: khong chay" -f $component.Name, $component.Port) -ForegroundColor Yellow
        }
    }
    if (Test-PortListening $GatewayPort) {
        try {
            $health = Invoke-RestMethod -Uri "${Url}gateway/health" -TimeoutSec 5
            Write-Host "  Gateway health: $($health.status)" -ForegroundColor Green
        } catch {
            Write-Host "  Gateway khong tra loi /gateway/health" -ForegroundColor Red
        }
    }
    Write-Host "  URL: $Url"
}

function Build-Backend {
    Write-Host "Dang build backend..." -ForegroundColor Cyan
    Push-Location $BackendDir
    & npm run build
    $code = $LASTEXITCODE
    Pop-Location
    if ($code -ne 0) { Write-Host "Build backend loi." -ForegroundColor Red; return $false }
    return $true
}

function Build-Frontend {
    Write-Host "Dang build web (mat vai phut)..." -ForegroundColor Cyan
    Push-Location $FrontendDir
    & npm run build
    $code = $LASTEXITCODE
    Pop-Location
    if ($code -ne 0) { Write-Host "Build web loi." -ForegroundColor Red; return $false }
    return $true
}

function Build-Gateway {
    Write-Host "Dang publish gateway..." -ForegroundColor Cyan
    & dotnet publish $GatewayProject -c Release -o $SiteDir
    if ($LASTEXITCODE -ne 0) { Write-Host "Publish gateway loi." -ForegroundColor Red; return $false }
    return $true
}

function Build-All {
    Stop-All
    if (-not (Build-Backend)) { return }
    if (-not (Build-Frontend)) { return }
    if (-not (Build-Gateway)) { return }
    Write-Host "Build xong. Chon 1 de chay." -ForegroundColor Green
}

function Seed-Data {
    if (Use-LocalDatabase) {
        if (-not (Start-Postgres)) { return }
    }
    Set-DevEnvironment
    Push-Location $BackendDir
    Write-Host "Tao bang (neu chua co) bang cach chay backend mot lan..." -ForegroundColor Cyan
    $wasRunning = Test-PortListening $BackendPort
    if (-not $wasRunning) { Start-Backend | Out-Null }
    if (Use-LocalDatabase) {
        & npm run dev:user
        Write-Host "Tai khoan thu: dev@llsystem.local / Dev@2026" -ForegroundColor Green
    }
    & npm run seed:listening
    Pop-Location
}

function Run-Tests {
    if (Use-LocalDatabase) {
        if (-not (Start-Postgres)) { return }
    }
    Set-DevEnvironment
    Push-Location $BackendDir
    & npx jest src/modules/listening
    & npx jest --config ./test/jest-int.json test/listening --runInBand --forceExit
    Pop-Location
}

function Show-Logs {
    foreach ($name in @("backend.err.log", "backend.out.log", "web.err.log", "postgres.log")) {
        $file = Join-Path $LogDir $name
        if (Test-Path $file) {
            Write-Host "--- $name (20 dong cuoi)" -ForegroundColor Cyan
            Get-Content $file -Tail 20
        }
    }
}

function Open-Browser {
    Start-Process $Url
}

function Show-Menu {
    Write-Host ""
    Write-Host "===============================" -ForegroundColor Cyan
    Write-Host " $AppName - IIS Express Manager" -ForegroundColor Cyan
    Write-Host "===============================" -ForegroundColor Cyan
    Write-Host " URL : $Url"
    Write-Host " Path: $Root"
    Write-Host ""
    Write-Host " 1. Start        (Postgres + Backend + Web + IIS Express)"
    Write-Host " 2. Stop"
    Write-Host " 3. Restart"
    Write-Host " 4. Status"
    Write-Host " 5. Mo trinh duyet"
    Write-Host " 6. Build lai tat ca (backend, web, gateway)"
    Write-Host " 7. Tao tai khoan thu + nap bai nghe chep"
    Write-Host " 8. Chay test (unit + tich hop)"
    Write-Host " 9. Xem log gan nhat"
    Write-Host " 0. Thoat"
    Write-Host "==============================="
}

function Invoke-Action($Name) {
    switch ($Name) {
        "start" { Start-All }
        "stop" { Stop-All }
        "restart" { Restart-All }
        "status" { Show-Status }
        "open" { Open-Browser }
        "build" { Build-All }
        "seed" { Seed-Data }
        "test" { Run-Tests }
        "logs" { Show-Logs }
        default { Write-Host "Lenh khong hop le: $Name" -ForegroundColor Red }
    }
}

if ($Action -ne "") {
    Invoke-Action $Action
    exit 0
}

while ($true) {
    Show-Menu
    $selection = (Read-Host "Chon so").Trim()
    switch ($selection) {
        "1" { Start-All }
        "2" { Stop-All }
        "3" { Restart-All }
        "4" { Show-Status }
        "5" { Open-Browser }
        "6" { Build-All }
        "7" { Seed-Data }
        "8" { Run-Tests }
        "9" { Show-Logs }
        "0" { break }
        default { Write-Host "Lua chon khong hop le." -ForegroundColor Red }
    }
    if ($selection -eq "0") { break }
    Write-Host ""
    Write-Host "Nhan Enter de tiep tuc..." -NoNewline
    Read-Host | Out-Null
}
