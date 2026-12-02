// ---------- Налаштування ----------
const RAPID_KEY = "9952db853cmshf29ed45b1fa0d1cp14a814jsn66023b8ee002";
const RAPID_HOST = "youtube-v311.p.rapidapi.com";
const SEARCH_PATH = "/search";
const DEBOUNCE_MS = 500;

// ---------- Елементи і стан ----------
const input = document.getElementById("q");
const statusEl = document.getElementById("status");
const resultsEl = document.getElementById("results");

let controller = null; // контролер останнього запиту

// ---------- Відображення ----------
function setStatus(text, state = "") {
  statusEl.textContent = text;
  statusEl.dataset.state = state; // loading | error | empty | hint
}

function clearResults() {
  resultsEl.replaceChildren();
}

function createCard(item) {
  const { snippet = {}, id } = item;
  const thumbs = snippet.thumbnails ?? {};

  const card = document.createElement("li");
  card.className = "card";

  const link = document.createElement("a");
  link.className = "card__link";
  link.href = `https://www.youtube.com/watch?v=${id.videoId}`;
  link.target = "_blnk";
  link.rel = "noopenear";

  const thumb = document.createElement("img");
  thumb.className = "card__thumb";
  thumb.src = thumbs.medium?.url ?? thumbs.default?.url ?? "";
  thumb.alt = "";
  thumb.loading = "lazy";

  const body = document.createElement("div");
  body.className = "card__body";

  const title = document.createElement("h2");
  title.className = "card__title";
  title.textContent = snippet.title ?? "Без назви";

  const channel = document.createElement("p");
  channel.className = "card__channel";
  channel.textContent = snippet.channelTitle ?? "";

  body.append(title, channel);
  link.append(thumb, body);
  card.append(link);
  return card;
}

function renderVideos(items) {
  resultsEl.replaceChildren(...items.map(createCard));
}

// ---------- Запит до API ----------
async function search(query) {
  if (!query) {
    clearResults();
    return setStatus("Введіть запит, щоб знайти відео", "hint");
  }

  controller = new AbortController();
  setStatus("Завантаження...", "loading");

  const params = new URLSearchParams({
    q: query,
    part: "snippet",
    type: "video",
    maxResults: "20",
  });

  try {
    const response = await fetch(`https://${RAPID_HOST}${SEARCH_PATH}?${params}`, {
      signal: controller.signal,
      headers: {
        "X-RapidAPI-Key": RAPID_KEY,
        "X-RapidAPI-Host": RAPID_HOST,
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = await response.json();
    const items = (data.items ?? []).filter((item) => item.id?.videoId);

    if (items.length === 0) {
      clearResults();
      return setStatus("Нічого не знайдено", "empty");
    }

    setStatus("");
    renderVideos(items);
  } catch (error) {
    if (error.name === "AbortError") return; // скасували самі, це не помилка
    clearResults();
    setStatus(`Помилка: ${error.message}`, "error");
  }
}

// ---------- Debounce ----------
function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

const debouncedSearch = debounce(search, DEBOUNCE_MS);

// ---------- Події ----------
input.addEventListener("input", (event) => {
  controller?.abort(); // новий ввід одразу скасовує попередній запит
  debouncedSearch(event.target.value.trim());
});

setStatus("Введіть запит, щоб знайти відео", "hint");
