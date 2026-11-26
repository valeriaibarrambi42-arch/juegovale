const cardGrid = document.querySelector("#card-grid");
const movesDisplay = document.querySelector("#moves");
const timerDisplay = document.querySelector("#timer");
const messageDisplay = document.querySelector("#message");
const restartButton = document.querySelector("#restart");
const historyList = document.querySelector("#history-list");
const rankingStatus = document.querySelector("#ranking-status");
const refreshRankingButton = document.querySelector("#refresh-ranking");
const saveNote = document.querySelector("#save-note");
const installButton = document.querySelector("#install-app");
const playerNameInput = document.querySelector("#player-name");

const GAME_STORAGE_KEY = "memoria-progreso-v1";
const HISTORY_STORAGE_KEY = "memoria-historial-v1";
const MAX_SAVED_GAMES = 20;
const PLAYER_NAME_KEY = "memoria-apodo-v1";
const API_URL = (window.MEMORIA_API_URL ?? "").replace(/\/+$/, "");

let deck = [];
let cardCatalog = [];
let revealedCards = [];
let matchedIndices = new Set();
let matchedPairs = 0;
let moves = 0;
let seconds = 0;
let startedAt = null;
let timerId = null;
let mismatchTimeout = null;
let locked = false;
let gameFinished = false;
let history = [];
let installPrompt = null;

function parseCsvRow(row) {
  const values = [];
  let value = "";
  let insideQuotes = false;

  for (let index = 0; index < row.length; index += 1) {
    const character = row[index];

    if (character === '"' && row[index + 1] === '"' && insideQuotes) {
      value += '"';
      index += 1;
    } else if (character === '"') {
      insideQuotes = !insideQuotes;
    } else if (character === "," && !insideQuotes) {
      values.push(value.trim());
      value = "";
    } else {
      value += character;
    }
  }

  values.push(value.trim());
  return values;
}

function parseCards(csv) {
  const rows = csv.trim().split(/\r?\n/);
  const headers = parseCsvRow(rows.shift() ?? "").map((header) => header.toLowerCase());
  const idIndex = headers.indexOf("id");
  const nameIndex = headers.indexOf("nombre");
  const imageIndex = headers.indexOf("imagen");

  if (idIndex === -1 || nameIndex === -1 || imageIndex === -1) {
    throw new Error("El CSV debe tener las columnas id, nombre e imagen.");
  }

  const cards = rows
    .filter((row) => row.trim() !== "")
    .map((row) => {
      const values = parseCsvRow(row);
      return {
        id: values[idIndex],
        name: values[nameIndex],
        image: values[imageIndex],
      };
    });

  if (cards.length < 2 || cards.some((card) => !card.id || !card.name || !card.image)) {
    throw new Error("El CSV debe incluir al menos dos cartas completas.");
  }

  if (new Set(cards.map((card) => card.id)).size !== cards.length) {
    throw new Error("Cada carta del CSV debe tener un id único.");
  }

  return cards;
}

