#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Simple Telegram Test - Isolate the database issue
"""

import sys
import os
import tempfile
from pathlib import Path

# Add src to path
sys.path.insert(0, str(Path(__file__).parent.parent / 'src'))

from dotenv import load_dotenv

def test_telethon_basic():
    """Test basic Telethon functionality step by step."""
    print("Telegram Basic Test")
    print("=" * 30)
    
    # Load credentials
    load_dotenv()
    api_id = os.getenv('TELEGRAM_API_ID')
    api_hash = os.getenv('TELEGRAM_API_HASH')
    
    print(f"✓ API credentials loaded")
    
    # Test 1: Import Telethon
    try:
        from telethon import TelegramClient
        print("✓ Telethon imported successfully")
    except Exception as e:
        print(f"✗ Telethon import failed: {e}")
        return False
    
    # Test 2: Create client with different session names
    test_cases = [
        ("scripts_session", Path(__file__).parent / "test_session"),
        ("temp_session", Path(tempfile.gettempdir()) / "test_session"),
        ("memory_session", ":memory:"),  # In-memory session
    ]
    
    for name, session_path in test_cases:
        print(f"\nTesting: {name}")
        print(f"Path: {session_path}")
        
        try:
            if session_path == ":memory:":
                client = TelegramClient(session_path, api_id, api_hash)
            else:
                # Ensure directory exists
                session_path.parent.mkdir(parents=True, exist_ok=True)
                client = TelegramClient(str(session_path), api_id, api_hash)
            
            print(f"✓ TelegramClient created successfully")
            
            # Try to connect (without starting full auth)
            import asyncio
            
            async def test_connect():
                try:
                    await client.connect()
                    print(f"✓ Connected to Telegram servers")
                    
                    # Check if already authorized (shouldn't be for fresh session)
                    is_auth = await client.is_user_authorized()
                    print(f"✓ Authorization check: {is_auth}")
                    
                    await client.disconnect()
                    print(f"✓ Disconnected successfully")
                    
                    # Clean up test session file
                    if session_path != ":memory:" and Path(f"{session_path}.session").exists():
                        Path(f"{session_path}.session").unlink()
                        print(f"✓ Cleaned up test session file")
                    
                    return True
                    
                except Exception as e:
                    print(f"✗ Connection error: {e}")
                    try:
                        await client.disconnect()
                    except:
                        pass
                    return False
            
            success = asyncio.run(test_connect())
            if success:
                print(f"✓ {name} test PASSED")
                return name, session_path
            else:
                print(f"✗ {name} test FAILED")
                
        except Exception as e:
            print(f"✗ Client creation failed: {e}")
            
    return None

def test_existing_session():
    """Test the existing session file."""
    print("\n" + "=" * 30)
    print("Testing Existing Session")
    print("=" * 30)
    
    load_dotenv()
    api_id = os.getenv('TELEGRAM_API_ID')
    api_hash = os.getenv('TELEGRAM_API_HASH')
    
    scripts_dir = Path(__file__).parent
    existing_session = scripts_dir / "crypto_sentiment_session"
    
    if not Path(f"{existing_session}.session").exists():
        print("✗ Existing session file not found")
        return False
    
    try:
        from telethon import TelegramClient
        import asyncio
        
        print(f"Testing existing session: {existing_session}")
        
        client = TelegramClient(str(existing_session), api_id, api_hash)
        
        async def test_existing():
            try:
                await client.connect()
                print("✓ Connected using existing session")
                
                is_auth = await client.is_user_authorized()
                print(f"✓ Authorization status: {is_auth}")
                
                if is_auth:
                    me = await client.get_me()
                    print(f"✓ Authenticated as: {me.first_name}")
                
                await client.disconnect()
                return is_auth
                
            except Exception as e:
                print(f"✗ Existing session error: {e}")
                print(f"   Error type: {type(e).__name__}")
                try:
                    await client.disconnect()
                except:
                    pass
                return False
        
        return asyncio.run(test_existing())
        
    except Exception as e:
        print(f"✗ Existing session test failed: {e}")
        return False

def main():
    """Main test function."""
    print("Telegram Connection Diagnostic")
    print("Identifying the root cause of database errors...")
    print()
    
    # Test basic functionality
    working_config = test_telethon_basic()
    
    if working_config:
        name, path = working_config
        print(f"\n✓ SUCCESS: {name} configuration works!")
        print(f"   Recommended session path: {path}")
        
        # Test existing session
        existing_works = test_existing_session()
        
        if existing_works:
            print("\n✓ CONCLUSION: Existing session works fine!")
            print("   The issue might be in how your main script calls Telethon.")
            print("   Try using the working session path in your collector.")
        else:
            print("\n✗ CONCLUSION: Existing session has issues.")
            print("   Recommendation: Create fresh session using working path.")
            
    else:
        print("\n✗ FAILURE: No Telethon configuration works.")
        print("   This suggests a deeper issue:")
        print("   - Telethon installation problem")
        print("   - Network connectivity issues")
        print("   - API credentials invalid")

if __name__ == "__main__":
    main()