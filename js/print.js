// תצוגת מתכון להדפסה בגודל A5 (כולל דו-צדדי)
import { esc, lines, isHeader } from "./util.js";

export function metaItems(r) {
  return [
    r.servings && `כמות: ${r.servings}`,
    r.prepTime && `הכנה: ${r.prepTime}`,
    r.bakeTime && `אפייה/בישול: ${r.bakeTime}`,
    r.temperature && `חום: ${r.temperature}`
  ].filter(Boolean);
}

export function ingredientsHTML(text) {
  let html = "", open = false;
  for (const l of lines(text)) {
    if (isHeader(l)) {
      if (open) html += "</ul>";
      html += `<h4>${esc(l)}</h4>`;
      open = false;
    } else {
      if (!open) { html += "<ul>"; open = true; }
      html += `<li>${esc(l)}</li>`;
    }
  }
  return html + (open ? "</ul>" : "");
}

export function instructionsHTML(text) {
  let html = "", open = false;
  for (const l of lines(text)) {
    const clean = l.replace(/^\s*\d+[.)]\s*/, "");
    if (isHeader(l)) {
      if (open) html += "</ol>";
      html += `<h4>${esc(l)}</h4>`;
      open = false;
    } else {
      if (!open) { html += "<ol>"; open = true; }
      html += `<li>${esc(clean)}</li>`;
    }
  }
  return html + (open ? "</ol>" : "");
}

export function printableRecipe(r, categoryName, photo) {
  const meta = metaItems(r);
  const extra = (r.extraFields || []).filter((f) => f.label || f.value);
  return `
  <article class="print-recipe">
    <header>
      ${categoryName ? `<div class="p-cat">${esc(categoryName)}</div>` : ""}
      <h1>${esc(r.title)}</h1>
      ${meta.length ? `<div class="p-meta">${meta.map(esc).join(" · ")}</div>` : ""}
    </header>
    ${photo ? `<img class="p-photo" src="${esc(photo)}" alt="">` : ""}
    ${r.ingredients ? `<section class="p-ing"><h3>מצרכים</h3>${ingredientsHTML(r.ingredients)}</section>` : ""}
    ${r.instructions ? `<section class="p-ins"><h3>אופן ההכנה</h3>${instructionsHTML(r.instructions)}</section>` : ""}
    ${extra.length ? `<section class="p-extra">${extra.map((f) => `<p><b>${esc(f.label)}:</b> ${esc(f.value)}</p>`).join("")}</section>` : ""}
    ${r.notes ? `<section class="p-notes"><h3>הערות</h3><p>${esc(r.notes).replace(/\n/g, "<br>")}</p></section>` : ""}
    ${r.source ? `<div class="p-source">מקור: ${esc(r.source)}</div>` : ""}
  </article>`;
}

// מידות עמוד A5 במ"מ (חייב להתאים ל-print.css)
const PAGE_H = 210 - 14 - 14;
const PAGE_W = 148 - 12 - 18;

// שוליים פנימיים (לכריכה) מתחלפים בין צד קדמי לאחורי של הדף.
// Chrome מתייחס לעמוד הראשון כעמוד "ימני".
function pageStyle(binding) {
  const inner = "18mm", outer = "12mm";
  const side = (r, l) => `margin: 14mm ${r} 14mm ${l};`;
  if (binding === "none") return `@page { size: A5; margin: 14mm 15mm; }`;
  const [front, back] = binding === "right" ? [side(inner, outer), side(outer, inner)] : [side(outer, inner), side(inner, outer)];
  return `@page { size: A5; } @page :right { ${front} } @page :left { ${back} }`;
}

// במצב דו-צדדי: כל מתכון יתחיל בצד קדמי של דף, לכן אחרי מתכון באורך אי-זוגי מוסיפים עמוד ריק
export function buildPrintDocument(items, opts) {
  let style = document.getElementById("page-style");
  if (!style) {
    style = document.createElement("style");
    style.id = "page-style";
    document.head.appendChild(style);
  }
  style.textContent = pageStyle(opts.binding);
  const root = document.getElementById("print-root");
  root.className = `font-${opts.fontSize} bind-${opts.binding}`;
  const measure = document.createElement("div");
  measure.className = `print-measure font-${opts.fontSize}`;
  measure.style.width = `${PAGE_W}mm`;
  document.body.appendChild(measure);
  const mmPx = measure.getBoundingClientRect().width / PAGE_W;

  const parts = [];
  items.forEach(({ recipe, categoryName, photo }, i) => {
    const html = printableRecipe(recipe, categoryName, opts.photo ? photo : null);
    parts.push(html);
    if (opts.duplex && i < items.length - 1) {
      measure.innerHTML = html;
      const pages = Math.max(1, Math.ceil(measure.scrollHeight / (PAGE_H * mmPx) - 0.02));
      if (pages % 2 === 1) parts.push('<div class="blank-page">&nbsp;</div>');
    }
  });
  measure.remove();
  root.innerHTML = parts.join("");
  return root;
}
