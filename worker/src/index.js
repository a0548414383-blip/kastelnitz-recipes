// Cloudflare Worker: מקבל צילומי דפי מתכונים, קורא אותם עם Claude ומחזיר מתכונים מסודרים.
// מפתח ה-API של Anthropic שמור כ-secret ב-Worker ולא מגיע לדפדפן.
import Anthropic from "@anthropic-ai/sdk";

const MAX_IMAGES = 10;
const MAX_IMAGE_B64 = 5_000_000;

const RECIPE_SCHEMA = {
  type: "object",
  properties: {
    recipes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          category: { type: "string" },
          tags: { type: "array", items: { type: "string" } },
          servings: { type: "string" },
          prep_time: { type: "string" },
          bake_time: { type: "string" },
          temperature: { type: "string" },
          ingredients: { type: "array", items: { type: "string" } },
          instructions: { type: "array", items: { type: "string" } },
          notes: { type: "string" },
          source: { type: "string" },
          extra_fields: {
            type: "array",
            items: {
              type: "object",
              properties: { label: { type: "string" }, value: { type: "string" } },
              required: ["label", "value"],
              additionalProperties: false
            }
          }
        },
        required: ["title", "category", "tags", "servings", "prep_time", "bake_time", "temperature",
          "ingredients", "instructions", "notes", "source", "extra_fields"],
        additionalProperties: false
      }
    }
  },
  required: ["recipes"],
  additionalProperties: false
};

const SYSTEM = `You transcribe photographed Hebrew recipe pages (printed or handwritten) for a family cookbook.

Rules:
- Transcribe the Hebrew text faithfully and completely. Keep every quantity, unit and step exactly as written; do not invent, translate or "improve" recipes. Fix only obvious character-recognition errors.
- If several images are given, they may be consecutive pages of one recipe or contain several recipes. Return one entry per distinct recipe.
- ingredients: one ingredient per item. If the page groups ingredients (e.g. "לבצק", "לקרם"), add the group name as its own item ending with a colon, e.g. "לבצק:".
- instructions: one step per item, without leading numbers. Group headers also end with a colon.
- category: choose the best match from the existing category list when one fits; otherwise suggest a short new Hebrew category name.
- tags: short Hebrew classifications that are clearly supported by the text (e.g. חלבי, פרווה, בשרי, ללא גלוטן, לשבת, לפסח). Prefer existing tags. Do not guess.
- servings / prep_time / bake_time / temperature / source / notes: copy from the page if present, otherwise empty string.
- extra_fields: any other labelled detail on the page that has no field above (e.g. pan size "תבנית"), as label/value pairs.
- Use an empty array or empty string for anything not on the page.`;

function cors(env, origin) {
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : allowed[0] || "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
}

const json = (data, status, headers) =>
  new Response(JSON.stringify(data), { status, headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });

// בודק שהמשתמש מחובר ושייך למשפחה: מנסה לקרוא את רשימת החברים ב-Firestore עם הטוקן שלו.
// חוקי האבטחה של Firestore מאשרים קריאה רק לבני המשפחה, כך שיש מקור אמת אחד להרשאות.
async function isFamilyMember(idToken, env) {
  if (!idToken || idToken.length > 4096) return false;
  const url = `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/config/access`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
  return res.status === 200 || res.status === 404;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = cors(env, origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

    const url = new URL(request.url);
    if (request.method !== "POST" || url.pathname !== "/ocr") return json({ error: "לא נמצא" }, 404, headers);
    if (!headers["Access-Control-Allow-Origin"] || headers["Access-Control-Allow-Origin"] !== origin) {
      return json({ error: "מקור לא מורשה" }, 403, headers);
    }

    const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!(await isFamilyMember(token, env))) return json({ error: "אין הרשאה – יש להתחבר עם חשבון של בן משפחה" }, 401, headers);

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "בקשה לא תקינה" }, 400, headers);
    }
    const images = Array.isArray(body.images) ? body.images : [];
    if (!images.length || images.length > MAX_IMAGES) return json({ error: `יש לשלוח בין 1 ל-${MAX_IMAGES} תמונות` }, 400, headers);
    if (images.some((b) => typeof b !== "string" || b.length > MAX_IMAGE_B64 || !/^[A-Za-z0-9+/=]+$/.test(b))) {
      return json({ error: "תמונה לא תקינה או גדולה מדי" }, 400, headers);
    }
    const strList = (v) => (Array.isArray(v) ? v.filter((s) => typeof s === "string").slice(0, 200).map((s) => s.slice(0, 60)) : []);
    const categories = strList(body.categories);
    const tags = strList(body.tags);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    try {
      const response = await client.beta.messages.create({
        model: env.MODEL || "claude-opus-5-5",
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: {
          effort: "high",
          format: { type: "json_schema", schema: RECIPE_SCHEMA }
        },
        system: SYSTEM,
        messages: [{
          role: "user",
          content: [
            ...images.map((data) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } })),
            {
              type: "text",
              text: `Existing categories: ${categories.join(", ") || "(none)"}\nExisting tags: ${tags.join(", ") || "(none)"}\n\nTranscribe the recipe(s) in the ${images.length} image(s) above.`
            }
          ]
        }]
      });

      if (response.stop_reason === "refusal") return json({ error: "לא ניתן היה לקרוא את התמונות" }, 422, headers);
      if (response.stop_reason === "max_tokens") return json({ error: "הטקסט ארוך מדי – נסו לשלוח פחות דפים בכל פעם" }, 422, headers);
      const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      const parsed = JSON.parse(text);
      return json({ recipes: parsed.recipes || [] }, 200, headers);
    } catch (err) {
      console.error(err);
      if (err instanceof Anthropic.RateLimitError) return json({ error: "עומס זמני – נסו שוב בעוד דקה" }, 429, headers);
      if (err instanceof Anthropic.APIError) return json({ error: "שגיאה בשירות הקריאה" }, 502, headers);
      return json({ error: "הקריאה נכשלה" }, 500, headers);
    }
  }
};
