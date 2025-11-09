// scripts/firebaseconect.js
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js";
import {
  initializeAuth,
  getAuth,
  browserLocalPersistence,
  indexedDBLocalPersistence,
  // si NO usas login por popup/redirect, puedes comentar la siguiente línea y la opción correspondiente
  browserPopupRedirectResolver
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";
import { getFirestore }  from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";
import { getStorage }    from "https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js";
import { getFunctions }  from "https://www.gstatic.com/firebasejs/10.13.0/firebase-functions.js";

// ⚠️ Comprueba estos valores EXACTOS desde la consola de Firebase (Project settings)
const firebaseConfig = {
  apiKey:            "AIzaSyDtINJHsezuK3qnkYu1HPp3g4E6--nfDPE",
  authDomain:        "tuturno-92217.firebaseapp.com",
  projectId:         "tuturno-92217",
  // Lo habitual es appspot.com; verifica en Configuración del proyecto > SDK snippet
  storageBucket:     "tuturno-92217.appspot.com",
  messagingSenderId: "390462795223",
  appId:             "1:390462795223:web:fd8bafafe3fcecc412f92",
  measurementId:     "G-79VQQ13DC1"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// 🔐 Inicializa Auth con persistencias explícitas (evita el bug de redirect)
let auth;
try {
  // algunos navegadores requieren initializeAuth explícito
  auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    // si NO usas popup/redirect, puedes quitar esta línea:
    popupRedirectResolver: browserPopupRedirectResolver
  });
} catch {
  // si ya estaba inicializado, obtén la instancia
  auth = getAuth(app);
}

// Servicios
const db        = getFirestore(app);
const storage   = getStorage(app);
const functions = getFunctions(app, "southamerica-east1");

// ✅ Exporta para que otros módulos puedan importar { auth, db, storage, functions }
export { app, auth, db, storage, functions };


// ✅ Expón en window (nombres que NO colisionan con globals)
window.firebaseConfig = firebaseConfig;
window.app = app;
window.auth = auth;
window.db = db;
window.storage = storage;    // ⛔️ NO usar "Storage"
window.functions = functions; // ⛔️ NO usar "Function"

console.log("[Firebase] projectId:", app.options.projectId);
console.log("[Firebase] apiKey:", app.options.apiKey);
