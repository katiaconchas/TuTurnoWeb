// marcas-turnos.js — tabla compacta + botón por fila + drawer + exportar

import { auth, db } from "../scripts/firebaseconect.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";
import {
  collection, query, where, orderBy, getDocs, getDoc, doc, Timestamp
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";

/* ====================== Utils ====================== */
async function safeGetDocs(label, refOrQuery) {
  try { return await getDocs(refOrQuery); }
  catch (e) { console.error(`[FIRESTORE] ${label} ->`, e); throw e; }
}

const normRut = (s)=> String(s||"").replace(/[.\-]/g,"").toLowerCase();
const strip    = (s)=> (s??"").toString().replace(/^"+|"+$/g,"").trim();
const toYmd    = (d)=> `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const toYmdId  = (d)=> `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,"0")}${String(d.getDate()).padStart(2,"0")}`;
const fmtTime  = (ts)=> ts ? new Intl.DateTimeFormat(undefined,{ timeStyle:"short" }).format(ts.toDate ? ts.toDate() : ts) : "—";

function toMs(ts) {
  if (!ts) return null;
  if (typeof ts === "number") return ts;
  if (typeof ts.toDate === "function") return ts.toDate().getTime();
  if (ts instanceof Date) return ts.getTime();
  return null;
}
function fmtDur(ms) {
  if (ms == null || !isFinite(ms) || ms <= 0) return "—";
  const totalMin = Math.round(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}`;
}

function dayRange(fechaStr){
  const s=new Date(fechaStr+'T00:00:00');
  const e=new Date(fechaStr+'T23:59:59.999');
  return {start:s,end:e};
}

/* ====================== DOM ====================== */
const tbody  = document.getElementById("tbody-marcajes");
const fRut   = document.getElementById("f-rut");
const fFecha = document.getElementById("f-fecha");
const btnGo  = document.getElementById("btn-cargar");
const btnXl  = document.getElementById("btn-excel");
const btnPdf = document.getElementById("btn-pdf");

/* Drawer */
const drawer      = document.getElementById('tt-drawer');
const drawerBody  = document.getElementById('tt-drawer-body');
const drawerClose = document.getElementById('tt-drawer-close');

function openDrawer(html){ drawerBody.innerHTML = html||''; drawer.classList.remove('hidden'); drawer.setAttribute('aria-hidden','false'); }
function closeDrawer(){ drawer.classList.add('hidden'); drawer.setAttribute('aria-hidden','true'); }
drawerClose?.addEventListener('click', closeDrawer);

/* ====================== Estado ====================== */
let lastRows = [];
let indexRutUid = new Map();

/* ====================== Coordenadas ====================== */
function normUbicacion(u){
  if (!u) return null;
  if (typeof u.latitude==='number' && typeof u.longitude==='number') return {lat:u.latitude,lng:u.longitude};
  if (typeof u==='object'){
    const lat = (typeof u.lat==='number')?u.lat:(typeof u.latitude==='number')?u.latitude:null;
    const lng = (typeof u.lng==='number')?u.lng:(typeof u.lon==='number')?u.lon:(typeof u.longitude==='number')?u.longitude:null;
    if (lat!=null && lng!=null) return {lat,lng};
  }
  if (typeof u==='string'){
    const m = u.replace(/[^\d\.\,\-\s]/g,'').split(',').map(x=>parseFloat(x.trim()));
    if (m.length===2 && !Number.isNaN(m[0]) && !Number.isNaN(m[1])) return {lat:m[0],lng:m[1]};
  }
  return null;
}
function fmtCoord(u, prec){
  if (!u) return '—';
  const p = (prec!=null)?` ±${Math.round(prec)}m`:'';
  return `${u.lat.toFixed(6)}, ${u.lng.toFixed(6)}${p}`;
}

function findClosestMarcaje(marcajes, targetTs, tipo){
  if (!targetTs) return null;
  const t = targetTs.toDate ? targetTs.toDate() : targetTs;
  let best=null, diffMin=Infinity;
  for (const m of marcajes){
    if (tipo && m.tipo!==tipo) continue;
    if (!m.creadoEn) continue;
    const mt = m.creadoEn.toDate ? m.creadoEn.toDate() : m.creadoEn;
    const d = Math.abs(mt - t);
    if (d < diffMin){ diffMin=d; best=m; }
  }
  return (best && diffMin <= 6*60*60*1000) ? best : null; // 6h
}

