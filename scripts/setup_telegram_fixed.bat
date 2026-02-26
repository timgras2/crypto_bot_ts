@echo off
echo Telegram Authentication Setup - Windows Fixed Version
echo ====================================================
echo.
echo This script handles Windows file system compatibility issues.
echo You will need to enter the SMS code sent to your phone.
echo.

REM Check if running as admin
net session >nul 2>&1
if %errorLevel% == 0 (
    echo Running with administrator privileges: OK
) else (
    echo WARNING: Not running as administrator
    echo If you get file permission errors, try "Run as Administrator"
)

echo.
pause
echo.

cd /d "%~dp0.."

echo Current directory: %CD%
echo.

REM Check if Python is available
python --version >nul 2>&1
if %errorLevel% neq 0 (
    echo ERROR: Python not found in PATH
    echo Please install Python or add it to your PATH
    pause
    exit /b 1
)

echo Python found: 
python --version
echo.

REM Check if .env file exists
if not exist ".env" (
    echo ERROR: .env file not found
    echo Please make sure .env file exists with Telegram credentials
    pause
    exit /b 1
)

echo Environment file: OK
echo.

REM Run the fixed authentication script
echo Starting Telegram authentication...
echo.

python scripts/telegram_auth_fixed.py

echo.
echo Script completed. Check output above for results.
pause