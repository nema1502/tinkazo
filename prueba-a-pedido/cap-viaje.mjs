// Capturas del viaje al juego (#626). Dos partes, cada una en su turno:
//   --parte hoja   la hoja de contactos (claro y oscuro) y las tiras de cada escena, con el servidor de desarrollo
//   --parte real   cada escena en la página de verdad (la frase grande, la llegada y el celular de quien mira), con el
//                  tiempo de verdad, la postal quieta y las pantallas apretadas, con `vite preview` sobre el armado
// Levanta y cierra sus propios servidores y su Chrome por su número de proceso. Cada espera corta a los 60 s.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const parte = opt("--parte", "hoja");
const raiz = resolve(import.meta.dirname, "..");
const out = join(raiz, ".tmp-agente", "capturas-viaje");
mkdirSync(out, { recursive: true });
const TOPE = 60_000;
const log = (...a) => console.log(...a);
const fallas = [];
const hechas = [];

const ESCENAS = ["carreton", "toborochi", "comparsa", "cordillera", "patio", "fiesta"];
const LLEGADAS = { carreton: "wheel", toborochi: "toborochi", cordillera: "race", patio: "trompo", fiesta: "pinata" };
const TEMAS = { claro: "light", oscuro: "dark" };
const VISTAS = { celular: { ancho: 390, alto: 844, dpr: 2, celular: true }, compu: { ancho: 1366, alto: 768, dpr: 1, celular: false } };

const servidores = [];
function levantar(argsVite) {
  const p = spawn(process.execPath, [join(raiz, "node_modules", "vite", "bin", "vite.js"), ...argsVite], { cwd: raiz, stdio: "ignore" });
  servidores.push(p);
  return p;
}
function cerrarTodo() {
  for (const p of servidores) {
    try {
      if (process.platform === "win32") spawn("taskkill", ["/PID", String(p.pid), "/T", "/F"], { stdio: "ignore" });
      else p.kill();
    } catch {
      /* ya cerrado */
    }
  }
}
process.once("exit", cerrarTodo);

async function esperarServidor(base) {
  for (let i = 0; i < 300; i++) {
    try {
      if ((await fetch(base)).ok) return true;
    } catch {
      /* todavía no */
    }
    await sleep(200);
  }
  return false;
}

const browser = await launch({ port: Number(process.env.CDP_PORT || 9781), width: 1366, height: 900 });

async function pestana({ ancho, alto, dpr, celular }, tema, extra = []) {
  const page = await browser.open("about:blank", { ventana: true });
  await page.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: dpr, mobile: celular, screenWidth: ancho, screenHeight: alto });
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: tema }, ...extra] });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  return page;
}
async function cerrar(page) {
  try {
    await page.send("Page.close");
  } catch {
    /* ya cerrada */
  }
}
async function esperar(page, expr, paso, tope = TOPE) {
  const r = await page.waitFor(expr, tope);
  if (!r.ok) {
    fallas.push(paso);
    log(`  x no llegó: ${paso}`);
  }
  return r.ok;
}
async function foto(page, nombre, clip) {
  const { data } = await page.send("Page.captureScreenshot", clip ? { format: "png", clip: { ...clip, scale: 1 }, captureBeyondViewport: true } : { format: "png" });
  writeFileSync(join(out, `${nombre}.png`), Buffer.from(data, "base64"));
  hechas.push(`${nombre}.png`);
  log(`  ok ${nombre}.png`);
}
/** El rectángulo de un elemento, en la página. */
const rect = (page, sel) =>
  page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; })()`);

/* ------------------------------------------------------------------ la hoja */

async function hoja() {
  const PUERTO = 5199;
  const base = `http://localhost:${PUERTO}`;
  levantar(["--port", String(PUERTO), "--strictPort"]);
  if (!(await esperarServidor(`${base}/muestras/viaje.html`))) throw new Error("el servidor de desarrollo no levantó");
  const abrir = async (vista, tema, q) => {
    const page = await pestana(VISTAS[vista], TEMAS[tema]);
    await page.send("Page.navigate", { url: `${base}/muestras/viaje.html?theme=${TEMAS[tema]}&lang=es&${q}` });
    const ok = await esperar(page, "document.body.dataset.lista === '1'", `hoja ${vista} ${tema} ${q}`);
    return ok ? page : (await cerrar(page), null);
  };
  // La hoja entera, en los dos temas.
  for (const tema of Object.keys(TEMAS)) {
    log(`hoja ${tema}`);
    const page = await abrir("compu", tema, "t=1");
    if (!page) continue;
    await sleep(500);
    const alto = await page.eval("Math.ceil(document.documentElement.scrollHeight)");
    await foto(page, `hoja-${tema}`, { x: 0, y: 0, width: 1366, height: alto });
    await cerrar(page);
  }
  // Las tiras: seis cuadros de cada escena, en celular y compu, claro y oscuro.
  const TIRAS = {
    tira: { fase: "paso", t: "0,0.25,0.5,0.75,1,1.25" },
    "tira-suceso": { fase: "paso", t: "4,4.15,4.3,4.45,4.6,4.75" },
    "tira-llegada": { fase: "llegada", t: "0,0.2,0.4,0.6,0.8,1" },
  };
  for (const id of ESCENAS) {
    for (const vista of Object.keys(VISTAS)) {
      for (const tema of Object.keys(TEMAS)) {
        for (const [nombre, { fase, t }] of Object.entries(TIRAS)) {
          if (fase === "llegada" && !LLEGADAS[id]) continue;
          const lugar = vista === "celular" ? "celular" : "grande";
          const page = await abrir(vista, tema, `escena=${id}&fase=${fase}&lugar=${lugar}&tira=${t}`);
          if (!page) continue;
          await sleep(300);
          const r = await rect(page, ".mv-tira");
          if (r) await foto(page, `${nombre}-${id}-${vista}-${tema}`, r);
          else fallas.push(`sin tira ${nombre} ${id} ${vista} ${tema}`);
          await cerrar(page);
        }
      }
    }
  }
}

