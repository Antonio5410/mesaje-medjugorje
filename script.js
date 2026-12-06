// Documentul Google cu toate mesajele (exportat ca text simplu)
const DOC_ID = "13o8zVbEsYDka3jAGXNrPrKRx0Kq-UNNyy6u8qMqVcz4";
const DOC_URL = `https://docs.google.com/document/d/${DOC_ID}/export?format=txt`;
const CACHE_KEY = "medjugorje-mesaje";
const PAGE_SIZE = 20; // câte rezultate se arată o dată la căutare

const MONTH_NAMES = [
  "ianuarie", "februarie", "martie", "aprilie", "mai", "iunie",
  "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie",
];

// Vizionarul se recunoaște după titlu. Mesajele fără nume în titlu
// (cele de joi și cele de pe 25) sunt date prin Marija.
const VISIONARIES = [
  { name: "Marija", match: null },
  { name: "Mirjana", match: /Mirjan/i },
  { name: "Ivan", match: /\bIvan\b/i },
  { name: "Ivanka", match: /Ivanka/i },
  { name: "Jakov", match: /Iakov|Jakov/i },
  { name: "Vicka", match: /Vicka/i },
  { name: "Jelena", match: /Jelena/i },
];

const $ = (id) => document.getElementById(id);
const btnRandom = $("btn-random");
const btnCopy = $("btn-copy");
const btnReload = $("btn-reload");
const messageBox = $("message");
const messageTitle = $("message-title");
const messageText = $("message-text");
const statusEl = $("status");

const searchText = $("search-text");
const fYear = $("f-year");
const fMonth = $("f-month");
const fDay = $("f-day");
const fVisionary = $("f-visionary");
const searchCount = $("search-count");
const btnClear = $("btn-clear");
const resultsEl = $("results");
const btnMore = $("btn-more");

let messages = [];
let lastIndex = -1;
let index = [];      // date pregătite pentru căutare (an, lună, zi, vizionar, text fără diacritice)
let found = [];      // rezultatele căutării curente
let shown = 0;       // câte rezultate sunt afișate

// ---------- Citirea documentului ----------

// Împarte textul documentului în mesaje.
// Fiecare mesaj începe cu un rând „Mesaj din <data>…”, urmat de text.
function parseMessages(rawText) {
  const lines = rawText.replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim());
  const isHeader = (l) => /^Mesaj(ul)? din\b/i.test(l);
  const isDate = (l) => /^\d{1,2}\s+\p{L}+\s+\d{4}$/u.test(l); // ex. „25 noiembrie 2026”
  const isYear = (l) => /^\d{4}$/.test(l); // ex. „1984”

  const starts = [];
  lines.forEach((l, i) => {
    if (isHeader(l)) starts.push(i);
  });

  return starts
    .map((start, k) => {
      const end = k + 1 < starts.length ? starts[k + 1] : lines.length;
      const body = lines.slice(start + 1, end);
      // scoate rândurile goale, data și anul care aparțin mesajului următor
      while (body.length && (body.at(-1) === "" || isDate(body.at(-1)) || isYear(body.at(-1)))) body.pop();
      while (body.length && body[0] === "") body.shift();
      return {
        title: lines[start],
        text: body.join("\n").replace(/\n{2,}/g, "\n\n"),
      };
    })
    .filter((m) => m.text.length > 0);
}

// „Mesaj din 25 noiembrie 2026 - Ivan” -> { year: 2026, month: 11, day: 25 }
function dateParts(message) {
  const match = message.title.match(/(\d{1,2})\s+(\p{L}+)\s+(\d{4})/u);
  if (!match) return { year: 0, month: 0, day: 0 };
  return {
    year: Number(match[3]),
    month: MONTH_NAMES.indexOf(match[2].toLowerCase()) + 1,
    day: Number(match[1]),
  };
}

// Data ca număr ușor de comparat: 20261125
function dateOf(message) {
  const d = dateParts(message);
  return d.year * 10000 + d.month * 100 + d.day;
}

function visionaryOf(message) {
  const found = VISIONARIES.find((v) => v.match && v.match.test(message.title));
  return found ? found.name : "Marija";
}

