const $ = (id) => document.getElementById(id);

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text; // textContent захищає від XSS
  if (className) node.className = className;
  return node;
}

function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

// ---------- Стан ----------
let ws;
let reconnectDelay = 1000;
let restore = true; // чи треба повертатися в останню кімнату
let roomsCache = [];
let currentRoomId = null;
let pendingRoomId = null;
let isTyping = false;
const histories = new Map(); // roomId -> повідомлення за сесію
const typingUsers = new Set();

const user =
  localStorage.getItem("chat:user") ||
  (prompt("Ваше ім'я:") || "").trim() ||
  `Guest-${Math.floor(Math.random() * 1000)}`;
localStorage.setItem("chat:user", user);

// ---------- Відображення ----------
let errorTimer;
function showError(message) {
  $("error").textContent = message;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => ($("error").textContent = ""), 4000);
}

function setConnection(text, state) {
  $("status").textContent = `${user} · ${text}`;
  $("status").dataset.state = state; // online | offline (колір у CSS)
}

function setComposerEnabled(enabled) {
  $("text").disabled = !enabled;
  $("sendBtn").disabled = !enabled;
  if (enabled) $("text").focus();
}

function renderRooms() {
  const list = $("rooms");
  list.replaceChildren();
  if (roomsCache.length === 0) {
    list.append(el("li", "Кімнат поки немає. Створіть першу!", "rooms__empty"));
    return;
  }
  for (const room of roomsCache) {
    const button = el("button", undefined, room.id === currentRoomId ? "room room--active" : "room");
    button.type = "button";
    button.append(el("span", room.name), el("span", String(room.count), "room__count"));
    button.onclick = () => joinRoom(room.id);

    const li = document.createElement("li");
    li.append(button);
    list.append(li);
  }
}

function renderUsers(users) {
  $("users").replaceChildren(...users.map((name) => el("span", name, "user-chip")));
}

function appendMessage(m) {
  const own = m.user === user;
  const box = el("div", undefined, own ? "msg msg--own" : "msg");

  const head = el("div", undefined, "msg__head");
  const time = new Date(m.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  head.append(el("span", own ? "Ви" : m.user, "msg__author"), el("time", time));

  box.append(head, el("p", m.text, "msg__text"));
  $("messages").append(box);
  $("messages").scrollTop = $("messages").scrollHeight;
}

function renderMessages() {
  const list = $("messages");
  list.replaceChildren();
  if (!currentRoomId) {
    return list.append(el("p", "Оберіть кімнату або створіть нову, щоб почати спілкування", "messages__hint"));
  }
  const history = histories.get(currentRoomId) ?? [];
  if (history.length === 0) {
    return list.append(el("p", "Повідомлень поки немає. Напишіть перше!", "messages__hint"));
  }
  for (const m of history) appendMessage(m);
}

function renderTyping() {
  const names = [...typingUsers];
  $("typing").textContent =
    names.length === 0
      ? ""
      : names.length === 1
        ? `${names[0]} пише повідомлення...`
        : `${names.join(", ")} пишуть повідомлення...`;
}

function resetRoomView() {
  currentRoomId = null;
  typingUsers.clear();
  isTyping = false;
  $("title").textContent = "Оберіть кімнату";
  renderUsers([]);
  renderMessages();
  renderTyping();
  renderRooms();
  setComposerEnabled(false);
}

// ---------- Відправка ----------
function send(obj) {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    showError("Немає з'єднання із сервером");
    return false;
  }
  ws.send(JSON.stringify(obj));
  return true;
}

function joinRoom(roomId) {
  if (roomId === currentRoomId) return;
  pendingRoomId = roomId;
  send({ type: "join", roomId });
}

// ---------- Повідомлення від сервера ----------
const handlers = {
  logged_in() {},

  rooms(m) {
    roomsCache = m.rooms;
    renderRooms();
    if (restore) {
      restore = false;
      const last = localStorage.getItem("chat:lastRoom");
      if (last && m.rooms.some((r) => r.id === last)) joinRoom(last);
    }
  },

  joined(m) {
    // Застарілу відповідь при швидкому перемиканні ігноруємо
    if (pendingRoomId && m.roomId !== pendingRoomId) return;
    currentRoomId = m.roomId;
    histories.set(m.roomId, m.history ?? []); // история приходит с сервера
    typingUsers.clear();
    isTyping = false;
    $("title").textContent = m.name;
    localStorage.setItem("chat:lastRoom", m.roomId);
    renderUsers(m.users);
    renderMessages();
    renderTyping();
    renderRooms();
    setComposerEnabled(true);
  },

  users(m) {
    if (m.roomId !== currentRoomId) return;
    renderUsers(m.users);
    for (const name of typingUsers) {
      if (!m.users.includes(name)) typingUsers.delete(name);
    }
    renderTyping();
  },

  message(m) {
    if (!histories.has(m.roomId)) histories.set(m.roomId, []);
    histories.get(m.roomId).push(m);
    if (m.roomId !== currentRoomId) return;
    if (histories.get(m.roomId).length === 1) renderMessages(); // прибрати підказку
    else appendMessage(m);
    typingUsers.delete(m.user); // надіслав повідомлення, отже перестав друкувати
    renderTyping();
  },

  typing(m) {
    if (m.roomId !== currentRoomId) return;
    if (m.isTyping) typingUsers.add(m.user);
    else typingUsers.delete(m.user);
    renderTyping();
  },

  left() {
    resetRoomView();
  },

  error(m) {
    showError(m.message);
  },
};

// ---------- З'єднання і перепідключення ----------
function connect() {
  ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`);

  ws.onopen = () => {
    reconnectDelay = 1000;
    restore = true;
    setConnection("online", "online");
    send({ type: "login", user });
  };

  ws.onmessage = (event) => {
    let m;
    try {
      m = JSON.parse(event.data);
    } catch {
      return console.warn("Некоректне повідомлення від сервера", event.data);
    }
    if (m && handlers[m.type]) handlers[m.type](m);
  };

  ws.onclose = () => {
    setConnection(`немає зв'язку, повтор через ${reconnectDelay / 1000} с`, "offline");
    pendingRoomId = null;
    resetRoomView(); // сервер нас забув, після повернення зайдемо в кімнату знову
    setTimeout(connect, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 10000);
  };
}

// ---------- Події інтерфейсу ----------
$("createForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("roomName").value.trim();
  if (!name) return showError("Введіть назву кімнати");
  pendingRoomId = null; // кімнату обере сервер
  if (send({ type: "create_room", name })) $("roomName").value = "";
});

const stopTyping = debounce(() => {
  if (!isTyping) return;
  isTyping = false;
  send({ type: "typing", roomId: currentRoomId, isTyping: false });
}, 1500);

$("text").addEventListener("input", () => {
  if (!currentRoomId) return;
  if (!isTyping) {
    isTyping = true; // подія "почав друкувати" йде один раз
    send({ type: "typing", roomId: currentRoomId, isTyping: true });
  }
  stopTyping(); // таймер "перестав друкувати" скидається при кожному символі
});

$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("text").value.trim();
  if (!text) return showError("Не можна надіслати порожнє повідомлення");
  if (!currentRoomId) return showError("Спочатку оберіть кімнату");
  if (send({ type: "message", roomId: currentRoomId, text })) {
    $("text").value = "";
    if (isTyping) {
      isTyping = false;
      send({ type: "typing", roomId: currentRoomId, isTyping: false });
    }
  }
});

resetRoomView();
connect();
