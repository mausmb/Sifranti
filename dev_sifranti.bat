@echo off
setlocal
title ROS Web Sifranti (DEV :3030)
cd /d "%~dp0"
set "NLS_LANG=SLOVENIAN_SLOVENIA.EE8MSWIN1250"
set "PORT=3030"

echo ========================================================
echo   ROS Web Sifranti (DEV)
echo   Mapa: %CD%
echo   URL:  http://localhost:3030
echo ========================================================
echo.

call npm run dev
echo.
echo [INFO] Streznik se je ustavil (exit code: %ERRORLEVEL%).
pause
endlocal
