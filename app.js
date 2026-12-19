
const BOOKS = [
  ["The Grownup","Gillian Flynn",64,"Misterio"],
  ["Evidence of the Affair","Taylor Jenkins Reid",80,"Contemporánea"],
  ["Cosmética del enemigo","Amélie Nothomb",112,"Psicológica"],
  ["M.O.M. Mother of Madness Vol. 1","Emilia Clarke y Marguerite Bennett",128,"Cómic"],
  ["The Test","Sylvain Neuvel",112,"Ciencia ficción"],
  ["Siete casas vacías","Samanta Schweblin",160,"Cuentos"],
  ["Mrs. Caliban","Rachel Ingalls",128,"Ficción extraña"],
  ["Distancia de rescate","Samanta Schweblin",128,"Terror"],
  ["The Employees","Olga Ravn",136,"Ciencia ficción"],
  ["A Psalm for the Wild-Built","Becky Chambers",160,"Cozy sci-fi"],
  ["The Deep","Rivers Solomon",112,"Ciencia ficción"],
  ["Estupor y temblores","Amélie Nothomb",144,"Literatura"],
  ["La chica de la konbini","Sayaka Murata",176,"Contemporánea"],
  ["All Systems Red","Martha Wells",160,"Ciencia ficción"],
  ["A Short Stay in Hell","Steven L. Peck",112,"Terror filosófico"],
  ["La invención de Morel","Adolfo Bioy Casares",128,"Fantástico"],
  ["All My Friends Are Superheroes","Andrew Kaufman",128,"Fantasía"],
  ["Dept. of Speculation","Jenny Offill",192,"Contemporánea"],
  ["Binti","Nnedi Okorafor",96,"Ciencia ficción"],
  ["Diario de aterrizaje","Guadalupe Nettel",160,"Cuentos"],
  ["Foster","Claire Keegan",96,"Literatura"],
  ["Finna","Nino Cipri",144,"Fantasía"],
  ["La extraña biblioteca","Haruki Murakami",96,"Ficción extraña"],
  ["My Sister, the Serial Killer","Oyinkan Braithwaite",240,"Thriller"],
  ["The Lathe of Heaven","Ursula K. Le Guin",176,"Ciencia ficción"],
  ["The Word for World Is Forest","Ursula K. Le Guin",192,"Ciencia ficción"],
  ["The Ones Who Walk Away from Omelas","Ursula K. Le Guin",32,"Relato"],
  ["I'm Thinking of Ending Things","Iain Reid",224,"Thriller"],
  ["Termush","Sven Holm",144,"Distopía"],
  ["Cometierra","Dolores Reyes",176,"Literatura"],
  ["Grief Is the Thing with Feathers","Max Porter",128,"Literatura"]
].map((b, i) => ({
  id: i + 1,
  title: b[0],
  author: b[1],
  pages: b[2],
  genre: b[3],
  status: "to-read",
  rating: 0,
  notes: "",
  cover: "",
  description: "",
  descriptionSource: "",
  metadataLoaded: false
}));

const STORAGE_KEY = "navireads-progress-v2";
const META_KEY = "navireads-metadata-v2";
const SEEN_KEY = "navireads-celebrations-v1";

const $ = id => document.getElementById(id);

const state = {
  books: loadBooks(),
  filter: "all",
  query: "",
  selectedId: null,
  metadata: loadMetadata()
};

function loadBooks() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
      || JSON.parse(localStorage.getItem("navireads-progress-v1"));

    if (Array.isArray(saved)) {
      return BOOKS.map(book => {
        const old = saved.find(x => x.id === book.id);
        return old ? {...book, ...old} : book;
      });
    }
  } catch (e) {}
  return BOOKS.map(b => ({...b}));
}

function loadMetadata() {
  try {
    return JSON.parse(localStorage.getItem(META_KEY)) || {};
  } catch (e) {
    return {};
  }
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.books));
  localStorage.setItem(META_KEY, JSON.stringify(state.metadata));
}

