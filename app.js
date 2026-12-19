// Navireads v4 — reto navideño de lectura (uso personal, Android)
const GOAL = 13, MILESTONES = [7, 9, 13];
const END = new Date(2026, 11, 31, 23, 59, 59);
const STORAGE_KEY = "navireads-progress-v3";
const META_KEY = "navireads-metadata-v3";

const BOOKS = BOOKS_DATA.map(b => ({
  id: b.id, title: b.t, query: b.q || b.t, author: b.a, pages: b.pg, hours: b.h, lang: b.l,
  genre: (b.tags && b.tags[0]) || "libro", tags: b.tags || [], synopsis: b.syn, why: b.why,
  est: b.r, unverified: !!b.unv, long: !!b.long,
  status: "to-read", rating: 0, notes: ""
}));

const $ = id => document.getElementById(id);
const state = { books: loadBooks(), metadata: loadMetadata(), filter: "all", query: "", skip: 0, openId: null };

function loadBooks() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(saved)) {
      return BOOKS.map(book => {
        const o = saved.find(x => x.id === book.id);
        return o ? {...book, status: o.status || "to-read", rating: o.rating || 0, notes: o.notes || "", startedAt: o.startedAt, finishedAt: o.finishedAt} : {...book};
      });
    }
  } catch (e) {}
  // Primera vez: ya estás con The Grownup
  return BOOKS.map(b => b.id === "grownup" ? {...b, status: "reading", startedAt: new Date().toISOString()} : {...b});
}
function loadMetadata() { try { return JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch (e) { return {}; } }
function slim(b) { return {id: b.id, status: b.status, rating: b.rating, notes: b.notes, startedAt: b.startedAt, finishedAt: b.finishedAt}; }
function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.books.map(slim)));
    localStorage.setItem(META_KEY, JSON.stringify(state.metadata));
  } catch (e) {}
}

const byId = id => state.books.find(b => b.id === id);
const finished = () => state.books.filter(b => b.status === "finished");
const abandoned = () => state.books.filter(b => b.status === "dnf");
const current = () => state.books.find(b => b.status === "reading");
const isSpanish = b => b.lang === "ES" || /→ES$/.test(b.lang);

function escapeHTML(v) { return String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]); }
function fmtH(h) {
  if (!h) return "0 h";
  if (h >= 10) return Math.round(h) + " h";
  const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
  return (hh ? hh + " h" : "") + (hh && mm ? " " : "") + (mm ? mm + " min" : "");
}
function fmtDate(iso) { return iso ? new Date(iso).toLocaleDateString("es-ES", {day: "numeric", month: "short"}) : ""; }
function daysSince(iso) {
  if (!iso) return null;
  const a = new Date(iso); a.setHours(0, 0, 0, 0);
  const b = new Date(); b.setHours(0, 0, 0, 0);
  return Math.round((b - a) / 864e5);
}
function daysLeft() {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const e = new Date(END); e.setHours(0, 0, 0, 0);
  return Math.round((e - t) / 864e5) + 1; // incluye hoy
}

function normalise(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreMatch(book, title, authors = []) {
  const expectedTitle = normalise(book.query);
  const foundTitle = normalise(title);
  const expectedAuthors = String(book.author).split(/ y | & |,/).map(normalise).filter(Boolean);
  const foundAuthors = normalise(authors.join(" "));

  let score = 0;
  if (foundTitle === expectedTitle) score += 5;
  else if (foundTitle.includes(expectedTitle) || expectedTitle.includes(foundTitle)) score += 3;

  if (expectedAuthors.some(a => foundAuthors.includes(a))) score += 4;
  else if (expectedAuthors.some(a => a.split(" ").some(word => word.length > 3 && foundAuthors.includes(word)))) score += 2;

  return score;
}

async function fetchJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("No se pudo consultar la biblioteca");
  return response.json();
}

function cleanImageURL(url) {
  if (!url) return "";
  return url.replace(/^http:/, "https:").replace(/&amp;/g, "&").replace("&edge=curl", "");
}