function shuffle(items) {
  const shuffled = [...items];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }

  return shuffled;
}

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const secondsPart = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${secondsPart}`;
}

function updateTimer() {
  timerDisplay.textContent = formatTime(seconds);
}

function saveProgress() {
  try {
    localStorage.setItem(
      GAME_STORAGE_KEY,
      JSON.stringify({
        cardIds: deck.map((card) => card.id),
        matchedIndices: [...matchedIndices],
        revealedIndices: revealedCards.map(({ index }) => index),
        moves,
        seconds,
        startedAt,
      }),
    );
    saveNote.textContent = "Tu progreso se guarda automáticamente en este dispositivo.";
  } catch (error) {
    console.error("No se pudo guardar el progreso:", error);
    saveNote.textContent = "No se pudo guardar el progreso en este navegador.";
  }
}

function renderHistory() {
  if (history.length === 0) {
    const emptyMessage = document.createElement("li");
    emptyMessage.className = "history-empty";
    emptyMessage.textContent = "Todavía no hay resultados guardados.";
    historyList.replaceChildren(emptyMessage);
    return;
  }

  const items = history.map((result, index) => {
    const item = document.createElement("li");
    item.className = "history-item";

    const rank = document.createElement("span");
    rank.className = "history-rank";
    rank.textContent = (index + 1).toString();

    const player = document.createElement("span");
    player.className = "history-player";
    player.textContent = result.nickname;

    const summary = document.createElement("span");
    summary.className = "history-result";
    summary.textContent = `${result.moves} jugadas · ${formatTime(result.seconds)}`;

    item.append(rank, player, summary);
    return item;
  });
  historyList.replaceChildren(...items);
}

async function refreshRanking() {
  if (!API_URL) {
    rankingStatus.textContent = "Ranking compartido pendiente de configurar el servidor.";
    renderHistory();
    return;
  }

  rankingStatus.textContent = "Cargando ranking…";
  refreshRankingButton.disabled = true;
  try {
    const response = await fetch(`${API_URL}/api/scores`);
    if (!response.ok) throw new Error(`El servidor respondió ${response.status}.`);
    const result = await response.json();
    if (!Array.isArray(result.scores)) {
      throw new Error("El servidor devolvió un ranking con formato no válido.");
    }

    history = result.scores;
    renderHistory();
    rankingStatus.textContent = `${history.length} resultado${history.length === 1 ? "" : "s"} guardado${history.length === 1 ? "" : "s"} para todos los jugadores.`;
  } catch (error) {
    console.error("No se pudo cargar el ranking compartido:", error);
    rankingStatus.textContent = "No se pudo conectar con el ranking. Intenta actualizar más tarde.";
  } finally {
    refreshRankingButton.disabled = false;
  }
}

function getNickname() {
  const nickname = playerNameInput.value.trim();
  return /^[\p{L}\p{N} _.-]{2,20}$/u.test(nickname) ? nickname : "";
}

async function saveCompletedGame() {
  const result = {
    nickname: getNickname(),
    date: new Date().toISOString(),
    moves,
    seconds,
  };
  try {
    const localHistory = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) ?? "[]");
    if (!Array.isArray(localHistory)) throw new Error("El historial guardado no es válido.");
    localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify([result, ...localHistory].slice(0, MAX_SAVED_GAMES)),
    );
    localStorage.removeItem(GAME_STORAGE_KEY);
  } catch (error) {
    console.error("No se pudo guardar la copia local del resultado:", error);
  }

  if (!API_URL) {
    saveNote.textContent =
      "Partida guardada en este dispositivo. El ranking compartido aún requiere configurar el servidor.";
    return;
  }

  try {
    const response = await fetch(`${API_URL}/api/scores`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: result.nickname,
        moves: result.moves,
        seconds: result.seconds,
      }),
    });
    if (!response.ok) {
      const errorResult = await response.json().catch(() => ({}));
      throw new Error(errorResult.error || `El servidor respondió ${response.status}.`);
    }

    saveNote.textContent = "¡Resultado guardado en el ranking público!";
    await refreshRanking();
  } catch (error) {
    console.error("No se pudo guardar el resultado compartido:", error);
    saveNote.textContent =
      "La partida quedó guardada en este dispositivo, pero no se pudo enviar al ranking.";
  }
}

function startTimer() {
  if (timerId !== null) return;
  if (startedAt === null) startedAt = Date.now() - seconds * 1000;

  timerId = window.setInterval(() => {
    seconds = Math.floor((Date.now() - startedAt) / 1000);
    updateTimer();
    saveProgress();
  }, 1000);
}

function createCard(card, index) {
  const button = document.createElement("button");
  button.className = "memory-card";
  button.type = "button";
  button.dataset.cardId = card.id;
  button.dataset.index = index.toString();
  button.setAttribute("aria-label", `Carta ${index + 1}, oculta`);

  const inner = document.createElement("span");
  inner.className = "card-inner";

  const back = document.createElement("span");
  back.className = "card-back";
  back.setAttribute("aria-hidden", "true");
  back.textContent = "✳";

  const face = document.createElement("span");
  face.className = "card-face";
  face.setAttribute("aria-hidden", "true");
  const illustration = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  illustration.classList.add("card-image");
  illustration.setAttribute("viewBox", "0 0 100 100");
  illustration.setAttribute("focusable", "false");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `./animales.svg#${card.image}`);
  illustration.append(use);
  face.append(illustration);

  inner.append(back, face);
  button.append(inner);
  button.addEventListener("click", () => revealCard(button, card, index));

  return button;
}

function renderBoard() {
  const cards = deck.map((card, index) => {
    const button = createCard(card, index);
    if (matchedIndices.has(index)) {
      button.classList.add("is-matched");
      button.disabled = true;
      button.setAttribute("aria-label", `${card.name}: pareja encontrada`);
    } else if (revealedCards.some(({ index: revealedIndex }) => revealedIndex === index)) {
      button.classList.add("is-revealed");
      button.setAttribute("aria-label", card.name);
    }
    return button;
  });
  cardGrid.replaceChildren(...cards);
}

