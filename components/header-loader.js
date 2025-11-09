// components/header-loader.js (MÓDULO)
import { initHeader } from "./header.js";


async function insertHeader() {
  // Detecta desde dónde se llama y calcula la ruta a header.html
  // Si tu HTML siempre está a un nivel de /components, puedes dejar la ruta fija:
  const url = new URL(import.meta.url);
  // /components/header-loader.js  ->  /components/header.html
  const headerHtmlUrl = new URL("./header.html", url).toString();

  const res = await fetch(headerHtmlUrl, { cache: "no-cache" });
  if (!res.ok) {
    console.error("[HeaderLoader] No se pudo cargar header.html:", res.status, res.statusText);
    return false;
  }
  const html = await res.text();
  // Inserta al inicio del body
  const wrapper = document.createElement("div");
  wrapper.innerHTML = html.trim();
  document.body.prepend(wrapper.firstElementChild);
  return true;
}

async function boot() {
  const inserted = document.querySelector(".app-header") ? true : await insertHeader();
  if (inserted) initHeader();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
