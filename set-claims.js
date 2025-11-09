// set-claims.js
const admin = require("firebase-admin");

// ==== Elige UNA de las dos formas de iniciar ====
// A) Con Service Account JSON en el mismo directorio:
try {
  const sa = require("./serviceAccount.json");
  admin.initializeApp({ credential: admin.credential.cert(sa) });
} catch {
  // B) Con ADC (gcloud auth application-default login)
  admin.initializeApp({ credential: admin.credential.applicationDefault() });
}

async function main() {
  // TODO: pega aquí el UID al que quieres darle permisos de admin/rrhh/supervisor
  const uid = "RJypEYYfSFdjyAucWkTNP6Qx7Ye2";

  await admin.auth().setCustomUserClaims(uid, {
    rol: "admin",
    rrhh: true,
    supervisor: true,
  });

  console.log("Listo. Claims asignados al UID:", uid);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
