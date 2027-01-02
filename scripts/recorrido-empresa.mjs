#!/usr/bin/env node
/**
 * El recorrido de una empresa que organiza con su cuenta de Tinkazo (#557), en Chrome y de punta a punta: arma el sorteo, lo abre, se anota
 * gente, cierra la lista con su huella, mira el show y el comprobante. La sala es la de verdad, en este mismo proceso, y el portero, la red y
 * la huella son de mentira (`scripts/lib/mundo-de-empresa.mjs`): nada sale a un servicio. Lo único de afuera es el número del faro público.
 *
 *   sh scripts/recorrido-empresa.sh --salida capturas                     arma el sitio y lo recorre
 *   node scripts/recorrido-empresa.mjs --dist dist --salida capturas      con el sitio ya armado
 *   opciones: --idioma es|en, --puerto 9790, --solo panel (sin pasar por otro aparato), --huella-muda (el aparato no abre ninguna ventana),
 *             --recarga (se corta internet al sellar y la página se recarga: el portero ya le llevó el sello a la sala),
 *             --pestana-nueva (lo mismo, y la pestaña se cerró: la mesa vuelve vacía), --se-apaga (lo mismo, y se sigue desde un celular),
 *             --falla (este aparato no puede cerrar: la pantalla lleva al código en el mismo panel, y al probar otra vez sale)
 *
 * En cada pantalla mira cinco tamaños y el zoom al 200 %: sin scroll de costado, una sola acción principal, blancos de toque y nada
 * cortado. Entre el toque de Sellar y el final del show anota lo que aparece, con las mismas reglas que `audit-flujo.mjs --momento`: lo único
 * que puede aparecer es la huella. Deja las fotos en 390 y 1366, en los dos temas, y sale con 1 si algo falla.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GUARDIA_EN_LA_PAGINA, REGLAS_DEL_MOMENTO } from "./lib/auditoria-momento.mjs";
import { CDP, enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { crearMundoDeEmpresa } from "./lib/mundo-de-empresa.mjs";
import { leerVercel } from "./lib/politica-de-guiones.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? (args[args.indexOf(n) + 1] ?? d) : d);
const DIST = opt("--dist", "dist"), SALIDA = opt("--salida", "recorrido-empresa"), IDIOMA = opt("--idioma", "es"), SOLO = opt("--solo", "todo");
const SITIO = "https://tinkazo.app";
const VISTAS = [["celular", 390, 844], ["celular-chico", 320, 568], ["tableta", 820, 1180], ["compu", 1366, 768], ["pantalla", 1920, 1080], ["zoom-200", 683, 384]];
const FOTOS = [["390", 390, 844], ["1366", 1366, 768]];
const DICE = {
  es: { sigue: "Seguir", abrir: "Abrir la inscripción", cerrar: "Cerrar la lista", dejar: "Elegir otro archivo", otro: "Seguir en mi celular", otroCel: "Seguir en otro celular" },
  en: { sigue: "Continue", abrir: "Open sign-up", cerrar: "Close the list", dejar: "Choose another file", otro: "Continue on my phone", otroCel: "Continue on another phone" },
}[IDIOMA];
mkdirSync(SALIDA, { recursive: true });

let mal = 0;
const ver = (que, bien, detalle = "") => {
  if (!bien) mal++;
  console.log(`${bien ? "bien" : "MAL "} ${que}${detalle ? `: ${typeof detalle === "string" ? detalle : JSON.stringify(detalle)}` : ""}`);
};

// El reloj de todos va atrasado lo justo para que la gente se pueda anotar en medio minuto. Nunca más de cinco: el faro ya dio esa ronda.
const CINCO = 300_000;
const hasta = (Date.now() % CINCO) + 30_000;
const atraso = hasta >= CINCO ? hasta - CINCO : hasta;
const mundo = await crearMundoDeEmpresa({ atraso });
const sitio = await servirComoVercel({ dist: DIST, vercel: leerVercel("vercel.json") });
const PUERTO = Number(opt("--puerto", "9790"));
const nav = await launch({ port: PUERTO, width: 1366, height: 768, exige3D: false, extra: ["--mute-audio", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"] });
const tope = setTimeout(() => (console.log("MAL: el recorrido pasó de 20 minutos"), process.exit(3)), 20 * 60_000);

/** Lo que va antes que los scripts de la página. Lo que cambia entre una corrida y otra se lee del almacén: acá no se pega ningún dato. */
const ANTES = `(() => {
  if (location.protocol !== 'https:') return;
  const corrido = Number(localStorage.getItem('__atraso') || 0);
  const Hora = Date, ahora = Date.now.bind(Date);
  const Nueva = class extends Hora { constructor(...a) { if (a.length) super(...a); else super(ahora() - corrido); } static now() { return ahora() - corrido; } };
  window.Date = Nueva;
  window.__huellas = [];
  for (const que of ['get', 'create']) { const o = navigator.credentials[que].bind(navigator.credentials); navigator.credentials[que] = (x) => { window.__huellas.push(que); return o(x); }; }
  if (localStorage.getItem('__sin-clave') === '1') PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => false;
  else PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => true;
})()`;

