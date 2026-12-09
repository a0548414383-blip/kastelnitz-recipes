// הגדרות האתר – יש למלא לפי ההוראות בקובץ README.md
// כל עוד apiKey ריק, האתר עובד ב"מצב הדגמה" (שמירה מקומית בדפדפן בלבד).

export const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

// כתובת ה-Worker שקורא את התמונות (למשל https://recipes-ocr.USERNAME.workers.dev)
export const OCR_WORKER_URL = "";

export const BOOK_TITLE = "ספר המתכונים";
export const BOOK_SUBTITLE = "של משפחת קסטלניץ";
