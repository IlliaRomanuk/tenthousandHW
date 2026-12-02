const $ = (id) => document.getElementById(id);

const windowId = `Вікно ${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
$("windowId").textContent = windowId;

// ---------- Сховища (кожне зберігається під своїм ключем) ----------
const isTodoList = (value) =>
  Array.isArray(value) &&
  value.every(
    (item) =>
      item &&
      typeof item.id === "string" &&
      typeof item.text === "string" &&
      typeof item.done === "boolean"
  );

const todos = createStore({ key: "todos", initial: [], validate: isTodoList });
const theme = createStore({
  key: "theme",
  initial: "auto",
  validate: (value) => ["auto", "light", "dark"].includes(value),
});
const note = createStore({ key: "note", initial: "", validate: (v) => typeof v === "string" });

// ---------- Допоміжне ----------
const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

let errorTimer;
function showError(text) {
  $("error").textContent = text;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => ($("error").textContent = ""), 4000);
}

// Якщо запис не вдався (переповнено або заборонено), повідомляємо користувача
const saved = (ok) => {
  if (!ok) showError("Не вдалося зберегти: сховище браузера недоступне або переповнене");
};

// ---------- Журнал ----------
function logChange(name, source, event) {
  if (source === "init") return;

  const item = document.createElement("li");
  item.className = "log__item";
  item.dataset.source = source;

  let text;
  if (source === "local") {
    text = `↑ ${name}: змінено у цьому вікні`;
  } else {
    const preview = event?.newValue === null ? "видалено" : String(event?.newValue).slice(0, 40);
    text = `↓ ${name}: подія storage з іншого вікна (${preview})`;
    $("syncInfo").textContent = `остання синхронізація: ${new Date().toLocaleTimeString()}`;
  }
  item.textContent = `${new Date().toLocaleTimeString()}  ${text}`;

  $("log").prepend(item);
  while ($("log").children.length > 8) $("log").lastChild.remove();
}

// ---------- Список справ ----------
function renderTodos(list) {
  const items = list.map((todo) => {
    const li = document.createElement("li");
    li.className = todo.done ? "todo todo--done" : "todo";
    li.dataset.id = todo.id;

    const label = document.createElement("label");
    label.className = "todo__label";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = todo.done;
    checkbox.dataset.action = "toggle";
    const text = document.createElement("span");
    text.textContent = todo.text; // textContent: текст не стане HTML
    label.append(checkbox, text);

    const remove = document.createElement("button");
    remove.className = "todo__remove";
    remove.dataset.action = "remove";
    remove.setAttribute("aria-label", `Видалити: ${todo.text}`);
    remove.textContent = "×";

    li.append(label, remove);
    return li;
  });

  $("todoList").replaceChildren(...items);
  const left = list.filter((todo) => !todo.done).length;
  $("todoCount").textContent = list.length ? `Залишилось: ${left} з ${list.length}` : "Список порожній";
  $("clearDone").disabled = !list.some((todo) => todo.done);
}

todos.subscribe((list, source, event) => {
  renderTodos(list);
  logChange("список справ", source, event);
});

$("todoForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = $("todoInput").value.trim();
  if (!text) return showError("Введіть текст справи");

  saved(todos.update((list) => [...list, { id: makeId(), text, done: false }]));
  $("todoInput").value = "";
});

// Один обробник на весь список (делегування подій)
$("todoList").addEventListener("click", (event) => {
  const action = event.target.dataset.action;
  const id = event.target.closest("li")?.dataset.id;
  if (!action || !id) return;

  if (action === "toggle") {
    saved(todos.update((list) => list.map((t) => (t.id === id ? { ...t, done: !t.done } : t))));
  } else if (action === "remove") {
    saved(todos.update((list) => list.filter((t) => t.id !== id)));
  }
});

$("clearDone").addEventListener("click", () => {
  saved(todos.update((list) => list.filter((t) => !t.done)));
});

// ---------- Тема ----------
theme.subscribe((value, source, event) => {
  document.documentElement.dataset.theme = value;
  $("themeButtons").querySelectorAll("button").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.themeValue === value));
  });
  logChange("тема", source, event);
});

$("themeButtons").addEventListener("click", (event) => {
  const value = event.target.dataset.themeValue;
  if (value) saved(theme.set(value));
});

// ---------- Спільна нотатка ----------
note.subscribe((value, source, event) => {
  const area = $("note");
  if (source !== "local" && area.value !== value) {
    // Не збиваємо курсор, якщо користувач у цей момент друкує
    const { selectionStart, selectionEnd } = area;
    area.value = value;
    area.setSelectionRange(Math.min(selectionStart, value.length), Math.min(selectionEnd, value.length));
  }
  logChange("нотатка", source, event);
});

// debounce: не пишемо в сховище на кожну літеру
$("note").addEventListener("input", debounce(() => saved(note.set($("note").value)), 300));
