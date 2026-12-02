// Обгортка над localStorage: зберігає JSON і синхронізує зміни між вікнами.
const STORAGE_PREFIX = "sync-demo:";

function createStore({ key, initial, validate = () => true }) {
  const storageKey = STORAGE_PREFIX + key;
  const subscribers = new Set();

  // Читаємо завжди зі сховища: там найсвіжіші дані з усіх вікон
  function read() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw === null) return structuredClone(initial);
      const value = JSON.parse(raw);
      return validate(value) ? value : structuredClone(initial); // у DevTools дані можна зіпсувати
    } catch {
      return structuredClone(initial);
    }
  }

  function write(value) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(value));
      return true;
    } catch (error) {
      // Сховище переповнене або заборонене (приватний режим, налаштування браузера)
      console.error("Не вдалося записати в localStorage:", error);
      return false;
    }
  }

  function notify(source, event) {
    const value = read();
    for (const callback of [...subscribers]) callback(value, source, event);
  }

  function set(value) {
    if (!write(value)) return false;
    notify("local"); // у цьому вікні подія storage не спрацює, тому сповіщаємо самі
    return true;
  }

  // Прочитати свіже значення, змінити, записати. Так не губимо зміни інших вікон
  function update(change) {
    return set(change(read()));
  }

  function subscribe(callback) {
    subscribers.add(callback);
    callback(read(), "init"); // одразу віддаємо поточний стан
    return () => subscribers.delete(callback);
  }

  // Подія storage приходить лише у ІНШИХ вікнах, коли дані змінило одне з них
  window.addEventListener("storage", (event) => {
    if (event.storageArea !== localStorage) return;
    // event.key === null означає localStorage.clear()
    if (event.key === storageKey || event.key === null) notify("remote", event);
  });

  return { get: read, set, update, subscribe };
}
