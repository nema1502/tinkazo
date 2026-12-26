// Lo común a los recorridos. Sirve el armado de ESTA copia (dist-prod) y lo hace pasar por https://tinkazo.app adentro del navegador: el sitio
// publicado no recibe un solo pedido. Los servicios (sala, enlaces, portero de prueba, Stellar de prueba, drand) son los de verdad.
// El servidor es el createServer de scripts/lib/servidor-vercel.mjs, con las cabeceras del sitio publicado.
// Lo de la red principal queda cortado: acá no se puede gastar nada en Oficial aunque un guion se equivoque.
//
//   import { arrancar, dormir, s, GENTE } from "../base.mjs";
//   const nav = await arrancar();
//   const compu = await nav.persona("la compu", { aparato: "compu" });   // cada persona es un navegador limpio, sin nada guardado
//   await compu.herramienta(); await compu.entrar(); await compu.cargar(GENTE.slice(0, 8)); await compu.sortear(); console.log(await compu.quienGano());
//   await nav.cerrar();
import { mkdirSync, writeFileSync } from "node:fs";
import { CDP, enLaPagina, launch, sleep } from "../scripts/lib/browser.mjs";
import { servirComoVercel } from "../scripts/lib/servidor-vercel.mjs";
import { leerVercel } from "../scripts/lib/politica-de-guiones.mjs";
import { HAY_BOTON_ENTRAR_JS, TOCAR_CUENTA_DE_PRUEBA_JS, TOCAR_ENTRAR_JS, YA_ENTRO_JS } from "../scripts/lib/entrar.mjs";
import { SELLADA_JS } from "../scripts/lib/flujo-mundo.mjs";

