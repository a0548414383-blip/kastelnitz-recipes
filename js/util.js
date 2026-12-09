// כלי עזר משותפים

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

export const newId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(15));
  return Array.from(bytes, (b) => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[b % 62]).join("");
};

export const lines = (text) =>
  String(text || "").split("\n").map((l) => l.trim()).filter(Boolean);

// שורה שמסתיימת בנקודתיים היא כותרת משנה (למשל "לבצק:")
export const isHeader = (line) => /[:：]$/.test(line) && line.length < 60;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}

// מקטין ודוחס תמונה ומחזיר data URL של JPEG.
// maxBytes שומר שהתמונה תיכנס למסמך במסד הנתונים.
export async function compressImage(file, maxDim = 1600, quality = 0.85, maxBytes = 900000) {
  let src;
  try {
    src = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    src = await loadImage(file);
  }
  const w = src.width, h = src.height;
  let dim = maxDim, q = quality, out;
  for (let i = 0; i < 6; i++) {
    const scale = Math.min(1, dim / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    out = canvas.toDataURL("image/jpeg", q);
    if (out.length <= maxBytes) break;
    q = Math.max(0.5, q - 0.1);
    dim = Math.round(dim * 0.85);
  }
  return out;
}

export function toast(msg, kind = "") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add("show"), 10);
  setTimeout(() => { el.classList.remove("show"); setTimeout(() => el.remove(), 300); }, 3200);
}