/* ====================== Cargas Firestore ====================== */
async function cargarUsuariosIndex(){
  indexRutUid.clear();
  const snap = await getDocs(query(collection(db,"usuarios")));
  snap.forEach(d=>{
    const u=d.data()||{};
    const nombre=[u.nombres,u.apellido||u.apellidos].filter(Boolean).join(" ").trim();
    const rut=strip(u.rut)||"";
    indexRutUid.set(normRut(rut), { uid:d.id, rut, nombre:nombre||"—" });
  });
  const dl=document.getElementById("rut-list");
  if (dl) dl.innerHTML=[...indexRutUid.values()]
    .slice(0,5000)
    .map(x=>`<option value="${x.rut}">${x.nombre}</option>`).join("");
}

async function cargarMarcajesDelDia(uid, fechaStr){
  const {start,end}=dayRange(fechaStr);
  const q=query(collection(db,'marcaje'),
    where('uid','==',uid),
    where('creadoEn','>=',Timestamp.fromDate(start)),
    where('creadoEn','<=',Timestamp.fromDate(end)));
  try{
    const snap=await safeGetDocs(`marcaje uid=${uid} fecha=${fechaStr}`, q);
    return snap.docs.map(d=>({id:d.id, ...d.data()}));
  }catch(e){ console.warn('[marcaje lectura]',e); return []; }
}

async function leerMarcas(uid, fechaStr){
  const jornadaId=`${uid}-${toYmdId(new Date(fechaStr+'T00:00:00'))}`;
  let entrada1=null, salida1=null, entrada2=null, salida2=null;

  try{
    const marcasCol=collection(db,'jornadas',jornadaId,'marcas');
    const s=await safeGetDocs(`SUB marcas jid=${jornadaId}`, query(marcasCol, orderBy('createdAt','asc')));
    s.forEach(d=>{
      const m=d.data()||{};
      const c=m.codigo;
      if (c==='entrada1') entrada1=m.createdAt;
      else if (c==='salida1')  salida1=m.createdAt;
      else if (c==='entrada2') entrada2=m.createdAt;
      else if (c==='salida2')  salida2=m.createdAt;
      else if (!c && m.tipo && m.orden){
        if (m.tipo==='entrada' && m.orden===1 && !entrada1) entrada1=m.createdAt;
        if (m.tipo==='salida'  && m.orden===1 && !salida1)  salida1=m.createdAt;
        if (m.tipo==='entrada' && m.orden===2 && !entrada2) entrada2=m.createdAt;
        if (m.tipo==='salida'  && m.orden===2 && !salida2)  salida2=m.createdAt;
      }
    });
  }catch(e){
    if (e && (e.code==='permission-denied' || /insufficient permissions/i.test(e.message||''))) {
      console.warn(`[SUB marcas BLOQUEADO] jid=${jornadaId}`);
    } else { console.warn(e); }
  }

  const marcajes = await cargarMarcajesDelDia(uid, fechaStr);
  const devices = new Set(marcajes.map(m=>m.fuente).filter(Boolean));

  const mE1=findClosestMarcaje(marcajes,entrada1,'entrada');
  const mS1=findClosestMarcaje(marcajes,salida1,'salida');
  const mE2=findClosestMarcaje(marcajes,entrada2,'entrada');
  const mS2=findClosestMarcaje(marcajes,salida2,'salida');

  return {
    entrada1, salida1, entrada2, salida2,
    entradaCoord:     fmtCoord(normUbicacion(mE1?.ubicacion), mE1?.precision),
    colacionIniCoord: fmtCoord(normUbicacion(mS1?.ubicacion), mS1?.precision),
    colacionFinCoord: fmtCoord(normUbicacion(mE2?.ubicacion), mE2?.precision),
    salidaCoord:      fmtCoord(normUbicacion(mS2?.ubicacion), mS2?.precision),
    dispositivos:     [...devices].join(', ') || '—'
  };
}

