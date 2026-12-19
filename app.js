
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
  id: i + 1, title: b[0], author: b[1], pages: b[2],
  genre: b[3], status: "to-read", rating: 0, notes: "",
  cover: "", description: ""
}));

const STORAGE_KEY = "navireads-progress-v1";
const state = {
  books: loadBooks(),
  filter: "all",
  query: "",
  selectedId: null
};

function loadBooks() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(saved)) {
      return BOOKS.map(book => {
        const old = saved.find(x => x.id === book.id);
        return old ? {...book, ...old} : book;
      });
    }
  } catch (e) {}
  return BOOKS.map(b => ({...b}));
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.books));
}

const $ = id => document.getElementById(id);
const finished = () => state.books.filter(b => b.status === "finished");
const active = () => state.books.filter(b => b.status === "reading");
const abandoned = () => state.books.filter(b => b.status === "dnf");

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[c]);
}

function coverFallback(book) {
  const title = escapeHTML(book.title);
  const author = escapeHTML(book.author);
  return `<div class="cover-fallback">${title}<small>${author}</small></div>`;
}

function coverHTML(book, className = "") {
  if (book.cover) {
    return `<img class="${className}" src="${escapeHTML(book.cover)}" alt="Portada de ${escapeHTML(book.title)}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'cover-fallback',textContent:'${escapeHTML(book.title).replace(/'/g,"\\'")}'}))">`;
  }
  return coverFallback(book);
}

async function findCover(book) {
  if (book.cover) return book.cover;
  try {
    const query = encodeURIComponent(`title:${book.title} author:${book.author}`);
    const response = await fetch(`https://openlibrary.org/search.json?q=${query}&limit=5&fields=cover_i,title,author_name`);
    if (!response.ok) return "";
    const data = await response.json();
    const match = data.docs?.find(item => item.cover_i);
    if (!match) return "";
    return `https://covers.openlibrary.org/b/id/${match.cover_i}-M.jpg`;
  } catch (e) {
    return "";
  }
}

