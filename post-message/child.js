const statusEl = document.getElementById("status");
const logEl = document.getElementById("log");
const form = document.getElementById("messageForm");
const input = document.getElementById("messageInput");
const sendBtn = document.getElementById("sendBtn");
const errorEl = document.getElementById("error");

// ---------- Відображення ----------
function addLog(direction, text) {
  const item = document.createElement("li");
  item.className = "log__item";
  item.dataset.dir = direction; // out | in | ignored

  const arrow = { out: "→ parent", in: "← parent", ignored: "⚠" }[direction];
  item.textContent = `${new Date().toLocaleTimeString()}  ${arrow}  ${text}`;
  logEl.prepend(item);
  while (logEl.children.length > 10) logEl.lastChild.remove();
}

function showError(text) {
  errorEl.textContent = text;
  setTimeout(() => (errorEl.textContent = ""), 3000);
}

// ---------- Перевірка: чи ми справді всередині iframe ----------
const insideIframe = window.parent !== window;

if (!insideIframe) {
  statusEl.textContent = "Відкрийте index.html";
  addLog("ignored", "Ця сторінка працює лише всередині iframe");
} else {
  // ---------- Міст ----------
  const bridge = createBridge({
    getTarget: () => window.parent,
    handlers: {
      init({ from }) {
        statusEl.dataset.state = "connected";
        statusEl.textContent = `Підключено: ${from}`;
        input.disabled = false;
        sendBtn.disabled = false;
      },
      message({ text }) {
        if (typeof text !== "string") return addLog("ignored", "message без тексту");
        addLog("in", text);
      },
      "set-color"({ color }) {
        // Колір приходить ззовні, тому перевіряємо формат, а не довіряємо
        if (!/^#[0-9a-f]{6}$/i.test(color)) {
          return addLog("ignored", "некоректний колір");
        }
        document.documentElement.style.setProperty("--accent", color);
        addLog("in", `колір змінено на ${color}`);
      },
    },
    onIgnored: (reason) => addLog("ignored", `Проігноровано: ${reason}`),
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return showError("Введіть повідомлення");

    if (bridge.send("message", { text })) {
      addLog("out", text);
      input.value = "";
    }
  });

  // Рукостискання: повідомляємо батьківське вікно, що ми завантажились
  bridge.send("ready");
}