/* ====================== Render ====================== */
function renderTabla(filas){
  if (!filas.length){
    tbody.innerHTML = `<tr><td colspan="100" style="text-align:center;opacity:.7">Sin datos</td></tr>`;
    return;
  }
  tbody.innerHTML = filas.map((f,i)=>`
    <tr>
      <td>${f.rut}</td>
      <td>${f.nombre}</td>
      <td>${f.fechaTurno}</td>
      <td>${f.entrada}</td>
      <td>${f.colacionIni}</td>
      <td>${f.colacionFin}</td>
      <td>${f.salida}</td>
      <td>${f.horasTrab}</td>
      <td style="width:36px;text-align:right">
        <button class="tt-ctl-row" data-row="${i}" title="Ver detalle">⋮</button>
      </td>
    </tr>
  `).join("");
}

/* ====================== Carga principal ====================== */
async function cargarTabla(fechaStr){
  tbody.innerHTML = `<tr><td colspan="100" style="text-align:center">Cargando…</td></tr>`;
  try{
    // a) RUT -> UID (opcional)
    let filtroUid=null;
    const rutIn=fRut?.value?.trim();
    if (rutIn){
      const ix=indexRutUid.get(normRut(rutIn));
      if (!ix){ tbody.innerHTML=`<tr><td colspan="100" style="color:#b91c1c">RUT no encontrado en usuarios.</td></tr>`; lastRows=[]; return; }
      filtroUid=ix.uid;
    }

    // b) turnos del día
    let qTurnos=query(collection(db,'turnos_diarios'), where('fecha','==',fechaStr));
    if (filtroUid){
      qTurnos=query(collection(db,'turnos_diarios'),
        where('fecha','==',fechaStr),
        where('usuarioId','==',filtroUid));
    }
    const tSnap=await safeGetDocs(`turnos_diarios fecha=${fechaStr}${filtroUid?` uid=${filtroUid}`:''}`, qTurnos);
    const turnos=tSnap.docs.map(d=>({id:d.id, ...d.data()}));

    if (!turnos.length){
      tbody.innerHTML = `<tr><td colspan="100" style="text-align:center;opacity:.7">Sin turnos para ${fechaStr}${filtroUid?" (ese RUT)":""}</td></tr>`;
      lastRows=[]; return;
    }

    // c) agrupar por usuario
    const porUsuario=new Map(); const uids=new Set();
    for (const t of turnos){
      const uid=t.usuarioId; if (!uid) continue;
      uids.add(uid);
      if (!porUsuario.has(uid)) porUsuario.set(uid,[]);
      porUsuario.get(uid).push(t);
    }

    // d) mapa de usuarios
    const usuarios=new Map();
    for (const uid of uids){
      let found=null;
      for (const v of indexRutUid.values()) if (v.uid===uid){ found=v; break; }
      if (found){ usuarios.set(uid,{rut:found.rut, nombre:found.nombre}); }
      else{
        const us=await getDoc(doc(db,'usuarios',uid));
        if (us.exists()){
          const u=us.data()||{};
          const nombre=[u.nombres,u.apellido||u.apellidos].filter(Boolean).join(" ").trim();
          usuarios.set(uid,{rut:strip(u.rut)||"—", nombre:nombre||"—"});
        } else { usuarios.set(uid,{rut:"—", nombre:"—"}); }
      }
    }

    // e) construir filas por usuario/turno
    const filas=[];
    for (const uid of porUsuario.keys()){
      const uinfo = usuarios.get(uid) || { rut:"—", nombre:"—" };
      // marcas + coords + dispositivo
      const marcas = await leerMarcas(uid, fechaStr);

      for (const t of porUsuario.get(uid)){
        const msEntrada     = toMs(marcas.entrada1);
        const msColacionIni = toMs(marcas.salida1);
        const msColacionFin = toMs(marcas.entrada2);
        const msSalida      = toMs(marcas.salida2);

        const durEnTrabajo = (msEntrada != null && msSalida != null)
          ? (msSalida - msEntrada) : null;
        const durColacion  = (msColacionIni != null && msColacionFin != null)
          ? (msColacionFin - msColacionIni) : 0;
        const durTrabajada = (durEnTrabajo != null) ? (durEnTrabajo - durColacion) : null;

        filas.push({
          rut: uinfo.rut,
          nombre: uinfo.nombre,
          fechaTurno: t.fecha,                 // YYYY-MM-DD
          entrada: fmtTime(marcas.entrada1),
          colacionIni: fmtTime(marcas.salida1),
          colacionFin: fmtTime(marcas.entrada2),
          salida: fmtTime(marcas.salida2),
          horasTrab: fmtDur(durTrabajada),

          // para el drawer / export
          entradaCoord:     marcas.entradaCoord,
          colacionIniCoord: marcas.colacionIniCoord,
          colacionFinCoord: marcas.colacionFinCoord,
          salidaCoord:      marcas.salidaCoord,
          dispositivo:      marcas.dispositivos,
          _durCol:   fmtDur(durColacion),
          _durBruto: fmtDur(durEnTrabajo),
        });
      }
    }

    lastRows=filas;
    renderTabla(filas);

  }catch(e){
    console.error(e);
    const msg=(e && e.code==='permission-denied')
      ? 'Sin permisos para leer algún recurso (revisa rules o claims RRHH/Supervisor).'
      : (e && e.message) || String(e);
    tbody.innerHTML = `<tr><td colspan="100" style="color:#b91c1c">Error: ${msg}</td></tr>`;
  }
}

