@echo off
setlocal
title Smart Shop Stock Management - Main Control Center
:MENU
cls
echo ============================================================
echo   SMART SHOP STOCK MANAGEMENT SYSTEM (Kenya Retail POS)
echo   Navy + Emerald Edition - Unified Control Center
echo ============================================================
echo.
echo   [1] Open Shop Website (Frontend POS in Browser)
echo   [2] Start Spring Boot Backend API (Port 8080)
echo   [3] Auto-Create Database in XAMPP MySQL (smartduka)
echo   [4] Open phpMyAdmin in Browser (http://localhost/phpmyadmin)
echo   [5] Start XAMPP Control Panel
echo   [6] Exit
echo.
echo ============================================================
set /p CHOICE="Select an option (1-6): "

if "%CHOICE%"=="1" (
    echo.
    echo [INFO] Opening Frontend in your web browser...
    start "" "%~dp0frontend\index.html"
    goto MENU
)
if "%CHOICE%"=="2" (
    echo.
    echo [INFO] Starting Spring Boot Backend...
    start "Smart Shop Spring Boot API" cmd /c "%~dp0start-backend.bat"
    goto MENU
)
if "%CHOICE%"=="3" (
    echo.
    echo [INFO] Running automatic XAMPP database creator...
    call "%~dp0create-xampp-database.bat"
    goto MENU
)
if "%CHOICE%"=="4" (
    echo.
    echo [INFO] Opening phpMyAdmin in browser...
    start "" "http://localhost/phpmyadmin"
    goto MENU
)
if "%CHOICE%"=="5" (
    echo.
    echo [INFO] Launching XAMPP Control Panel...
    if exist "C:\xampp\htdoc\xampp-control.exe" (
        start "" "C:\xampp\htdoc\xampp-control.exe"
    ) else if exist "C:\xampp\xampp-control.exe" (
        start "" "C:\xampp\xampp-control.exe"
    ) else (
        echo [WARN] Could not find xampp-control.exe in standard paths.
        pause
    )
    goto MENU
)
if "%CHOICE%"=="6" (
    echo Goodbye!
    exit /b 0
)

echo [ERROR] Invalid selection. Please enter a number between 1 and 6.
timeout /t 2 /nobreak >nul
goto MENU
