class Modal {
  constructor(dialog, emitter) {
    this.dialog = dialog;
    this.emitter = emitter;
    this.titleEl = dialog.querySelector(".modal__title");
    this.textEl = dialog.querySelector(".modal__text");

    // Модалка слухає команди
    emitter.on("modal:open", (data) => this.open(data));
    emitter.on("modal:close", () => this.close());

    // Усі способи закрити зводимо до однієї події
    dialog.querySelectorAll("[data-modal-close]").forEach((button) => {
      button.addEventListener("click", () => emitter.emit("modal:close"));
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) emitter.emit("modal:close"); // клік по затемненню
    });
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault(); // Esc: не даємо браузеру закрити самому
      emitter.emit("modal:close");
    });
  }

  open({ title = "", text = "" } = {}) {
    if (this.dialog.open) return;
    this.titleEl.textContent = title; // textContent: вміст не стане HTML
    this.textEl.textContent = text;
    this.dialog.showModal();
    this.emitter.emit("modal:opened", { title });
  }

  close() {
    if (!this.dialog.open) return;
    this.dialog.close();
    this.emitter.emit("modal:closed");
  }
}
