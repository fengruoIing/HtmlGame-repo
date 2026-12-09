# One-click deploy script for HtmlGame-repo -> VM101 (/opt/htmlgame/site)
param(
  [switch]$SkipPush
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

if (-not $SkipPush) {
  Write-Host '[1/2] Pushing to GitHub...' -ForegroundColor Cyan
  git push
}

Write-Host '[2/2] Syncing static files to debian-docker:/opt/htmlgame/site ...' -ForegroundColor Cyan
$items = @('index.html', 'favicon.svg', 'tetris', 'minesweeper')
tar -cf - @items | ssh debian-docker 'mkdir -p /opt/htmlgame/site && tar -xf - -C /opt/htmlgame/site'
Write-Host 'Done! Live at https://game.wingel.wang/' -ForegroundColor Green
