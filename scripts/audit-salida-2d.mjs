#!/usr/bin/env node
/**
 * Auditor de la salida al 2D (docs/motores.md, "La salida al 2D"): el 3D se cae con el show a la mitad y el mismo show
 * sigue en 2D, con el mismo ganador y el mismo final.
 *
 * Por cada juego corre la escena fija (`?pose=`) dos veces, con el reloj en turbo (sin red, sin depender de lo cargada
 * que esté la máquina):
 *
 * 1. En 2D (`?motor=2d`), de punta a punta: lo que dice el relator, lo que oye el lector de pantalla y cuánto dura.
 * 2. En 3D, como lo ve la sala (sin `?motor=`, que es lo que deja la salida prendida). A la mitad del show, con la
 *    pestaña a la vista, el auditor le quita al lienzo del 3D su contexto de WebGL (`WEBGL_lose_context`) y no se lo
 *    devuelve. En un segundo y medio el juego tiene que soltar el 3D y seguir en 2D.
 *
 * Comprueba que el 3D se veía antes, que el lienzo del 3D se va, que el 2D queda a la vista (el lienzo de PixiJS
 * opaco y con dibujo), que un solo corte queda anotado pero no apaga el 3D de los shows que siguen, que el show cierra, que el relator termina con lo mismo
 * que en 2D, que el lector de pantalla oye lo mismo, que el ganador es el de la escena y que no hubo errores.
 *
 * El Chrome del auditor no tiene placa de video, y el sitio no abre el 3D donde el navegador dibuja por software
 * (`dibujaPorSoftware`). El preludio le saca a la página ese pedido (`failIfMajorPerformanceCaveat`) para que el 3D
 * arranque igual: lo que se mide es la vuelta, no la fluidez.
 *
 * Uso:
 *   pnpm preview &
 *   node scripts/audit-salida-2d.mjs [guajojo,race,trompo,sapo,pinata,toborochi,bolillas,wheel] [--base http://localhost:4173] [--out carpeta]
 *
 * Sale con 1 si alguna comprobación falla.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SIN_RECUERDO_3D, launch, sleep } from "./lib/browser.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const cual = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? "guajojo,race,trompo,sapo,pinata,toborochi,bolillas,wheel";
const juegos = cual.split(",").map((s) => s.trim()).filter(Boolean);
const base = opt("--base", "http://localhost:4173").replace(/\/$/, "");
const out = opt("--out", "");
/** Cuadros de juego por cuadro real, con el reloj en turbo. Mientras se espera la salida, uno solo. */
const TURBO = 6;
/** Cada espera corta si no pasa nada en este tiempo, y dice en qué paso fue. */
const TOPE_MS = 60_000;
/** El tope de una corrida entera, por si el show avanza pero nunca cierra. */
const TOPE_CORRIDA_MS = 300_000;
/** Segundos después de la mitad del show en que se compara lo que se ve con el mismo momento del show en 2D. */
const DESPUES_S = 6;
/** Cuánto puede cambiar esa huella contra la del 2D: lo mismo que el 2D, con lo poco que mueve volver a armar la escena. */
const UMBRAL_CAMBIO = 0.05;
const ANCHO = 960;
const ALTO = 540;

/**
 * Lo que se corre en la página antes que el sitio: el reloj en turbo (como `scripts/lib/reloj-turbo.mjs`, con el lote
 * que se cambia en vivo), lo que dicen el relator y el lector de pantalla, y la huella del lienzo de PixiJS.
 */
