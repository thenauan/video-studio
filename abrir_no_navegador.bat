@echo off
cd /d "%~dp0"
title VideoStudio
node -v >nul 2>&1
if errorlevel 1 (
    echo [ERRO] Node.js nao encontrado. Rode o Installer.exe.
    pause
    exit /b 1
)
echo Abrindo o VideoStudio no navegador...
call npm start
pause
