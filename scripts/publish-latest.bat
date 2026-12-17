@echo off
cd /d "D:\Users\Elec\Documents\dsh-plugins-workspace\dsh-file-pop"
echo === Publishing @doubleelec/dsh-file-pop (latest) ===
npm publish --registry https://registry.npmjs.org --cache .\.npmcache
echo.
echo === Done. Press any key to close. ===
pause >nul
