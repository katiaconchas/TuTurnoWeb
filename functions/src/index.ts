// functions/src/index.ts
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import * as bcrypt from "bcryptjs";

initializeApp();
const db = getFirestore();

/* ===== Tipos y helpers ===== */
type Role = "trabajador" | "supervisor" | "rrhh" | "admin";

function stripQuotes(s?: string | null): string {
  if (!s) return "";
  return String(s).replace(/^"+|"+$/g, "").trim();
}
function lower(s?: string | null): string {
  return stripQuotes(s).toLowerCase();
}
function claimsForRole(role: Role, extra?: Record<string, any>) {
  const rrhh = role === "rrhh" || role === "admin";
  const supervisor = role === "supervisor" || role === "admin";
  return { rol: role, rrhh, supervisor, ...(extra || {}) };
}
function callerHas(claims: any, roles: Role[]): boolean {
  const rol = claims?.rol as Role | undefined;
  return (
    (rol && roles.includes(rol)) ||
    (claims?.rrhh === true && roles.includes("rrhh")) ||
    (claims?.supervisor === true && roles.includes("supervisor"))
  );
}
function mapToHttpsError(e: any, fallbackMsg = "Error inesperado") {
  // Si ya es HttpsError, respétalo
  if (e instanceof HttpsError) return e;
  const msg = (e && (e.message || e.msg)) || String(e);
  // Normaliza algunos códigos comunes de Admin SDK:
  if (typeof e?.code === "string") {
    const code = String(e.code);
    if (/already-exists/i.test(code) || /email-already-exists/i.test(code))
      return new HttpsError("already-exists", msg);
    if (/invalid-argument|invalid/i.test(code))
      return new HttpsError("invalid-argument", msg);
    if (/permission-denied/i.test(code))
      return new HttpsError("permission-denied", msg);
    if (/not-found/i.test(code))
      return new HttpsError("not-found", msg);
  }
  return new HttpsError("internal", msg || fallbackMsg);
}

type GeocercaInput = {
  enabled?: boolean;
  tipo?: "circle" | "polygon";
  center?: { lat?: any; lng?: any };
  radius_m?: any;
  tolerancia_m?: any;
  activa?: boolean;
};

// Valida y normaliza la geocerca. Devuelve objeto listo para guardar o null.
function normalizeGeocerca(g?: GeocercaInput | null): any | null {
  if (!g?.enabled) return null;

  // Por ahora solo "circle"
  const lat = Number(g?.center?.lat);
  const lng = Number(g?.center?.lng);
  const radius = Number(g?.radius_m);

  if (!isFinite(lat) || !isFinite(lng) || !isFinite(radius) || radius <= 0) {
    throw new HttpsError(
      "invalid-argument",
      "Geocerca inválida: lat, lng y radius_m son requeridos y deben ser válidos."
    );
  }

  return {
    enabled: true,
    tipo: "circle",
    center: { lat, lng },
    radius_m: radius,
    tolerancia_m: Number(g?.tolerancia_m ?? 0),
    activa: true,
  };
}

/* ==============================
   1) Crear usuario TRABAJADOR
============================== */
export const crearUsuarioTrabajador = onCall(
  { cors: true, region: "southamerica-east1" },
  async (req) => {
    try {
      const { correo, password, nombres, apellido, rut, estado, geocerca } = req.data || {};

      // Validaciones de entrada
      if (!correo || !password) {
        throw new HttpsError("invalid-argument", "correo y password son obligatorios.");
      }
      if (String(password).length < 6) {
        throw new HttpsError("invalid-argument", "password mínimo 6 caracteres.");
      }

      // Geocerca (opcional)
      const geocercaDoc = normalizeGeocerca(geocerca);

      // 1) Crear en Auth
      let userRecord;
      try {
        userRecord = await getAuth().createUser({
          email: lower(correo),
          password: String(password),
          displayName: `${stripQuotes(nombres)} ${stripQuotes(apellido)}`.trim() || undefined,
          disabled: stripQuotes(estado) === "inactivo",
        });
      } catch (err: any) {
        // Ej: auth/email-already-exists
        throw mapToHttpsError(err, "No se pudo crear el usuario.");
      }

      const uid = userRecord.uid;

      // 2) Custom claims
      await getAuth().setCustomUserClaims(
        uid,
        claimsForRole("trabajador", { rut: stripQuotes(rut) })
      );

      // 3) Hash de contraseña (registro interno; NO guardes texto plano)
      const salt = bcrypt.genSaltSync(12);
      const passwordHash = bcrypt.hashSync(String(password), salt);

      // 4) Documento en Firestore
      const payload: any = {
        uid,
        nombres: stripQuotes(nombres),
        apellido: stripQuotes(apellido),
        correo: lower(correo),
        estado: stripQuotes(estado) || "activo",
        rut: stripQuotes(rut),
        rol: "trabajador" as Role,
        authProvider: "password",
        passwordHash,
        fechaCreacion: new Date(),
      };
      if (geocercaDoc) payload.geocerca = geocercaDoc;

      await db.collection("usuarios").doc(uid).set(payload, { merge: true });

      return { uid };
    } catch (e) {
      throw mapToHttpsError(e, "No se pudo crear el trabajador.");
    }
  }
);

