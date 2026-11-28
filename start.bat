@echo off
rem Double-click this file to start the toy with the Spirit web app.
pushd "%~dp0pwa"
where py 1>nul 2>nul
if %errorlevel%==0 (py -3 spirit.py %*) else (python spirit.py %*)
popd
echo.
pause
