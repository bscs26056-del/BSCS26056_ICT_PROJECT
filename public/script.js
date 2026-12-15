const chat = document.getElementById("chat");
const input = document.getElementById("input");
const button = document.getElementById("send");
const clearBtn = document.getElementById("clear-btn");
const sidebarNewBtn = document.getElementById("sidebar-new-btn");
const clearAllBtn = document.getElementById("clear-all-btn");
const historySidebar = document.getElementById("history-sidebar");
const historyList = document.getElementById("history-list");
const historyEmpty = document.getElementById("history-empty");
const toggleHistoryBtn = document.getElementById("toggle-history-btn");
const closeSidebarBtn = document.getElementById("close-sidebar-btn");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");
const catLoader = document.getElementById("cat-loader");
const catStatusText = document.getElementById("cat-status-text");
const statusPill = document.getElementById("status-pill");
const statusLed = document.getElementById("status-led");
const welcomeBanner = document.getElementById("welcome-banner");

const STORAGE_KEY = "neko_term_history_v1";

const THINKING_PHRASES = [
  "Hold on, I'm thinking...",
  "Processing your request...",
  "Just a moment, working on it..."
];

// One id per conversation session. Refreshing or starting New Chat creates a new session.
let sessionId = createSessionId();
let currentMessages = [];
let sessions = loadSessions();
let isLoading = false;
let phraseTimer = null;
let phraseIndex = 0;
let clearConfirmTimer = null;

function createSessionId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return "session-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}

function formatTime(date = new Date()) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatHistoryDate(timestamp) {
  const date = new Date(timestamp);
  return date.toLocaleDateString([], { month: "short", day: "numeric" }) + " " + formatTime(date);
}

function scrollToBottom() {
  chat.scrollTop = chat.scrollHeight;
}

function loadSessions() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSessions() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

function deriveTitle(messages) {
  const firstUser = messages.find((m) => m.who === "user");
  const raw = firstUser ? firstUser.text : "New conversation";
  return raw.length > 36 ? raw.slice(0, 36).trimEnd() + "..." : raw;
}

function persistCurrentSession() {
  if (currentMessages.length === 0) return;

  const entry = {
    id: sessionId,
    title: deriveTitle(currentMessages),
    updatedAt: Date.now(),
    messages: currentMessages.slice()
  };

  sessions = [entry, ...sessions.filter((s) => s.id !== sessionId)];
  saveSessions();
  renderHistoryList();
}

async function copyTextToClipboard(text, btn) {
  let copied = false;

  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (!copied) {
    const temp = document.createElement("textarea");
    temp.value = text;
    temp.setAttribute("readonly", "");
    temp.style.position = "fixed";
    temp.style.opacity = "0";
    document.body.appendChild(temp);
    temp.select();
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    document.body.removeChild(temp);
  }

  if (copied) {
    btn.textContent = "COPIED!";
    btn.classList.add("is-copied");
    window.setTimeout(() => {
      btn.textContent = "COPY";
      btn.classList.remove("is-copied");
    }, 1400);
  }
}

function createMessageElement(text, who, timeLabel, isError = false) {
  const div = document.createElement("div");
  div.className = "msg " + who + (isError ? " is-error" : "");

  const meta = document.createElement("div");
  meta.className = "msg-meta";

  const sender = document.createElement("span");
  sender.className = "msg-sender";
  sender.textContent = who === "user" ? "[YOU]" : isError ? "[SYSTEM ERROR]" : "[CAT-BOT]";

  const metaRight = document.createElement("div");
  metaRight.className = "msg-meta-right";

  const time = document.createElement("span");
  time.className = "msg-time";
  time.textContent = timeLabel;

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "copy-btn";
  copyBtn.textContent = "COPY";
  copyBtn.title = "Copy message";
  copyBtn.addEventListener("click", () => {
    copyTextToClipboard(text, copyBtn);
  });

  metaRight.appendChild(time);
  metaRight.appendChild(copyBtn);
  meta.appendChild(sender);
  meta.appendChild(metaRight);

  const body = document.createElement("div");
  body.className = "msg-body";
  body.textContent = text;

  div.appendChild(meta);
  div.appendChild(body);
  return div;
}

function addMessage(text, who, isError = false) {
  if (welcomeBanner) {
    welcomeBanner.classList.add("is-hidden");
  }

  const timeLabel = formatTime();
  const div = createMessageElement(text, who, timeLabel, isError);
  chat.appendChild(div);
  scrollToBottom();

  currentMessages.push({ who, text, time: timeLabel, isError });
  persistCurrentSession();
  return div;
}

function renderHistoryList() {
  if (!historyList || !historyEmpty) return;

  historyList.innerHTML = "";

  if (sessions.length === 0) {
    historyEmpty.classList.remove("is-hidden");
  } else {
    historyEmpty.classList.add("is-hidden");
  }

  if (clearAllBtn) {
    clearAllBtn.disabled = isLoading || sessions.length === 0;
  }

  sessions.forEach((session) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "history-item" + (session.id === sessionId ? " is-active" : "");
    item.setAttribute("role", "listitem");

    const title = document.createElement("span");
    title.className = "history-item-title";
    title.textContent = session.title;

    const meta = document.createElement("span");
    meta.className = "history-item-meta";

    const count = document.createElement("span");
    const msgCount = Array.isArray(session.messages) ? session.messages.length : 0;
    count.textContent = msgCount + (msgCount === 1 ? " msg" : " msgs");

    const date = document.createElement("span");
    date.textContent = formatHistoryDate(session.updatedAt);

    meta.appendChild(count);
    meta.appendChild(date);
    item.appendChild(title);
    item.appendChild(meta);

    item.addEventListener("click", () => {
      loadConversation(session.id);
    });

    historyList.appendChild(item);
  });
}

