import psycopg2
import os
from dotenv import load_dotenv # You might need: pip install python-dotenv

# 1. THE CONFIGURATION
# Paste your URI inside these quotes!
load_dotenv() # Load the hidden .env file
DB_URI = os.getenv("DB_URI")

def test_connection():
    try:
        print("📡 Attempting to connect to Supabase...")
        
        # 2. THE CONNECT
        # This is where your laptop reaches out to the AWS cloud
        conn = psycopg2.connect(DB_URI)
        
        # 3. THE CURSOR
        # A 'cursor' is like a pointer. It lets you run commands.
        cur = conn.cursor()
        
        # 4. THE COMMAND
        # We ask the database: "What version are you?"
        cur.execute("SELECT version();")
        
        # 5. THE RESULT
        db_version = cur.fetchone()
        
        print("✅ Success! Connected to:")
        print(db_version)
        
        # Close the door when you leave
        cur.close()
        conn.close()
        
    except Exception as e:
        print("❌ Connection Failed.")
        print("Error details:", e)

if __name__ == "__main__":
    test_connection()