function finished() {
  return state.books.filter(b => b.status === "finished");
}

function active() {
  return state.books.filter(b => b.status === "reading");
}

function abandoned() {
  return state.books.filter(b => b.status === "dnf");
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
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
  const expectedTitle = normalise(book.title);
  const foundTitle = normalise(title);
  const expectedAuthor = normalise(book.author);
  const foundAuthors = normalise(authors.join(" "));

  let score = 0;
  if (foundTitle === expectedTitle) score += 5;
  else if (foundTitle.includes(expectedTitle) || expectedTitle.includes(foundTitle)) score += 3;

  if (foundAuthors.includes(expectedAuthor)) score += 4;
  else if (expectedAuthor.split(" ").some(word => word.length > 3 && foundAuthors.includes(word))) score += 1;

  return score;
}

async function fetchJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("No se pudo consultar la biblioteca");
  return response.json();
}

function cleanImageURL(url) {
  if (!url) return "";
  return url.replace(/^http:/, "https:").replace(/&amp;/g, "&");
}

async function searchGoogleBooks(book) {
  const query = encodeURIComponent(`intitle:${book.title} inauthor:${book.author}`);
  const url = `https://www.googleapis.com/books/v1/volumes?q=${query}&maxResults=8&printType=books`;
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
    published: info.publishedDate || ""
  };
}