function loadConversation(targetId) {
  if (isLoading) return;
  resetClearAllState();
  const found = sessions.find((s) => s.id === targetId);
  if (!found) return;

  sessionId = found.id;
  currentMessages = Array.isArray(found.messages) ? found.messages.slice() : [];
  chat.innerHTML = "";

  if (currentMessages.length === 0) {
    if (welcomeBanner) welcomeBanner.classList.remove("is-hidden");
  } else {
    if (welcomeBanner) welcomeBanner.classList.add("is-hidden");
    currentMessages.forEach((msg) => {
      const el = createMessageElement(msg.text, msg.who, msg.time || "", Boolean(msg.isError));
      chat.appendChild(el);
    });
    scrollToBottom();
  }

  renderHistoryList();
  setSidebarOpen(false);
  input.focus();
}

function setSidebarOpen(open) {
  if (!historySidebar || !sidebarBackdrop) return;
  if (open) {
    historySidebar.classList.add("is-open");
    sidebarBackdrop.classList.remove("is-hidden");
    if (toggleHistoryBtn) toggleHistoryBtn.setAttribute("aria-expanded", "true");
  } else {
    historySidebar.classList.remove("is-open");
    sidebarBackdrop.classList.add("is-hidden");
    if (toggleHistoryBtn) toggleHistoryBtn.setAttribute("aria-expanded", "false");
  }
}

function startPhraseRotation() {
  stopPhraseRotation();
  phraseIndex = Math.floor(Math.random() * THINKING_PHRASES.length);
  catStatusText.textContent = THINKING_PHRASES[phraseIndex];

  phraseTimer = window.setInterval(() => {
    phraseIndex = (phraseIndex + 1) % THINKING_PHRASES.length;
    catStatusText.textContent = THINKING_PHRASES[phraseIndex];
  }, 2200);
}

function stopPhraseRotation() {
  if (phraseTimer !== null) {
    window.clearInterval(phraseTimer);
    phraseTimer = null;
  }
}

function setLoading(active) {
  isLoading = active;
  button.disabled = active;
  if (clearBtn) clearBtn.disabled = active;
  if (sidebarNewBtn) sidebarNewBtn.disabled = active;
  if (clearAllBtn) clearAllBtn.disabled = active || sessions.length === 0;

  if (active) {
    startPhraseRotation();
    catLoader.classList.remove("is-hidden");
    catLoader.setAttribute("aria-hidden", "false");
    statusLed.classList.add("is-busy");
    statusPill.classList.add("is-busy");
    statusPill.textContent = "THINKING";
    scrollToBottom();
  } else {
    stopPhraseRotation();
    catLoader.classList.add("is-hidden");
    catLoader.setAttribute("aria-hidden", "true");
    statusLed.classList.remove("is-busy");
    statusPill.classList.remove("is-busy");
    statusPill.textContent = "READY";
  }
}

function triggerSendFeedback() {
  button.classList.add("is-sending");
  window.setTimeout(() => {
    button.classList.remove("is-sending");
  }, 150);
}

async function send() {
  if (isLoading) return;

  const message = input.value.trim();
  if (!message) return;

  triggerSendFeedback();
  addMessage(message, "user");
  input.value = "";
  setLoading(true);

  try {
    const response = await fetch("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: message, session_id: sessionId })
    });
    if (!response.ok) {
      throw new Error("Server error " + response.status);
    }
    const data = await response.json();
    addMessage(data.answer, "bot");
  } catch (error) {
    addMessage("Error: " + error.message, "bot", true);
  } finally {
    setLoading(false);
    input.focus();
  }
}

function resetChat() {
  if (isLoading) return;
  resetClearAllState();
  sessionId = createSessionId();
  currentMessages = [];
  chat.innerHTML = "";
  if (welcomeBanner) {
    welcomeBanner.classList.remove("is-hidden");
  }
  renderHistoryList();
  setSidebarOpen(false);
  input.focus();
}

function resetClearAllState() {
  if (clearConfirmTimer !== null) {
    window.clearTimeout(clearConfirmTimer);
    clearConfirmTimer = null;
  }
  if (clearAllBtn) {
    clearAllBtn.classList.remove("is-confirming");
    clearAllBtn.textContent = "CLEAR ALL";
  }
}

function handleClearAll() {
  if (isLoading || sessions.length === 0) return;

  if (!clearAllBtn.classList.contains("is-confirming")) {
    clearAllBtn.classList.add("is-confirming");
    clearAllBtn.textContent = "CONFIRM?";
    clearConfirmTimer = window.setTimeout(resetClearAllState, 3500);
    return;
  }

  resetClearAllState();
  sessions = [];
  saveSessions();
  resetChat();
}

button.addEventListener("click", send);
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    send();
  }
});

if (clearBtn) clearBtn.addEventListener("click", resetChat);
if (sidebarNewBtn) sidebarNewBtn.addEventListener("click", resetChat);
if (clearAllBtn) clearAllBtn.addEventListener("click", handleClearAll);
if (toggleHistoryBtn) toggleHistoryBtn.addEventListener("click", () => setSidebarOpen(true));
if (closeSidebarBtn) closeSidebarBtn.addEventListener("click", () => setSidebarOpen(false));
if (sidebarBackdrop) sidebarBackdrop.addEventListener("click", () => setSidebarOpen(false));

renderHistoryList();
