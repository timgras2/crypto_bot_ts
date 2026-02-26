#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Fixed Telegram Authentication Setup Script

Handles Windows file system issues and permissions.
"""

import sys
import os
import asyncio
import tempfile
import shutil
from pathlib import Path

# Add src to path
sys.path.insert(0, str(Path(__file__).parent.parent / 'src'))

from dotenv import load_dotenv
from telethon import TelegramClient
from telethon.errors import SessionPasswordNeededError

# Fix Unicode encoding on Windows
if sys.platform.startswith('win'):
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except (AttributeError, OSError):
        pass

async def setup_telegram_auth():
    """Setup Telegram authentication with Windows compatibility."""
    # Load environment variables
    load_dotenv()
    
    api_id = os.getenv('TELEGRAM_API_ID')
    api_hash = os.getenv('TELEGRAM_API_HASH')
    phone = os.getenv('TELEGRAM_PHONE_NUMBER')
    
    if not all([api_id, api_hash, phone]):
        print("ERROR: Missing Telegram credentials in .env file:")
        print("- TELEGRAM_API_ID")
        print("- TELEGRAM_API_HASH") 
        print("- TELEGRAM_PHONE_NUMBER")
        return False
    
    print("Telegram Authentication Setup (Windows Fixed)")
    print("=" * 50)
    print(f"API ID: {api_id}")
    print(f"Phone: {phone}")
    print()
    
    # Create scripts directory if it doesn't exist
    scripts_dir = Path(__file__).parent
    scripts_dir.mkdir(exist_ok=True)
    
    # Use a temporary directory first, then move to final location
    temp_session_name = None
    final_session_path = scripts_dir / "crypto_sentiment_session.session"
    
    try:
        # Create temp session in system temp directory
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_session_name = str(Path(temp_dir) / "temp_crypto_session")
            
            print(f"Creating temporary session: {temp_session_name}")
            client = TelegramClient(temp_session_name, api_id, api_hash)
            
            try:
                print("Connecting to Telegram...")
                await client.start(phone=phone)
                
                # Check if authentication successful
                if not await client.is_user_authorized():
                    print("ERROR: Authentication failed")
                    return False
                
                # Get user info
                me = await client.get_me()
                print(f"SUCCESS: Authenticated as {me.first_name}")
                
                # Disconnect before moving files
                await client.disconnect()
                print("Disconnected from Telegram")
                
                # Move session file to final location
                temp_session_file = Path(f"{temp_session_name}.session")
                if temp_session_file.exists():
                    # Remove existing session if it exists
                    if final_session_path.exists():
                        final_session_path.unlink()
                        print("Removed old session file")
                    
                    # Copy to final location
                    shutil.copy2(temp_session_file, final_session_path)
                    print(f"Session file created: {final_session_path}")
                    
                    # Verify the file is readable
                    if final_session_path.exists() and final_session_path.stat().st_size > 0:
                        print("SUCCESS: Session file verified")
                        
                        # Test the session works
                        test_client = TelegramClient(str(scripts_dir / "crypto_sentiment_session"), api_id, api_hash)
                        try:
                            await test_client.connect()
                            if await test_client.is_user_authorized():
                                print("SUCCESS: Session file is valid and working")
                                await test_client.disconnect()
                                return True
                            else:
                                print("ERROR: Session file created but not authorized")
                                await test_client.disconnect()
                                return False
                        except Exception as e:
                            print(f"ERROR: Session test failed: {e}")
                            return False
                    else:
                        print("ERROR: Session file not created properly")
                        return False
                else:
                    print("ERROR: Temporary session file not found")
                    return False
                    
            except SessionPasswordNeededError:
                print("Two-factor authentication (2FA) detected.")
                password = input("Enter your 2FA password: ")
                try:
                    await client.sign_in(password=password)
                    me = await client.get_me()
                    print(f"SUCCESS: 2FA authentication successful as {me.first_name}")
                    
                    # Continue with file operations as above
                    await client.disconnect()
                    
                    temp_session_file = Path(f"{temp_session_name}.session")
                    if temp_session_file.exists():
                        if final_session_path.exists():
                            final_session_path.unlink()
                        shutil.copy2(temp_session_file, final_session_path)
                        print(f"Session file created: {final_session_path}")
                        return True
                    else:
                        print("ERROR: Session file not created")
                        return False
                        
                except Exception as e:
                    print(f"ERROR: 2FA authentication failed: {e}")
                    return False
                    
            except Exception as e:
                print(f"ERROR: Authentication failed: {e}")
                return False
                
    except Exception as e:
        print(f"ERROR: Setup failed: {e}")
        return False

def main():
    """Main function with better error handling."""
    print("Setting up Telegram authentication for crypto sentiment analysis...")
    print("This script handles Windows file system compatibility issues.")
    print()
    
    try:
        # Check if we can write to the scripts directory
        scripts_dir = Path(__file__).parent
        test_file = scripts_dir / "test_write.tmp"
        
        try:
            test_file.write_text("test")
            test_file.unlink()
            print("Directory write test: PASSED")
        except Exception as e:
            print(f"ERROR: Cannot write to scripts directory: {e}")
            print("Try running as administrator or check folder permissions")
            return
        
        success = asyncio.run(setup_telegram_auth())
        
        if success:
            print()
            print("=" * 50)
            print("SETUP COMPLETE!")
            print("The sentiment analyzer will now use Telegram data.")
            print("You can test it by running the main bot.")
        else:
            print()
            print("=" * 50)
            print("SETUP FAILED!")
            print("Check the error messages above and try again.")
            print("Common issues:")
            print("- Wrong phone number format")
            print("- Invalid API credentials") 
            print("- Network connectivity issues")
            
    except KeyboardInterrupt:
        print("\nSetup cancelled by user.")
    except Exception as e:
        print(f"Unexpected error: {e}")
        print("Try running as administrator if file permission issues persist.")

if __name__ == "__main__":
    main()