const PRELUDIO = `(() => {
  const gc = HTMLCanvasElement.prototype.getContext;
  const perdidas = [];
  const mirados = new WeakSet();
  HTMLCanvasElement.prototype.getContext = function (tipo, o) {
    if (o && o.failIfMajorPerformanceCaveat) o = Object.assign({}, o, { failIfMajorPerformanceCaveat: false });
    // Toda pérdida de contexto queda anotada, con su hora de juego y su lienzo: si el 3D se va solo, se sabe por qué.
    if (/webgl/.test(String(tipo)) && !mirados.has(this)) {
      mirados.add(this);
      this.addEventListener('webglcontextlost', () => perdidas.push({ t: window.__salida ? (window.__salida.virt() - window.__salida.t0) / 1000 : null, lienzo: this.id || '(sin id)' }));
    }
    return gc.call(this, tipo, o);
  };
  const RAF = window.requestAnimationFrame.bind(window);
  const realNow = performance.now.bind(performance);
  let virt = 0, id = 0;
  const cbs = new Map();
  const a = { virt: () => virt, pend: () => cbs.size, lote: ${TURBO}, visto: false, t0: -1, cerro: -1, relator: [], lector: [], errores: [], pedirHuella: false, huella: null, huellaEn: -1, huellaFija: null, perdidas, seFueEn: null };
  window.__salida = a;
  a.avisos = [];
  for (const k of ['warn', 'error']) { const f = console[k].bind(console); console[k] = (...x) => { a.avisos.push(x.map((y) => String((y && y.stack) || y)).join(' ').slice(0, 300)); f(...x); }; }
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  // Hasta que se ve el estadio, el reloj de verdad: el arranque del motor espera cosas que no siguen al reloj en turbo.
  performance.now = () => (a.visto ? virt : realNow());
  const off = document.createElement('canvas');
  off.width = 64; off.height = 36;
  const oc = off.getContext('2d', { willReadFrequently: true });
  const huella = () => {
    const cv = document.getElementById('pixi-canvas');
    if (!cv || !cv.width) return null;
    oc.clearRect(0, 0, 64, 36);
    oc.drawImage(cv, 0, 0, 64, 36);
    const d = oc.getImageData(0, 0, 64, 36).data;
    let opacos = 0, grilla = '';
    const niveles = new Set();
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 255) opacos++;
      const l = ((d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722) * d[i + 3] / 255 | 0) >> 4;
      niveles.add(l);
      grilla += l.toString(16);
    }
    return { opacos: opacos / (64 * 36), niveles: niveles.size, tres: !!document.getElementById('tres-canvas'), grilla, t: (virt - a.t0) / 1000 };
  };
  const anotar = (lista, sel) => {
    const tx = ((document.querySelector(sel) || {}).textContent || '').trim();
    if (tx && lista[lista.length - 1] !== tx) lista.push(tx);
  };
  const bombear = () => {
    const st = document.getElementById('stadium');
    const visible = !!st && st.style.display === 'block';
    if (!a.visto) virt = realNow();
    if (visible && !a.visto) { a.visto = true; a.t0 = virt; }
    if (a.visto && !visible && a.cerro < 0) a.cerro = virt;
    if (!a.visto) {
      const lote = [...cbs.values()];
      cbs.clear();
      for (const cb of lote) { try { cb(virt); } catch (e) { a.errores.push(String((e && e.stack) || e)); } }
    }
    for (let i = 0; a.visto && i < a.lote && cbs.size; i++) {
      const lote = [...cbs.values()];
      cbs.clear();
      virt += 1000 / 64;
      for (const cb of lote) { try { cb(virt); } catch (e) { a.errores.push(String((e && e.stack) || e)); } }
      if (visible) {
        anotar(a.relator, '.commentary');
        anotar(a.lector, '#commentary-sr');
        if (a.huellaEn >= 0 && virt - a.t0 >= a.huellaEn) { a.huellaEn = -1; a.huellaFija = huella(); }
      }
    }
    if (visible && a.pedirHuella) { a.pedirHuella = false; a.huella = huella(); }
    if (visible && a.seFueEn === null && a.habia3D && !document.getElementById('tres-canvas')) a.seFueEn = (virt - a.t0) / 1000;
    if (visible && !a.habia3D && document.getElementById('tres-canvas')) a.habia3D = true;
    RAF(bombear);
  };
  RAF(bombear);
})()`;