/* ====================== Drawer por fila ====================== */
tbody.addEventListener('click',(ev)=>{
  const btn=ev.target.closest('.tt-ctl-row');
  if (!btn) return;
  const idx=+btn.dataset.row;
  const r=lastRows[idx]; if (!r) return;

  const html=`
    <div style="margin-bottom:8px">
      <div><strong>${r.nombre}</strong></div>
      <div>${r.rut}</div>
      <div style="color:#6b7280;margin-top:4px">Fecha turno: ${r.fechaTurno}</div>
    </div>
    <hr/>
    <div style="margin-top:8px">
      <div><strong>Entrada</strong></div>
      <div>Hora: ${r.entrada||'—'}</div>
      <div>Coordenadas: ${r.entradaCoord||'—'}</div>
    </div>
    <div style="margin-top:8px">
      <div><strong>Colación (inicio)</strong></div>
      <div>Hora: ${r.colacionIni||'—'}</div>
      <div>Coordenadas: ${r.colacionIniCoord||'—'}</div>
    </div>
    <div style="margin-top:8px">
      <div><strong>Colación (fin)</strong></div>
      <div>Hora: ${r.colacionFin||'—'}</div>
      <div>Coordenadas: ${r.colacionFinCoord||'—'}</div>
    </div>
    <div style="margin-top:8px">
      <div><strong>Salida</strong></div>
      <div>Hora: ${r.salida||'—'}</div>
      <div>Coordenadas: ${r.salidaCoord||'—'}</div>
    </div>
    <hr/>
    <div style="margin-top:8px">
      <div><strong>Dispositivo(s)</strong></div>
      <div>${r.dispositivo||'—'}</div>
    </div>`;
  openDrawer(html);
});

/* ====================== Exportar ====================== */
btnXl?.addEventListener("click", ()=>{
  if (!lastRows.length) return alert("No hay datos para exportar");
  const rows=lastRows.map(r=>({
    RUT:r.rut,
    Nombre:r.nombre,
    "Fecha turno":r.fechaTurno,
    Entrada:r.entrada,
    "Entrada (coordenadas)":r.entradaCoord||'—',
    "Colación (inicio)":r.colacionIni,
    "Colación inicio (coordenadas)":r.colacionIniCoord||'—',
    "Colación (fin)":r.colacionFin,
    "Colación fin (coordenadas)":r.colacionFinCoord||'—',
    Salida:r.salida,
    "Salida (coordenadas)":r.salidaCoord||'—',
    "Horas trabajadas": r.horasTrab,
    Dispositivo:r.dispositivo||'—'
  }));
  const wb=XLSX.utils.book_new();
  const ws=XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, "Marcajes");
  XLSX.writeFile(wb, `marcajes_${fFecha.value||toYmd(new Date())}${fRut.value?'_'+fRut.value:''}.xlsx`);
});

