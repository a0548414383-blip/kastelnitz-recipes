# ספר המתכונים של משפחת קסטלניץ

אתר לניהול מתכוני המשפחה:

- **סריקת דפים** – מצלמים דף מתכון, והמערכת קוראת את הטקסט בעברית מלאה (Claude), מפרידה בין מתכונים ומציעה סוג וסיווגים.
- **עריכה ומחיקה** – כל שדה במתכון ניתן לעריכה, ואפשר להוסיף "שדות נוספים" חופשיים (תבנית, הקפאה וכו') ולמחוק אותם.
- **סוגים וסיווגים** – ניהול סוגים (קטגוריות) עם שם, צבע וסדר, וסיווגים (תגיות) עם שינוי שם ומחיקה גורפת.
- **הדפסה על A5** – גם דו-צדדי: כל מתכון מתחיל בדף חדש, ושוליים רחבים יותר בצד הכריכה.
- **שיתוף** – קישור צפייה למתכון (כולל תמונות) שאפשר לשלוח בוואטסאפ, בלי צורך בחשבון.
- **תמונות מהעוגות** – גלריית תמונות לכל מתכון, ובחירת תמונה ראשית.
- **כניסה עם Google** – רק כתובות שמנהל הספר הוסיף לרשימת "בני משפחה" יכולות להיכנס.

כל עוד לא הוגדר Firebase, האתר פועל ב**מצב הדגמה** (הנתונים נשמרים רק בדפדפן).

---

## הקמה (פעם אחת, כ-20 דקות)

### 1. Firebase – כניסה ומסד נתונים (חינם)

1. נכנסים ל-<https://console.firebase.google.com> ← **Add project** ← שם למשל `kastelnitz-recipes` (אפשר לוותר על Analytics).
2. **Build ← Authentication ← Get started ← Sign-in method ← Google ← Enable** ← שמירה.
3. באותו מסך: **Settings ← Authorized domains ← Add domain** ← `a0548414383-blip.github.io`
4. **Build ← Firestore Database ← Create database** ← מיקום `eur3 (europe-west)` ← **Start in production mode**.
5. בלשונית **Rules** של Firestore: מדביקים את כל התוכן של הקובץ [`firestore.rules`](firestore.rules),
   מחליפים את `ADMIN_EMAIL` בכתובת ה-Gmail שלכם (אותיות קטנות) ← **Publish**.
6. **Project settings (גלגל השיניים) ← General ← Your apps ← `</>` (Web)** ← רושמים אפליקציה ← מעתיקים את `firebaseConfig`.
7. פותחים את [`js/config.js`](js/config.js) ומדביקים את הערכים בתוך `firebaseConfig`.

> הערכים ב-`firebaseConfig` אינם סודיים – האבטחה נעשית ע"י חוקי Firestore, שמאפשרים גישה רק לבני המשפחה.

### 2. מפתח לקריאת התמונות (Anthropic)

1. נכנסים ל-<https://console.anthropic.com> ← **API Keys ← Create Key**. שומרים את המפתח בצד (לא להכניס אותו לקוד!).
2. מוסיפים קרדיט בחשבון (Billing). קריאת דף מתכון עולה סנטים בודדים.

### 3. Cloudflare Worker – השירות שקורא את התמונות (חינם)

המפתח של Anthropic נשמר רק כאן, ולא מגיע לדפדפן. ה-Worker מוודא שהמבקש הוא בן משפחה מחובר.

```bash
cd worker
npm install
npx wrangler login
```

עורכים את [`worker/wrangler.toml`](worker/wrangler.toml): ממלאים את `FIREBASE_PROJECT_ID` (מזהה הפרויקט מ-Firebase).

```bash
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler deploy
```

בסוף מתקבלת כתובת כמו `https://recipes-ocr.XXXX.workers.dev` – מדביקים אותה ב-`OCR_WORKER_URL` בקובץ `js/config.js`.

### 4. העלאה לאתר

שומרים את השינויים ב-`js/config.js` ומעלים ל-GitHub (`git commit` + `git push`). האתר מתעדכן תוך דקה ב:
<https://a0548414383-blip.github.io/kastelnitz-recipes/>

### 5. כניסה ראשונה

נכנסים עם חשבון המנהל ← **בני משפחה** ← **שמירת הרשימה** ← מוסיפים את כתובות ה-Gmail של בני המשפחה.

---

## אבטחה

- רק כתובות ברשימת "בני משפחה" (ב-Firestore) יכולות לקרוא ולכתוב; רק מנהלים יכולים לשנות את הרשימה.
- מנהל-העל מוגדר בחוקי Firestore עצמם (לא בקוד הציבורי).
- המתכונים המשותפים נגישים רק למי שיש לו את הקישור האקראי; אי אפשר לקבל רשימה שלהם. "הפסקת שיתוף" מוחקת את העותק הציבורי.
- מפתח Anthropic נמצא רק ב-Worker כ-secret. ה-Worker מקבל בקשות רק מכתובת האתר ורק עם טוקן של בן משפחה.
- כל הטקסט מוצג אחרי escape (הגנה מ-XSS), ויש Content-Security-Policy.

## מבנה הקוד

| קובץ | תפקיד |
|---|---|
| `index.html`, `js/app.js` | האפליקציה הראשית |
| `share.html`, `js/share.js` | דף צפייה ציבורי במתכון משותף |
| `js/store.js` | גישה לנתונים (Firebase או מצב הדגמה) |
| `js/print.js` | עימוד להדפסת A5 |
| `css/style.css` | עיצוב, כולל סגנון ההדפסה |
| `firestore.rules` | חוקי האבטחה |
| `worker/` | שירות קריאת התמונות (Cloudflare Worker + Claude) |

## טיפים להדפסה

בחלון ההדפסה: גודל נייר **A5**, לבטל "כותרות עליונות ותחתונות", ולדו-צדדי – **היפוך בצד הארוך**.
אם המדפסת לא תומכת ב-A5, בוחרים A4 + "התאמה לגודל הדף", או מדפיסים 2 עמודים בדף A4 וחותכים.