// Păstrează mesajele deja salvate și adaugă doar pe cele de după ultima dată salvată.
// (Mesajele din aceeași zi cu ultimul salvat sunt adăugate doar dacă au alt titlu.)
function mergeNewMessages(saved, fromDoc) {
  if (saved.length === 0) return { all: fromDoc, added: fromDoc.length };
  const lastDate = Math.max(...saved.map(dateOf));
  const savedTitles = new Set(saved.map((m) => m.title));
  const newOnes = fromDoc.filter((m) => {
    const d = dateOf(m);
    return d > lastDate || (d === lastDate && !savedTitles.has(m.title));
  });
  return { all: saved.concat(newOnes), added: newOnes.length };
}

// ---------- Salvare în browser ----------

function readCache() {
  try {
    const data = JSON.parse(localStorage.getItem(CACHE_KEY));
    return data && Array.isArray(data.messages) ? data.messages : [];
  } catch (e) {
    return [];
  }
}

function writeCache() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), messages }));
  } catch (e) {
    /* stocarea locală nu e disponibilă – nu e grav */
  }
}

function lastTitle() {
  return messages.length ? messages.at(-1).title.replace(/^Mesaj din /i, "") : "–";
}

function setReady() {
  btnRandom.disabled = messages.length === 0;
  btnRandom.textContent = "Mesaj aleatoriu";
  btnReload.disabled = false;
  buildIndex();
}

