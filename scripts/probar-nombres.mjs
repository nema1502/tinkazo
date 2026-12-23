#!/usr/bin/env node
/**
 * Una noche entera con su nombre (#535, #751), con la sala y tres celulares a la vez.
 *
 * Quien organiza prueba un nombre que ya tiene otra sala y uno de una marca, le pone el suyo al enlace y lo manda por WhatsApp. Un celular
 * entra con el enlace que se mandó, y otros dos escribiendo la dirección a mano, cada uno a su manera. La sala ve cuántos son, sortea, y
 * los tres siguen el sorteo. Después se termina y la misma dirección lo dice. El servicio de enlaces corre acá con su código de verdad
 * (`lib/servicio-enlaces-de-verdad.mjs`). El sello es inventado y los servicios que leen Stellar quedan cortados: no se graba nada ni se le
 * pide nada a nadie. El número sale de la fuente pública.
 *
 *   CDP_PORT=9773 node scripts/probar-nombres.mjs [--out carpeta] [--mundo] [--solo-paginas]
 *
 * `--mundo`: con la cara nueva entera, en la herramienta, el sitio y el celular. Prende solo `VITE_MUNDO`, `VITE_SITIO_NUEVO` y
 * `VITE_ANOTARSE_NUEVO`. `--solo-paginas`: solo las capturas de la página de una dirección que no existe y de elegir el nombre.
 * Sale con 1 si algo falla.
 */
