// import { useState } from "react"

// export default function IndexSidePanel() {
//   const [status, setStatus] = useState("Idle")
//   const [messages, setMessages] = useState<{ role: string; text: string }[]>([])
//   const [inputValue, setInputValue] = useState("")

//   // 1. The "Python-Style" Function: Go get the text NOW.
//   const getPageContent = async () => {
//     try {
//       // Find the active tab
//       const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      
//       if (!tab.id) return ""

//       // INJECT script directly (No external file needed)
//       const result = await chrome.scripting.executeScript({
//         target: { tabId: tab.id },
//         func: () => {
//           // Just grab everything. We will clean it in Python.
//           return document.body.innerText
//         }
//       })

//       // The result comes back immediately
//       return result[0].result
//     } catch (e) {
//       console.error(e)
//       setStatus("Error: Cannot read this page (System Page?)")
//       return ""
//     }
//   }

//   const handleAsk = async () => {
//     setStatus("Reading Page...")
//     const rawText = await getPageContent()
    
//     if (!rawText) return

//     setStatus("Thinking...")
//     setMessages(prev => [...prev, { role: "user", text: inputValue }])
    
//     try {
//       // Send raw text to Python
//       const response = await fetch("http://localhost:8000/chat", {
//         method: "POST",
//         headers: { "Content-Type": "application/json" },
//         body: JSON.stringify({
//           context: rawText, 
//           question: inputValue
//         })
//       })

//       const data = await response.json()
//       setMessages(prev => [...prev, { role: "ai", text: data.answer }])
//       setStatus("Ready")
//     } catch (e) {
//       setStatus("Error: Python server not running?")
//     }
//     setInputValue("")
//   }

//   return (
//     <div style={{ padding: 16, fontFamily: "Arial", height: "100vh", display: "flex", flexDirection: "column" }}>
//       <h3>WikiChat (Direct Mode)</h3>
//       <p style={{ fontSize: 12, color: "gray" }}>Status: {status}</p>
      
//       <div style={{ flex: 1, overflowY: "auto", border: "1px solid #eee", padding: 10, marginBottom: 10 }}>
//         {messages.map((m, i) => (
//           <div key={i} style={{ 
//             marginBottom: 10, 
//             textAlign: m.role === "user" ? "right" : "left",
//             color: m.role === "user" ? "blue" : "black"
//           }}>
//             <strong>{m.role === "user" ? "You" : "AI"}:</strong> {m.text}
//           </div>
//         ))}
//       </div>

//       <input 
//         value={inputValue}
//         onChange={(e) => setInputValue(e.target.value)}
//         placeholder="Ask a question..."
//         style={{ padding: 10 }}
//       />
//       <button onClick={handleAsk} style={{ marginTop: 5, padding: 10, cursor: "pointer" }}>
//         Send
//       </button>
//     </div>
//   )
// }


import { useState, useEffect, useRef } from "react"

