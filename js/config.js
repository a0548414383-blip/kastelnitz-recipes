// הגדרות האתר – יש למלא לפי ההוראות בקובץ README.md
// כל עוד apiKey ריק, האתר עובד ב"מצב הדגמה" (שמירה מקומית בדפדפן בלבד).

export const firebaseConfig = {
  apiKey: "AIzaSyBxEHjlCY_WFyvzSiy7Jn6UKjjo89Dhlmk",
  authDomain: "kastelnitz-recipes.firebaseapp.com",
  projectId: "kastelnitz-recipes",
  storageBucket: "kastelnitz-recipes.firebasestorage.app",
  messagingSenderId: "515987233242",
  appId: "1:515987233242:web:1180c7ca03fd1d7af608e3"
};

// כתובת ה-Worker שקורא את התמונות (למשל https://recipes-ocr.USERNAME.workers.dev)
export const OCR_WORKER_URL = "https://recipes-ocr.a0548414383.workers.dev";

export const BOOK_TITLE = "ספר המתכונים";
export const BOOK_SUBTITLE = "של משפחת קסטלניץ";
