// Las caras del en vivo en un Chrome de verdad, con la página y las hojas de cada versión: 7c421a4fc1 (antes de todo), 0633572001 (lo publicado) y esta copia.
// Usa git archive para traer las dos de antes. Viaja .tmp-agente/f593/entrada.ts.
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "vite";
import { launch, sleep } from "../../scripts/lib/browser.mjs";
const SOLO = (process.env.SOLO || "").split(",").filter(Boolean), VERSIONES = (process.env.VERSIONES || "viejo,pub,ahora").split(",");
const COMMIT = { viejo: "7c421a4fc1", pub: "0633572001" };
for (const v of VERSIONES) {
  const d = `.tmp-agente/f593-${v}`; rmSync(d, { recursive: true, force: true }); mkdirSync(`${d}/f/f`, { recursive: true });
  if (COMMIT[v]) { execSync(`git archive --format=tar -o .tmp-agente/f593-${v}.tar ${COMMIT[v]} src vivo.html`); execSync(`tar -xf .tmp-agente/f593-${v}.tar -C ${d}`); }
  else { cpSync("src", `${d}/src`, { recursive: true }); cpSync("vivo.html", `${d}/vivo.html`); }
  cpSync(".tmp-agente/f593/entrada.ts", `${d}/f/f/entrada.ts`);
  const html = readFileSync(`${d}/vivo.html`, "utf8").replace(/<script type="module" src="[^"]*"><\/script>/, `<script type="module" src="/${d}/f/f/entrada.ts"></script>`);
  writeFileSync(`${d}/vivo.html`, html);
  console.log(v, html.includes("entrada.ts"), existsSync(`${d}/src/juntos/mundo/cara.ts`));
}
const ronda = 12_000_000, b0 = await (await fetch(`https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/${ronda}`)).json();
const vite = await createServer({ server: { port: 4593, strictPort: true, hmr: false, watch: null, fs: { strict: false } }, logLevel: "error" });
await vite.listen();
const NOMBRES = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Luis Tapia", "Marta Arce", "Nora Cruz", "Zoe Barrios"];
const UNO = "Bici", DOS = "1.er premio: Bici, 2.º premio: Termo", TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza";
const TAM = [[320, 568], [390, 844], [844, 390]];
/** premio, cuántos, quién mira, pizarra, si hay red, y lo que se toca antes. */
const CASOS = {
  "gano-uno": { z: UNO, w: 1, quien: "primera", p: { x: "m", m: 1 } },
  "gano-uno-tarde": { z: UNO, w: 1, quien: "primera", elegir: "no", p: { x: "m", m: 1 }, busca: true },
  "gano-dos": { z: DOS, w: 2, quien: "ultima", p: { x: "m", m: 2 }, golpe: true },
  "gano-dos-primero": { z: DOS, w: 2, quien: "primera", p: { x: "m", m: 1 } },
  "gano-tres-segundo": { z: TRES, w: 3, quien: "segunda", p: { x: "m", m: 2 } },
  "red-quien": { z: DOS, w: 2, quien: "", elegir: "nunca", p: { x: "e", sinSello: true }, sinRed: true },
  "red-hola": { z: DOS, w: 2, quien: "nadie", p: { x: "e", sinSello: true }, sinRed: true },
  "red-mira": { z: DOS, w: 2, quien: "nadie", elegir: "no", p: { x: "e", sinSello: true }, sinRed: true },
  "red-viaje": { z: DOS, w: 2, quien: "nadie", p: { x: "s", viaje: true }, sinRed: true },
  "red-viaje-mira": { z: DOS, w: 2, quien: "nadie", elegir: "no", p: { x: "s", viaje: true }, sinRed: true },
  "red-gano-mio": { z: UNO, w: 1, quien: "primera", p: { x: "m", m: 1 }, sinRed: true },
  "red-gano-dos-mio": { z: DOS, w: 2, quien: "primera", p: { x: "m", m: 1 }, sinRed: true },
  "red-gano-otro": { z: UNO, w: 1, quien: "nadie", p: { x: "m", m: 1 }, sinRed: true },
  "red-gano-mira": { z: DOS, w: 2, quien: "nadie", elegir: "no", p: { x: "m", m: 1 }, sinRed: true },
  "red-gano-mira-uno": { z: UNO, w: 1, quien: "nadie", elegir: "no", p: { x: "m", m: 1 }, sinRed: true },
  "red-todos": { z: DOS, w: 2, quien: "nadie", p: { x: "m", m: 2 }, sinRed: true, espera: 9000 },
  "red-todos-gane": { z: DOS, w: 2, quien: "primera", p: { x: "m", m: 2 }, sinRed: true, espera: 9000 },
  "red-hola-gane": { z: UNO, w: 1, quien: "primera", p: { x: "m", m: 1 }, luego: "e", sinRed: true },
  "red-renglon": { z: UNO, w: 1, quien: "nadie", p: { x: "e", sinSello: true }, renglon: true, sinRed: true },
};
const van = Object.keys(CASOS).filter((c) => !SOLO.length || SOLO.some((s) => c.startsWith(s)));
mkdirSync(".tmp-agente/fotos593", { recursive: true });
const b = await launch({ port: Number(process.env.CDP_PORT || 9711), width: 900, height: 900, exige3D: false });
const p = await b.open("about:blank"); await sleep(400);
const llama = async (f, ...a) => { const { result } = await p.send("Runtime.evaluate", { expression: "window" }); const r = await p.send("Runtime.callFunctionOn", { objectId: result.objectId, functionDeclaration: f, arguments: a.map((value) => ({ value })), awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; };
const hasta = async (que, f, ms = 60_000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) if (await llama(f).catch(() => false)) return true; console.log("  no llegó:", que); return false; };
const MIDE = `function () {
  const r = (e) => { if (!e || !e.checkVisibility({ visibilityProperty: true })) return null; const c = e.getBoundingClientRect(); return c.width < 3 || c.height < 3 ? null : [c.left, c.top, c.right, c.bottom].map(Math.round); };
  const pisa = (a, b) => a && b && a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1;
  const red = r(document.querySelector("#vivo .jv-red")), mal = [];
  const camina = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (red && camina.nextNode()) { const n = camina.currentNode, e = n.parentElement; if (!n.data.trim() || !e || e.closest(".jv-red, script, style, .sr-only") || !e.checkVisibility({ visibilityProperty: true })) continue; const g = document.createRange(); g.selectNodeContents(n); for (const c of g.getClientRects()) if (pisa(red, [c.left, c.top, c.right, c.bottom])) mal.push(n.data.trim().slice(0, 30)); }
  for (const x of document.querySelectorAll("#vivo button")) if (pisa(red, r(x))) mal.push("boton " + x.textContent.slice(0, 20));
  const v = document.getElementById("vivo"), que = v.querySelector(".vv-escena h1, .jv-cuerpo > .vv-t");
  return JSON.stringify({ cara: v.dataset.cara, gane: v.hasAttribute("data-gane"), red, titulo: r(que), cruz: r(v.querySelector(".vv-cerrar")), botones: [...v.querySelectorAll("button")].filter((x) => r(x)).map((x) => x.textContent.trim() || x.getAttribute("aria-label")).join(" | "), mal: [...new Set(mal)] });
}`;
for (const caso of van) for (const [w, h] of TAM) for (const v of VERSIONES) {
  const c = CASOS[caso];
  try {
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1.5, mobile: true, screenWidth: w, screenHeight: h, screenOrientation: w > h ? { type: "landscapePrimary", angle: 90 } : { type: "portraitPrimary", angle: 0 } });
    await p.send("Page.navigate", { url: `http://localhost:4593/.tmp-agente/f593-${v}/vivo.html` });
    if (!(await hasta("la página", "function () { return typeof this.__arranca === 'function'; }"))) continue;
    const viaje = c.p.viaje, r = viaje ? null : ronda;
    // En el viaje la ronda es una que todavía no nació: la firma no importa.
    const dice = await llama("function (o, bcn) { this.__beacon = bcn; localStorage.clear(); if (o.elegir === 'nunca') { const x = this.__arranca(o); localStorage.clear(); return x; } return this.__arranca(o); }", { firma: b0.signature, ronda: r ?? Math.floor((Date.now() / 1000 - 1_692_803_367) / 3) + 25, nombres: NOMBRES, premio: c.z, cuantos: c.w, quien: c.quien === "segunda" ? "segunda" : c.quien, elegir: c.elegir ?? "si", lang: "es" }, b0);
    if (c.quien === "segunda") { const yo = JSON.parse(dice).enOrden[1]; await p.send("Page.reload"); await hasta("la página", "function () { return typeof this.__arranca === 'function'; }"); await llama("function (o, bcn, yo) { this.__beacon = bcn; const pone = Storage.prototype.setItem; Storage.prototype.setItem = function (k, x) { if (k === 'tinkazo.juntos.soy') { const j = JSON.parse(x); j.nombre ??= yo; x = JSON.stringify(j); } pone.call(this, k, x); }; return this.__arranca(o); }", { firma: b0.signature, ronda, nombres: NOMBRES, premio: c.z, cuantos: c.w, quien: "otra", elegir: "si", lang: "es" }, b0, yo); }
    const { viaje: _, ...pz } = c.p;
    await sleep(700);
    if (viaje) await llama("function (pz) { this.__pone({ ...pz, b: undefined }); }", pz); else await llama("function (pz) { this.__pone(pz); }", pz);
    if (c.p.x === "m") { await hasta("quién ganó", "function () { return /^(gano|todos)$/.test(document.getElementById('vivo').dataset.cara); }", 90_000); if (!c.espera) await hasta("la escena", "function () { return document.getElementById('vivo').dataset.cara !== 'gano' || !!document.querySelector('.vv-lienzo'); }", 60_000); }
    if (viaje) await hasta("el viaje", "function () { return document.getElementById('vivo').dataset.cara === 'viaje'; }");
    if (c.busca) { await sleep(800); await llama("function () { document.querySelector('[data-buscar]').click(); }"); await sleep(500); await llama("function (n) { const q = document.querySelector('#jv-soy-q'); q.value = n; q.dispatchEvent(new Event('input')); }", JSON.parse(dice).yo); await sleep(500); await llama("function () { document.querySelector('.jv-soy-op').click(); }"); }
    if (c.luego === "e") { await sleep(1000); await llama("function () { this.__pone({ x: 'e', sinSello: true, l: { ...this.__sala.pizarra.l } }); }"); await sleep(3000); }
    if (c.renglon) await llama("function () { document.getElementById('stadium').style.display = 'block'; document.getElementById('stadium').style.background = '#4aa3d8'; const t = document.createElement('div'); t.className = 'cortina espectador-telon renglon'; const x = document.createElement('p'); x.className = 'cortina-t'; x.textContent = 'Esperamos a la pantalla de la sala para no adelantarnos.'; t.append(x); document.body.append(t); }");
    await sleep(c.espera ?? 3500);
    if (c.sinRed) { await llama("function () { const s = this.__sala; Object.defineProperty(s, 'red', { value: false, writable: true }); }"); await llama("function () { this.__sala.red = false; }"); await hasta("el aviso", "function () { return !document.querySelector('.jv-red').hidden; }", 60_000); await sleep(1500); }
    const { data } = await p.send("Page.captureScreenshot", { format: "jpeg", quality: 82 });
    writeFileSync(`.tmp-agente/fotos593/${caso}-${w}x${h}-${v}.jpg`, Buffer.from(data, "base64"));
    console.log(caso, `${w}x${h}`, v, await llama(MIDE));
  } catch (e) { console.log(caso, `${w}x${h}`, v, "MAL", String(e.message).slice(0, 300)); }
}
await b.close(); await vite.close(); process.exit(0);
