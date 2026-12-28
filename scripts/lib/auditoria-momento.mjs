/**
 * El momento del sorteo no se interrumpe (`docs/ux.md`, principio 9): `node scripts/audit-flujo.mjs --momento`.
 *
 * El mismo recorrido que la prueba de `src/ui/momento-*.test.ts`, en Chrome de verdad, con la cuenta de prueba de testnet y la
 * red lenta (emulada con DevTools desde que la página está lista, antes de cargar la lista). Dos recorridos en el mismo Chrome:
 *
 *  1. Sellar con la espera en grande (`?grande=1`): desde el toque de Sellar la lista, el sello, la espera, el show que arranca
 *     solo y el resultado en grande, hasta que quien organiza lo cierra.
 *  2. Sortear desde la página (`?grande=0`): desde el toque de Sellar, la espera en la página, el toque de Lanzar el sorteo y el
 *     show, hasta unos segundos de anuncio de quien ganó.
 *
 * Entre el toque y el final cuenta, con la hora de cada cosa desde el toque:
 *  - ventanas nuevas del navegador (destinos nuevos de DevTools y `Page.windowOpen`);
 *  - cambios de página y recargas (`Page.frameNavigated` del marco principal, una ruta nueva con `history.pushState`, y la
 *    guardia de la página que ya no está armada al final porque el documento es otro);
 *  - pedidos de crear una llave (`navigator.credentials.create`) y de usar una que la cuenta de prueba no tiene (`get`);
 *  - descargas de código después del toque: scripts, módulos, `.wasm` y workers (los que arranca la página y los destinos de
 *    tipo worker que ve DevTools);
 *  - diálogos del navegador (`alert`, `confirm`, `prompt`, `beforeunload`);
 *  - permisos (notificaciones, ubicación, cámara) y compartir;
 *  - ventanas de la página (`role=dialog`, `aria-modal`, `dialog` abierto, `.modal-back`) que no son el show mismo (solo el
 *    elemento que lo arma: una ventana metida adentro de la espera, la cortina, el estadio o el resultado en grande cuenta),
 *    ofertas y preguntas nuevas, marcos nuevos (`iframe`) y, en el resultado en grande, un aviso (`role=alert`) o un botón
 *    que no estaba.
 * Lo que cuenta es lo mismo que en las pruebas (`scripts/lib/momento-reglas.mjs`). Un mismo hecho visto por las dos guardias va
 * en un solo renglón. Todo tiene que dar cero. Si no, sale con 1 y dice qué fue y cuándo; si un recorrido se corta, dice también
 * lo que apareció hasta ahí. Deja capturas en `--out`.
 *
 * Con `--ficha mundo` recorre lo mismo en la pantalla del mundo (#773): la tecla que lanza el juego es la de la página, y el resultado en
 * grande es la escena de quien ganó, que en el segundo recorrido también se cierra. La orden exacta:
 *
 *   VITE_MUNDO=1 VITE_SITIO_NUEVO=1 VITE_ANOTARSE_NUEVO=1 pnpm build && pnpm preview &
 *   CDP_PORT=9684 node scripts/audit-flujo.mjs --ficha mundo --momento --base http://localhost:4173
 *
 * Usa la cuenta de prueba y la testnet de verdad: corre en esta máquina, con su propio Chrome (`CDP_PORT`). Al terminar cierra
 * ese Chrome con todos sus procesos por su número (en Windows, `taskkill /PID <n> /T /F`), nunca por su nombre.
 */
import { spawnSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { enLaPagina, launch, sleep } from "./browser.mjs";
import { SELECTOR_BOTON_DEL_CUADRO, SELECTOR_CHIP_ENTRAR } from "./entrar.mjs";
import {
  ESCRIBE_EL_SHOW,
  DEL_RESULTADO,
  OFERTA_BANDERAS,
  OFERTA_FUENTE,
  PREGUNTA_FUENTE,
  SHOW,
  TEXTO,
  TOCABLE,
  VENTANAS,
  elementosConTexto,
  esDelRelator,
  esRotuloDeBoton,
  raices,
  seVe,
  textoPropio,
  todos,
} from "./momento-reglas.mjs";

/** La red lenta de un evento: 400 ms de ida y vuelta, 750 kbit/s de bajada y 250 de subida. */
export const RED_LENTA = { offline: false, latency: 400, downloadThroughput: Math.round((750 * 1024) / 8), uploadThroughput: Math.round((250 * 1024) / 8) };

/** Lo que la guardia de la página mira, de `scripts/lib/momento-reglas.mjs`. Viaja como argumento de `__momento.armar`. */
export const REGLAS_DEL_MOMENTO = { SHOW, DEL_RESULTADO, ESCRIBE_EL_SHOW, VENTANAS, TOCABLE, TEXTO, OFERTA_FUENTE, OFERTA_BANDERAS, PREGUNTA_FUENTE };

/**
 * Lo que se instala en la página antes que sus scripts. Anota en `window.__momento.eventos` solo mientras está armado
 * (`__momento.armar(REGLAS_DEL_MOMENTO)`): lo que ya estaba a la vista al armar no cuenta. Es código fijo: las reglas no se
 * pegan adentro, llegan como argumento al armar.
 */
export const GUARDIA_EN_LA_PAGINA = `(() => {
  if (window.__momento) return;
  const m = {
    armado: false, reglas: null, desde: 0, eventos: [], vistas: new WeakSet(), anotadas: new WeakSet(),
    botones: new WeakSet(), textos: new WeakMap(), marcos: new WeakSet(), fuentes: new WeakMap(), raicesVistas: new WeakSet(),
    grandes: new WeakSet(), traia: new WeakMap()
  };
  window.__momento = m;
  const ahora = () => Math.round(performance.now() - m.desde);
  const anotar = (que, detalle) => { if (m.armado) m.eventos.push({ que, detalle: String(detalle).slice(0, 160), ms: ahora() }); };
  // Lo que mira la guardia de las pruebas, con el mismo código (scripts/lib/momento-reglas.mjs): las raíces abiertas, lo que se ve
  // y de dónde sale cada texto.
  ${raices}
  ${todos}
  ${seVe}
  ${textoPropio}
  ${elementosConTexto}
  ${esRotuloDeBoton}
  ${esDelRelator}
  const seVeMedida = (el) => seVe(el, true);
  const texto = (el) => (el.textContent || '').replace(/\\s+/g, ' ').trim();
  const nombre = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).join('.') : '') + ' "' + texto(el).slice(0, 70) + '"';
  const adentroDeOtra = (el) => { for (let e = el.parentElement; e; e = e.parentElement) if (m.anotadas.has(e)) return true; return false; };
  let observador = null;
  const opcionesDeObservacion = {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['hidden', 'style', 'class', 'open', 'role', 'aria-modal', 'aria-hidden', 'src']
  };
  // Un shadow root nuevo también se observa, para que lo que se agregue adentro despierte a mirar. Se buscan solo desde lo que
  // cambió: recorrer la página entera en cada lote la haría lenta.
  const observarRaices = (desde) => {
    if (!observador) return;
    for (const r of raices(desde)) {
      if ((r.nodeType !== 9 && r.nodeType !== 11) || m.raicesVistas.has(r)) continue;
      m.raicesVistas.add(r);
      observador.observe(r, opcionesDeObservacion);
    }
  };
  const estaDentro = (el, conjunto) => {
    for (let e = el.parentElement || (el.getRootNode && el.getRootNode().host) || null; e; e = e.parentElement || (e.getRootNode && e.getRootNode().host) || null) if (conjunto.has(e)) return true;
    return false;
  };
  const tieneTextoPropio = (el) => { for (const n of el.childNodes) if (n.nodeType === 3 && (n.textContent || '').trim()) return true; return false; };
  /**
   * Lo que hay que mirar de un lote de cambios: los subárboles que cambiaron enteros (un elemento que se agregó, o al que le
   * cambió un atributo, que puede mostrar o esconder lo de adentro) y los elementos a los que solo les cambió su propio texto.
   * Sin lote (al armar y al desarmar) se mira todo el documento, una vez.
   */
  const loQueCambio = (registros) => {
    if (!registros) return { subarboles: [document], propios: [] };
    const subarboles = new Set();
    const propios = new Set();
    for (const r of registros) {
      if (r.type === 'attributes') { if (r.target.nodeType === 1) subarboles.add(r.target); continue; }
      if (r.type === 'characterData') { if (r.target.parentElement) propios.add(r.target.parentElement); continue; }
      if (r.target.nodeType === 1) propios.add(r.target);
      for (const n of r.addedNodes) if (n.nodeType === 1) subarboles.add(n);
    }
    return {
      subarboles: [...subarboles].filter((e) => !estaDentro(e, subarboles)),
      propios: [...propios].filter((e) => !subarboles.has(e) && !estaDentro(e, subarboles))
    };
  };
  const mirar = (registros) => {
    if (!m.armado) return;
    const { SHOW, DEL_RESULTADO, VENTANAS, TOCABLE, ESCRIBE_EL_SHOW, OFERTA, PREGUNTA } = m.reglas;
    const { subarboles, propios } = loQueCambio(Array.isArray(registros) ? registros : null);
    for (const d of subarboles) observarRaices(d);
    const enLosSubarboles = (sel) => subarboles.flatMap((d) => todos(sel, d));
    // closest no cruza una raíz abierta. Subimos por sus anfitriones y agrupamos por pantalla
    // para no volver a recorrer toda la lista de ganadores por un cambio dentro de un botón.
    const selector = "[role='alert'], " + TOCABLE;
    // Una clase o un cambio de estructura puede mostrar también un hermano o lo de su raíz abierta.
    // null pide revisar la pantalla completa. Solo para cambios de texto basta con la raíz afectada.
    const pantallas = new Map(enLosSubarboles('.pantalla').map((g) => [g, null]));
    const markScreen = (d, full) => {
      for (let e = d; e && e.closest; e = e.getRootNode().host) {
        const g = e.closest('.pantalla');
        if (!g) continue;
        if (full || !m.grandes.has(g)) pantallas.set(g, null);
        else {
          if (!pantallas.has(g)) pantallas.set(g, new Set());
          pantallas.get(g)?.add(e === d ? g : d.getRootNode());
        }
        break;
      }
    };
    for (const d of subarboles) markScreen(d, true);
    for (const r of registros || []) {
      if (r.type === 'childList' && [...r.removedNodes].some((n) => n.nodeType === 1)) markScreen(r.target.nodeType === 11 ? r.target.host : r.target, true);
    }
    for (const d of propios) markScreen(d, false);
    for (const [g, roots] of pantallas) {
      if (!seVeMedida(g)) continue;
      // La escena de quien ganó (#773) llega en dos golpes: primero el nombre, y con el resultado guardado sus botones, juntos. Los suyos
      // valen con los dos, y ningún otro: uno que se cuele ahí sale con quien ganó ya en grande. Un aviso encima no vale en ninguno.
      const escena = g.matches('.sg'), armandose = escena && !g.matches('.sg-lista');
      const suyo = (el) => !escena || el.matches(DEL_RESULTADO);
      const elements = roots ? [...roots].flatMap((r) => [...r.querySelectorAll(selector)]) : todos(selector, g);
      if (!armandose && !m.grandes.has(g)) {
        m.grandes.add(g);
        for (const el of elements) if (el !== g && el.matches(TOCABLE)) m.traia.set(el, suyo(el) && seVeMedida(el));
      }
      for (const el of elements) {
        if (el === g) continue;
        if (m.anotadas.has(el) || !seVeMedida(el)) continue;
        if (el.getAttribute('role') !== 'alert' && ((armandose && suyo(el)) || m.traia.get(el) === true)) continue;
        m.anotadas.add(el);
        anotar('aviso-en-grande', nombre(el));
      }
    }
    // Solo el elemento que arma el show queda exento: lo que cuelga adentro cuenta igual.
    for (const el of enLosSubarboles(VENTANAS)) {
      if (m.vistas.has(el) || m.anotadas.has(el) || el.matches(SHOW) || !seVeMedida(el) || adentroDeOtra(el)) continue;
      m.anotadas.add(el);
      anotar('ventana-de-la-pagina', nombre(el));
    }
    // Un marco nuevo, como el aviso de ingreso de otro sitio, es algo que se carga solo después del toque. Se buscan también
    // dentro de shadow roots abiertos.
    for (const el of enLosSubarboles('iframe, frame')) {
      const src = el.getAttribute('src') || '';
      if (!m.marcos.has(el)) {
        m.marcos.add(el);
        // Su fuente queda anotada: si después se le carga otra dirección, ese cambio también se ve.
        m.fuentes.set(el, src);
        anotar('marco', nombre(el) + (src ? ' ' + src : ''));
      } else if (m.fuentes.has(el) && m.fuentes.get(el) !== src) {
        m.fuentes.set(el, src);
        anotar('marco', nombre(el) + (src ? ' ' + src : ''));
      }
    }
    // Un botón o un enlace al que solo le cambió el texto de adentro también cuenta.
    const tocables = new Set(enLosSubarboles(TOCABLE));
    for (const p of propios) { const c = p.closest(TOCABLE); if (c) tocables.add(c); }
    for (const el of tocables) {
      if (m.botones.has(el) || m.anotadas.has(el) || !seVeMedida(el) || adentroDeOtra(el) || !OFERTA.test(el.textContent || '')) continue;
      m.anotadas.add(el);
      anotar('oferta', nombre(el));
    }
    const conTexto = new Set(subarboles.flatMap((d) => elementosConTexto(d)));
    for (const p of propios) if (tieneTextoPropio(p)) conTexto.add(p);
    for (const el of conTexto) {
      if (m.anotadas.has(el)) continue;
      const t = textoPropio(el);
      if (!t || !PREGUNTA.test(t)) continue;
      if (esDelRelator(el, ESCRIBE_EL_SHOW) || esRotuloDeBoton(el) || !seVeMedida(el) || adentroDeOtra(el)) continue;
      const antes = m.textos.get(el);
      if (antes && antes.visible && antes.texto === t) continue;
      m.anotadas.add(el);
      anotar('pregunta', nombre(el));
    }
  };
  m.armar = (r) => {
    if (!r || typeof r.VENTANAS !== 'string' || typeof r.TEXTO !== 'string') throw new Error('__momento.armar: faltan las reglas');
    m.reglas = {
      SHOW: r.SHOW, DEL_RESULTADO: r.DEL_RESULTADO, VENTANAS: r.VENTANAS, TOCABLE: r.TOCABLE, TEXTO: r.TEXTO, ESCRIBE_EL_SHOW: r.ESCRIBE_EL_SHOW,
      OFERTA: new RegExp(r.OFERTA_FUENTE, r.OFERTA_BANDERAS), PREGUNTA: new RegExp(r.PREGUNTA_FUENTE, 'u')
    };
    const { VENTANAS, TOCABLE } = m.reglas;
    m.eventos = [];
    m.vistas = new WeakSet(todos(VENTANAS).filter(seVeMedida));
    m.botones = new WeakSet(todos(TOCABLE).filter(seVeMedida));
    m.textos = new WeakMap(elementosConTexto().map((p) => [p, { texto: textoPropio(p), visible: seVeMedida(p) }]));
    m.marcos = new WeakSet(todos('iframe, frame'));
    m.fuentes = new WeakMap(todos('iframe, frame').map((el) => [el, el.getAttribute('src') || '']));
    m.desde = performance.now();
    m.armado = true;
    observarRaices(document);
  };
  m.desarmar = () => { mirar(); m.armado = false; return m.eventos; };
  observador = new MutationObserver((registros) => mirar(registros));
  observador.observe(document, opcionesDeObservacion);
  m.raicesVistas.add(document);
  // Abrir una raíz en algo que ya estaba en la página no avisa a nadie: se observa en el momento. La de algo que todavía no está se ve al insertarlo.
  const abrirRaiz = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (o) {
    const raiz = abrirRaiz.call(this, o);
    if (m.armado && this.isConnected) observarRaices(this);
    return raiz;
  };
  const envolver = (obj, clave, que) => {
    if (!obj || typeof obj[clave] !== 'function') return;
    const deVerdad = obj[clave].bind(obj);
    try { Object.defineProperty(obj, clave, { configurable: true, writable: true, value: (...a) => { anotar(que, clave); return deVerdad(...a); } }); } catch {}
  };
  envolver(window, 'open', 'ventana-nueva');
  if (navigator.credentials) { envolver(navigator.credentials, 'create', 'crear-llave'); envolver(navigator.credentials, 'get', 'llave-sin-preparar'); }
  if (window.Notification) envolver(Notification, 'requestPermission', 'permiso');
  if (navigator.geolocation) { envolver(navigator.geolocation, 'getCurrentPosition', 'permiso'); envolver(navigator.geolocation, 'watchPosition', 'permiso'); }
  if (navigator.mediaDevices) envolver(navigator.mediaDevices, 'getUserMedia', 'permiso');
  envolver(navigator, 'share', 'compartir');
  // Un worker que arranca después del toque es código que se baja y se pone a correr.
  for (const clase of ['Worker', 'SharedWorker']) {
    const C = window[clase];
    if (typeof C !== 'function') continue;
    window[clase] = new Proxy(C, { construct(t, a) { anotar('descarga-de-codigo', clase + ' ' + String(a[0] || '')); return Reflect.construct(t, a); } });
  }
  const ruta = () => location.pathname;
  const push = history.pushState.bind(history);
  history.pushState = (e, t, u) => { if (u != null && new URL(String(u), location.href).pathname !== ruta()) anotar('pagina', 'history.pushState ' + u); return push(e, t, u); };
  addEventListener('pagehide', () => anotar('pagina', 'la página se va (' + location.pathname + ')'));
})()`;

/** Código: un script, un módulo o un `.wasm`. */
const esCodigo = (r) => r.type === "Script" || /\.(m?js|wasm)(\?|#|$)/.test(r.url ?? "");
/** Los destinos de DevTools que son código aparte de la página. */
const WORKERS = new Set(["worker", "shared_worker", "service_worker"]);

/** Un clic de verdad (el gesto que pide la pantalla completa) en el centro del elemento, después de traerlo a la vista. */
async function clicReal(page, sel) {
  const p = await enLaPagina(
    page,
    (selector) => {
      const e = document.querySelector(selector);
      if (!e) return null;
      e.scrollIntoView({ block: "center", behavior: "instant" });
      const r = e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    sel,
  );
  if (!p) throw new Error(`no está ${sel}`);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "left", clickCount: 1 });
}

/** Toca el elemento con `click()`, si está. Devuelve si estaba. */
const tocar = (page, sel) =>
  enLaPagina(
    page,
    (selector) => {
      const e = document.querySelector(selector);
      if (!e) return false;
      e.click();
      return true;
    },
    sel,
  );

/** Espera hasta `topeMs` a que `cond(...args)` dé verdadero en la página. Devuelve si llegó. */
async function aguardar(page, cond, topeMs, args = []) {
  const t0 = Date.now();
  while (Date.now() - t0 < topeMs) {
    // La página puede estar navegando: eso es un todavía no.
    if (await enLaPagina(page, cond, ...args).catch(() => false)) return true;
    await sleep(400);
  }
  return false;
}

/**
 * Espera a que `cond(...args)` dé verdadero en la página, en tramos de 60 s, hasta `topeMs`, diciendo en qué paso va. Lanza con
 * el paso si no llega.
 */
async function esperar(page, paso, cond, topeMs = 60_000, args = []) {
  const t0 = Date.now();
  while (Date.now() - t0 < topeMs) {
    if (await aguardar(page, cond, Math.min(60_000, topeMs - (Date.now() - t0)), args)) return Date.now() - t0;
    console.log(`    (sigue esperando: ${paso}, ${Math.round((Date.now() - t0) / 1000)} s)`);
  }
  throw new Error(`no llegó en ${Math.round(topeMs / 1000)} s: ${paso}`);
}

/** La cuenta de prueba: se conecta sola, o se retoma si este Chrome ya la tiene. */
async function conectarCuentaDePrueba(page) {
  if (await enLaPagina(page, () => !!localStorage.getItem("tinkazo.guest.secret.testnet"))) {
    await esperar(page, "retomar la cuenta de prueba", () => !!document.querySelector("#wallet-box .hello"));
    return;
  }
  // El botón de entrar, como en `scripts/lib/entrar.mjs`: el del cuadro de la herramienta si se ve y, si no, el de la cabecera.
  const hayBoton = (cuadro, chip) => {
    const p = document.querySelector(cuadro);
    return !!((p && p.getClientRects().length > 0 ? p : null) || document.querySelector(chip));
  };
  const tocarBoton = (cuadro, chip) => {
    const p = document.querySelector(cuadro);
    const b = (p && p.getClientRects().length > 0 ? p : null) || document.querySelector(chip);
    if (!b) return false;
    b.click();
    return true;
  };
  await esperar(page, "el botón de entrar", hayBoton, 60_000, [SELECTOR_BOTON_DEL_CUADRO, SELECTOR_CHIP_ENTRAR]);
  await enLaPagina(page, tocarBoton, SELECTOR_BOTON_DEL_CUADRO, SELECTOR_CHIP_ENTRAR);
  await esperar(page, "la ventana de ingreso", () => !!document.querySelector(".ent-velo.in-ventana"));
  await sleep(300);
  const tocada = await enLaPagina(page, () => {
    const e = document.querySelector("[data-cuenta-de-prueba]");
    if (!e || e.closest("[hidden]")) return false;
    e.click();
    return true;
  });
  if (!tocada) throw new Error("la ventana de ingreso no ofrece la cuenta de prueba");
  await esperar(page, "conectar la cuenta de prueba", () => !document.querySelector(".modal-back, .ent-velo") && !!document.querySelector("#wallet-box .hello"), 120_000);
}

/**
 * Lo que se mira desde DevTools mientras está armado: ventanas nuevas, descargas de código y diálogos del navegador. Los diálogos
 * se contestan enseguida para que la página no quede colgada.
 */
function vigilar(page, port) {
  const v = { armado: false, desde: 0, eventos: [], propios: new Set(), sondeo: null };
  const anotar = (que, detalle) => {
    if (v.armado) v.eventos.push({ que, detalle: String(detalle).slice(0, 160), ms: Date.now() - v.desde });
  };
  page.ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === "Network.requestWillBeSent" && esCodigo({ type: msg.params.type, url: msg.params.request?.url })) anotar("descarga-de-codigo", msg.params.request.url.replace(/^https?:\/\/[^/]+/, ""));
    else if (msg.method === "Page.javascriptDialogOpening") {
      anotar("dialogo-del-navegador", `${msg.params.type}: ${msg.params.message}`);
      page.send("Page.handleJavaScriptDialog", { accept: false }).catch(() => undefined);
    } else if (msg.method === "Page.windowOpen") anotar("ventana-nueva", msg.params.url);
    // Una navegación o una recarga del marco principal: la página de la sala cambió debajo del show.
    else if (msg.method === "Page.frameNavigated" && !msg.params.frame?.parentId) anotar("pagina", `navegó a ${String(msg.params.frame?.url ?? "").replace(/^https?:\/\/[^/]+/, "")}`);
    else if ((msg.method === "Target.attachedToTarget" || msg.method === "Target.targetCreated") && WORKERS.has(msg.params.targetInfo?.type)) anotar("descarga-de-codigo", `${msg.params.targetInfo.type} ${String(msg.params.targetInfo.url ?? "").replace(/^https?:\/\/[^/]+/, "")}`);
  });
  // Los workers que arranque la página: DevTools los ve como destinos propios. Sin pausarlos.
  page.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }).catch(() => undefined);
  page.send("Target.setDiscoverTargets", { discover: true }).catch(() => undefined);
  const destinos = async () => {
    try {
      return (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === "page").map((t) => ({ id: t.id, url: t.url }));
    } catch {
      return [];
    }
  };
  return {
    async armar() {
      v.propios = new Set((await destinos()).map((t) => t.id));
      v.eventos = [];
      v.desde = Date.now();
      v.armado = true;
      v.sondeo = setInterval(async () => {
        for (const t of await destinos()) {
          if (v.propios.has(t.id)) continue;
          v.propios.add(t.id);
          anotar("ventana-nueva", t.url || "(sin dirección)");
        }
      }, 400);
    },
    desarmar() {
      v.armado = false;
      clearInterval(v.sondeo);
      return v.eventos;
    },
  };
}

