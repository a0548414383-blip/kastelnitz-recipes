// שכבת הנתונים: Firebase (Auth + Firestore) או מצב הדגמה מקומי.
import { firebaseConfig } from "./config.js";
import { newId } from "./util.js";

export const DEMO = !firebaseConfig.apiKey;

const FB = "https://www.gstatic.com/firebasejs/10.12.2";
const SHARE_FIELDS = ["title", "tags", "servings", "prepTime", "bakeTime", "temperature",
  "ingredients", "instructions", "notes", "source", "extraFields"];
const MAX_SHARED_PHOTOS = 8;

function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}

// ---------------------------------------------------------------- Firebase
async function firebaseBackend() {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`${FB}/firebase-app.js`),
    import(`${FB}/firebase-auth.js`),
    import(`${FB}/firebase-firestore-lite.js`)
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  const { collection, doc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, writeBatch } = F;

  // Firestore Lite עובד רק בבקשות REST, כי סינון אינטרנט (כמו נטפרי) חוסם את ערוץ העדכונים החיים.
  // במקום האזנה חיה: טוענים מחדש אחרי כל שינוי, כשחוזרים לחלון, ופעם בדקה.
  const watchers = { recipes: new Set(), categories: new Set() };
  const refresh = async (name) => {
    if (!watchers[name].size) return;
    const s = await getDocs(collection(db, name));
    const list = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    watchers[name].forEach((cb) => cb(list));
  };
  const watch = (name) => (cb) => {
    watchers[name].add(cb);
    refresh(name).catch(console.error);
    return () => watchers[name].delete(cb);
  };
  const refreshAll = () => Object.keys(watchers).forEach((n) => refresh(n).catch(console.error));
  setInterval(refreshAll, 60000);
  window.addEventListener("focus", refreshAll);

  const deleteAll = async (colRef) => {
    const snap = await getDocs(colRef);
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  };

  return {
    onAuth: (cb) => A.onAuthStateChanged(auth, (u) => cb(u && { uid: u.uid, email: (u.email || "").toLowerCase(), name: u.displayName, photo: u.photoURL })),
    signIn: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
    signOut: () => A.signOut(auth),
    idToken: () => auth.currentUser?.getIdToken(),

    // מחזיר null אם אין הרשאה; אחרת את רשימת החברים (או {} אם עדיין לא הוגדרה)
    async getAccess() {
      try {
        const snap = await getDoc(doc(db, "config", "access"));
        return snap.exists() ? snap.data() : {};
      } catch (e) {
        if (e.code === "permission-denied") return null;
        throw e;
      }
    },
    setAccess: (data) => setDoc(doc(db, "config", "access"), data),

    watchRecipes: watch("recipes"),
    watchCategories: watch("categories"),

    async saveRecipe(r) {
      const id = r.id || newId();
      const data = { ...r };
      delete data.id;
      await setDoc(doc(db, "recipes", id), data);
      await refresh("recipes");
      return id;
    },
    async updateRecipe(id, fields) {
      await updateDoc(doc(db, "recipes", id), fields);
      await refresh("recipes");
    },
    async deleteRecipe(r) {
      await deleteAll(collection(db, "recipes", r.id, "photos"));
      if (r.shareId) await this.unshare(r.shareId);
      await deleteDoc(doc(db, "recipes", r.id));
      await refresh("recipes");
    },

    async saveCategory(c) {
      const id = c.id || newId();
      const data = { ...c };
      delete data.id;
      await setDoc(doc(db, "categories", id), data);
      await refresh("categories");
      return id;
    },
    async deleteCategory(id) {
      await deleteDoc(doc(db, "categories", id));
      await refresh("categories");
    },
    async batchUpdateRecipes(updates) {
      for (let i = 0; i < updates.length; i += 400) {
        const b = writeBatch(db);
        updates.slice(i, i + 400).forEach(([id, f]) => b.update(doc(db, "recipes", id), f));
        await b.commit();
      }
      await refresh("recipes");
    },

    async listPhotos(recipeId) {
      const s = await getDocs(collection(db, "recipes", recipeId, "photos"));
      return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.createdAt - b.createdAt);
    },
    async addPhoto(recipeId, data, kind) {
      const id = newId();
      await setDoc(doc(db, "recipes", recipeId, "photos", id), { data, kind, createdAt: Date.now() });
      return id;
    },
    deletePhoto: (recipeId, photoId) => deleteDoc(doc(db, "recipes", recipeId, "photos", photoId)),

    async share(recipe, categoryName, photos) {
      const sid = recipe.shareId || newId();
      await setDoc(doc(db, "shares", sid), { ...pick(recipe, SHARE_FIELDS), categoryName, updatedAt: Date.now() });
      const col = collection(db, "shares", sid, "photos");
      await deleteAll(col);
      const cakes = photos.filter((p) => p.kind === "cake").slice(0, MAX_SHARED_PHOTOS);
      await Promise.all(cakes.map((p, i) => setDoc(doc(col, newId()), { data: p.data, order: i })));
      return sid;
    },
    async unshare(sid) {
      await deleteAll(collection(db, "shares", sid, "photos"));
      await deleteDoc(doc(db, "shares", sid));
    },
    async getShare(sid) {
      const s = await getDoc(doc(db, "shares", sid));
      if (!s.exists()) return null;
      const p = await getDocs(collection(db, "shares", sid, "photos"));
      return { ...s.data(), photos: p.docs.map((d) => d.data()).sort((a, b) => a.order - b.order) };
    }
  };
}