/* ------------------------------------------------------------------ la página de verdad */

const GENESIS = 1692803367;
const rondaDentroDe = (s) => Math.floor((Date.now() / 1000 + s - GENESIS) / 3) + 1;
const fragmento = (d) => `#espectador=${Buffer.from(JSON.stringify({ v: 1, ...d }), "utf8").toString("base64url")}`;
const NOMBRES = ["Ana Rojas", "Beto Mamani", "Nora Flores", "Dani Quispe", "Eva Choque", "Fito Vargas", "Gaby Torrez", "Hugo Condori"];
const RPC = ["*soroban-testnet.stellar.org*", "*rpc.ankr.com*"];
const FRANJA_GRANDE = ".espera .espera-reloj .espera-viva[data-version='viaje']";

async function real() {
  const PUERTO = 4199;
  const base = `http://localhost:${PUERTO}`;
  levantar(["preview", "--port", String(PUERTO), "--strictPort"]);
  if (!(await esperarServidor(base))) throw new Error("vite preview no levantó");

  /** La espera en grande de la herramienta, con una escena sola o con el tiempo de verdad. */
  const grande = async (vista, tema, q, extra = []) => {
    const page = await pestana(VISTAS[vista], TEMAS[tema], extra);
    await page.send("Page.navigate", { url: `${base}/?lang=es&theme=${TEMAS[tema]}&espera=viaje&${q}` });
    if (!(await esperar(page, "document.querySelector('#btn-draw .espera-viva')", `${q} ${vista} ${tema}: el botón`))) return (await cerrar(page), null);
    await page.eval("document.getElementById('btn-espera')?.click()");
    if (!(await esperar(page, `document.querySelector(${JSON.stringify(FRANJA_GRANDE)} + ' .v-postal')`, `${q} ${vista} ${tema}: la franja`))) return (await cerrar(page), null);
    return page;
  };

  // Cada escena sola, en su bucle y en su llegada, en la frase grande.
  for (const id of ESCENAS) {
    const juego = LLEGADAS[id] ?? "race";
    for (const vista of Object.keys(VISTAS)) {
      for (const tema of Object.keys(TEMAS)) {
        log(`grande ${id} ${vista} ${tema}`);
        let page = await grande(vista, tema, `demo=${juego}&lead=40&escena=${id}`);
        if (page) {
          await sleep(1500);
          await foto(page, `grande-${id}-${vista}-${tema}`);
          await cerrar(page);
        }
        if (!LLEGADAS[id]) continue;
        page = await grande(vista, tema, `demo=${juego}&lead=40&escena=${id}&casi=1`);
        if (page) {
          await sleep(1600);
          await foto(page, `grande-llegada-${id}-${vista}-${tema}`);
          await cerrar(page);
        }
      }
    }
  }

  // El celular de quien mira, con la versión en el enlace.
  for (const id of ESCENAS) {
    for (const tema of Object.keys(TEMAS)) {
      const page = await pestana(VISTAS.celular, TEMAS[tema]);
      await page.send("Network.enable");
      await page.send("Network.setBlockedURLs", { urls: RPC });
      const frag = fragmento({ r: rondaDentroDe(40), g: LLEGADAS[id] ?? "race", p: "normal", w: 1, z: "Una polera", n: NOMBRES, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "999999", a: "viaje" });
      await page.send("Page.navigate", { url: `${base}/?theme=${TEMAS[tema]}&lang=es&escena=${id}${frag}` });
      if (await esperar(page, `document.querySelector(${JSON.stringify(".espectador .espera-reloj .espera-viva[data-version='viaje'] .v-postal")})`, `mira ${id} ${tema}`)) {
        await sleep(1200);
        await foto(page, `mira-${id}-celular-${tema}`);
      }
      await cerrar(page);
    }
  }

  // Con el tiempo de verdad: el paseo, un cambio de postal con las parabas en el aire y Ya casi.
  for (const juego of ["race", "wheel", "toborochi", "trompo", "pinata"]) {
    log(`real ${juego}`);
    const page = await grande("compu", "oscuro", `demo=${juego}&lead=26`);
    if (!page) continue;
    await sleep(800);
    await foto(page, `real-${juego}-compu-oscuro-momento`);
    // El borde de 8 s: la postal cambia cuando quedan 21 s.
    if (await esperar(page, `(() => { const r = document.querySelector('.espera .espera-reloj'); return r && Number(r.dataset.faltan) <= 21; })()`, `real ${juego}: el cambio`)) {
      await sleep(150);
      await foto(page, `real-${juego}-compu-oscuro-cambio`);
      if (juego === "race") {
        for (let k = 0; k < 6; k++) {
          await foto(page, `tira-cambio-compu-oscuro-${k + 1}`);
          await sleep(150);
        }
      }
    }
    if (await esperar(page, `document.querySelector(${JSON.stringify(FRANJA_GRANDE)})?.dataset.fase === 'casi'`, `real ${juego}: Ya casi`)) {
      await sleep(700);
      await foto(page, `real-${juego}-compu-oscuro-casi`);
    }
    await cerrar(page);
  }

  // La postal quieta, con el movimiento reducido.
  for (const id of ESCENAS) {
    const page = await grande("compu", "claro", `demo=${LLEGADAS[id] ?? "race"}&lead=40&escena=${id}`, [{ name: "prefers-reduced-motion", value: "reduce" }]);
    if (!page) continue;
    await sleep(800);
    await foto(page, `quieta-${id}-compu-claro`);
    await cerrar(page);
  }

  // Apretada: 1280 x 720 con 8, 18, 50 y 80 nombres, el zoom al 200 %, un celular de 320 y el celular acostado.
  for (const tema of Object.keys(TEMAS)) {
    for (const n of [8, 18, 50, 80]) {
      const page = await pestana({ ancho: 1280, alto: 720, dpr: 1, celular: false }, TEMAS[tema]);
      await page.send("Page.navigate", { url: `${base}/?lang=es&theme=${TEMAS[tema]}&espera=viaje&demo=race&lead=40&n=${n}` });
      if (await esperar(page, "document.querySelector('#btn-draw .espera-viva')", `apretado ${n} ${tema}`)) {
        await page.eval("document.getElementById('btn-espera')?.click()");
        await sleep(2500);
        await foto(page, `apretado-1280x720-n${n}-${tema}`);
      }
      await cerrar(page);
    }
    const zoom = await pestana({ ancho: 683, alto: 384, dpr: 2, celular: false }, TEMAS[tema]);
    await zoom.send("Page.navigate", { url: `${base}/?lang=es&theme=${TEMAS[tema]}&espera=viaje&demo=race&lead=40` });
    if (await esperar(zoom, "document.querySelector('#btn-draw .espera-viva')", `zoom ${tema}`)) {
      await zoom.eval("document.getElementById('btn-espera')?.click()");
      await sleep(2500);
      await foto(zoom, `zoom200-${tema}`);
    }
    await cerrar(zoom);
    for (const [nombre, tam] of [["celular-320", { ancho: 320, alto: 568, dpr: 2, celular: true }], ["celular-h", { ancho: 844, alto: 390, dpr: 2, celular: true }]]) {
      const page = await pestana(tam, TEMAS[tema]);
      await page.send("Network.enable");
      await page.send("Network.setBlockedURLs", { urls: RPC });
      const frag = fragmento({ r: rondaDentroDe(40), g: "race", p: "normal", w: 1, z: "Una polera", n: NOMBRES, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "999999", a: "viaje" });
      await page.send("Page.navigate", { url: `${base}/?theme=${TEMAS[tema]}&lang=es${frag}` });
      if (await esperar(page, "document.querySelector('.espectador .espera-reloj')", `${nombre} ${tema}`)) {
        await sleep(2000);
        await foto(page, `${nombre}-${tema}`);
      }
      await cerrar(page);
    }
  }
}

try {
  if (parte === "hoja") await hoja();
  else await real();
} catch (e) {
  fallas.push(String(e?.message ?? e));
  log("ERROR", e);
} finally {
  await browser.close?.();
  try {
    if (process.platform === "win32") spawn("taskkill", ["/PID", String(browser.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    /* ya cerrado */
  }
  cerrarTodo();
}
writeFileSync(join(out, `lista-${parte}.txt`), hechas.join("\n") + (fallas.length ? `\n\nFALLAS:\n${fallas.join("\n")}` : "") + "\n");
log(fallas.length ? `\nFALLAS: ${fallas.length}\n${fallas.join("\n")}` : `\nTodo llegó: ${hechas.length} capturas.`);
process.exit(fallas.length ? 1 : 0);