const checks = [];
const check = (juego, name, ok, detail = "") => {
  checks.push({ juego, name, ok, detail });
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? `: ${detail}` : ""}`);
};

const urlDe = (juego, modo) => `${base}/?pose=${juego === "race" ? "1" : juego}&theme=dark${modo === "2d" ? "&motor=2d" : ""}`;

/** Espera a que la expresión sea verdadera, con tope. Devuelve si lo logró. */
async function esperar(page, expr, paso, tope = TOPE_MS) {
  const r = await page.waitFor(expr, tope);
  if (!r.ok) {
    console.log(`  (sin respuesta en ${Math.round(tope / 1000)} s: ${paso})`);
    const estado = await page
      .eval(`JSON.stringify({ estadio: (document.getElementById('stadium') || {}).style?.display ?? null, reloj: window.__salida ? window.__salida.virt() : null, pose: !!window.__pose, pend: window.__salida ? window.__salida.pend() : null, pixi: !!document.getElementById('pixi-canvas'), tres: !!document.getElementById('tres-canvas'), fuentes: document.fonts.status, webgl: (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return 'error'; } })(), avisos: window.__salida ? window.__salida.avisos.slice(0, 4) : [], errores: window.__salida ? window.__salida.errores.slice(0, 2) : [] })`)
      .catch((e) => String(e));
    console.log(`  (estado: ${estado}${page.exceptions.length ? `, ${page.exceptions[0]}` : ""}${page.consoleErrors.length ? `, ${page.consoleErrors.slice(0, 3).join(" / ")}` : ""})`);
  }
  return r.ok;
}

async function huellaDe(page) {
  await page.eval("window.__salida.pedirHuella = true, window.__salida.huella = null, true");
  if (!(await esperar(page, "window.__salida.huella", "la huella del lienzo"))) return null;
  return page.eval("window.__salida.huella");
}

/** Espera el cierre del show: corta si el reloj de juego no avanza en un minuto, o a los cinco minutos. */
async function esperarCierre(page) {
  const t0 = Date.now();
  let antes = -1;
  let quieto = Date.now();
  while (Date.now() - t0 < TOPE_CORRIDA_MS) {
    const e = await page.eval("JSON.stringify({ v: window.__salida.virt(), c: window.__salida.cerro })").then(JSON.parse);
    if (e.c >= 0) return true;
    if (e.v !== antes) {
      antes = e.v;
      quieto = Date.now();
    } else if (Date.now() - quieto > TOPE_MS) {
      console.log("  (el reloj del juego dejó de avanzar: esperando el cierre)");
      return false;
    }
    await sleep(250);
  }
  console.log("  (el show no cerró en cinco minutos)");
  return false;
}

async function abrir(browser, url) {
  const page = await browser.open("about:blank");
  // Cada corrida empieza sin el recuerdo de la anterior: el Chrome es el mismo, y un juego que ya bajó al 2D deja al
  // siguiente en 2D por un día (que es lo que tiene que pasar en la sala, no acá).
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: SIN_RECUERDO_3D });
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDIO });
  await page.send("Emulation.setDeviceMetricsOverride", { width: ANCHO, height: ALTO, deviceScaleFactor: 1, mobile: false });
  // Una máquina con las animaciones apagadas dice movimiento reducido, y entonces no hay show (va directo al resultado).
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await page.send("Page.navigate", { url });
  return page;
}

async function cerrarPagina(page) {
  try {
    await page.send("Page.close");
  } catch {
    /* ya cerrada */
  }
}

/** La huella del lienzo de PixiJS en el segundo `s` del show (los dos shows la toman en el mismo cuadro de juego). */
async function huellaEnElSegundo(page, s) {
  await page.eval(`window.__salida.huellaFija = null, window.__salida.huellaEn = ${Math.round(s * 1000)}, true`);
  if (!(await esperar(page, "window.__salida.huellaFija", `la huella del segundo ${s.toFixed(1)}`))) return null;
  return page.eval("window.__salida.huellaFija");
}

/** Cuánto cambia una huella de la otra, de 0 a 1. */
function cambio(a, b) {
  if (!a || !b || a.length !== b.length) return 1;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(parseInt(a[i], 16) - parseInt(b[i], 16));
  return s / (a.length * 15);
}

const datos = (page) =>
  page.eval(`JSON.stringify({
    relator: window.__salida.relator, lector: window.__salida.lector, errores: window.__salida.errores,
    t0: window.__salida.t0, cerro: window.__salida.cerro, pose: window.__pose || null,
    sin3d: (() => { try { return localStorage.getItem('tinkazo.sin3d'); } catch { return null; } })(),
    contexto: (() => { try { return localStorage.getItem('tinkazo.sin3d.contexto'); } catch { return null; } })(),
    perdidas: window.__salida.perdidas.filter((p) => p.lienzo !== '(sin id)'), seFueEn: window.__salida.seFueEn,
  })`).then(JSON.parse);

/** El show entero en 2D: la referencia. */
async function corrida2D(browser, juego, enS) {
  const page = await abrir(browser, urlDe(juego, "2d"));
  try {
    if (!(await esperar(page, "window.__salida && window.__salida.visto", "el estadio en 2D"))) return null;
    const tres = await page.eval("!!document.getElementById('tres-canvas')");
    const huella = enS === null ? null : await huellaEnElSegundo(page, enS);
    const cerro = await esperarCierre(page);
    return { ...(await datos(page)), cerro2: cerro, tres, huella, excepciones: [...page.exceptions] };
  } finally {
    await cerrarPagina(page);
  }
}

/** El show en 3D, con el contexto quitado a la mitad. */
async function corridaSalida(browser, juego, mitadS, enS) {
  const page = await abrir(browser, urlDe(juego, "3d"));
  const r = { arranco3D: false, antes: null, despues: null, seFue: false, tardoMs: null, cerro2: false };
  try {
    if (!(await esperar(page, "window.__salida && window.__salida.visto", "el estadio en 3D"))) return r;
    r.arranco3D = await esperar(page, "document.getElementById('tres-canvas')", "el lienzo del 3D", 15_000);
    if (!r.arranco3D) return { ...r, ...(await datos(page)), excepciones: [...page.exceptions] };
    r.antes = await huellaDe(page);
    if (!(await esperar(page, `window.__salida.virt() - window.__salida.t0 >= ${Math.round(mitadS * 1000)}`, "la mitad del show"))) {
      return { ...r, ...(await datos(page)), excepciones: [...page.exceptions] };
    }
    // Un cuadro de juego por cuadro real mientras corre el segundo y medio del navegador: así el show no se termina antes.
    const quitado = await page.eval(`(() => {
      window.__salida.lote = 1;
      const c = document.getElementById('tres-canvas');
      const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
      const ext = gl && gl.getExtension('WEBGL_lose_context');
      if (!ext) return false;
      ext.loseContext();
      return true;
    })()`);
    r.quitado = quitado;
    const t = Date.now();
    r.seFue = quitado && (await esperar(page, "!document.getElementById('tres-canvas')", "el lienzo del 3D que se va", 15_000));
    r.tardoMs = Date.now() - t;
    await page.eval(`window.__salida.lote = ${TURBO}, true`);
    if (r.seFue) {
      r.despues = await huellaEnElSegundo(page, enS);
      if (out) {
        await mkdir(out, { recursive: true });
        await page.screenshot(join(out, `salida-2d-${juego}.png`));
      }
    }
    r.cerro2 = await esperarCierre(page);
    return { ...r, ...(await datos(page)), excepciones: [...page.exceptions] };
  } finally {
    await cerrarPagina(page);
  }
}

const ultimo = (xs) => (xs.length ? xs[xs.length - 1] : "");

// Con WebGL: el sitio sin WebGL usa el motor anterior, que no tiene 3D. Sin placa, Chrome lo dibuja por software.
process.env.TINKAZO_GPU ??= "1";
const browser = await launch({ width: ANCHO, height: ALTO, extra: ["--enable-unsafe-swiftshader"] });
try {
  for (const juego of juegos) {
    console.log(`\n${juego}`);
    // Primero el show en 2D para saber cuánto dura, y la huella del mismo momento en que después se mira el 2D que vuelve.
    const medida = await corrida2D(browser, juego, null);
    const durMedida = medida && medida.cerro >= 0 ? (medida.cerro - medida.t0) / 1000 : 30;
    const mitad = durMedida * 0.5;
    const a = await corrida2D(browser, juego, mitad + DESPUES_S);
    if (!a) {
      check(juego, "la escena fija en 2D arranca", false);
      continue;
    }
    const dur2 = a.cerro >= 0 ? (a.cerro - a.t0) / 1000 : null;
    check(juego, "en 2D: sin 3D, cierra y sin errores", !a.tres && a.cerro2 && !a.errores.length && !a.excepciones.length,
      `${dur2 === null ? "sin cierre" : `${dur2.toFixed(1)} s`}${a.errores.length + a.excepciones.length ? `, ${[...a.errores, ...a.excepciones][0]}` : ""}`);
    const b = await corridaSalida(browser, juego, mitad, mitad + DESPUES_S);
    const solo = b.seFueEn !== null && b.seFueEn !== undefined && b.seFueEn < mitad ? `, se fue solo a los ${b.seFueEn.toFixed(1)} s` : "";
    const perdidas = (b.perdidas || []).length ? `, contextos perdidos: ${b.perdidas.map((p) => `${p.lienzo} a los ${p.t === null ? "?" : p.t.toFixed(1)} s`).join(", ")}` : "";
    check(juego, "el 3D arranca y se ve (el lienzo de PixiJS deja ver el 3D debajo) hasta la mitad", b.arranco3D && !!b.antes && b.antes.tres && b.antes.opacos < 0.9 && !solo,
      `${b.antes ? `${Math.round(b.antes.opacos * 100)} % opaco` : "sin lienzo del 3D"}${solo}${perdidas}`);
    if (!b.arranco3D) continue;
    check(juego, `a los ${mitad.toFixed(1)} s, sin contexto, el lienzo del 3D se va en menos de 5 s`, b.seFue && b.tardoMs < 5000,
      b.quitado === false ? "no se pudo quitar el contexto" : `${b.tardoMs} ms`);
    // En una máquina cargada el 3D se va más tarde y la huella sale después: la rueda ya giró y no es el mismo momento. Ahí la
    // referencia se vuelve a tomar en 2D a la hora de verdad de esa huella.
    if (b.despues && a.huella && Math.abs(b.despues.t - a.huella.t) > 0.05) a.huella = (await corrida2D(browser, juego, b.despues.t))?.huella ?? null;
    const difiere = cambio(b.despues?.grilla, a.huella?.grilla);
    check(juego, `el 2D queda a la vista: ${DESPUES_S} s después, el lienzo de PixiJS es opaco y se ve como el mismo momento del show en 2D`,
      !!b.despues && !b.despues.tres && b.despues.opacos > 0.98 && difiere < UMBRAL_CAMBIO,
      b.despues ? `${Math.round(b.despues.opacos * 100)} % opaco, cambia ${(difiere * 100).toFixed(1)} % contra el 2D` : "sin huella");
    if (out && b.despues && a.huella) {
      await mkdir(out, { recursive: true });
      await writeFile(join(out, `salida-2d-${juego}.json`), JSON.stringify({ despues: b.despues, referencia: a.huella }));
    }
    // Un solo corte del contexto pasa a un aparato capaz (la placa que se reinicia, el proyector que se enchufa): queda
    // anotado, y recién un segundo corte en el mismo día deja los shows que siguen en 2D (`anotarSalida`).
    check(juego, "un solo corte queda anotado y no apaga el 3D de los shows que siguen", !b.sin3d && !!b.contexto && Number.isFinite(Number(b.contexto)),
      `sin3d ${b.sin3d ?? "vacío"}, corte ${b.contexto ?? "vacío"}`);
    const dur3 = b.cerro >= 0 ? (b.cerro - b.t0) / 1000 : null;
    check(juego, "el show cierra, a la misma hora que en 2D (un segundo de margen)", b.cerro2 && dur3 !== null && dur2 !== null && Math.abs(dur3 - dur2) <= 1,
      `${dur3 === null ? "sin cierre" : `${dur3.toFixed(1)} s`} contra ${dur2 === null ? "sin cierre" : `${dur2.toFixed(1)} s`}`);
    check(juego, "el relator termina con lo mismo que en 2D", ultimo(b.relator) === ultimo(a.relator), `"${ultimo(b.relator)}" contra "${ultimo(a.relator)}"`);
    check(juego, "el lector de pantalla oye lo mismo que en 2D", JSON.stringify(b.lector) === JSON.stringify(a.lector), `${b.lector.length} contra ${a.lector.length} anuncios`);
    const ganador = a.pose && a.pose.names[a.pose.winners[0]];
    const pila = (x) => [...x.relator, ...x.lector].join(" | ");
    const nombre = (ganador || "").split(/\s+/)[0] || "";
    check(juego, "el ganador es el de la escena, en las dos", !!nombre && JSON.stringify(a.pose?.winners) === JSON.stringify(b.pose?.winners) && pila(a).includes(nombre) && pila(b).includes(nombre), ganador || "sin escena");
    check(juego, "sin errores con el 3D y después", !b.errores.length && !b.excepciones.length, [...b.errores, ...b.excepciones][0] || "");
  }
} finally {
  await browser.close();
}

const fallas = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - fallas.length} de ${checks.length} comprobaciones pasan`);
process.exit(fallas.length ? 1 : 0);
