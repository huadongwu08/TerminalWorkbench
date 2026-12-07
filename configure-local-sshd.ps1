param(
  [Parameter(Mandatory=$true)][ValidateRange(1,65535)][int]$Port,
  [Parameter(Mandatory=$true)][string]$ResultFile,
  [Parameter(Mandatory=$true)][string]$PublicKeyBase64,
  [Parameter(Mandatory=$true)][string]$TargetUser,
  [Parameter(Mandatory=$true)][string]$TargetProfile
)

$ErrorActionPreference = 'Stop'
$configPath = Join-Path $env:ProgramData 'ssh\sshd_config'
$sshdPath = Join-Path $env:WINDIR 'System32\OpenSSH\sshd.exe'
$configBackup = $null
$authorizedBackup = $null
$configChanged = $false
$authorizedChanged = $false
$authorizedPath = $null
$authorizedCreated = $false

function Write-Result([bool]$Ok,[string]$Message,[string]$ConfigBackup,[string]$KeyBackup) {
  $value = @{ ok=$Ok; message=$Message; configBackup=$ConfigBackup; authorizedKeysBackup=$KeyBackup } | ConvertTo-Json -Compress
  [System.IO.File]::WriteAllText($ResultFile,$value,([System.Text.UTF8Encoding]::new($false)))
}