const CELULAR = "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";

const conectar = async (direccion) => {
  const ws = new WebSocket(direccion);
  await new Promise((si, no) => (ws.addEventListener("open", si), ws.addEventListener("error", no)));
  return new CDP(ws);
};
const elNavegador = await conectar((await (await fetch(`http://127.0.0.1:${PUERTO}/json/version`)).json()).webSocketDebuggerUrl);
/** Una pestaña de un navegador limpio: lo que guarda un aparato no lo ve otro. */
async function otroNavegador() {
  const { browserContextId } = await elNavegador.send("Target.createBrowserContext", {});
  const { targetId } = await elNavegador.send("Target.createTarget", { url: "about:blank", newWindow: true, browserContextId });
  const suya = (await (await fetch(`http://127.0.0.1:${PUERTO}/json/list`)).json()).find((t) => t.id === targetId);
  return conectar(suya.webSocketDebuggerUrl);
}

/** Una persona con su aparato: una pestaña con su propio almacén, su huella y el mundo de mentira. */
async function aparato(nombre, { celular = false, huella = true, adentro = true, guardada = true, sinClave = false } = {}) {
  const p = await otroNavegador();
  const x = { nombre, p, errores: [] };
  p.ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === "Runtime.exceptionThrown") x.errores.push(String(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).split("\n")[0]);
    // Mientras se sella la página pregunta antes de irse: acá se va igual, como quien se quedó sin batería.
    if (m.method === "Page.javascriptDialogOpening") void p.send("Page.handleJavaScriptDialog", { accept: true }).catch(() => undefined);
    if (m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    void (async () => {
      const u = new URL(request.url);
      let r;
      if (u.origin === SITIO) {
        const s = await fetch(sitio.base + u.pathname + u.search, { redirect: "manual" });
        r = { estado: s.status, cuerpo: Buffer.from(await s.arrayBuffer()), cabeceras: [...s.headers].filter(([k]) => !/content-(encoding|length)|transfer|strict-transport/i.test(k)) };
      } else r = await mundo.pedido(request);
      if (!r) return p.send("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" });
      const cabeceras = r.cabeceras ?? [["content-type", r.tipo], ["access-control-allow-origin", "*"], ["access-control-allow-headers", "authorization, content-type"], ["access-control-allow-methods", "GET, POST, PUT, OPTIONS"]];
      return p.send("Fetch.fulfillRequest", { requestId, responseCode: r.estado, responseHeaders: cabeceras.map(([name, value]) => ({ name, value })), ...(r.estado === 204 || r.estado === 304 ? {} : { body: Buffer.from(r.cuerpo).toString("base64") }) });
    })().catch((e) => x.errores.push(`pedido ${request.method} ${new URL(request.url).pathname}: ${String(e).slice(0, 120)}`));
  });
  for (const c of ["Runtime.enable", "Page.enable", "Log.enable"]) await p.send(c);
  await p.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await p.send("Emulation.setTimezoneOverride", { timezoneId: "America/La_Paz" });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  if (celular) await p.send("Emulation.setUserAgentOverride", { userAgent: CELULAR });
  await p.send("WebAuthn.enable", { enableUI: false });
  const { authenticatorId } = await p.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  if (huella) await p.send("WebAuthn.addCredential", { authenticatorId, credential: mundo.llave.virtual });
  x.huella = authenticatorId;
  // Se siembra desde una página quieta del sitio, antes de que corra nada suyo.
  await p.send("Page.navigate", { url: `${SITIO}/robots.txt` });
  await sleep(600);
  await enLaPagina(
    p,
    (d) => {
      localStorage.clear();
      sessionStorage.clear();
      for (const [k, v] of d) localStorage.setItem(k, v);
    },
    [
      ["__atraso", String(atraso)],
      ["tinkazo.empresa.piloto", "1"],
      ["tinkazo.oficial.confirmado", "1"],
      ...(sinClave ? [["__sin-clave", "1"]] : []),
      ...(adentro ? [["tinkazo.ingreso.sesion.mainnet", JSON.stringify(mundo.sesion)]] : []),
      ...(guardada ? [["tinkazo.llave.mainnet.cuentas", JSON.stringify([mundo.llave.guardada])]] : []),
    ],
  );
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: ANTES });
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: GUARDIA_EN_LA_PAGINA });
  await medida(x, celular ? 390 : 1366, celular ? 844 : 768);
  return x;
}

