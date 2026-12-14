import { api, DEMO } from "./store.js?v=2";
import { BOOK_TITLE, BOOK_SUBTITLE, OCR_WORKER_URL } from "./config.js";
import { esc, compressImage, toast } from "./util.js";
import { ingredientsHTML, instructionsHTML, metaItems, printableRecipe, buildPrintDocument } from "./print.js";

const $app = document.getElementById("app");
const state = {
  user: null,
  access: undefined,     // null = אין הרשאה
  recipes: [],
  categories: [],
  search: "",
  cat: "",
  tag: "",
  selecting: false,
  selected: new Set(),
  scanFiles: [],         // [{file, url}]
  scanResults: [],       // מתכונים שחולצו מהסריקה וממתינים לשמירה
  scanPages: [],         // data URLs של הדפים הסרוקים
  draft: null,           // מתכון חדש שנפתח מתוצאות הסריקה
  printOpts: { fontSize: "normal", photo: true, duplex: true, binding: "right" }
};
let unsub = [];

try {
  const saved = JSON.parse(localStorage.getItem("kbook-print") || "null");
  if (saved) Object.assign(state.printOpts, saved);
} catch { /* ignore */ }

// ---------------------------------------------------------------- עזרים
const catName = (id) => state.categories.find((c) => c.id === id)?.name || "";
const sortedCats = () => [...state.categories].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name, "he"));
const allTags = () => {
  const m = new Map();
  state.recipes.forEach((r) => (r.tags || []).forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "he"));
};
const isAdmin = () => DEMO || !state.access?.admins?.length || state.access.admins.includes(state.user?.email);
const go = (hash) => { location.hash = hash; };
const parseTags = (s) => [...new Set(String(s || "").split(/[,،\n]/).map((t) => t.trim()).filter(Boolean))];

function confirmDialog(msg) {
  return window.confirm(msg);
}

// ---------------------------------------------------------------- התחברות
api.onAuth(async (user) => {
  unsub.forEach((u) => u && u());
  unsub = [];
  state.user = user;
  state.access = undefined;
  if (!user) return render();
  render();
  try {
    state.access = await api.getAccess();
  } catch (e) {
    console.error(e);
    state.access = null;
  }
  if (state.access) {
    unsub.push(api.watchRecipes((list) => { state.recipes = list; render(); }));
    unsub.push(api.watchCategories((list) => { state.categories = list; render(); }));
  }
  render();
});

// ---------------------------------------------------------------- מסכים
function loginView() {
  return `
  <main class="login">
    <div class="login-card">
      <div class="login-mark" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="72" height="72"><path d="M10 40h44v12a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z" fill="var(--accent)"/><path d="M10 40c4-8 10-12 22-12s18 4 22 12z" fill="var(--accent-soft)"/><path d="M14 34c2 3 6 3 8 0 2 3 6 3 8 0 2 3 6 3 8 0 2 3 6 3 8 0" stroke="var(--cream)" stroke-width="3" fill="none" stroke-linecap="round"/><rect x="30" y="12" width="4" height="12" rx="2" fill="var(--ink-soft)"/><path d="M32 4c3 3 3 6 0 8-3-2-3-5 0-8z" fill="#e8a33d"/></svg>
      </div>
      <h1 class="login-title">${esc(BOOK_TITLE)}<span>${esc(BOOK_SUBTITLE)}</span></h1>
      <p class="login-sub">כל המתכונים של המשפחה – במקום אחד</p>
      <button class="google-btn" data-action="login">
        <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.4-.4-3.5z"/></svg>
        כניסה עם Google
      </button>
      <p class="login-note">${DEMO ? "מצב הדגמה – הנתונים נשמרים רק בדפדפן הזה" : "הכניסה מותרת לבני המשפחה בלבד"}</p>
    </div>
  </main>`;
}

function deniedView() {
  return `
  <main class="login">
    <div class="login-card">
      <h1 class="login-title">${esc(BOOK_TITLE)}<span>${esc(BOOK_SUBTITLE)}</span></h1>
      <p class="login-sub">החשבון <b dir="ltr">${esc(state.user.email)}</b> עדיין לא הוזמן לספר.</p>
      <p class="login-note">יש לבקש ממנהל הספר להוסיף את הכתובת הזו ברשימת בני המשפחה.</p>
      <button class="btn" data-action="logout">יציאה</button>
    </div>
  </main>`;
}

function shell(content, active) {
  const tab = (hash, label, key) => `<a href="#${hash}" class="${active === key ? "active" : ""}">${label}</a>`;
  return `
  <header class="topbar no-print">
    <a class="brand" href="#/">${esc(BOOK_TITLE)} <span>${esc(BOOK_SUBTITLE)}</span></a>
    <nav>
      ${tab("/", "מתכונים", "list")}
      ${tab("/scan", "סריקת דפים", "scan")}
      ${tab("/new", "מתכון חדש", "new")}
      ${tab("/categories", "סוגים וסיווגים", "cats")}
      ${isAdmin() ? tab("/members", "בני משפחה", "members") : ""}
    </nav>
    <div class="user">
      <span class="user-name">${esc(state.user.name || state.user.email)}</span>
      <button class="link" data-action="logout">יציאה</button>
    </div>
  </header>
  ${DEMO ? `<div class="demo-banner no-print">מצב הדגמה: האתר עוד לא חובר ל-Firebase. הנתונים נשמרים רק בדפדפן הזה. ראו README.md</div>` : ""}
  <main class="page no-print">${content}</main>`;
}

