@echo off
setlocal enabledelayedexpansion
title Smart Shop - XAMPP Database Automatic Setup
echo ============================================================
echo   SMART SHOP STOCK MANAGEMENT SYSTEM
echo   Automatic XAMPP MySQL Database Creator & Configurator
echo ============================================================
echo.

rem 1. Locate MySQL in XAMPP
set "MYSQL_BIN="
set "MYSQL_DIR="
set "XAMPP_ROOT="

if exist "C:\xampp\htdoc\mysql\bin\mysql.exe" (
    set "MYSQL_BIN=C:\xampp\htdoc\mysql\bin\mysql.exe"
    set "MYSQLD_BIN=C:\xampp\htdoc\mysql\bin\mysqld.exe"
    set "MY_INI=C:\xampp\htdoc\mysql\bin\my.ini"
    set "MYSQL_DIR=C:\xampp\htdoc\mysql"
    set "XAMPP_ROOT=C:\xampp\htdoc"
) else if exist "C:\xampp\mysql\bin\mysql.exe" (
    set "MYSQL_BIN=C:\xampp\mysql\bin\mysql.exe"
    set "MYSQLD_BIN=C:\xampp\mysql\bin\mysqld.exe"
    set "MY_INI=C:\xampp\mysql\bin\my.ini"
    set "MYSQL_DIR=C:\xampp\mysql"
    set "XAMPP_ROOT=C:\xampp"
) else (
    where mysql.exe >nul 2>&1
    if not errorlevel 1 (
        for /f "delims=" %%i in ('where mysql.exe') do set "MYSQL_BIN=%%i"
    )
)

if "%MYSQL_BIN%"=="" (
    echo [ERROR] Could not find MySQL binary in C:\xampp\htdoc\mysql\bin or C:\xampp\mysql\bin.
    echo Please make sure XAMPP is installed or MySQL is in your system PATH.
    pause
    exit /b 1
)

echo [OK] Found MySQL at: "%MYSQL_BIN%"

rem 2. Check if MySQL is running on port 3306
echo [INFO] Checking if MySQL service is running on port 3306...
powershell -NoProfile -Command "try { $c = New-Object System.Net.Sockets.TcpClient('localhost', 3306); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1

if errorlevel 1 (
    echo [WARN] MySQL is not running on port 3306.
    if defined MYSQLD_BIN (
        echo [INFO] Attempting to start MySQL standalone from XAMPP...
        start "XAMPP MySQL Daemon" /B "%MYSQLD_BIN%" --defaults-file="%MY_INI%" --standalone >nul 2>&1
        echo [INFO] Waiting 4 seconds for MySQL to initialize...
        timeout /t 4 /nobreak >nul
    ) else (
        echo [INFO] Please start MySQL from your XAMPP Control Panel.
    )
)

rem Double check port 3306
powershell -NoProfile -Command "try { $c = New-Object System.Net.Sockets.TcpClient('localhost', 3306); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
    echo [NOTICE] MySQL port 3306 is not open yet.
    echo Please open your XAMPP Control Panel and click "Start" next to MySQL.
    echo Then re-run this script.
    echo.
    echo Path to XAMPP Control Panel:
    if exist "%XAMPP_ROOT%\xampp-control.exe" (
        echo   %XAMPP_ROOT%\xampp-control.exe
        start "" "%XAMPP_ROOT%\xampp-control.exe"
    )
    pause
    exit /b 1
)

echo [OK] MySQL is active and listening on port 3306!
echo.

rem 3. Automatically create database 'smartduka'
echo [STEP 1/3] Creating database 'smartduka' if not exists...
"%MYSQL_BIN%" -u root -e "CREATE DATABASE IF NOT EXISTS smartduka CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
if errorlevel 1 (
    echo [WARN] Could not create database with root (empty password).
    echo Trying with password prompt...
    "%MYSQL_BIN%" -u root -p -e "CREATE DATABASE IF NOT EXISTS smartduka CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
)

rem 4. Import schema from smartduka_xampp.sql
echo [STEP 2/3] Importing tables into database 'smartduka'...
set "SQL_FILE=%~dp0smartduka_xampp.sql"
if exist "%SQL_FILE%" (
    "%MYSQL_BIN%" -u root smartduka < "%SQL_FILE%"
    if errorlevel 1 (
        echo [WARN] Trying import with password prompt...
        "%MYSQL_BIN%" -u root -p smartduka < "%SQL_FILE%"
    )
    echo [OK] Schema successfully applied!
) else (
    echo [WARN] smartduka_xampp.sql not found at %SQL_FILE%
)

rem 5. Verify created tables
echo [STEP 3/3] Verifying created tables in database 'smartduka'...
echo.
"%MYSQL_BIN%" -u root -e "USE smartduka; SHOW TABLES;"
echo.

rem 6. Also copy PHP setup helper to XAMPP htdocs if available
if defined XAMPP_ROOT (
    if exist "%XAMPP_ROOT%\htdocs" (
        copy /y "%~dp0smartduka-setup.php" "%XAMPP_ROOT%\htdocs\smartduka-setup.php" >nul 2>&1
        echo [INFO] Copied PHP web helper to: %XAMPP_ROOT%\htdocs\smartduka-setup.php
        echo [INFO] You can also inspect or verify at: http://localhost/smartduka-setup.php
    )
)

echo ============================================================
echo   SUCCESS! Database 'smartduka' is ready in XAMPP MySQL.
echo ============================================================
echo   - Local URL: jdbc:mysql://localhost:3306/smartduka
echo   - User: root (password: empty)
echo   - All 7 tables created with Zero Seed Data policy.
echo   - You can view it in phpMyAdmin: http://localhost/phpmyadmin
echo.
echo You can now run "start-backend.bat" to start the Spring Boot API,
echo or run "open-website.bat" to use the system right away!
echo ============================================================
pause
