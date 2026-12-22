// Navireads v4 — reto navideño de lectura (uso personal, Android)
const GOAL = 11, MILESTONES = [6, 8, 11];
const YEAR_GOAL = 24;
// Libros leídos en 2026 antes del reto (de su app de lectura)
const READ_2026 = [
  ["The Invisible Life of Addie LaRue", "V. E. Schwab", "nov", 3.5],
  ["Sunrise on the Reaping", "Suzanne Collins", "may", 3.5],
  ["Seismil", "Sabina Urraca", "may", 2.5],
  ["Metafísica de los tubos", "Amélie Nothomb", "abr", 4],
  ["Margo's Got Money Troubles", "Rufi Thorpe", "abr", 2.75],
  ["Comerás flores", "Lucía Solla Sobral", "mar", 2.75],
  ["Oposición", "Sara Mesa", "mar", 3.5],
  ["The Silent Patient", "Alex Michaelides", "mar", 3.25],
  ["Remarkably Bright Creatures", "Shelby Van Pelt", "mar", 4.25],
  ["His & Hers", "Alice Feeney", "feb", 2.75],
  ["The Long Game", "Rachel Reid", "ene", 3],
  ["Heated Rivalry", "Rachel Reid", "ene", 3.5],
  ["Hamnet", "Maggie O'Farrell", "ene", 3.5]
];
const END = new Date(2026, 11, 31, 23, 59, 59);
const STORAGE_KEY = "navireads-progress-v3";
const META_KEY = "navireads-metadata-v4";

