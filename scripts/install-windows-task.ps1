[CmdletBinding()]
param(
    [switch]$Apply,
    [int]$IntervalMinutes = 30,
    [string]$TaskName = "RepoTrackerScan",
    [string]$BinaryPath = ""
)

$ErrorActionPreference = "Stop"

if (-not $BinaryPath) {
    $candidates = @(
        @(
            (Join-Path $PSScriptRoot "..\target\release\repotrackerw.exe"),
            (Join-Path $env:USERPROFILE ".cargo\bin\repotrackerw.exe"),
            (Get-Command repotrackerw.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
            (Join-Path $PSScriptRoot "..\target\release\repotracker.exe"),
            (Join-Path $env:USERPROFILE ".cargo\bin\repotracker.exe"),
            (Get-Command repotracker.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue)
        ) | Where-Object { $_ -and (Test-Path $_) }
    )

    if ($candidates.Count -gt 0) {
        $BinaryPath = (Resolve-Path $candidates[0]).Path
    }
}

$isWindowlessBinary = $BinaryPath -and ([System.IO.Path]::GetFileName($BinaryPath) -ieq "repotrackerw.exe")
if (-not $BinaryPath) {
    $launchMode = "N/A"
} elseif ($isWindowlessBinary) {
    $executeTarget = $BinaryPath
    $executeArgs = "scan --push"
    $launchMode = "Silent GUI-subsystem binary (no console window)"
} else {
    $executeTarget = "conhost.exe"
    $executeArgs = "--headless `"$BinaryPath`" scan --push"
    $launchMode = "Headless console host via conhost.exe --headless (build repotrackerw.exe for native silent launch)"
}

$configPath = Join-Path $env:APPDATA "RepoTracker\config.json"
$currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name

Write-Host "RepoTracker Windows Scheduled Task Plan"
Write-Host "  Task Name : $TaskName"
Write-Host "  Run As    : $currentUser (never SYSTEM)"
Write-Host "  Interval  : Every $IntervalMinutes minutes"
Write-Host "  Binary    : $(if ($BinaryPath) { $BinaryPath } else { 'MISSING - build repotrackerw.exe / repotracker.exe first' })"
Write-Host "  Launch    : $launchMode"
Write-Host "  Config    : $configPath (exists: $(Test-Path $configPath))"

if (-not $BinaryPath) {
    throw "Cannot locate repotrackerw.exe or repotracker.exe. Build with: cargo build --release -p repotracker-cli"
}
if (-not (Test-Path $configPath)) {
    throw "Config not found at $configPath. Run repotracker config add-root and set --server-url first."
}

$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "  Status    : Task already exists (will update if -Apply is passed)"
} else {
    Write-Host "  Status    : Task does not exist yet (will create if -Apply is passed)"
}

if (-not $Apply) {
    Write-Host "`nDry-run complete (no changes applied). Re-run with -Apply to install."
    exit 0
}

$action = New-ScheduledTaskAction -Execute $executeTarget -Argument $executeArgs
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
    -RepetitionInterval (New-TimeSpan -Minutes $IntervalMinutes)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $currentUser -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "Installed scheduled task '$TaskName' running silently as '$currentUser'."
