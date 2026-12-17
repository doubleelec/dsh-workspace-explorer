@echo off
setlocal
cd /d "D:\Users\Elec\Documents\dsh-plugins-workspace\dsh-file-pop"
echo === Promoting the current alpha version to latest ===
for /f "USEBACKQ delims=" %%v in (`npm view @doubleelec/dsh-file-pop dist-tags.alpha`) do set "ALPHA=%%v"
if "%ALPHA%"=="" (
  echo Could not read the alpha dist-tag. Aborting.
  pause
  exit /b 1
)
echo alpha = %ALPHA%
npm dist-tag add @doubleelec/dsh-file-pop@%ALPHA% latest --registry https://registry.npmjs.org
echo.
echo === Done. Press any key to close. ===
pause >nul