// carga imagen a DataURL (para marca de agua)
async function loadImageAsDataURL(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL('image/png', 1.0)); // MIME correcto
    };
    img.onerror = reject;
    img.src = src;
  });
}

btnPdf?.addEventListener("click", async()=>{
  if (!lastRows.length) return alert("No hay datos para exportar");

  const LOGO_URL = '/TuTurnoLogo.png'; // ajusta la ruta si tu logo está en otro lado
  let logoDataURL = null, logoW = 0, logoH = 0;
  try {
    const dataUrl = await loadImageAsDataURL(LOGO_URL);
    const probe = new Image();
    probe.src = dataUrl;
    await new Promise(r => { probe.onload = r; });
    logoDataURL = dataUrl;
    logoW = probe.naturalWidth; logoH = probe.naturalHeight;
  } catch(e) { console.warn("No se pudo cargar el logo:", e); }

  const { jsPDF } = window.jspdf;
  const docPdf = new jsPDF({ orientation:"landscape", unit:"pt", format:"a4" });

  docPdf.setFontSize(12);
  docPdf.text(`Marcajes ${fFecha.value} ${fRut.value||''}`, 40, 34);

  const HEADERS = ["RUT","Nombre","Fecha turno","Entrada","Entrada (coordenadas)","Colación (inicio)","Colación inicio (coordenadas)","Colación (fin)","Colación fin (coordenadas)","Salida","Salida (coordenadas)","Horas trabajadas","Dispositivo"];
  const BODY = lastRows.map(r=>[
    r.rut, r.nombre, r.fechaTurno,
    r.entrada, r.entradaCoord||'—',
    r.colacionIni, r.colacionIniCoord||'—',
    r.colacionFin, r.colacionFinCoord||'—',
    r.salida, r.salidaCoord||'—',
    r.horasTrab, r.dispositivo||'—'
  ]);

  const drawWatermark = (doc) => {
    if (!logoDataURL) return;
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const targetW = pageW * 0.6;
    const ratio = logoH ? (logoW / logoH) : 1;
    const targetH = targetW / ratio;
    const x = (pageW - targetW) / 2;
    const y = (pageH - targetH) / 2;
    const hasG = typeof doc.setGState === "function" && typeof doc.GState === "function";
    if (hasG) doc.setGState(new doc.GState({ opacity: 0.08 }));
    doc.addImage(logoDataURL, "PNG", x, y, targetW, targetH, undefined, "FAST");
    if (hasG) doc.setGState(new doc.GState({ opacity: 1 }));
  };

  docPdf.autoTable({
    startY: 48,
    head: [HEADERS],
    body: BODY,
    styles: { fontSize: 9 },
    margin: { left: 40, right: 40, top: 48, bottom: 40 },
    didDrawPage: () => drawWatermark(docPdf),
  });

  docPdf.setProperties({
    title: `Marcajes ${fFecha.value||''} ${fRut.value||''}`,
    subject: "Listado de marcajes",
    creator: "TuTurno",
  });

  docPdf.save(`marcajes_${fFecha.value||toYmd(new Date())}${fRut.value?'_'+fRut.value:''}.pdf`);
});

/* ====================== Sesión + cargar índice ====================== */
onAuthStateChanged(auth, async (u)=>{
  if (!u){
    tbody.innerHTML = `<tr><td colspan="100" style="text-align:center">Inicia sesión para ver datos.</td></tr>`;
    return;
  }
  if (!fFecha.value) fFecha.value = toYmd(new Date());
  await cargarUsuariosIndex();
});

/* ====================== Acción principal ====================== */
btnGo?.addEventListener("click", ()=>{
  if (!auth.currentUser) return alert("Debes iniciar sesión.");
  if (!fFecha.value)     return alert("Selecciona una fecha.");
  cargarTabla(fFecha.value);
});
