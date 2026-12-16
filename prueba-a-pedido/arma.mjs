import "../scripts/lib/importar-ts.mjs";
import { spawnSync } from "node:child_process";
import { env as entorno } from "node:process";
const { DESPLEGADOR_DE_PRUEBA } = await import("../src/llave/ayuda-de-pruebas.ts");
const env = { ...entorno, VITE_LLAVE: "prueba", VITE_LLAVE_RP_ID: "localhost", VITE_LLAVE_DESPLEGADOR: DESPLEGADOR_DE_PRUEBA.publicKey(), VITE_GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid", VITE_PATROCINIO_URL_TESTNET: "http://127.0.0.1:8799" };
const r = spawnSync("pnpm", ["exec", "vite", "build", "--outDir", "dist-llave-local"], { env, encoding: "utf8" });
console.log((r.stdout + r.stderr).split("\n").slice(-4).join("\n"));
// El mismo armado que hace la revisión automática, sin las variables del auditor: pasa la revisión de lo que trae.
const env2 = { ...entorno, VITE_LLAVE: "prueba", VITE_LLAVE_RP_ID: "localhost" };
spawnSync("pnpm", ["exec", "vite", "build", "--outDir", "/tmp/local"], { env: env2, encoding: "utf8" });
const c = spawnSync("node", ["scripts/check-sin-prueba-de-llave.mjs", "/tmp/local", "--con-llave=prueba"], { encoding: "utf8" });
console.log(c.stdout + c.stderr, c.status);
process.exit(r.status ?? 1);