async function warmCovers() {
  // Se buscan de forma gradual para no saturar el servicio.
  for (const book of state.books) {
    if (!book.cover) {
      const cover = await findCover(book);
      if (cover) {
        book.cover = cover;
        save();
        renderBooks();
        if (state.selectedId === book.id) renderDialog(book);
      }
    }
  }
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
  const query = state.query.toLocaleLowerCase("es");
  const filtered = state.books.filter(book => {
    const matchesFilter = state.filter === "all" || book.status === state.filter;
    const matchesQuery = `${book.title} ${book.author} ${book.genre}`.toLocaleLowerCase("es").includes(query);
    return matchesFilter && matchesQuery;
  });

  $("bookTotal").textContent = `${filtered.length} ${filtered.length === 1 ? "historia" : "historias"}`;

  if (!filtered.length) {
    $("bookGrid").innerHTML = `<div class="empty-state">No encontramos esa historia. Prueba otra búsqueda. ❄️</div>`;
    return;
  }

  $("bookGrid").innerHTML = filtered.map(book => `
    <article class="book-card" data-id="${book.id}" tabindex="0" role="button" aria-label="Ver ${escapeHTML(book.title)}">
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
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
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

  let message = "Cada página cuenta. ¡Vamos poquito a poco! ✨";
  if (done.length >= 13) message = "¡13 libros! Has conquistado Navireads. ¡Qué maravilla! 🎁";
  else if (done.length >= 9) message = "¡9 libros! Tu diciembre está siendo extraordinario. ⭐";
  else if (done.length >= 7) message = "¡7 libros! ¡Reto conseguido! Ya puedes presumir de magia lectora. 🕯️";
  else if (done.length >= 4) message = "¡Ya llevas un buen montón de páginas! Sigue disfrutando. ☕";
  $("progressMessage").textContent = message;
  document.querySelectorAll(".milestone").forEach((el, i) => {
    const targets = [7, 9, 13];
    el.classList.toggle("active", done.length >= targets[i]);
  });
}

function renderCurrent() {
  const book = active()[0];
  const container = $("currentBook");
  if (!book) {
    container.className = "current-empty";
    container.innerHTML = `<span>🧣</span><div><strong>Tu sillón de lectura está esperando</strong><p>Elige un libro de la biblioteca para empezar.</p></div><a href="#library">Ver libros ↓</a>`;
    return;
  }
  container.className = "current-card";
  container.innerHTML = `
    ${coverHTML(book)}
    <div><p class="eyebrow">TU LECTURA ACTUAL</p><h3>${escapeHTML(book.title)}</h3>
    <p>${escapeHTML(book.author)} · ${book.pages} páginas aprox.</p></div>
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
  if (!book.cover) {
    findCover(book).then(cover => {
      if (cover) {
        book.cover = cover;
        save();
        renderBooks();
        renderDialog(book);
      }
    });
  }
}

function renderDialog(book) {
  const description = book.description ||
    `Una lectura de ${book.genre.toLowerCase()} para descubrir en este reto. Una edición puede variar en número de páginas; toma esta cifra como orientación.`;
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
      <p class="dialog-description">${escapeHTML(description)}</p>
      <label class="form-label">TU VALORACIÓN</label>
      <div class="stars" id="ratingStars" aria-label="Valorar libro">
        ${[1,2,3,4,5].map(n => `<button class="star ${book.rating >= n ? "selected" : ""}" data-star="${n}" aria-label="${n} estrellas">★</button>`).join("")}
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
  // Solo mantenemos un libro activo a la vez.
  state.books.forEach(b => { if (b.status === "reading") b.status = "to-read"; });
  book.status = "reading";
  save(); renderAll(); closeBookDialog();
  toast(`¡A disfrutar de ${book.title}! ☕`);
}

function finishBook(id) {
  const book = state.books.find(b => b.id === id);
  if (!book) return;
  const previous = finished().length;
  book.status = "finished";
  book.finishedAt = new Date().toISOString();
  save(); renderAll(); closeBookDialog();
  toast("¡Una historia más en tu corazón! ✨");
  const now = finished().length;
  if ((previous < 7 && now >= 7) || (previous < 9 && now >= 9) || (previous < 13 && now >= 13)) {
    setTimeout(() => celebrate(now), 350);
  }
}

function dnfBook(id) {
  const book = state.books.find(b => b.id === id);
  if (!book) return;
  book.status = "dnf";
  save(); renderAll(); closeBookDialog();
  toast("No todas las historias son para todos los momentos. ❤️");
}

function resetBook(id) {
  const book = state.books.find(b => b.id === id);
  if (!book) return;
  book.status = "to-read";
  delete book.finishedAt;
  save(); renderAll(); closeBookDialog();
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
    text = "¡13 libros! Has llenado este diciembre de historias. Qué regalo tan bonito.";
  } else if (count >= 9) {
    title = "¡Diciembre extraordinario!";
    gift = "⭐";
    text = "¡Has llegado a los 9 libros! Tu espíritu lector está brillando.";
  }
  $("celebrationContent").innerHTML = `
    <div class="celebration">
      <div class="big-gift">${gift}</div>
      <p class="eyebrow">UN MOMENTO PARA CELEBRAR</p>
      <h2>${title}</h2>
      <p>${text}</p>
      <p><strong>${count} libros terminados</strong> · Sigue leyendo a tu ritmo.</p>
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
    exportedAt: new Date().toISOString(),
    books: state.books
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], {type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "navireads-progreso.json";
  a.click();
  URL.revokeObjectURL(url);
  toast("Tu progreso se ha exportado. ✨");
}

$("searchInput").addEventListener("input", e => {
  state.query = e.target.value;
  renderBooks();
});

$("filters").addEventListener("click", e => {
  const btn = e.target.closest("[data-filter]");
  if (!btn) return;
  state.filter = btn.dataset.filter;
  document.querySelectorAll(".filter").forEach(x => x.classList.toggle("active", x === btn));
  renderBooks();
});

$("exportBtn").addEventListener("click", exportProgress);
$("closeDialog").addEventListener("click", closeBookDialog);
$("closeCelebration").addEventListener("click", () => $("celebrationDialog").close());

$("bookDialog").addEventListener("click", e => {
  if (e.target === $("bookDialog")) closeBookDialog();
});

renderAll();
warmCovers();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
