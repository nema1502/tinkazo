// Abre Chrome: arma con build, sirve con preview, y mira qué pasa al abrir la escena fija y la demostración sin placa.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const env = { ...process.env, VITE_SITIO_NUEVO: "1", VITE_MUNDO: "1", VITE_ANOTARSE_NUEVO: "1" };
const D = "dist-cara-entera", B = "http://localhost:4173"; mkdirSync(".tmp-agente/f-diag", { recursive: true });
if (spawnSync("pnpm", ["exec", "vite", "build", "--outDir", D, "--logLevel", "error"], { stdio: "inherit", shell: true, env }).status) process.exit(3);
const v = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--outDir", D, "--port", "4173", "--strictPort"], { env, stdio: "ignore" });
const { launch, sleep } = await import("../scripts/lib/browser.mjs");
await sleep(5000);
const b = await launch({ port: 9451, width: 1280, height: 720, exige3D: false, sinRecuerdo3D: true });
let k = 0;
for (const r of ["/?pose=trompo&theme=dark", "/?demo=trompo&lead=3", "/?pose=wheel&theme=light", "/?pose=trompo&theme=dark&motor=3d", "/?pose=trompo&theme=dark&motor=pixi"]) {
  const p = await b.open("about:blank"); k++;
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__a = []; for (const k of ['warn', 'error', 'info']) { const f = console[k]; console[k] = (...a) => { window.__a.push(k + ' ' + a.map((x) => x?.stack ?? String(x)).join(' ').slice(0, 600)); f.apply(console, a); }; } addEventListener('unhandledrejection', (e) => window.__a.push('sin atrapar ' + (e.reason?.stack ?? e.reason)));" });
  await p.send("Page.navigate", { url: B + r }); console.log("== " + r);
  for (let i = 0; i < 9; i++) { await sleep(6000); console.log(await p.eval("JSON.stringify({ t: Math.round(performance.now()/1000), estadio: document.getElementById('stadium')?.style.display, d: { ...document.getElementById('stadium')?.dataset }, cuerpo: { ...document.body.dataset }, sg: !!document.querySelector('.sg'), tarjeta: !!document.querySelector('.game-card') })").catch((e) => e.message)); if (i === 3 || i === 8) await p.screenshot(`.tmp-agente/f-diag/${k}-${i}.png`).catch(() => {}); }
  console.log((await p.eval("window.__a.join('\\n')").catch(() => "")).slice(0, 2500)); console.log(p.exceptions.join("\n").slice(0, 1500));
  await p.send("Page.close").catch(() => {});
}
await b.close(); spawnSync("taskkill", ["/pid", String(v.pid), "/T", "/F"], { shell: true }); process.exit(0);
