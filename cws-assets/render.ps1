param(
  [string[]]$Names = @("card-1"),
  [int]$Width = 1280,
  [int]$Height = 800
)

$chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
if (-not (Test-Path $chrome)) {
  $chrome = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
}

$base = $PSScriptRoot
$outDir = Join-Path $base "out"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

foreach ($name in $Names) {
  $html = Join-Path $base "$name.html"
  $png = Join-Path $outDir "$name.png"
  $uri = [System.Uri]::new($html).AbsoluteUri

  Write-Host "Rendering $name (${Width}x${Height}) -> $png"
  & $chrome `
    --headless=new `
    --disable-gpu `
    --hide-scrollbars `
    --force-device-scale-factor=1 `
    --window-size=$Width,$Height `
    --virtual-time-budget=2000 `
    --screenshot="$png" `
    "$uri" | Out-Null
}
