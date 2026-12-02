// Обгортка над BroadcastChannel: один канал для всіх вкладок одного сайту.
const APP_ID = "tabs-demo";

function createTabChannel({ name, id, handlers, onIgnored = () => {} }) {
  const channel = new BroadcastChannel(name);
  let closed = false;

  channel.addEventListener("message", (event) => {
    const message = event.data;

    // 1. Перевірка формату "конверта"
    if (
      !message ||
      message.app !== APP_ID ||
      typeof message.type !== "string" ||
      typeof message.from !== "string"
    ) {
      return onIgnored("невірний формат");
    }

    // 2. Свої повідомлення браузер і так не повертає, але підстрахуємось
    if (message.from === id) return;

    // 3. Тип має бути з нашого списку
    if (!Object.hasOwn(handlers, message.type)) {
      return onIgnored(`невідомий тип "${message.type}"`);
    }

    handlers[message.type](message.payload ?? {}, message.from);
  });

  return {
    send(type, payload) {
      if (closed) return false; // після close() postMessage кидає помилку
      channel.postMessage({ app: APP_ID, type, from: id, payload });
      return true;
    },
    close() {
      closed = true;
      channel.close();
    },
  };
}
