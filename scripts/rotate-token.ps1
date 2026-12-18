<#
.SYNOPSIS
Zero-downtime bearer token rotation helper for RepoTracker Worker secrets.

.DESCRIPTION
Reads existing machine token SHA-256 hashes (never raw tokens) using
`repotracker token hash`, writes an overlap `[old, new]` secret to Cloudflare
Wrangler (personal account pinned), updates the target machine, and cuts over
to `[new]` only. Defaults to dry-run; pass -Apply to perform live updates.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("colt-shine", "pendragon", "mcp")]
    [string]$Target,

    [switch]$Apply,

    [string]$AccountId = "4d6f253ea9728a32ddb670e8289f7e2b",
    [string]$ServerUrl = "https://repotracker.repotracker-worker.workers.dev",
    [string]$RepoTrackerExe = (Join-Path $PSScriptRoot "..\target\release\repotracker.exe"),
    [string]$WorkerDir = (Join-Path $PSScriptRoot "..\worker")
)

$ErrorActionPreference = "Stop"

function Resolve-CliPath {
    if (Test-Path $RepoTrackerExe) {
        return (Resolve-Path $RepoTrackerExe).Path
    }
    $cmd = Get-Command repotracker -ErrorAction SilentlyContinue
    if ($cmd) {
        return $cmd.Source
    }
    throw "repotracker CLI not found at '$RepoTrackerExe' or on PATH. Run 'cargo build --release -p repotracker-cli' first."
}

function Get-Sha256Hex([string]$Value) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($Value)
        $hashBytes = $sha.ComputeHash($bytes)
        return ([System.BitConverter]::ToString($hashBytes)).Replace("-", "").ToLowerInvariant()
    }
    finally {
        $sha.Dispose()
    }
}

