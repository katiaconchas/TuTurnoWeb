// components/header.js (MÓDULO)
import { auth } from "../scripts/firebaseconect.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";

export function initHeader(containerSelector = "body") {
  const header = document.querySelector(".app-header");
  if (!header) {
    console.warn("[initHeader] No se encontró .app-header. ¿Ya insertaste header.html en el DOM?");
    return;
  }
  if (header.dataset.initialized === "true") return;
  header.dataset.initialized = "true";

  // ----- Elementos base
  const btn = header.querySelector(".hamburger");
  const drawer = header.querySelector(".drawer");
  let backdrop = header.querySelector(".backdrop");
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.className = "backdrop";
    backdrop.hidden = true;
    header.appendChild(backdrop);
  }

  const setOpen = (open) => {
    if (btn) btn.setAttribute("aria-expanded", String(open));
    if (drawer) {
      drawer.hidden = !open;
      drawer.classList.toggle("open", open);
    }
    if (backdrop) backdrop.hidden = !open;
    document.body.classList.toggle("no-scroll", !!open && !!drawer);
  };
  const isOpen = () => (btn ? btn.getAttribute("aria-expanded") === "true" : false);
  const toggle = () => setOpen(!isOpen());

  if (btn) {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggle();
    });
  } else {
    console.warn("[initHeader] .hamburger no encontrada (se omitirá el toggle).");
  }

  if (backdrop) backdrop.addEventListener("click", () => setOpen(false));
  if (drawer) {
    drawer.addEventListener("click", (e) => {
      const t = e.target;
      if (t && t.tagName === "A") setOpen(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isOpen()) setOpen(false);
    });
  }

  // ----- Submenús (si existen)
  const submenuData = {
    reportes: [
      { href: "/reportes/gestion-asistencia.html", label: "Gestión de Asistencia" },
      { href: "/reportes/atrasos.html", label: "Atrasos" },
      { href: "/reportes/ausencias.html", label: "Ausencias" },
      { href: "/reportes/permisos-asignados.html", label: "Permisos asignados" },
      { href: "/reportes/tiempo-extra.html", label: "Tiempo Extra" },
      { href: "/reportes/remuneraciones.html", label: "Remuneraciones" },
      { href: "/reportes/dotaciones.html", label: "Dotación" },
      { href: "/reportes/inconsistencias.html", label: "Inconsistencias" },
      { href: "/reportes/marca.html", label: "Marca" },
      { href: "/reportes/intentos-marcaje.html", label: "Intentos de marcaje" },
    ],
    usuarios: [
      { href: "/usuarios/listado.html", label: "Listado" },
      { href: "/usuarios/crear-trabajador.html", label: "Crear trabajador" },
      { href: "/usuarios/crear-supervisor.html", label: "Crear supervisor" },
      { href: "/usuarios/editar-usuario.html", label: "Editar usuario" },
    ],
    grupos: [
      { href: "/grupos/areas.html", label: "Áreas/Unidades" },
      { href: "/grupos/turnos.html", label: "Turnos" },
      { href: "/grupos/centros-costo.html", label: "Centros de costo" },
    ],
    planificaciones: [
      { href: "/planificaciones/calendario.html", label: "Calendario" },
      { href: "/planificaciones/asignaciones-turnos.html", label: "Asignaciones turnos" },
      { href: "/planificaciones/feriados.html", label: "Feriados" },
    ],
    config: [
      { href: "/config/sucursal.html", label: "Sucursal" },
      { href: "/config/reglas-asistencia.html", label: "Reglas de asistencia" },
      { href: "/config/integraciones.html", label: "Integraciones" },
    ],
  };

  const submenuEl  = header.querySelector("#submenu");
  const secTitleEl = header.querySelector("#sec-title");
  const primaryItems = header.querySelectorAll(".primary li");

  const renderSubmenu = (section) => {
    if (!submenuEl || !secTitleEl) return;
    const items = submenuData[section] || [];
    submenuEl.innerHTML = items.map((i) => `<a href="${i.href}">${i.label}</a>`).join("");
    secTitleEl.textContent = section ? section.charAt(0).toUpperCase() + section.slice(1) : "";
  };

  if (primaryItems && primaryItems.length) {
    primaryItems.forEach((li) => {
      li.addEventListener("click", () => {
        primaryItems.forEach((x) => x.classList.remove("active"));
        li.classList.add("active");
        renderSubmenu(li.dataset.section);
      });
    });
  }

  if (submenuEl) {
    submenuEl.addEventListener("click", (e) => {
      if (e.target.tagName === "A") setOpen(false);
    });
  }

  // ----- Logout
  const logoutBtn = header.querySelector("#logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      setOpen(false);
      localStorage.clear();
      sessionStorage.clear();
      window.location.replace("/login.html");
    });
  }

  // ----- Nombre cuenta (parte local del email)
  const nameEl = header.querySelector("#accountName");
  onAuthStateChanged(auth, (user) => {
    if (!nameEl) return;
    if (user?.email) {
      const localPart = user.email.split("@")[0];
      nameEl.textContent = localPart;
      nameEl.title = user.email;
    } else {
      nameEl.textContent = "";
      nameEl.title = "";
    }
  });
}