// Caută în document mesaje noi și le adaugă la cele salvate.
async function loadMessages() {
  btnReload.disabled = true;
  if (messages.length === 0) {
    btnRandom.disabled = true;
    btnRandom.textContent = "Se încarcă mesajele…";
  }
  statusEl.textContent = "Caut mesaje noi…";

  try {
    const response = await fetch(DOC_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const fromDoc = parseMessages(await response.text());
    if (fromDoc.length === 0) throw new Error("Nu am găsit mesaje în document");

    const { all, added } = mergeNewMessages(messages, fromDoc);
    messages = all;
    writeCache();
    const news = added === messages.length ? "" : added === 1 ? " · 1 mesaj nou adăugat" : added > 0 ? ` · ${added} mesaje noi adăugate` : " · nu sunt mesaje noi";
    statusEl.textContent = `${messages.length} mesaje · ultimul: ${lastTitle()}${news}`;
  } catch (error) {
    console.error(error);
    statusEl.textContent = messages.length
      ? `Nu am putut verifica mesajele noi – folosesc cele ${messages.length} salvate (ultimul: ${lastTitle()})`
      : "Nu am putut încărca mesajele. Verifică conexiunea la internet.";
  }

  setReady();
}

// ---------- Mesaj aleatoriu ----------

function showRandomMessage() {
  if (messages.length === 0) return;
  let i;
  do {
    i = Math.floor(Math.random() * messages.length);
  } while (messages.length > 1 && i === lastIndex); // nu repeta același mesaj de două ori la rând
  lastIndex = i;

  const message = messages[i];
  messageTitle.textContent = message.title;
  messageText.textContent = message.text;
  messageBox.classList.remove("hidden");
  btnCopy.textContent = "Copiază mesajul";
}

// Copiază mesajul gata de lipit pe WhatsApp (titlul cu bold)
async function copyMessage(message, button) {
  if (!message) return;
  const text = `*${message.title}*\n\n${message.text}`;
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    // rezervă pentru browsere fără acces la clipboard
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  button.textContent = "Copiat ✓";
}

// ---------- Căutare ----------

// Fără diacritice și cu litere mici, ca „rugaciune” să găsească „rugăciune” (și ş/ș, ţ/ț)
function fold(str) {
  return str.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function buildIndex() {
  index = messages.map((m) => ({
    message: m,
    ...dateParts(m),
    visionary: visionaryOf(m),
    folded: fold(m.title + "\n" + m.text),
  }));
  fillFilters();
  runSearch();
}

function setOptions(select, firstLabel, options) {
  const current = select.value;
  select.innerHTML = "";
  select.add(new Option(firstLabel, ""));
  options.forEach(([value, label]) => select.add(new Option(label, value)));
  select.value = options.some(([value]) => String(value) === current) ? current : "";
}

function fillFilters() {
  const years = [...new Set(index.map((x) => x.year).filter(Boolean))].sort((a, b) => b - a);
  setOptions(fYear, "Orice an", years.map((y) => [y, y]));

  setOptions(fMonth, "Orice lună", MONTH_NAMES.map((name, i) => [i + 1, name[0].toUpperCase() + name.slice(1)]));

  setOptions(fDay, "Orice zi", Array.from({ length: 31 }, (_, i) => [i + 1, i + 1]));

  const counts = {};
  index.forEach((x) => (counts[x.visionary] = (counts[x.visionary] || 0) + 1));
  setOptions(
    fVisionary,
    "Orice vizionar",
    VISIONARIES.filter((v) => counts[v.name]).map((v) => [v.name, `${v.name} (${counts[v.name]})`])
  );
}

function searchTerms() {
  return fold(searchText.value).split(/\s+/).filter(Boolean);
}

function runSearch() {
  const terms = searchTerms();
  const year = Number(fYear.value);
  const month = Number(fMonth.value);
  const day = Number(fDay.value);
  const visionary = fVisionary.value;
  const active = terms.length || year || month || day || visionary;

  btnClear.classList.toggle("hidden", !active);
  resultsEl.innerHTML = "";
  shown = 0;

  if (!active) {
    found = [];
    searchCount.textContent = "";
    btnMore.classList.add("hidden");
    return;
  }

  // toate cuvintele trebuie să apară în mesaj; cele mai noi mesaje primele
  found = index
    .filter((x) =>
      (!year || x.year === year) &&
      (!month || x.month === month) &&
      (!day || x.day === day) &&
      (!visionary || x.visionary === visionary) &&
      terms.every((t) => x.folded.includes(t))
    )
    .reverse();

  searchCount.textContent =
    found.length === 0 ? "Niciun mesaj găsit" : found.length === 1 ? "1 mesaj găsit" : `${found.length} mesaje găsite`;
  showMoreResults();
}

function showMoreResults() {
  const terms = searchTerms();
  found.slice(shown, shown + PAGE_SIZE).forEach((x) => resultsEl.appendChild(resultCard(x.message, terms)));
  shown = Math.min(shown + PAGE_SIZE, found.length);
  btnMore.classList.toggle("hidden", shown >= found.length);
}

function resultCard(message, terms) {
  const card = document.createElement("article");
  card.className = "message";
  const title = document.createElement("h2");
  title.appendChild(highlight(message.title, terms));
  const text = document.createElement("p");
  text.appendChild(highlight(message.text, terms));
  const copy = document.createElement("button");
  copy.className = "btn-secondary";
  copy.textContent = "Copiază mesajul";
  copy.addEventListener("click", () => copyMessage(message, copy));
  card.append(title, text, copy);
  return card;
}

// Marchează cu galben cuvintele căutate (ignorând diacriticele)
function highlight(text, terms) {
  const fragment = document.createDocumentFragment();
  if (!terms.length) {
    fragment.append(text);
    return fragment;
  }
  // textul fără diacritice + poziția fiecărei litere în textul original
  let folded = "";
  const pos = [];
  for (let i = 0; i < text.length; i++) {
    for (const ch of fold(text[i])) {
      folded += ch;
      pos.push(i);
    }
  }
  const ranges = [];
  terms.forEach((t) => {
    let at = folded.indexOf(t);
    while (at !== -1) {
      ranges.push([pos[at], pos[at + t.length - 1] + 1]);
      at = folded.indexOf(t, at + t.length);
    }
  });
  ranges.sort((a, b) => a[0] - b[0]);

  let cursor = 0;
  ranges.forEach(([start, end]) => {
    if (end <= cursor) return;
    start = Math.max(start, cursor);
    fragment.append(text.slice(cursor, start));
    const mark = document.createElement("mark");
    mark.textContent = text.slice(start, end);
    fragment.append(mark);
    cursor = end;
  });
  fragment.append(text.slice(cursor));
  return fragment;
}

function clearSearch() {
  searchText.value = "";
  [fYear, fMonth, fDay, fVisionary].forEach((s) => (s.value = ""));
  runSearch();
}

// ---------- Evenimente ----------

let searchTimer;
searchText.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runSearch, 200); // caută după ce te oprești din scris
});
[fYear, fMonth, fDay, fVisionary].forEach((s) => s.addEventListener("change", runSearch));
btnClear.addEventListener("click", clearSearch);
btnMore.addEventListener("click", showMoreResults);

btnRandom.addEventListener("click", showRandomMessage);
btnCopy.addEventListener("click", () => copyMessage(messages[lastIndex], btnCopy));
btnReload.addEventListener("click", loadMessages);

// La deschidere: folosește mesajele salvate. Documentul se descarcă automat
// doar prima dată (când nu e nimic salvat); altfel, doar la „Caută mesaje noi”.
messages = readCache();
if (messages.length) {
  setReady();
  statusEl.textContent = `${messages.length} mesaje · ultimul: ${lastTitle()}`;
} else {
  loadMessages();
}