export const SITIO = "https://tinkazo.app", dormir = sleep;
const t0 = Date.now();
/** Los segundos desde que arrancó el guion, para poner adelante de cada renglón. */
export const s = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
/** ancho, alto (lo que queda a la vista con la barra del navegador), densidad, si es de tocar, y con qué navegador se presenta. */
export const APARATOS = {
  suyo: [412, 785, 2.6, true, "android"], chico: [360, 640, 2, true, "android"], minimo: [320, 568, 2, true, "android"], iphone: [390, 664, 3, true, "iphone"], grande: [430, 932, 3, true, "iphone"], acostado: [800, 360, 2, true, "android"],
  tableta: [820, 1180, 2, true, "android"], "tableta-acostada": [1180, 820, 2, true, "android"], compu: [1366, 768, 1, false, ""], "compu-chica": [1280, 640, 1, false, ""], fhd: [1920, 1080, 1, false, ""], tele: [2560, 1440, 1, false, ""],
};
const SE_PRESENTA = {
  android: "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
};
/** Nombres inventados, para no usar nunca los de una persona real. */
export const GENTE = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Inés Roca", "Juan Choque", "Luis Tapia", "Marta Arce", "Noelia Cruz", "Oscar Peña", "Paula Rivero", "Quique Salas", "Rosa Condori", "Saúl Méndez", "Tania Ortiz", "Ulises Vega", "Vera Montaño", "Wara Apaza", "Ximena Loza", "Zoe Barrios"];
/** Lo que va a la red principal y los contadores: nunca sale de acá. */
export const CORTADOS = ["*c.tinkazo.app/v1/contar*", "*/_vercel/*", "*//pm.tinkazo.app/*", "*//mainnet.sorobanrpc.com/*", "*//rpc.lightsail.network/*", "*//horizon.stellar.org/*"];
const SHOW = "document.getElementById('stadium')?.style.display === 'block'";
const abierto = (ws) => new Promise((si, no) => { ws.addEventListener("open", si); ws.addEventListener("error", () => no(new Error("DevTools no abre"))); });
/** Un enlace del en vivo o de un comprobante lleva su clave después del numeral: no se escribe entera en ningún registro. */
export const sinClave = (x) => String(x).replace(/#\S*/g, "#…");

// Lo que suma el ensayo en mano a la base de siempre (todo opcional, sin pasarlo es igual que antes):
//   extra: argumentos de más para Chrome. responder: { "https://...": { tipo, cuerpo } }, lo que contesta el ensayo en lugar de ese servidor.
//   zona: la zona horaria de todos los aparatos. bajadas: la carpeta donde caen los archivos que alguien baja.
export async function arrancar({ dist = "dist-prod", puerto = Number(process.env.CDP_PORT || 9700), extra = [], responder = {}, zona = "", bajadas = "" } = {}) {
  const servidor = await servirComoVercel({ dist, vercel: leerVercel("vercel.json") });
  const b = await launch({ port: puerto, width: 1366, height: 768, exige3D: false, extra });
  const v = await (await fetch(`http://127.0.0.1:${puerto}/json/version`)).json(), ws = new WebSocket(v.webSocketDebuggerUrl);
  await abierto(ws);
  const nav = new CDP(ws), marcos = new Map(), personas = [];
  ws.addEventListener("message", async (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method !== "Fetch.requestPaused") return;
    const { requestId, request, frameId } = m.params, u = new URL(request.url);
    try {
      const falso = responder[`${u.origin}${u.pathname}`];
      if (falso && !marcos.get(frameId)?.sinRed) return void (await nav.send("Fetch.fulfillRequest", { requestId, responseCode: falso.codigo ?? 200, responseHeaders: [{ name: "content-type", value: falso.tipo }, { name: "access-control-allow-origin", value: "*" }], body: Buffer.from(falso.cuerpo).toString("base64") }, 10_000));
      if (marcos.get(frameId)?.sinRed) return void (await nav.send("Fetch.failRequest", { requestId, errorReason: "InternetDisconnected" }, 5_000));
      const r = await fetch(`http://127.0.0.1:${servidor.puerto}${u.pathname}${u.search}`, { method: request.method, redirect: "manual", signal: AbortSignal.timeout(30_000) }), cuerpo = Buffer.from(await r.arrayBuffer());
      const cabeceras = [...r.headers].filter(([k]) => !/^(content-encoding|content-length|transfer-encoding|connection|keep-alive|date)$/i.test(k)).map(([name, value]) => ({ name, value }));
      await nav.send("Fetch.fulfillRequest", { requestId, responseCode: r.status, responseHeaders: cabeceras, body: cuerpo.toString("base64") }, 30_000);
    } catch { await nav.send("Fetch.failRequest", { requestId, errorReason: "Failed" }, 5_000).catch(() => undefined); }
  });
  await nav.send("Fetch.enable", { patterns: [{ urlPattern: `${SITIO}/*` }, ...Object.keys(responder).map((d) => ({ urlPattern: `${d}*` }))] }, 10_000);

  /** Una pestaña en el navegador de alguien (`contexto`). */
  async function pestana(nombre, contexto, { aparato, tema, idioma, letra, menosMovimiento, contraste, alNacer }) {
    const { targetId } = await nav.send("Target.createTarget", { url: "about:blank", newWindow: true, browserContextId: contexto }, 15_000);
    const suya = (await (await fetch(`http://127.0.0.1:${puerto}/json/list`)).json()).find((t) => t.id === targetId), wsp = new WebSocket(suya.webSocketDebuggerUrl);
    await abierto(wsp);
    const p = new CDP(wsp), [w, h, d, toque, quien] = APARATOS[aparato];
    const x = { nombre, p, contexto, aparato, toque, w, h, sinRed: false, errores: [], salieron: new Map(), pedidosMal: [], dialogos: [], ventanas: [], opciones: { aparato, tema, idioma, letra, menosMovimiento, contraste, alNacer } };
    marcos.set(targetId, x);
    personas.push(x);
    wsp.addEventListener("message", (ev) => {
      const m = JSON.parse(ev.data), q = m.params;
      if (m.method === "Runtime.exceptionThrown") x.errores.push(sinClave(String(q.exceptionDetails.exception?.description ?? q.exceptionDetails.text).split("\n").slice(0, 3).join(" ")).slice(0, 320));
      else if (m.method === "Runtime.consoleAPICalled" && q.type === "error") x.errores.push(`consola: ${sinClave(q.args.map((a) => a.value ?? a.description ?? a.type).join(" ")).slice(0, 320)}`);
      else if (m.method === "Network.responseReceived" && q.response.status >= 400) x.pedidosMal.push(`${q.response.status} ${sinClave(q.response.url).slice(0, 140)}`);
      else if (m.method === "Network.requestWillBeSent") x.salieron.set(q.requestId, q.request.url);
      else if (m.method === "Network.loadingFailed" && !q.canceled && q.blockedReason !== "inspector") x.pedidosMal.push(`${q.blockedReason ?? q.errorText} ${sinClave(x.salieron.get(q.requestId) ?? "").slice(0, 140)}`);
      else if (m.method === "Page.fileChooserOpened") p.send("DOM.setFileInputFiles", { files: [x.archivo].flat().filter(Boolean), backendNodeId: q.backendNodeId }, 10_000).catch((e) => x.errores.push(`elegir archivo: ${e.message}`));
      else if (m.method === "Page.windowOpen") x.ventanas.push(sinClave(q.url).slice(0, 200));
      else if (m.method === "Page.javascriptDialogOpening") { x.dialogos.push(`${q.type}: ${q.message}`); p.send("Page.handleJavaScriptDialog", { accept: x.alPreguntar !== "no" }, 5_000).catch(() => undefined); }
    });
    for (const c of ["Runtime.enable", "Page.enable", "Network.enable", "Log.enable"]) await p.send(c);
    await p.send("Network.setBlockedURLs", { urls: CORTADOS });
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: d, mobile: toque, screenWidth: w, screenHeight: h });
    await p.send("Emulation.setTouchEmulationEnabled", { enabled: toque, maxTouchPoints: toque ? 5 : 1 });
    await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await p.send("Page.setInterceptFileChooserDialog", { enabled: true });
    if (zona) await p.send("Emulation.setTimezoneOverride", { timezoneId: zona });
    if (alNacer) await p.send("Page.addScriptToEvaluateOnNewDocument", { source: alNacer });
    if (quien) await p.send("Emulation.setUserAgentOverride", { userAgent: SE_PRESENTA[quien] });
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: tema }, { name: "prefers-reduced-motion", value: menosMovimiento ? "reduce" : "no-preference" }, { name: "prefers-contrast", value: contraste ? "more" : "no-preference" }] });
    // La letra del sistema más grande: lo que cambia es el tamaño de la raíz, como hace el navegador del celular.
    if (letra && letra !== 100) await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `document.addEventListener("DOMContentLoaded", () => { const e = document.createElement("style"); e.textContent = "html{font-size:${letra}%}"; document.head.append(e); });` });
    return Object.assign(x, manos(x, nav, pestana));
  }
  return {
    b, nav, servidor, personas,
    /** Otra persona, en su propio navegador sin nada guardado. `tema`: light o dark. `idioma`: es o en. `letra`: 100, 130 o 200. */
    async persona(nombre, { aparato = "suyo", tema = "light", idioma = "es", letra = 100, menosMovimiento = false, contraste = false, alNacer = "" } = {}) {
      const { browserContextId } = await nav.send("Target.createBrowserContext", {}, 15_000);
      if (bajadas) await nav.send("Browser.setDownloadBehavior", { behavior: "allow", browserContextId, downloadPath: bajadas }, 10_000);
      return pestana(nombre, browserContextId, { aparato, tema, idioma, letra, menosMovimiento, contraste, alNacer });
    },
    /** Lo que se rompió en cada página, para escribirlo al final. */
    roto: () => personas.map((x) => ({ quien: x.nombre, errores: [...new Set(x.errores)].slice(0, 12), pedidos: [...new Set(x.pedidosMal)].slice(0, 12), dialogos: x.dialogos })).filter((x) => x.errores.length || x.pedidos.length || x.dialogos.length),
    async cerrar() { try { ws.close(); } catch { /* ya */ } await b.close(); await servidor.cerrar(); },
  };
}

