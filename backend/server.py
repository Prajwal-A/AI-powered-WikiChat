from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware

# The new efficient Ollama integration
from langchain_ollama import ChatOllama
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser
import psycopg2             # <--- NEW: To talk to DB
from typing import Optional # <--- NEW: To make fields optional
import os
from dotenv import load_dotenv # You might need: pip install python-dotenv

app = FastAPI()

# ---------------------------------------------------------
# 1. CONFIGURATION
# ---------------------------------------------------------
load_dotenv() # Load the hidden .env file
# Read from environment variable
DB_URI = os.getenv("DB_URI")

# CORS setup to allow requests from the Chrome extension
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify your extension ID here
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------
# 2. THE DATA MODEL
# ---------------------------------------------------------
class ChatRequest(BaseModel):
    context: str
    question: str
    # These are new! They default to None if the frontend doesn't send them.
    username: Optional[str] = None 
    secret_key: Optional[str] = None

# ---------------------------------------------------------
# 3. THE MEMORY FUNCTION (New)
# ---------------------------------------------------------
def save_to_cloud(username, secret_key, question, answer, context):
    try:
        # Connect
        conn = psycopg2.connect(DB_URI)
        cur = conn.cursor()
        
        # The SQL Command
        # We use %s placeholders for security (prevents SQL Injection hacks)
        query = """
            INSERT INTO chat_history (username, secret_key, question, answer, source_context) 
            VALUES (%s, %s, %s, %s, %s)
        """
        
        # Execute
        cur.execute(query, (username, secret_key, question, answer, context[:500]))
        
        # Commit (Save) and Close
        conn.commit()
        cur.close()
        conn.close()
        print(f"💾 Saved chat for user: {username}")
        
    except Exception as e:
        print(f"⚠️ Database Error: {e}")

# Initialize the Model (Make sure you ran 'ollama pull llama3.2' first)
llm = ChatOllama(
    model="llama3.2", 
    temperature=0  # 0 means "be strict and factual"
)

# ---------------------------------------------------------
# 3. ENDPOINT A: CHAT (The Writer)
# ---------------------------------------------------------

@app.get("/")
def health_check():
    return {"status": "Brain is running! 🧠"}

@app.post("/chat")
async def chat_endpoint(request: ChatRequest):
    try:
        # Limit context to avoid crashing small local models
        # 8000 chars is roughly 2000 tokens.
        safe_context = request.context[:8000] 

        # 4. Create the Prompt Template
        template = """
        You are a helpful assistant active-reading a document with the user.
        Answer the user's question based ONLY on the following context.
        If the answer is not in the context, say "I don't see that in this article."
        
        CONTEXT:
        {context}
        
        USER QUESTION:
        {question}
        """
        
        prompt = ChatPromptTemplate.from_template(template)
        
        # 5. Build the Chain (Prompt -> LLM -> Text Output)
        chain = prompt | llm | StrOutputParser()
        
        # 6. Run the Chain
        response = chain.invoke({
            "context": safe_context,
            "question": request.question
        })

        # B. The New Logic: Should we save it?
        if request.username and request.secret_key:
            # If user sent credentials, save to cloud!
            save_to_cloud(request.username, request.secret_key, request.question, response, safe_context)
            status_msg = "saved"
        else:
            status_msg = "anonymous"
    
        return {
            "answer": response,
            "status": status_msg
        }

    except Exception as e:
        print(f"Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ---------------------------------------------------------
# 4. ENDPOINT B: HISTORY (The Reader) <--- THIS WAS MISSING!
# ---------------------------------------------------------
@app.get("/history/{username}")
def get_user_history(username: str, secret: str = ""):
    try:
        conn = psycopg2.connect(DB_URI)
        cur = conn.cursor()
        
        # SQL: Find chats where Name AND Secret Key match
        query = """
            SELECT question, answer, timestamp 
            FROM chat_history 
            WHERE username = %s AND secret_key = %s
            ORDER BY timestamp DESC 
            LIMIT 10
        """
        cur.execute(query, (username, secret))
        rows = cur.fetchall()
        
        # Convert to JSON
        history_data = []
        for row in rows:
            history_data.append({
                "question": row[0],
                "answer": row[1],
                "time": str(row[2])
            })
            
        cur.close()
        conn.close()
        return {"history": history_data}

    except Exception as e:
        print(f"Error fetching history: {e}")
        return {"error": str(e)}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)