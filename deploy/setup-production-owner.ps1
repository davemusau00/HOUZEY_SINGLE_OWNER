[CmdletBinding()]
param(
    [string]$KeyPath = (Join-Path ([Environment]::GetFolderPath('UserProfile')) '.ssh\id_ed25519'),
    [switch]$ReplaceInvitation
)

$ErrorActionPreference = 'Stop'
$ssh = Get-Command ssh.exe -CommandType Application -ErrorAction Stop
$key = Get-Item -LiteralPath $KeyPath
if ($key -isnot [IO.FileInfo]) {
    throw 'KeyPath must point to your production SSH private key file.'
}

$setupMode = if ($ReplaceInvitation) { '--replace-invitation' } else { '--interactive' }
$remoteCommand = @(
    'sudo -u houzey env'
    'HOUZEY_LOCAL_PORT=4188'
    'HOUZEY_LOCAL_DB=/var/lib/houzey/pilot.sqlite'
    'HOUZEY_PUBLIC_ORIGIN=https://houzey.mazaoyako.co.ke'
    '/opt/houzey/runtime/node/bin/node'
    '/opt/houzey/current/scripts/setup-owner.mjs'
    $setupMode
) -join ' '

$sshArguments = @(
    '-t'
    '-i', $key.FullName
    '-o', 'IdentitiesOnly=yes'
    '-o', 'PreferredAuthentications=publickey'
    '-o', 'StrictHostKeyChecking=yes'
    '-o', 'ConnectTimeout=10'
    '-o', 'ConnectionAttempts=3'
    'administrator@38.247.142.209'
    $remoteCommand
)

& $ssh.Path @sshArguments
if ($LASTEXITCODE -ne 0) {
    throw "Production owner setup exited with code $LASTEXITCODE. Review the SSH or setup message above."
}

$null = Read-Host 'Open or copy the activation link above privately, then press Enter to finish'