import { mkdirSync } from "node:fs";
import { constants, setPriority } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";
import { CDP, enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { servicioDeVerdad } from "./lib/servicio-enlaces-de-verdad.mjs";

const args = process.argv.slice(2);
const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : "docs/capturas/nombres";
const mundo = args.includes("--mundo") || process.env.VITE_MUNDO === "1";
if (mundo) Object.assign(process.env, { VITE_MUNDO: "1", VITE_SITIO_NUEVO: "1", VITE_ANOTARSE_NUEVO: "1" });
/** Dónde está cada cosa en la cara de siempre y en la nueva: la invitación, la lista en grande y el celular de quien mira. */
const CARA = mundo
  ? { invitar: ".vp:not([data-lista])", qr: ".vp:not([data-lista]) .vp-qr img", lista: ".vp[data-lista]", qrDeLaLista: ".vp[data-lista] .vp-qr img", nombreEnLaLista: ".vp-nom", celular: "#vivo", gano: "#vivo h1.espectador-ganadores span" }
  : { invitar: ".jv-invitar", qr: ".jv-invitar-qr img", lista: ".sala", qrDeLaLista: ".sala-qr img", nombreEnLaLista: ".sala-nom", celular: ".juntos", gano: ".juntos .espectador-ganadores li span" };
const soloPaginas = args.includes("--solo-paginas");
const NOMBRES = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Inés Roca", "Juan Choque", "Karen Suárez", "Luis Tapia"];
const COMPU = { ancho: 1366, alto: 768 };
/** Desde dónde se organiza: la compu que se proyecta, dos celulares y la compu con el zoom al doble. */
const PANTALLAS = [["compu", COMPU], ["celular-390", { ancho: 390, alto: 844, celular: true }], ["celular-320", { ancho: 320, alto: 640, celular: true }], ["zoom-200", { ancho: 1362, alto: 632, zoom: 2 }]];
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
const puerto = Number(process.env.CDP_PORT || 9773);
const chrome = await launch({ port: puerto, extra: ["--enable-unsafe-swiftshader"], exige3D: false });
/**
 * La parte del navegador que dibuja va detrás de las demás. En una máquina sin placa dibuja la sala y los tres celulares con el
 * procesador y se lo quedaba entero: el servicio de enlaces, que corre acá, pasaba hasta 37 segundos sin contestar, y un celular corta
 * su pregunta a los 8 y se enteraba del sello después del sorteo. De verdad cada aparato dibuja lo suyo y el servicio está en otro lado.
 */
async function queDibujarEspere() {
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${puerto}/json/version`)).json();
  const ws = new WebSocket(webSocketDebuggerUrl);
  await new Promise((listo, mal) => {
    ws.addEventListener("open", listo);
    ws.addEventListener("error", mal);
  });
  const { processInfo } = await new CDP(ws).send("SystemInfo.getProcessInfo");
  for (const p of processInfo) if (p.type === "GPU") setPriority(p.id, constants.priority.PRIORITY_BELOW_NORMAL);
  ws.close();
}
await queDibujarEspere();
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
  // Una última mirada con el tiempo ya pasado: en una máquina cargada el guion también se demora, y lo que esperaba pudo llegar.
  if (!r.ok && !(await p.eval(`!!(${expresion})`).catch(() => false))) {
    await p.screenshot(join(out, "trabado.png")).catch(() => undefined);
    const donde = await p.eval(`[location.pathname, document.readyState, document.getElementById("n")?.dataset.estado].filter(Boolean).join(" ")`).catch(() => "no contesta");
    throw new Error(`no llegó: ${que} (${ms / 1000} s). Quedó en ${donde}. ${p.exceptions.slice(-3).join(" | ").slice(0, 600)}`);
  }
  return Math.round(r.elapsed / 1000);
}
/** Toca un Mandar y devuelve lo que se iba a mandar por WhatsApp, sin abrir nada. El menú del teléfono, que va antes, se saltea. */
const loQueManda = (p, sel) =>
  enLaPagina(p, async (selector) => {
    let dicho = "";
    const antes = window.open;
    window.open = (u) => { dicho = u; return { opener: null }; };
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    document.querySelector(selector).click();
    await new Promise((r) => setTimeout(r, 300));
    window.open = antes;
    delete navigator.share;
    return decodeURIComponent(dicho);
  }, sel);
const PARA_WHATSAPP = /^https:\/\/(?:wa\.me\/|web\.whatsapp\.com\/send)\?text=/;
/** La pantalla que se proyecta esconde lo que se toca si nadie mueve nada. Mover el mouse lo trae. */
async function despertar(p) {
  for (const x of [150, 180]) await p.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: 300 });
  await sleep(500);
}
/** Por qué algo no se ve entero, sin bajar y sin nada encima. Vacío si se ve. */
const porQueNoSeVe = (p, sel) =>
  enLaPagina(p, (selector) => {
    const e = document.querySelector(selector);
    if (!e?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return "no está a la vista";
    const r = e.getBoundingClientRect();
    if (r.top < -1 || r.left < -1 || r.bottom > innerHeight + 1 || r.right > innerWidth + 1) return `se sale: ${[r.left, r.top, r.right, r.bottom].map(Math.round).join(" ")} de ${innerWidth} x ${innerHeight}`;
    const libre = [[0.1, 0.25], [0.9, 0.25], [0.5, 0.5], [0.1, 0.75], [0.9, 0.75]].every(([x, y]) => e.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)));
    return libre ? "" : "algo lo tapa";
  }, sel);
const seVe = async (p, que, sel) => {
  const mal = await porQueNoSeVe(p, sel);
  check(`${que} se ve entero, sin bajar`, mal === "", mal);
};
/** Con el zoom al doble no entra todo de una vez: se llega con la rueda, como lo hace una persona. Queda donde llegó. */
const seLlega = async (p, que, sel) => {
  const [x, y] = await enLaPagina(p, () => [Math.round(innerWidth * 0.77), Math.round(innerHeight * 0.6)]);
  const rueda = async (deltaY) => {
    await p.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY });
    await sleep(350);
  };
  let mal = await porQueNoSeVe(p, sel);
  if (mal) await rueda(-2_000);
  for (let i = 0; mal && i < 12; i++) {
    mal = await porQueNoSeVe(p, sel);
    if (mal) await rueda(50);
  }
  check(`${que} se ve entero, bajando con la rueda`, mal === "", mal);
};
const segunEntre = (cual) => (cual === "zoom-200" ? seLlega : seVe);
const texto = (p, sel) => p.eval(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ""`);
/** Lo que se sale de costado o queda chico para el dedo, en lo que se ve. */
const REVISA = (dentro) => `(() => {
  const c = document.querySelector(${JSON.stringify(dentro)}); if (!c) return ["no está"];
  const malos = document.documentElement.scrollWidth > innerWidth + 1 ? ["la página se corre de costado"] : [];
  for (const e of c.querySelectorAll("button, input, a, .nom-placa, h1, p")) {
    const r = e.getBoundingClientRect(); if (!r.width) continue;
    if (r.left < -1 || r.right > innerWidth + 1) malos.push(e.className + " se sale");
    if (e.matches("button, input") && r.height < 44) malos.push((e.textContent || e.id) + " mide " + Math.round(r.height));
    if (e.matches("button") && e.scrollWidth > e.clientWidth + 1) malos.push(e.textContent + " no entra en su botón");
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
  const sala = await ventana(COMPU);
  await sala.send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("tinkazo.eventos.testnet", ${JSON.stringify(JSON.stringify([{ id: "1", nombre: "DevFest La Paz", organizer: "G", sorteos: [] }]))});` });
  await sala.send("Page.navigate", { url: `${base}/?lang=es&theme=light#sortear` });
  // La mesa de la cara nueva baja aparte y acomoda el botón de invitar al llegar.
  await esperar(sala, "la herramienta", `document.body.dataset.vista === "app" && document.getElementById("btn-invitar")${mundo ? ` && document.body.hasAttribute("data-mundo-vivo")` : ""}`, 60_000);
  await sleep(2_500);
  await enLaPagina(sala, async (lista) => { const m = await import("/src/ui/participants.ts"); m.setList(lista); const s = await import("/src/state.ts"); s.app.game = "race"; s.setPace("rapido"); }, NOMBRES.join("\n"));
  await esperar(sala, "el botón de invitar", `!document.getElementById("btn-invitar").hidden`, 10_000);
  await sleep(600);
  await foto(sala, "1-la-herramienta");
  // Por dónde pasa Mandar desde que se puede tocar: el nombre y el número llegan después, y no lo tienen que correr.
  await enLaPagina(sala, (sel) => {
    window.__altos = [];
    const mirar = () => {
      const b = document.querySelector(sel);
      if (b && !b.disabled) window.__altos.push(Math.round(b.getBoundingClientRect().top));
      if (!document.querySelector("[data-nom-usar]")) requestAnimationFrame(mirar);
    };
    mirar();
  }, `${CARA.invitar} [data-mandar]`);
  await sala.eval(`document.getElementById("btn-invitar").click()`);
  await esperar(sala, "el QR y el botón del nombre", `document.querySelector("${CARA.qr}")?.hidden === false && document.querySelector("[data-nom-poner]")`);
  await esperar(sala, "que diga que todavía no entró nadie", `document.querySelector("${CARA.invitar} .nom-cuantos")?.hidden === false`);
  await sleep(500);
  const altos = await sala.eval(`[...new Set(__altos)]`);
  check("Mandar no se corre cuando llegan el nombre y el número", altos.length === 1, altos.join(", "));
  /** Lo mismo en cada pantalla, con su foto. Vuelve a la compu. */
  const enCadaPantalla = async (nombre, mirar, despues) => {
    for (const [cual, m] of PANTALLAS) {
      await medir(sala, m);
      await sleep(700);
      await despertar(sala);
      await mirar(cual);
      await foto(sala, `${nombre}-${cual}`);
      await despues?.(cual);
    }
    await medir(sala, COMPU);
    await sleep(500);
  };
  await enCadaPantalla("2-invitar", async (cual) => {
    await revisar(sala, `invitar, ${cual}`, CARA.invitar);
    if (mundo) for (const [que, sel] of [["Mandar", `${CARA.invitar} [data-mandar]`], ["el QR", CARA.qr], ["Ponerle un nombre", "[data-nom-poner]"]]) await segunEntre(cual)(sala, `${que}, ${cual},`, sel);
  });
  await sala.eval(`document.querySelector("[data-nom-poner]").click()`);
  await esperar(sala, "que diga que está libre", `document.querySelector(".nom-estado")?.dataset.como === "si"`);
  check("se escribe solo con el nombre del evento", (await texto(sala, ".nom-placa")).endsWith("/devfest-la-paz"), await texto(sala, ".nom-placa"));
  const eligiendo = (que) => async (cual) => {
    await revisar(sala, `${que}, ${cual}`, CARA.invitar);
    if (!mundo) await sala.eval(`document.querySelector(".nom").scrollIntoView({ block: "center" })`);
    if (mundo) for (const [cosa, sel] of [["el campo", ".nom input"], ["lo que dice", ".nom-estado"], ["Usar este nombre", "[data-nom-usar]"]]) await segunEntre(cual)(sala, `${que}, ${cual}: ${cosa}`, sel);
  };
  await enCadaPantalla("3-elegir", eligiendo("elegir el nombre"));
  /* Uno que ya tiene otra sala, y uno de una marca: se dice por qué no y qué se puede hacer, y no se pueden usar. */
  const tomado = await enLaPagina(sala, async () => {
    const m = await import("/src/nombre/red.ts"), otraSala = await m.crearPorta();
    return otraSala !== null && (await m.tomar("noche-de-juegos", otraSala)).ok;
  });
  check("otra sala ya tiene su nombre", tomado);
  const escribirNombre = (nombre) => enLaPagina(sala, (x) => { const q = document.querySelector(".nom input"); q.value = x; q.dispatchEvent(new Event("input")); q.dispatchEvent(new Event("change")); }, nombre);
  const noSeUsa = async (que) => {
    await sala.eval(`document.querySelector("[data-nom-usar]").click()`);
    await sleep(700);
    check(`${que} no se puede usar`, await sala.eval(`document.querySelector(".nom").dataset.paso === "elige" && document.querySelector(".nom-estado").dataset.como === "no"`), await texto(sala, ".nom-estado"));
  };
  await escribirNombre("Noche de juegos");
  await esperar(sala, "que diga que no está disponible, con otros parecidos", `document.querySelector(".nom-estado")?.dataset.como === "no" && document.querySelector(".nom-otras .nom-otra")`);
  await enCadaPantalla("3-ocupado", eligiendo("un nombre ocupado"));
  await noSeUsa("un nombre ocupado");
  await escribirNombre("Banco Tal");
  await esperar(sala, "que diga que es de una marca, con cómo escribirnos", `document.querySelector(".nom-estado")?.dataset.como === "no" && document.querySelector(".nom-otras a[href^='mailto:']")`);
  await enCadaPantalla("3-de-una-marca", eligiendo("un nombre de una marca"));
  await noSeUsa("un nombre de una marca");
  await escribirNombre("DevFest La Paz");
  await esperar(sala, "que diga otra vez que está libre", `document.querySelector(".nom-estado")?.dataset.como === "si"`);
  await sala.eval(`document.querySelector("[data-nom-usar]").click()`);
  await esperar(sala, "el nombre puesto", `document.querySelector("[data-nom-cambiar]")`);
  await sleep(300);
  let mandado = "";
  await enCadaPantalla(
    "4-puesto",
    async (cual) => {
      await revisar(sala, `con el nombre puesto, ${cual}`, CARA.invitar);
      if (mundo) for (const [que, sel] of [["Mandar", `${CARA.invitar} [data-mandar]`], ["el QR", CARA.qr], ["la dirección con nombre", `${CARA.invitar} .nom-placa`]]) await segunEntre(cual)(sala, `${que}, ${cual},`, sel);
    },
    async (cual) => {
      const manda = await loQueManda(sala, `${CARA.invitar} [data-mandar]`);
      mandado = /https?:\/\/\S+$/.exec(manda)?.[0] ?? "";
      check(`Mandar al grupo abre WhatsApp con la dirección con nombre, sin la clave, ${cual}`, PARA_WHATSAPP.test(manda) && mandado === `${base}/devfest-la-paz`, manda.slice(-60));
    },
  );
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
  for (const [nombre, m] of [["compu", COMPU], ["celular-320", { ancho: 320, alto: 640, celular: true }]]) {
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
  await medir(sala, COMPU);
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

  /* ---------------------------------------------------------------- un celular entra con lo que se mandó y dos la escriben a mano */
  const celulares = [];
  for (const [escrito, m, cola] of [
    ["devfest-la-paz", { ancho: 390, alto: 844, celular: true }, "?lang=es&theme=light"],
    ["DevFest-La-Paz", { ancho: 320, alto: 640, celular: true }, "?lang=en&theme=dark"],
    ["devfestlapaz", { ancho: 780, alto: 1688, celular: true, zoom: 2 }, "?lang=es&theme=light"],
  ]) {
    const c = await ventana(m);
    // Las tres ventanas son del mismo navegador, y son tres celulares: cada una guarda su marca aparte. Y anota por qué caras pasó.
    await c.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `window.__caras = new Set(); new MutationObserver((ms) => { for (const m of ms) window.__caras.add(m.target.dataset.cara); }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-cara"] });
        for (const que of ["getItem", "setItem"]) { const antes = Storage.prototype[que]; Storage.prototype[que] = function (clave, ...x) { return antes.call(clave === "tinkazo.juntos.marca" ? sessionStorage : this, clave, ...x); }; }`,
    });
    const primero = celulares.length === 0, como = primero ? "con el enlace que se mandó" : `escribiendo ${escrito}`;
    await c.send("Page.navigate", { url: `${primero ? mandado : `${base}/${escrito}`}${cola}` });
    const tardo = await esperar(c, `que entre ${como}`, `document.querySelector("${CARA.celular} .jv-cuerpo")?.dataset.cara === "espera" && document.querySelector("#jv-soy-q")?.offsetParent`, 120_000);
    const visto = await texto(c, CARA.celular);
    check(`entra ${como}, y no se ve ningún nombre de la lista`, visto !== "" && !NOMBRES.some((n) => visto.includes(n)), `${tardo} s`);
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
  if (mundo) for (const [que, sel] of [["el QR", CARA.qr], ["la dirección con nombre", `${CARA.invitar} .nom-placa`], ["cuántos entraron", `${CARA.invitar} .nom-cuantos`]]) await seVe(sala, `${que}, en el proyector,`, sel);
  await foto(sala, "6-ya-entraron-proyector");
  await medir(sala, COMPU);
  const uno = celulares[0];
  const seBusca = (nombre) => enLaPagina(uno, (x) => { const q = document.getElementById("jv-soy-q"); q.value = x; q.dispatchEvent(new Event("input")); }, nombre);
  await seBusca("ines");
  await sleep(200);
  check("con una parte del nombre no se le muestra nadie, y se dice qué escribir", (await uno.eval(`document.querySelector(".jv-soy-op") === null`)) && (await texto(uno, ".jv-soy-linea")).includes("apellido"));
  await foto(uno, "6-buscarse");
  await seBusca("ines roca");
  await sleep(200);
  // En la cara nueva se lee el nombre al lado de su personaje, y el lector oye la frase entera.
  const seEncontro = await uno.eval(`(() => { const b = document.querySelector(".jv-soy-op"); return b?.getAttribute("aria-label") ?? b?.textContent ?? ""; })()`);
  check("cada quien escribe el suyo y se encuentra", seEncontro === "Soy Inés Roca", seEncontro);
  await foto(uno, "6-se-encontro");
  await uno.eval(`document.querySelector(".jv-soy-op").click()`);
  await sala.eval(`document.querySelector("${CARA.invitar} [data-cerrar]").click()`);
  await sala.eval(`document.getElementById("btn-sala").click()`);
  const conTres = `document.querySelector("${CARA.lista} .nom-placa") && document.querySelector("${CARA.lista} .nom-cuantos")?.textContent.includes("3")`;
  await esperar(sala, "la lista en grande con la dirección y el número", conTres, 20_000);
  await sleep(300);
  await foto(sala, "7-lista-en-grande");
  /** El QR queda del tamaño que tiene sin ningún nombre, entra entero y nada lo tapa: se está escaneando desde las sillas. */
  const elQr = async (que) => {
    const m = await enLaPagina(sala, async (sel, nueva) => {
      const i = document.querySelector(sel), c = i.parentElement, r = i.getBoundingClientRect();
      const tapado = [[0.05, 0.05], [0.95, 0.05], [0.5, 0.5], [0.05, 0.95], [0.95, 0.95]].some(([x, y]) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y) !== i);
      const pide = nueva ? Math.min((await import("/src/juntos/mundo/pantalla.ts")).ladoDelQrDeLaPantalla(innerWidth, innerHeight), innerWidth * 0.24) : Math.max(200, Math.min(innerWidth * 0.24, innerHeight * 0.44));
      return { lado: Math.round(r.width), pide: Math.round(pide), tapado, abajo: Math.round(c.getBoundingClientRect().bottom), hasta: Math.round(c.parentElement.getBoundingClientRect().bottom) };
    }, CARA.qrDeLaLista, mundo);
    // Se dibuja con cuadritos enteros: puede medir uno menos por cada uno de los suyos.
    check(`el QR de la lista está entero y a la vista, ${que}`, !m.tapado && m.lado >= m.pide * 0.85, JSON.stringify(m));
  };
  await elQr("1366 x 768");
  await sala.eval(`document.querySelector("${CARA.lista} [data-nom-cambiar]").click()`);
  await sleep(500);
  // En la cara nueva el nombre se elige en el lugar del QR, que vuelve al terminar.
  if (!mundo) await elQr("mientras se cambia el nombre");
  await revisar(sala, "cambiar el nombre desde la lista", CARA.nombreEnLaLista);
  await foto(sala, "7-lista-cambiar");
  await sala.eval(`document.querySelector("${CARA.lista} [data-nom-dejar]").click()`);
  await sala.eval(`document.querySelector("${CARA.lista} [data-cerrar]").click()`);
  await medir(sala, { ancho: 1920, alto: 1080 });
  await sleep(600);
  await sala.eval(`document.getElementById("btn-sala").click()`);
  await esperar(sala, "la lista en grande en el proyector", conTres, 20_000);
  await sleep(400);
  await elQr("1920 x 1080");
  await foto(sala, "7-lista-en-grande-proyector");
  await medir(sala, COMPU);
  await sleep(400);
  check("Mandar al grupo, desde la lista, lleva la dirección", (await loQueManda(sala, `${CARA.lista} [data-mandar]`)).includes("/devfest-la-paz"));
  for (const [nombre, m] of [["celular-320", { ancho: 320, alto: 640, celular: true }], ["laptop-baja", { ancho: 1362, alto: 632 }]]) {
    // Se abre en esa pantalla: el QR se dibuja una vez, al abrirla.
    await sala.eval(`document.querySelector("${CARA.lista} [data-cerrar]").click()`);
    await medir(sala, m);
    await sleep(500);
    await sala.eval(`document.getElementById("btn-sala").click()`);
    await esperar(sala, `la lista en grande, ${nombre}`, conTres, 20_000);
    await sleep(400);
    if (nombre !== "celular-320") await elQr(nombre);
    await revisar(sala, `la lista en grande, ${nombre}`, CARA.lista);
    await despertar(sala);
    check(`Mandar al grupo se ve sin bajar, ${nombre}`, await enLaPagina(sala, (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.bottom - 6)?.closest("[data-mandar]") && r.bottom <= innerHeight; }, `${CARA.lista} [data-mandar]`));
    await foto(sala, `7-lista-en-grande-${nombre}`);
    // En un celular, la lista nueva es para buscarse: el QR y el nombre están en la otra pantalla.
    if (mundo && nombre === "celular-320") continue;
    await sala.eval(`document.querySelector("${CARA.lista} [data-nom-cambiar]").click()`);
    await sleep(500);
    await revisar(sala, `cambiar el nombre desde la lista, ${nombre}`, CARA.nombreEnLaLista);
    await foto(sala, `7-lista-cambiar-${nombre}`);
    await sala.eval(`document.querySelector("${CARA.lista} [data-nom-dejar]").click()`);
  }
  await medir(sala, COMPU);
  await sala.eval(`document.querySelector("${CARA.lista} [data-cerrar]").click()`);

  /* ---------------------------------------------------------------- y siguen el sorteo */
  // Otra vez: si esa parte del navegador se reinició en el camino, volvió a nacer adelante.
  await queDibujarEspere();
  await sala.eval(`(async () => {
    const [{ resumeFrozen }, { listHash }, q] = await Promise.all([import("/src/ui/freeze.ts"), import("/src/protocol/canonical.ts"), import("/src/protocol/quicknet.ts")]);
    const nombres = ${JSON.stringify(NOMBRES)};
    const ahora = Math.floor(Date.now() / 1000);
    resumeFrozen({ names: nombres, listHash: q.bytesToHex(listHash(nombres)), sealedAt: ahora, prize: "Un termo", round: q.targetRound(ahora, 75), numWinners: 1, id: "999999999" });
  })()`);
  // Con la mesa nueva el botón de la página está escondido, y lo toca su tecla.
  await esperar(sala, "el botón de la espera en grande", `document.getElementById("btn-espera")?.offsetParent || (document.body.hasAttribute("data-mundo-despues") && document.getElementById("mundo-sigue")?.checkVisibility())`, 15_000);
  await sala.eval(`(document.getElementById("btn-espera").offsetParent ? document.getElementById("btn-espera") : document.getElementById("mundo-sigue")).click()`);
  await sala.eval(`(() => { window.__nuevo = 0; new MutationObserver(() => { if (document.querySelector("[data-nom-poner], [data-nom-usar]")) window.__nuevo++; }).observe(document.body, { childList: true, subtree: true }); })()`);
  await esperar(uno, "la cuenta en el celular", `window.__caras.has("cuenta")`, 90_000);
  await foto(uno, "8-cuenta");
  await esperar(sala, "quién ganó en la sala", `document.querySelector(".pantalla .pantalla-nombre")`, 180_000);
  const gano = await texto(sala, ".pantalla .pantalla-nombre");
  for (const [i, c] of celulares.entries()) {
    await esperar(c, `quién ganó en el celular ${i + 1}`, `document.querySelector("${CARA.gano}")`, 60_000);
    const vio = await c.eval(`document.querySelector("${CARA.gano}").firstChild.textContent.trim()`);
    check(`el celular ${i + 1} siguió el sorteo y vio lo mismo que la sala`, vio === gano.trim(), vio);
  }
  // También en el que no se buscó en la lista: comprobar lo que salió es de cualquiera que esté mirando.
  const comprueban = await Promise.all(celulares.map((c) => c.waitFor(`document.querySelector("${CARA.celular} [data-comprobar]")`, 15_000)));
  check("con el resultado, comprobarlo está en todos los celulares", comprueban.every((r) => r.ok));
  await foto(sala, "9-resultado");
  await foto(uno, "9-resultado-celular");
  // La invitación abierta desde la espera o el resultado en grande: el QR y la dirección que ya había, y nada más.
  await sala.eval(`import("/src/juntos/invitar.ts").then((m) => m.invitarAMirar())`);
  await esperar(sala, "la invitación sobre el resultado", `document.querySelector("${CARA.invitar} .nom-placa")`);
  await sleep(1_500);
  check("en el momento del sorteo la invitación no cuenta ni ofrece nada", await sala.eval(`!document.querySelector("${CARA.invitar} :is(.nom-cuantos, .nom)")`));
  await foto(sala, "9-invitar-en-el-momento");
  await sala.eval(`document.querySelector("${CARA.invitar} [data-cerrar]").click()`);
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
  check("en el servicio no hay nada con el nombre ni con la lista", !/devfest|noche-?de-?juegos|feria-?de-?ciencias/i.test(adentro) && !NOMBRES.some((n) => adentro.includes(n)));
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
