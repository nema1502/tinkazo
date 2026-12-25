#!/usr/bin/env node
/**
 * El recorrido de la pantalla del mundo después de sellar (`?mundo=1`, docs/ux.md, Después de sellar): un evento entero de tres
 * premios, con la red cortada en el medio, con alguien que no está y que después vuelve, y con una recarga en cada estado. Y la
 * demo, de punta a punta. En cada paso saca una captura y mide:
 *
 * 1. Que no se vea nada de la página de antes: todo lo que se lee o se toca es del mundo, de la cabecera o de la pantalla del show.
 * 2. Que la tecla diga lo que toca en ese estado, y que haya una sola.
 * 3. Que nada salga de la pantalla de costado, y que lo que se toca mida 44 px o más.
 * 4. Que con la red cortada el motivo se lea arriba de la tecla, y que al volver internet se llegue al juego sin recargar.
 * 5. Que si la escena de quien ganó tarda, el lugar siga ahí y se abra en ese mismo toque. Y que si no baja, Ver a todos deje el
 *    resultado a la vista en la página de siempre.
 * 6. Que la marca de No está, en la foto de quienes ganaron, se lea entera en la pantalla.
 *
 * El número público es de verdad. Se sortea sin cuenta, así que el sitio se arma con esa salida prendida:
 *
 *   VITE_INGRESO_PLAN_B=1 pnpm build && pnpm preview &
 *   CDP_PORT=9841 node scripts/audit-mundo-despues.mjs [--base http://localhost:4173] [--vistas compu,celular] [--tema dark] [--out capturas]
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";

const opt = (nombre, def) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : def;
};
const BASE = opt("base", "http://localhost:4173").replace(/\/$/, "");
const TEMA = opt("tema", "dark");
const SALIDA = opt("out", "capturas-mundo");
const TODAS = { compu: [1366, 768, 1], celular: [390, 844, 2], chico: [320, 568, 2], angosto: [360, 640, 2], tele: [1920, 1080, 1] };
const VISTAS = opt("vistas", "compu,celular").split(",");
const GENTE = ["Ana Rojas", "Beto Mamani", "Carla Suárez", "Diego Flores", "Elena Condori", "Franco Paz", "Gabriela Villca", "Hugo Choque", "Isabel Arce", "Jorge Mendoza"];
const PREMIOS = ["Termo", "Polera", "Bici"];
const TOPE_MS = 60_000;

mkdirSync(SALIDA, { recursive: true });
let mal = 0;
const anotar = (paso, bien, detalle = "") => {
  if (!bien) mal++;
  console.log(`  ${bien ? "✓" : "✗"} ${paso}${detalle ? `: ${detalle}` : ""}`);
};

/** Lo que se ve y no es del mundo, de la cabecera ni del show; lo que se sale de costado; y los blancos chicos. */
const MIRAR = `JSON.stringify((() => {
  const caja = (e) => e.getBoundingClientRect();
  const arriba = (e) => { const r = caja(e), q = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return q !== null && (e.contains(q) || q.contains(e)); };
  const seVe = (e) => caja(e).width > 3 && caja(e).height > 3 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && arriba(e);
  const dice = (e) => (e.id || String(e.className).split(" ")[0]) + " " + (e.getAttribute("aria-label") || e.textContent).trim().slice(0, 30);
  const seLee = (e) => e.matches("button, a, input, select, summary, img, canvas") || [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
  const show = document.querySelector(".sg"), nuestro = show ? ".sg" : ".mu-hoja, .mu-ventana, header, .toast";
  const deAntes = [...document.querySelectorAll("body *")].filter((e) => !e.closest(nuestro) && seLee(e) && seVe(e)).map(dice);
  const zona = document.querySelector("dialog[open]") || show || document;
  const tocables = [...zona.querySelectorAll("button, summary")].filter(seVe);
  return {
    deAntes: deAntes.slice(0, 6),
    chicos: tocables.filter((e) => caja(e).width < 43.5 || caja(e).height < 43.5).map(dice),
    afuera: tocables.filter((e) => (caja(e).left < -1 || caja(e).right > innerWidth + 1) && !e.closest(".mu-repisa")).map(dice),
    ancho: document.documentElement.scrollWidth - innerWidth,
    tecla: [...document.querySelectorAll("#mundo-sigue, #btn-freeze, #mundo-traer")].filter((e) => e.checkVisibility()).map((e) => e.textContent.trim()),
  };
})())`;

