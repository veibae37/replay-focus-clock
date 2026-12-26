$ErrorActionPreference = 'Stop'
$replayCache = Join-Path (Get-Location).Path ('.build-cache/obsidian-' + [Guid]::NewGuid().ToString('N'))
$replayProfile = Join-Path $replayCache 'profile'
$replayVault = Join-Path $replayCache 'Replay-Clock-Test-Vault'
$replayVaultConfig = Join-Path $replayVault '.obsidian'
$replayPlugin = Join-Path $replayVaultConfig 'plugins/replay-focus-clock'
New-Item -ItemType Directory -Path $replayProfile,$replayPlugin -Force | Out-Null
$replayUtf8 = [Text.UTF8Encoding]::new($false)
[IO.File]::WriteAllText((Join-Path $replayProfile 'obsidian.json'), (@{
    vaults = @{ '603f2b3c51072c13' = @{ path = $replayVault; ts = 1800000000000; open = $true } }
    cli = $false
    disableAutoUpdate = $true
} | ConvertTo-Json -Depth 5 -Compress), $replayUtf8)
[IO.File]::WriteAllText((Join-Path $replayVaultConfig 'community-plugins.json'), '["replay-focus-clock"]', $replayUtf8)
[IO.File]::WriteAllText((Join-Path $replayVault 'Demo.md'), '# Replay Focus Clock', $replayUtf8)
Expand-Archive -LiteralPath 'dist/replay-focus-clock-0.2.0.zip' -DestinationPath $replayPlugin
$replayExe = Join-Path $env:LOCALAPPDATA 'Programs/Obsidian/Obsidian.exe'
$replayApp = Start-Process -FilePath $replayExe -ArgumentList @(
    '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
    ('--user-data-dir="{0}"' -f $replayProfile), '--disable-background-networking'
) -WindowStyle Hidden -PassThru
try {
    node tests/obsidian.mjs $replayProfile $replayVault
    exit $LASTEXITCODE
} finally {
    if (!$replayApp.HasExited) { Stop-Process -Id $replayApp.Id -ErrorAction SilentlyContinue }
}