try {
  if (-not (Test-Path -LiteralPath $configPath -PathType Leaf)) { throw "OpenSSH Server configuration not found: $configPath. Install Windows OpenSSH Server first." }
  if (-not (Test-Path -LiteralPath $sshdPath -PathType Leaf)) { throw "sshd.exe not found: $sshdPath. Install Windows OpenSSH Server first." }
  $service = Get-Service -Name sshd -ErrorAction Stop
  $publicKey = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($PublicKeyBase64)).Trim()
  if ($publicKey -notmatch '^ssh-ed25519\s+[A-Za-z0-9+/=]+(?:\s+.*)?$') { throw 'The remote host returned an invalid Ed25519 public key.' }
  $keyBlob = ($publicKey -split '\s+')[1]

  $original = [System.IO.File]::ReadAllText($configPath)
  $lines = [System.Collections.Generic.List[string]]::new()
  foreach ($line in ($original -split "\r?\n")) { $lines.Add($line) }
  $firstPort = -1
  $firstPubkey = -1
  for ($i=0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match '^\s*#?\s*Port\s+\d+.*$') {
      if ($firstPort -lt 0) { $firstPort = $i; $lines[$i] = "Port $Port" }
      else { $lines[$i] = '# Terminal Workbench disabled previous Port: ' + $lines[$i].Trim() }
    }
    if ($lines[$i] -match '^\s*#?\s*PubkeyAuthentication\s+\S+.*$') {
      if ($firstPubkey -lt 0) { $firstPubkey = $i; $lines[$i] = 'PubkeyAuthentication yes' }
      else { $lines[$i] = '# Terminal Workbench disabled previous PubkeyAuthentication: ' + $lines[$i].Trim() }
    }
  }
  if ($firstPort -lt 0) { $lines.Add("Port $Port") }
  if ($firstPubkey -lt 0) { $lines.Add('PubkeyAuthentication yes') }
  $newline = [Environment]::NewLine
  $updated = [string]::Join($newline,$lines) + $newline
  if ($updated -ne $original) {
    $configBackup = $configPath + '.bak.terminal-workbench-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
    Copy-Item -LiteralPath $configPath -Destination $configBackup
    [System.IO.File]::WriteAllText($configPath,$updated,([System.Text.UTF8Encoding]::new($false)))
    $configChanged = $true
  }
  & $sshdPath -t -f $configPath
  if ($LASTEXITCODE -ne 0) { throw 'sshd configuration validation failed' }

  $targetAccount = $TargetUser
  if ($targetAccount -notmatch '\\') { $targetAccount = $env:COMPUTERNAME + '\' + $targetAccount }
  $targetSid = ([System.Security.Principal.NTAccount]::new($targetAccount)).Translate([System.Security.Principal.SecurityIdentifier]).Value
  $adminSid = [System.Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
  $isAdmin = $false
  try { $isAdmin = @(Get-LocalGroupMember -SID $adminSid -ErrorAction Stop | Where-Object { $_.SID.Value -eq $targetSid }).Count -gt 0 } catch {}
  try {
    $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
    if ($identity.User.Value -eq $targetSid) {
      $principal = [System.Security.Principal.WindowsPrincipal]::new($identity)
      $isAdmin = $isAdmin -or $principal.IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)
    }
  } catch {}
  if ($isAdmin) {
    $authorizedPath = Join-Path $env:ProgramData 'ssh\administrators_authorized_keys'
  } else {
    $userSshDirectory = Join-Path $TargetProfile '.ssh'
    if (-not (Test-Path -LiteralPath $userSshDirectory)) { New-Item -ItemType Directory -Path $userSshDirectory -Force | Out-Null }
    $authorizedPath = Join-Path $userSshDirectory 'authorized_keys'
  }
  $existingKeys = ''
  if (Test-Path -LiteralPath $authorizedPath -PathType Leaf) { $existingKeys = [System.IO.File]::ReadAllText($authorizedPath) }
  if (-not $existingKeys.Contains($keyBlob)) {
    if (Test-Path -LiteralPath $authorizedPath -PathType Leaf) {
      $authorizedBackup = $authorizedPath + '.bak.terminal-workbench-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
      Copy-Item -LiteralPath $authorizedPath -Destination $authorizedBackup
    } else { $authorizedCreated = $true }
    $entry = 'from="127.0.0.1" ' + $publicKey
    $newKeys = $existingKeys.TrimEnd([char]13,[char]10)
    if ($newKeys.Length -gt 0) { $newKeys += $newline }
    [System.IO.File]::WriteAllText($authorizedPath,($newKeys + $entry + $newline),([System.Text.UTF8Encoding]::new($false)))
    $authorizedChanged = $true
  }
  $icacls = Join-Path $env:WINDIR 'System32\icacls.exe'
  if ($isAdmin) {
    & $icacls $authorizedPath '/inheritance:r' '/grant:r' '*S-1-5-32-544:(F)' '*S-1-5-18:(F)' '/c' | Out-Null
  } else {
    $userAce = '*' + $targetSid + ':(R)'
    & $icacls $authorizedPath '/inheritance:r' '/grant:r' $userAce '*S-1-5-18:(F)' '/c' | Out-Null
  }
  if ($LASTEXITCODE -ne 0) { throw 'Could not set secure permissions on authorized_keys.' }

  if ($configChanged) {
    Restart-Service -Name sshd -Force
    $service = Get-Service -Name sshd
    if ($service.Status -ne 'Running') { throw 'sshd did not return to the running state after restart' }
  } elseif ($service.Status -ne 'Running') {
    Start-Service -Name sshd
  }
  Write-Result $true "Local SSH port set to $Port and passwordless key access configured for $TargetUser" $configBackup $authorizedBackup
  exit 0
} catch {
  $message = $_.Exception.Message
  if ($authorizedChanged -and $authorizedBackup -and (Test-Path -LiteralPath $authorizedBackup)) {
    try { Copy-Item -LiteralPath $authorizedBackup -Destination $authorizedPath -Force } catch {}
  } elseif ($authorizedChanged -and $authorizedCreated -and $authorizedPath) {
    try { Remove-Item -LiteralPath $authorizedPath -Force } catch {}
  }
  if ($configChanged -and $configBackup -and (Test-Path -LiteralPath $configBackup)) {
    try {
      Copy-Item -LiteralPath $configBackup -Destination $configPath -Force
      Restart-Service -Name sshd -Force -ErrorAction SilentlyContinue
    } catch {}
  }
  Write-Result $false $message $configBackup $authorizedBackup
  exit 1
}
