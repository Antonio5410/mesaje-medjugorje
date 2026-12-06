// Documentul Google cu toate mesajele (exportat ca text simplu)
const DOC_ID = "13o8zVbEsYDka3jAGXNrPrKRx0Kq-UNNyy6u8qMqVcz4";
const DOC_URL = `https://docs.google.com/document/d/${DOC_ID}/export?format=txt`;
const CACHE_KEY = "medjugorje-mesaje";

const MONTHS = {
  ianuarie: 1, februarie: 2, martie: 3, aprilie: 4, mai: 5, iunie: 6,
  iulie: 7, august: 8, septembrie: 9, octombrie: 10, noiembrie: 11, decembrie: 12,
};

const btnRandom = document.getElementById("btn-random");
const btnCopy = document.getElementById("btn-copy");
const btnReload = document.getElementById("btn-reload");
const messageBox = document.getElementById("message");
const messageTitle = document.getElementById("message-title");
const messageText = document.getElementById("message-text");
const statusEl = document.getElementById("status");

let messages = [];
let lastIndex = -1;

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

// „Mesaj din 25 noiembrie 2026 - Ivan” -> 20261125 (număr ușor de comparat)
function dateOf(message) {
  const match = message.title.match(/(\d{1,2})\s+(\p{L}+)\s+(\d{4})/u);
  if (!match) return 0;
  const month = MONTHS[match[2].toLowerCase()] || 0;
  return Number(match[3]) * 10000 + month * 100 + Number(match[1]);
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
    const news = added === messages.length ? "" : added > 0 ? ` · ${added} mesaje noi adăugate` : " · nu sunt mesaje noi";
    statusEl.textContent = `${messages.length} mesaje · ultimul: ${lastTitle()}${news}`;
  } catch (error) {
    console.error(error);
    statusEl.textContent = messages.length
      ? `Nu am putut verifica mesajele noi – folosesc cele ${messages.length} salvate (ultimul: ${lastTitle()})`
      : "Nu am putut încărca mesajele. Verifică conexiunea la internet.";
  }

  setReady();
}

function showRandomMessage() {
  if (messages.length === 0) return;
  let index;
  do {
    index = Math.floor(Math.random() * messages.length);
  } while (messages.length > 1 && index === lastIndex); // nu repeta același mesaj de două ori la rând
  lastIndex = index;

  const message = messages[index];
  messageTitle.textContent = message.title;
  messageText.textContent = message.text;
  messageBox.classList.remove("hidden");
  btnCopy.textContent = "Copiază mesajul";
}

// Copiază mesajul gata de lipit pe WhatsApp (titlul cu bold)
async function copyMessage() {
  const message = messages[lastIndex];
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
  btnCopy.textContent = "Copiat ✓";
}

btnRandom.addEventListener("click", showRandomMessage);
btnCopy.addEventListener("click", copyMessage);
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
