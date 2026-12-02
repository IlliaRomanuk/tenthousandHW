const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer, WebSocket } = require("ws");

const PORT = process.env.PORT || 3000;
const PAGES = {
  "/": ["index.html", "text/html"],
  "/index.html": ["index.html", "text/html"],
  "/app.js": ["app.js", "text/javascript"],
  "/styles.css": ["styles.css", "text/css"],
  "/styles.css": ["styles.css", "text/css"],
};

// Файлы страницы лежат в public; если такой папки нет, ищем рядом с server.js
const PUBLIC_DIR = fs.existsSync(path.join(__dirname, "public"))
  ? path.join(__dirname, "public")
  : __dirname;

// ---------- HTTP: отдаём файлы страницы ----------
const server = http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  // Служебные запросы браузера (иконка вкладки, Chrome DevTools): отвечаем "пусто", без 404
  if (url === "/favicon.ico" || url.startsWith("/.well-known/")) {
    res.writeHead(204);
    return res.end();
  }
  const page = PAGES[url];
  if (!page) {
    console.warn(`404: ${req.url}`);
    res.writeHead(404);
    return res.end("Not found");
  }
  fs.readFile(path.join(PUBLIC_DIR, page[0]), (err, data) => {
    if (err) {
      console.error(`Не удалось прочитать ${page[0]} в ${PUBLIC_DIR}: ${err.code}`);
      res.writeHead(err.code === "ENOENT" ? 404 : 500);
      return res.end(err.code === "ENOENT" ? `Файл ${page[0]} не найден` : "Server error");
    }
    res.writeHead(200, { "Content-Type": `${page[1]}; charset=utf-8` });
    res.end(data);
  });
});

// ---------- Состояние ----------
const wss = new WebSocketServer({ server });
const rooms = new Map(); // roomId -> { id, name, members: Set<ws> }
let nextRoomId = 1;
const MAX_HISTORY = 200; // сколько последних сообщений хранить в каждой комнате

// ---------- Вспомогательные функции ----------
const send = (ws, data) => {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
};
const sendError = (ws, message) => send(ws, { type: "error", message });
const usersOf = (room) => [...room.members].map((m) => m.user);
const roomList = () =>
  [...rooms.values()].map((r) => ({ id: r.id, name: r.name, count: r.members.size }));

function broadcastRoom(room, data, except) {
  for (const member of room.members) {
    if (member !== except) send(member, data);
  }
}

function broadcastRooms() {
  const data = { type: "rooms", rooms: roomList() };
  for (const client of wss.clients) {
    if (client.user) send(client, data);
  }
}

function leaveRoom(ws) {
  const room = rooms.get(ws.roomId);
  ws.roomId = null;
  if (!room) return;

  room.members.delete(ws); // комната остаётся, даже если в ней никого не осталось
  broadcastRoom(room, { type: "typing", roomId: room.id, user: ws.user, isTyping: false });
  broadcastRoom(room, { type: "users", roomId: room.id, users: usersOf(room) });
  broadcastRooms();
}

// Что получает пользователь при входе: название, участники и история комнаты
const joinedPayload = (room) => ({
  type: "joined",
  roomId: room.id,
  name: room.name,
  users: usersOf(room),
  history: room.history,
});

function joinRoom(ws, room) {
  if (ws.roomId === room.id) {
    return send(ws, joinedPayload(room));
  }
  if (ws.roomId) leaveRoom(ws); // переключение: сначала выходим из старой комнаты

  room.members.add(ws);
  ws.roomId = room.id;
  send(ws, joinedPayload(room));
  broadcastRoom(room, { type: "users", roomId: room.id, users: usersOf(room) }, ws);
  broadcastRooms();
}

// ---------- Обработчики типов сообщений ----------
const handlers = {
  login(ws, msg) {
    const user = String(msg.user ?? "").trim();
    if (!user || user.length > 20) return sendError(ws, "Ім'я: від 1 до 20 символів");
    ws.user = user;
    send(ws, { type: "logged_in", user });
    send(ws, { type: "rooms", rooms: roomList() });
  },

  list_rooms(ws) {
    send(ws, { type: "rooms", rooms: roomList() });
  },

  create_room(ws, msg) {
    const name = String(msg.name ?? "").trim();
    if (!name || name.length > 30) return sendError(ws, "Назва кімнати: від 1 до 30 символів");
    const room = { id: `room-${nextRoomId++}`, name, members: new Set(), history: [] };
    rooms.set(room.id, room);
    joinRoom(ws, room); // создатель сразу входит в комнату
  },

  join(ws, msg) {
    const room = rooms.get(msg.roomId);
    if (!room) return sendError(ws, "Кімнату не знайдено");
    joinRoom(ws, room);
  },

  leave(ws) {
    leaveRoom(ws);
    send(ws, { type: "left" });
  },

  message(ws, msg) {
    const room = rooms.get(ws.roomId);
    if (!room || msg.roomId !== ws.roomId) return sendError(ws, "Ви не в цій кімнаті");
    const text = String(msg.text ?? "").trim();
    if (!text) return sendError(ws, "Порожнє повідомлення");
    if (text.length > 1000) return sendError(ws, "Занадто довге повідомлення");
    const message = {
      type: "message",
      roomId: room.id,
      user: ws.user,
      text,
      timestamp: Date.now(),
    };
    room.history.push(message);
    if (room.history.length > MAX_HISTORY) room.history.shift(); // удаляем самое старое
    broadcastRoom(room, message);
  },

  typing(ws, msg) {
    const room = rooms.get(ws.roomId);
    if (!room || msg.roomId !== ws.roomId) return;
    broadcastRoom(
      room,
      { type: "typing", roomId: room.id, user: ws.user, isTyping: Boolean(msg.isTyping) },
      ws
    );
  },
};

// ---------- Подключения ----------
wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws.on("pong", () => (ws.isAlive = true));

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return sendError(ws, "Некоректний JSON");
    }
    if (!msg || typeof msg.type !== "string" || !Object.hasOwn(handlers, msg.type)) {
      return sendError(ws, "Невідомий тип повідомлення");
    }
    if (!ws.user && msg.type !== "login") return sendError(ws, "Спочатку виконайте вхід");
    handlers[msg.type](ws, msg);
  });

  ws.on("close", () => leaveRoom(ws)); // отключение = выход из комнаты
  ws.on("error", console.error);
});

// Раз в 30 секунд проверяем, что клиенты живы
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

server.listen(PORT, () => console.log(`http://localhost:${PORT}`));
