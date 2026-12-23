#!/usr/bin/env node
/**
 * Una noche entera con su nombre (#535, #751), con la sala y tres celulares a la vez.
 *
 * Quien organiza le pone un nombre al enlace y lo manda. Tres celulares entran escribiendo la dirección a mano, cada uno a su manera. La
 * sala ve cuántos son, sortea, y los tres siguen el sorteo. Después se termina y la misma dirección lo dice. El servicio de enlaces corre
 * acá con su código de verdad (`lib/servicio-enlaces-de-verdad.mjs`). El sello es inventado y los servicios que leen Stellar quedan
 * cortados: no se graba nada ni se le pide nada a nadie. El número sale de la fuente pública.
 *
 *   CDP_PORT=9773 node scripts/probar-nombres.mjs [--out carpeta] [--mundo] [--solo-paginas]
 *
 * `--mundo`: con la cara nueva. `--solo-paginas`: solo las capturas de la página de una dirección que no existe y de elegir el nombre.
 * Sale con 1 si algo falla.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "vite";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { servicioDeVerdad } from "./lib/servicio-enlaces-de-verdad.mjs";

const args = process.argv.slice(2);
const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : "docs/capturas/nombres";
const mundo = args.includes("--mundo") ? "&mundo=1" : "";
const soloPaginas = args.includes("--solo-paginas");
const NOMBRES = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Inés Roca", "Juan Choque", "Karen Suárez", "Luis Tapia"];
mkdirSync(out, { recursive: true });

let fallas = 0;
const check = (que, ok, detalle = "") => {
  if (!ok) fallas++;
  console.log(`${ok ? "OK   " : "FALLA"} ${que}${detalle ? ` (${detalle})` : ""}`);
};

const servicio = await servicioDeVerdad(8797);
Object.assign(process.env, { VITE_ENLACES: servicio.url, VITE_NOMBRES: "1" });
const vite = await createServer({ server: { port: 4393, strictPort: true, hmr: false }, logLevel: "error" });
await vite.listen();
const base = "http://localhost:4393";
process.env.TINKAZO_GPU ??= "1";
const chrome = await launch({ port: Number(process.env.CDP_PORT || 9773), extra: ["--enable-unsafe-swiftshader"], exige3D: false });
const CORTADOS = ["soroban", "rpc.ankr.com", "horizon", "friendbot", "lightsail", "p.tinkazo.app", "pm.tinkazo.app", "cuenta.tinkazo.app", "c.tinkazo.app", "pollar"].map((x) => `https://*${x}*`);

async function ventana({ ancho, alto, celular = false, zoom = 1 }) {
  const p = await chrome.open("about:blank", { ventana: true });
  await p.send("Network.enable");
  await p.send("Network.setBlockedURLs", { urls: CORTADOS });
  await medir(p, { ancho, alto, celular, zoom });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  return p;
}
const medir = (p, { ancho, alto, celular = false, zoom = 1 }) =>
  p.send("Emulation.setDeviceMetricsOverride", { width: Math.round(ancho / zoom), height: Math.round(alto / zoom), deviceScaleFactor: zoom, mobile: celular, screenWidth: ancho, screenHeight: alto });

/** La foto dice tinkazo.app donde la página dice la dirección de esta máquina: es lo que va a verse publicado. */
async function foto(p, nombre) {
  await p.eval(`(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (w.currentNode.data.includes("localhost:4393")) w.currentNode.data = w.currentNode.data.replaceAll("localhost:4393", "tinkazo.app"); })()`);
  await sleep(250);
  await p.screenshot(join(out, `${nombre}.png`));
}
async function esperar(p, que, expresion, ms = 45_000) {
  const r = await p.waitFor(expresion, ms);
  if (!r.ok) {
    await p.screenshot(join(out, "trabado.png")).catch(() => undefined);
    throw new Error(`no llegó: ${que} (${ms / 1000} s). ${p.exceptions.slice(-3).join(" | ").slice(0, 600)}`);
  }
}
/** Toca un Mandar y devuelve lo que se iba a mandar, sin abrir nada. */
const loQueManda = (p, sel) =>
  enLaPagina(p, async (selector) => {
    let dicho = "";
    const antes = window.open;
    window.open = (u) => { dicho = u; return { opener: null }; };
    document.querySelector(selector).click();
    await new Promise((r) => setTimeout(r, 300));
    window.open = antes;
    return decodeURIComponent(dicho);
  }, sel);