/** Abre la herramienta con la cuenta de prueba y la lista de ejemplo, ya con la red lenta. */
async function abrirConLaLista(browser, { base, lang, conMundo }, grande) {
  const page = await browser.open("about:blank");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1362, height: 632, deviceScaleFactor: 1, mobile: false, screenWidth: 1362, screenHeight: 632 });
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: GUARDIA_EN_LA_PAGINA });
  await page.send("Network.enable");
  // Con el movimiento reducido no hay show, que es la mitad de lo que se mira: hay máquinas que lo piden de fábrica.
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await page.send("Page.navigate", { url: `${base}/?theme=dark&lang=${lang}&red=prueba&grande=${grande ? 1 : 0}#sortear` });
  await esperar(page, "cargar la página", () => document.readyState === "complete" && !!window.__momento);
  const modo = await enLaPagina(page, () => String(sessionStorage.getItem("tinkazo.red")));
  if (modo !== "prueba") throw new Error(`el sitio no abrió en modo de prueba (tinkazo.red=${modo})`);
  if (conMundo) await esperar(page, "la pantalla del mundo", () => document.body.hasAttribute("data-mundo-vivo"), 20_000);
  await conectarCuentaDePrueba(page);
  // La red del evento, lenta, desde antes de cargar la lista y tocar Sellar.
  await page.send("Network.emulateNetworkConditions", RED_LENTA);
  await enLaPagina(page, () => {
    const nw = document.getElementById("nw");
    nw.value = "1";
    nw.dispatchEvent(new Event("change", { bubbles: true }));
    document.getElementById("btn-sample").click();
  });
  // Con `--ficha momentos`, en el celular la lista cargada se queda en la hoja: Seguir lleva a la mesa, donde está la tecla.
  await enLaPagina(page, () => {
    const seguir = document.getElementById("momento-lista-seguir");
    if (seguir?.checkVisibility()) seguir.click();
  });
  await esperar(page, "la lista de ejemplo y Sellar encendido", () => !document.getElementById("btn-freeze").disabled && document.getElementById("names").childElementCount >= 2);
  // La página quieta: lo que baja sola, con la red lenta, ya bajó.
  await sleep(8000);
  return page;
}

