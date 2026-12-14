// דף ציבורי לצפייה במתכון ששותף בקישור (ללא התחברות)
import { api } from "./store.js?v=2";
import { BOOK_TITLE, BOOK_SUBTITLE } from "./config.js";
import { esc } from "./util.js";
import { ingredientsHTML, instructionsHTML, metaItems, buildPrintDocument } from "./print.js";

const $app = document.getElementById("app");
const sid = new URLSearchParams(location.search).get("id") || "";

async function main() {
  const r = /^[A-Za-z0-9]{10,40}$/.test(sid) ? await api.getShare(sid).catch(() => null) : null;
  if (!r) {
    $app.innerHTML = `<main class="page"><div class="empty">המתכון לא נמצא או שהשיתוף הופסק.</div></main>`;
    return;
  }
  document.title = `${r.title} – ${BOOK_TITLE} ${BOOK_SUBTITLE}`;
  const meta = metaItems(r);
  const extra = (r.extraFields || []).filter((f) => f.label || f.value);
  $app.innerHTML = `
  <header class="topbar no-print"><span class="brand">${esc(BOOK_TITLE)} <span>${esc(BOOK_SUBTITLE)}</span></span></header>
  <main class="page no-print">
    <article class="recipe">
      <header class="recipe-head">
        ${r.categoryName ? `<div class="kicker">${esc(r.categoryName)}</div>` : ""}
        <h1>${esc(r.title)}</h1>
        ${meta.length ? `<div class="meta">${meta.map((m) => `<span>${esc(m)}</span>`).join("")}</div>` : ""}
        ${(r.tags || []).length ? `<div class="tags">${r.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
      </header>
      ${r.photos?.length ? `<div class="gallery hero">${r.photos.map((p) => `<figure><img src="${esc(p.data)}" alt=""></figure>`).join("")}</div>` : ""}
      <div class="recipe-cols">
        <section class="ing"><h2>מצרכים</h2>${ingredientsHTML(r.ingredients)}</section>
        <section class="ins"><h2>אופן ההכנה</h2>${instructionsHTML(r.instructions)}</section>
      </div>
      ${extra.length ? `<section class="extra">${extra.map((f) => `<div><b>${esc(f.label)}</b><span>${esc(f.value)}</span></div>`).join("")}</section>` : ""}
      ${r.notes ? `<section class="notes"><h2>הערות</h2><p>${esc(r.notes).replace(/\n/g, "<br>")}</p></section>` : ""}
      ${r.source ? `<p class="muted">מקור: ${esc(r.source)}</p>` : ""}
      <div class="form-actions"><button class="btn primary" id="print">הדפסה A5</button></div>
    </article>
  </main>`;
  document.getElementById("print").onclick = () => {
    buildPrintDocument([{ recipe: r, categoryName: r.categoryName, photo: r.photos?.[0]?.data }],
      { fontSize: "normal", photo: true, duplex: false, binding: "none" });
    setTimeout(() => window.print(), 300);
  };
}
main();
