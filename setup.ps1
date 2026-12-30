$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if (!(Test-Path .env)) {
  Get-Content .env.example | ForEach-Object {
    if ($_.EndsWith('=')) {
      $bytes=New-Object byte[] 32
      [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
      $_ + [BitConverter]::ToString($bytes).Replace('-','')
    } else { $_ }
  } | Set-Content .env -Encoding ascii
}
docker compose up -d --build