function filteredRecipes() {
  const q = state.search.trim().toLowerCase();
  return state.recipes
    .filter((r) => !state.cat || (state.cat === "_none" ? !r.categoryId || !catName(r.categoryId) : r.categoryId === state.cat))
    .filter((r) => !state.tag || (r.tags || []).includes(state.tag))
    .filter((r) => !q || [r.title, r.ingredients, r.notes, (r.tags || []).join(" ")].join(" ").toLowerCase().includes(q))
    .sort((a, b) => a.title.localeCompare(b.title, "he"));
}

function listView() {
  const cats = sortedCats();
  const count = (id) => state.recipes.filter((r) => r.categoryId === id).length;
  const uncategorized = state.recipes.filter((r) => !catName(r.categoryId)).length;
  const list = filteredRecipes();
  const chip = (id, label, n) => `<button class="chip ${state.cat === id ? "on" : ""}" data-action="filter-cat" data-id="${esc(id)}">${esc(label)} <small>${n}</small></button>`;
  return shell(`
    <div class="list-head">
      <input class="search" type="search" placeholder="חיפוש מתכון, מצרך או סיווג…" value="${esc(state.search)}" data-input="search">
      <select data-input="tag" aria-label="סינון לפי סיווג">
        <option value="">כל הסיווגים</option>
        ${allTags().map(([t, n]) => `<option value="${esc(t)}" ${state.tag === t ? "selected" : ""}>${esc(t)} (${n})</option>`).join("")}
      </select>
      <button class="btn ${state.selecting ? "primary" : ""}" data-action="toggle-select">${state.selecting ? "סיום בחירה" : "בחירה להדפסה"}</button>
      ${state.selecting ? `<button class="btn" data-action="select-all">בחר הכל (${list.length})</button>
        <button class="btn primary" data-action="print-selected" ${state.selected.size ? "" : "disabled"}>הדפסה (${state.selected.size})</button>` : ""}
    </div>
    <div class="chips">
      ${chip("", "הכל", state.recipes.length)}
      ${cats.map((c) => chip(c.id, c.name, count(c.id))).join("")}
      ${uncategorized ? chip("_none", "ללא סוג", uncategorized) : ""}
    </div>
    ${list.length ? `<div class="grid">${list.map(cardHTML).join("")}</div>`
      : `<div class="empty">${state.recipes.length ? "לא נמצאו מתכונים מתאימים." : `עדיין אין מתכונים בספר.<br><a class="btn primary" href="#/scan">סריקת דף ראשון</a> <a class="btn" href="#/new">הקלדת מתכון</a>`}</div>`}
  `, "list");
}

function cardHTML(r) {
  const sel = state.selected.has(r.id);
  const color = state.categories.find((c) => c.id === r.categoryId)?.color;
  return `
  <a class="card ${sel ? "selected" : ""}" href="#/recipe/${esc(r.id)}" data-card="${esc(r.id)}">
    <div class="thumb">${r.thumb ? `<img src="${esc(r.thumb)}" alt="" loading="lazy">` : `<span>${esc((r.title || "?").slice(0, 1))}</span>`}</div>
    <div class="card-body">
      <h3>${esc(r.title)}</h3>
      <div class="card-meta">
        ${catName(r.categoryId) ? `<span class="badge" ${color ? `style="--badge:${esc(color)}"` : ""}>${esc(catName(r.categoryId))}</span>` : ""}
        ${(r.tags || []).slice(0, 3).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}
      </div>
    </div>
    ${state.selecting ? `<span class="check">${sel ? "✓" : ""}</span>` : ""}
    ${r.shareId ? `<span class="shared-dot" title="משותף בקישור"></span>` : ""}
  </a>`;
}

function recipeView(id) {
  const r = state.recipes.find((x) => x.id === id);
  if (!r) return shell(`<div class="empty">המתכון לא נמצא. <a href="#/">חזרה לרשימה</a></div>`);
  const meta = metaItems(r);
  const extra = (r.extraFields || []).filter((f) => f.label || f.value);
  setTimeout(() => loadPhotos(r.id), 0);
  return shell(`
    <article class="recipe">
      <div class="recipe-actions">
        <a class="btn" href="#/">→ חזרה</a>
        <a class="btn" href="#/edit/${esc(r.id)}">עריכה</a>
        <button class="btn" data-action="print-one" data-id="${esc(r.id)}">הדפסה A5</button>
        <button class="btn" data-action="share" data-id="${esc(r.id)}">${r.shareId ? "קישור שיתוף" : "שיתוף"}</button>
        <button class="btn danger" data-action="delete-recipe" data-id="${esc(r.id)}">מחיקה</button>
      </div>
      ${r.shareId ? `<div class="share-box">המתכון משותף בקישור:
          <input readonly dir="ltr" value="${esc(shareUrl(r.shareId))}" data-select>
          <button class="btn small" data-action="copy-share" data-id="${esc(r.id)}">העתקה</button>
          <button class="btn small" data-action="native-share" data-id="${esc(r.id)}">שליחה…</button>
          <button class="btn small" data-action="refresh-share" data-id="${esc(r.id)}">עדכון התמונות בשיתוף</button>
          <button class="btn small danger" data-action="unshare" data-id="${esc(r.id)}">הפסקת שיתוף</button>
        </div>` : ""}
      <header class="recipe-head">
        ${catName(r.categoryId) ? `<div class="kicker">${esc(catName(r.categoryId))}</div>` : ""}
        <h1>${esc(r.title)}</h1>
        ${meta.length ? `<div class="meta">${meta.map((m) => `<span>${esc(m)}</span>`).join("")}</div>` : ""}
        ${(r.tags || []).length ? `<div class="tags">${r.tags.map((t) => `<a class="tag" href="#/" data-action="filter-tag" data-tag="${esc(t)}">${esc(t)}</a>`).join("")}</div>` : ""}
      </header>
      <div class="recipe-cols">
        <section class="ing"><h2>מצרכים</h2>${ingredientsHTML(r.ingredients) || '<p class="muted">—</p>'}</section>
        <section class="ins"><h2>אופן ההכנה</h2>${instructionsHTML(r.instructions) || '<p class="muted">—</p>'}</section>
      </div>
      ${extra.length ? `<section class="extra">${extra.map((f) => `<div><b>${esc(f.label)}</b><span>${esc(f.value)}</span></div>`).join("")}</section>` : ""}
      ${r.notes ? `<section class="notes"><h2>הערות</h2><p>${esc(r.notes).replace(/\n/g, "<br>")}</p></section>` : ""}
      ${r.source ? `<p class="muted">מקור: ${esc(r.source)}</p>` : ""}

      <section class="photos">
        <div class="photos-head">
          <h2>תמונות מהעוגות</h2>
          <label class="btn primary">הוספת תמונות
            <input type="file" accept="image/*" multiple hidden data-upload="cake" data-id="${esc(r.id)}">
          </label>
        </div>
        <div class="gallery" id="gallery-cake"><span class="muted">טוען…</span></div>
        <details class="scans">
          <summary>הדפים הסרוקים המקוריים</summary>
          <label class="btn small">הוספת דף סרוק
            <input type="file" accept="image/*" multiple hidden data-upload="page" data-id="${esc(r.id)}">
          </label>
          <div class="gallery" id="gallery-page"></div>
        </details>
      </section>
    </article>
  `, "list");
}