/** Arma las dos guardias (la de la página y la de DevTools) justo antes del toque. */
async function armar(page, devtools) {
  await enLaPagina(page, (reglas) => window.__momento.armar(reglas), REGLAS_DEL_MOMENTO);
  await devtools.armar();
}

/**
 * Junta lo de las dos guardias. Si la de la página ya no está armada, el documento es otro (una recarga o una navegación después
 * del toque), y lo que había anotado se perdió con el de antes: eso mismo es algo nuevo.
 */
async function desarmar(page, devtools) {
  const deDevtools = devtools.desarmar();
  let deLaPagina;
  try {
    deLaPagina = await enLaPagina(page, () => (window.__momento && window.__momento.armado ? window.__momento.desarmar() : null));
  } catch (e) {
    deLaPagina = [{ que: "pagina", detalle: `no se pudo leer la guardia de la página (${e.message})`, ms: deDevtools.at(-1)?.ms ?? 0 }];
  }
  if (deLaPagina === null) deLaPagina = [{ que: "pagina", detalle: "la guardia de la página ya no está armada: el documento cambió después del toque", ms: deDevtools.find((e) => e.que === "pagina")?.ms ?? 0 }];
  return [...deLaPagina, ...deDevtools].sort((a, b) => a.ms - b.ms);
}