const browser = await launch({ port: Number(process.env.CDP_PORT || 9222), width: 1440, height: 1000, exige3D: false });
/** Una página con sus pasos: cada uno espera lo suyo con tope y dice en cuál se quedó. */
async function abrir(vista, ruta, nombre) {
  const page = await browser.open("about:blank"), [ancho, alto, escala] = TODAS[vista], cel = ancho < 700;
  await page.send("Network.enable");
  await page.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: escala, mobile: cel });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: cel });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: "try { sessionStorage.setItem('tinkazo.sin-cuenta', '1'); } catch {}" });
  await page.send("Page.navigate", { url: `${BASE}${ruta}` });
  let van = 0;
  const p = {
    page,
    async hasta(expresion, que, ms = TOPE_MS) {
      if (!(await page.waitFor(expresion, ms)).ok) throw new Error(`no llegó ${que}`);
    },
    async tocar(selector) {
      if (!(await enLaPagina(page, (s) => { const e = document.querySelector(s); e?.click(); return !!e; }, selector))) throw new Error(`no está ${selector}`);
      await sleep(900);
    },
    async mirar(paso, tecla = null) {
      van++;
      const m = JSON.parse(await page.eval(MIRAR));
      await page.screenshot(join(SALIDA, `${nombre}-${vista}-${String(van).padStart(2, "0")}-${paso.replaceAll(" ", "-")}.png`));
      const problemas = [
        ...(m.deAntes.length ? [`se ve lo de antes (${m.deAntes.join(", ")})`] : []),
        ...(m.chicos.length ? [`blancos chicos (${m.chicos.join(", ")})`] : []),
        ...(m.afuera.length ? [`se sale (${m.afuera.join(", ")})`] : []),
        ...(m.ancho > 0 ? [`corre de costado ${m.ancho} px`] : []),
        ...(tecla && (m.tecla.length !== 1 || !m.tecla[0].startsWith(tecla)) ? [`la tecla dice ${m.tecla.join(" y ")}, y tocaba ${tecla}`] : []),
      ];
      anotar(`${vista}, ${paso}`, problemas.length === 0, problemas.join(". "));
    },
    async recargar(paso, tecla) {
      await page.send("Page.reload");
      await sleep(1500);
      await p.hasta(`document.querySelector(".mu-sigue-t")?.textContent.startsWith(${JSON.stringify(tecla)}) || document.getElementById("btn-freeze")?.textContent.startsWith(${JSON.stringify(tecla)})`, `${tecla} después de recargar`);
      await sleep(700);
      await p.mirar(paso, tecla);
    },
    /** El show, hasta quien ganó, y de vuelta al lugar. */
    async ganador(cual, tecla, lanzar = true) {
      if (lanzar) await p.tocar("#mundo-sigue");
      await p.hasta("document.querySelector('.sg.sg-lista')", `quien ganó ${cual}`);
      await sleep(2500);
      await p.mirar(`gano ${cual}`);
      await p.tocar(".sg-x");
      await p.mirar(`el lugar con ${cual}`, tecla);
    },
    red: (si) => page.send("Network.emulateNetworkConditions", { offline: !si, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }),
  };
  return p;
}
const ESPERA_ABIERTA = "document.querySelector('.espera')";
const cerrarLaEspera = (p) => p.page.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true").then(() => sleep(900));
/** Lo que pasa con el sorteo, a la vista y entero arriba de la tecla. No alcanza con que repita lo que ella ya dice. */
const MOTIVO = `[...document.querySelectorAll("#tecla .txstatus")].some((e) => { const r = e.getBoundingClientRect(), tecla = document.getElementById("mundo-sigue"), t = tecla.getBoundingClientRect(), dice = e.textContent.trim(); return e.checkVisibility() && dice.length > 10 && dice !== tecla.textContent.trim() && r.height > 20 && r.top >= 0 && r.bottom <= t.top + 1; })`;
/** Volver a probar a mano, si ya lo pide. Si no, el número se sigue pidiendo solo. */
const REINTENTAR = `(() => { const b = document.getElementById("mundo-sigue"); if (b && !b.disabled && b.textContent.trim().startsWith("Reintentar")) b.click(); return !!document.querySelector(".sg.sg-lista"); })()`;
const NACIO = "document.querySelector('.mu-sigue-t')?.textContent === 'Ver el juego'";

