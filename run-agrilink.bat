@echo off
setlocal
cd /d "%~dp0spring-backend"
if "%DB_USERNAME%"=="" set DB_USERNAME=root
echo Starting AgriLink. Keep this window open while using the app.
call mvn spring-boot:run
pause
