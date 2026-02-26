@echo off
echo Telegram Authentication Setup for Crypto Bot
echo ==========================================
echo.
echo This will set up Telegram authentication for sentiment analysis.
echo You'll need to enter the SMS code sent to your phone.
echo.
pause
echo.

cd /d "%~dp0.."
python scripts/setup_telegram_auth.py

echo.
pause