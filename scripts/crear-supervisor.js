// /scripts/crear-supervisor.js
import { db } from "./firebaseconect.js";
import {
  collection, addDoc, serverTimestamp,
  query, where, getDocs
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";

/* ======================= Toast flotante ======================= */
function showToast(msg, type = "ok", ms = 3500) {
  let host = document.getElementById("tt-toasts");
  if (!host) {
    host = document.createElement("div");
    host.id = "tt-toasts";
    Object.assign(host.style, {
      position: "fixed", top: "16px", right: "16px",
      display: "flex", flexDirection: "column", gap: "8px", zIndex: 9999
    });
    document.body.appendChild(host);
  }
  const t = document.createElement("div");
  t.className = `tt-toast ${type}`;
  t.textContent = msg;
  Object.assign(t.style, {
    opacity: 0, transform: "translateY(-6px)", transition: "opacity .2s, transform .2s",
    padding: ".6rem .8rem", borderRadius: ".6rem",
    border: "1px solid #e5e7eb", background: "#fff",
    boxShadow: "0 6px 22px rgba(17,24,39,.12)", fontWeight: 600
  });
  if (type === "ok") { t.style.borderColor = "#a7f3d0"; t.style.background = "#ecfdf5"; t.style.color = "#065f46"; }
  if (type === "error") { t.style.borderColor = "#fecaca"; t.style.background = "#fee2e2"; t.style.color = "#991b1b"; }
  host.appendChild(t);
  requestAnimationFrame(() => { t.style.opacity = 1; t.style.transform = "translateY(0)"; });
  setTimeout(() => {
    t.style.opacity = 0; t.style.transform = "translateY(-6px)";
    setTimeout(() => t.remove(), 220);
  }, ms);
}
/* ============================================================= */

/* ================== Helpers de validación ===================== */
const normRut = (s) => String(s || "").replace(/[.\s]/g, "").toLowerCase();
const rutQuickValid = (s) => /^[0-9]{7,9}-?[0-9kK]$/.test(normRut(s));
/* ============================================================= */

/* ============== Arranque robusto (enganche del form) ============== */
function initCrearSupervisor() {
  const form = document.getElementById("form-crear");
  if (!form) {
    let tries = 0;
    const t = setInterval(() => {
      const f = document.getElementById("form-crear");
      tries++;
      if (f) {
        clearInterval(t);
        wireForm(f);
      } else if (tries > 10) {
        clearInterval(t);
        console.error("[CrearSupervisor] No se encontró #form-crear tras reintentos");
        showToast("No se encontró el formulario (id=form-crear).", "error");
      }
    }, 100);
    return;
  }
  wireForm(form);
}

function wireForm(form) {
  if (form.dataset.bound === "1") return;
  form.dataset.bound = "1";
  form.addEventListener("submit", onSubmitCrearSupervisor, { passive: false });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initCrearSupervisor);
} else {
  initCrearSupervisor();
}
/* ================================================================== */

/* =================== Handler de creación =================== */
async function onSubmitCrearSupervisor(e) {
  e.preventDefault();

  const nombres   = document.getElementById("nombres")?.value.trim();
  const apellidos = document.getElementById("apellidos")?.value.trim();
  const correo    = document.getElementById("correo")?.value.trim().toLowerCase();
  const estado    = document.getElementById("estado")?.value || "activo";
  const pass      = document.getElementById("pass")?.value || "";
  const rutIn     = document.getElementById("rut")?.value.trim();

  // Validaciones mínimas
  if (!nombres || !apellidos || !correo || !rutIn) {
    showToast("Completa todos los campos.", "error");
    return;
  }
  if (!rutQuickValid(rutIn)) {
    showToast("RUT no válido (usa 12.345.678-5 con o sin puntos/guion).", "error");
    return;
  }
  if (pass.length < 6) {
    showToast("La contraseña debe tener al menos 6 caracteres.", "error");
    return;
  }

  // Chequeo de duplicados por RUT (tal como lo guarda tu app móvil)
  try {
    const qDup = query(collection(db, "supervisor"), where("rut", "==", rutIn));
    const dupSnap = await getDocs(qDup);
    if (!dupSnap.empty) {
      showToast("Ese RUT ya existe en la tabla usuarios.", "error");
      return;
    }
  } catch (e) {
    // Si las reglas bloquean el where, no frenamos la creación; sólo avisamos por consola.
    console.warn("[CrearSupervisor] No se pudo verificar duplicados (reglas):", e);
  }

  // Payload a Firestore (rol fijo: supervisor)
  const payload = {
    nombres,
    apellidos,
    correo,
    estado,
    rut: rutIn,
    rol: "supervisor",
    fechaCreacion: serverTimestamp(),
    // ⚠️ Guardar la contraseña en texto plano NO es recomendado.
    // La incluyo porque lo solicitaste para login móvil inmediato.
    // Si luego migras a Auth + Functions, elimina esta línea.
    password: pass,
  };

  try {
    await addDoc(collection(db, "usuarios"), payload);
    showToast("Supervisor creado correctamente.", "ok");
    document.getElementById("form-crear").reset();
  } catch (err) {
    console.error("[CrearSupervisor] Error addDoc:", err);
    if (err?.code === "permission-denied") {
      showToast("Sin permisos para escribir en /usuarios (permission-denied). Reglas/claims.", "error");
    } else {
      showToast(`Error al guardar: ${err.message || err}`, "error");
    }
  }
}
/* ========================================================= */
