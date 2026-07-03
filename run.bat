@echo off
title PDF Canvas Reader and Translator
echo ==================================================
echo   PDF Canvas Reader with Live Translation
echo ==================================================
echo.
echo [1/2] Starting local servers...
echo.

:: Open the default browser to the web UI (delayed slightly to allow server startup)
start /b cmd /c "timeout /t 2 >nul && start http://localhost:3000/"

:: Start the Express backend and Vite frontend concurrently
npm run dev

pause