function resetGame() {
  window.clearInterval(timerId);
  window.clearTimeout(mismatchTimeout);
  timerId = null;
  mismatchTimeout = null;
  revealedCards = [];
  matchedIndices = new Set();
  matchedPairs = 0;
  moves = 0;
  seconds = 0;
  startedAt = null;
  locked = false;
  gameFinished = false;
  movesDisplay.textContent = "0";
  updateTimer();
  messageDisplay.textContent = "Encuentra las parejas.";
  deck = shuffle(cardCatalog.flatMap((card) => [{ ...card }, { ...card }]));
  renderBoard();
  saveProgress();
}

function restoreGame() {
  let savedGame;
  try {
    const storedGame = localStorage.getItem(GAME_STORAGE_KEY);
    if (storedGame === null) return false;
    savedGame = JSON.parse(storedGame);
  } catch (error) {
    console.error("No se pudo leer el progreso guardado:", error);
    saveNote.textContent = "No se pudo recuperar el progreso guardado; comienza una partida nueva.";
    return false;
  }

  if (!savedGame || typeof savedGame !== "object") {
    saveNote.textContent = "El progreso guardado no es válido; comienza una partida nueva.";
    return false;
  }

  const catalogById = new Map(cardCatalog.map((card) => [card.id, card]));
  const validCardIds =
    Array.isArray(savedGame.cardIds) &&
    savedGame.cardIds.length === cardCatalog.length * 2 &&
    savedGame.cardIds.every((id) => catalogById.has(id)) &&
    cardCatalog.every((card) => savedGame.cardIds.filter((id) => id === card.id).length === 2);
  const validIndices = (indices) =>
    Array.isArray(indices) &&
    indices.every(
      (index) => Number.isInteger(index) && index >= 0 && index < savedGame.cardIds.length,
    ) &&
    new Set(indices).size === indices.length;

  if (
    !validCardIds ||
    !validIndices(savedGame.matchedIndices) ||
    !validIndices(savedGame.revealedIndices) ||
    savedGame.revealedIndices.length > 2 ||
    savedGame.matchedIndices.some((index) => savedGame.revealedIndices.includes(index)) ||
    savedGame.matchedIndices.length % 2 !== 0 ||
    !Number.isInteger(savedGame.moves) ||
    savedGame.moves < 0 ||
    !Number.isInteger(savedGame.seconds) ||
    savedGame.seconds < 0 ||
    (savedGame.startedAt !== undefined &&
      (!Number.isInteger(savedGame.startedAt) || savedGame.startedAt > Date.now()))
  ) {
    saveNote.textContent = "El progreso guardado no es válido; comienza una partida nueva.";
    return false;
  }

  deck = savedGame.cardIds.map((id) => ({ ...catalogById.get(id) }));
  matchedIndices = new Set(savedGame.matchedIndices);
  revealedCards = savedGame.revealedIndices.map((index) => ({
    index,
    card: deck[index],
  }));
  moves = savedGame.moves;
  seconds = savedGame.seconds;
  startedAt = savedGame.startedAt ?? Date.now() - seconds * 1000;
  seconds = Math.max(seconds, Math.floor((Date.now() - startedAt) / 1000));
  matchedPairs = matchedIndices.size / 2;
  renderBoard();
  revealedCards.forEach((revealedCard) => {
    revealedCard.button = cardGrid.querySelector(`[data-index="${revealedCard.index}"]`);
  });
  movesDisplay.textContent = moves.toString();
  updateTimer();
  messageDisplay.textContent = "Continuamos tu partida guardada.";
  saveNote.textContent = "Partida recuperada. El progreso seguirá guardándose automáticamente.";

  if (seconds > 0 || moves > 0 || revealedCards.length > 0) startTimer();
  if (revealedCards.length === 2) {
    locked = true;
    mismatchTimeout = window.setTimeout(() => {
      revealedCards.forEach(({ index }) => {
        const button = cardGrid.querySelector(`[data-index="${index}"]`);
        button.classList.remove("is-revealed");
        button.setAttribute("aria-label", `Carta ${index + 1}, oculta`);
      });
      revealedCards = [];
      locked = false;
      mismatchTimeout = null;
      messageDisplay.textContent = "Encuentra las parejas.";
      saveProgress();
    }, 850);
  }

  return true;
}