/* ===============================================================
   Helper genérico: crear usuario con rol + claims + doc Firestore
=============================================================== */
async function createUserWithRoleAndDoc(
  input: {
    nombre?: string;
    nombres?: string;
    apellido?: string;
    apellidos?: string;
    email?: string;
    correo?: string;
    password?: string;
    telefono?: string;
    rut?: string;
    sucursalId?: string;
    empresaId?: string;
    estado?: string;
  },
  role: Role,
  collectionName: string
) {
  const nombre =
    stripQuotes(input.nombre) ||
    [stripQuotes(input.nombres), stripQuotes(input.apellido || input.apellidos)]
      .filter(Boolean)
      .join(" ")
      .trim();

  const email = lower(input.email || input.correo);
  const password = stripQuotes(input.password) || "CambioTemporal123*";
  if (!nombre || !email) {
    throw new HttpsError("invalid-argument", "Faltan campos obligatorios: nombre y email.");
  }
  if (password.length < 6) {
    throw new HttpsError("invalid-argument", "password mínimo 6 caracteres.");
  }

  const auth = getAuth();

  // 1) Crear en Auth
  let user;
  try {
    user = await auth.createUser({
      displayName: nombre,
      email,
      password,
      phoneNumber: input.telefono ? `+56${String(input.telefono).replace(/\D/g, "")}` : undefined,
      disabled: stripQuotes(input.estado) === "inactivo",
      emailVerified: false,
    });
  } catch (e) {
    throw mapToHttpsError(e, "No se pudo crear el usuario.");
  }

  // 2) Claims
  await auth.setCustomUserClaims(user.uid, claimsForRole(role));

  // 3) Hash interno
  const salt = bcrypt.genSaltSync(12);
  const passwordHash = bcrypt.hashSync(password, salt);

  // 4) Documento Firestore
  const now = new Date();
  const doc = {
    uid: user.uid,
    nombres: stripQuotes(input.nombres) || nombre,
    apellido: stripQuotes(input.apellido || input.apellidos) || "",
    nombreCompleto: nombre,
    correo: email,
    telefono: stripQuotes(input.telefono) || null,
    rut: stripQuotes(input.rut) || "",
    rol: role,
    sucursalId: stripQuotes(input.sucursalId) || null,
    empresaId: stripQuotes(input.empresaId) || null,
    estado: stripQuotes(input.estado) || "activo",
    authProvider: "password",
    passwordHash,
    fechaCreacion: now,
    actualizadoEn: now,
  };

  await db.collection(collectionName).doc(user.uid).set(doc, { merge: true });

  return { uid: user.uid, email: user.email };
}

/* =========================================
   2) Crear SUPERVISOR (solo RRHH o Admin)
========================================= */
export const createSupervisor = onCall(
  { cors: true, region: "southamerica-east1" },
  async (req) => {
    try {
      if (!req.auth) throw new HttpsError("unauthenticated", "Debes iniciar sesión.");
      const claims: any = req.auth.token || {};

      if (!callerHas(claims, ["admin", "rrhh"])) {
        throw new HttpsError("permission-denied", "No tienes permisos para crear supervisores.");
      }

      const data = req.data as any;
      const { uid, email } = await createUserWithRoleAndDoc(data, "supervisor", "supervisor");
      return { ok: true, message: "Supervisor creado y registrado en Firestore.", uid, email };
    } catch (e) {
      throw mapToHttpsError(e, "No se pudo crear el supervisor.");
    }
  }
);

/* ==================================================================
   3) setUserClaims: asigna rol a un usuario YA creado
================================================================== */
export const setUserClaims = onCall(
  { cors: true, region: "southamerica-east1" },
  async (req) => {
    try {
      if (!req.auth) throw new HttpsError("unauthenticated", "Inicia sesión.");
      const claims: any = req.auth.token || {};

      if (!callerHas(claims, ["admin", "rrhh"])) {
        throw new HttpsError("permission-denied", "No autorizado.");
      }

      const { uid, role, extra } = req.data || {};
      if (!uid || !role) throw new HttpsError("invalid-argument", "Faltan uid y role.");
      if (!["trabajador", "supervisor", "rrhh", "admin"].includes(role)) {
        throw new HttpsError("invalid-argument", "role inválido.");
      }

      await getAuth().setCustomUserClaims(uid, claimsForRole(role as Role, extra || {}));
      return { ok: true };
    } catch (e) {
      throw mapToHttpsError(e, "No se pudo asignar el rol.");
    }
  }
);

/* ====================================================
   4) getMyClaims: utilidad para depurar desde el front
==================================================== */
export const getMyClaims = onCall(
  { cors: true, region: "southamerica-east1" },
  async (req) => {
    try {
      if (!req.auth) throw new HttpsError("unauthenticated", "Inicia sesión.");
      return { claims: req.auth.token };
    } catch (e) {
      throw mapToHttpsError(e);
    }
  }
);
