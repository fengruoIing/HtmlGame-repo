# One-click deploy script for HtmlGame-repo -> VM101 (/opt/htmlgame/site)
param(
  [switch]$SkipPush
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

# Push and publish the same snapshot. Never pack untracked working files.
$revision = git rev-parse --verify HEAD
if ($LASTEXITCODE -ne 0 -or (git branch --show-current) -ne 'main') {
  throw 'Deploy from main only.'
}
$items = @(
  'index.html', 'favicon.svg',
  'tetris/tetris.html', 'tetris/README.md',
  'minesweeper/index.html', 'minesweeper/README.md',
  'brick-rogue/index.html', 'brick-rogue/README.md', 'brick-rogue/assets/cards',
  'jade-dice', 'morning-dispatch'
)
$archive = [IO.Path]::GetTempFileName()
try {
  git archive --format=tar.gz -o $archive $revision -- $items
  if ($LASTEXITCODE -ne 0) { throw 'Failed to package site files.' }

  if (-not $SkipPush) {
    Write-Host "[1/2] Pushing $revision to GitHub..." -ForegroundColor Cyan
    git push origin "${revision}:refs/heads/main"
    if ($LASTEXITCODE -ne 0) { throw 'Push failed. Site unchanged.' }
  }

  Write-Host '[2/2] Syncing static files to debian-docker:/opt/htmlgame/site ...' -ForegroundColor Cyan
  # Keep binary input out of the Windows PowerShell text pipeline.
  cmd.exe /d /c "ssh debian-docker tar -xzf - -C /opt/htmlgame/site < `"$archive`""
  if ($LASTEXITCODE -ne 0) { throw "Remote sync failed with exit code $LASTEXITCODE" }
} finally {
  Remove-Item -LiteralPath $archive
}
Write-Host 'Done! Live at https://game.wingel.wang/' -ForegroundColor Green