const BOOKS = BOOKS_DATA.map(b => ({
  id: b.id, title: b.t, query: b.q || b.t, alt: b.alt || [], local: b.cv || "", author: b.a, pages: b.pg, hours: b.h, lang: b.l,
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
  return String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();
}
const mainTitle = t => normalise(String(t || "").split(/[:(]/)[0]);
const authorsOf = book => String(book.author).split(/ y | & |,/).map(normalise).filter(Boolean);
const lastName = book => String(book.author).split(/ y | & |,/)[0].trim().split(" ").pop();

// Puntúa si el resultado es el libro: título (o título alternativo) + autora
function scoreMatch(book, title, authors = []) {
  const found = mainTitle(title), foundFull = normalise(title);
  const wanted = [book.query, book.title, ...book.alt].map(mainTitle).filter(Boolean);
  const foundAuthors = normalise(authors.join(" "));
  let score = 0;
  if (wanted.some(w => w === found || w === foundFull)) score += 5;
  else if (wanted.some(w => w.length > 3 && (found.includes(w) || w.includes(found)))) score += 3;
  const exp = authorsOf(book);
  if (exp.some(a => foundAuthors.includes(a))) score += 4;
  else if (exp.some(a => a.split(" ").some(w => w.length > 3 && foundAuthors.includes(w)))) score += 3;
  return score;
}

// Peticiones de una en una, con pausa, y reintento si el servidor pide calma (429)
let lastCall = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function fetchJSON(url, tries = 2) {
  const wait = 350 - (Date.now() - lastCall);
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  const res = await fetch(url);
  if (res.status === 429 && tries > 1) { await sleep(2500); return fetchJSON(url, tries - 1); }
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}
function cleanImageURL(url) {
  if (!url) return "";
  return url.replace(/^http:/, "https:").replace(/&amp;/g, "&").replace("&edge=curl", "");
}

async function searchOpenLibrary(book, title) {
  const p = new URLSearchParams({title, author: lastName(book), limit: "10", fields: "key,title,author_name,cover_i,number_of_pages_median"});
  const data = await fetchJSON(`https://openlibrary.org/search.json?${p}`);
  const hit = (data.docs || []).map(d => ({d, s: scoreMatch(book, d.title, d.author_name || [])}))
    .filter(x => x.s >= 7 && x.d.cover_i).sort((a, b) => b.s - a.s)[0];
  if (!hit) return null;
  return {cover: `https://covers.openlibrary.org/b/id/${hit.d.cover_i}-L.jpg?default=false`, key: hit.d.key};
}
async function searchGoogleBooks(book, title, spanish) {
  const q = encodeURIComponent(`intitle:${title} inauthor:${lastName(book)}`);
  const data = await fetchJSON(`https://www.googleapis.com/books/v1/volumes?q=${q}&maxResults=10&printType=books${spanish ? "&langRestrict=es" : ""}`);
  const ranked = (data.items || []).map(it => ({info: it.volumeInfo || {}})).map(x => ({...x, s: scoreMatch(book, x.info.title, x.info.authors || [])}))
    .filter(x => x.s >= 7).sort((a, b) => b.s - a.s);
  if (!ranked.length) return null;
  const withCover = ranked.find(x => x.info.imageLinks);
  const withDesc = ranked.find(x => x.info.description);
  const rated = ranked.filter(x => x.info.averageRating).sort((a, b) => (b.info.ratingsCount || 0) - (a.info.ratingsCount || 0))[0];
  const img = withCover ? withCover.info.imageLinks : {};
  return {
    cover: cleanImageURL(img.large || img.medium || img.thumbnail || img.smallThumbnail),
    description: withDesc ? withDesc.info.description : "",
    avg: rated ? rated.info.averageRating : null, count: rated ? rated.info.ratingsCount : null,
    gpages: (withDesc || ranked[0]).info.pageCount || null
  };
}

const RETRY_MS = 6 * 3600e3; // si no hay portada, se reintenta a las 6 h
async function getBookMetadata(book, force) {
  const c = state.metadata[book.id];
  if (!force && c && (c.cover || c.custom || (book.local && c.checkedAt) || (c.checkedAt && Date.now() - c.checkedAt < RETRY_MS))) return c;
  if (!navigator.onLine) return c || null;
  const titles = [...new Set([book.query, book.title, ...book.alt])];
  const spanish = isSpanish(book);
  let cover = "", g = null;
  // 1) Open Library: buenas portadas y sin límite de consultas (si no hay portada propia del repo)
  if (!book.local) for (const t of titles) {
    try { const ol = await searchOpenLibrary(book, t); if (ol) { cover = ol.cover; break; } } catch (e) {}
  }
  // 2) Google Books: valoración, sinopsis editorial y portada de respaldo
  for (const [t, es] of [[book.query, spanish], [book.query, false], ...book.alt.map(x => [x, false])]) {
    try { g = await searchGoogleBooks(book, t, es); } catch (e) { g = null; }
    if (g && (g.cover || g.description)) break;
  }
  const result = {
    ...(c || {}),
    cover: cover || g?.cover || "",
    description: g?.description || c?.description || "",
    source: g?.description ? "Google Books" : c?.source || "",
    avg: g?.avg ?? c?.avg ?? null, count: g?.count ?? c?.count ?? null, gpages: g?.gpages ?? c?.gpages ?? null,
    checkedAt: Date.now()
  };
  state.metadata[book.id] = result;
  save();
  return result;
}

// ---------- portadas ----------
function coverFailed(id, img) {
  img.remove();
  const m = state.metadata[id];
  if (m && !m.custom && m.cover && img.getAttribute("src") === m.cover) { m.cover = ""; m.checkedAt = 0; save(); }
}
function hue(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function coverHTML(book) {
  const h = hue(book.title);
  const m = state.metadata[book.id] || {};
  const cover = m.custom || book.local || m.cover;
  return `<div class="cover" style="--c1:hsl(${h} 38% 34%);--c2:hsl(${(h + 35) % 360} 45% 22%)">
    <div class="cover-fallback"><b>${escapeHTML(book.title)}</b><small>${escapeHTML(book.author)}</small></div>
    ${cover ? `<img src="${escapeHTML(cover)}" alt="" loading="lazy" onerror="coverFailed('${book.id}', this)">` : ""}
  </div>`;
}
function chipsHTML(book, extra = "") {
  return `<div class="chips"><span class="chip">⏱ ${fmtH(book.hours)}</span><span class="chip">🗣 ${escapeHTML(book.lang)}</span>${extra}</div>`;
}
function statusLabel(s) { return ({"to-read": "POR LEER", reading: "LEYENDO", finished: "TERMINADO", dnf: "DNF"})[s] || "POR LEER"; }

// ---------- HOY ----------
function progressMessage(n) {
  if (n >= 11) return "¡11 libros! Navireads legendario. 🎁";
  if (n >= 8) return "¡8 libros! Tu diciembre está siendo extraordinario. ⭐";
  if (n >= 6) return "¡6 libros! Reto conseguido. 🕯️";
  if (n >= 4) return "¡Ya llevas un buen montón de páginas! ✨";
  if (n >= 1) return "Primera historia en el bolsillo. ¡Qué gustito! 🍪";
  return "Tu próxima historia te está esperando. ☕";
}
function paceMessage(n) {
  const left = Math.max(daysLeft(), 0);
  if (left <= 0) return n >= 6 ? "Reto cerrado con éxito. ¡A por 2027! ✦" : "Reto cerrado. Cada página ha contado. ✦";
  const next = MILESTONES.find(m => m > n);
  if (!next) return "Has llenado diciembre de historias. Todo lo que venga es regalo.";
  const need = next - n;
  const label = next === 6 ? "el reto" : next === 8 ? "el ⭐" : "el 🎁";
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
  const y = READ_2026.length + n;
  $("yearCount").textContent = `${y} / ${YEAR_GOAL}`;
  $("yearBar").style.width = `${Math.min(100, y / YEAR_GOAL * 100)}%`;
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
  }).sort((a, b) => (f === "short" || state.sort === "short") ? (a.hours - b.hours || a.pages - b.pages) : rank(a) - rank(b));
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
  const B = [[6, "🕯️", "Reto conseguido"], [8, "⭐", "Extraordinario"], [11, "🎁", "Legendario"]];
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
    (d.length ? `<h3 class="history-title">No eran para este momento (${d.length})</h3>${d.map(item).join("")}` : "") +
    `<h3 class="history-title">Antes del reto · 2026 (${READ_2026.length})</h3>
     <div class="year-list">${READ_2026.map(([t, au, m, r]) => `
       <div class="year-row"><span class="year-month">${m}</span>
         <div><strong>${escapeHTML(t)}</strong><small>${escapeHTML(au)}</small></div>
         <span class="year-rating">★ ${String(r).replace(".", ",")}</span></div>`).join("")}</div>`;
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
  if (!m || (!m.cover && !m.custom && !(book.local && m.checkedAt))) {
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
      <span class="label">PORTADA</span>
      <div class="actions">
        <button class="action-btn secondary" data-act="cover-pick" data-id="${book.id}">📷 Poner la mía</button>
        ${meta.custom ? `<button class="action-btn ghost" data-act="cover-clear" data-id="${book.id}">Quitar la mía</button>`
          : `<button class="action-btn ghost" data-act="cover-retry" data-id="${book.id}">🔄 Buscar otra vez</button>`}
      </div>
      <p class="source">Puedes usar una captura de tu Kobo o una foto del libro.</p>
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
  const C = {6: ["🕯️", "¡Reto conseguido!", "Has llegado a los 6 libros. ¡Tu reto Navireads ya es un éxito!"],
             8: ["⭐", "¡Diciembre extraordinario!", "¡Has llegado a los 8 libros!"],
             11: ["🎁", "¡Navireads legendario!", "¡11 libros! Has completado tus 24 de 2026."]}[hit];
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
    case "cover-pick": pickCover(id); break;
    case "cover-clear": delete state.metadata[id].custom; save(); renderAll(); renderBookSheet(byId(id)); break;
    case "cover-retry": toast("Buscando portada… 🔎");
      getBookMetadata(byId(id), true).then(m => { renderAll(); if (state.openId === id) renderBookSheet(byId(id)); toast(m && m.cover ? "¡Portada encontrada! ✨" : "No la encuentro. Prueba a poner la tuya 📷"); });
      break;
  }
});

// ---------- portada propia (se reduce y se guarda en el móvil) ----------
function pickCover(id) {
  const input = Object.assign(document.createElement("input"), {type: "file", accept: "image/*"});
  input.onchange = () => {
    const file = input.files?.[0]; if (!file) return;
    const img = new Image();
    img.onload = () => {
      const w = 300, h = Math.round(w * 1.5);
      const cv = Object.assign(document.createElement("canvas"), {width: w, height: h});
      const ctx = cv.getContext("2d");
      const s = Math.max(w / img.width, h / img.height);
      ctx.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
      state.metadata[id] = {...(state.metadata[id] || {}), custom: cv.toDataURL("image/jpeg", .82)};
      URL.revokeObjectURL(img.src);
      save(); renderAll(); renderBookSheet(byId(id)); toast("Portada guardada 📚");
    };
    img.src = URL.createObjectURL(file);
  };
  input.click();
}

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
try { state.sort = localStorage.getItem("navireads-sort") || "default"; } catch (e) { state.sort = "default"; }
document.querySelectorAll("[data-sort]").forEach(b => b.classList.toggle("active", b.dataset.sort === state.sort));
renderLibrary();
document.querySelector(".sort-row").addEventListener("click", e => {
  const btn = e.target.closest("[data-sort]"); if (!btn) return;
  state.sort = btn.dataset.sort;
  try { localStorage.setItem("navireads-sort", state.sort); } catch (e) {}
  document.querySelectorAll("[data-sort]").forEach(b => b.classList.toggle("active", b === btn));
  renderLibrary();
});
$("filters").addEventListener("click", e => {
  const btn = e.target.closest("[data-filter]"); if (!btn) return;
  state.filter = btn.dataset.filter;
  document.querySelectorAll(".filter").forEach(x => x.classList.toggle("active", x === btn));
  renderLibrary();
});

// ---------- copia de seguridad ----------
$("doExport").addEventListener("click", () => {
  const data = {app: "Navireads", version: 4, exportedAt: new Date().toISOString(), books: state.books.map(slim), covers: Object.fromEntries(Object.entries(state.metadata).filter(([, m]) => m.custom).map(([k, m]) => [k, m.custom]))};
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
      if (data.covers) Object.entries(data.covers).forEach(([k, v]) => state.metadata[k] = {...(state.metadata[k] || {}), custom: v});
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
    .filter(b => { const m = state.metadata[b.id]; return !m || (!m.cover && !m.custom && !(b.local && m.checkedAt) && !(m.checkedAt && Date.now() - m.checkedAt < RETRY_MS)); });
  if (loadMetadataGradually.running) return;
  loadMetadataGradually.running = true;
  for (const b of todo) {
    if (!navigator.onLine) break;
    await getBookMetadata(b);
    renderAll();
  }
  loadMetadataGradually.running = false;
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
