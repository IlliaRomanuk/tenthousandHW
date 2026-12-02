// Спільний "міст" для батьківського вікна і iframe.
// Інкапсулює безпечну відправку та прийом postMessage.
const APP_ID = "postmessage-demo";

// Для file:// браузер дає origin "null", порівняти його неможливо.
// Тоді targetOrigin = "*", а захист тримається на перевірці event.source.
const ORIGIN = location.origin === "null" ? "*" : location.origin;

function createBridge({ getTarget, handlers, onIgnored = () => {} }) {
  window.addEventListener("message", (event) => {
    // 1. Лише повідомлення від потрібного вікна (чужі, наприклад від розширень, тихо ігноруємо)
    if (event.source !== getTarget()) return;

    // 2. Перевірка origin відправника
    if (ORIGIN !== "*" && event.origin !== ORIGIN) {
      return onIgnored("невірний origin", event);
    }

    // 3. Перевірка формату "конверта"
    const message = event.data;
    if (!message || message.app !== APP_ID || typeof message.type !== "string") {
      return onIgnored("невірний формат", event);
    }

    // 4. Перевірка, що такий тип повідомлень ми вміємо обробляти
    if (!Object.hasOwn(handlers, message.type)) {
      return onIgnored(`невідомий тип "${message.type}"`, event);
    }

    handlers[message.type](message.payload ?? {}, event);
  });

  return {
    send(type, payload) {
      const target = getTarget();
      if (!target) return false; // вікна ще немає
      target.postMessage({ app: APP_ID, type, payload }, ORIGIN);
      return true;
    },
  };
}