const texto = (p, sel) => p.eval(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ""`);
/** Lo que se sale de costado o queda chico para el dedo, en lo que se ve. */
const REVISA = (dentro) => `(() => {
  const c = document.querySelector(${JSON.stringify(dentro)}); if (!c) return ["no está"];
  const malos = document.documentElement.scrollWidth > innerWidth + 1 ? ["la página se corre de costado"] : [];
  for (const e of c.querySelectorAll("button, input, a, .nom-placa, h1, p")) {
    const r = e.getBoundingClientRect(); if (!r.width) continue;
    if (r.left < -1 || r.right > innerWidth + 1) malos.push(e.className + " se sale");
    if (e.matches("button, input") && r.height < 44) malos.push((e.textContent || e.id) + " mide " + Math.round(r.height));
  }
  return malos;
})()`;
const revisar = async (p, que, dentro) => {
  const malos = await p.eval(REVISA(dentro));
  check(`${que}: nada se corta y todo se puede tocar`, malos.length === 0, malos.slice(0, 4).join(", "));
};

try {
  /* ---------------------------------------------------------------- una dirección que no existe */
  const suelta = await ventana({ ancho: 390, alto: 844, celular: true });
  for (const [nombre, m, cola] of [
    ["celular-es", { ancho: 390, alto: 844, celular: true }, "?lang=es&theme=light"],
    ["celular-320-en-oscuro", { ancho: 320, alto: 640, celular: true }, "?lang=en&theme=dark"],
    ["compu-es", { ancho: 1366, alto: 768 }, "?lang=es&theme=light"],
    ["zoom-200", { ancho: 1362, alto: 632, zoom: 2 }, "?lang=es&theme=light"],
  ]) {
    await medir(suelta, m);
    await suelta.send("Page.navigate", { url: `${base}/feria-que-no-esta${cola}` });
    await esperar(suelta, "que diga que no hay nada", `document.getElementById("n")?.dataset.estado === "no-existe"`);
    await revisar(suelta, `no existe, ${nombre}`, "#n");
    await foto(suelta, `0-no-existe-${nombre}`);
  }
  check("el campo trae lo que se escribió, con el foco puesto", (await suelta.eval(`document.activeElement.id + document.activeElement.value`)) === "n-dirferia-que-no-esta");
  await suelta.send("Page.navigate", { url: `${base}/precios?lang=es` });
  await esperar(suelta, "la página de precios", `document.title.length > 0 && !document.getElementById("n") && document.querySelector("h1")`);
  check("una página del sitio sigue siendo la suya", true);

  /* ---------------------------------------------------------------- la sala le pone un nombre */
  const sala = await ventana({ ancho: 1366, alto: 768 });
  await sala.send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("tinkazo.eventos.testnet", ${JSON.stringify(JSON.stringify([{ id: "1", nombre: "DevFest La Paz", organizer: "G", sorteos: [] }]))});` });
  await sala.send("Page.navigate", { url: `${base}/?lang=es&theme=light${mundo}#sortear` });
  await esperar(sala, "la herramienta", `document.body.dataset.vista === "app" && document.getElementById("btn-invitar")`, 60_000);
  await sleep(2_500);
  await enLaPagina(sala, async (lista) => { const m = await import("/src/ui/participants.ts"); m.setList(lista); const s = await import("/src/state.ts"); s.app.game = "race"; s.setPace("rapido"); }, NOMBRES.join("\n"));
  await esperar(sala, "el botón de invitar", `!document.getElementById("btn-invitar").hidden`, 10_000);
  await sleep(600);
  await foto(sala, "1-la-herramienta");
  // Por dónde pasa Mandar desde que se puede tocar: el nombre y el número llegan después, y no lo tienen que correr.
  await sala.eval(`(() => { window.__altos = []; const mirar = () => { const b = document.querySelector(".jv-invitar [data-mandar]"); if (b && !b.disabled) __altos.push(Math.round(b.getBoundingClientRect().top)); if (!document.querySelector("[data-nom-usar]")) requestAnimationFrame(mirar); }; mirar(); })()`);
  await sala.eval(`document.getElementById("btn-invitar").click()`);
  await esperar(sala, "el QR y el botón del nombre", `document.querySelector(".jv-invitar-qr img")?.hidden === false && document.querySelector("[data-nom-poner]")`);
  await esperar(sala, "que diga que todavía no entró nadie", `document.querySelector(".jv-invitar .nom-cuantos")?.hidden === false`);
  await sleep(500);
  const altos = await sala.eval(`[...new Set(__altos)]`);
  check("Mandar no se corre cuando llegan el nombre y el número", altos.length === 1, altos.join(", "));
  await foto(sala, "2-invitar");
  await sala.eval(`document.querySelector("[data-nom-poner]").click()`);
  await esperar(sala, "que diga que está libre", `document.querySelector(".nom-estado")?.dataset.como === "si"`);
  check("se escribe solo con el nombre del evento", (await texto(sala, ".nom-placa")).endsWith("/devfest-la-paz"), await texto(sala, ".nom-placa"));
  await revisar(sala, "elegir el nombre en la compu", ".jv-invitar");
  await foto(sala, "3-elegir");
  for (const [nombre, m] of [["celular-320", { ancho: 320, alto: 640, celular: true }], ["zoom-200", { ancho: 1362, alto: 632, zoom: 2 }]]) {
    await medir(sala, m);
    await sleep(500);
    await revisar(sala, `elegir el nombre, ${nombre}`, ".jv-invitar");
    await sala.eval(`document.querySelector(".nom").scrollIntoView({ block: "center" })`);
    await foto(sala, `3-elegir-${nombre}`);
  }
  await medir(sala, { ancho: 1366, alto: 768 });
  await sala.eval(`document.querySelector("[data-nom-usar]").click()`);
  await esperar(sala, "el nombre puesto", `document.querySelector("[data-nom-cambiar]")`);
  await sleep(300);
  await foto(sala, "4-puesto");
  const manda = await loQueManda(sala, ".jv-invitar [data-mandar]");
  check("Mandar al grupo lleva la dirección con nombre, sin la clave", manda.includes("/devfest-la-paz") && !manda.includes("#"), manda.slice(-60));
  /* ---------------------------------------------------------------- y a un evento, en la pantalla de compartir */
  await sala.eval(`(async () => {
    const [{ compartirEvento }, { listHash }, q] = await Promise.all([import("/src/ui/compartir.ts"), import("/src/protocol/canonical.ts"), import("/src/protocol/quicknet.ts")]);
    const nombres = ${JSON.stringify(NOMBRES)};
    const s = (n, premio, gano) => ({ v: 1, names: nombres, listHash: q.bytesToHex(listHash(nombres)), sealedAt: 1797900000 + n, prize: premio, round: 25000000 + n, id: String(n), ganadores: [gano] });
    await compartirEvento("Feria de ciencias", [s(1, "Un libro", "Ana Quispe"), s(2, "Una bici", "Beto Rojas")], "es");
  })()`);
  await esperar(sala, "el botón del nombre en compartir", `document.querySelector(".cmp-dlg [data-nom-poner]") && !document.querySelector(".cmp-dlg [data-copiar]").disabled`, 60_000);
  await sleep(600);
  await foto(sala, "4-evento");
  await sala.eval(`document.querySelector(".cmp-dlg [data-nom-poner]").click()`);
  await esperar(sala, "libre, en compartir", `document.querySelector(".cmp-dlg .nom-estado")?.dataset.como === "si"`);
  for (const [nombre, m] of [["compu", { ancho: 1366, alto: 768 }], ["celular-320", { ancho: 320, alto: 640, celular: true }]]) {
    await medir(sala, m);
    await sleep(500);
    await revisar(sala, `el nombre de un evento, ${nombre}`, ".cmp-dlg");
    if (nombre === "compu") check("en la compu, Usar este nombre se ve sin bajar", await sala.eval(`document.querySelector(".cmp-dlg [data-nom-usar]").getBoundingClientRect().bottom <= document.querySelector(".cmp-dlg").getBoundingClientRect().bottom`));
    await foto(sala, `4-evento-elegir-${nombre}`);
  }
  // El nombre de la noche, escrito acá: hoy abre otra cosa, y se dice antes de pasarlo.
  const escribir = (nombre) => enLaPagina(sala, (x) => { const q = document.querySelector(".cmp-dlg .nom input"); q.value = x; q.dispatchEvent(new Event("input")); q.dispatchEvent(new Event("change")); }, nombre);
  await escribir("DevFest La Paz");
  await esperar(sala, "que diga que ese nombre abre otra cosa", `document.querySelector(".cmp-dlg [data-nom-pasar]")`);
  await revisar(sala, "el nombre de otra cosa, celular-320", ".cmp-dlg");
  await foto(sala, "4-evento-de-otra-cosa-celular-320");
  await medir(sala, { ancho: 1366, alto: 768 });
  await sleep(400);
  await foto(sala, "4-evento-de-otra-cosa");
  await escribir("Feria de ciencias");
  await esperar(sala, "libre otra vez, en compartir", `document.querySelector(".cmp-dlg .nom-estado")?.dataset.como === "si"`);
  await sala.eval(`document.querySelector(".cmp-dlg [data-nom-usar]").click()`);
  await esperar(sala, "el evento con su nombre", `document.querySelector(".cmp-dlg [data-nom-cambiar]")`);
  await sleep(300);
  await foto(sala, "4-evento-puesto");
  await sala.eval(`document.querySelector(".cmp-dlg").close()`);
  await suelta.send("Page.navigate", { url: `${base}/feria-de-ciencias?lang=es` });
  await esperar(suelta, "la página del evento", `location.pathname === "/evento.html" && document.body.textContent.includes("Feria de ciencias")`);
  check("la dirección del evento abre su página", true);
  /* ---------------------------------------------------------------- y a una campaña, que abre hasta una hora */
  await sala.eval(`(async () => {
    const [{ crearEnlaceDelQr }, { TEXTOS_SALA_CAMPANA }, { T }] = await Promise.all([import("/src/ui/campana-enlace-qr.ts"), import("/src/campana/textos-sala.ts"), import("/src/i18n.ts")]);
    document.body.insertAdjacentHTML("beforeend", '<div id="ensayo-campana" style="position:fixed;inset:0;z-index:90;background:var(--paper);padding:24px;overflow:auto"></div>');
    const caja = document.getElementById("ensayo-campana");
    window.__campana = (hora, queda) => ({ url: location.origin + "/participar.html?c=cafe-del-centro-k7m2&s=aB3dE6gH&p=pase0000uno1&red=prueba#jDOoY026Kq3n2x37-FP-3g", empresa: "Café del Centro", hora, queda });
    window.__deAhora = window.__campana("20:16", 14 * 60_000);
    window.__enlace = crearEnlaceDelQr({ tx: (k) => TEXTOS_SALA_CAMPANA.es[k] ?? T.es[k] ?? k, esperar: () => () => undefined, vigente: () => window.__deAhora, poner: (b) => caja.append(b), conNombre: true });
    window.__enlace.pintar(window.__deAhora);
  })()`);
  await esperar(sala, "el botón del nombre en la campaña", `document.querySelector("#ensayo-campana [data-nom-poner]")`);
  await sala.eval(`document.querySelector("#ensayo-campana [data-nom-poner]").click()`);
  await esperar(sala, "libre, en la campaña", `document.querySelector("#ensayo-campana .nom-estado")?.dataset.como === "si"`);
  await foto(sala, "4-campana-elegir");
  await sala.eval(`document.querySelector("#ensayo-campana [data-nom-usar]").click()`);
  await esperar(sala, "la campaña con su nombre", `document.querySelector("#ensayo-campana [data-nom-cambiar]")`);
  await foto(sala, "4-campana-puesto");
  await sala.eval(`(() => { const j = JSON.parse(localStorage.getItem("tinkazo.nombres")); const k = Object.keys(j).find((x) => x.startsWith("campana:")); j[k].vence.ms = Date.now() - 1; localStorage.setItem("tinkazo.nombres", JSON.stringify(j)); window.__deAhora = window.__campana("20:31", 14 * 60_000); window.__enlace.pintar(window.__deAhora); })()`);
  await esperar(sala, "que diga que ya no abre", `document.querySelector("#ensayo-campana [data-nom-renovar]")`);
  await revisar(sala, "la campaña vencida", "#ensayo-campana");
  await foto(sala, "4-campana-vencida");
  await sala.eval(`document.querySelector("#ensayo-campana [data-nom-renovar]").click()`);
  await esperar(sala, "que vuelva a abrir", `document.querySelector("#ensayo-campana .nom-estado")?.textContent.includes("20:31")`);
  check("la dirección de una campaña dice hasta cuándo abre, y con un toque abre otra vez", true);
  await sala.eval(`(() => { document.getElementById("ensayo-campana").remove(); const j = JSON.parse(localStorage.getItem("tinkazo.nombres")); for (const k of Object.keys(j)) if (k.startsWith("campana:")) delete j[k]; localStorage.setItem("tinkazo.nombres", JSON.stringify(j)); })()`);
  if (soloPaginas) throw Object.assign(new Error("hasta acá"), { fin: true });

  /* ---------------------------------------------------------------- tres celulares la escriben a mano */
  const celulares = [];
  for (const [escrito, m, cola] of [
    ["devfest-la-paz", { ancho: 390, alto: 844, celular: true }, "?lang=es&theme=light"],
    ["DevFest-La-Paz", { ancho: 320, alto: 640, celular: true }, "?lang=en&theme=dark"],
    ["devfestlapaz", { ancho: 780, alto: 1688, celular: true, zoom: 2 }, "?lang=es&theme=light"],
  ]) {
    const c = await ventana(m);
    // Las tres ventanas son del mismo navegador, y son tres celulares: cada una guarda su marca aparte.
    await c.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `for (const que of ["getItem", "setItem"]) { const antes = Storage.prototype[que]; Storage.prototype[que] = function (clave, ...x) { return antes.call(clave === "tinkazo.juntos.marca" ? sessionStorage : this, clave, ...x); }; }`,
    });
    await c.send("Page.navigate", { url: `${base}/${escrito}${cola}` });
    await esperar(c, `que entre ${escrito}`, `document.querySelector(".juntos .jv-cuerpo")?.dataset.cara === "espera" && document.querySelector("#jv-soy-q")`, 60_000);
    const visto = await texto(c, ".juntos");
    check(`entra escribiendo ${escrito}, y no se ve ningún nombre de la lista`, !NOMBRES.some((n) => visto.includes(n)));
    await sleep(400);
    await foto(c, `5-entro-${celulares.length + 1}`);
    celulares.push(c);
  }
  await esperar(sala, "que la sala cuente tres", `document.querySelector(".nom-cuantos")?.textContent.includes("3")`, 20_000);
  check("la sala ve cuántos entraron", true, await texto(sala, ".nom-cuantos"));
  await sleep(400);
  await foto(sala, "6-ya-entraron");
  await medir(sala, { ancho: 1920, alto: 1080 });
  await sleep(500);
  await foto(sala, "6-ya-entraron-proyector");
  await medir(sala, { ancho: 1366, alto: 768 });
  const uno = celulares[0];
  const seBusca = (nombre) => enLaPagina(uno, (x) => { const q = document.getElementById("jv-soy-q"); q.value = x; q.dispatchEvent(new Event("input")); }, nombre);
  await seBusca("ines");
  await sleep(200);
  check("con una parte del nombre no se le muestra nadie, y se dice qué escribir", (await uno.eval(`document.querySelector(".jv-soy-op") === null`)) && (await texto(uno, ".jv-soy-linea")).includes("apellido"));
  await foto(uno, "6-buscarse");
  await seBusca("ines roca");
  await sleep(200);
  check("cada quien escribe el suyo y se encuentra", (await texto(uno, ".jv-soy-op")) === "Soy Inés Roca", await texto(uno, ".jv-soy-op"));
  await uno.eval(`document.querySelector(".jv-soy-op").click()`);
  await sala.eval(`document.querySelector(".jv-invitar [data-cerrar]").click()`);
  await sala.eval(`document.getElementById("btn-sala").click()`);
  await esperar(sala, "la lista en grande con la dirección y el número", `document.querySelector(".sala .nom-placa") && document.querySelector(".sala .nom-cuantos")?.textContent.includes("3")`, 20_000);
  await sleep(300);
  await foto(sala, "7-lista-en-grande");
  /** El QR queda del tamaño que tiene sin ningún nombre, entra entero y nada lo tapa: se está escaneando desde las sillas. */
  const elQr = async (que) => {
    const m = await sala.eval(`(() => {
      const c = document.querySelector(".sala-qr"), i = c.querySelector("img"), r = i.getBoundingClientRect();
      const tapado = [[0.05, 0.05], [0.95, 0.05], [0.5, 0.5], [0.05, 0.95], [0.95, 0.95]].some(([x, y]) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y) !== i);
      return { lado: Math.round(r.width), pide: Math.round(Math.max(200, Math.min(innerWidth * 0.24, innerHeight * 0.44))), tapado, abajo: Math.round(c.getBoundingClientRect().bottom), hasta: Math.round(c.parentElement.getBoundingClientRect().bottom) };
    })()`);
    // Se dibuja con cuadritos enteros: puede medir uno menos por cada uno de los suyos.
    check(`el QR de la lista está entero y a la vista, ${que}`, !m.tapado && m.lado >= m.pide * 0.85, JSON.stringify(m));
  };
  await elQr("1366 x 768");
  await sala.eval(`document.querySelector(".sala [data-nom-cambiar]").click()`);
  await sleep(500);
  await elQr("mientras se cambia el nombre");
  await revisar(sala, "cambiar el nombre desde la lista", ".sala-nom");
  await foto(sala, "7-lista-cambiar");
  await sala.eval(`document.querySelector(".sala [data-nom-dejar]").click()`);
  await sala.eval(`document.querySelector(".sala [data-cerrar]").click()`);
  await medir(sala, { ancho: 1920, alto: 1080 });
  await sleep(600);
  await sala.eval(`document.getElementById("btn-sala").click()`);
  await esperar(sala, "la lista en grande en el proyector", `document.querySelector(".sala .nom-placa") && document.querySelector(".sala .nom-cuantos")?.textContent.includes("3")`, 20_000);
  await sleep(400);
  await elQr("1920 x 1080");
  await foto(sala, "7-lista-en-grande-proyector");
  await medir(sala, { ancho: 1366, alto: 768 });
  await sleep(400);
  check("Mandar al grupo, desde la lista, lleva la dirección", (await loQueManda(sala, ".sala [data-mandar]")).includes("/devfest-la-paz"));
  for (const [nombre, m] of [["celular-320", { ancho: 320, alto: 640, celular: true }], ["laptop-baja", { ancho: 1362, alto: 632 }]]) {
    // Se abre en esa pantalla: el QR se dibuja una vez, al abrirla.
    await sala.eval(`document.querySelector(".sala [data-cerrar]").click()`);
    await medir(sala, m);
    await sleep(500);
    await sala.eval(`document.getElementById("btn-sala").click()`);
    await esperar(sala, `la lista en grande, ${nombre}`, `document.querySelector(".sala .nom-placa") && document.querySelector(".sala .nom-cuantos")?.textContent.includes("3")`, 20_000);
    await sleep(400);
    if (nombre !== "celular-320") await elQr(nombre);
    await revisar(sala, `la lista en grande, ${nombre}`, ".sala");
    check(`Mandar al grupo se ve sin bajar, ${nombre}`, await sala.eval(`(() => { const r = document.querySelector(".sala [data-mandar]").getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.bottom - 6)?.closest("[data-mandar]") !== null && r.bottom <= innerHeight; })()`));
    await foto(sala, `7-lista-en-grande-${nombre}`);
    await sala.eval(`document.querySelector(".sala [data-nom-cambiar]").click()`);
    await sleep(500);
    await revisar(sala, `cambiar el nombre desde la lista, ${nombre}`, ".sala-nom");
    await foto(sala, `7-lista-cambiar-${nombre}`);
    await sala.eval(`document.querySelector(".sala [data-nom-dejar]").click()`);
  }
  await medir(sala, { ancho: 1366, alto: 768 });
  await sala.eval(`document.querySelector(".sala [data-cerrar]").click()`);

  /* ---------------------------------------------------------------- y siguen el sorteo */
  await sala.eval(`(async () => {
    const [{ resumeFrozen }, { listHash }, q] = await Promise.all([import("/src/ui/freeze.ts"), import("/src/protocol/canonical.ts"), import("/src/protocol/quicknet.ts")]);
    const nombres = ${JSON.stringify(NOMBRES)};
    const ahora = Math.floor(Date.now() / 1000);
    resumeFrozen({ names: nombres, listHash: q.bytesToHex(listHash(nombres)), sealedAt: ahora, prize: "Un termo", round: q.targetRound(ahora, 32), numWinners: 1, id: "999999999" });
  })()`);
  await esperar(sala, "el botón de la espera en grande", `document.getElementById("btn-espera")?.offsetParent`, 15_000);
  await sala.eval(`document.getElementById("btn-espera").click()`);
  await sala.eval(`(() => { window.__nuevo = 0; new MutationObserver(() => { if (document.querySelector("[data-nom-poner], [data-nom-usar]")) window.__nuevo++; }).observe(document.body, { childList: true, subtree: true }); })()`);
  await esperar(uno, "la cuenta en el celular", `document.querySelector(".juntos .jv-cuerpo")?.dataset.cara === "cuenta"`, 25_000);
  await foto(uno, "8-cuenta");
  await esperar(sala, "quién ganó en la sala", `document.querySelector(".pantalla .pantalla-nombre")`, 60_000).catch(async () => esperar(sala, "quién ganó en la sala", `document.querySelector(".pantalla .pantalla-nombre")`, 60_000));
  const gano = await texto(sala, ".pantalla .pantalla-nombre");
  for (const [i, c] of celulares.entries()) {
    await esperar(c, `quién ganó en el celular ${i + 1}`, `document.querySelector(".juntos .espectador-ganadores li span")`, 60_000);
    const vio = await c.eval(`document.querySelector(".juntos .espectador-ganadores li span").firstChild.textContent.trim()`);
    check(`el celular ${i + 1} siguió el sorteo y vio lo mismo que la sala`, vio === gano.trim(), vio);
  }
  // También en el que no se buscó en la lista: comprobar lo que salió es de cualquiera que esté mirando.
  check("con el resultado, comprobarlo está en todos los celulares", (await Promise.all(celulares.map((c) => c.eval(`!!document.querySelector(".juntos [data-comprobar]")`)))).every(Boolean));
  await foto(sala, "9-resultado");
  await foto(uno, "9-resultado-celular");
  // La invitación abierta desde la espera o el resultado en grande: el QR y la dirección que ya había, y nada más.
  await sala.eval(`import("/src/juntos/invitar.ts").then((m) => m.invitarAMirar())`);
  await esperar(sala, "la invitación sobre el resultado", `document.querySelector(".jv-invitar .nom-placa")`);
  await sleep(1_500);
  check("en el momento del sorteo la invitación no cuenta ni ofrece nada", await sala.eval(`!document.querySelector(".jv-invitar :is(.nom-cuantos, .nom)")`));
  await foto(sala, "9-invitar-en-el-momento");
  await sala.eval(`document.querySelector(".jv-invitar [data-cerrar]").click()`);
  check("durante el sorteo no se ofreció ponerle un nombre a nada", (await sala.eval(`window.__nuevo`)) === 0);

  /* ---------------------------------------------------------------- termina, y la dirección lo dice */
  await sala.eval(`import("/src/juntos/sala.ts").then((m) => m.terminarLaNoche())`);
  await sleep(1_000);
  await suelta.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await suelta.send("Page.navigate", { url: `${base}/devfest-la-paz?lang=es&theme=light` });
  await esperar(suelta, "que diga que terminó", `document.getElementById("n")?.dataset.estado === "termino"`);
  await foto(suelta, "10-termino");
  check("terminada la noche, la misma dirección lo dice", true);

  /* ---------------------------------------------------------------- lo que quedó en el servicio */
  const adentro = servicio.volcado() + servicio.pedidos.join("\n");
  check("en el servicio no hay nada con el nombre ni con la lista", !/devfest/i.test(adentro) && !NOMBRES.some((n) => adentro.includes(n)));
  const errores = [sala, suelta, ...celulares].flatMap((p) => p.exceptions).filter((e) => !/Failed to fetch|NetworkError|net::/.test(e));
  check("sin errores en ninguna página", errores.length === 0, errores.slice(0, 3).join(" | ").slice(0, 500));
} catch (e) {
  if (!e.fin) {
    fallas++;
    console.error(`FALLA ${e.message}`);
  }
} finally {
  await chrome.close();
  await vite.close();
  await servicio.cerrar();
}
process.exit(fallas ? 1 : 0);
