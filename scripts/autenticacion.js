import { auth } from "./firebaseconect.js";
import { signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("loginForm");
  if (!form) return;

  const errorEl = document.getElementById("loginError");
  const submitBtn = form.querySelector('button[type="submit"]');

  // Mapea códigos de Firebase a tus mensajes
  const ERROR_MAP = {
    "auth/invalid-credential": "Correo o contraseña incorrectas, inténtelo nuevamente.",
    "auth/wrong-password":     "Correo o contraseña incorrectas, inténtelo nuevamente.",
    "auth/user-not-found":     "Correo o contraseña incorrectas, inténtelo nuevamente.",
    "auth/invalid-email":      "Correo inválido. Revísalo e inténtalo otra vez.",
    "auth/too-many-requests":  "Demasiados intentos. Espere un momento y vuelva a intentar."
  };

  const showError = (msg) => {
    if (!errorEl) return;
    errorEl.textContent = msg || "No se pudo iniciar sesión. Inténtelo nuevamente.";
    errorEl.classList.remove("hidden");
  };

  const clearError = () => {
    if (!errorEl) return;
    errorEl.textContent = "";
    errorEl.classList.add("hidden");
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearError();

    // Puedes usar names o ids; ambas están en el HTML corregido
    const email = form.querySelector('#loginEmail')?.value?.trim()
               ?? form.querySelector('input[name="email"]')?.value?.trim()
               ?? "";
    const pass  = form.querySelector('#loginPassword')?.value
               ?? form.querySelector('input[name="password"]')?.value
               ?? "";

    if (submitBtn) submitBtn.disabled = true;

    if (!email || !pass) {
      document.getElementById("loginError").textContent = "Ingresa email y contraseña.";
      return;
    }

    try {
      await signInWithEmailAndPassword(auth, email, pass);
      form.reset();
      // Usa replace para no dejar el login en el historial
      window.location.replace("home.html");
    } catch (err) {
      console.error("[LOGIN ERROR]", err);
      const msg = ERROR_MAP[err?.code] || "No se pudo iniciar sesión. Inténtelo nuevamente.";
      showError(msg);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
  });
