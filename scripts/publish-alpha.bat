@echo off
cd /d "D:\Users\Elec\Documents\dsh-plugins-workspace\dsh-file-pop"
echo === Publishing @doubleelec/dsh-file-pop@0.15.5 as alpha ===
npm publish --tag alpha --registry https://registry.npmjs.org --cache .\.npmcache
echo.
echo === Done. Press any key to close. ===
pause >nul
