const messagesDiv = document.getElementById("messages");
const input = document.getElementById("userInput");
const chatListDiv = document.getElementById("chatList");
const themeBtn = document.getElementById("themeBtn");

let chatId = String(Date.now());  // ✅ garante que é string
let history = [];

/* ===== THEME ===== */
function applyTheme(theme) {
  document.body.className = theme;
  localStorage.setItem("theme", theme);
  themeBtn.textContent = theme === "dark-theme" ? "☀️" : "🌙";
  const highlightLink = document.getElementById("highlight-style");
  highlightLink.href = theme === "dark-theme"
    ? "https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github-dark.min.css"
    : "https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github.min.css";
}
function toggleTheme() {
  const current = document.body.classList.contains("dark-theme") ? "dark-theme" : "light-theme";
  applyTheme(current === "dark-theme" ? "light-theme" : "dark-theme");
}
const savedTheme = localStorage.getItem("theme") || "dark-theme";
applyTheme(savedTheme);

/* ===== CHATS ===== */
function getAllChats() { return JSON.parse(localStorage.getItem("allChats") || "{}"); }
function saveAllChats(chats) { localStorage.setItem("allChats", JSON.stringify(chats)); }
function loadChat() { history = getAllChats()[chatId] || []; renderHistory(); renderChatList(); }
function renderHistory() { messagesDiv.innerHTML = ""; for (let msg of history) addMessage(msg.content, msg.role === "user" ? "user" : "bot"); }
function renderChatList() {
  chatListDiv.innerHTML = "";
  const chats = getAllChats();
  for (let id in chats) {
    const firstMsg = chats[id].find(m => m.role === "user");
    const name = firstMsg ? firstMsg.content.slice(0, 20) : "Nova conversa";
    const div = document.createElement("div");
    div.classList.add("chat-item");
    if (id == chatId) div.classList.add("active");
    div.textContent = name;
    div.onclick = () => switchChat(id);
    chatListDiv.appendChild(div);
  }
}

/* ===== MENSAGENS ===== */
function addMessage(text, sender) {
  const row = document.createElement("div");
  row.classList.add("message-row", sender + "-row", sender);
  const avatar = document.createElement("div"); avatar.classList.add("avatar"); avatar.textContent = sender === "user" ? "👤" : "🤖";
  const msg = document.createElement("div"); msg.classList.add("message");
  if (sender === "bot") {
    msg.innerHTML = marked.parse(text);
    msg.querySelectorAll("pre code").forEach((block) => {
      hljs.highlightElement(block);
      const copyBtn = document.createElement("button");
      copyBtn.className = "copy-btn"; copyBtn.textContent = "Copiar";
      copyBtn.onclick = () => { navigator.clipboard.writeText(block.innerText); copyBtn.textContent = "Copiado!"; setTimeout(() => (copyBtn.textContent = "Copiar"), 2000); };
      block.parentNode.insertBefore(copyBtn, block);
    });
  } else { msg.textContent = text; }
  if (sender === "user") { row.appendChild(msg); row.appendChild(avatar); }
  else { row.appendChild(avatar); row.appendChild(msg); }
  messagesDiv.appendChild(row);
  messagesDiv.scrollTo({ top: messagesDiv.scrollHeight, behavior: "smooth" });
  return msg;
}
  
/* ===== STREAMING ===== */
async function sendMessage() {
  const text = input.value.trim();
  if (!text) return;
  addMessage(text, "user"); input.value = "";
  history.push({ role: "user", content: text });
  let chats = getAllChats(); chats[chatId] = history; saveAllChats(chats); renderChatList();
  const botDiv = addMessage("digitando", "bot"); botDiv.classList.add("typing");
  let dots = 0; const typingInterval = setInterval(() => { dots = (dots + 1) % 4; botDiv.textContent = "digitando" + ".".repeat(dots); }, 500);
  let reply = "", lastScroll = 0;
  try {
    const res = await fetch("/chat-stream", { 
      method: "POST", 
      headers: { "Content-Type": "application/json" }, 
      body: JSON.stringify({ message: text, history: history, chatId: chatId }) 
    });
    const reader = res.body.getReader(); const decoder = new TextDecoder("utf-8");
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      const chunk = decoder.decode(value, { stream: true }); reply += chunk;
      botDiv.innerHTML = marked.parse(reply);
      botDiv.querySelectorAll("pre code").forEach((block) => hljs.highlightElement(block));
      const now = Date.now(); if (now - lastScroll > 50) { messagesDiv.scrollTop = messagesDiv.scrollHeight; lastScroll = now; }
    }
  } catch (err) { console.error("Erro no streaming:", err); botDiv.textContent = "❌ Erro ao buscar resposta"; }
  finally { clearInterval(typingInterval); botDiv.classList.remove("typing"); if (reply) { botDiv.innerHTML = marked.parse(reply); botDiv.querySelectorAll("pre code").forEach((block) => hljs.highlightElement(block)); } }
  history.push({ role: "assistant", content: reply });
  let chatsFinal = getAllChats(); chatsFinal[chatId] = history; saveAllChats(chatsFinal); renderChatList();
}

/* ===== GERENCIAMENTO ===== */
function newChat() { 
  chatId = String(Date.now());  // ✅ agora sempre string
  history = []; 
  let chats = getAllChats(); 
  chats[chatId] = []; 
  saveAllChats(chats); 
  renderHistory(); 
  renderChatList(); 
}
async function clearChat() { 
  history = []; 
  let chats = getAllChats(); 
  chats[chatId] = []; 
  saveAllChats(chats); 
  messagesDiv.innerHTML = ""; 
  renderChatList();

  // também limpa uploads no backend
  await fetch("/clear-uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chatId: chatId })
  });
}
function switchChat(id) { chatId = id; loadChat(); }
function exportChat() {
  if (history.length === 0) { alert("Nenhuma conversa para exportar!"); return; }
  let content = history.map(msg => msg.role === "user" ? `👤 Usuário: ${msg.content}` : `🤖 Bot:\n${msg.content}`).join("\n\n");
  const blob = new Blob([content], { type: "text/markdown" }); const url = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = url; a.download = `chat_${chatId}.md`; document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
}

/* ===== UPLOAD ===== */
async function uploadFile(event) {
  const file = event.target.files[0]; if (!file) return;
  const formData = new FormData(); 
  formData.append("file", file);
  formData.append("chatId", chatId); // <--- envia junto com o upload
  try {
    const res = await fetch("/upload", { method: "POST", body: formData });
    const data = await res.json();
    if (data.error) addMessage("❌ Erro ao enviar arquivo: " + data.error, "bot");
    else addMessage("📂 Arquivo enviado com sucesso!\n\nPrévia:\n" + data.preview, "bot");
  } catch (err) { console.error("Erro upload:", err); addMessage("❌ Erro no upload: " + err.message, "bot"); }
}

/* ===== EVENTOS ===== */
input.addEventListener("keypress", function (e) { if (e.key === "Enter") sendMessage(); });
loadChat();
