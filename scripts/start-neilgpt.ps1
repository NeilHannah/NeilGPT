param(
    [int]$ReadinessTimeoutSeconds = 45
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$BackendRoot = Join-Path $ProjectRoot 'backend'
$FrontendRoot = Join-Path $ProjectRoot 'frontend'
$BrokerRoot = Join-Path (Split-Path -Parent $ProjectRoot) 'broker'
$Python = Join-Path $ProjectRoot '.venv\Scripts\python.exe'
$Npm = (Get-Command 'npm.cmd' -ErrorAction SilentlyContinue).Source
$LogRoot = Join-Path ([System.IO.Path]::GetTempPath()) 'NeilGPT\logs'

function Stop-WithMessage([string]$Message) {
    Write-Host "NeilGPT launcher: $Message" -ForegroundColor Red
    exit 1
}

foreach ($RequiredPath in @($Python, (Join-Path $BrokerRoot 'pepper_broker'), (Join-Path $FrontendRoot 'node_modules'))) {
    if (-not (Test-Path -LiteralPath $RequiredPath)) {
        Stop-WithMessage "Required path not found: $RequiredPath. No packages or environments were installed."
    }
}
if (-not $Npm) { Stop-WithMessage 'npm.cmd was not found on PATH. Install/configure Node.js separately; execution policy was not changed.' }

$Listeners = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
foreach ($Port in @(8766, 5173)) {
    $Existing = @($Listeners | Where-Object { $_.Port -eq $Port })
    if ($Existing.Count -gt 0) {
        $Owners = @()
        try {
            $Connections = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction Stop
            $Owners = @($Connections | ForEach-Object {
                $Process = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue
                if ($Process) { "$($Process.ProcessName) (PID $($Process.Id))" }
            } | Select-Object -Unique)
        } catch { }
        $OwnerText = if ($Owners.Count) { $Owners -join ', ' } else { 'process identity unavailable' }
        Stop-WithMessage "Port $Port is already occupied ($OwnerText). Nothing was stopped or reconfigured. Inspect it and close/reuse it explicitly before launching NeilGPT."
    }
}

New-Item -ItemType Directory -Path $LogRoot -Force | Out-Null
$env:PEPPER_BROKER_ROOT = $BrokerRoot
$ExistingPythonPath = $env:PYTHONPATH
$env:PYTHONPATH = if ($ExistingPythonPath) { "$BackendRoot;$BrokerRoot;$ExistingPythonPath" } else { "$BackendRoot;$BrokerRoot" }

function Start-DetachedService([string]$Name, [string]$Command, [string]$WorkingDirectory) {
    $StartInfo = [System.Diagnostics.ProcessStartInfo]::new()
    $StartInfo.FileName = $env:ComSpec
    # cmd performs file redirection for the service while ProcessStartInfo gives
    # it a private stdin pipe. Closing that pipe immediately prevents console input
    # from being inherited by cmd or any service process it launches.
    $StartInfo.Arguments = '/d /s /c "' + $Command + '"'
    $StartInfo.WorkingDirectory = $WorkingDirectory
    $StartInfo.UseShellExecute = $false
    $StartInfo.RedirectStandardInput = $true
    $StartInfo.CreateNoWindow = $true
    $StartInfo.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden

    $Process = [System.Diagnostics.Process]::new()
    $Process.StartInfo = $StartInfo
    if (-not $Process.Start()) { throw "Windows did not start the $Name process." }
    $Process.StandardInput.Close()
    return $Process
}

try {
    $BackendCommand = '"{0}" -m uvicorn neilgpt.app:app --app-dir "{1}" --host 127.0.0.1 --port 8766 1>"{2}" 2>"{3}"' -f `
        $Python, $BackendRoot, (Join-Path $LogRoot 'backend.stdout.log'), (Join-Path $LogRoot 'backend.stderr.log')
    $BackendProcess = Start-DetachedService -Name 'NeilGPT backend' -Command $BackendCommand -WorkingDirectory $BackendRoot

    $FrontendCommand = '"{0}" run dev -- --host 127.0.0.1 1>"{1}" 2>"{2}"' -f `
        $Npm, (Join-Path $LogRoot 'frontend.stdout.log'), (Join-Path $LogRoot 'frontend.stderr.log')
    $FrontendProcess = Start-DetachedService -Name 'NeilGPT frontend' -Command $FrontendCommand -WorkingDirectory $FrontendRoot
} catch {
    Stop-WithMessage "Could not start a service: $($_.Exception.Message). Logs (if created): $LogRoot"
}

$Deadline = (Get-Date).AddSeconds($ReadinessTimeoutSeconds)
$BackendReady = $false
$FrontendReady = $false
while ((Get-Date) -lt $Deadline -and (-not $BackendReady -or -not $FrontendReady)) {
    if (-not $BackendProcess.HasExited) {
        try {
            $Health = Invoke-RestMethod -Uri 'http://127.0.0.1:8766/api/health' -TimeoutSec 2
            $BackendReady = $Health.status -eq 'ok'
        } catch { }
    }
    if (-not $FrontendProcess.HasExited) {
        try {
            $FrontendResponse = Invoke-WebRequest -Uri 'http://127.0.0.1:5173/' -TimeoutSec 2 -UseBasicParsing
            $FrontendReady = $FrontendResponse.StatusCode -eq 200
        } catch { }
    }
    if (-not $BackendReady -or -not $FrontendReady) { Start-Sleep -Seconds 1 }
}

if (-not $BackendReady -or -not $FrontendReady) {
    Stop-WithMessage "Readiness check failed (backend=$BackendReady, frontend=$FrontendReady). No processes were killed. Inspect logs in $LogRoot and PIDs $($BackendProcess.Id), $($FrontendProcess.Id)."
}

Write-Host "NeilGPT ready: http://127.0.0.1:5173"
Write-Host "Backend health: http://127.0.0.1:8766/api/health"
Write-Host "Logs: $LogRoot"
try { Start-Process 'http://127.0.0.1:5173' } catch { Write-Host 'Browser did not open automatically; use the URL above.' -ForegroundColor Yellow }