const FOTOS = new URL("./fotos/", import.meta.url);
/** Lo que cada persona puede hacer. */
function manos(x, nav, pestana) {
  const { p } = x;
  const valor = async (expresion, seg = 15) => {
    const r = await p.send("Runtime.evaluate", { expression: expresion, returnByValue: true, awaitPromise: true }, seg * 1000);
    if (r.exceptionDetails) throw new Error(String(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split("\n")[0]);
    return r.result.value;
  };
  const llega = async (expresion, seg = 20) => { for (const fin = Date.now() + seg * 1000; ;) { const ultima = Date.now() > fin; if (await valor(`!!(${expresion})`).catch(() => false)) return true; if (ultima) return false; await sleep(250); } };
  const esperar = async (que, expresion, seg = 20) => { if (!(await llega(expresion, seg))) { await foto(`trabado-${x.nombre}-${que}`.replace(/[^a-záéíóúñ0-9]+/gi, "-").slice(0, 70)).catch(() => undefined); throw new Error(`${x.nombre}: en ${seg} s no llegó ${que}`); } };
  const foto = async (nombre, calidad = 80) => { mkdirSync(FOTOS, { recursive: true }); const { data } = await p.send("Page.captureScreenshot", { format: "jpeg", quality: calidad }, 60_000); writeFileSync(new URL(`${nombre}.jpg`, FOTOS), Buffer.from(data, "base64")); };
  const en = async (px, py) => {
    if (x.toque) { await p.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: px, y: py }] }); await p.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
    else for (const type of ["mousePressed", "mouseReleased"]) await p.send("Input.dispatchMouseEvent", { type, x: px, y: py, button: "left", clickCount: 1 });
  };
  /**
   * Toca de verdad (dedo o mouse) lo primero que se ve y que diga `que`: un texto, una expresión regular, o un selector que empieza con # . o [.
   * Lo baja a la vista si hace falta. Devuelve { dice, x, y, tapado } o null si no hay nada así. `tapado` dice qué lo tapaba (y se toca igual).
   */
  const tocar = async (que, { espera = 700 } = {}) => {
    const busca = que instanceof RegExp ? `(e) => ${que}.test((e.getAttribute("aria-label") || "") + "|" + (e.innerText || e.placeholder || ""))` : /^[#.[]/.test(que) ? `(e) => e.matches(${JSON.stringify(que)})` : `(e) => ((e.getAttribute("aria-label") || "") + "|" + (e.innerText || e.placeholder || "")).includes(${JSON.stringify(que)})`;
    const r = await valor(`(async () => {
      const dice = ${busca}, se = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest("[inert]"); };
      const todos = [...document.querySelectorAll("button, a, input, textarea, select, summary, label, [role=button], [role=radio], [role=tab], [role=menuitem], [role=option], [tabindex]")].filter((e) => se(e) && !e.disabled && dice(e));
      const encima = [...document.querySelectorAll("dialog[open], [role=dialog], .modal-back, .ent-velo")].filter(se).at(-1);
      const e = (encima && todos.find((y) => encima.contains(y))) || todos[0]; if (!e) return null;
      let c = e.getBoundingClientRect();
      if (c.top < 0 || c.bottom > innerHeight) { e.scrollIntoView({ block: "center" }); await new Promise((f) => setTimeout(f, 350)); c = e.getBoundingClientRect(); }
      const px = c.left + c.width / 2, py = c.top + c.height / 2, a = document.elementFromPoint(px, py);
      return { x: px, y: py, dice: (e.getAttribute("aria-label") || e.innerText || e.placeholder || e.id || "").replace(/\\s+/g, " ").trim().slice(0, 80), tapado: a && (e.contains(a) || a.contains(e)) ? "" : a ? a.tagName.toLowerCase() + (a.id ? "#" + a.id : "") + "." + String(a.className?.baseVal ?? a.className).split(" ")[0] : "nada" };
    })()`);
    if (!r) return null;
    await en(r.x, r.y);
    await sleep(espera);
    return r;
  };
  /** Igual que tocar, y si no está falla con su foto. */
  const toca = async (que, o) => { const r = await tocar(que, o); if (!r) { await foto(`no-esta-${x.nombre}-${String(que)}`.replace(/[^a-záéíóúñ0-9]+/gi, "-").slice(0, 70)).catch(() => undefined); throw new Error(`${x.nombre}: no se ve ${que}`); } return r; };
  const lee = (sel) => valor(`(document.querySelector(${JSON.stringify(sel)})?.textContent ?? "").replace(/\\s+/g, " ").trim()`);
  const ir = async (ruta, espera = 2500) => { const u = new URL(ruta, SITIO); if (x.opciones.idioma && !u.searchParams.has("lang") && !/^\/(v|c)\//.test(u.pathname)) u.searchParams.set("lang", x.opciones.idioma); if (!u.searchParams.has("theme") && !/^\/(v|c)\//.test(u.pathname)) u.searchParams.set("theme", x.opciones.tema); await p.send("Page.navigate", { url: u.href }, 40_000); await sleep(espera); };
  const poner = (sel, texto) => enLaPagina(p, (q, t) => { const e = document.querySelector(q); if (!e) throw new Error(`no está ${q}`); e.focus(); e.value = t; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, sel, texto);
  return {
    valor, llega, esperar, foto, tocar, toca, lee, ir, poner, en,
    /** Escribe con el teclado donde está el cursor. `tecla` aprieta una: Enter, Tab, Escape, ArrowDown, " ". */
    escribir: (texto) => p.send("Input.insertText", { text: texto }),
    tecla: async (key, { shift = false } = {}) => { const n = { Enter: 13, Tab: 9, Escape: 27, " ": 32, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39 }[key] ?? 0; for (const type of ["keyDown", "keyUp"]) await p.send("Input.dispatchKeyEvent", { type, key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: n, modifiers: shift ? 8 : 0, ...(type === "keyDown" && key === "Enter" ? { text: "\r" } : type === "keyDown" && key === " " ? { text: " " } : {}) }); await sleep(120); },
    recargar: async (espera = 3000) => { await p.send("Page.reload", {}, 40_000); await sleep(espera); },
    /** El Atrás del navegador. Devuelve false si no hay a dónde volver. */
    atras: async (espera = 1500) => { const { currentIndex, entries } = await p.send("Page.getNavigationHistory"); if (currentIndex < 1) return false; await p.send("Page.navigateToHistoryEntry", { entryId: entries[currentIndex - 1].id }); await sleep(espera); return true; },
    /** corta: sin internet, tampoco para el sitio. lenta: un 3G flojo. bien: como siempre. */
    red: async (como) => { x.sinRed = como === "corta"; await p.send("Network.emulateNetworkConditions", como === "corta" ? { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 } : como === "lenta" ? { offline: false, latency: 400, downloadThroughput: 60_000, uploadThroughput: 30_000 } : { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); },
    /** Corta uno o más servicios, por ejemplo ["*s.tinkazo.app*"]. Lo de la red principal sigue cortado siempre. Con [] vuelven. */
    bloquear: (cuales) => p.send("Network.setBlockedURLs", { urls: [...CORTADOS, ...cuales] }),
    /** El reloj del aparato corrido, en horas (antes de abrir la página). */
    reloj: (horas) => p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const D = Date, c = ${horas * 3_600_000}; const N = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + c); } static now() { return D.now() + c; } }; globalThis.Date = N; })()` }),
    /** Otra pestaña de la misma persona, con lo mismo guardado. */
    otraPestana: (nombre = `${x.nombre} (otra pestaña)`) => pestana(nombre, x.contexto, x.opciones),
    cerrar: () => p.send("Page.close", {}, 5_000).catch(() => undefined),
    /** Lo que se ve y se puede tocar, con su texto y su lugar. */
    botones: () => valor(`[...document.querySelectorAll("button, a[href], input, textarea, select, [role=button], [role=radio], [role=tab], summary")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest("[inert]"); }).map((e) => { const r = e.getBoundingClientRect(); return (e.getAttribute("aria-label") || e.innerText || e.placeholder || e.id || e.tagName).replace(/\\s+/g, " ").trim().slice(0, 60) + " [" + Math.round(r.left) + "," + Math.round(r.top) + " " + Math.round(r.width) + "x" + Math.round(r.height) + "]" + (e.disabled ? " apagado" : ""); })`),
    /** Todo lo que se lee a la vista, renglón por renglón. */
    texto: () => valor(`(() => { const s = [], c = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (c.nextNode()) { const n = c.currentNode, e = n.parentElement; if (!n.data.trim() || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(e.tagName) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect(); if (r.width > 1 && r.bottom > 0 && r.top < innerHeight) s.push(n.data.trim().replace(/\\s+/g, " ")); } return s; })()`),
    /** Lo que oye un lector de pantalla, en orden: su papel, su nombre y su estado. */
    oido: async () => { const { nodes } = await p.send("Accessibility.getFullAXTree"); return nodes.filter((n) => !n.ignored && n.role && !/^(none|generic|InlineTextBox|StaticText|RootWebArea)$/.test(n.role.value)).map((n) => `${n.role.value}: ${n.name?.value ?? ""}${(n.properties ?? []).filter((q) => ["disabled", "expanded", "checked", "focused", "live"].includes(q.name) && q.value.value).map((q) => ` (${q.name} ${q.value.value})`).join("")}`); },

    /* ---------------------------------------------------- los pasos de quien organiza, siempre en Prueba */
    async herramienta({ extra = "", ritmo = "rapido" } = {}) {
      await ir(`/?red=prueba${ritmo ? `&pace=${ritmo}` : ""}${extra}#sortear`, 1500);
      await esperar("la herramienta", "document.body?.hasAttribute('data-mundo-vivo') && document.querySelector('#mundo-traer, #btn-freeze')", 80);
      const modo = await valor("String(sessionStorage.getItem('tinkazo.red'))");
      if (modo !== "prueba") throw new Error(`no abrió en Prueba (dice ${modo}): no se toca nada`);
    },
    /** Entra con la cuenta de prueba, como cualquiera que toca Entrar. */
    async entrar() {
      for (let vez = 1; ; vez++) {
        try {
          await esperar("el botón de entrar", HAY_BOTON_ENTRAR_JS, 30);
          await sleep(500);
          await valor(TOCAR_ENTRAR_JS);
          await esperar("la cuenta de prueba en la ventana de entrar", "document.querySelector('[data-cuenta-de-prueba]') && !document.querySelector('[data-cuenta-de-prueba]').closest('[hidden]')", 25);
          await sleep(600);
          await valor(TOCAR_CUENTA_DE_PRUEBA_JS);
          await esperar("la cuenta adentro", YA_ENTRO_JS, 100);
          return void (await sleep(800));
        } catch (e) { if (vez === 2) throw e; await p.send("Page.reload", {}, 40_000); await sleep(4000); if (await valor(YA_ENTRO_JS).catch(() => false)) return; }
      }
    },
    /** La lista entera de una vez, como si la pegaran. */
    async cargar(nombres) { await poner("#ta", nombres.join("\n")); await esperar("la tecla de sortear", "document.getElementById('btn-freeze')?.checkVisibility() && !document.getElementById('btn-freeze').disabled", 25); await sleep(600); },
    /** Los premios, uno por uno, en su ventana. */
    async premios(cuales) {
      await valor("document.querySelector('#mundo-premio-mas').click()");
      await esperar("la ventana de los premios", "document.querySelector('dialog[open] #mundo-premio-nombre')", 20);
      await sleep(700);
      for (const c of cuales) { await enLaPagina(p, (t) => { const e = document.getElementById("mundo-premio-nombre"); e.value = t; e.dispatchEvent(new Event("input", { bubbles: true })); e.form.requestSubmit(); }, c); await sleep(700); }
      await valor("document.querySelector('dialog[open] .mu-tecla').click()");
      await esperar("que se cierre la ventana de los premios", "!document.querySelector('dialog[open]')", 15);
      await sleep(1200);
    },
    /** El enlace del en vivo, el mismo del QR que mira la gente. Deja cerrada la ventana. */
    async enVivo() {
      await toca("#mundo-pantalla");
      await esperar("el QR del en vivo", "document.querySelector('.vp-qr img')?.hidden === false && document.querySelector('.vp [data-mandar]')?.disabled === false", 60);
      const dicho = await enLaPagina(p, async () => { let d = ""; const antes = window.open; window.open = (u) => { d = String(u); return { opener: null }; }; Object.defineProperty(navigator, "share", { value: undefined, configurable: true }); document.querySelector(".vp:not([data-lista]) [data-mandar]").click(); await new Promise((r) => setTimeout(r, 600)); window.open = antes; delete navigator.share; return decodeURIComponent(d); });
      const enlace = (dicho.match(/https?:\/\/\S+/g) ?? []).find((u) => u.startsWith(`${SITIO}/v/`)) ?? "";
      await sleep(400);
      await valor("document.querySelector('.vp [data-cerrar]')?.click()");
      await llega("!document.querySelector('.vp')", 10);
      if (!enlace) throw new Error("no salió el enlace del en vivo");
      return enlace;
    },
    /** El toque de Sortear y el sello en la red de prueba. Devuelve cuántos segundos tardó. */
    async sortear() {
      const desde = Date.now();
      if ((await valor("String(sessionStorage.getItem('tinkazo.red'))")) !== "prueba") throw new Error("no está en Prueba: no se sortea");
      await toca("#btn-freeze", { espera: 1200 });
      await esperar("el sello", SELLADA_JS, 240);
      return Math.round((Date.now() - desde) / 1000);
    },
    juegoAndando: () => valor(SHOW),
    /** Espera el número y toca Ver el juego si lo pide (con &grande=1 en `extra` de herramienta la espera va en grande y el juego sale solo). */
    async verElJuego(seg = 200) {
      for (const fin = Date.now() + seg * 1000; Date.now() < fin; await sleep(400)) {
        if (await valor(SHOW).catch(() => false)) return "salió solo";
        if (await valor("/^(Ver el juego|Watch the game)$/.test(document.getElementById('mundo-sigue')?.textContent.trim() ?? '') && document.getElementById('mundo-sigue').checkVisibility() && !document.querySelector('.espera')").catch(() => false)) { await toca("#mundo-sigue"); if (await llega(SHOW, 15)) return "se tocó Ver el juego"; }
        if (await valor("!!document.querySelector('.sg.sg-lista .pantalla-nombre')").catch(() => false)) return "ya está el resultado";
      }
      await foto(`trabado-${x.nombre}-el-juego`.replace(/[^a-z0-9]+/gi, "-")).catch(() => undefined);
      throw new Error(`${x.nombre}: en ${seg} s no salió el juego`);
    },
    /** Espera el juego y el resultado en grande. Devuelve quiénes ganaron, como se leen. */
    async quienGano(seg = 260) { await this.verElJuego(); await esperar("quien ganó, en grande", "document.querySelector('.sg.sg-lista .pantalla-nombre')", seg); await sleep(2200); return valor("[...document.querySelectorAll('.sg .pantalla-nombre')].map((e) => e.textContent.replace(/\\s+/g, ' ').trim())"); },
    /** La tecla del próximo premio, en el resultado en grande. */
    async siguiente() { await esperar("la tecla del que sigue", "document.querySelector('.sg #btn-again-sin')?.checkVisibility()", 25); await toca(".sg #btn-again-sin"); },
    /** Qué se tapa, se corta o se sale en lo que está a la vista. Muchos avisos son falsos: se mira la foto. */
    encimado: () => valor(`(() => {
      const W = innerWidth, H = innerHeight, salen = [], di = (e) => { let t = ""; for (let y = e; y && y !== document.body && t.length < 60; y = y.parentElement) { const n = y.id ? "#" + y.id : y.className && typeof y.className === "string" ? "." + y.className.trim().split(/\\s+/)[0] : y.tagName.toLowerCase(); t = n + (t ? " > " + t : ""); } return t; };
      const seVe = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      if (document.documentElement.scrollWidth > W + 1) salen.push("se corre de costado: " + document.documentElement.scrollWidth + " de " + W);
      const textos = [], camina = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (camina.nextNode()) { const n = camina.currentNode, e = n.parentElement; if (!n.data.trim() || !e || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(e.tagName) || !seVe(e)) continue; const g = document.createRange(); g.selectNodeContents(n); for (const r of g.getClientRects()) if (r.width > 2 && r.height > 6 && r.bottom > 0 && r.top < H) textos.push({ n, e, r }); }
      for (const { n, e, r } of textos) {
        const t = n.data.trim().replace(/\\s+/g, " ").slice(0, 40);
        if (r.left < -1 || r.right > W + 1) salen.push("se sale: " + t + " en " + di(e));
        const puntos = [[.1, .5], [.5, .5], [.9, .5]].map(([a, b]) => [r.left + r.width * a, r.top + r.height * b]).filter(([a, b]) => a > 0 && b > 0 && a < W && b < H), tapan = puntos.map(([a, b]) => document.elementFromPoint(a, b)).filter((a) => a && a !== e && !e.contains(a) && !a.contains(e)).filter((a) => { const v = a.closest(".sala, .espera, .ent-velo, .modal-back, [role=dialog], dialog[open]"); return !v || v.contains(e); });
        if (tapan.length) salen.push("tapado: " + t + " (" + di(e) + ") por " + di(tapan[0]));
        if (e.closest(".sr-only, .solo-lector, [class*=lector]")) continue; const c = getComputedStyle(e); if (e.scrollWidth > e.clientWidth + 2 && c.overflowX !== "visible" && c.overflowX !== "auto" && c.overflowX !== "scroll" && e.clientWidth > 0) salen.push("cortado: " + t + " en " + di(e));
      }
      return [...new Set(salen)].slice(0, 40);
    })()`),
  };
}
