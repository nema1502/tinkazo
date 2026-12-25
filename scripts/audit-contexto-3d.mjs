#!/usr/bin/env node
/**
 * Auditor del 3D que se cae (docs/motores.md, "Si se pierde el contexto"): el navegador le quita al show su contexto de WebGL a
 * la mitad y el show sigue, sin volver nunca a las dos dimensiones, con el mismo final y el mismo ganador.
 *
 * Por cada juego corre la escena fija (`?pose=`) cuatro veces, con el reloj en turbo (sin red ni placa de video):
 *
 * 1. Entera, sin tocar nada: lo que dice el relator, cuánto dura y quién gana. Es la referencia.
 * 2. `vuelve`: a la mitad pierde el contexto y el navegador lo devuelve enseguida. El 3D sigue en el mismo lienzo.
 * 3. `no-vuelve`: lo pierde y no vuelve. El juego rearma el 3D en un lienzo nuevo, también la carrera, y los nombres siguen en otro.
 * 4. `dos-veces`: lo pierde, se rearma y lo vuelve a perder. Todos terminan en el mundo sin WebGL.
 *
 * Uso:
 *   pnpm preview &
 *   node scripts/audit-contexto-3d.mjs [race,sapo,trompo,pinata,guajojo,toborochi,bolillas] [--base http://localhost:4173] [--out carpeta]
 *
 * Sale con 1 si alguna comprobación falla.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { SIN_RECUERDO_3D, launch, sleep } from "./lib/browser.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const cual = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? "race,sapo,trompo,pinata,guajojo,toborochi,bolillas";
const juegos = cual.split(",").map((s) => s.trim()).filter(Boolean);
const base = opt("--base", "http://localhost:4173").replace(/\/$/, "");
const out = opt("--out", "");
/** Cada espera corta si no pasa nada en este tiempo, y dice en qué paso fue. */
const TOPE_MS = 60_000;
/** Cuadros de juego por cuadro real. */
const TURBO = 5;

/**
 * El reloj en turbo, que arranca al verse el estadio, y lo que dice el relator. En el segundo `parar` del juego se detiene solo:
 * si se lo pidiera desde afuera, en una máquina lenta el show ya habría cerrado.
 */
const preludio = (parar) => `(() => {
  const RAF = window.requestAnimationFrame.bind(window), real = performance.now.bind(performance);
  let virt = 0, id = 0;
  const cbs = new Map();
  const a = (window.__contexto = { visto: false, t0: -1, cerro: -1, lote: ${TURBO}, parar: ${parar}, relator: [], errores: [], motores: [], quitados: new Set(), ahora: () => (virt - a.t0) / 1000 });
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => (a.visto ? virt : real());
  const vuelta = () => {
    const st = document.getElementById('stadium'), visible = !!st && st.style.display === 'block';
    if (!a.visto) virt = real();
    if (visible && !a.visto) { a.visto = true; a.t0 = virt; }
    if (a.visto && !visible && a.cerro < 0) a.cerro = virt;
    if (visible && st.dataset.motor && a.motores[a.motores.length - 1] !== st.dataset.motor) a.motores.push(st.dataset.motor);
    for (let i = 0; i < (a.visto ? a.lote : 1) && cbs.size; i++) {
      const lote = [...cbs.values()];
      cbs.clear();
      if (a.visto) virt += 1000 / 64;
      if (a.visto && a.parar >= 0 && a.ahora() >= a.parar) { a.parar = -1; a.lote = 0; }
      for (const cb of lote) { try { cb(virt); } catch (e) { a.errores.push(String((e && e.stack) || e)); } }
      const tx = ((document.getElementById('commentary') || {}).textContent || '').trim();
      if (visible && tx && a.relator[a.relator.length - 1] !== tx) a.relator.push(tx);
    }
    RAF(vuelta);
  };
  RAF(vuelta);
})()`;