const photoCache = new Map();
async function loadPhotos(recipeId, force) {
  if (force || !photoCache.has(recipeId)) photoCache.set(recipeId, await api.listPhotos(recipeId));
  const photos = photoCache.get(recipeId);
  for (const kind of ["cake", "page"]) {
    const el = document.getElementById(`gallery-${kind}`);
    if (!el) continue;
    const items = photos.filter((p) => p.kind === kind);
    el.innerHTML = items.length
      ? items.map((p) => `
        <figure>
          <img src="${esc(p.data)}" alt="" data-action="zoom">
          <div class="fig-actions">
            ${kind === "cake" ? `<button class="link" data-action="set-thumb" data-id="${esc(recipeId)}" data-photo="${esc(p.id)}">תמונה ראשית</button>` : ""}
            <button class="link danger" data-action="delete-photo" data-id="${esc(recipeId)}" data-photo="${esc(p.id)}">מחיקה</button>
          </div>
        </figure>`).join("")
      : `<span class="muted">${kind === "cake" ? "עוד אין תמונות. צלמו את העוגה הבאה ✨" : "אין דפים סרוקים."}</span>`;
  }
}

function editView(id) {
  const existing = id ? state.recipes.find((x) => x.id === id) : null;
  if (id && !existing) return shell(`<div class="empty">המתכון לא נמצא.</div>`);
  const r = existing || state.draft || { title: "", tags: [], extraFields: [] };
  const extra = r.extraFields?.length ? r.extraFields : [];
  const field = (name, label, val, attrs = "") =>
    `<label class="field"><span>${label}</span><input name="${name}" value="${esc(val)}" ${attrs}></label>`;
  return shell(`
    <form class="edit" data-form="recipe" data-id="${esc(id || "")}">
      <h1>${id ? "עריכת מתכון" : state.draft ? "בדיקה ושמירה של מתכון שנסרק" : "מתכון חדש"}</h1>
      ${state.draft && !id ? `<p class="hint">כדאי לעבור על הטקסט ולוודא שהכל נקרא נכון לפני השמירה.</p>` : ""}
      ${field("title", "שם המתכון *", r.title, "required maxlength=200")}
      <div class="row">
        <label class="field"><span>סוג</span>
          <select name="categoryId">
            <option value="">ללא סוג</option>
            ${sortedCats().map((c) => `<option value="${esc(c.id)}" ${c.id === r.categoryId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
            <option value="_new" ${r.suggestedCategory && !r.categoryId ? "selected" : ""}>+ סוג חדש…</option>
          </select>
        </label>
        <label class="field"><span>שם הסוג החדש</span><input name="newCategory" value="${esc(r.suggestedCategory && !r.categoryId ? r.suggestedCategory : "")}" placeholder="למשל: עוגות שמרים"></label>
      </div>
      <label class="field"><span>סיווגים (מופרדים בפסיק)</span>
        <input name="tags" value="${esc((r.tags || []).join(", "))}" list="tag-list" placeholder="חלבי, פרווה, לשבת, ללא גלוטן…">
        <datalist id="tag-list">${allTags().map(([t]) => `<option value="${esc(t)}">`).join("")}</datalist>
      </label>
      <div class="row four">
        ${field("servings", "כמות / מנות", r.servings)}
        ${field("prepTime", "זמן הכנה", r.prepTime)}
        ${field("bakeTime", "זמן אפייה/בישול", r.bakeTime)}
        ${field("temperature", "חום תנור", r.temperature)}
      </div>
      <label class="field"><span>מצרכים – מצרך בכל שורה. שורה שמסתיימת בנקודתיים היא כותרת (למשל "לבצק:")</span>
        <textarea name="ingredients" rows="10">${esc(r.ingredients)}</textarea></label>
      <label class="field"><span>אופן ההכנה – שלב בכל שורה</span>
        <textarea name="instructions" rows="10">${esc(r.instructions)}</textarea></label>
      <label class="field"><span>הערות</span><textarea name="notes" rows="3">${esc(r.notes)}</textarea></label>
      ${field("source", "מקור (ממי / מאיזה ספר)", r.source)}

      <fieldset class="extra-fields">
        <legend>שדות נוספים</legend>
        <div id="extra-rows">${extra.map(extraRow).join("")}</div>
        <button type="button" class="btn small" data-action="add-extra">+ הוספת שדה</button>
      </fieldset>

      <div class="form-actions">
        <button class="btn primary" type="submit">שמירה</button>
        <button class="btn" type="button" data-action="cancel-edit" data-id="${esc(id || "")}">ביטול</button>
        ${id ? `<button class="btn danger" type="button" data-action="delete-recipe" data-id="${esc(id)}">מחיקת המתכון</button>` : ""}
      </div>
    </form>
  `, id ? "list" : "new");
}

const extraRow = (f = {}) => `
  <div class="extra-row">
    <input name="extraLabel" placeholder="שם השדה (למשל: תבנית)" value="${esc(f.label)}">
    <input name="extraValue" placeholder="ערך (למשל: 26 ס״מ)" value="${esc(f.value)}">
    <button type="button" class="link danger" data-action="remove-extra" aria-label="מחיקת שדה">✕</button>
  </div>`;

function scanView() {
  const ready = !!OCR_WORKER_URL;
  return shell(`
    <section class="scan">
      <h1>סריקת דפי מתכונים</h1>
      <p class="hint">צלמו את דף המתכון (או כמה דפים של אותו מתכון) באור טוב ובמבט ישר. המערכת תקרא את הטקסט בעברית, תפריד בין מתכונים ותציע סוג.</p>
      ${ready ? "" : `<div class="warn">קריאת התמונות עוד לא הוגדרה (חסרה כתובת Worker בקובץ js/config.js). ראו README.md.</div>`}
      <div class="scan-buttons">
        <label class="btn primary">📷 צילום דף<input type="file" accept="image/*" capture="environment" hidden data-scan-add></label>
        <label class="btn">🖼️ בחירה מהגלריה<input type="file" accept="image/*" multiple hidden data-scan-add></label>
      </div>
      <div class="scan-previews">
        ${state.scanFiles.map((f, i) => `
          <figure><img src="${esc(f.url)}" alt=""><figcaption>דף ${i + 1}
            <button class="link danger" data-action="scan-remove" data-index="${i}">הסרה</button></figcaption></figure>`).join("")}
      </div>
      ${state.scanFiles.length ? `
        <label class="check-line"><input type="checkbox" id="keep-pages" checked> לשמור את הדפים הסרוקים יחד עם המתכון</label>
        <button class="btn primary big" data-action="run-ocr" ${ready ? "" : "disabled"}>קריאת ${state.scanFiles.length > 1 ? `${state.scanFiles.length} הדפים` : "הדף"}</button>
        <div id="ocr-status" class="muted"></div>` : ""}
      ${state.scanResults.length ? `
        <h2>מתכונים שנמצאו (${state.scanResults.length})</h2>
        <div class="results">
          ${state.scanResults.map((r, i) => `
            <div class="result">
              <h3>${esc(r.title)}</h3>
              <p class="muted">${esc(r.suggestedCategory || "")}${r.tags?.length ? " · " + esc(r.tags.join(", ")) : ""}</p>
              <p class="preview">${esc((r.ingredients || "").split("\n").slice(0, 4).join(" · "))}…</p>
              <button class="btn primary" data-action="open-result" data-index="${i}">בדיקה ועריכה</button>
              <button class="btn" data-action="save-result" data-index="${i}">שמירה מיידית</button>
              <button class="link danger" data-action="drop-result" data-index="${i}">ביטול</button>
            </div>`).join("")}
        </div>` : ""}
    </section>
  `, "scan");
}

function categoriesView() {
  const cats = sortedCats();
  const count = (id) => state.recipes.filter((r) => r.categoryId === id).length;
  return shell(`
    <section class="manage">
      <h1>סוגים</h1>
      <p class="hint">הסוג הוא הקטגוריה הראשית של המתכון (עוגות, עוגיות, מאפים…). אפשר לשנות שם, צבע וסדר.</p>
      <div class="manage-list">
        ${cats.map((c, i) => `
          <div class="manage-row" data-cat="${esc(c.id)}">
            <input class="color" type="color" value="${esc(c.color || "#b5651d")}" data-cat-color="${esc(c.id)}" aria-label="צבע">
            <input value="${esc(c.name)}" data-cat-name="${esc(c.id)}" aria-label="שם הסוג">
            <span class="muted">${count(c.id)} מתכונים</span>
            <button class="link" data-action="cat-up" data-id="${esc(c.id)}" ${i === 0 ? "disabled" : ""} aria-label="למעלה">▲</button>
            <button class="link" data-action="cat-down" data-id="${esc(c.id)}" ${i === cats.length - 1 ? "disabled" : ""} aria-label="למטה">▼</button>
            <button class="link danger" data-action="cat-delete" data-id="${esc(c.id)}">מחיקה</button>
          </div>`).join("")}
      </div>
      <form class="add-row" data-form="add-cat">
        <input name="name" placeholder="שם סוג חדש" required maxlength="80">
        <button class="btn primary">הוספה</button>
      </form>

      <h1>סיווגים</h1>
      <p class="hint">סיווגים הם תגיות חופשיות (חלבי, פרווה, לפסח, מהיר…). מתכון יכול לקבל כמה סיווגים. כאן אפשר לשנות שם לסיווג או למחוק אותו מכל המתכונים.</p>
      <div class="manage-list">
        ${allTags().map(([t, n]) => `
          <div class="manage-row">
            <input value="${esc(t)}" data-tag-name="${esc(t)}" aria-label="שם הסיווג">
            <span class="muted">${n} מתכונים</span>
            <button class="link danger" data-action="tag-delete" data-tag="${esc(t)}">מחיקה</button>
          </div>`).join("") || `<p class="muted">עדיין אין סיווגים. מוסיפים אותם בעריכת מתכון.</p>`}
      </div>
    </section>
  `, "cats");
}

function membersView() {
  if (!isAdmin()) return shell(`<div class="empty">רק מנהלי הספר יכולים לנהל את רשימת בני המשפחה.</div>`);
  const a = state.access || {};
  const emails = a.emails || [];
  const admins = a.admins || [];
  const firstTime = !emails.length;
  return shell(`
    <section class="manage">
      <h1>בני משפחה</h1>
      <p class="hint">רק כתובות Gmail שברשימה יכולות להיכנס לספר, לצפות ולערוך. מנהלים יכולים גם לערוך את הרשימה.</p>
      ${firstTime ? `<div class="warn">הרשימה עוד ריקה. שמרו אותה פעם ראשונה כדי שתוכלו להזמין אחרים.</div>` : ""}
      <div class="manage-list">
        ${(firstTime ? [state.user.email] : emails).map((e) => `
          <div class="manage-row">
            <span dir="ltr" class="email">${esc(e)}</span>
            <label class="check-line"><input type="checkbox" data-admin="${esc(e)}" ${admins.includes(e) || (firstTime && e === state.user.email) ? "checked" : ""}> מנהל</label>
            ${e === state.user.email ? `<span class="muted">(את/ה)</span>` : `<button class="link danger" data-action="member-remove" data-email="${esc(e)}">הסרה</button>`}
          </div>`).join("")}
      </div>
      <form class="add-row" data-form="add-member">
        <input name="email" type="email" dir="ltr" placeholder="name@gmail.com" required>
        <button class="btn primary">הוספה</button>
      </form>
      ${firstTime ? `<button class="btn primary" data-action="members-init">שמירת הרשימה</button>` : ""}
    </section>
  `, "members");
}

function printView(ids) {
  const items = ids.map((id) => state.recipes.find((r) => r.id === id)).filter(Boolean);
  const o = state.printOpts;
  return shell(`
    <section class="print-setup">
      <h1>הדפסה על דף A5</h1>
      <div class="print-opts">
        <label class="field"><span>גודל גופן</span>
          <select data-popt="fontSize">
            <option value="small" ${o.fontSize === "small" ? "selected" : ""}>קטן</option>
            <option value="normal" ${o.fontSize === "normal" ? "selected" : ""}>רגיל</option>
            <option value="large" ${o.fontSize === "large" ? "selected" : ""}>גדול</option>
          </select></label>
        <label class="field"><span>שוליים לכריכה / תיוק</span>
          <select data-popt="binding">
            <option value="right" ${o.binding === "right" ? "selected" : ""}>בצד ימין (ספר עברי)</option>
            <option value="left" ${o.binding === "left" ? "selected" : ""}>בצד שמאל</option>
            <option value="none" ${o.binding === "none" ? "selected" : ""}>שוליים שווים</option>
          </select></label>
        <label class="check-line"><input type="checkbox" data-popt="photo" ${o.photo ? "checked" : ""}> להדפיס את התמונה הראשית</label>
        <label class="check-line"><input type="checkbox" data-popt="duplex" ${o.duplex ? "checked" : ""}> הדפסה דו-צדדית: כל מתכון מתחיל בדף חדש</label>
      </div>
      <div class="hint print-help">
        <b>בחלון ההדפסה:</b> גודל נייר <b>A5</b>, שוליים <b>ברירת מחדל</b>, להסיר את הסימון מ"כותרות עליונות ותחתונות",
        ולהדפסה דו-צדדית לבחור <b>"הדפסה דו-צדדית – היפוך בצד הארוך"</b>.
        אם המדפסת לא תומכת ב-A5 אפשר לבחור A4 עם "התאמה לגודל הדף".
      </div>
      <div class="form-actions">
        <button class="btn primary big" data-action="do-print" data-ids="${esc(ids.join(","))}">הדפסה (${items.length} מתכונים)</button>
        <button class="btn" data-action="back">חזרה</button>
      </div>
      <h2>תצוגה מקדימה</h2>
      <div class="a5-preview font-${esc(o.fontSize)}">
        ${items.map((r) => `<div class="a5-page">${printableRecipe(r, catName(r.categoryId), o.photo ? r.thumb : null)}</div>`).join("")}
      </div>
    </section>
  `, "list");
}

// ---------------------------------------------------------------- רינדור
function render() {
  const keepFocus = document.activeElement?.dataset?.input;
  const caret = document.activeElement?.selectionStart;
  if (!state.user) { $app.innerHTML = loginView(); return; }
  if (state.access === undefined) { $app.innerHTML = `<div class="loading">טוען את ספר המתכונים…</div>`; return; }
  if (state.access === null) { $app.innerHTML = deniedView(); return; }

  // לא לרנדר מחדש טופס עריכה פתוח כשמגיע עדכון מהשרת
  if (document.querySelector("form[data-form=recipe][data-dirty]") && render.lastHash === location.hash) return;
  render.lastHash = location.hash;

  const [path, query] = location.hash.slice(1).split("?");
  const parts = (path || "/").split("/").filter(Boolean);
  let html;
  switch (parts[0]) {
    case "recipe": html = recipeView(parts[1]); break;
    case "edit": html = editView(parts[1]); break;
    case "new": html = editView(null); break;
    case "scan": html = scanView(); break;
    case "categories": html = categoriesView(); break;
    case "members": html = membersView(); break;
    case "print": html = printView(new URLSearchParams(query).get("ids")?.split(",") || []); break;
    default: html = listView();
  }
  $app.innerHTML = html;
  if (keepFocus) {
    const el = $app.querySelector(`[data-input="${keepFocus}"]`);
    if (el) { el.focus(); if (caret != null && el.setSelectionRange) el.setSelectionRange(caret, caret); }
  }
}

window.addEventListener("hashchange", () => {
  if (!location.hash.startsWith("#/new")) state.draft = null;
  render.lastHash = null;
  window.scrollTo(0, 0);
  render();
});

// ---------------------------------------------------------------- פעולות
const shareUrl = (sid) => new URL(`share.html?id=${sid}`, location.href).href;

async function saveRecipeFromForm(form) {
  const fd = new FormData(form);
  const id = form.dataset.id || null;
  const existing = id ? state.recipes.find((x) => x.id === id) : null;
  let categoryId = fd.get("categoryId");
  if (categoryId === "_new") {
    const name = String(fd.get("newCategory") || "").trim();
    categoryId = "";
    if (name) {
      const found = state.categories.find((c) => c.name === name);
      categoryId = found ? found.id : await api.saveCategory({ name, order: state.categories.length, color: "" });
    }
  }
  const labels = fd.getAll("extraLabel"), values = fd.getAll("extraValue");
  const recipe = {
    ...(existing || {}),
    title: String(fd.get("title")).trim(),
    categoryId,
    tags: parseTags(fd.get("tags")),
    servings: fd.get("servings").trim(),
    prepTime: fd.get("prepTime").trim(),
    bakeTime: fd.get("bakeTime").trim(),
    temperature: fd.get("temperature").trim(),
    ingredients: fd.get("ingredients").trim(),
    instructions: fd.get("instructions").trim(),
    notes: fd.get("notes").trim(),
    source: fd.get("source").trim(),
    extraFields: labels.map((l, i) => ({ label: l.trim(), value: String(values[i] || "").trim() })).filter((f) => f.label || f.value),
    updatedAt: Date.now(),
    updatedBy: state.user.email
  };
  delete recipe.suggestedCategory;
  delete recipe.pages;
  if (!existing) { recipe.createdAt = Date.now(); recipe.createdBy = state.user.email; }
  if (!recipe.title) return toast("חסר שם למתכון", "error");
  const pages = state.draft?.pages;
  const newId = await api.saveRecipe(recipe);
  if (pages?.length) await Promise.all(pages.map((p) => api.addPhoto(newId, p, "page")));
  if (recipe.shareId) await refreshShare({ ...recipe, id: newId });
  if (state.draft) {
    state.scanResults = state.scanResults.filter((r) => r !== state.draft);
    state.draft = null;
  }
  toast("נשמר ✓", "ok");
  render.lastHash = null;
  go(`/recipe/${newId}`);
}

async function refreshShare(r) {
  const photos = await api.listPhotos(r.id);
  return api.share(r, catName(r.categoryId), photos);
}

async function runOcr() {
  const status = document.getElementById("ocr-status");
  const btn = $app.querySelector("[data-action=run-ocr]");
  btn.disabled = true;
  try {
    status.textContent = "מכין את התמונות…";
    const images = await Promise.all(state.scanFiles.map((f) => compressImage(f.file, 2000, 0.88, 3_500_000)));
    status.textContent = "קורא את הטקסט… (זה יכול לקחת עד דקה)";
    const token = await api.idToken();
    const res = await fetch(`${OCR_WORKER_URL.replace(/\/$/, "")}/ocr`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        images: images.map((d) => d.split(",")[1]),
        categories: sortedCats().map((c) => c.name),
        tags: allTags().map(([t]) => t)
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `שגיאה ${res.status}`);
    const keep = document.getElementById("keep-pages")?.checked;
    const pages = keep ? await Promise.all(state.scanFiles.map((f) => compressImage(f.file, 1400, 0.8))) : [];
    const found = (data.recipes || []).map((r) => {
      const cat = state.categories.find((c) => c.name === r.category);
      return {
        title: r.title || "מתכון ללא שם",
        categoryId: cat?.id || "",
        suggestedCategory: cat ? "" : r.category,
        tags: r.tags || [],
        servings: r.servings || "",
        prepTime: r.prep_time || "",
        bakeTime: r.bake_time || "",
        temperature: r.temperature || "",
        ingredients: (r.ingredients || []).join("\n"),
        instructions: (r.instructions || []).join("\n"),
        notes: r.notes || "",
        source: r.source || "",
        extraFields: r.extra_fields || [],
        pages
      };
    });
    if (!found.length) throw new Error("לא נמצא מתכון בתמונות. נסו לצלם שוב, קרוב וישר יותר.");
    state.scanResults.push(...found);
    state.scanFiles.forEach((f) => URL.revokeObjectURL(f.url));
    state.scanFiles = [];
    render();
    toast(`נמצאו ${found.length} מתכונים`, "ok");
  } catch (e) {
    console.error(e);
    status.textContent = "";
    btn.disabled = false;
    toast(e.message || "הקריאה נכשלה", "error");
  }
}

async function uploadPhotos(recipeId, files, kind) {
  toast("מעלה…");
  const r = state.recipes.find((x) => x.id === recipeId);
  for (const file of files) {
    const data = await compressImage(file, 1400, 0.82);
    await api.addPhoto(recipeId, data, kind);
    if (kind === "cake" && r && !r.thumb) {
      r.thumb = await compressImage(file, 420, 0.75);
      await api.updateRecipe(recipeId, { thumb: r.thumb });
    }
  }
  await loadPhotos(recipeId, true);
  toast("התמונות נשמרו ✓", "ok");
}

async function dataUrlToThumb(dataUrl) {
  const blob = await (await fetch(dataUrl)).blob();
  return compressImage(blob, 420, 0.75);
}

document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-action]");
  if (!el) {
    const card = e.target.closest("[data-card]");
    if (card && state.selecting) {
      e.preventDefault();
      const id = card.dataset.card;
      state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
      render();
    }
    return;
  }
  const a = el.dataset.action;
  const id = el.dataset.id;
  const recipe = id && state.recipes.find((r) => r.id === id);
  try {
    switch (a) {
      case "login": await api.signIn(); break;
      case "logout": await api.signOut(); go("/"); break;
      case "filter-cat": state.cat = el.dataset.id; render(); break;
      case "filter-tag": state.tag = el.dataset.tag; state.cat = ""; break;
      case "toggle-select": state.selecting = !state.selecting; if (!state.selecting) state.selected.clear(); render(); break;
      case "select-all": filteredRecipes().forEach((r) => state.selected.add(r.id)); render(); break;
      case "print-selected": go(`/print?ids=${[...state.selected].join(",")}`); break;
      case "print-one": go(`/print?ids=${id}`); break;
      case "back": history.back(); break;
      case "cancel-edit": state.draft = null; render.lastHash = null; id ? go(`/recipe/${id}`) : go("/"); break;

      case "delete-recipe":
        if (!confirmDialog(`למחוק את המתכון "${recipe.title}" כולל כל התמונות שלו? אי אפשר לבטל.`)) return;
        await api.deleteRecipe(recipe);
        toast("המתכון נמחק");
        go("/");
        break;

      case "add-extra": document.getElementById("extra-rows").insertAdjacentHTML("beforeend", extraRow()); break;
      case "remove-extra": el.closest(".extra-row").remove(); break;

      case "share": {
        if (recipe.shareId) { el.closest("article").querySelector("[data-select]")?.select(); break; }
        if (!confirmDialog("ליצור קישור שיתוף? כל מי שיקבל את הקישור יוכל לראות את המתכון והתמונות (בלי להיכנס לחשבון).")) return;
        const sid = await refreshShare(recipe);
        await api.updateRecipe(recipe.id, { shareId: sid });
        toast("נוצר קישור שיתוף ✓", "ok");
        break;
      }
      case "refresh-share": await refreshShare(recipe); toast("השיתוף עודכן ✓", "ok"); break;
      case "copy-share":
        await navigator.clipboard.writeText(shareUrl(recipe.shareId));
        toast("הקישור הועתק ✓", "ok");
        break;
      case "native-share":
        if (navigator.share) await navigator.share({ title: recipe.title, text: `מתכון: ${recipe.title}`, url: shareUrl(recipe.shareId) });
        else { await navigator.clipboard.writeText(shareUrl(recipe.shareId)); toast("הקישור הועתק ✓", "ok"); }
        break;
      case "unshare":
        if (!confirmDialog("להפסיק את השיתוף? הקישור הקיים יפסיק לעבוד.")) return;
        await api.unshare(recipe.shareId);
        await api.updateRecipe(recipe.id, { shareId: "" });
        break;

      case "delete-photo":
        if (!confirmDialog("למחוק את התמונה?")) return;
        await api.deletePhoto(id, el.dataset.photo);
        await loadPhotos(id, true);
        break;
      case "set-thumb": {
        const p = photoCache.get(id)?.find((x) => x.id === el.dataset.photo);
        if (p) { await api.updateRecipe(id, { thumb: await dataUrlToThumb(p.data) }); toast("נקבעה תמונה ראשית ✓", "ok"); }
        break;
      }
      case "zoom": {
        const ov = document.createElement("div");
        ov.className = "zoom";
        ov.innerHTML = `<img src="${esc(el.src)}" alt="">`;
        ov.onclick = () => ov.remove();
        document.body.appendChild(ov);
        break;
      }

      case "scan-remove": {
        const [f] = state.scanFiles.splice(+el.dataset.index, 1);
        URL.revokeObjectURL(f.url);
        render();
        break;
      }
      case "run-ocr": await runOcr(); break;
      case "open-result": state.draft = state.scanResults[+el.dataset.index]; render.lastHash = null; go("/new"); render(); break;
      case "save-result": {
        const r = state.scanResults[+el.dataset.index];
        let categoryId = r.categoryId;
        if (!categoryId && r.suggestedCategory) categoryId = await api.saveCategory({ name: r.suggestedCategory, order: state.categories.length, color: "" });
        const data = { ...r, categoryId, createdAt: Date.now(), createdBy: state.user.email, updatedAt: Date.now() };
        delete data.suggestedCategory; delete data.pages;
        const rid = await api.saveRecipe(data);
        await Promise.all((r.pages || []).map((p) => api.addPhoto(rid, p, "page")));
        state.scanResults.splice(+el.dataset.index, 1);
        toast(`"${r.title}" נשמר ✓`, "ok");
        render();
        break;
      }
      case "drop-result": state.scanResults.splice(+el.dataset.index, 1); render(); break;

      case "cat-up":
      case "cat-down": {
        const cats = sortedCats();
        const i = cats.findIndex((c) => c.id === id);
        const j = a === "cat-up" ? i - 1 : i + 1;
        [cats[i], cats[j]] = [cats[j], cats[i]];
        await Promise.all(cats.map((c, k) => (c.order !== k ? api.saveCategory({ ...c, order: k }) : null)));
        break;
      }
      case "cat-delete": {
        const c = state.categories.find((x) => x.id === id);
        const affected = state.recipes.filter((r) => r.categoryId === id);
        if (!confirmDialog(`למחוק את הסוג "${c.name}"?${affected.length ? ` ${affected.length} מתכונים יישארו ללא סוג (המתכונים עצמם לא יימחקו).` : ""}`)) return;
        await api.batchUpdateRecipes(affected.map((r) => [r.id, { categoryId: "" }]));
        await api.deleteCategory(id);
        break;
      }
      case "tag-delete": {
        const t = el.dataset.tag;
        const affected = state.recipes.filter((r) => (r.tags || []).includes(t));
        if (!confirmDialog(`להסיר את הסיווג "${t}" מ-${affected.length} מתכונים?`)) return;
        await api.batchUpdateRecipes(affected.map((r) => [r.id, { tags: r.tags.filter((x) => x !== t) }]));
        break;
      }

      case "member-remove": {
        const email = el.dataset.email;
        if (!confirmDialog(`להסיר את ${email} מהספר?`)) return;
        const acc = state.access;
        await saveAccess({ emails: acc.emails.filter((x) => x !== email), admins: (acc.admins || []).filter((x) => x !== email) });
        break;
      }
      case "members-init": await saveAccess({ emails: [state.user.email], admins: [state.user.email] }); toast("נשמר ✓", "ok"); break;

      case "do-print": {
        const ids = el.dataset.ids.split(",");
        const items = ids.map((rid) => state.recipes.find((r) => r.id === rid)).filter(Boolean).map((r) => ({
          recipe: r, categoryName: catName(r.categoryId), photo: r.thumb
        }));
        if (state.printOpts.photo) {
          // לתמונה איכותית יותר בהדפסה – התמונה הראשונה של העוגה במלוא הגודל
          await Promise.all(items.map(async (it) => {
            const photos = await api.listPhotos(it.recipe.id);
            const cake = photos.find((p) => p.kind === "cake");
            if (cake) it.photo = cake.data;
          }));
        }
        buildPrintDocument(items, state.printOpts);
        setTimeout(() => window.print(), 300);
        break;
      }
    }
  } catch (err) {
    console.error(err);
    toast(err.code === "permission-denied" ? "אין הרשאה לפעולה הזו" : (err.message || "שגיאה"), "error");
  }
});

async function saveAccess(data) {
  await api.setAccess(data);
  state.access = data;
  render();
}

document.addEventListener("input", (e) => {
  const k = e.target.dataset.input;
  if (k === "search") { state.search = e.target.value; render(); }
  const form = e.target.closest("form[data-form=recipe]");
  if (form) form.dataset.dirty = "1";
});

document.addEventListener("change", async (e) => {
  const t = e.target;
  try {
    if (t.dataset.input === "tag") { state.tag = t.value; render(); }
    else if (t.dataset.popt) {
      state.printOpts[t.dataset.popt] = t.type === "checkbox" ? t.checked : t.value;
      try { localStorage.setItem("kbook-print", JSON.stringify(state.printOpts)); } catch { /* ignore */ }
      render();
    }
    else if (t.dataset.catName) {
      const c = state.categories.find((x) => x.id === t.dataset.catName);
      const name = t.value.trim();
      if (name && name !== c.name) { await api.saveCategory({ ...c, name }); toast("עודכן ✓", "ok"); }
    }
    else if (t.dataset.catColor) {
      const c = state.categories.find((x) => x.id === t.dataset.catColor);
      await api.saveCategory({ ...c, color: t.value });
    }
    else if (t.dataset.tagName) {
      const from = t.dataset.tagName, to = t.value.trim();
      if (!to || to === from) return;
      const affected = state.recipes.filter((r) => (r.tags || []).includes(from));
      await api.batchUpdateRecipes(affected.map((r) => [r.id, { tags: [...new Set(r.tags.map((x) => (x === from ? to : x)))] }]));
      toast("עודכן ✓", "ok");
    }
    else if (t.dataset.admin !== undefined && state.access?.emails?.length) {
      const email = t.dataset.admin;
      const admins = new Set(state.access.admins || []);
      t.checked ? admins.add(email) : admins.delete(email);
      if (!admins.size) { t.checked = true; return toast("חייב להישאר לפחות מנהל אחד", "error"); }
      await saveAccess({ ...state.access, admins: [...admins] });
    }
    else if (t.dataset.upload) {
      if (t.files.length) await uploadPhotos(t.dataset.id, [...t.files], t.dataset.upload);
      t.value = "";
    }
    else if (t.hasAttribute("data-scan-add")) {
      for (const file of t.files) state.scanFiles.push({ file, url: URL.createObjectURL(file) });
      t.value = "";
      render();
    }
  } catch (err) {
    console.error(err);
    toast(err.code === "permission-denied" ? "אין הרשאה לפעולה הזו" : (err.message || "שגיאה"), "error");
  }
});

document.addEventListener("submit", async (e) => {
  const form = e.target;
  e.preventDefault();
  try {
    if (form.dataset.form === "recipe") await saveRecipeFromForm(form);
    else if (form.dataset.form === "add-cat") {
      const name = form.name.value.trim();
      if (state.categories.some((c) => c.name === name)) return toast("הסוג כבר קיים", "error");
      await api.saveCategory({ name, order: state.categories.length, color: "" });
    }
    else if (form.dataset.form === "add-member") {
      const email = form.email.value.trim().toLowerCase();
      const acc = state.access?.emails?.length ? state.access : { emails: [state.user.email], admins: [state.user.email] };
      if (acc.emails.includes(email)) return toast("הכתובת כבר ברשימה", "error");
      await saveAccess({ emails: [...acc.emails, email], admins: acc.admins || [] });
      toast("נוסף ✓ – עכשיו אפשר לשלוח לו/לה את הקישור לאתר", "ok");
    }
  } catch (err) {
    console.error(err);
    toast(err.code === "permission-denied" ? "אין הרשאה לפעולה הזו" : (err.message || "שגיאה"), "error");
  }
});

window.addEventListener("afterprint", () => { document.getElementById("print-root").innerHTML = ""; });
render();
