const HEARTBEAT_MS = 3000; // як часто повідомляємо "я жива"
const STALE_MS = 9000; // скільки мовчання вважаємо закриттям вкладки
const MAX_FEED_ITEMS = 50;
const DEFAULT_COLOR = "#4f46e5";

const $ = (id) => document.getElementById(id);

const myId = `Tab-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
const tabs = new Map(); // id вкладки -> час останнього сигналу
const baseTitle = document.title;
let currentColor = DEFAULT_COLOR;
let unread = 0;

$("myId").textContent = myId;

// ---------- Відображення ----------
function renderTabs() {
  const chips = [myId, ...[...tabs.keys()].sort()].map((id) => {
    const chip = document.createElement("li");
    chip.className = id === myId ? "chip chip--me" : "chip";
    chip.textContent = id === myId ? `${id} (ви)` : id;
    return chip;
  });
  $("tabs").replaceChildren(...chips);
  $("count").textContent = String(tabs.size + 1);
}

function addMessage(direction, from, text) {
  const item = document.createElement("li");
  item.className = "msg";
  item.dataset.dir = direction; // out | in | system

  const head = document.createElement("div");
  head.className = "msg__head";
  head.textContent = `${direction === "out" ? "Ви" : from} · ${new Date().toLocaleTimeString()}`;

  const body = document.createElement("div");
  body.className = "msg__text";
  body.textContent = text; // textContent: чужий текст не стане HTML

  item.append(head, body);
  $("feed").append(item);
  while ($("feed").children.length > MAX_FEED_ITEMS) $("feed").firstChild.remove();
  $("feed").scrollTop = $("feed").scrollHeight;
}

function showError(text) {
  $("error").textContent = text;
  setTimeout(() => ($("error").textContent = ""), 3000);
}

function applyColor(color) {
  // Колір прийшов з іншої вкладки: перевіряємо, а не довіряємо
  if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return false;
  currentColor = color;
  document.documentElement.style.setProperty("--accent", color);
  document.querySelectorAll(".swatch").forEach((swatch) => {
    swatch.setAttribute("aria-pressed", String(swatch.dataset.color === color));
  });
  return true;
}

function touch(id) {
  tabs.set(id, Date.now());
  renderTabs();
}

// ---------- Запуск ----------
function start() {
  const channel = createTabChannel({
    name: APP_ID,
    id: myId,
    handlers: {
      // Нова вкладка відкрилась: запам'ятовуємо її і розповідаємо, що знаємо
      hello(_, from) {
        touch(from);
        channel.send("welcome", { color: currentColor });
      },
      // Відповідь на наш hello: дізнаємось про вкладку і поточний колір
      welcome({ color }, from) {
        touch(from);
        applyColor(color);
      },
      presence(_, from) {
        touch(from);
      },
      bye(_, from) {
        tabs.delete(from);
        renderTabs();
      },
      message({ text }, from) {
        if (typeof text !== "string" || !text.trim()) return;
        touch(from);
        addMessage("in", from, text);
        if (document.hidden) {
          unread += 1;
          document.title = `(${unread}) ${baseTitle}`; // бейдж у назві неактивної вкладки
        }
      },
      "set-color"({ color }, from) {
        if (applyColor(color)) addMessage("system", from, `змінила колір на ${color}`);
      },
    },
    onIgnored: (reason) => console.warn(`BroadcastChannel: проігноровано (${reason})`),
  });

  // Відправка повідомлення
  $("form").addEventListener("submit", (event) => {
    event.preventDefault();
    const text = $("text").value.trim();
    if (!text) return showError("Введіть повідомлення");

    channel.send("message", { text });
    addMessage("out", myId, text); // власні повідомлення канал нам не повертає
    $("text").value = "";
  });

  // Зміна кольору для всіх вкладок
  document.querySelectorAll(".swatch").forEach((swatch) => {
    swatch.addEventListener("click", () => {
      const color = swatch.dataset.color;
      applyColor(color);
      channel.send("set-color", { color });
    });
  });

  // Скидаємо бейдж, коли вкладка знову на екрані
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      unread = 0;
      document.title = baseTitle;
    }
  });

  // Серцебиття: "я жива" + прибирання вкладок, які замовкли
  const timer = setInterval(() => {
    channel.send("presence");
    const now = Date.now();
    for (const [id, seen] of tabs) {
      if (now - seen > STALE_MS) tabs.delete(id);
    }
    renderTabs();
  }, HEARTBEAT_MS);

  // Закриття вкладки: прощаємось і звільняємо канал
  window.addEventListener("pagehide", () => {
    clearInterval(timer);
    channel.send("bye");
    channel.close();
  });

  applyColor(DEFAULT_COLOR);
  renderTabs();
  channel.send("hello"); // "Я нова вкладка, хто тут є?"
}

if ("BroadcastChannel" in window) {
  start();
} else {
  $("support").hidden = false;
  $("text").disabled = true;
  $("sendBtn").disabled = true;
}
