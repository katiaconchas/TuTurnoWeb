// ../scripts/crear-trabajador.js
import { functions } from "../scripts/firebaseconect.js";
import { httpsCallable } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-functions.js";


// Asegura que el DOM esté listo antes de buscar elementos
if (document.readyState === 'loading') {
  await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
}

/* ------------ DOM base ------------ */
const form   = document.getElementById("form-crear");
const msgEl  = document.getElementById("msg");
const btn    = document.getElementById("btn-crear");

const iNom   = document.getElementById("nombres");
const iApe   = document.getElementById("apellidos");
const iMail  = document.getElementById("correo");
const iEstado= document.getElementById("estado");
const iPass  = document.getElementById("pass");
const iRut   = document.getElementById("rut");

/* ------------ Geocerca UI ------------ */
const cbGeo  = document.getElementById("geo-enable");
const boxGeo = document.getElementById("geo-box");
const iLat   = document.getElementById("geo-lat");
const iLng   = document.getElementById("geo-lng");
const iRad   = document.getElementById("geo-radius");
const btnMy  = document.getElementById("geo-use-my-pos");
const lblPrec= document.getElementById("geo-prec");

// Toggle del bloque
function syncGeoUI() {
  if (!cbGeo || !boxGeo) return;
  boxGeo.style.display = cbGeo.checked ? 'block' : 'none';
}
cbGeo?.addEventListener('change', syncGeoUI);
syncGeoUI(); // <-- asegúrate de que se muestre si ya viene tildado

// Usar mi ubicación
btnMy?.addEventListener("click", () => {
  if (!navigator.geolocation) {
    lblPrec.textContent = "Tu navegador no soporta geolocalización.";
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      iLat.value = (+latitude).toFixed(6);
      iLng.value = (+longitude).toFixed(6);
      lblPrec.textContent = `Precisión ≈ ${Math.round(accuracy)} m`;
    },
    (err) => {
      lblPrec.textContent = `No se pudo obtener ubicación (${err.code}).`;
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
  );
});

// Construye geocerca (o null) —> ESTRUCTURA QUE ESPERA index.ts
function getGeoPayload() {
  if (!cbGeo?.checked) return null;

  const lat = Number(iLat.value);
  const lng = Number(iLng.value);
  const r   = Number(iRad.value);

  if (!isFinite(lat) || !isFinite(lng) || !isFinite(r) || r <= 0) {
    throw new Error("Completa latitud, longitud y un radio (>0).");
  }

  return {
    enabled: true,                 // << IMPORTANTE
    tipo: "circle",
    center: { lat, lng },          // << IMPORTANTE
    radius_m: r,                   // << IMPORTANTE
    tolerancia_m: 30,
    activa: true
  };
}

/* ------------ Helpers ------------ */
const strip   = (s)=> (s??"").toString().trim();
const normRut = (s)=> strip(s).replace(/[.\-]/g, "").toLowerCase();

function setBusy(b) {
  btn.disabled = b;
  btn.style.opacity = b ? 0.7 : 1;
}

function showMsg(text, ok=false) {
  if (!msgEl) return;
  msgEl.hidden = false;
  msgEl.textContent = text;
  msgEl.style.color = ok ? "#065f46" : "#b91c1c";
}

/* ------------ Submit ------------ */
form?.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  msgEl.hidden = true;

  const correo = strip(iMail.value);
  const pass   = strip(iPass.value);

  if (!correo || !pass) {
    showMsg("Correo y contraseña son obligatorios."); return;
  }
  if (pass.length < 6) {
    showMsg("La contraseña debe tener al menos 6 caracteres."); return;
  }

  let geocerca = null;
  try {
    geocerca = getGeoPayload(); // puede lanzar error de validación
  } catch (e) {
    showMsg(e.message || String(e));
    return;
  }

  const payload = {
    nombres : strip(iNom.value),
    apellido: strip(iApe.value),
    correo  : correo,
    password: pass,
    rut     : normRut(iRut.value),
    estado  : strip(iEstado.value) || "activo",
    // Solo enviamos geocerca si existe; tu index.ts chequea geocerca?.enabled
    geocerca: geocerca || null
  };

  setBusy(true);
  try {
    const crearUsuarioTrabajador = httpsCallable(functions, "crearUsuarioTrabajador");
    const res = await crearUsuarioTrabajador(payload);

    form.reset();
    boxGeo.style.display = "none";
    showMsg(`Trabajador creado con éxito (uid: ${res?.data?.uid || "—"})`, true);
  } catch (e) {
    console.error(e);
    const code = e?.code || "error";
    const message = e?.message || e?.data || "No se pudo crear el trabajador.";
    showMsg(`${code}: ${message}`);
  } finally {
    setBusy(false);
  }
});