/** Corre un recorrido ya armado: si se corta, lo que apareció hasta ahí viaja con el error. */
async function armadoHastaElFinal(page, devtools, recorrer) {
  await armar(page, devtools);
  try {
    await recorrer();
  } catch (e) {
    e.eventos = await desarmar(page, devtools).catch(() => devtools.desarmar());
    throw e;
  }
  return await desarmar(page, devtools);
}

/** La grabación ya dijo en qué quedó: guardada, con error o por guardar. */
const grabacionTerminada = () => ["guardado", "error", "pendiente"].includes(document.getElementById("grab-estado")?.dataset.grabacion);

/** Salta lo que queda del show. En los primeros segundos (3, 2, 1) el botón está y todavía no salta nada: se toca hasta que sale quien ganó. */
const saltarElShow = async (page) => {
  for (let i = 0; i < 60; i++) {
    const salio = await enLaPagina(page, () => !!document.querySelector(".pantalla") || getComputedStyle(document.getElementById("winner-box")).display !== "none");
    if (salio) return;
    await tocar(page, "#st-skip");
    await sleep(1000);
  }
};

/** El estadio del show a la vista. */
const hayShow = () => document.getElementById("stadium").style.display === "block";

/** La lista cerrada. En la pantalla del mundo lo dice el cuerpo de la página: la sección de antes no se ve nunca. */
const listaCerrada = () => (document.body.hasAttribute("data-mundo-vivo") ? document.body.hasAttribute("data-mundo-despues") : getComputedStyle(document.getElementById("sec-frozen")).display !== "none");