async function searchOpenLibrary(book) {
  const params = new URLSearchParams({
    title: book.title,
    author: book.author,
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
  if (state.metadata[book.id]) {
    return state.metadata[book.id];
  }

  let google = null;
  let openLibrary = null;

  try {
    google = await searchGoogleBooks(book);
  } catch (e) {}

  // Google Books tiene prioridad para las descripciones y cubiertas.
  if (google?.cover && google?.description) {
    const result = google;
    state.metadata[book.id] = result;
    save();
    return result;
  }

  try {
    openLibrary = await searchOpenLibrary(book);
  } catch (e) {}

  const result = {
    cover: google?.cover || openLibrary?.cover || "",
    description: google?.description || openLibrary?.description || "",
    source: google?.description
      ? "Google Books"
      : openLibrary?.description
        ? "Open Library"
        : "",
    coverSource: google?.cover
      ? "Google Books"
      : openLibrary?.cover
        ? "Open Library"
        : "",
    url: google?.url || openLibrary?.url || ""
  };

  state.metadata[book.id] = result;
  book.cover = result.cover;
  book.description = result.description;
  book.descriptionSource = result.source;
  book.metadataLoaded = true;
  save();

  return result;
}

function coverFallback(book) {
  return `
    <div class="cover-fallback">
      <span>${escapeHTML(book.title)}</span>
      <small>${escapeHTML(book.author)}</small>
    </div>`;
}

function coverHTML(book) {
  const cover = book.cover || state.metadata[book.id]?.cover;

  if (!cover) return coverFallback(book);

  return `
    <img
      src="${escapeHTML(cover)}"
      alt="Portada de ${escapeHTML(book.title)}"
      loading="lazy"
      onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'cover-fallback',textContent:'${escapeHTML(book.title).replace(/'/g, "\\'")}'}))"
    >`;
}

function statusLabel(status) {
  return ({
    "to-read": "POR LEER",
    "reading": "LEYENDO",
    "finished": "TERMINADO",
    "dnf": "DNF"
  })[status] || "POR LEER";
}

function renderBooks() {
  const query = normalise(state.query);

  const filtered = state.books.filter(book => {
    const matchesFilter = state.filter === "all" || book.status === state.filter;
    const matchesQuery = normalise(`${book.title} ${book.author} ${book.genre}`).includes(query);
    return matchesFilter && matchesQuery;
  });

  $("bookTotal").textContent =
    `${filtered.length} ${filtered.length === 1 ? "historia" : "historias"}`;

  if (!filtered.length) {
    $("bookGrid").innerHTML =
      `<div class="empty-state">No encontramos esa historia. Prueba otra búsqueda. ❄️</div>`;
    return;
  }

  $("bookGrid").innerHTML = filtered.map(book => `
    <article class="book-card" data-id="${book.id}" tabindex="0" role="button">
      <div class="cover-wrap">
        <span class="status-tag">${statusLabel(book.status)}</span>
        ${coverHTML(book)}
      </div>
      <div class="book-info">
        <h3>${escapeHTML(book.title)}</h3>
        <p class="author">${escapeHTML(book.author)}</p>
        <div class="book-meta">
          <span>${book.pages} págs. aprox.</span>
          <span class="rating-mini">${book.rating ? "★".repeat(book.rating) : escapeHTML(book.genre)}</span>
        </div>
      </div>
    </article>
  `).join("");

  document.querySelectorAll(".book-card").forEach(card => {
    const open = () => openBook(Number(card.dataset.id));
    card.addEventListener("click", open);
    card.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
  });
}

function renderStats() {
  const done = finished();
  const pages = done.reduce((sum, book) => sum + Number(book.pages || 0), 0);

  $("finishedCount").textContent = done.length;
  $("progressBar").style.width = `${Math.min(100, done.length / 13 * 100)}%`;
  $("statFinished").textContent = done.length;
  $("statPages").textContent = pages.toLocaleString("es");
  $("statActive").textContent = active().length;
  $("statDnf").textContent = abandoned().length;

  let message = "Tu próxima historia te está esperando. ☕";
  if (done.length >= 13) message = "¡13 libros! Navireads legendario. 🎁";
  else if (done.length >= 9) message = "¡9 libros! Tu diciembre está siendo extraordinario. ⭐";
  else if (done.length >= 7) message = "¡7 libros! Reto conseguido. 🕯️";
  else if (done.length >= 4) message = "¡Ya llevas un buen montón de páginas! ✨";

  $("progressMessage").textContent = message;

  document.querySelectorAll(".milestone").forEach((el, i) => {
    el.classList.toggle("active", done.length >= [7, 9, 13][i]);
  });
}

function renderCurrent() {
  const book = active()[0];
  const container = $("currentBook");

  if (!book) {
    container.className = "current-empty";
    container.innerHTML = `
      <span>🧣</span>
      <div>
        <strong>Tu sillón de lectura está esperando</strong>
        <p>Elige un libro de la biblioteca para empezar.</p>
      </div>
      <a href="#library">Ver libros ↓</a>`;
    return;
  }

  container.className = "current-card";
  container.innerHTML = `
    <div class="cover-wrap">${coverHTML(book)}</div>
    <div>
      <p class="eyebrow">TU LECTURA ACTUAL</p>
      <h3>${escapeHTML(book.title)}</h3>
      <p>${escapeHTML(book.author)} · ${book.pages} páginas aprox.</p>
    </div>
    <div class="current-actions">
      <button class="action-btn" id="currentOpen">Ver libro</button>
      <button class="action-btn secondary" id="currentFinish">Terminado ✓</button>
    </div>`;

  $("currentOpen").onclick = () => openBook(book.id);
  $("currentFinish").onclick = () => finishBook(book.id);
}

function renderAll() {
  renderStats();
  renderCurrent();
  renderBooks();
}

function openBook(id) {
  const book = state.books.find(b => b.id === id);
  if (!book) return;

  state.selectedId = id;
  renderDialog(book);
  $("bookDialog").showModal();

  if (!state.metadata[id]) {
    getBookMetadata(book).then(() => {
      if (state.selectedId === id && $("bookDialog").open) {
        renderDialog(book);
      }
      renderBooks();
      renderCurrent();
    });
  }
}

function renderDialog(book) {
  const description = book.description ||
    state.metadata[book.id]?.description || "";

  $("dialogContent").innerHTML = `
    <div class="dialog-body">
      <div class="dialog-book-head">
        <div class="cover-wrap">${coverHTML(book)}</div>
        <div>
          <p class="eyebrow">${escapeHTML(book.genre)} · NAVIREADS</p>
          <h2>${escapeHTML(book.title)}</h2>
          <p>${escapeHTML(book.author)}</p>
          <div class="dialog-meta">
            <span class="meta-chip">📄 ${book.pages} págs. aprox.</span>
            <span class="meta-chip">${statusLabel(book.status)}</span>
          </div>
        </div>
      </div>

      <label class="form-label">SINOPSIS</label>
      ${description
        ? `<p class="dialog-description">${escapeHTML(description)}</p>
           <p class="description-source">Fuente: ${escapeHTML(book.descriptionSource || state.metadata[book.id]?.source || "Ficha bibliográfica")}</p>`
        : `<p class="description-unavailable">Todavía no hemos encontrado una sinopsis fiable para esta edición. Puedes consultar el libro en las bibliotecas enlazadas.</p>
           <div class="dialog-actions">
             <a class="action-btn secondary" href="https://books.google.com/books?q=${encodeURIComponent(book.title + " " + book.author)}" target="_blank" rel="noopener">Buscar en Google Books ↗</a>
             <a class="action-btn secondary" href="https://openlibrary.org/search?q=${encodeURIComponent(book.title + " " + book.author)}" target="_blank" rel="noopener">Buscar en Open Library ↗</a>
           </div>`
      }

      <label class="form-label">TU VALORACIÓN</label>
      <div class="stars" id="ratingStars">
        ${[1,2,3,4,5].map(n => `
          <button class="star ${book.rating >= n ? "selected" : ""}"
            data-star="${n}" aria-label="${n} estrellas">★</button>`).join("")}
      </div>

      <label class="form-label" for="bookNotes">TUS NOTAS / IMPRESIONES</label>
      <textarea id="bookNotes" placeholder="¿Qué te ha parecido? ¿Una frase favorita?">${escapeHTML(book.notes)}</textarea>

      <div class="dialog-actions">
        ${book.status !== "reading" ? `<button class="action-btn" id="startBtn">▶ Empezar a leer</button>` : ""}
        ${book.status !== "finished" ? `<button class="action-btn" id="finishBtn">✓ Lo he terminado</button>` : ""}
        ${book.status !== "dnf" ? `<button class="action-btn danger" id="dnfBtn">Dejarlo (DNF)</button>` : ""}
        <button class="action-btn secondary" id="resetBtn">Reiniciar estado</button>
      </div>
    </div>`;

  document.querySelectorAll("[data-star]").forEach(btn => {
    btn.onclick = () => {
      book.rating = Number(btn.dataset.star);
      save();
      renderDialog(book);
      renderBooks();
    };
  });

  $("bookNotes").addEventListener("input", e => {
    book.notes = e.target.value;
    save();
  });

  if ($("startBtn")) $("startBtn").onclick = () => startBook(book.id);
  if ($("finishBtn")) $("finishBtn").onclick = () => finishBook(book.id);
  if ($("dnfBtn")) $("dnfBtn").onclick = () => dnfBook(book.id);
  $("resetBtn").onclick = () => resetBook(book.id);
}

function startBook(id) {
  const book = state.books.find(b => b.id === id);
  if (!book) return;

  state.books.forEach(b => {
    if (b.status === "reading") b.status = "to-read";
  });

  book.status = "reading";
  book.startedAt ||= new Date().toISOString();

  save();
  renderAll();
  closeBookDialog();
  toast("¡A disfrutar de tu lectura! ☕");
}

function finishBook(id) {
  const book = state.books.find(b => b.id === id);
  if (!book || book.status === "finished") return;

  const previous = finished().length;
  book.status = "finished";
  book.finishedAt = new Date().toISOString();

  save();
  renderAll();
  closeBookDialog();
  toast("¡Una historia más en tu corazón! ✨");

  const now = finished().length;
  if ([7, 9, 13].some(n => previous < n && now >= n)) {
    setTimeout(() => celebrate(now), 350);
  }
}

function dnfBook(id) {
  const book = state.books.find(b => b.id === id);
  if (!book) return;

  book.status = "dnf";
  save();
  renderAll();
  closeBookDialog();
  toast("No todas las historias son para todos los momentos. ❤️");
}

function resetBook(id) {
  const book = state.books.find(b => b.id === id);
  if (!book) return;

  book.status = "to-read";
  delete book.finishedAt;
  delete book.startedAt;

  save();
  renderAll();
  closeBookDialog();
  toast("Libro de vuelta a la biblioteca.");
}

function closeBookDialog() {
  if ($("bookDialog").open) $("bookDialog").close();
}

function celebrate(count) {
  let title = "¡Reto conseguido!";
  let gift = "🕯️";
  let text = "Has llegado a los 7 libros. ¡Tu reto Navireads ya es un éxito!";

  if (count >= 13) {
    title = "¡Navireads legendario!";
    gift = "🎁";
    text = "¡13 libros! Has llenado este diciembre de historias.";
  } else if (count >= 9) {
    title = "¡Diciembre extraordinario!";
    gift = "⭐";
    text = "¡Has llegado a los 9 libros!";
  }

  $("celebrationContent").innerHTML = `
    <div class="celebration">
      <div class="big-gift">${gift}</div>
      <p class="eyebrow">UN MOMENTO PARA CELEBRAR</p>
      <h2>${title}</h2>
      <p>${text}</p>
      <p><strong>${count} libros terminados</strong></p>
      <button class="action-btn" id="celebrateOk">¡Qué ilusión!</button>
    </div>`;

  $("celebrationDialog").showModal();
  $("celebrateOk").onclick = () => $("celebrationDialog").close();
}

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 2600);
}

