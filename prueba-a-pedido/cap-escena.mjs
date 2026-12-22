// Mira el sitio con el servidor de desarrollo (createServer), que levanta y cierra este mismo guion.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const base = "http://localhost:4392", srv = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", "4392", "--strictPort", "--host", "localhost"], { stdio: "inherit" });
const dir = ".tmp-agente/fotos/arreglos"; mkdirSync(dir, { recursive: true });
const POR = "1.er premio: Entrada doble al concierto, 2.º premio: Termo, 3.er premio: Un fin de semana para dos en las termas";
const casos = [
  ["cel-todos-muchos", 390, 844, { premio: "Termo", juntos: 1, muchos: 1 }],
  ["cel-logo", 390, 844, { logo: 1, premio: "Entrada doble al concierto", lugar: 0 }],
  ["cel-largo", 390, 844, { premio: "Un fin de semana para dos en las termas con desayuno", lugar: 0, nombre: "Maximiliano_Alexander_Constantino_Rosario" }],
  ["cel-chico-logo", 320, 568, { logo: 1, premio: "Entrada doble al concierto", lugar: 0 }],
  ["cel-todos-logo", 390, 844, { logo: 1, premio: POR, todos: 1 }],
  ["cel-todos-junto", 390, 844, { premio: "Termo", juntos: 1 }],
  ["acostado-largo", 844, 390, { logo: 1, premio: "Un fin de semana para dos en las termas con desayuno", lugar: 0 }],
  ["lap-logo", 1366, 768, { logo: 1, premio: "Un fin de semana para dos en las termas con desayuno", lugar: 0 }],
  ["lap-todos-logo", 1366, 768, { logo: 1, premio: POR, todos: 1 }],
  ["lap-forzado", 1366, 768, { premio: "Termo", lugar: 0, forzado: 1 }],
  ["lap-gira", 1366, 768, { premio: "Termo", lugar: 0, gira: 1 }],
];
const HAZ = (o) => `(async () => {
  const o = ${JSON.stringify(o)};
  const en = await import("/src/ui/show/enganche.ts"), { app } = await import("/src/state.ts");
  await en.precargarElShow();
  const p = en.pantallaDelShow(); if (!p) return "sin pantalla " + document.body.dataset.mundo;
  let logo;
  if (o.logo) { const { validarLogo } = await import("/src/logo.ts"), g = await import("/src/logo-guardado.ts"); const c = document.createElement("canvas"); c.width = 420; c.height = 200; const x = c.getContext("2d"); x.fillStyle = "#0b3d91"; x.fillRect(0,0,420,200); x.fillStyle = "#fff"; x.font = "900 90px sans-serif"; x.fillText("ACME", 80, 130); logo = g.guardarLogo(validarLogo({ t: "image/png", b: c.toDataURL().split(",")[1] })).huella; }
  const names = [o.nombre ?? "Ana Lucía Quispe Rojas", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina", "Fabio Cruz", "Gala Mora", "Hugo Paz", "Inés Vera", "Juan Choque", "Karen Lima", "Luis Arce Q.", "Marta Gil", "Nora Peña"];
  const winners = o.todos ? [0, 3, 4] : o.muchos ? [0, 1, 2, 3, 4, 5, 6, 7] : o.juntos ? [0, 3] : [0];
  app.frozen = { names, listHash: "ab".repeat(32), ts: 1, at: "-", prize: o.premio, round: 777, logo };
  app.drawn = { beacon: { round: 777, randomness: "ab".repeat(32), signature: "" }, winners };
  const s = { nombres: names, ganadores: winners, premio: o.premio, vistos: [], total: winners.length, turnos: false, stand: false, ...(o.todos ? { lugar: 1 } : {}) };
  const r = { enlace: Promise.resolve("https://tinkazo.app/verificar.html#x"), corto: false, volverA: document.getElementById("btn-proof"), vistos: winners.map((_, k) => k), recien: 0, noEsta: () => undefined };
  if (o.juntos) { const { caraDelShow } = await import("/src/games/cara.ts"); p.empieza(s); caraDelShow().corona({ nombres: [], personas: [], desde: null, hace: 0 }); p.termina(); }
  p.resultado(s, r);
  document.getElementById("btn-again-sin").textContent = "Otro premio"; document.getElementById("btn-again-sin").className = "ghost"; document.getElementById("btn-proof").className = "primary"; document.getElementById("again-acciones").prepend(document.getElementById("btn-proof"));
  if (o.todos) { await new Promise((f) => setTimeout(f, 700)); document.getElementById("sg-ver-todos").click(); }
  return "ok " + document.querySelectorAll(".sg").length;
})()`;
let b;
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(base, { signal: AbortSignal.timeout(2000) })).ok) break; } catch {} await sleep(500); }
  for (const [n, w, h, o] of casos.filter(([n]) => /cel-chico|gira/.test(n))) {
    b = await launch({ port: 9742, width: w, height: h });
    const p = await b.open("about:blank");
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
    if (o.forzado) await p.send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
    await p.send("Page.navigate", { url: `${base}/?mundo=1&theme=light` });
    const ok = await p.waitFor(`document.body?.dataset.mundoListo === "1"`, 60_000);
    if (!ok.ok) console.log(n, "no llegó el mundo");
    await sleep(1500);
    let dice = "?";
    try { dice = await Promise.race([p.eval(HAZ(o)), sleep(60_000).then(() => "tope")]); } catch (e) { dice = String(e); }
    await sleep(3500);
    await p.screenshot(`${dir}/${n}.png`);
    if (o.gira) { await p.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await sleep(1200); await p.screenshot(`${dir}/${n}-parado.png`); console.log("clase", await p.eval(`document.querySelector(".sg")?.className`)); }
    console.log(n, dice, await p.eval(`JSON.stringify({ logo: (() => { const r = document.querySelector(".sg-logo")?.getBoundingClientRect(); return r && [r.x, r.y, r.width, r.height].map(Math.round); })(), qr: (() => { const r = document.querySelector(".sg-qr")?.getBoundingClientRect(); return r && [r.x, r.y, r.width, r.height].map(Math.round); })(), ancho: document.documentElement.scrollWidth })`));
    if (p.exceptions.length) console.log("  excepciones:", p.exceptions.slice(0, 3).join("\n"));
    await b.close(); b = null;
  }
} finally { await b?.close(); srv.kill(); }
process.exit(0);