const checks = [];
const check = (juego, name, ok, detail = "") => {
  checks.push({ juego, name, ok, detail });
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? `: ${detail}` : ""}`);
};

async function esperar(page, expr, paso, tope = TOPE_MS) {
  const r = await page.waitFor(expr, tope);
  if (!r.ok) console.log(`  (sin respuesta en ${Math.round(tope / 1000)} s: ${paso})`);
  return r.ok;
}

/**
 * Le quita el contexto al lienzo del 3D y al de los nombres, como cuando se cae la placa. Con `devolver`, los repone a los 300 ms. Contesta
 * cuál de los dos no lo perdió, o nada: si uno sigue como estaba, lo que se mira después no prueba lo suyo. Los que lo perdieron quedan
 * anotados aparte, porque una marca en el elemento pasa también a su copia.
 */
const quitar = (devolver) => `(() => ['tres-canvas', 'pixi-canvas'].filter((id) => {
  const c = document.getElementById(id);
  const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
  const ext = gl && gl.getExtension('WEBGL_lose_context');
  if (!ext) return true;
  window.__contexto.quitados.add(c);
  ext.loseContext();
  if (${devolver}) setTimeout(() => ext.restoreContext(), 300);
  return !gl.isContextLost();
}).join(', '))()`;
/** ¿El lienzo de ahora es otro, y no el que perdió la placa? */
const ES_OTRO = (id) => `(!!document.getElementById('${id}') && !window.__contexto.quitados.has(document.getElementById('${id}')))`;

/** ¿El lienzo de los nombres se ve, tiene su contexto y algo dibujado? El contador y las fichas van ahí. */
const NOMBRES_A_LA_VISTA = `(() => {
  const c = document.getElementById('pixi-canvas'), gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
  if (!gl || gl.isContextLost() || getComputedStyle(c).visibility === 'hidden') return false;
  const copia = document.createElement('canvas'), p = copia.getContext('2d');
  copia.width = 96; copia.height = 54;
  p.drawImage(c, 0, 0, 96, 54);
  return p.getImageData(0, 0, 96, 54).data.filter((v, i) => i % 4 === 3 && v > 40).length > 40;
})()`;

async function correr(browser, juego, caso, mitad) {
  const page = await browser.open("about:blank");
  const r = { arranco: false, cerro: false };
  try {
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: SIN_RECUERDO_3D });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: preludio(caso === "entera" ? -1 : mitad) });
    await page.send("Emulation.setDeviceMetricsOverride", { width: 960, height: 540, deviceScaleFactor: 1, mobile: false });
    // Una máquina con las animaciones apagadas dice movimiento reducido, y entonces no hay show.
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await page.send("Page.navigate", { url: `${base}/?pose=${juego === "race" ? "1" : juego}&n=12&pace=rapido&theme=dark&lang=es` });
    if (!(await esperar(page, "window.__contexto && window.__contexto.visto", "el estadio"))) return r;
    r.arranco = await page.eval("!!document.getElementById('tres-canvas')");
    if (!r.arranco) await page.eval(`window.__contexto.parar = -1, window.__contexto.lote = ${TURBO}, true`);
    if (caso !== "entera" && r.arranco) {
      // El reloj del juego queda detenido ahí mientras corre el segundo y medio del navegador.
      await esperar(page, "window.__contexto.lote === 0", "la mitad del show");
      r.quedo = await page.eval(quitar(caso === "vuelve"));
      const veces = caso === "dos-veces" ? 2 : 1;
      if (caso === "vuelve") await sleep(1200);
      for (let v = 0; v < veces && caso !== "vuelve"; v++) {
        // Un lienzo nuevo, o el mundo sin WebGL.
        await esperar(page, `document.querySelector('.mundo-show') || ${ES_OTRO("tres-canvas")}`, "que el show siga", 15_000);
        if (await page.eval("!!document.querySelector('.mundo-show')")) break;
        if (v + 1 < veces) await page.eval(quitar(false));
      }
      if (caso !== "vuelve") await esperar(page, caso === "dos-veces" ? "document.querySelector('.mundo-show')" : "true", "el mundo sin WebGL", 15_000);
      await page.eval("window.__contexto.lote = 1, true");
      await sleep(400);
      Object.assign(r, JSON.parse(await page.eval(`JSON.stringify({ tres: !!document.getElementById('tres-canvas'), mundo: !!document.querySelector('.mundo-show'), personas: document.querySelectorAll('.mundo-p').length })`)));
      if (caso !== "dos-veces") r.nombres = await esperar(page, NOMBRES_A_LA_VISTA, "los nombres", 8_000);
      if (caso === "no-vuelve") r.enOtro = await page.eval(ES_OTRO("pixi-canvas"));
      if (out) {
        await mkdir(out, { recursive: true });
        await page.screenshot(join(out, `${juego}-${caso}.png`));
      }
      await page.eval(`window.__contexto.lote = ${TURBO}, true`);
    }
    r.cerro = await esperar(page, "window.__contexto.cerro >= 0", "el cierre del show", 180_000);
    Object.assign(r, JSON.parse(await page.eval("JSON.stringify({ relator: window.__contexto.relator, errores: window.__contexto.errores, motores: window.__contexto.motores, dura: (window.__contexto.cerro - window.__contexto.t0) / 1000 })")));
    r.errores.push(...page.exceptions);
    return r;
  } finally {
    await page.send("Page.close", {}, 5000).catch(() => {});
  }
}

const ultimo = (xs) => (xs?.length ? xs[xs.length - 1] : "");
process.env.TINKAZO_GPU ??= "1";
const browser = await launch({ width: 960, height: 640, exige3D: false });
try {
  for (const juego of juegos) {
    console.log(`\n${juego}`);
    const entera = await correr(browser, juego, "entera", 0);
    check(juego, "el show arranca en 3D y cierra", entera.arranco && entera.cerro, `${entera.dura?.toFixed(1)} s`);
    if (!entera.cerro) continue;
    for (const caso of ["vuelve", "no-vuelve", "dos-veces"]) {
      const r = await correr(browser, juego, caso, entera.dura * 0.45);
      const enMundo = caso === "dos-veces";
      check(juego, `${caso}: los dos lienzos perdieron la placa`, r.quedo === "", r.quedo ? `no la perdió: ${r.quedo}` : "");
      check(juego, `${caso}: ${enMundo ? "sigue en el mundo sin WebGL, con su gente" : "sigue en 3D"}`, (enMundo ? r.mundo && r.personas > 0 : r.tres && !r.mundo), `motores ${r.motores?.join(", ")}`);
      if (!enMundo) check(juego, `${caso}: los nombres y el contador siguen a la vista${caso === "no-vuelve" ? ", en otro lienzo" : ""}`, !!r.nombres && (caso === "vuelve" || !!r.enOtro));
      check(juego, `${caso}: nunca pasa por las dos dimensiones`, !!r.motores && !r.motores.includes("2d"));
      check(juego, `${caso}: cierra con el mismo final y a la misma hora`, r.cerro && ultimo(r.relator) === ultimo(entera.relator) && Math.abs(r.dura - entera.dura) < 0.5, `"${ultimo(r.relator)}", ${r.dura?.toFixed(1)} s contra ${entera.dura.toFixed(1)}`);
      check(juego, `${caso}: sin errores`, !r.errores?.length, r.errores?.[0]?.slice(0, 200) ?? "");
    }
  }
} finally {
  await browser.close();
}
const mal = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - mal.length}/${checks.length}${mal.length ? ` · FALLA: ${mal.map((c) => `${c.juego} ${c.name}`).join(" | ")}` : " · APROBADO"}`);
process.exit(mal.length ? 1 : 0);