/** El resultado en grande, completo: en la escena de quien ganó, cuando ya están sus botones. */
const resultadoEnGrande = () => !!document.querySelector(".pantalla:not(.sg), .sg.sg-lista");

/** La tecla de lanzar encendida. En el mundo es la misma tecla de la página, cuando dice Ver el juego. */
const sePuedeLanzar = () => {
  const t = document.getElementById("mundo-sigue");
  return document.body.hasAttribute("data-mundo-vivo") ? !!t && !t.disabled && /^(Ver el juego|Watch the game)$/.test(t.textContent.trim()) : !document.getElementById("btn-draw").disabled;
};

/** Recorrido 1: Sellar con la espera en grande, hasta cerrar el resultado en grande. */
async function conLaGrande(browser, o, foto) {
  const page = await abrirConLaLista(browser, o, true);
  const devtools = vigilar(page, o.cdpPort);
  try {
    return await armadoHastaElFinal(page, devtools, async () => {
      await clicReal(page, "#btn-freeze");
      await esperar(page, "el sello", listaCerrada, o.selloMax);
      await esperar(page, "la espera en grande", () => !!document.querySelector(".espera"));
      await foto(page, "1-espera-en-grande");
      await esperar(page, "el show, que arranca solo desde la espera", hayShow, 180_000);
      await sleep(2500);
      await foto(page, "1-show");
      await saltarElShow(page);
      await esperar(page, "el resultado en grande", resultadoEnGrande);
      // El anuncio: lo que la sala mira mientras se guarda.
      await sleep(6000);
      await foto(page, "1-resultado-en-grande");
      await aguardar(page, grabacionTerminada, 60_000);
      await clicReal(page, ".pantalla [data-cerrar]");
      await esperar(page, "cerrar el resultado en grande", () => !document.querySelector(".pantalla"));
    });
  } finally {
    devtools.desarmar();
    await page.send("Page.close").catch(() => undefined);
  }
}

