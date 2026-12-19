<#
.SYNOPSIS
Zero-downtime static bearer token rotation helper for RepoTracker Worker secrets.

.DESCRIPTION
For deployments still using legacy static Worker secrets (MACHINE_TOKENS_JSON or
MCP_TOKEN_HASH), this script reads existing SHA-256 hashes (never raw tokens),
writes an overlap secret via Wrangler, updates the target token store, and cuts
over to the new hash. Defaults to dry-run; pass -Apply to perform live updates.

Note: For most deployments, D1-managed pairing codes (`repotracker pair`) and
scoped D1 MCP tokens (Settings -> MCP Tokens) are recommended over static env secrets.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("local", "ssh", "mcp")]
    [string]$Target,

    [Parameter(Mandatory = $true)]
    [string]$ServerUrl,

    [string]$AccountId = $env:CLOUDFLARE_ACCOUNT_ID,
    [string]$MachineId = "",
    [string]$SshHost = "",
    [string]$SshMachineId = "",
    [switch]$Apply,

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

function Assert-ExpectedWranglerAccount {
    if ($AccountId) {
        $env:CLOUDFLARE_ACCOUNT_ID = $AccountId
    }
    Push-Location $WorkerDir
    try {
        $whoami = (npx wrangler whoami 2>&1 | Out-String)
        if ($LASTEXITCODE -ne 0) {
            throw "wrangler whoami failed: $whoami"
        }
        if ($AccountId -and ($whoami -notmatch [regex]::Escape($AccountId))) {
            throw "Refusing to touch Cloudflare: 'wrangler whoami' did not match AccountId $AccountId."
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
Write-Host "Worker: $ServerUrl$(if ($AccountId) { " (account pinned to $AccountId)" } else { "" })"

if ($Target -eq "mcp") {
    if (-not $Apply) {
        Write-Host ""
        Write-Host "Planned steps for static MCP_TOKEN_HASH rotation:"
        Write-Host "  1. Verify 'wrangler whoami' points to your Cloudflare account."
        Write-Host "  2. Generate a fresh 256-bit bearer token in memory (not printed to console)."
        Write-Host "  3. Compute SHA-256 hex digest and run 'npx wrangler secret put MCP_TOKEN_HASH'."
        Write-Host "  4. Copy new token to clipboard so you can save it in your MCP client."
        Write-Host "  5. Verify GET /v1/machines returns 200 with new token and 401 with invalid token."
        exit 0
    }

    Assert-ExpectedWranglerAccount
    $newToken = New-RandomToken
    $newHash = Get-Sha256Hex $newToken
    Invoke-WranglerSecretPut -SecretName "MCP_TOKEN_HASH" -SecretValue $newHash
    Set-Clipboard -Value $newToken
    Write-Host "Updated MCP_TOKEN_HASH on Cloudflare."
    Write-Host "Copied the new MCP bearer token to the Windows clipboard (not printed)."
    Read-Host "Update the bearer token in your MCP client, then press Enter to verify" | Out-Null
    Test-WorkerAuth -Token $newToken -ExpectedStatus 200 -Label "New MCP bearer token"
    Test-WorkerAuth -Token (New-RandomToken) -ExpectedStatus 401 -Label "Unlisted token rejected"
    exit 0
}

if (-not $MachineId) {
    throw "Pass -MachineId <local-machine-slug> when rotating machine static tokens."
}

$localHash = (& $cli token hash).Trim().ToLowerInvariant()
if ($LASTEXITCODE -ne 0) {
    throw "Failed to read local token hash via '$cli token hash'."
}
Assert-Sha256Hash -Hash $localHash -Label $MachineId

$sshHash = $null
$sshCmd = 'bash -lc "set -a; [ -f ~/.config/repotracker/token.env ] && . ~/.config/repotracker/token.env; set +a; ~/.local/bin/repotracker token hash"'
if ($SshHost) {
    if (-not $SshMachineId) {
        throw "Pass -SshMachineId <remote-machine-slug> whenever -SshHost is provided."
    }
    $sshHash = (ssh $SshHost $sshCmd).Trim().ToLowerInvariant()
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to read remote token hash over SSH from '$SshHost'."
    }
    Assert-Sha256Hash -Hash $sshHash -Label $SshMachineId
}
elseif ($Target -eq "ssh") {
    throw "Pass -SshHost <host> and -SshMachineId <slug> when -Target is 'ssh'."
}

$targetKey = if ($Target -eq "local") { $MachineId } else { $SshMachineId }
$oldTargetHash = if ($Target -eq "local") { $localHash } else { $sshHash }

Write-Host "Resolved existing hashes (sha256 prefix only):"
Write-Host "  ${MachineId}: $($localHash.Substring(0, 12))..."
if ($sshHash) {
    Write-Host "  ${SshMachineId}: $($sshHash.Substring(0, 12))..."
}

if (-not $Apply) {
    Write-Host ""
    Write-Host "Planned steps for machine token rotation ($targetKey):"
    Write-Host "  1. Verify 'wrangler whoami' matches your Cloudflare account."
    Write-Host "  2. Put MACHINE_TOKENS_JSON with overlap array [$($oldTargetHash.Substring(0, 12))..., <new_hash>]."
    Write-Host "  3. Verify new token returns HTTP 200 on GET /v1/machines."
    Write-Host "  4. Update $targetKey token store (OS keychain locally or ~/.config/repotracker/token.env over SSH)."
    Write-Host "  5. Confirm '$targetKey' token hash matches <new_hash>."
    Write-Host "  6. Cut over MACHINE_TOKENS_JSON to single hash [<new_hash>] and verify HTTP 200 + 401 rejection."
    exit 0
}

Assert-ExpectedWranglerAccount
$newToken = New-RandomToken
$newHash = Get-Sha256Hex $newToken

$overlapMap = @{ $MachineId = $localHash }
if ($sshHash) {
    $overlapMap[$SshMachineId] = $sshHash
}
$overlapMap[$targetKey] = @($oldTargetHash, $newHash)
$overlapJson = $overlapMap | ConvertTo-Json -Compress

Write-Host "Step 1/4: Writing overlap MACHINE_TOKENS_JSON to Cloudflare..."
Invoke-WranglerSecretPut -SecretName "MACHINE_TOKENS_JSON" -SecretValue $overlapJson
Start-Sleep -Seconds 2
Test-WorkerAuth -Token $newToken -ExpectedStatus 200 -Label "Overlap new token accepted"

Write-Host "Step 2/4: Updating token on $targetKey..."
if ($Target -eq "local") {
    $newToken | & $cli token set
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to store new token in OS keychain."
    }
    $verifyHash = (& $cli token hash).Trim().ToLowerInvariant()
}
else {
    $envLine = "REPOTRACKER_TOKEN=$newToken`n"
    $remoteUpdate = 'bash -lc "umask 077 && cat > ~/.config/repotracker/token.env.tmp && chmod 600 ~/.config/repotracker/token.env.tmp && mv ~/.config/repotracker/token.env.tmp ~/.config/repotracker/token.env"'
    $envLine | ssh $SshHost $remoteUpdate
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to write updated ~/.config/repotracker/token.env on $SshHost."
    }
    $verifyHash = (ssh $SshHost $sshCmd).Trim().ToLowerInvariant()
}
if ($verifyHash -ne $newHash) {
    throw "Post-update token hash mismatch on $targetKey."
}
Write-Host "  [ok] $targetKey now hashes to $($verifyHash.Substring(0, 12))..."

Write-Host "Step 3/4: Cutting over MACHINE_TOKENS_JSON (dropping old hash)..."
$cutoverMap = @{
    $MachineId = if ($Target -eq "local") { $newHash } else { $localHash }
}
if ($sshHash) {
    $cutoverMap[$SshMachineId] = if ($Target -eq "ssh") { $newHash } else { $sshHash }
}
$cutoverJson = $cutoverMap | ConvertTo-Json -Compress
Invoke-WranglerSecretPut -SecretName "MACHINE_TOKENS_JSON" -SecretValue $cutoverJson
Start-Sleep -Seconds 2

Write-Host "Step 4/4: Verifying final auth state..."
Test-WorkerAuth -Token $newToken -ExpectedStatus 200 -Label "New token active"
Test-WorkerAuth -Token (New-RandomToken) -ExpectedStatus 401 -Label "Other token rejected"
Write-Host "Rotation complete for $targetKey."
