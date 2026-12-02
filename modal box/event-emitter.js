class EventEmitter {
  #events = new Map(); // назва події -> Set обробників

  on(event, callback) {
    if (typeof callback !== "function") {
      throw new TypeError("callback must be a function");
    }
    if (!this.#events.has(event)) {
      this.#events.set(event, new Set());
    }
    this.#events.get(event).add(callback); // Set не пропустить дубль
    return () => this.off(event, callback); // зручно: on повертає функцію відписки
  }

  once(event, callback) {
    const wrapper = (...args) => {
      this.off(event, wrapper); // спочатку відписуємось, потім викликаємо
      callback(...args);
    };
    return this.on(event, wrapper);
  }

  off(event, callback) {
    const listeners = this.#events.get(event);
    if (!listeners) return;

    listeners.delete(callback);
    if (listeners.size === 0) this.#events.delete(event);
  }

  emit(event, ...args) {
    const listeners = this.#events.get(event);
    if (!listeners) return false;

    // Копія: once і off всередині обробників не ламають обхід
    for (const callback of [...listeners]) {
      try {
        callback(...args);
      } catch (error) {
        // Помилка одного підписника не повинна зупиняти інших
        console.error(`Помилка в обробнику "${event}":`, error);
      }
    }
    return true;
  }
}