/** Recorrido 2: Sellar sin la espera en grande y Lanzar el sorteo desde la página, hasta el anuncio. */
async function desdeLaPagina(browser, o, foto) {
  const page = await abrirConLaLista(browser, o, false);
  const devtools = vigilar(page, o.cdpPort);
  try {
    return await armadoHastaElFinal(page, devtools, async () => {
      await clicReal(page, "#btn-freeze");
      await esperar(page, "el sello", listaCerrada, o.selloMax);
      await esperar(page, "que nazca la ronda", sePuedeLanzar, 180_000);
      await foto(page, "2-ronda-lista");
      await clicReal(page, o.conMundo ? "#mundo-sigue" : "#btn-draw");
      await esperar(page, "el show", hayShow);
      await sleep(2500);
      await saltarElShow(page);
      await esperar(page, "quien ganó", o.conMundo ? resultadoEnGrande : () => getComputedStyle(document.getElementById("winner-box")).display !== "none");
      await sleep(6000);
      await foto(page, "2-resultado");
      // Como en el recorrido 1: el anuncio dura hasta que la grabación dice en qué quedó.
      await aguardar(page, grabacionTerminada, 60_000);
      // En el mundo quien ganó siempre queda en grande: el momento termina cuando se cierra.
      if (!o.conMundo) return;
      await clicReal(page, ".pantalla [data-cerrar]");
      await esperar(page, "cerrar el resultado en grande", () => !document.querySelector(".pantalla"));
    });
  } finally {
    devtools.desarmar();
    await page.send("Page.close").catch(() => undefined);
  }
}