async function sellar(p) {
  await p.tocar("#btn-freeze");
  await p.hasta("document.body.hasAttribute('data-mundo-despues')", "la lista sellada");
  await sleep(1200);
  if (await p.page.eval(`!!${ESPERA_ABIERTA}`)) await cerrarLaEspera(p);
}

async function evento(vista) {
  const p = await abrir(vista, `/?mundo=1&instant=1&lead=30&lang=es&theme=${TEMA}#sortear`, "evento");
  await p.hasta("document.body.hasAttribute('data-mundo-vivo')", "la mesa");
  await enLaPagina(p.page, (lista) => { const ta = document.getElementById("ta"); ta.value = lista; ta.dispatchEvent(new Event("input", { bubbles: true })); }, GENTE.join("\n"));
  await p.tocar("#mundo-premio-mas");
  for (const premio of PREMIOS) {
    await enLaPagina(p.page, (dice) => { const e = document.getElementById("mundo-premio-nombre"); e.value = dice; e.form.requestSubmit(); }, premio);
    await sleep(700);
  }
  await p.tocar("dialog[open] .mu-cerrar");
  await p.mirar("la mesa", "Sortear");
  await sellar(p);
  await p.mirar("sellada", "Falta un momento");
  await p.recargar("sellada y recargada", "Falta un momento");
  await p.tocar("#mundo-sigue");
  await p.hasta(ESPERA_ABIERTA, "el viaje");
  await cerrarLaEspera(p);
  await p.tocar("#mundo-abrir-detalles");
  await p.mirar("detalles");
  await p.tocar("dialog[open] .mu-cerrar");
  await p.hasta(NACIO, "la hora del número", 90_000);
  await p.recargar("con el número listo, recargado", "Ver el juego");
  await sleep(4000);
  await p.red(false);
  await p.tocar("#mundo-sigue");
  await p.hasta(MOTIVO, "el motivo arriba de la tecla, sin internet");
  await p.mirar("sin internet", "Esperando el número");
  await p.red(true);
  await p.hasta(REINTENTAR, "el juego al volver internet, sin recargar");
  await p.ganador("el primero", "El que sigue: Polera", false);
  await p.recargar("uno, recargado", "El que sigue: Polera");
  await p.ganador("el segundo", "El que sigue: Bici");
  await p.ganador("el tercero", "Otro sorteo");
  await p.recargar("los tres, recargado", "Otro sorteo");
  await p.tocar("#mundo-lado-todos");
  await p.hasta("document.querySelectorAll('.sg-todos.sg-lista .sg-tabla li').length === 3", "todos juntos");
  await sleep(3500);
  await p.mirar("todos juntos");
  // La marca de No está sale en el bloque de cada quien: también la de quien está en la punta entra entera, y otro toque la saca.
  for (const n of [1, 2, 3]) {
    await p.tocar(`.sg-tabla li:nth-child(${n}) .sg-marca button`);
    // El cartelito al lado del nombre, el botón que la vuelve a poner (en el celular, el de abajo, que pregunta quién) y la línea: a la vista, y sin nada que los pise ni los corte.
    const mal = await enLaPagina(p.page, () => {
      const seVe = (e) => e?.checkVisibility({ opacityProperty: true, visibilityProperty: true }), suyo = document.querySelector(".sg-falto")?.closest("li")?.querySelector(".sg-marca button");
      const piezas = { "el cartelito": document.querySelector(".sg-tabla .sg-falto"), "la línea": document.querySelector(".sg-falta-dice"), "el botón": [suyo, document.querySelector("#sg-falta-abre")].find(seVe) };
      return Object.entries(piezas).flatMap(([cual, e]) => {
        if (!seVe(e)) return [`${cual} no está`];
        const r = e.getBoundingClientRect(), hay = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) return [`${cual} se sale`];
        return e.contains(hay) ? [] : [`${cual} queda debajo de ${hay?.id || hay?.className || "nada"}`];
      }).join(", ");
    });
    anotar(`${vista}, la marca de No está, bloque ${n}`, mal === "", mal);
    await p.mirar(`no esta en la foto ${n}`);
    await p.tocar(`.sg-tabla li:nth-child(${n}) .sg-marca button`);
  }
  await p.tocar(".sg-x");
  await p.tocar("#mundo-salieron .mu-salio:nth-of-type(2)");
  await p.mirar("quien se llevo la polera");
  await p.tocar("#mundo-persona #mundo-no-esta");
  await p.mirar("no esta");
  await p.tocar("#mundo-persona .mu-cerrar");
  await p.mirar("lo que falta sortear de nuevo", "Sortear de nuevo: Polera");
  await p.tocar("#mundo-sigue");
  await p.mirar("se sortea de nuevo", "Sortear");
  await p.recargar("se sortea de nuevo, recargado", "Sortear");
  await sellar(p);
  await p.mirar("reemplazo sellado", "Falta un momento");
  await p.hasta(NACIO, "el número del reemplazo", 90_000);
  await p.ganador("el reemplazo", "Otro sorteo");
  await p.recargar("el reemplazo, recargado", "Otro sorteo");
  await p.tocar("#mundo-salieron .mu-salio:nth-of-type(3)");
  await p.tocar("#mundo-volvio");
  await p.mirar("volvio, la pregunta");
  await p.tocar("#mundo-volvio-si");
  await p.mirar("volvio", "Otro sorteo");
  // La escena tarda: el botón que se tocó lo dice, la tecla sigue con lo suyo y se abre sola cuando llega.
  const frenadas = [];
  p.page.ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Fetch.requestPaused") frenadas.push(m.params.requestId);
  });
  await p.page.send("Fetch.enable", { patterns: [{ urlPattern: "*/assets/show-*.js" }] });
  await p.recargar("la escena tarda", "Otro sorteo");
  await p.tocar("#mundo-lado-todos");
  await sleep(3000);
  await p.mirar("abriendo", "Otro sorteo");
  anotar(`${vista}, la escena tarda, el lugar sigue`, frenadas.length > 0 && (await p.page.eval("document.body.hasAttribute('data-mundo-vivo') && document.getElementById('mundo-lado-todos').textContent.trim() === 'Abriendo'")));
  for (const requestId of frenadas) await p.page.send("Fetch.continueRequest", { requestId });
  await p.page.send("Fetch.disable");
  await p.hasta("document.querySelector('.sg-todos.sg-lista')", "todos juntos, cuando llega la escena");
  await p.tocar(".sg-x");
  // Sin la escena: el módulo no llega después de recargar.
  await p.page.send("Network.setBlockedURLs", { urls: ["*/assets/show-*.js"] });
  await p.recargar("sin la escena", "Otro sorteo");
  await p.tocar("#mundo-lado-todos");
  await p.hasta("!document.body.hasAttribute('data-mundo-vivo') && document.querySelector('#winner-cards')?.checkVisibility()", "el resultado en la página de siempre");
  await p.page.screenshot(join(SALIDA, `evento-${vista}-sin-la-escena.png`));
  anotar(`${vista}, sin la escena, Ver a todos`, await p.page.eval("document.getElementById('winner-cards').textContent.length > 20 && document.activeElement?.closest('#sec-draw') !== null"));
  await p.page.send("Page.close").catch(() => undefined);
}

