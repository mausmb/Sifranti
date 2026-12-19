@echo off
setlocal
cd /d "%~dp0"

:: Nastavitev Windows Credential Manager (GCM) in UTF-8 konzole
git config --global credential.helper manager >nul 2>&1
chcp 65001 >nul
title ROS Sifranti - Git Pull

set "REPO_URL=https://github.com/ros-d-o-o/Sifranti.git"
set "BRANCH=main"

echo ========================================================
echo   ROS Sifranti - Git Pull ^(Prenos sprememb z GitHub^)
echo   Mapa:         %~dp0
echo   Repozitorij:  %REPO_URL%
echo   Aktivna veja: %BRANCH%
echo ========================================================
echo.

if not exist ".git" goto :INIT_CLONE

git config core.autocrlf false
git remote get-url origin >nul 2>&1
if errorlevel 1 (
    git remote add origin %REPO_URL%
) else (
    git remote set-url origin %REPO_URL%
)

git checkout %BRANCH% >nul 2>&1
if errorlevel 1 (
    git fetch origin %BRANCH%
    git checkout -B %BRANCH% origin/%BRANCH%
    goto :FINISH
)

echo Prenasanje zadnjih sprememb ^(git pull origin %BRANCH% --no-rebase^)...
echo --------------------------------------------------------
git pull origin %BRANCH% --no-rebase
echo --------------------------------------------------------
goto :FINISH

:INIT_CLONE
echo Lokalni Git repozitorij se ne obstaja - inicializacija in prvi prenos...
git init -b %BRANCH%
git config core.autocrlf false
git remote add origin %REPO_URL%
git fetch origin %BRANCH%
git checkout -B %BRANCH% origin/%BRANCH%

:FINISH
echo.
echo ========================================================
if %ERRORLEVEL% EQU 0 (
    echo   [USPEH] Repozitorij je uspesno posodobljen!
) else (
    echo   [OPOZORILO/NAPAKA] Prislo je do tezave pri prenosu.
)
echo ========================================================
echo.

if /i not "%~1"=="--nopause" pause
endlocal
