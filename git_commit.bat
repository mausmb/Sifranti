@echo off
setlocal
cd /d "%~dp0"

:: Nastavitev Windows Credential Manager (GCM) in UTF-8 konzole
git config --global credential.helper manager >nul 2>&1
chcp 65001 >nul
title ROS Sifranti - Git Commit in Push

set "REPO_URL=https://github.com/ros-d-o-o/Sifranti.git"
set "BRANCH=main"

if not exist ".git" (
    echo Inicializacija Git repozitorija...
    git init -b %BRANCH%
)

git config core.autocrlf false

git remote get-url origin >nul 2>&1
if errorlevel 1 (
    git remote add origin %REPO_URL%
) else (
    git remote set-url origin %REPO_URL%
)

git symbolic-ref -q HEAD >nul 2>&1
git checkout %BRANCH% >nul 2>&1
if errorlevel 1 (
    git checkout -B %BRANCH% >nul 2>&1
)

if not exist ".gitignore" (
    echo node_modules/>.gitignore
    echo config/config.json>>.gitignore
    echo config/sessions/>>.gitignore
    echo *.log>>.gitignore
    echo .env>>.gitignore
)

echo ========================================================
echo   ROS Sifranti - Git Commit ^& Push na GitHub
echo   Mapa:         %~dp0
echo   Repozitorij:  %REPO_URL%
echo   Aktivna veja: %BRANCH%
echo ========================================================
echo.

echo Trenutno stanje repozitorija:
echo --------------------------------------------------------
git status -s
echo --------------------------------------------------------
echo.

if not "%~1"=="" if /i not "%~1"=="--nopause" (
    set "COMMIT_MSG=%~1"
    goto :DO_COMMIT
)

set "COMMIT_MSG="
set /p COMMIT_MSG="Vnesite opis sprememb (Enter za privzeto): "
if "%COMMIT_MSG%"=="" set "COMMIT_MSG=Posodobitev Sifranti (%DATE% %TIME:~0,8%)"

:DO_COMMIT
echo.
echo [1/3] Dodajanje sprememb (git add . brez obcutljivih datotek)...
git add .
git reset HEAD -- config/config.json config/sessions .env >nul 2>&1

echo.
echo [2/3] Belezenje sprememb (git commit)...
git diff --cached --quiet
if errorlevel 1 (
    git commit -m "%COMMIT_MSG%"
) else (
    echo Ni novih lokalnih sprememb za commit. Preverjam sinhronizacijo z GitHub...
)

echo.
echo [3/3] Posiljanje na GitHub (git push -u origin %BRANCH%)...
git push -u origin %BRANCH%

echo.
echo ========================================================
if %ERRORLEVEL% EQU 0 (
    echo   [USPEH] Spremembe so uspesno poslane na GitHub!
) else (
    echo   [OPOZORILO/NAPAKA] Prislo je do tezave pri posiljanju.
)
echo ========================================================
echo.

if /i not "%~1"=="--nopause" if /i not "%~2"=="--nopause" pause
endlocal
