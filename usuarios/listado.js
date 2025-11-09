// /scripts/listado.js  (se carga desde usuarios/listado.html con type="module")
import { getApp } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js";
import {
  getFirestore, collection, getDocs, query, orderBy
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";

// Toma la app/db inicializados en firebaseconect.js (exportados y también en window)
let app = window.app;
let db  = window.db;

try {
  if (!app) app = getApp();
  if (!db)  db  = getFirestore(app);
  console.log("[Diag listado] projectId:", app?.options?.projectId, "dbOK:", !!db);
} catch (e) {
  console.error("[Diag listado] No pudo inicializar Firestore:", e);
  // muestra error visible en la página si quieres
}

// Helpers de UI
const $ = (s) => document.querySelector(s);
const tbody = $("#tbodyUsuarios");   // <tbody id="tbodyUsuarios"></tbody> en tu HTML
const inputBuscador = $("#filtroNombreDni");
const selRol = $("#filtroRol");

function renderTabla(rows) {
  if (!tbody) return;
  tbody.innerHTML = rows.map(r => `
    <tr>
      <td>${r.rut}</td>
      <td>${r.nombre}</td>
      <td>${r.correo}</td>
      <td>${r.rol}</td>
      <td>${r.estado}</td>
      <td>—</td>
    </tr>
  `).join("");
}

function normaliza(str) {
  return String(str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

let dataCache = [];

async function cargarUsuarios() {
  if (!db) throw new Error("DB no inicializada");
  // ordena si quieres por apellido o nombres
  const q = query(collection(db, "usuarios")); // puedes agregar orderBy("apellido", "asc")
  const snap = await getDocs(q);

  dataCache = snap.docs.map(d => {
    const u = d.data() || {};
    // email/correo compat: lee ambos
    const correo = u.correo ?? u.email ?? "—";
    const nombre = [u.nombres, u.apellido].filter(Boolean).join(" ") || "—";
    return {
      rut: u.rut ?? "—",
      nombre,
      correo,
      rol: u.rol ?? "—",
      estado: u.estado ?? "—",
    };
  });

  aplicarFiltros();
}

function aplicarFiltros() {
  const rol = selRol?.value || "Todos";
  const term = normaliza(inputBuscador?.value || "");

  const filtrado = dataCache.filter(r => {
    const okRol = rol === "Todos" || r.rol === rol;
    const hay = normaliza(r.nombre).includes(term) ||
                normaliza(r.rut).includes(term) ||
                normaliza(r.correo).includes(term);
    return okRol && (term ? hay : true);
  });

  renderTabla(filtrado);
}

// Eventos de filtro (si existen en tu HTML)
selRol?.addEventListener("change", aplicarFiltros);
inputBuscador?.addEventListener("input", aplicarFiltros);

// Arranque
cargarUsuarios().catch(err => {
  console.error("[Listado] ERROR:", err);
  const alert = document.createElement("div");
  alert.style.color = "red";
  alert.textContent = "No se pudo cargar usuarios: " + (err?.message || err);
  document.body.prepend(alert);
});