export default function IndexSidePanel() {
  // --- STATE ---
  const [activeTab, setActiveTab] = useState("chat") 
  const [username, setUsername] = useState("")
  const [secretKey, setSecretKey] = useState("")
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  
  // Chat State
  const [messages, setMessages] = useState<{ role: string; text: string }[]>([])
  const [input, setInput] = useState("")
  const [status, setStatus] = useState("Ready")
  
  // History State
  const [historyList, setHistoryList] = useState<any[]>([])

  // Auto-scroll ref
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // 1. HELPER: Auto-scroll to bottom
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }
  useEffect(scrollToBottom, [messages, status]) // Scroll when messages OR status change

  // 2. ON LOAD: Check for saved login
  useEffect(() => {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.get(["wikichat_username", "wikichat_secret"], (res) => {
        if (res.wikichat_username && res.wikichat_secret) {
          setUsername(res.wikichat_username)
          setSecretKey(res.wikichat_secret)
          setIsLoggedIn(true)
        }
      })
    }
  }, [])

  // 3. LOGIN LOGIC
  const handleLogin = () => {
    if(!username || !secretKey) return alert("Please enter both Username and PIN")
    
    // Save to Chrome Storage
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
        chrome.storage.sync.set({ 
            wikichat_username: username,
            wikichat_secret: secretKey
        })
    }
    setIsLoggedIn(true)
    setActiveTab("chat")
  }

  // 4. LOGOUT LOGIC
  const handleLogout = () => {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
        chrome.storage.sync.clear()
    }
    setUsername("")
    setSecretKey("")
    setIsLoggedIn(false)
    setHistoryList([])
  }

  // 5. FETCH HISTORY
  const fetchHistory = async () => {
    if (!isLoggedIn) return
    try {
      const res = await fetch(`http://127.0.0.1:8000/history/${username}?secret=${secretKey}`)
      const data = await res.json()
      setHistoryList(data.history || [])
    } catch (e) {
      console.error("Failed to fetch history", e)
    }
  }

  // 6. SEND MESSAGE LOGIC
  const handleAsk = async () => {
    if(!input.trim()) return // Don't send empty messages

    setStatus("Reading...")
    
    // A. Read Page Content
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
        const result = await chrome.scripting.executeScript({
            target: { tabId: tab.id! },
            func: () => document.body.innerText
        })
        const pageText = result[0].result
        
        setStatus("Thinking...")
        setMessages(prev => [...prev, { role: "user", text: input }])
        const currentInput = input
        setInput("") // Clear input box immediately

        // B. Send to Python Backend
        const payload = { 
            context: pageText, 
            question: currentInput,
            username: isLoggedIn ? username : null, 
            secret_key: isLoggedIn ? secretKey : null
        }

        const res = await fetch("http://127.0.0.1:8000/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        })
        const data = await res.json()
        
        setMessages(prev => [...prev, { role: "ai", text: data.answer }])
        
        // C. Update Status
        if(data.status === "saved") setStatus("Saved ✅")
        else setStatus("Anonymous 👻")

    } catch (e) {
        console.error(e)
        setStatus("Error ❌")
        setMessages(prev => [...prev, { role: "error", text: "Could not connect to Python server." }])
    }
  }

  // --- RENDER UI ---
  return (
    <div style={{ 
      height: "100vh", 
      display: "flex", 
      flexDirection: "column", 
      fontFamily: "Segoe UI, sans-serif",
      overflow: "hidden" // Prevents double scrollbar
    }}>
      
      {/* CSS Reset for Body margin */}
      <style>{`body { margin: 0; padding: 0; }`}</style>

      {/* HEADER */}
      <div style={{ 
        padding: "10px", 
        background: "#f8f9fa", 
        borderBottom: "1px solid #ddd", 
        display: "flex", 
        justifyContent: "space-between", 
        alignItems: "center"
      }}>
        <h3 style={{margin: 0, fontSize: "16px"}}>WikiChat 🧠</h3>
        <div style={{fontSize: "11px", color: isLoggedIn ? "green" : "gray"}}>
            {isLoggedIn ? `👤 ${username}` : "👻 Anonymous"}
        </div>
    </div>

                {/* Footer / Credits */}
        <div style={{ fontSize: "10px", color: "#666", margin: "10px", textAlign: "center" }}>
        Created by Prajwal Alewoor - Connect on{' '}
        <a 
            href="https://www.linkedin.com/in/prajwal-alewoor-4469a3258/" 
            target="_blank" 
            rel="noopener noreferrer"
            style={{ color: "#0077b5", textDecoration: "none", fontWeight: "bold" }}
        >
            LinkedIn
        </a>
        </div>

      {/* TABS NAVIGATION */}
      <div style={{ display: "flex", background: "#fff", borderBottom: "1px solid #eee" }}>
        {['chat', 'login', 'history'].map(tab => (
            <button 
                key={tab}
                onClick={() => { setActiveTab(tab); if(tab==='history') fetchHistory(); }} 
                style={{
                    flex: 1, 
                    padding: "10px", 
                    border: "none", 
                    background: activeTab === tab ? "#e7f1ff" : "transparent",
                    fontWeight: activeTab === tab ? "bold" : "normal",
                    borderBottom: activeTab === tab ? "2px solid #007bff" : "none",
                    cursor: "pointer"
                }}
            >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
        ))}
      </div>

      {/* MAIN CONTENT AREA (Scrollable) */}
      <div style={{ flex: 1, overflowY: "auto", padding: "15px", background: "#fff" }}>
        {/* --- TAB 1: CHAT --- */}
        {activeTab === "chat" && (
            <>
                {messages.length === 0 && (
                    <div style={{textAlign: "center", marginTop: "50%", transform: "translateY(-50%)", color: "#ccc"}}>
                        👋 Open a webpage and ask a question!
                    </div>
                )}
                
                {/* Message Bubbles */}
                {messages.map((m, i) => (
                <div key={i} style={{ 
                    marginBottom: 15, 
                    display: "flex", 
                    justifyContent: m.role === "user" ? "flex-end" : "flex-start" 
                }}>
                    <div style={{ 
                        maxWidth: "85%",
                        padding: "10px 14px", 
                        borderRadius: "12px",
                        background: m.role === "user" ? "#007bff" : "#f1f3f4",
                        color: m.role === "user" ? "white" : "#333",
                        boxShadow: "0 1px 2px rgba(0,0,0,0.1)",
                        fontSize: "13px",
                        lineHeight: "1.5",
                        whiteSpace: "pre-wrap", // Preserves paragraphs
                        wordBreak: "break-word"
                    }}>
                        {m.text}
                    </div>
                </div>
                ))}

                {/* "Thinking" Indicator Bubble */}
                {(status === "Reading..." || status === "Thinking...") && (
                   <div style={{ display: "flex", justifyContent: "flex-start", marginBottom: 15 }}>
                        <div style={{ 
                            padding: "8px 12px", 
                            borderRadius: "12px",
                            background: "#f1f3f4",
                            color: "#666",
                            fontSize: "12px",
                            fontStyle: "italic"
                        }}>
                           {status === "Reading..." ? "📖 Reading page..." : "🤔 Thinking..."}
                        </div>
                   </div>
                )}

                {/* Invisible Scroll Anchor */}
                <div ref={messagesEndRef} />
            </>
        )}

        {/* --- TAB 2: LOGIN --- */}
        {activeTab === "login" && (
            <div style={{ padding: 10 }}>
                <div style={{ marginBottom: 15 }}>
                    <label style={{display: "block", fontSize: 12, fontWeight: "bold", marginBottom: 5}}>Username</label>
                    <input 
                        value={username} 
                        onChange={e => setUsername(e.target.value)} 
                        style={{width: "100%", padding: "10px", borderRadius: 5, border: "1px solid #ddd"}}
                        placeholder="Ex: John Doe"
                    />
                </div>
                <div style={{ marginBottom: 20 }}>
                    <label style={{display: "block", fontSize: 12, fontWeight: "bold", marginBottom: 5}}>Secret PIN</label>
                    <input 
                        type="password"
                        value={secretKey} 
                        onChange={e => setSecretKey(e.target.value)} 
                        style={{width: "100%", padding: "10px", borderRadius: 5, border: "1px solid #ddd"}}
                        placeholder="Ex: 1234"
                    />
                </div>
                {!isLoggedIn ? (
                    <button onClick={handleLogin} style={{width: "100%", padding: 12, background: "#28a745", color: "white", border: "none", borderRadius: 5, cursor: "pointer", fontWeight: "bold"}}>
                        Login & Save Chats
                    </button>
                ) : (
                    <button onClick={handleLogout} style={{width: "100%", padding: 12, background: "#dc3545", color: "white", border: "none", borderRadius: 5, cursor: "pointer", fontWeight: "bold"}}>
                        Logout
                    </button>
                )}
            </div>
        )}

        {/* --- TAB 3: HISTORY --- */}
        {activeTab === "history" && (
            <div>
                {!isLoggedIn ? (
                    <p style={{textAlign:"center", color: "gray", marginTop: 20}}>🔒 Please Login to view history.</p>
                ) : (
                    <>
                        {historyList.length === 0 && <p style={{textAlign:"center", color: "#ccc"}}>No history found.</p>}
                        {historyList.map((item, i) => (
                            <div key={i} style={{ marginBottom: 15, padding: 12, border: "1px solid #eee", borderRadius: 8, background: "#fcfcfc" }}>
                                <div style={{fontSize: 11, color: "gray", marginBottom: 5}}>{item.time}</div>
                                <div style={{fontWeight: "bold", color: "#007bff", marginBottom: 6}}>Q: {item.question}</div>
                                <div style={{fontSize: 13, lineHeight: "1.4", color: "#333"}}>A: {item.answer}</div>
                            </div>
                        ))}
                    </>
                )}
            </div>
        )}
      </div>

      {/* FOOTER: INPUT BOX (Only for Chat Tab) */}
      {activeTab === "chat" && (
        <div style={{ 
            padding: "15px", 
            borderTop: "1px solid #eee", 
            background: "white",
            display: "flex",
            gap: "10px"
        }}>
            <input 
                value={input} 
                onChange={e => setInput(e.target.value)} 
                onKeyDown={(e) => { if (e.key === 'Enter') handleAsk() }} // Press Enter to send
                placeholder="Ask a question..." 
                style={{
                    flex: 1, 
                    padding: "10px 15px", 
                    borderRadius: "20px", 
                    border: "1px solid #ddd",
                    outline: "none",
                    fontSize: "14px"
                }} 
            />
            <button 
                onClick={handleAsk}
                style={{
                    background: "#007bff", 
                    color: "white", 
                    border: "none", 
                    padding: "10px 16px", 
                    borderRadius: "50%",
                    cursor: "pointer",
                    fontSize: "16px"
                }}
            >
                ➤
            </button>
        </div>
      )}
    </div>
  )
}