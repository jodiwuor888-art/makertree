@echo off
title Smart Shop Spring Boot Backend Launcher
echo ============================================================
echo   SMART SHOP STOCK MANAGEMENT SYSTEM - SPRING BOOT BACKEND
echo   Kenya Retail POS Edition (XAMPP MySQL / MariaDB + Online Cloud)
echo ============================================================
echo.

cd /d "%~dp0backend"

if not exist ".env" (
    if exist ".env.template" (
        echo [INFO] .env not found. Creating from .env.template (Default: XAMPP MySQL)...
        copy .env.template .env
        echo [INFO] .env initialized for local XAMPP MySQL (localhost:3306, user 'root').
    )
)

echo [INFO] Checking if MySQL is running on localhost:3306...
powershell -NoProfile -Command "try { $c = New-Object System.Net.Sockets.TcpClient('localhost', 3306); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
    echo [WARN] MySQL is NOT running on port 3306!
    echo [ACTION REQUIRED] Please start "MySQL" in your XAMPP Control Panel.
    echo Or run "create-xampp-database.bat" first to auto-start and create the DB.
    echo.
) else (
    echo [OK] MySQL is active on port 3306.
)

echo [DATABASE] Spring Boot will auto-create database 'smartduka' on localhost:3306 if needed.
echo.

echo [INFO] Checking Java version...
java -version
if errorlevel 1 (
    echo [ERROR] Java 25+ is required to run the Spring Boot backend.
    echo Please install Java 25+ from https://adoptium.net/
    pause
    exit /b 1
)
powershell -NoProfile -Command "$v = (java -version 2>&1 | Select-Object -First 1); $m = [regex]::Match($v, '(\d+)'); if ($m.Success -and [int]$m.Groups[1].Value -ge 25) { exit 0 } else { exit 1 }"
if errorlevel 1 (
    echo [ERROR] Java 25 or newer is required to run this backend.
    pause
    exit /b 1
)

echo.
echo [INFO] Starting Spring Boot application using Maven...
set "MVN_CMD=mvn"
if exist "mvnw.cmd" (
    set "MVN_CMD=mvnw.cmd"
) else if exist "C:\Users\jodiw\.m2\wrapper\dists\apache-maven-3.9.9-bin\33b4b2b4\apache-maven-3.9.9\bin\mvn.cmd" (
    set "MVN_CMD=C:\Users\jodiw\.m2\wrapper\dists\apache-maven-3.9.9-bin\33b4b2b4\apache-maven-3.9.9\bin\mvn.cmd"
)
call "%MVN_CMD%" spring-boot:run

pause
