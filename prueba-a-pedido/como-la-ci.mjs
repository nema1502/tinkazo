import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
// Sirve un armado con Vite, sin pasar por la consola, y espera a que conteste.
const servir = async ([carpeta, puerto]) => {
  const p = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--outDir", carpeta, "--port", String(puerto), "--strictPort"], { stdio: "ignore" });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch("http://localhost:" + puerto + "/")).ok) return p; } catch { /* todavía no */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return p;
};
const pasos = [["tipos","pnpm typecheck"],["tipos del servicio sala","pnpm exec tsc -p workers/sala --noEmit"],["tipos del servicio cuenta","pnpm exec tsc -p workers/cuenta --noEmit"],["tipos del servicio enlaces","pnpm exec tsc -p workers/enlaces --noEmit"],["tipos del servicio musica","pnpm exec tsc -p workers/musica --noEmit"],["tipos del servicio vigilante","pnpm exec tsc -p workers/vigilante --noEmit"],["tipos de la llave del portero","node workers/patrocinio/tipos-llave.mjs"],["armado","pnpm build"],["peso del celular","node scripts/peso-participar.mjs"],["peso de las páginas","node scripts/peso-paginas.mjs"],["lo armado sin JavaScript","node scripts/check-armado.mjs"],["español neutral","node scripts/check-glosario.mjs"],["sin la prueba de la llave","node scripts/check-sin-prueba-de-llave.mjs dist"],["política de contenido","node scripts/check-politica-de-guiones.mjs dist"],["sin el autor del último commit","node scripts/check-sin-entorno-del-sistema.mjs dist"],["armado con la cara nueva de quien participa","pnpm exec vite build --outDir dist-cara-nueva",{"VITE_ANOTARSE_NUEVO":"1"}],["peso del celular con la cara nueva","node scripts/peso-participar.mjs --dist dist-cara-nueva --cara-nueva"],["armado con la prueba de la llave","pnpm exec vite build --outDir dist-llave",{"VITE_PRUEBA_LLAVE":"1"}],["esa trae sus marcas","node scripts/check-sin-prueba-de-llave.mjs dist-llave --presente"],["armado con la llave","pnpm exec vite build --outDir dist-con-llave",{"VITE_LLAVE":"1"}],["esa trae su módulo","node scripts/check-sin-prueba-de-llave.mjs dist-con-llave --con-llave"],["armado con la llave local","pnpm exec vite build --outDir dist-llave-local",{"VITE_LLAVE":"prueba","VITE_LLAVE_RP_ID":"localhost"}],["esa trae su módulo","node scripts/check-sin-prueba-de-llave.mjs dist-llave-local --con-llave=prueba"],["armado como producción","pnpm exec vite build --outDir dist-prod",{"VITE_LLAVE":"1","VITE_INGRESO_PROPIO":"1","VITE_GOOGLE_CLIENT_ID":"prueba.apps.googleusercontent.com","VITE_CAMPANAS":"1"}],["fuentes de las historias","node scripts/check-lore.mjs"],["páginas de lectura","node scripts/check-paginas.mjs --base http://localhost:4173",{},["dist",4173]],["la página de costos","node scripts/check-paginas.mjs --base http://localhost:4174 --sin-enlace",{},["dist-con-llave",4174]],["avisos de seguridad de las dependencias","pnpm audit --prod --audit-level high"],["pruebas","pnpm exec vitest run src/compat-navegadores.test.ts src/main.test.ts src/errores/tabla.test.ts src/entorno-del-build.test.ts src/ui/show src/ui/mundo src/juntos src/sitio src/personajes src/games/tres"]];
let mal = 0;
for (const [que, orden, entorno, armado] of pasos) {
  const guion = /^node ((?:scripts|workers)\/\S+)/.exec(orden)?.[1];
  if (guion && !existsSync(guion)) { console.log("(no está) " + que); continue; }
  const t = Date.now();
  const servidor = armado ? await servir(armado) : null;
  const r = spawnSync(orden, { shell: true, encoding: "utf8", maxBuffer: 1 << 28, env: { ...process.env, VITE_CONFIG_NATIVE_IGNORE_WARNING: "true", ...(entorno ?? {}) } });
  servidor?.kill();
  const s = ((Date.now() - t) / 1000).toFixed(0);
  if (r.status === 0) { console.log("bien  " + que + " (" + s + " s)"); continue; }
  mal++;
  const texto = (r.stdout + "\n" + r.stderr).replace(/\x1b\[[0-9;]*m/g, "").split("\n").filter((l) => l.trim() && !/without a file extension|gzip:|is not defined in env variables/.test(l));
  console.log("MAL   " + que + " (" + s + " s)\n" + texto.slice(-40).join("\n"));
}
console.log(mal ? mal + " cosas mal" : "TODO BIEN, como lo mira la CI");
process.exit(mal ? 1 : 0);