async function medida(x, ancho, alto) {
  await x.p.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: 1, mobile: ancho < 700 });
}
const ir = async (x, ruta) => {
  const u = new URL(ruta, SITIO);
  u.searchParams.set("lang", IDIOMA);
  await x.p.send("Page.navigate", { url: u.href });
  await sleep(1_500);
};
const espera = async (x, que, f, seg = 45, ...a) => {
  for (const fin = Date.now() + Math.min(seg, 60) * 1000; ; await sleep(250)) {
    if (await enLaPagina(x.p, f, ...a).catch(() => false)) return;
    if (Date.now() > fin) {
      const dice = await enLaPagina(x.p, () => document.body.innerText.replace(/\s+/g, " ").slice(0, 900)).catch(() => "");
      await foto(x, `trabado-${que.replace(/[^a-z0-9]+/gi, "-")}`).catch(() => undefined);
      throw new Error(`no llegó en ${seg} s: ${que}. Dice: ${dice}`);
    }
  }
};
const seVe = (sel) => [...document.querySelectorAll(sel)].some((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 1);
/** Un toque de verdad en lo que se ve con ese selector, o en el botón que dice ese texto. */
async function tocar(x, sel, despues = 500) {
  const donde = await enLaPagina(
    x.p,
    async (q) => {
      const ve = (e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 1 && !e.disabled;
      const e = /^[#.[]/.test(q) ? [...document.querySelectorAll(q)].find(ve) : [...document.querySelectorAll("button, a")].find((b) => ve(b) && b.textContent.trim() === q);
      if (!e) return null;
      e.scrollIntoView({ block: "center", behavior: "instant" });
      await new Promise((f) => setTimeout(f, 200));
      const r = e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    sel,
  );
  if (!donde) {
    const hay = await enLaPagina(x.p, () => [...document.querySelectorAll("button, a")].filter((b) => b.checkVisibility({ visibilityProperty: true })).map((b) => `${b.id ? `#${b.id} ` : ""}${b.textContent.trim().slice(0, 30)}`).slice(0, 50));
    await foto(x, `no-esta-${sel.replace(/[^a-z0-9]+/gi, "-")}`).catch(() => undefined);
    throw new Error(`no se ve ${sel}. Hay: ${hay.join(" / ")}`);
  }
  for (const type of ["mousePressed", "mouseReleased"]) await x.p.send("Input.dispatchMouseEvent", { type, ...donde, button: "left", clickCount: 1 });
  await sleep(despues);
}
const esperarYTocar = async (x, sel, despues) => {
  await espera(x, `que se vea ${sel}`, (q) => {
    const ve = (e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 1 && !e.disabled;
    return /^[#.[]/.test(q) ? [...document.querySelectorAll(q)].some(ve) : [...document.querySelectorAll("button, a")].some((b) => ve(b) && b.textContent.trim() === q);
  }, 45, sel);
  await tocar(x, sel, despues);
};
async function foto(x, nombre) {
  const { data } = await x.p.send("Page.captureScreenshot", { format: "jpeg", quality: 84 }, 60_000);
  writeFileSync(join(SALIDA, `${nombre}-${IDIOMA}.jpg`), Buffer.from(data, "base64"));
}

/** Lo que se mide en cada tamaño. `principal`: cuántas acciones principales puede haber. */
const MEDIR = (raizDe) => {
  const raiz = document.querySelector(raizDe) ?? document.body, salen = [];
  const ve = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.getBoundingClientRect().width > 1;
  if (document.documentElement.scrollWidth > innerWidth + 1) salen.push(`scroll de costado: ${document.documentElement.scrollWidth} de ${innerWidth}`);
  for (const b of raiz.querySelectorAll("button, a[href]")) {
    // El enlace para copiar es un renglón de texto, como siempre: el toque es Mandar el enlace.
    if (!ve(b) || b.closest(".sr-only") || b.textContent.trim().startsWith("https://")) continue;
    const r = b.getBoundingClientRect(), dice = (b.textContent.trim() || b.getAttribute("aria-label") || b.id).slice(0, 30);
    if (r.height < 43.5) salen.push(`chico ${dice} (${Math.round(r.height)})`);
    if (r.left < -1 || r.right > innerWidth + 1) salen.push(`afuera ${dice}`);
    if (b.scrollWidth > b.clientWidth + 2) salen.push(`cortado ${dice}`);
  }
  const principales = [...raiz.querySelectorAll("button.primary, .ccp-seguir, .cl-principal")].filter((b) => ve(b) && !b.disabled && b.getBoundingClientRect().top < innerHeight && b.getBoundingClientRect().bottom > 0);
  if (principales.length > 1) salen.push(`${principales.length} principales: ${principales.map((b) => b.textContent.trim()).join(", ")}`);
  return salen;
};
async function mirar(x, pantalla, raiz) {
  for (const [vista, w, h] of VISTAS) {
    await medida(x, w, h);
    await sleep(350);
    const salen = await enLaPagina(x.p, MEDIR, raiz);
    ver(`${pantalla} en ${vista}`, salen.length === 0, salen.join(" | "));
  }
  for (const [vista, w, h] of FOTOS)
    for (const tema of ["dark", "light"]) {
      await medida(x, w, h);
      await enLaPagina(x.p, (t) => void (document.documentElement.dataset.theme = t), tema);
      // Lo nuevo de la pantalla queda a la vista: la foto se compara con la de antes.
      await enLaPagina(x.p, (q) => document.querySelector(q)?.scrollIntoView({ block: "start", behavior: "instant" }), raiz);
      await sleep(500);
      await foto(x, `${pantalla}-${vista}-${tema}`);
    }
  await medida(x, 1366, 768);
}

// ---------------------------------------------------------------- los pasos

/** Arma el sorteo escribiendo una sola cosa, el nombre del negocio, y llega al panel. */
async function armar(x) {
  await ir(x, "/crear-campana.html");
  await esperarYTocar(x, "#mapa-tecla", 900);
  await espera(x, "el nombre", seVe, 30, "#ccp-nombre");
  await enLaPagina(x.p, () => {
    const e = document.getElementById("ccp-nombre");
    e.value = "Café Nora";
    e.dispatchEvent(new Event("input", { bubbles: true }));
    e.blur();
  });
  await sleep(400);
  await tocar(x, "#ccp-seguir");
  await espera(x, "los premios de un toque", seVe, 30, "#ccp-mano-100");
  ver("el campo del premio no está a la vista", !(await enLaPagina(x.p, seVe, "#ccp-premio-mano")));
  await mirar(x, "1-premio", "main");
  await tocar(x, "#ccp-mano-100");
  await tocar(x, "#ccp-seguir");
  await espera(x, "los cuatro días", seVe, 30, "#ccp-viernes");
  await mirar(x, "2-cuando", "main");
  await tocar(x, "#ccp-hoy", 800);
  ver("se ve una sola hora, la del sorteo", await enLaPagina(x.p, () => !!document.getElementById("ccp-sorteo") && !document.getElementById("ccp-abre")));
  // La más cercana que sirve: así la gente se anota en medio minuto.
  const pronto = new Date(Date.now() + 25 * 60_000 + CINCO);
  const hora = new Intl.DateTimeFormat("en-GB", { timeZone: "America/La_Paz", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(Math.floor(pronto.getTime() / CINCO) * CINCO));
  await enLaPagina(x.p, (h) => {
    const e = document.getElementById("ccp-sorteo");
    e.value = h;
    e.dispatchEvent(new Event("change", { bubbles: true }));
  }, hora);
  await sleep(500);
  console.log("  ", await enLaPagina(x.p, () => document.getElementById("ccp-se-anotan")?.textContent));
  await mirar(x, "2b-cuando-hoy", "main");
  for (let i = 0; i < 4 && !(await enLaPagina(x.p, seVe, "#ccp-activar")); i++) await tocar(x, "#ccp-seguir", 900);
  await mirar(x, "3-listo", "main");
  const url = await enLaPagina(x.p, () => location.href);
  await tocar(x, "#ccp-activar", 2_500);
  await espera(x, "el panel", (antes) => location.href !== antes && document.querySelector("#cpo-panel") !== null, 45, url);
}

const delPanel = (x) => enLaPagina(x.p, () => JSON.parse(localStorage.getItem("tinkazo.campana.org") || "{}").mainnet ?? null);

async function abrir(x) {
  await espera(x, "la sala de la campaña", () => !!JSON.parse(localStorage.getItem("tinkazo.campana.org") || "{}").mainnet?.sala, 60);
  const { sala, cuenta } = await delPanel(x);
  ver("la compu recuerda a la persona y no una cuenta", String(cuenta).startsWith("tk:"));
  const publico = await mundo.textoPublico(sala.id);
  ver("el texto público no nombra a nadie", !/v1:|tk:|example\.org/.test(publico) && !publico.includes(mundo.llave.cuenta));
  ver("abrió sin tocar la cuenta del proveedor", !mundo.visto.afuera.some((u) => u.includes("pollar")), mundo.visto.afuera.filter((u) => u.includes("pollar")));
  return sala;
}

async function cerrarYSortear(x, sala) {
  await esperarYTocar(x, DICE.cerrar, 900);
  // Dice con cuántas personas cierra, y pide confirmarlo.
  await esperarYTocar(x, "#cpo-panel button.primary", 900);
  await espera(x, "la lista en la mesa", () => document.getElementById("btn-freeze")?.checkVisibility() && !document.getElementById("btn-freeze").disabled, 60);
  await sleep(2_500);
  const tecla = await enLaPagina(x.p, () => document.getElementById("btn-freeze").textContent.trim());
  ver("la tecla dice sellar los cinco", tecla === (IDIOMA === "es" ? "Sellar los 5 nombres" : "Seal the 5 names"), tecla);
  await mirar(x, "6-por-sellar", "main");
  if (args.includes("--falla")) {
    mundo.opciones.noVaLaFirma = true;
    await tocar(x, "#btn-freeze", 1_500);
    await espera(x, "la pantalla de que este aparato no puede", () => document.querySelector(".ll-aparato .cl-principal")?.checkVisibility() === true, 30);
    await foto(x, "6f-no-puede");
    await tocar(x, ".ll-aparato .cl-principal", 1_200);
    const quedo = await enLaPagina(x.p, () => ({
      pantalla: !!document.querySelector(".ll-aparato"),
      codigo: document.querySelector("#cpo-panel .cpo-seguir")?.checkVisibility() === true,
      aLaVista: ((r) => !!r && r.top >= 0 && r.top < innerHeight)(document.querySelector("#cpo-panel .cpo-seguir")?.getBoundingClientRect()),
      foco: document.activeElement?.className ?? "",
      dejarla: /¿Dejar esta campaña\?|Leave this campaign\?|Sí, dejarla|Yes, leave it/u.test(document.getElementById("cpo-panel").innerText),
    }));
    ver("el código aparece en el mismo panel, a la vista y con el foco, sin preguntar si la deja", !quedo.pantalla && quedo.codigo && quedo.aLaVista && quedo.foco === "cpo-seguir" && !quedo.dejarla, quedo);
    await mirar(x, "6g-seguir-en-otro", "main");
    mundo.opciones.noVaLaFirma = false;
  }
  await enLaPagina(x.p, (r) => {
    window.__huellas.length = 0;
    window.__momento.armar(r);
  }, REGLAS_DEL_MOMENTO);
  // Con --huella-muda, el aparato toma el pedido y no abre nada ni da error: aparece el botón para pedirla otra vez, y con ese toque sale.
  const MUDA = args.includes("--huella-muda");
  const SE_PIERDE = args.includes("--pestana-nueva") || args.includes("--se-apaga");
  mundo.opciones.seCortaAlSellar = args.includes("--recarga") || SE_PIERDE;
  if (MUDA) await x.p.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId: x.huella, enabled: false });
  await tocar(x, "#btn-freeze", 1_500);
  if (MUDA) {
    ver("recién tocado no apura a nadie", !(await enLaPagina(x.p, seVe, "#huella-otra-vez")));
    await espera(x, "el botón para pedir la huella otra vez", seVe, 20, "#huella-otra-vez");
    await foto(x, "6b-huella-muda");
    await x.p.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId: x.huella, enabled: true });
    await tocar(x, "#huella-otra-vez", 1_000);
  }
  if (args.includes("--recarga")) {
    for (const fin = Date.now() + 30_000; mundo.fase(sala.id) !== "sellada" && Date.now() < fin; ) await sleep(250);
    ver("el portero le llevó el sello a la sala aunque la página no se enteró", mundo.fase(sala.id) === "sellada", mundo.visto.sala);
    await enLaPagina(x.p, () => window.__momento.desarmar());
    mundo.opciones.seCortaAlSellar = false;
    await ir(x, "/?campana&red=oficial");
    await espera(x, "la lista en la mesa otra vez", () => document.getElementById("btn-freeze")?.checkVisibility() && !document.getElementById("btn-freeze").disabled, 60);
    await sleep(2_500);
    await foto(x, "6c-recargada");
    await enLaPagina(x.p, (r) => {
      window.__huellas.length = 0;
      window.__momento.armar(r);
    }, REGLAS_DEL_MOMENTO);
    await tocar(x, "#btn-freeze", 1_500);
  }
  if (SE_PIERDE) {
    for (const fin = Date.now() + 30_000; mundo.fase(sala.id) !== "sellada" && Date.now() < fin; ) await sleep(250);
    ver("la sala quedó sellada y nadie hizo el show todavía", mundo.fase(sala.id) === "sellada", mundo.visto.sala);
    await x.p.send("Page.navigate", { url: `${SITIO}/robots.txt` });
    await sleep(600);
    mundo.opciones.seCortaAlSellar = false;
    if (args.includes("--se-apaga")) {
      x = await aparato("el celular que sigue", { celular: true });
      await ir(x, "/?campana&red=oficial");
      const TUS = IDIOMA === "es" ? "Ver tus campañas" : "See your campaigns";
      await espera(x, "Tus campañas", (t) => document.querySelector(".cpo-tus-fila") !== null || [...document.querySelectorAll("button")].some((b) => b.checkVisibility() && b.textContent.trim() === t), 60, TUS);
      if (!(await enLaPagina(x.p, seVe, ".cpo-tus-fila"))) await tocar(x, TUS, 1_500);
      await espera(x, "su campaña sellada en la lista", () => document.querySelector(".cpo-tus-fila") !== null, 30);
      await foto(x, "6d-sellada-en-otro");
      await esperarYTocar(x, "#cpo-panel button.primary", 900);
      // Pregunta antes: el otro aparato deja de manejarla.
      await esperarYTocar(x, "#cpo-panel button.primary", 1_500);
    } else {
      await enLaPagina(x.p, () => sessionStorage.clear());
      await ir(x, "/?campana&red=oficial");
    }
    await espera(x, "el mismo sorteo en la mesa", () => getComputedStyle(document.getElementById("sec-frozen")).display !== "none" || document.body.hasAttribute("data-mundo-despues"), 60);
    await sleep(2_500);
    await foto(x, "6e-en-la-mesa");
    ver("no dice quién ganó antes del show", await enLaPagina(x.p, () => !document.querySelector(".pantalla-nombre")));
    await enLaPagina(x.p, (r) => {
      window.__huellas.length = 0;
      window.__momento.armar(r);
    }, REGLAS_DEL_MOMENTO);
  }
  await espera(x, "el sello", () => document.body.hasAttribute("data-mundo-despues") || (document.getElementById("sec-frozen") && getComputedStyle(document.getElementById("sec-frozen")).display !== "none"), 60);
  if (SE_PIERDE) ver("no pide otra huella", (await enLaPagina(x.p, () => window.__huellas.join(","))) === "");
  else if (!args.includes("--recarga")) ver(MUDA ? "se pidió de nuevo una vez, con su toque" : "una sola huella para cerrar", (await enLaPagina(x.p, () => window.__huellas.join(","))) === (MUDA ? "get,get" : "get"));
  ver("el portero comparó la lista con la sala antes de pagar", mundo.visto.sellos.length === 1 && typeof mundo.visto.sellos[0]?.quedo?.lista === "string", mundo.visto.sellos[0]?.quedo);
  ver("el sello es del evento, con los premios de la campaña", mundo.visto.sellos[0]?.evento !== null && mundo.visto.sellos[0]?.ganadores === 1, { evento: mundo.visto.sellos[0]?.evento, ganadores: mundo.visto.sellos[0]?.ganadores });
  await foto(x, "7-sellada");
  for (let i = 0; i < 3; i++) {
    const termino = await espera(x, "el show o el resultado", () => document.getElementById("stadium")?.style.display === "block" || !!document.querySelector(".sg.sg-lista .pantalla-nombre, .pantalla-nombre"), 60).then(() => true, () => false);
    if (termino) break;
    // Si la espera ofrece ver el juego, es su tecla de siempre.
    // Con el sorteo retomado la tecla es la de ver el juego. Apagada, todavía lo está armando: se espera otra vuelta.
    for (const tecla of ["#mundo-sigue", "#btn-draw:enabled"]) if (await enLaPagina(x.p, seVe, tecla)) { await tocar(x, tecla, 800); break; }
  }
  await foto(x, "8-show");
  for (let i = 0; i < 4; i++) if (await espera(x, "quién ganó", () => !!document.querySelector(".pantalla-nombre")?.checkVisibility(), 60).then(() => true, () => false)) break;
  await sleep(2_500);
  await foto(x, "9-gano");
  // El sonido y Ver el video son del resultado de siempre: aparecen con quien ganó ya a la vista.
  const DEL_RESULTADO = /^button#(st-sound|btn-video)\b/;
  const aparecio = (await enLaPagina(x.p, () => window.__momento.desarmar())).filter((e) => e.que !== "descarga-de-codigo" && !(e.que === "llave-sin-preparar" && e.ms < (MUDA ? 20_000 : 5_000)) && !DEL_RESULTADO.test(e.detalle));
  ver("entre Sellar y el resultado no apareció nada más que la huella", aparecio.length === 0, aparecio);
  for (const fin = Date.now() + 30_000; mundo.fase(sala.id) !== "sorteada" && Date.now() < fin; ) await sleep(500);
  ver("el resultado llegó a la sala: los celulares lo ven", mundo.fase(sala.id) === "sorteada", mundo.fase(sala.id));
  return x;
}

async function comprobante(x) {
  await espera(x, "el comprobante guardado", () => JSON.parse(localStorage.getItem("tinkazo.campana.sorteos") || "[]").some((e) => e.comprobante), 45);
  const camino = await enLaPagina(x.p, () => JSON.parse(localStorage.getItem("tinkazo.campana.sorteos")).find((e) => e.comprobante).comprobante);
  await x.p.send("Page.navigate", { url: "about:blank" });
  await ir(x, camino);
  await espera(x, "quién cerró la lista", () => !!document.getElementById("v-empresa"), 60);
  const dice = await enLaPagina(x.p, () => document.getElementById("v-empresa").textContent);
  ver("el comprobante dice qué empresa cerró la lista", dice === (IDIOMA === "es" ? "Café Nora cerró esta lista desde su cuenta de Tinkazo." : "Café Nora closed this list from its Tinkazo account."), dice);
  await enLaPagina(x.p, () => document.getElementById("v-empresa").scrollIntoView({ block: "center" }));
  await foto(x, "10-comprobante");
}

try {
  const compu = await aparato("la compu");
  await armar(compu);
  const sala = await abrir(compu);
  await sleep(1_500);
  if (await enLaPagina(compu.p, (t) => [...document.querySelectorAll("button")].some((b) => b.checkVisibility() && b.textContent.trim() === t), DICE.abrir)) await tocar(compu, DICE.abrir, 1_500);
  await espera(compu, "la inscripción abierta", () => JSON.parse(localStorage.getItem("tinkazo.campana.org") || "{}").mainnet?.fase === "abierta", 60);
  await mirar(compu, "4-panel", "#cpo-panel");
  const gente = ["Beto Rojas", "Nora Quispe", "Carla Paz", "Dani Flores", "Eva Luna"];
  for (const [i, n] of gente.entries()) await mundo.anotar(sala.id, sala.clave, i + 1, n);
  await espera(compu, "los cinco nombres", (ns) => ns.every((n) => document.querySelector("#cpo-panel")?.textContent.includes(n.split(" ")[0])), 45, gente);

  if (SOLO === "todo" || SOLO === "aparatos") {
    // Otro aparato, con el código: los nombres de quienes ya estaban se ven. Y uno sin huella ni PIN dice qué hacer.
    const suya = `/?campana&red=oficial#seguir=${sala.evento}.${sala.clave}`;
    const sinClave = await aparato("un celular sin clave", { celular: true, huella: false, guardada: false, sinClave: true });
    mundo.opciones.preparada = false;
    await ir(sinClave, suya);
    await espera(sinClave, "qué le falta a este celular", () => !!document.getElementById("cpo-preparar"), 60);
    ver("el código no queda en la dirección", !(await enLaPagina(sinClave.p, () => location.href)).includes(sala.clave));
    await mirar(sinClave, "5-sin-clave", "#cpo-panel");
    ver("y ve los nombres de quienes ya estaban", await enLaPagina(sinClave.p, (n) => document.body.textContent.includes(n), "Nora"));
    await enLaPagina(sinClave.p, () => {
      localStorage.removeItem("__sin-clave");
      PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => true;
    });
    await tocar(sinClave, IDIOMA === "es" ? "Ya la puse" : "I added it", 1_500);
    await espera(sinClave, "preparar el celular", (t) => [...document.querySelectorAll("button")].some((b) => b.checkVisibility() && b.textContent.trim() === t), 30, IDIOMA === "es" ? "Prepará este celular" : "Set up this phone");
    await mirar(sinClave, "5b-preparar", "#cpo-panel");
    ver("sin errores en el celular", sinClave.errores.length === 0, sinClave.errores);
    mundo.opciones.preparada = true;
    // Sin el código, desde Tus campañas: la suya se usa acá con un toque, y para las de otra cuenta se entra con esa.
    const sinCodigo = await aparato("una compu sin el código");
    await ir(sinCodigo, "/?campana&red=oficial");
    const TUS = IDIOMA === "es" ? { ver: "Ver tus campañas", antes: "Entrar con la cuenta de antes" } : { ver: "See your campaigns", antes: "Sign in with your earlier account" };
    await espera(sinCodigo, "Tus campañas", (t) => document.querySelector(".cpo-tus-fila") !== null || [...document.querySelectorAll("button")].some((b) => b.checkVisibility() && b.textContent.trim() === t), 60, TUS.ver);
    if (!(await enLaPagina(sinCodigo.p, seVe, ".cpo-tus-fila"))) await tocar(sinCodigo, TUS.ver, 1_500);
    await espera(sinCodigo, "su campaña en la lista", () => document.querySelector(".cpo-tus-fila") !== null, 30);
    const laDeAntes = (t) => [...document.querySelectorAll("#cpo-panel details button")].some((b) => b.checkVisibility() && b.textContent.trim() === t);
    ver("a quien ve la suya no se le ofrece otra cuenta", !(await enLaPagina(sinCodigo.p, laDeAntes, TUS.antes)));
    await enLaPagina(sinCodigo.p, () => document.querySelector("#cpo-panel .cpo-de-antes summary").click());
    ver("y si no está la que busca, entra con la cuenta de antes", await enLaPagina(sinCodigo.p, laDeAntes, TUS.antes));
    await enLaPagina(sinCodigo.p, () => document.querySelector("#cpo-panel .cpo-de-antes summary").click());
    await mirar(sinCodigo, "5c-tus-campanas", "#cpo-panel");
    ver("sin errores en la compu sin el código", sinCodigo.errores.length === 0, sinCodigo.errores);
    // La primera compu la vuelve a tomar: la campaña está en un solo aparato por vez.
    // La sala deja un minuto entre una toma y otra.
    for (let i = 0; i < 2; i++) await sleep(32_000);
    const otra = await aparato("la compu otra vez");
    await ir(otra, suya);
    await espera(otra, "la campaña en la otra compu", () => JSON.parse(localStorage.getItem("tinkazo.campana.org") || "{}").mainnet?.fase === "abierta", 60);
    ver("a quien organiza le avisa un correo cuando se sigue en otro aparato", mundo.correos.length >= 1 && mundo.correos.every((c) => JSON.stringify(c.to).includes("ana@example.org")), String(mundo.correos.length));
    await comprobante(await cerrarYSortear(otra, sala));
    ver("sin errores en la otra compu", otra.errores.length === 0, otra.errores);
  } else {
    await comprobante(await cerrarYSortear(compu, sala));
  }
  ver("sin errores en la compu", compu.errores.length === 0, compu.errores);
} catch (e) {
  ver("el recorrido terminó", false, String(e?.stack ?? e).slice(0, 1_600));
} finally {
  clearTimeout(tope);
  console.log("   afuera se pidió:", [...new Set(mundo.visto.afuera)].join(" ") || "nada");
  console.log("   a la sala:", mundo.visto.aLaSala.slice(-25).join(" / "));
  console.log("   el portero le llevó el sello a la sala:", JSON.stringify(mundo.visto.sala));
  console.log("   al portero:", [...new Set(mundo.visto.portero)].join(" "));
  await nav.close();
  await sitio.cerrar();
  await mundo.cerrar();
}
console.log(mal ? `\nALGO NO DIO (${mal})` : "\ntodo bien");
process.exit(mal ? 1 : 0);