/**
 * Un mismo hecho en un renglón: lo que dicen las dos guardias de lo mismo, o las piezas de una misma descarga, si llegan juntas
 * (menos de un segundo y medio entre la primera y la última). Cada renglón cuenta una vez.
 */
export function juntarHechos(eventos) {
  const grupos = [];
  for (const e of [...eventos].sort((a, b) => a.ms - b.ms)) {
    const g = grupos.find((x) => x.que === e.que && e.ms - x.ms < 1500);
    if (g) {
      if (!g.detalles.includes(e.detalle)) g.detalles.push(e.detalle);
    } else grupos.push({ que: e.que, ms: e.ms, detalles: [e.detalle] });
  }
  return grupos;
}

/**
 * Los renglones que se imprimen: qué fue, cuándo y lo que trae. Una descarga se nombra por su pieza, sin carpeta ni huella, y
 * la misma pieza vista por la red, por la página y por DevTools (un worker) va una vez.
 */
export function renglones(eventos) {
  return juntarHechos(eventos).map((g) => {
    let detalles = g.detalles;
    if (g.que === "descarga-de-codigo") {
      const piezas = new Set(g.detalles.map((d) => d.replace(/^(worker|shared_worker|service_worker|Worker|SharedWorker) /, "").replace(/^.*\//, "").replace(/-[\w-]{8}\.(m?js|wasm).*$/, "").replace(/\.(m?js|wasm)$/, "").trim() || "worker"));
      // Un worker que DevTools vio antes de saber su dirección es el mismo que después se nombra.
      if ([...piezas].some((p) => p !== "worker" && /worker/i.test(p))) piezas.delete("worker");
      detalles = [...piezas];
    }
    return `${g.que} a los ${(g.ms / 1000).toFixed(1)} s del toque${detalles.length > 1 ? ` (${detalles.length})` : ""}: ${detalles.join(", ")}`;
  });
}

/** Cierra este Chrome con todos sus procesos, por su número y nunca por su nombre. */
async function cerrarChrome(browser) {
  if (process.platform === "win32" && browser.pid) spawnSync("taskkill", ["/PID", String(browser.pid), "/T", "/F"], { stdio: "ignore" });
  await browser.close();
}

export async function auditarElMomento(o) {
  await mkdir(o.out, { recursive: true });
  const foto = (page, nombre) => page.screenshot(join(o.out, `momento-${nombre}.png`)).catch(() => undefined);
  const browser = await launch({ port: o.cdpPort, width: 1362, height: 632 });
  console.log(`  Chrome en el puerto ${o.cdpPort}, proceso ${browser.pid}`);
  let fallas = 0;
  const contar = (eventos) => {
    if (eventos.length === 0) {
      console.log("  ✓ nada nuevo después del toque");
      return;
    }
    const lineas = renglones(eventos);
    fallas += lineas.length;
    for (const l of lineas) console.log(`  ✗ ${l}`);
  };
  try {
    for (const [nombre, recorrido] of [
      ["Sellar con la espera en grande, hasta cerrar el resultado en grande", conLaGrande],
      ["Sellar y Lanzar el sorteo desde la página, hasta el anuncio", desdeLaPagina],
    ]) {
      console.log(`\n  ${nombre}`);
      try {
        contar(await recorrido(browser, o, foto));
      } catch (e) {
        fallas++;
        console.log(`  ✗ el recorrido se cortó: ${e.message}`);
        if (e.eventos) {
          console.log(`    Lo que apareció hasta ahí:`);
          contar(e.eventos);
        }
      }
    }
  } finally {
    await cerrarChrome(browser);
  }
  console.log(`\n${fallas === 0 ? "✓ El momento del sorteo no se interrumpe." : `✗ ${fallas} cosa${fallas === 1 ? "" : "s"} después del toque.`}`);
  return fallas === 0 ? 0 : 1;
}