async function searchGoogleBooks(book) {
  const query = encodeURIComponent(`intitle:${book.query} inauthor:${String(book.author).split(/ y | & |,/)[0].trim()}`);
  const spanish = book.lang === "ES" || /→ES$/.test(book.lang);
  const url = `https://www.googleapis.com/books/v1/volumes?q=${query}&maxResults=8&printType=books${spanish ? "&langRestrict=es" : ""}`;
  const data = await fetchJSON(url);
  const items = data.items || [];

  const ranked = items
    .map(item => {
      const info = item.volumeInfo || {};
      return {
        info,
        score: scoreMatch(book, info.title, info.authors || [])
      };
    })
    .sort((a, b) => b.score - a.score);

  const match = ranked.find(item => item.score >= 5);
  if (!match) return null;

  const info = match.info;
  const rated = ranked.filter(r => r.score >= 5 && r.info.averageRating)
    .sort((a, b) => (b.info.ratingsCount || 0) - (a.info.ratingsCount || 0))[0];
  const images = info.imageLinks || {};
  const cover = cleanImageURL(
    images.extraLarge || images.large || images.medium ||
    images.thumbnail || images.smallThumbnail
  );

  return {
    cover,
    description: info.description || "",
    source: "Google Books",
    url: info.infoLink || "",
    published: info.publishedDate || "",
    avg: rated ? rated.info.averageRating : null,
    count: rated ? rated.info.ratingsCount : null,
    gpages: info.pageCount || null
  };
}

async function searchOpenLibrary(book) {
  const params = new URLSearchParams({
    title: book.query,
    author: String(book.author).split(/ y | & |,/)[0].trim(),
    limit: "8",
    fields: "key,title,author_name,cover_i"
  });

  const data = await fetchJSON(
    `https://openlibrary.org/search.json?${params}`
  );

  const ranked = (data.docs || [])
    .map(item => ({
      item,
      score: scoreMatch(book, item.title, item.author_name || [])
    }))
    .sort((a, b) => b.score - a.score);

  const match = ranked.find(item => item.score >= 5);
  if (!match) return null;

  const item = match.item;
  let description = "";

  if (item.key && item.key.startsWith("/works/")) {
    try {
      const work = await fetchJSON(`https://openlibrary.org${item.key}.json`);
      const raw = work.description;
      description = typeof raw === "string" ? raw : raw?.value || "";
    } catch (e) {}
  }

  return {
    cover: item.cover_i
      ? `https://covers.openlibrary.org/b/id/${item.cover_i}-L.jpg`
      : "",
    description,
    source: "Open Library",
    url: `https://openlibrary.org${item.key || ""}`
  };
}

async function getBookMetadata(book) {
  const cached = state.metadata[book.id];
  if (cached && (cached.cover || cached.description)) return cached;
  if (!navigator.onLine) return null;
  let google = null, openLibrary = null;
  try { google = await searchGoogleBooks(book); } catch (e) {}
  if (!(google?.cover && google?.description)) {
    try { openLibrary = await searchOpenLibrary(book); } catch (e) {}
  }
  const result = {
    cover: google?.cover || openLibrary?.cover || "",
    description: google?.description || openLibrary?.description || "",
    source: google?.description ? "Google Books" : openLibrary?.description ? "Open Library" : "",
    url: google?.url || openLibrary?.url || "",
    avg: google?.avg || null, count: google?.count || null, gpages: google?.gpages || null
  };
  // Solo se guarda si hay algo útil: así los fallos de red se reintentan.
  if (result.cover || result.description) { state.metadata[book.id] = result; save(); }
  return result;
}