async function demo(vista) {
  const p = await abrir(vista, `/?mundo=1&demo=race&instant=1&lead=9&lang=es&theme=${TEMA}`, "demo");
  await p.hasta("document.body.hasAttribute('data-mundo-despues')", "la demo sellada");
  await sleep(1200);
  if (await p.page.eval(`!!${ESPERA_ABIERTA}`)) await cerrarLaEspera(p);
  await p.mirar("sellada", "Falta un momento");
  await p.hasta("document.querySelector('.sg.sg-lista')", "quien ganó en la demo");
  await sleep(2500);
  await p.mirar("gano");
  await p.tocar(".sg-x");
  await p.mirar("el lugar", "Entrar");
  await p.page.send("Page.close").catch(() => undefined);
}

try {
  for (const vista of VISTAS) for (const [nombre, recorrer] of [["la demo", demo], ["el evento", evento]]) {
    console.log(`\n${nombre}, ${vista}`);
    await recorrer(vista).catch((e) => anotar(`${nombre}, ${vista}`, false, e.message));
  }
} finally {
  await browser.close();
}
console.log(mal ? `\nRECHAZADO: ${mal} cosas mal` : "\nAPROBADO: nada de la página de antes, y la tecla dice siempre lo que sigue");
process.exit(mal ? 1 : 0);