function exportProgress() {
  const data = {
    app: "Navireads",
    version: 2,
    exportedAt: new Date().toISOString(),
    books: state.books,
    metadata: state.metadata
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json"
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "navireads-progreso.json";
  a.click();
  URL.revokeObjectURL(url);
  toast("Tu progreso se ha exportado. ✨");
}

function importProgress(file) {
  const reader = new FileReader();

  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!Array.isArray(data.books)) throw new Error("Archivo no válido");

      state.books = BOOKS.map(book => {
        const imported = data.books.find(b => b.id === book.id);
        return imported ? {...book, ...imported} : book;
      });

      if (data.metadata && typeof data.metadata === "object") {
        state.metadata = data.metadata;
      }

      save();
      renderAll();
      toast("¡Tu progreso se ha recuperado! 🎄");
    } catch (e) {
      toast("No hemos podido importar ese archivo.");
    }
  };

  reader.readAsText(file);
}

$("searchInput").addEventListener("input", e => {
  state.query = e.target.value;
  renderBooks();
});

$("filters").addEventListener("click", e => {
  const btn = e.target.closest("[data-filter]");
  if (!btn) return;

  state.filter = btn.dataset.filter;
  document.querySelectorAll(".filter").forEach(x =>
    x.classList.toggle("active", x === btn)
  );
  renderBooks();
});

$("exportBtn").addEventListener("click", () => {
  const choice = document.createElement("input");
  choice.type = "file";
  choice.accept = ".json,application/json";

  const menu = confirm("Aceptar: exportar tu progreso.\nCancelar: importar un archivo de progreso.");
  if (menu) {
    exportProgress();
  } else {
    choice.onchange = () => {
      if (choice.files?.[0]) importProgress(choice.files[0]);
    };
    choice.click();
  }
});

$("closeDialog").addEventListener("click", closeBookDialog);
$("closeCelebration").addEventListener("click", () => $("celebrationDialog").close());

$("bookDialog").addEventListener("click", e => {
  if (e.target === $("bookDialog")) closeBookDialog();
});

renderAll();

// Carga progresiva de metadatos: no bloquea la biblioteca.
async function loadMetadataGradually() {
  for (const book of state.books) {
    if (!state.metadata[book.id]) {
      await getBookMetadata(book);
      renderBooks();
      renderCurrent();
    }
  }
}

loadMetadataGradually();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