function New-RandomToken {
    $bytes = [System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
    return ([System.BitConverter]::ToString($bytes)).Replace("-", "").ToLowerInvariant()
}

function Assert-Sha256Hash([string]$Hash, [string]$Label) {
    if ($Hash -notmatch '^[0-9a-f]{64}$') {
        throw "Invalid SHA-256 hex digest for $Label."
    }
}

function Invoke-WranglerSecretPut([string]$SecretName, [string]$SecretValue) {
    Push-Location $WorkerDir
    try {
        $SecretValue | npx wrangler secret put $SecretName
        if ($LASTEXITCODE -ne 0) {
            throw "wrangler secret put $SecretName failed with exit code $LASTEXITCODE"
        }
    }
    finally {
        Pop-Location
    }
}

function Assert-PersonalWranglerAccount {
    $env:CLOUDFLARE_ACCOUNT_ID = $AccountId
    Push-Location $WorkerDir
    try {
        $whoami = (npx wrangler whoami 2>&1 | Out-String)
        if ($LASTEXITCODE -ne 0) {
            throw "wrangler whoami failed: $whoami"
        }
        if ($whoami -match 'wellforce' -or $whoami -notmatch [regex]::Escape($AccountId)) {
            throw "Refusing to touch Cloudflare: unexpected account in 'wrangler whoami'. Expected personal account $AccountId."
        }
    }
    finally {
        Pop-Location
    }
}

function Test-WorkerAuth([string]$Token, [int]$ExpectedStatus, [string]$Label) {
    $uri = "$($ServerUrl.TrimEnd('/'))/v1/machines"
    $status = 0
    try {
        $resp = Invoke-WebRequest -Uri $uri -Headers @{ Authorization = "Bearer $Token" } -Method Get -SkipHttpErrorCheck
        $status = [int]$resp.StatusCode
    }
    catch {
        throw "Auth check '$Label' failed to reach ${uri}: $_"
    }
    if ($status -ne $ExpectedStatus) {
        throw "Auth check '$Label' returned HTTP $status (expected $ExpectedStatus)."
    }
    Write-Host "  [ok] $Label -> HTTP $status"
}

$cli = Resolve-CliPath
Write-Host "Target: $Target | Mode: $(if ($Apply) { 'APPLY (live)' } else { 'DRY RUN (no changes)' })"
Write-Host "CLI:    $cli"
Write-Host "Worker: $ServerUrl (account pinned to $AccountId)"

if ($Target -eq "mcp") {
    if (-not $Apply) {
        Write-Host ""
        Write-Host "Planned steps for MCP token rotation:"
        Write-Host "  1. Verify 'wrangler whoami' matches personal account $AccountId."
        Write-Host "  2. Generate fresh 256-bit bearer token in memory (not printed to console)."
        Write-Host "  3. Compute SHA-256 hex digest and run 'npx wrangler secret put MCP_TOKEN_HASH'."
        Write-Host "  4. Copy new token to clipboard so Brandon can save it in Wellforce MCP hub."
        Write-Host "  5. Verify GET /v1/machines returns 200 with new token and 401 with invalid token."
        exit 0
    }

    Assert-PersonalWranglerAccount
    $newToken = New-RandomToken
    $newHash = Get-Sha256Hex $newToken
    Invoke-WranglerSecretPut -SecretName "MCP_TOKEN_HASH" -SecretValue $newHash
    Set-Clipboard -Value $newToken
    Write-Host "Updated MCP_TOKEN_HASH on Cloudflare."
    Write-Host "Copied the new MCP bearer token to the Windows clipboard (not printed)."
    Read-Host "Update the bearer token in Wellforce MCP hub, then press Enter to verify" | Out-Null
    Test-WorkerAuth -Token $newToken -ExpectedStatus 200 -Label "New MCP bearer token"
    Test-WorkerAuth -Token (New-RandomToken) -ExpectedStatus 401 -Label "Unlisted token rejected"
    exit 0
}

$coltHash = (& $cli token hash).Trim().ToLowerInvariant()
if ($LASTEXITCODE -ne 0) {
    throw "Failed to read local Colt-Shine token hash via '$cli token hash'."
}
Assert-Sha256Hash -Hash $coltHash -Label "colt-shine"

$pendragonCmd = 'bash -lc "set -a; [ -f ~/.config/repotracker/token.env ] && . ~/.config/repotracker/token.env; set +a; ~/.local/bin/repotracker token hash"'
$pendragonHash = (ssh pendragon $pendragonCmd).Trim().ToLowerInvariant()
if ($LASTEXITCODE -ne 0) {
    throw "Failed to read Pendragon token hash over SSH."
}
Assert-Sha256Hash -Hash $pendragonHash -Label "pendragon"

$oldTargetHash = if ($Target -eq "colt-shine") { $coltHash } else { $pendragonHash }
Write-Host "Resolved existing hashes (sha256 prefix only):"
Write-Host "  colt-shine: $($coltHash.Substring(0, 12))..."
Write-Host "  pendragon:  $($pendragonHash.Substring(0, 12))..."

if (-not $Apply) {
    Write-Host ""
    Write-Host "Planned steps for machine token rotation ($Target):"
    Write-Host "  1. Verify 'wrangler whoami' matches personal account $AccountId."
    Write-Host "  2. Put MACHINE_TOKENS_JSON with overlap array [$($oldTargetHash.Substring(0, 12))..., <new_hash>]."
    Write-Host "  3. Verify new token returns HTTP 200 on GET /v1/machines."
    Write-Host "  4. Update $Target token store (keychain on colt-shine / token.env mode 0600 on pendragon)."
    Write-Host "  5. Confirm '$Target' token hash matches <new_hash>."
    Write-Host "  6. Cut over MACHINE_TOKENS_JSON to single hash [<new_hash>] and verify HTTP 200 + 401 rejection."
    exit 0
}

Assert-PersonalWranglerAccount
$newToken = New-RandomToken
$newHash = Get-Sha256Hex $newToken

$overlapMap = @{
    "colt-shine" = $coltHash
    "pendragon"  = $pendragonHash
}
$overlapMap[$Target] = @($oldTargetHash, $newHash)
$overlapJson = $overlapMap | ConvertTo-Json -Compress

Write-Host "Step 1/4: Writing overlap MACHINE_TOKENS_JSON to Cloudflare..."
Invoke-WranglerSecretPut -SecretName "MACHINE_TOKENS_JSON" -SecretValue $overlapJson
Start-Sleep -Seconds 2
Test-WorkerAuth -Token $newToken -ExpectedStatus 200 -Label "Overlap new token accepted"

Write-Host "Step 2/4: Updating token on $Target..."
if ($Target -eq "colt-shine") {
    $newToken | & $cli token set
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to store new token in Colt-Shine OS keychain."
    }
    $verifyHash = (& $cli token hash).Trim().ToLowerInvariant()
}
else {
    $envLine = "REPOTRACKER_TOKEN=$newToken`n"
    $remoteUpdate = 'bash -lc "umask 077 && cat > ~/.config/repotracker/token.env.tmp && chmod 600 ~/.config/repotracker/token.env.tmp && mv ~/.config/repotracker/token.env.tmp ~/.config/repotracker/token.env"'
    $envLine | ssh pendragon $remoteUpdate
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to write updated ~/.config/repotracker/token.env on Pendragon."
    }
    $verifyHash = (ssh pendragon $pendragonCmd).Trim().ToLowerInvariant()
}
if ($verifyHash -ne $newHash) {
    throw "Post-update token hash mismatch on $Target."
}
Write-Host "  [ok] $Target now hashes to $($verifyHash.Substring(0, 12))..."

Write-Host "Step 3/4: Cutting over MACHINE_TOKENS_JSON (dropping old hash)..."
$cutoverMap = @{
    "colt-shine" = if ($Target -eq "colt-shine") { $newHash } else { $coltHash }
    "pendragon"  = if ($Target -eq "pendragon") { $newHash } else { $pendragonHash }
}
$cutoverJson = $cutoverMap | ConvertTo-Json -Compress
Invoke-WranglerSecretPut -SecretName "MACHINE_TOKENS_JSON" -SecretValue $cutoverJson
Start-Sleep -Seconds 2

Write-Host "Step 4/4: Verifying final auth state..."
Test-WorkerAuth -Token $newToken -ExpectedStatus 200 -Label "New token active"
Test-WorkerAuth -Token (New-RandomToken) -ExpectedStatus 401 -Label "Other token rejected"
Write-Host "Rotation complete for $Target."
