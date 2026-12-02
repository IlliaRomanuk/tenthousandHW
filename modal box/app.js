const emitter = new EventEmitter();

// ---------- Журнал подій (ще один підписник тих самих подій) ----------
const logEl = document.getElementById("log");
const MAX_LOG_ITEMS = 8;

function log(name, data) {
  const item = document.createElement("li");
  item.className = "log__item";

  const time = document.createElement("span");
  time.className = "log__time";
  time.textContent = new Date().toLocaleTimeString();

  const event = document.createElement("span");
  event.className = "log__event";
  event.textContent = name;

  const payload = document.createElement("span");
  payload.className = "log__payload";
  payload.textContent = data ? JSON.stringify(data) : "";

  item.append(time, event, payload);
  logEl.prepend(item);
  while (logEl.children.length > MAX_LOG_ITEMS) logEl.lastChild.remove();
}

// Підписуємо журнал ДО створення Modal: обробники викликаються в порядку підписки,
// тому в журналі "modal:open" з'явиться раніше за "modal:opened"
["modal:open", "modal:opened", "modal:close", "modal:closed"].forEach((name) => {
  emitter.on(name, (data) => log(name, data));
});
emitter.once("modal:opened", () => log("перше відкриття (once)"));

// ---------- Модалка ----------
new Modal(document.getElementById("modal"), emitter);

// ---------- Кнопки відкриття: лише надсилають подію ----------
document.querySelectorAll("[data-modal-open]").forEach((button) => {
  button.addEventListener("click", () => {
    emitter.emit("modal:open", {
      title: button.dataset.title,
      text: button.dataset.text,
    });
  });
});