// ---------------------------------------------------------------- הדגמה
function demoBackend() {
  const KEY = "kbook-demo";
  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
  };
  let s = load() || { recipes: {}, categories: {}, photos: {}, shares: {}, access: null, user: null };
  const listeners = { recipes: [], categories: [], auth: [] };
  const persist = () => {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* מקום מלא */ }
  };
  const emit = (kind) => {
    persist();
    const list = Object.entries(s[kind]).map(([id, v]) => ({ id, ...v }));
    listeners[kind].forEach((cb) => cb(list));
  };
  const watch = (kind) => (cb) => {
    listeners[kind].push(cb);
    setTimeout(() => cb(Object.entries(s[kind]).map(([id, v]) => ({ id, ...v }))), 0);
    return () => { listeners[kind] = listeners[kind].filter((x) => x !== cb); };
  };
  const demoUser = { uid: "demo", email: "demo@example.com", name: "משתמש הדגמה" };

  if (!Object.keys(s.categories).length) {
    ["עוגות", "עוגיות", "לחמים ומאפים", "קינוחים", "מנות עיקריות", "סלטים"].forEach((name, i) => {
      s.categories[newId()] = { name, order: i, color: "" };
    });
    persist();
  }

  return {
    onAuth(cb) { listeners.auth.push(cb); setTimeout(() => cb(s.user), 0); },
    async signIn() { s.user = demoUser; persist(); listeners.auth.forEach((cb) => cb(s.user)); },
    async signOut() { s.user = null; persist(); listeners.auth.forEach((cb) => cb(null)); },
    idToken: async () => "demo",
    getAccess: async () => s.access || {},
    async setAccess(data) { s.access = data; persist(); },

    watchRecipes: watch("recipes"),
    watchCategories: watch("categories"),
    async saveRecipe(r) {
      const id = r.id || newId();
      const data = { ...r }; delete data.id;
      s.recipes[id] = data; emit("recipes"); return id;
    },
    async updateRecipe(id, fields) { Object.assign(s.recipes[id], fields); emit("recipes"); },
    async deleteRecipe(r) {
      delete s.photos[r.id];
      if (r.shareId) delete s.shares[r.shareId];
      delete s.recipes[r.id]; emit("recipes");
    },
    async saveCategory(c) {
      const id = c.id || newId();
      const data = { ...c }; delete data.id;
      s.categories[id] = data; emit("categories"); return id;
    },
    async deleteCategory(id) { delete s.categories[id]; emit("categories"); },
    async batchUpdateRecipes(updates) {
      updates.forEach(([id, f]) => Object.assign(s.recipes[id], f));
      emit("recipes");
    },
    async listPhotos(rid) {
      return Object.entries(s.photos[rid] || {}).map(([id, v]) => ({ id, ...v })).sort((a, b) => a.createdAt - b.createdAt);
    },
    async addPhoto(rid, data, kind) {
      const id = newId();
      (s.photos[rid] ||= {})[id] = { data, kind, createdAt: Date.now() };
      persist(); return id;
    },
    async deletePhoto(rid, pid) { delete s.photos[rid]?.[pid]; persist(); },
    async share(recipe, categoryName, photos) {
      const sid = recipe.shareId || newId();
      s.shares[sid] = {
        ...pick(recipe, SHARE_FIELDS), categoryName, updatedAt: Date.now(),
        photos: photos.filter((p) => p.kind === "cake").slice(0, MAX_SHARED_PHOTOS).map((p, i) => ({ data: p.data, order: i }))
      };
      persist(); return sid;
    },
    async unshare(sid) { delete s.shares[sid]; persist(); },
    getShare: async (sid) => s.shares[sid] || null
  };
}

export const api = DEMO ? demoBackend() : await firebaseBackend();
