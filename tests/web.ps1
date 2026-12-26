$ErrorActionPreference = 'Stop'
$replayProfile = Join-Path (Get-Location).Path ('.build-cache/chrome-' + [Guid]::NewGuid().ToString('N'))
$replaySite = Start-Process -FilePath 'python.exe' -ArgumentList @('tests/fixture-server.py') -WindowStyle Hidden -PassThru
$replayChrome = Start-Process -FilePath 'C:\Program Files\Google\Chrome\Application\chrome.exe' -ArgumentList @(
    '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
    ('--user-data-dir="{0}"' -f $replayProfile), '--disable-background-networking', '--no-first-run',
    '--no-default-browser-check', '--disable-search-engine-choice-screen', '--disable-features=CalculateNativeWinOcclusion', 'about:blank'
) -WindowStyle Hidden -PassThru
try {
    node tests/browser.mjs $replayProfile 'http://127.0.0.1:8766/clock/'
    exit $LASTEXITCODE
} finally {
    if (!$replayChrome.HasExited) { Stop-Process -Id $replayChrome.Id -ErrorAction SilentlyContinue }
    if (!$replaySite.HasExited) { Stop-Process -Id $replaySite.Id -ErrorAction SilentlyContinue }
}