function revealCard(button, card, index) {
  if (locked || gameFinished || button.disabled || button.classList.contains("is-revealed")) return;

  if (!getNickname()) {
    messageDisplay.textContent = "Escribe un apodo válido (2 a 20 caracteres) para guardar el resultado.";
    playerNameInput.focus();
    return;
  }

  startTimer();
  button.classList.add("is-revealed");
  button.setAttribute("aria-label", card.name);
  revealedCards.push({ button, card, index });

  if (revealedCards.length < 2) {
    saveProgress();
    return;
  }

  moves += 1;
  movesDisplay.textContent = moves.toString();
  const [first, second] = revealedCards;

  if (first.card.id === second.card.id) {
    first.button.classList.add("is-matched");
    second.button.classList.add("is-matched");
    first.button.disabled = true;
    second.button.disabled = true;
    first.button.setAttribute("aria-label", `${first.card.name}: pareja encontrada`);
    second.button.setAttribute("aria-label", `${second.card.name}: pareja encontrada`);
    matchedIndices.add(first.index);
    matchedIndices.add(second.index);
    matchedPairs += 1;
    revealedCards = [];

    if (matchedPairs === deck.length / 2) {
      gameFinished = true;
      seconds = Math.floor((Date.now() - startedAt) / 1000);
      updateTimer();
      window.clearInterval(timerId);
      timerId = null;
      messageDisplay.textContent = `¡Lo lograste! ${moves} jugadas en ${formatTime(seconds)}.`;
      saveCompletedGame();
    } else {
      messageDisplay.textContent = "¡Pareja encontrada! Sigue así.";
      saveProgress();
    }
    return;
  }

  locked = true;
  messageDisplay.textContent = "No coinciden. ¡Prueba otra vez!";
  saveProgress();
  mismatchTimeout = window.setTimeout(() => {
    first.button.classList.remove("is-revealed");
    second.button.classList.remove("is-revealed");
    first.button.setAttribute("aria-label", `Carta ${Number(first.button.dataset.index) + 1}, oculta`);
    second.button.setAttribute("aria-label", `Carta ${Number(second.button.dataset.index) + 1}, oculta`);
    revealedCards = [];
    locked = false;
    mismatchTimeout = null;
    messageDisplay.textContent = "Encuentra las parejas.";
    saveProgress();
  }, 850);
}

async function loadCards() {
  try {
    const response = await fetch("./cartas.csv");
    if (!response.ok) {
      throw new Error(`No se pudo cargar cartas.csv (${response.status}).`);
    }

    const csv = await response.text();
    cardCatalog = parseCards(csv);
    if (!restoreGame()) resetGame();
  } catch (error) {
    console.error("Error al iniciar el juego:", error);
    messageDisplay.textContent =
      "No se pudieron cargar las cartas. Abre el juego desde un servidor local y revisa cartas.csv.";
    cardGrid.replaceChildren();
  }
}

restartButton.addEventListener("click", () => {
  if (deck.length > 0) resetGame();
});

try {
  playerNameInput.value = localStorage.getItem(PLAYER_NAME_KEY) ?? "";
} catch (error) {
  console.error("No se pudo leer el apodo guardado:", error);
}

playerNameInput.addEventListener("input", () => {
  try {
    localStorage.setItem(PLAYER_NAME_KEY, playerNameInput.value.trim());
  } catch (error) {
    console.error("No se pudo guardar el apodo en este dispositivo:", error);
  }
});

refreshRankingButton.addEventListener("click", refreshRanking);
refreshRanking();

function setupAppInstallation() {
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
  if (isStandalone) return;

  const isAppleMobile = /iPhone|iPad|iPod/.test(window.navigator.userAgent);
  if (isAppleMobile) {
    installButton.hidden = false;
    installButton.textContent = "Añadir a inicio";
    installButton.addEventListener("click", () => {
      saveNote.textContent =
        "Para instalarlo: toca Compartir y elige «Añadir a pantalla de inicio».";
    });
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = false;
    installButton.textContent = "Instalar juego";
  });

  installButton.addEventListener("click", async () => {
    if (!installPrompt) return;

    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    installPrompt = null;
    if (choice.outcome === "accepted") installButton.hidden = true;
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    installButton.hidden = true;
  });
}

setupAppInstallation();

if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
  navigator.serviceWorker.register("./service-worker.js").catch((error) => {
    console.error("No se pudo activar el modo sin conexión:", error);
  });
}

loadCards();
