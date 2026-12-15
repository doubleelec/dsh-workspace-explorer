#Requires -Version 5.1
<#
.SYNOPSIS
  Install this repo into the prod web profile (3080) in one elevation.

.DESCRIPTION
  Run in an elevated PowerShell (right-click -> Run as administrator).
  Everything needing elevation happens inside this one session:
    1. npm run build (lib/ is what DSH actually loads).
    2. Install the local repo into the web profile as a decoupled copy.
  Before anything is touched, a preflight gate verifies that every
  @deepseek-ai/* range this plugin declares (dependencies +
  peerDependencies) is satisfied by the installed DSH runtime, and that
  the web profile root holds no hoisted @deepseek-ai/* copy at a version
  differing from the runtime. Any mismatch aborts BEFORE the install —
  a stale hoisted copy (e.g. dsh-tools 0.1.1 shadowing the runtime's
  0.2.2) makes DSH refuse startup, so it must never reach 3080.
  Test on the dev profile (3090) first; this script can only remind,
  not prove it. Use -PreflightOnly to run just the gate.
  The dev profile (3090) is intentionally NOT touched: it is a symlink to
  this repo, so `npm run build` + refresh 3090 is all dev needs — no
  install step, no elevation. See DEV.md for the dev loop.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/setup.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/setup.ps1 -SkipBuild
#>
[CmdletBinding()]
param(
  [switch]$SkipBuild,
  [switch]$PreflightOnly
)

$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot

# 0) Preflight: repo sanity
$pkgJson = Join-Path $Repo 'package.json'
if (-not (Test-Path $pkgJson)) { throw "package.json not found in $Repo — run this script from the repo's scripts/ folder." }

# 0b) Preflight gate — refuse to touch 3080 when dependency ranges or the
# profile's hoisted copies would break DSH startup (2026-12-11 incident:
# a hoisted dsh-tools 0.1.1-rc.2 shadowed the runtime's 0.2.2-rc.5, DSH
# disabled the tools row and 11 dependent plugins hung at startup).
# Test on 3090 first — the gate can warn, it cannot prove you did.
function Test-RangeSatisfied([string]$Range, [string]$Version) {
  # npm caret semantics incl. prerelease: ^0.2.2-rc.5 := >=0.2.2-rc.5 <0.3.0;
  # ^0.1.1-rc.2 := >=0.1.1-rc.2 <0.2.0 (so runtime 0.2.2-rc.5 does NOT satisfy
  # it); ^1.2.3 := >=1.2.3 <2.0.0. Other range syntaxes fail closed.
  $r = $Range.Trim()
  if ($r -notmatch '^(\^|~|>=|<=|>|<|=)?\s*(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$') { return $false }
  # Interpolation normalizes non-participating groups ($null) to ''.
  $op = "$($Matches[1])"; $maj = [int]$Matches[2]; $min = [int]$Matches[3]; $pat = [int]$Matches[4]; $rp = "$($Matches[5])"
  if ($Version -notmatch '^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$') { return $false }
  $vmaj = [int]$Matches[1]; $vmin = [int]$Matches[2]; $vpat = [int]$Matches[3]; $vp = "$($Matches[4])"
  $base = "$maj.$min.$pat"; if ($rp) { $base += "-$rp" }
  $cmp = 0
  if ($vmaj -ne $maj) { $cmp = if ($vmaj -gt $maj) { 1 } else { -1 } }
  elseif ($vmin -ne $min) { $cmp = if ($vmin -gt $min) { 1 } else { -1 } }
  elseif ($vpat -ne $pat) { $cmp = if ($vpat -gt $pat) { 1 } else { -1 } }
  elseif (($vp -eq '') -ne ($rp -eq '')) { $cmp = if ($vp -eq '') { 1 } else { -1 } }
  elseif ($vp -ne '' -and $vp -ne $rp) {
    $va = $vp -split '\.'; $ra = $rp -split '\.'
    for ($i = 0; $i -lt [Math]::Min($va.Count, $ra.Count); $i++) {
      if ($va[$i] -eq $ra[$i]) { continue }
      if ($va[$i] -match '^\d+$' -and $ra[$i] -match '^\d+$') { $cmp = if ([int]$va[$i] -gt [int]$ra[$i]) { 1 } else { -1 } }
      else { $cmp = if ($va[$i] -gt $ra[$i]) { 1 } else { -1 } }
      break
    }
    if ($cmp -eq 0) { $cmp = if ($va.Count -gt $ra.Count) { 1 } elseif ($va.Count -lt $ra.Count) { -1 } else { 0 } }
  }
  if ($op -eq '' -or $op -eq '=') { return $Version -eq $base }
  if ($op -eq '<') { return $cmp -lt 0 }
  if ($op -eq '<=') { return $cmp -le 0 }
  if ($cmp -lt 0) { return $false }
  switch ($op) {
    '^' {
      if ($maj -gt 0) { return $vmaj -eq $maj } elseif ($min -gt 0) { return $vmaj -eq 0 -and $vmin -eq $min } else { return $vmaj -eq 0 -and $vmin -eq 0 -and $vpat -eq $pat }
    }
    '~' { return $maj -eq $vmaj -and $min -eq $vmin }
    '>' { return $cmp -gt 0 }
    '>=' { return $true }
    default { return $false }
  }
}
function Get-RuntimeVersion([string]$RelPath) {
  # Locate the installed DSH runtime package: sibling of dsh, or nested under dsh/.
  $dshCmd = Get-Command dsh -ErrorAction SilentlyContinue
  if ($dshCmd) {
    $binDir = Split-Path $dshCmd.Source -Parent
    $roots = @((Join-Path $binDir 'node_modules'), (Join-Path $binDir '..\node_modules'))
    foreach ($root in $roots) {
      foreach ($candRoot in @($root, (Join-Path $root '@deepseek-ai\dsh\node_modules'))) {
        $pj = Join-Path $candRoot $RelPath
        if (Test-Path $pj) {
          try { return (Get-Content $pj -Raw | ConvertFrom-Json).version } catch { }
        }
      }
    }
  }
  $null
}
Write-Host "`n== preflight: @deepseek-ai/* ranges vs installed runtime ==" -ForegroundColor Cyan
$pluginPkg = Get-Content $pkgJson -Raw | ConvertFrom-Json
$declared = @{}
foreach ($field in 'dependencies', 'peerDependencies') {
  $section = $pluginPkg.$field
  if ($section) { $section.PSObject.Properties | Where-Object { $_.Name -like '@deepseek-ai/*' } | ForEach-Object { $declared[$_.Name] = $field } }
}
$failures = @()
foreach ($name in $declared.Keys) {
  $short = $name -replace '^@deepseek-ai/', ''
  $runtimeVer = Get-RuntimeVersion ("@deepseek-ai\$short\package.json")
  if (-not $runtimeVer) { $failures += "$name : runtime package not found (cannot verify)"; continue }
  $range = $pluginPkg.($declared[$name]).$name
  if (-not (Test-RangeSatisfied $range $runtimeVer)) { $failures += "$name@$range does not allow runtime $runtimeVer" }
  else { Write-Host "  ok: $name@$range allows runtime $runtimeVer" }
}
# Hoisted-copy scan: any @deepseek-ai/* copy at the web profile root whose
# version differs from the runtime's shadows the runtime (pnpm hoisting).
$webNm = Join-Path $env:USERPROFILE '.dsh\profiles\web\node_modules'
$scopeDir = Join-Path $webNm '@deepseek-ai'
if (Test-Path $scopeDir) {
  Get-ChildItem $scopeDir -Directory | ForEach-Object {
    $pj = Join-Path $_.FullName 'package.json'
    if (-not (Test-Path $pj)) { return }
    try { $v = (Get-Content $pj -Raw | ConvertFrom-Json).version } catch { return }
    $rv = Get-RuntimeVersion ("@deepseek-ai\$($_.Name)\package.json")
    if ($rv -and $v -ne $rv) { $failures += "hoisted $($_.FullName)@$v shadows runtime @$rv — DSH will refuse startup; move it out of the profile first" }
  }
}
if ($failures.Count -gt 0) { $failures | ForEach-Object { Write-Host "  FAIL: $_" -ForegroundColor Red }; throw "preflight failed — refusing to apply to 3080 (web profile untouched)." }
Write-Host 'preflight ok.' -ForegroundColor Green
# 3090 freshness is a warning only: a stale-copy dev profile tests old code.
$devCopy = Join-Path $env:USERPROFILE '.dsh\profiles\dev\node_modules\@doubleelec\dsh-file-pop'
if (Test-Path $devCopy) {
  $devItem = Get-Item $devCopy -Force
  if ($devItem.LinkType) { Write-Host "dev (3090): symlink -> $(@($devItem.Target) -join ', '); always fresh after build." }
  else {
    $stale = $false
    foreach ($f in 'lib\client.js', 'lib\index.js') {
      $rh = (Get-FileHash (Join-Path $Repo $f) -Algorithm MD5 -ErrorAction SilentlyContinue).Hash
      $dh = (Get-FileHash (Join-Path $devCopy $f) -Algorithm MD5 -ErrorAction SilentlyContinue).Hash
      if ($rh -and $dh -and $rh -ne $dh) { $stale = $true }
    }
    if ($stale) { Write-Warning 'dev (3090) copy differs from this repo — 3090 tests STALE code; re-copy lib/ before relying on it.' }
    else { Write-Host 'dev (3090): copy matches repo lib/.' }
  }
} else { Write-Warning 'dev (3090) copy not found — no 3090 test done yet; test there first, then re-run.' }
if ($PreflightOnly) { Write-Host "`n-PreflightOnly: gate passed, nothing installed." -ForegroundColor Green; return }
Write-Host 'Reminder: test on http://127.0.0.1:3090 first (script cannot prove it).' -ForegroundColor Yellow

Write-Host "`n== build (lib/ is what DSH loads) ==" -ForegroundColor Cyan
if ($SkipBuild) { Write-Host 'skipped (--SkipBuild).' }
else {
  Push-Location $Repo
  try { npm run build } finally { Pop-Location }
}

Write-Host "`n== web profile (3080): local file: install (decoupled copy) ==" -ForegroundColor Cyan
# `dsh plugin add` reuses the existing file: copy when the dep already exists
# (output shows `reused 1, added 0`), silently keeping the STALE bundle —
# that was the 2026-09-16 miss: 3090 toggled, 3080 didn't. So move the old
# copy to a backup first, then add + install (forces `added 1`), then verify
# the new bundle. ANY failure below restores the backup, so 3080 keeps
# running the previous version instead of ending up with no plugin at all.
$webCopy = Join-Path $env:USERPROFILE '.dsh\profiles\web\node_modules\@doubleelec\dsh-file-pop'
# Rename migration (0.14.0): the pre-rename package occupied the old-name dir;
# a stale copy there keeps the old plugin row alive alongside the new one.
$oldWebCopy = Join-Path $env:USERPROFILE '.dsh\profiles\web\node_modules\@doubleelec\dsh-workspace-explorer'
if (Test-Path $oldWebCopy) { Write-Host "rename migration: removing pre-rename copy $oldWebCopy"; Move-Item -Force $oldWebCopy "$oldWebCopy.pre-rename.bak" }
$backup = "$webCopy.bak"
if (Test-Path $backup) { Remove-Item -Recurse -Force $backup }
if (Test-Path $webCopy) {
  Write-Host "backing up current copy: $webCopy -> $backup"
  Move-Item -Force $webCopy $backup
}
$installFailed = $true
try {
  Push-Location $Repo
  try {
    # forward slashes: file: deps must not use backslashes
    $uri = 'file://' + ($Repo -replace '\\', '/')
    dsh plugin --profile web add -w $uri
    if ($LASTEXITCODE -ne 0) { throw "dsh plugin add failed (exit $LASTEXITCODE)." }
    dsh plugin --profile web install
    if ($LASTEXITCODE -ne 0) { throw "dsh plugin install failed (exit $LASTEXITCODE)." }
  } finally { Pop-Location }
  $webBundle = Join-Path $webCopy 'lib\client.js'
  if (-not (Test-Path $webBundle)) { throw "install failed: $webBundle missing after install." }
  $probe = Select-String -Path $webBundle -Pattern 'dshwe-toggle' -SimpleMatch | Select-Object -First 1
  if (-not $probe) {
    throw 'install verification failed: new bundle marker (dshwe-toggle) not found in web copy — refusing to declare success.'
  }
  Write-Host "verified: new bundle present in web copy ($($probe.LineNumber))." -ForegroundColor Green
  $installFailed = $false
} finally {
  if ($installFailed) {
    Write-Warning 'install failed — restoring previous version.'
    if (Test-Path $webCopy) { Remove-Item -Recurse -Force $webCopy }
    if (Test-Path $backup) { Move-Item -Force $backup $webCopy; Write-Host "restored: $webCopy (previous version back in place)." -ForegroundColor Yellow }
    throw 'aborted: web profile left untouched (previous version restored).'
  }
  if (Test-Path $backup) { Remove-Item -Recurse -Force $backup }
}

Write-Host @'

Done. Verify:
  client-only change (src/client/*): refresh http://127.0.0.1:3080
  host change (src/index.ts, e.g. noise filter): RESTART `dsh web`
    (the old host stays in memory across page refreshes — refresh alone
    will keep showing stale behavior like a still-visible .github)
'@ -ForegroundColor Green
