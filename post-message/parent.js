const frame = document.getElementById("frame");
const statusEl = document.getElementById("status");
const logEl = document.getElementById("log");
const form = document.getElementById("messageForm");
const input = document.getElementById("messageInput");
const sendBtn = document.getElementById("sendBtn");
const errorEl = document.getElementById("error");
const badBtn = document.getElementById("badBtn");
const swatchButtons = document.querySelectorAll(".swatch");

// ---------- Відображення ----------
function addLog(direction, text) {
  const item = document.createElement("li");
  item.className = "log__item";
  item.dataset.dir = direction; // out | in | ignored

  const arrow = { out: "→ iframe", in: "← iframe", ignored: "⚠" }[direction];
  const time = new Date().toLocaleTimeString();

  item.textContent = `${time}  ${arrow}  ${text}`; // textContent: чужий текст не стане HTML
  logEl.prepend(item);
  while (logEl.children.length > 10) logEl.lastChild.remove();
}

function setConnected(connected) {
  statusEl.dataset.state = connected ? "connected" : "waiting";
  statusEl.textContent = connected ? "Iframe підключено" : "Очікуємо iframe...";
  input.disabled = !connected;
  sendBtn.disabled = !connected;
  badBtn.disabled = !connected;
  swatchButtons.forEach((button) => (button.disabled = !connected));
}

function showError(text) {
  errorEl.textContent = text;
  setTimeout(() => (errorEl.textContent = ""), 3000);
}

// ---------- Міст ----------
const bridge = createBridge({
  getTarget: () => frame.contentWindow,
  handlers: {
    // Iframe завантажився і повідомив, що готовий: відповідаємо привітанням
    ready() {
      setConnected(true);
      bridge.send("init", { from: "Батьківське вікно" });
      addLog("in", "ready: iframe готовий");
    },
    message({ text }) {
      if (typeof text !== "string") return addLog("ignored", "message без тексту");
      addLog("in", text);
    },
  },
  onIgnored: (reason) => addLog("ignored", `Проігноровано: ${reason}`),
});

// ---------- Події інтерфейсу ----------
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = input.value.trim();
  if (!text) return showError("Введіть повідомлення");

  if (bridge.send("message", { text })) {
    addLog("out", text);
    input.value = "";
  } else {
    showError("Iframe недоступний");
  }
});

swatchButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const color = button.dataset.color;
    if (bridge.send("set-color", { color })) addLog("out", `set-color ${color}`);
  });
});

// Навмисно зіпсоване повідомлення (не за нашим протоколом): iframe має його відхилити
badBtn.addEventListener("click", () => {
  frame.contentWindow.postMessage("просто рядок, а не конверт", ORIGIN);
  addLog("out", "некоректне повідомлення (рядок замість об'єкта)");
});
