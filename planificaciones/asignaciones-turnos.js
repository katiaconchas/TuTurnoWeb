// asignaciones-turnos.js  (ES Module)  — listo para copiar/pegar
import { db, auth } from '/scripts/firebaseconect.js';
import {
  collection, getDocs, query, orderBy,
  doc, setDoc, serverTimestamp, Timestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";

/* ---------- DOM refs ---------- */
const $  = (s, p=document) => p.querySelector(s);
const $$ = (s, p=document) => [...p.querySelectorAll(s)];

const filtro           = $('#filtro');
const btnBuscarTrab    = $('#btnBuscarTrab');
const selTrabajador    = $('#selTrabajador');

const fechaInput       = $('#fechaInput');
const btnAddFecha      = $('#btnAddFecha');

const desdeInput       = $('#desdeInput');
const hastaInput       = $('#hastaInput');
const btnGenerarRango  = $('#btnGenerarRango');

const listaFechas      = $('#listaFechas');

const btnGuardar       = $('#btnGuardar');
const btnLimpiar       = $('#btnLimpiar');
const msg              = $('#msg');

/* asegurar estilo del botón Buscar (pequeño, como Guardar) */
if (btnBuscarTrab) btnBuscarTrab.className = 'btn btn-primary btn-sm';

/* ---------- Estado ---------- */
let usuarios = [];           // [{id, nombre, rut, ...}]
let fechasSet = new Set();   // YYYY-MM-DD

/* ---------- Utils ---------- */
const toISO  = d => d.toISOString().slice(0,10);
const parseISO = s => { const [y,m,d]=s.split('-').map(Number); return new Date(y,m-1,d); };
const fmtFechaLarga = s => parseISO(s).toLocaleDateString('es-CL',{weekday:'long',day:'2-digit',month:'long',year:'numeric'});
const atMidnightLocalTs = s => Timestamp.fromDate(new Date(s + 'T00:00:00'));
const normRut = (s='') => (s+'').replace(/[.\-]/g,'').trim().toUpperCase();

/* ---------- UI Fechas ---------- */
function rowFechaTemplate(fechaISO) {
  return `
    <div class="row-fecha" data-fecha="${fechaISO}">
      <div><strong>${fmtFechaLarga(fechaISO)}</strong></div>
      <input type="time" class="in-entrada" value="08:00"/>
      <input type="time" class="in-salida"  value="17:00"/>
      <input type="time" class="in-colacion-inicio" value="13:00"/>
      <input type="number" class="in-colacion-min" value="60" min="0" step="5" />
      <button type="button" class="btn-del">✕</button>
    </div>
  `;
}

function renderListaFechas() {
  const arr = Array.from(fechasSet).sort();
  const head = $('.head', listaFechas);
  const rowsHtml = arr.map(rowFechaTemplate).join('');
  listaFechas.innerHTML = head ? head.outerHTML + rowsHtml : rowsHtml;

  $$('.btn-del', listaFechas).forEach(btn => {
    btn.addEventListener('click', () => {
      const row = btn.closest('.row-fecha');
      fechasSet.delete(row.dataset.fecha);
      renderListaFechas();
    });
  });
}

/* ---------- Usuarios (según tu colección/campos) ---------- */
async function loadUsuarios() {
  // Ordenamos por 'nombres' (si falta en algún doc, Firestore igual responde)
  let snap;
  try {
    snap = await getDocs(query(collection(db, 'usuarios'), orderBy('nombres')));
  } catch {
    // Si hubiese problema de índice, cargamos sin orderBy
    snap = await getDocs(collection(db, 'usuarios'));
  }

  usuarios = snap.docs.map(d => {
    const u = d.data();
    const nombreComp = `${u.nombres ?? ''} ${u.apellido ?? ''}`.trim() || '(sin nombre)';
    return {
      id: d.id,
      nombre: nombreComp,
      rut: u.rut ?? '',      // <-- exactamente como está en tu BD
      correo: u.correo ?? '',
      uid: u.uid ?? ''
    };
  });

  // Debug opcional
  console.log('[TURNOS] usuarios cargados:', usuarios.length, usuarios.slice(0,3));
  pintarUsuarios(usuarios);
}

function pintarUsuarios(lista) {
  selTrabajador.innerHTML = '';
  for (const u of lista) {
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = `${u.nombre} — ${u.rut}`;
    selTrabajador.appendChild(opt);
  }
  // alto dinámico (2 a 8 filas visibles)
  selTrabajador.size = Math.max(2, Math.min(selTrabajador.options.length, 8));
}

async function ensureUsuariosLoaded() {
  if (usuarios && usuarios.length) return;
  await loadUsuarios();
}

/* ---------- Buscar por nombre o RUT ---------- */
function filtrarUsuarios(term) {
  const t = (term || '').toLowerCase().trim();
  const tNorm = normRut(term);

  if (!t) { pintarUsuarios([]); msg.textContent = ''; return; }

  // 1) Coincidencia exacta por RUT, si existe
  let exact = usuarios.filter(u => normRut(u.rut ?? '') === tNorm);

  // 2) Si no hay exacto, usamos "contiene" por RUT o por nombre
  const lista = exact.length ? exact : usuarios.filter(u => {
    const nombre = (u.nombre ?? '').toLowerCase();
    const rn = normRut(u.rut ?? '');
    return nombre.includes(t) || rn.includes(tNorm);
  });

  pintarUsuarios(lista);

  if (lista.length >= 1) {
    selTrabajador.value = lista[0].id;   // autoselecciona la primera coincidencia
    msg.textContent = '';
  } else {
    msg.textContent = 'No se encontró un trabajador con ese criterio.';
  }
}


/* ---------- Eventos buscador ---------- */
filtro.addEventListener('keydown', e => { if (e.key === 'Enter') btnBuscarTrab.click(); });
filtro.addEventListener('input', () => { msg.textContent=''; filtrarUsuarios(filtro.value); });
btnBuscarTrab.addEventListener('click', async () => {
  msg.textContent = '';
  await ensureUsuariosLoaded();
  filtrarUsuarios(filtro.value);
});

/* ---------- Eventos fechas ---------- */
btnAddFecha.addEventListener('click', () => {
  const s = fechaInput.value;
  if (!s) return alert('Selecciona una fecha.');
  fechasSet.add(s);
  renderListaFechas();
  fechaInput.value = '';
});

btnGenerarRango.addEventListener('click', () => {
  const a = desdeInput.value, b = hastaInput.value;
  if (!a || !b) return alert('Completa el rango (desde y hasta).');
  let d = parseISO(a), end = parseISO(b);
  if (d > end) [d, end] = [end, d];
  while (d <= end) {
    fechasSet.add(toISO(d));
    d.setDate(d.getDate() + 1);
  }
  renderListaFechas();
});

/* ---------- Guardar ---------- */
btnGuardar.addEventListener('click', async () => {
  msg.textContent = '';
  const userId = selTrabajador.value;
  if (!userId) return alert('Selecciona un trabajador.');
  if (fechasSet.size === 0) return alert('Agrega al menos una fecha.');

  const rows = $$('.row-fecha', listaFechas);
  const batch = writeBatch(db);
  const now = serverTimestamp();
  const creador = (auth.currentUser && auth.currentUser.uid) || null;

  for (const r of rows) {
    const fechaISO = r.dataset.fecha;
    const entrada  = $('.in-entrada', r).value;
    const salida   = $('.in-salida', r).value;
    const colIni   = $('.in-colacion-inicio', r).value;
    const colMin   = parseInt($('.in-colacion-min', r).value || '0', 10);
    if (!entrada || !salida) { alert(`Completa entrada/salida para ${fechaISO}`); return; }

    const id = `${userId}_${fechaISO}`;
    const ref = doc(collection(db, 'turnos_diarios'), id);
    batch.set(ref, {
      usuarioId: userId,
      fecha: fechaISO,
      fechaTs: atMidnightLocalTs(fechaISO),
      entrada, salida,
      colacion_inicio: colIni || null,
      colacion_minutos: isNaN(colMin) ? 0 : colMin,
      estado: 'asignado',
      creadoPor: creador,
      updatedAt: now,
      createdAt: now
    }, { merge: true });
  }

  try {
    btnGuardar.disabled = true;
    await batch.commit();
    msg.style.color = 'green';
    msg.textContent = `Turnos guardados correctamente (${fechasSet.size} día/s).`;
  } catch (e) {
    console.error(e);
    msg.style.color = 'crimson';
    msg.textContent = 'Error al guardar turnos. Revisa la consola.';
  } finally {
    btnGuardar.disabled = false;
  }
});

/* ---------- Limpiar ---------- */
btnLimpiar.addEventListener('click', () => {
  fechasSet.clear();
  renderListaFechas();
  msg.textContent = '';
});

/* ---------- Init ---------- */
loadUsuarios().catch(err => {
  console.error('Error cargando usuarios:', err);
  msg.style.color = 'crimson';
  msg.textContent = 'No se pudieron cargar los usuarios. Revisa permisos o conexión.';
});