// ---------- portadas ----------
function hue(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function coverHTML(book) {
  const h = hue(book.title);
  const cover = state.metadata[book.id]?.cover;
  return `<div class="cover" style="--c1:hsl(${h} 38% 34%);--c2:hsl(${(h + 35) % 360} 45% 22%)">
    <div class="cover-fallback"><b>${escapeHTML(book.title)}</b><small>${escapeHTML(book.author)}</small></div>
    ${cover ? `<img src="${escapeHTML(cover)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
  </div>`;
}
function chipsHTML(book, extra = "") {
  return `<div class="chips"><span class="chip">⏱ ${fmtH(book.hours)}</span><span class="chip">🗣 ${escapeHTML(book.lang)}</span>${extra}</div>`;
}
function statusLabel(s) { return ({"to-read": "POR LEER", reading: "LEYENDO", finished: "TERMINADO", dnf: "DNF"})[s] || "POR LEER"; }

// ---------- HOY ----------
function progressMessage(n) {
  if (n >= 13) return "¡13 libros! Navireads legendario. 🎁";
  if (n >= 9) return "¡9 libros! Tu diciembre está siendo extraordinario. ⭐";
  if (n >= 7) return "¡7 libros! Reto conseguido. 🕯️";
  if (n >= 4) return "¡Ya llevas un buen montón de páginas! ✨";
  if (n >= 1) return "Primera historia en el bolsillo. ¡Qué gustito! 🍪";
  return "Tu próxima historia te está esperando. ☕";
}
function paceMessage(n) {
  const left = Math.max(daysLeft(), 0);
  if (left <= 0) return n >= 7 ? "Reto cerrado con éxito. ¡A por 2027! ✦" : "Reto cerrado. Cada página ha contado. ✦";
  const next = MILESTONES.find(m => m > n);
  if (!next) return "Has llenado diciembre de historias. Todo lo que venga es regalo.";
  const need = next - n;
  const label = next === 7 ? "el reto" : next === 9 ? "el ⭐" : "el 🎁";
  const every = left / need;
  const rhythm = every >= 1 ? `un libro cada ${every.toFixed(1).replace(".0", "").replace(".", ",")} días` : `${(need / left).toFixed(1).replace(".", ",")} libros al día`;
  return `Para ${label} te faltan ${need} en ${left} ${left === 1 ? "día" : "días"}: ${rhythm}.`;
}
function greeting() {
  const h = new Date().getHours();
  if (h >= 22 || h < 6) return "Hora de mantita, luz bajita y una buena historia. 🌙";
  if (h < 13) return "Un café calentito y unas páginas antes de que empiece el día. ☕";
  if (h < 20) return "Una mantita, algo calentito y una buena historia.";
  return "Se acerca la noche: el mejor momento para leer en el sofá. 🕯️";
}
function renderHome() {
  const n = finished().length;
  $("greeting").textContent = greeting();
  $("finishedCount").textContent = n;
  $("progressBar").style.width = `${Math.min(100, n / GOAL * 100)}%`;
  $("progressMessage").textContent = progressMessage(n);
  $("progressPace").textContent = paceMessage(n);
  document.querySelectorAll(".milestone").forEach(el => el.classList.toggle("active", n >= +el.dataset.m));
  const done = finished();
  $("statFinished").textContent = n;
  $("statPages").textContent = done.reduce((s, b) => s + b.pages, 0).toLocaleString("es");
  $("statHours").textContent = fmtH(done.reduce((s, b) => s + b.hours, 0));
  $("statDnf").textContent = abandoned().length;
  renderCurrent();
  renderSuggestion();
}
function renderCurrent() {
  const book = current();
  const box = $("currentBook");
  if (!book) {
    box.innerHTML = `<div class="current-empty"><span>🧣</span><div><strong>Tu sillón de lectura está esperando</strong><p>Elige un libro de la biblioteca o mira la sugerencia de abajo.</p></div></div>`;
    return;
  }
  const d = daysSince(book.startedAt);
  const since = d === null ? "" : d === 0 ? "Empezado hoy" : d === 1 ? "Empezado ayer" : `Empezado hace ${d} días`;
  box.innerHTML = `
    <article class="card current-card">
      <button class="cover-btn" data-open="${book.id}" aria-label="Ver ficha" style="border:0;background:none;padding:0">${coverHTML(book)}</button>
      <div class="current-info">
        <p class="eyebrow">TU LECTURA ACTUAL</p>
        <h3 data-open="${book.id}">${escapeHTML(book.title)}</h3>
        <p class="by">${escapeHTML(book.author)}</p>
        ${chipsHTML(book, `<span class="chip">📄 ${book.pages}</span>`)}
        ${since ? `<p class="since">${since}</p>` : ""}
      </div>
    </article>
    <div class="actions full">
      <button class="action-btn" data-act="finish" data-id="${book.id}">Terminado ✓</button>
      <button class="action-btn secondary" data-act="dnf" data-id="${book.id}">Dejarlo (DNF)</button>
    </div>`;
}
function suggestions() {
  return ORDER.map(byId).filter(b => b && b.status === "to-read" && !b.long);
}
function renderSuggestion() {
  const box = $("suggestion");
  const list = suggestions();
  if (!list.length) { box.innerHTML = ""; return; }
  const b = list[state.skip % list.length];
  const others = [1, 2].map(i => list[(state.skip + i) % list.length]).filter((x, i, a) => x.id !== b.id && a.indexOf(x) === i);
  box.innerHTML = `
    <article class="card suggest-card">
      <p class="eyebrow">🎁 ${current() ? "PARA DESPUÉS" : "TE SUGIERO"}</p>
      <div class="suggest-main">
        <button data-open="${b.id}" aria-label="Ver ficha" style="border:0;background:none;padding:0">${coverHTML(b)}</button>
        <div style="min-width:0">
          <h3 data-open="${b.id}">${escapeHTML(b.title)}</h3>
          <p class="suggest-author">${escapeHTML(b.author)} · ⏱ ${fmtH(b.hours)} · ${escapeHTML(b.lang)}</p>
          <p class="suggest-why">${escapeHTML(b.why)}</p>
        </div>
      </div>
      <div class="actions full">
        <button class="action-btn ${current() ? "secondary" : ""}" data-act="start" data-id="${b.id}">▶ Empezar</button>
        <button class="action-btn ghost" data-act="skip">🎲 Otra idea</button>
      </div>
      ${others.length ? `<p class="suggest-others">También te puede apetecer: ${others.map(o => `<button data-open="${o.id}">${escapeHTML(o.title)}</button>`).join(" · ")}</p>` : ""}
    </article>`;
}

// ---------- BIBLIOTECA ----------
function normaliseQ(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
function rank(b) { return ({reading: 0, "to-read": 1, finished: 2, dnf: 3})[b.status] * 1000 + (ORDER.indexOf(b.id) + 1); }
function renderLibrary() {
  const q = normaliseQ(state.query), f = state.filter;
  const list = state.books.filter(b => {
    const okF = f === "all" || (f === "to-read" && b.status === "to-read")
      || (f === "short" && b.hours <= 2 && b.status === "to-read")
      || (f === "es" && isSpanish(b)) || (f === "en" && b.lang === "EN")
      || (f === "done" && (b.status === "finished" || b.status === "dnf"));
    return okF && normaliseQ(`${b.title} ${b.author} ${b.tags.join(" ")}`).includes(q);
  }).sort((a, b) => f === "short" ? a.hours - b.hours : rank(a) - rank(b));
  $("bookTotal").textContent = `${list.length} ${list.length === 1 ? "historia" : "historias"}`;
  $("bookGrid").innerHTML = list.length ? list.map(b => `
    <button class="book-card ${b.status}" data-open="${b.id}">
      ${b.status !== "to-read" ? `<span class="status-tag ${b.status}">${statusLabel(b.status)}</span>` : ""}
      ${coverHTML(b)}
      <div><h3>${escapeHTML(b.title)}</h3><p class="by">${escapeHTML(b.author)}</p></div>
      <div class="meta"><span class="chip">⏱ ${fmtH(b.hours)}</span>${b.rating ? `<span class="chip hot">${"★".repeat(b.rating)}</span>` : ""}</div>
    </button>`).join("")
    : `<div class="empty-state">No encontramos esa historia. Prueba otra búsqueda. ❄️</div>`;
}

// ---------- LOGROS ----------
function renderLog() {
  const n = finished().length;
  const B = [[7, "🕯️", "Reto conseguido"], [9, "⭐", "Extraordinario"], [13, "🎁", "Legendario"]];
  $("badges").innerHTML = B.map(([m, e, t]) => `<div class="badge ${n >= m ? "on" : ""}"><span>${e}</span><strong>${m}</strong><small>${t}</small></div>`).join("");
  const item = b => `
    <article class="card history-item" data-open="${b.id}">
      ${coverHTML(b)}
      <div style="min-width:0;flex:1">
        <h3>${escapeHTML(b.title)}</h3>
        <p>${escapeHTML(b.author)}</p>
        <p>${b.status === "finished" ? "✓ Terminado" : "🍂 Dejado"} ${fmtDate(b.finishedAt)}${b.rating ? ` · <span class="stars-mini">${"★".repeat(b.rating)}</span>` : ""}</p>
        ${b.notes ? `<p class="note">“${escapeHTML(b.notes)}”</p>` : ""}
      </div>
    </article>`;
  const byDate = (a, b) => (b.finishedAt || "").localeCompare(a.finishedAt || "");
  const f = finished().sort(byDate), d = abandoned().sort(byDate);
  $("history").innerHTML =
    (f.length ? `<h3 class="history-title">Terminados (${f.length})</h3>${f.map(item).join("")}` : `<div class="history-empty">Aquí irán apareciendo tus historias terminadas. 🎄</div>`) +
    (d.length ? `<h3 class="history-title">No eran para este momento (${d.length})</h3>${d.map(item).join("")}` : "");
}

// ---------- ficha (hoja inferior) ----------
const sheet = $("sheet");
function openSheet(html) {
  $("sheetContent").innerHTML = html;
  if (!sheet.open) {
    sheet.showModal();
    history.pushState({sheet: 1}, "");
  }
  sheet.scrollTop = 0;
}
function closeSheet(fromPop) {
  if (!sheet.open) return;
  sheet.close();
  state.openId = null;
  if (!fromPop && history.state && history.state.sheet) history.back();
}
window.addEventListener("popstate", () => { if (sheet.open && !(history.state && history.state.sheet)) closeSheet(true); });
sheet.addEventListener("cancel", e => { e.preventDefault(); closeSheet(); });
sheet.addEventListener("click", e => {
  if (e.target === sheet && e.clientY < sheet.getBoundingClientRect().top) closeSheet();
});
$("closeSheet").addEventListener("click", () => closeSheet());

function starsHTML(book) {
  return `<div class="stars" id="ratingStars">${[1, 2, 3, 4, 5].map(n => `<button class="star ${book.rating >= n ? "selected" : ""}" data-star="${n}" aria-label="${n} estrellas">★</button>`).join("")}</div>`;
}
function openBook(id) {
  const book = byId(id);
  if (!book) return;
  state.openId = id;
  renderBookSheet(book);
  const m = state.metadata[id];
  if (!m || (!m.cover && !m.description)) {
    getBookMetadata(book).then(() => {
      if (state.openId === id && sheet.open && document.activeElement?.id !== "bookNotes") renderBookSheet(book);
      renderAll();
    });
  }
}
function renderBookSheet(book) {
  const meta = state.metadata[book.id] || {};
  const pub = PUB[book.id] || {};
  const q = encodeURIComponent(book.query + " " + book.author);
  const rate = meta.avg ? `<span class="chip hot">★ ${meta.avg} Google Books${meta.count ? ` (${meta.count})` : ""}</span>`
    : book.est ? `<span class="chip">★ ~${book.est} aprox.</span>` : "";
  let when = "";
  if (book.status === "reading" && book.startedAt) when = `Empezado el ${fmtDate(book.startedAt)}`;
  if (book.status === "finished") when = `Terminado el ${fmtDate(book.finishedAt)}`;
  if (book.status === "dnf") when = `Dejado el ${fmtDate(book.finishedAt)}`;
  const actions = {
    "to-read": `<button class="action-btn" data-act="start" data-id="${book.id}">▶ Empezar a leer</button>`,
    reading: `<button class="action-btn" data-act="finish" data-id="${book.id}">✓ Lo he terminado</button><button class="action-btn secondary" data-act="dnf" data-id="${book.id}">Dejarlo (DNF)</button>`,
    finished: `<button class="action-btn ghost" data-act="reset" data-id="${book.id}">Devolver a la biblioteca</button>`,
    dnf: `<button class="action-btn" data-act="start" data-id="${book.id}">▶ Darle otra oportunidad</button><button class="action-btn ghost" data-act="reset" data-id="${book.id}">Devolver a la biblioteca</button>`
  }[book.status];

  openSheet(`
    <div class="sheet-body">
      <div class="sheet-head">
        ${coverHTML(book)}
        <div style="min-width:0">
          <p class="eyebrow">${escapeHTML(book.genre.toUpperCase())}</p>
          <h2>${escapeHTML(book.title)}</h2>
          <p class="by">${escapeHTML(book.author)}</p>
          <div class="chips">
            <span class="chip">⏱ ${fmtH(book.hours)}</span><span class="chip">📄 ${book.pages} págs.</span><span class="chip">🗣 ${escapeHTML(book.lang)}</span>
            ${rate}${book.unverified ? `<span class="chip warn">datos por revisar</span>` : ""}
          </div>
          ${when ? `<p class="source">${when}</p>` : ""}
        </div>
      </div>
      <div class="actions full">${actions}</div>

      <span class="label">SINOPSIS SIN SPOILERS</span>
      <p class="text">${escapeHTML(book.synopsis)}</p>

      <span class="label">POR QUÉ ENCAJA CONTIGO</span>
      <p class="text">${escapeHTML(book.why)}</p>

      ${pub.y ? `
      <span class="label">LO QUE SUELE DECIR EL PÚBLICO</span>
      <div class="quote">👍 ${escapeHTML(pub.y)}</div>
      <div class="quote bad">👎 ${escapeHTML(pub.n)}</div>
      <p class="source">Resumen orientativo, no son citas literales. Reseñas reales:</p>
      <div class="links">
        <a href="https://www.goodreads.com/search?q=${q}" target="_blank" rel="noopener">Goodreads ↗</a>
        <a href="https://www.amazon.es/s?k=${q}" target="_blank" rel="noopener">Amazon ↗</a>
        <a href="https://app.thestorygraph.com/browse?search_term=${q}" target="_blank" rel="noopener">StoryGraph ↗</a>
      </div>` : ""}

      ${meta.description ? `
      <details class="desc"><summary>Descripción de la editorial (puede tener spoilers)</summary>
        <p class="text small" style="margin-top:8px">${escapeHTML(meta.description.slice(0, 900))}${meta.description.length > 900 ? "…" : ""}</p>
        <p class="source">Fuente: ${escapeHTML(meta.source || "Google Books")}</p>
      </details>` : ""}

      <span class="label">TU VALORACIÓN</span>
      ${starsHTML(book)}
      <span class="label">TUS NOTAS / IMPRESIONES</span>
      <textarea id="bookNotes" placeholder="¿Qué te ha parecido? ¿Una frase favorita?">${escapeHTML(book.notes)}</textarea>
      <p class="source">Páginas y tiempo son aproximados${meta.gpages ? ` (edición consultada: ${meta.gpages} págs.)` : ""}. Mira el tiempo real en tu Kobo.</p>
    </div>`);
  bindSheetInputs(book);
}
function bindSheetInputs(book) {
  const stars = $("ratingStars");
  if (stars) stars.onclick = e => {
    const n = +e.target.dataset.star; if (!n) return;
    book.rating = book.rating === n ? 0 : n;
    stars.outerHTML = starsHTML(book);
    save(); bindSheetInputs(book); renderAll();
  };
  const notes = $("bookNotes");
  if (notes) notes.oninput = () => { book.notes = notes.value; clearTimeout(notes._t); notes._t = setTimeout(save, 300); };
}

// ---------- acciones ----------
let undoSnap = null;
function snapshot() { undoSnap = state.books.map(slim); }
function undo() {
  if (!undoSnap) return;
  undoSnap.forEach(s => Object.assign(byId(s.id), s));
  undoSnap = null;
  save(); renderAll(); toast("Deshecho ✨");
}
function startBook(id) {
  snapshot();
  state.books.forEach(b => { if (b.status === "reading") b.status = "to-read"; });
  const b = byId(id);
  b.status = "reading"; b.startedAt = new Date().toISOString(); delete b.finishedAt;
  state.skip = 0;
  save(); closeSheet(); renderAll();
  if (location.hash && location.hash !== "#hoy") location.hash = "#hoy";
  window.scrollTo({top: 0});
  toast(`¡A disfrutar de ${b.title}! ☕`, true);
}
function finishBook(id) {
  const b = byId(id);
  const before = finished().length;
  snapshot();
  b.status = "finished"; b.finishedAt = new Date().toISOString();
  save(); renderAll();
  confetti(); if (navigator.vibrate) navigator.vibrate([30, 40, 30]);
  const now = finished().length;
  const hit = MILESTONES.find(m => before < m && now >= m);
  const C = {7: ["🕯️", "¡Reto conseguido!", "Has llegado a los 7 libros. ¡Tu reto Navireads ya es un éxito!"],
             9: ["⭐", "¡Diciembre extraordinario!", "¡Has llegado a los 9 libros!"],
             13: ["🎁", "¡Navireads legendario!", "¡13 libros! Has llenado este diciembre de historias."]}[hit];
  state.openId = id;
  openSheet(`
    <div class="sheet-body">
      <div class="celebration">
        <div class="big">${C ? C[0] : "📖"}</div>
        <h2>${C ? C[1] : "¡Una historia más en tu corazón! ✨"}</h2>
        <p>${C ? C[2] : `Has terminado <strong>${escapeHTML(b.title)}</strong>.`}</p>
        <p><strong>${now} ${now === 1 ? "libro terminado" : "libros terminados"}</strong></p>
      </div>
      <span class="label">¿QUÉ TAL TE HA SENTADO?</span>
      ${starsHTML(b)}
      <span class="label">UNA NOTITA PARA RECORDARLO</span>
      <textarea id="bookNotes" placeholder="¿Qué te ha parecido? ¿Una frase favorita?">${escapeHTML(b.notes)}</textarea>
      <div class="actions full"><button class="action-btn" data-act="close">${C ? "¡Qué ilusión!" : "Guardar"}</button></div>
      <div class="actions full"><button class="action-btn ghost" data-act="undo">Ups, aún no lo he terminado</button></div>
    </div>`);
  bindSheetInputs(b);
}
function dnfBook(id) {
  snapshot();
  const b = byId(id);
  b.status = "dnf"; b.finishedAt = new Date().toISOString();
  save(); closeSheet(); renderAll();
  toast("No todas las historias son para todos los momentos. ❤️", true);
}
function resetBook(id) {
  snapshot();
  const b = byId(id);
  b.status = "to-read"; delete b.finishedAt; delete b.startedAt;
  save(); closeSheet(); renderAll();
  toast("Libro de vuelta a la biblioteca.", true);
}

document.addEventListener("click", e => {
  const el = e.target.closest("[data-act],[data-open]");
  if (!el) return;
  if (el.dataset.open && !el.dataset.act) { openBook(el.dataset.open); return; }
  const id = el.dataset.id;
  switch (el.dataset.act) {
    case "start": startBook(id); break;
    case "finish": finishBook(id); break;
    case "dnf": dnfBook(id); break;
    case "reset": resetBook(id); break;
    case "skip": state.skip++; renderSuggestion(); break;
    case "close": closeSheet(); toast("Guardado en tus logros 🎁"); break;
    case "undo": closeSheet(); undo(); break;
  }
});

// ---------- toast y confeti ----------
function toast(msg, withUndo) {
  $("toastText").textContent = msg;
  $("toastUndo").hidden = !withUndo;
  const el = $("toast");
  el.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("show"), withUndo ? 5000 : 2600);
}
$("toastUndo").addEventListener("click", () => { $("toast").classList.remove("show"); undo(); });
function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = $("confetti"), E = ["🎉", "✨", "⭐", "❄️", "🎄", "🎁", "🍪"];
  for (let i = 0; i < 28; i++) {
    const s = document.createElement("i");
    s.textContent = E[i % E.length];
    s.style.left = Math.random() * 100 + "%";
    s.style.setProperty("--dx", (Math.random() * 120 - 60) + "px");
    s.style.animationDelay = Math.random() * .5 + "s";
    s.style.fontSize = 16 + Math.random() * 14 + "px";
    box.appendChild(s);
  }
  setTimeout(() => box.innerHTML = "", 2600);
}

// ---------- navegación ----------
const VIEWS = ["hoy", "biblioteca", "logros"];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "hoy";
  document.querySelectorAll(".view").forEach(s => s.hidden = s.dataset.view !== v);
  document.querySelectorAll(".tabbar a").forEach(a => a.classList.toggle("on", a.dataset.tab === v));
  window.scrollTo({top: 0});
}
window.addEventListener("hashchange", () => { closeSheet(true); route(); });

function renderAll() {
  const left = daysLeft();
  $("countdown").textContent = left > 1 ? `Quedan ${left} días` : left === 1 ? "¡Último día!" : "Reto cerrado ✦";
  renderHome();
  renderLibrary();
  renderLog();
}

$("searchInput").addEventListener("input", e => { state.query = e.target.value; renderLibrary(); });
$("filters").addEventListener("click", e => {
  const btn = e.target.closest("[data-filter]"); if (!btn) return;
  state.filter = btn.dataset.filter;
  document.querySelectorAll(".filter").forEach(x => x.classList.toggle("active", x === btn));
  renderLibrary();
});

// ---------- copia de seguridad ----------
$("doExport").addEventListener("click", () => {
  const data = {app: "Navireads", version: 4, exportedAt: new Date().toISOString(), books: state.books.map(slim)};
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: "application/json"}));
  const a = Object.assign(document.createElement("a"), {href: url, download: `navireads-${new Date().toISOString().slice(0, 10)}.json`});
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Tu progreso se ha exportado. ✨");
});
$("doImport").addEventListener("click", () => $("importFile").click());
$("importFile").addEventListener("change", e => {
  const file = e.target.files?.[0]; if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      if (!Array.isArray(data.books)) throw 0;
      state.books = BOOKS.map(book => {
        const o = data.books.find(x => x.id === book.id);
        return o ? {...book, status: o.status || "to-read", rating: o.rating || 0, notes: o.notes || "", startedAt: o.startedAt, finishedAt: o.finishedAt} : {...book};
      });
      save(); renderAll(); toast("¡Tu progreso se ha recuperado! 🎄");
    } catch (err) { toast("No hemos podido importar ese archivo."); }
  };
  r.readAsText(file);
  e.target.value = "";
});

// ---------- nieve ----------
(function snow() {
  const box = $("snow"), F = ["❄", "✦", "❅", "·"];
  for (let i = 0; i < 18; i++) {
    const f = document.createElement("i");
    f.textContent = F[i % F.length];
    f.style.left = Math.random() * 100 + "%";
    f.style.fontSize = 8 + Math.random() * 10 + "px";
    f.style.animationDuration = 12 + Math.random() * 14 + "s";
    f.style.animationDelay = -Math.random() * 20 + "s";
    box.appendChild(f);
  }
})();

// ---------- arranque ----------
async function loadMetadataGradually() {
  const todo = [...state.books].sort((a, b) => rank(a) - rank(b))
    .filter(b => { const m = state.metadata[b.id]; return !m || (!m.cover && !m.description); });
  for (let i = 0; i < todo.length; i += 3) {
    if (!navigator.onLine) return;
    await Promise.all(todo.slice(i, i + 3).map(getBookMetadata));
    renderAll();
  }
}
window.addEventListener("online", loadMetadataGradually);
document.addEventListener("visibilitychange", () => { if (!document.hidden) renderAll(); });

save();
route();
renderAll();
loadMetadataGradually();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
