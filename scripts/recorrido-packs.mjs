#!/usr/bin/env node
/**
 * El recorrido de comprar un pack con el QR del banco (#486), en Chrome sin ventana y sin ningún servicio de verdad: el sitio armado con
 * `VITE_PACKS_QR=1` contra el motor de verdad, con el proveedor y la red de mentira (`workers/patrocinio/src/qr-pack/servicio-prueba.ts`) y una
 * huella imitada que firma de verdad. Toca como una persona y en cada pantalla mide que haya una sola acción principal y a la vista, los blancos de
 * toque, el contraste, los nombres para el lector de pantalla, el texto cortado y que no haya que correr la página a los costados.
 *
 *   node scripts/recorrido-packs.mjs --dist dist-packs --out capturas-packs
 *   --vistas 320,360,390,768,1366,zoom-celular,zoom-compu   --temas light,dark   --idiomas es,en   --casos comprar,volver,...
 *   Mandando dólares digitales: --casos depositar,redes,parte,nopuedo
 *
 * El armado pide las banderas del sitio publicado más `VITE_PACKS_QR=1`, y `VITE_COMPRA_CON_DOLARES=1` para ver la otra forma de pagar. Los precios
 * son inventados: con PACKS_DEL_RECORRIDO y PRECIOS_DEL_RECORRIDO (como PACKS y PACKS_QR_PRECIOS) se miran otros. Sale con 1 si algo falla.
 */
import { createHash, createPrivateKey, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { StrKey } from "@stellar/stellar-sdk";
import qrcode from "qrcode-generator";
import { runnerImport } from "vite";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { leerVercel } from "./lib/politica-de-guiones.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";

const args = process.argv.slice(2);
const opcion = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const lista = (n, d) => opcion(n, d).split(",").filter(Boolean);
const SALIDA = opcion("--out", "capturas-packs");
const VISTAS = { 320: [320, 568, true, 1], 360: [360, 740, true, 1], 390: [390, 844, true, 1], 768: [768, 1024, true, 1], 1366: [1366, 768, false, 1], "zoom-celular": [195, 422, true, 2], "zoom-compu": [683, 384, false, 2] };
const PACKS = process.env.PACKS_DEL_RECORRIDO || "eventos4:1.9:4:15:0,eventos10:4.49:10:40:0,eventos25:8.2:25:90:0";
const PRECIOS = process.env.PRECIOS_DEL_RECORRIDO || "eventos4:22:1.75,eventos10:50:4.00,eventos25:93:7.10";
/** El pack más chico y el del medio, que es el que se compra, con cuántos eventos trae. */
const [CHICO, MEDIO] = PACKS.split(",").map((x) => x.split(":")[0]);
const TRAE = Number(PACKS.split(",")[1].split(":")[2]);
const SITIO = "https://tinkazo.app";
const PORTERO = "pm.tinkazo.app";
const MIN = 60_000;
const DIA = 24 * 60 * MIN;
/** La persona del recorrido: en el motor es ana. En la página, el resumen de un identificador inventado. */
const SUJETO = createHash("sha256").update("tinkazo.llave.sujeto.v1:1002003004005006007").digest("hex");
const SESION = `tk1.ana.${"x".repeat(43)}`;
/** Otra cuenta cualquiera, bien escrita. */
const AFUERA = "0x52908400098527886E0F7030069857D2E4169EE7";
/** Una cuenta cualquiera de Stellar, donde dice la orden que se paga. */
const DE_COBROS = StrKey.encodeEd25519PublicKey(randomBytes(32));

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const { module: motor } = await runnerImport(join(raiz, "workers/patrocinio/src/qr-pack/servicio-prueba.ts"), { root: raiz, configFile: false, logLevel: "error" });
mkdirSync(SALIDA, { recursive: true });
const dibujo = qrcode(0, "M");
dibujo.addData("prueba ".repeat(24));
dibujo.make();
const QR = { mediaType: "image/gif", data: dibujo.createDataURL(8, 16).split(",")[1] };

const sitio = await servirComoVercel({ dist: opcion("--dist", "dist"), vercel: leerVercel("vercel.json") });
const chrome = await launch({ port: Number(process.env.CDP_PORT || 9391), width: 1366, height: 768, exige3D: false });
const tope = setTimeout(() => {
  console.error("El recorrido tardó de más.");
  process.exit(3);
}, Number(opcion("--tope-min", "40")) * MIN);

const renglones = [];
const decir = (x) => {
  renglones.push(x);
  console.log(x);
  writeFileSync(join(SALIDA, "recorrido.txt"), renglones.join("\n"));
};

// ---------- la página ----------

const p = await chrome.open("about:blank");
let servicio = null;
let cerradas = false;
let errores = [];
let clave = "";
let fallas = 0;
let forma = { w: 390, h: 844, toque: true };
const CAB = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS", "Content-Type": "application/json" };
const contestar = (requestId, responseCode, cabeceras, cuerpo) => p.send("Fetch.fulfillRequest", { requestId, responseCode, responseHeaders: Object.entries(cabeceras).map(([name, value]) => ({ name, value })), ...(responseCode === 204 ? {} : { body: Buffer.from(cuerpo).toString("base64") }) }).catch(() => undefined);

/** Lo demás que la página le pregunta al servicio, con una persona que ya entró y preparó su aparato. */
function deSiempre(ruta) {
  const quedan = servicio.m.tiene("ana");
  const llaves = [{ ...servicio.par, rpId: "tinkazo.app", estado: "activa", etiqueta: "celular", creada: Date.now() - 20 * DIA, nacimiento: { hash: "a".repeat(64), hashInterno: "b".repeat(64), ledger: 1000, sobre: "AAAA" } }];
  const evento = { prendida: true, horas: 12, tandas: 8, premios: 50, abierto: null, usa: [{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }], cortesia: 0, tope: { quedan: 9, max: 12, faltaMs: null } };
  const contesta = {
    "/v1/llave/desafio": { desafio: randomBytes(32).toString("base64url"), vence: Date.now() + 60 * MIN },
    "/v1/llave/estado": { llaves, sorteos: { quedan, venceProximo: null }, cupoMes: { sellos: 1, max: 60, liberaEn: Date.now() + 9 * DIA }, regalo: { estado: "dado" }, gratisMes: { mes: "2027-01", faltaMs: 25 * DIA }, topes: { activas: 1, maxActivas: 4, puedeCrear: true, proximaEn: null }, evento },
    "/v1/patrocinio/cupo": { red: "mainnet", prendido: true, pagos: { premio: true, retiro: true, compra: servicio.dolares, costoRetiro: null, costoPremio: null, enCurso: null } },
    "/v1/llave/comprado": { cupon: true, venta: true },
  };
  return contesta[ruta] ?? null;
}

async function atender({ requestId, request }) {
  const u = new URL(request.url);
  if (u.origin === SITIO) {
    const r = await fetch(sitio.base + u.pathname + u.search);
    return contestar(requestId, r.status, Object.fromEntries([...r.headers].filter(([k]) => !/content-(encoding|length)|transfer/i.test(k))), Buffer.from(await r.arrayBuffer()));
  }
  if (request.method === "OPTIONS") return contestar(requestId, 204, CAB, "");
  if (u.host !== PORTERO || cerradas) return p.send("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" }).catch(() => undefined);
  const fijo = u.pathname === "/v1/llave/orden" ? { orden: motor.ordenPorStellar(servicio.m, JSON.parse(request.postData).producto, DE_COBROS) } : u.pathname === "/v1/llave/pago" ? { pagada: false, recibido: "0", total: "4.49", minimo: "4.49" } : deSiempre(u.pathname);
  if (fijo) return contestar(requestId, 200, CAB, JSON.stringify(fijo));
  const pedido = new Request(request.url, { method: request.method, headers: { ...request.headers, Origin: SITIO, "CF-Connecting-IP": "190.129.10.20" }, ...(request.postData ? { body: request.postData } : {}) });
  Object.defineProperty(pedido, "cf", { value: { country: servicio.desde } });
  const r = await servicio.s.atender(pedido);
  return contestar(requestId, r?.status ?? 404, CAB, r ? await r.text() : "{}");
}
p.ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.method === "Runtime.exceptionThrown") errores.push(String(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 200));
  if (m.method === "Log.entryAdded" && /Content Security/.test(m.params.entry.text)) errores.push(m.params.entry.text.slice(0, 200));
  if (m.method === "Fetch.requestPaused") void atender(m.params).catch((e) => errores.push(`servicio: ${String(e).slice(0, 160)}`));
});
await p.send("Log.enable");
await p.send("Fetch.enable", { patterns: [{ urlPattern: "http*://*" }] });
await p.send("WebAuthn.enable", { enableUI: false });
const { authenticatorId } = await p.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
const laHuellaContesta = (enabled) => p.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId, enabled });

/** Lo que corre antes que la página, con los datos en un argumento de la función y nunca pegados en el código. */
let antes = null;
async function antesDeLaPagina(fn, datos) {
  if (antes) await p.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: antes });
  const b64 = Buffer.from(JSON.stringify(datos)).toString("base64");
  ({ identifier: antes } = await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${fn})("${b64}")` }));
}
const sembrar = (b64) => {
  const d = JSON.parse(atob(b64));
  const reloj = Date.now.bind(Date);
  globalThis.__mas = 0;
  Date.now = () => reloj() + globalThis.__mas;
  globalThis.__puede = d.puede;
  if (globalThis.PublicKeyCredential) PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => globalThis.__puede;
  navigator.canShare = () => true;
  navigator.share = async (x) => void (globalThis.__mandado = x.text ?? "");
  if (navigator.clipboard) {
    navigator.clipboard.readText = async () => d.copiado;
    navigator.clipboard.writeText = async (x) => void (globalThis.__copiado = x);
  }
  globalThis.open = (u) => ((globalThis.__mandado = new URL(u).searchParams.get("text") ?? ""), { opener: null });
  try {
    if (location.origin !== d.sitio || localStorage.getItem("__vez") === d.vez) return;
    localStorage.clear();
    sessionStorage.clear();
    for (const [k, v] of Object.entries(d.guarda)) localStorage.setItem(k, v);
    localStorage.setItem("__vez", d.vez);
  } catch {
    /* about:blank no deja guardar */
  }
};

/** Empieza de cero: un servicio nuevo, y una persona con su aparato. `otroAparato`: la huella de acá no es la que abre su cuenta. */
async function empezar(o = {}) {
  cerradas = false;
  const s = motor.servicioDePrueba({ packs: PACKS, precios: o.precios ?? PRECIOS, env: { PACKS_QR_FIRMA: o.firma ?? "despues", ...o.env }, deposito: o.deposito === true, sinFondo: o.sinFondo === true });
  s.m.proveedor.dibujo = QR;
  s.m.persona("ana");
  if (o.otroAparato) {
    await s.m.comprar("ana", CHICO);
    s.m.pagar();
    await s.alDia(MIN);
    const toque = await s.m.ver("ana");
    if (toque.cuerpo.estado === "toque") await s.m.firmar("ana", s.m.huella("ana", toque.cuerpo));
    await s.alDia(MIN);
    s.m.persona("ana");
  }
  const aparato = s.m.aparatosDe("ana").at(-1).exportar().credenciales[0];
  await p.send("WebAuthn.clearCredentials", { authenticatorId });
  await p.send("WebAuthn.addCredential", {
    authenticatorId,
    credential: { credentialId: Buffer.from(aparato.credentialId, "base64url").toString("base64"), isResidentCredential: true, rpId: "tinkazo.app", privateKey: createPrivateKey({ key: aparato.jwk, format: "jwk" }).export({ type: "pkcs8", format: "der" }).toString("base64"), userHandle: Buffer.from(aparato.usuario || "AAAA", "base64url").toString("base64"), signCount: 1 },
  });
  await laHuellaContesta(true);
  const par = { credentialId: aparato.credentialId, cuenta: StrKey.encodeContract(randomBytes(32)), publicKey: aparato.publicKey };
  servicio = { s, m: s.m, par, dolares: o.dolares ?? true, desde: o.desde ?? "BO" };
  const T = Date.now();
  const sal = "0".repeat(32);
  const dueno = `${sal}.${createHash("sha256").update(`tinkazo.llave.dueno.v1:${sal}:tk:${SUJETO}`).digest("hex")}`;
  await p.send("Emulation.setTimezoneOverride", { timezoneId: o.zona ?? "America/La_Paz" });
  await antesDeLaPagina(sembrar, {
    sitio: SITIO,
    vez: randomBytes(6).toString("hex"),
    puede: o.puede ?? true,
    copiado: AFUERA,
    guarda: {
      "tinkazo.ingreso.sesion.mainnet": JSON.stringify({ sesion: SESION, vence: T + 25 * DIA, sujeto: SUJETO, google: T, acepto: T, nombre: "Ana Prueba", foto: "", correo: "ana@example.org" }),
      "tinkazo.llave.mainnet.cuentas": JSON.stringify([{ ...par, rpId: "tinkazo.app", etiqueta: "celular", nacimiento: { hash: "a".repeat(64), ledger: 1000, confianza: "plena" }, sembrada: T - 60 * MIN, dueno }]),
    },
  });
}

async function vista(nombre) {
  const [w, h, toque, zoom] = VISTAS[nombre];
  forma = { w, h, toque };
  const celular = "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
  await p.send("Emulation.setUserAgentOverride", { userAgent: toque ? celular : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36" });
  await p.send("Emulation.setTouchEmulationEnabled", { enabled: toque });
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: zoom, mobile: toque });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
}

const espera = async (que, fn, ...datos) => {
  for (const fin = Date.now() + 50_000; ; await sleep(150)) {
    if (await enLaPagina(p, fn, ...datos).catch(() => false)) return;
    if (Date.now() > fin) throw new Error(`no llegó: ${que}`);
  }
};
const fase = (...f) => espera(`la pantalla ${f.join(" o ")}`, (fs) => fs.includes(document.querySelector('[data-hoja="packs"]')?.dataset.fase), f);
const despierto = (accion) => espera(`el botón ${accion}`, (a) => document.querySelector(`[data-accion="${a}"]`)?.disabled === false, accion);
const ir = async (camino, { tema, idioma }) => {
  await p.send("Page.navigate", { url: "about:blank" });
  await sleep(200);
  await p.send("Page.navigate", { url: `${SITIO}/?${camino}lang=${idioma}&theme=${tema}#sortear` }, 50_000);
};
async function tocar(sel, despues = 400) {
  const donde = await enLaPagina(p, async (q) => {
    const e = [...document.querySelectorAll(q)].find((x) => x.getBoundingClientRect().width > 1);
    if (!e) return null;
    e.scrollIntoView({ block: "nearest" });
    await new Promise((f) => setTimeout(f, 150));
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, sel);
  if (!donde) throw new Error(`no está ${sel}`);
  if (forma.toque) {
    await p.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [donde] });
    await p.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else for (const type of ["mousePressed", "mouseReleased"]) await p.send("Input.dispatchMouseEvent", { type, ...donde, button: "left", clickCount: 1 });
  await sleep(despues);
}
const accion = (que, despues) => tocar(`[data-hoja] [data-accion="${que}"]`, despues);
const elegir = (pack, despues = 300) => tocar(`[data-pack="${pack}"]`, despues);

// ---------- medir ----------

/** Lo que está mal en la ventana que está adelante. Corre en la página. */
function medir(sinPrincipal) {
  const hojas = [...document.querySelectorAll(".modal-back")];
  const v = hojas.at(-1);
  if (!v) return { mal: ["no hay ninguna ventana"], dice: "" };
  const mal = [];
  const seVe = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && e.checkVisibility({ visibilityProperty: true });
  };
  const corto = (e) => (e.getAttribute("aria-label") || e.textContent || e.tagName).trim().slice(0, 30);
  if (document.documentElement.scrollWidth > innerWidth + 1) mal.push(`se corre a los costados ${document.documentElement.scrollWidth}`);

  const principales = [...v.querySelectorAll(".tecla")].filter(seVe);
  const tapada = sinPrincipal === "tapada";
  if (sinPrincipal !== null && !tapada && principales.length !== (sinPrincipal ? 0 : 1)) mal.push(`acciones principales: ${principales.length}`);
  for (const b of tapada ? [] : principales) {
    const r = b.getBoundingClientRect();
    const arriba = document.elementFromPoint(r.left + r.width / 2, r.bottom - 4);
    if (r.top < 0 || r.bottom > innerHeight + 1 || !(arriba && b.contains(arriba))) mal.push(`la principal no se ve entera: ${corto(b)}`);
  }

  for (const b of [...v.querySelectorAll("button, a[href], input")].filter(seVe)) {
    const r = b.getBoundingClientRect();
    if (r.height < 43.5 || r.width < 43.5) mal.push(`chico para el dedo: ${corto(b)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (r.left < -1 || r.right > innerWidth + 1) mal.push(`afuera: ${corto(b)}`);
    if (b.scrollWidth > b.clientWidth + 2 && b.tagName !== "INPUT") mal.push(`cortado: ${corto(b)}`);
    if (!(b.getAttribute("aria-label") || b.textContent || "").trim()) mal.push("un botón sin nombre");
  }
  const tarjeta = v.querySelector('[role="dialog"]') ?? v.querySelector(".modal-card");
  const nombre = tarjeta?.getAttribute("aria-label") || document.getElementById(tarjeta?.getAttribute("aria-labelledby") ?? "")?.textContent;
  if (!nombre?.trim()) mal.push("la ventana no dice su nombre");
  for (const i of [...v.querySelectorAll("img")].filter(seVe)) if (!i.alt || !i.complete || !i.naturalWidth) mal.push("una imagen rota o sin nombre");

  // El contraste, con los colores como los pinta el navegador.
  const pincel = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  const rgba = (c) => {
    pincel.clearRect(0, 0, 1, 1);
    pincel.fillStyle = c;
    pincel.fillRect(0, 0, 1, 1);
    return [...pincel.getImageData(0, 0, 1, 1).data];
  };
  const luz = ([r, g, b]) => [r, g, b].map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [0.2126, 0.7152, 0.0722][i], 0);
  const mirados = new Set();
  const textos = document.createTreeWalker(v, NodeFilter.SHOW_TEXT);
  while (textos.nextNode()) {
    const e = textos.currentNode.parentElement;
    if (!textos.currentNode.data.trim() || mirados.has(e) || !seVe(e) || e.closest("svg, [disabled]")) continue;
    mirados.add(e);
    if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== "inline") mal.push(`texto cortado: ${corto(e)}`);
    let fondo = null;
    for (let x = e; x && !fondo; x = x.parentElement) {
      const s = getComputedStyle(x);
      if (s.backgroundImage !== "none") fondo = "dibujo";
      else if (rgba(s.backgroundColor)[3] > 250) fondo = rgba(s.backgroundColor);
    }
    if (!fondo || fondo === "dibujo") continue;
    const s = getComputedStyle(e);
    const [a, b] = [luz(rgba(s.color)), luz(fondo)];
    const razon = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const grande = Number.parseFloat(s.fontSize) >= 24 || (Number.parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700);
    if (razon < (grande ? 3 : 4.5)) mal.push(`poco contraste ${razon.toFixed(2)}: ${corto(e)}`);
  }
  return { mal: [...new Set(mal)], dice: v.innerText.replace(/\s+/g, " ").trim() };
}

const hoja = [];
/** Saca la foto y mide. `dice`: lo que tiene que leerse, en español y en inglés. `sinPrincipal`: pantallas donde se elige o se espera, o `tapada` si algo la tapa a propósito. */
async function foto(nombre, { dice = null, sinPrincipal = false } = {}) {
  await sleep(450);
  const m = await enLaPagina(p, medir, sinPrincipal);
  const { data } = await p.send("Page.captureScreenshot", { format: "jpeg", quality: 82 }, 60_000);
  writeFileSync(join(SALIDA, `${clave}-${nombre}.jpg`), Buffer.from(data, "base64"));
  hoja.push({ nombre, data });
  const falta = dice?.[clave.endsWith("-en") ? 1 : 0];
  const leido = m.dice.replace(/\u00a0/g, " ");
  const mal = [...m.mal, ...(falta && !leido.toLowerCase().includes(falta.toLowerCase()) ? [`no dice: ${falta}`] : []), ...(/[;\u00ab\u00bb\u2014\u2192\u00b7]/.test(leido) ? ["un signo que no va"] : []), ...errores];
  errores = [];
  if (mal.length) fallas++;
  decir(`${mal.length ? "MAL" : "ok "} ${clave} ${nombre}${mal.length ? `: ${mal.join(" | ")}` : ""}\n      ${leido.slice(0, 330)}`);
}

/** Todas las fotos de una vuelta en una sola imagen. */
async function juntarLasFotos() {
  if (!hoja.length) return;
  const w = forma.w < 900 ? 300 : 560;
  const columnas = forma.w < 900 ? 8 : 4;
  const alto = Math.round((w * forma.h) / forma.w) + 26;
  const t = await chrome.open("about:blank");
  await t.send("Emulation.setDeviceMetricsOverride", { width: columnas * (w + 8), height: Math.ceil(hoja.length / columnas) * (alto + 8), deviceScaleFactor: 1, mobile: false });
  for (const x of hoja) {
    await enLaPagina(t, async (nombre, data, ancho) => {
      document.body.style.cssText = "margin:0;display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;background:#888;font:16px sans-serif";
      const d = document.createElement("div");
      const i = new Image();
      i.src = `data:image/jpeg;base64,${data}`;
      i.style.cssText = `display:block;width:${Number(ancho)}px`;
      d.append(nombre, i);
      document.body.append(d);
      await i.decode();
    }, x.nombre, x.data, w);
  }
  const { data } = await t.send("Page.captureScreenshot", { format: "jpeg", quality: 82 }, 60_000);
  writeFileSync(join(SALIDA, `hoja-${clave}.jpg`), Buffer.from(data, "base64"));
  await t.send("Page.close").catch(() => undefined);
  hoja.length = 0;
}

// ---------- los casos ----------

const abrirLosPacks = async (c) => {
  await ir("sumar=1&", c);
  await fase("packs");
  await sleep(500);
};
/** Del pack a su QR, con la huella si la pide. */
async function hastaElQr(pack = MEDIO) {
  await elegir(pack);
  await fase("confirmar");
  await despierto("ver-qr");
  await accion("ver-qr");
  await fase("qr");
}
/** Alguien en Lima: los dólares van primero. */
const DE_AFUERA = { dolares: false, desde: "PE", zona: "America/Lima" };
async function hastaLaDireccion(pack = "eventos10") {
  await elegir(pack);
  await fase("confirmar");
  await despierto("ver-qr");
  await accion("ver-qr");
  await fase("deposito");
}
const cerrarLaVentana = () => tocar(".packs-hoja .acct-x", 700);
const tuCuenta = async (c) => {
  await ir("", c);
  await espera("la cuenta", () => document.querySelector("#wallet-box .cuenta-chip")?.checkVisibility());
  await sleep(4_000);
  await enLaPagina(p, () => document.querySelector("#wallet-box .cuenta-chip").click());
  await espera("lo que quedó", () => document.querySelector(".packs-quedaron"));
};
/** Si eso se ve entero sin correr la hoja. */
const aLaVista = (sel) =>
  enLaPagina(p, (q) => {
    const r = [...document.querySelectorAll(q)].find((e) => e.checkVisibility())?.getBoundingClientRect();
    const c = document.querySelector('[data-hoja="packs"] > .dlg-cuerpo').getBoundingClientRect();
    return !!r && ((r.top >= c.top - 1 && r.bottom <= c.bottom + 1) || (r.top >= c.bottom - 1 && r.bottom <= innerHeight + 1));
  }, sel);
const exigir = (que, bien) => {
  if (bien) return;
  fallas++;
  decir(`MAL ${clave} ${que}`);
};

const CASOS = {
  /** La primera compra con la huella después: la constancia, el QR, el pago, el toque y sus eventos. */
  async comprar(c) {
    await empezar();
    await abrirLosPacks(c);
    await foto("01-elegir", { sinPrincipal: true, dice: ["No vencen", "They never expire"] });
    await elegir(MEDIO);
    await fase("confirmar");
    await despierto("ver-qr");
    await foto("02-confirmar", { dice: ["a una cuenta tuya", "an account of yours"] });
    exigir("el total no se ve", await aLaVista(".packs-precio"));
    await accion("ver-qr");
    await fase("qr");
    await foto("03-qr", { dice: ["Falta un toque", "One tap left"], sinPrincipal: !forma.toque });
    // Con la letra al doble no entra todo junto: ahí se corre.
    if (!clave.startsWith("zoom")) exigir("lo que falta hacer después de pagar no se ve", await aLaVista(".packs-falta"));
    if (forma.toque && (await enLaPagina(p, () => !!document.querySelector('[data-accion="guardar"]')))) {
      await accion("guardar", 700);
      await foto("04-guardado");
    }
    servicio.m.pagar();
    await servicio.s.alDia(5_000);
    await fase("toque");
    await foto("05-falta-un-toque", { dice: ["Confirmá que sos vos", "Confirm it is you"] });
    await accion("confirmar", 100);
    await fase("visto", "listo");
    await foto("06-sumando", { sinPrincipal: await enLaPagina(p, () => document.querySelector('[data-hoja="packs"]')?.dataset.fase === "visto") });
    await servicio.s.alDia(30_000);
    await fase("listo");
    await sleep(1_600);
    await foto("07-listo", { dice: ["Ya tenés", "You now have"] });
    exigir("los eventos no están", servicio.m.tiene("ana") === TRAE);
    await accion("armar", 1_000);
    exigir("no volvió a la herramienta", await enLaPagina(p, () => location.hash === "#sortear" && !document.querySelector('[data-hoja="packs"]')));
  },

  /** Cerrar la página con el QR a la vista. Con la huella antes el pack llega solo, y con la huella después se abre en el toque que falta. */
  async volver(c) {
    for (const [firma, llega, dice] of [["antes", "listo", ["Ya tenés", "You now have"]], ["despues", "toque", ["Confirmá que sos vos", "Confirm it is you"]]]) {
      await empezar({ firma });
      await abrirLosPacks(c);
      await hastaElQr();
      await cerrarLaVentana();
      await p.send("Page.navigate", { url: "about:blank" });
      servicio.m.pagar();
      await servicio.s.alDia(3 * MIN);
      await ir("", c);
      await fase(llega);
      await foto(`10-volvio-${firma}`, { dice });
    }
    exigir("no salió un solo correo", servicio.m.cartas.length === 1);
  },

  /** El QR que vence, y otro de la misma compra sin poner la huella de nuevo. */
  async vencer(c) {
    await empezar();
    await abrirLosPacks(c);
    await hastaElQr();
    const orden = servicio.m.proveedor.ultima().id;
    await servicio.s.alDia(20 * MIN);
    await enLaPagina(p, (ms) => void (globalThis.__mas = ms), 20 * MIN);
    await enLaPagina(p, () => void document.dispatchEvent(new Event("visibilitychange")));
    await fase("vencida");
    await foto("20-vencida", { dice: ["ya venció", "has expired"] });
    await accion("otro-qr");
    await fase("qr");
    exigir("el QR es el mismo", servicio.m.proveedor.ultima().id !== orden);
    exigir("pidió la huella otra vez", servicio.m.proveedor.cuantos("enlazar") === 1);
  },

  /** Un celular que no abre la ventana de la huella ni avisa: a los pocos segundos se puede tocar otra vez. */
  async muda(c) {
    await empezar();
    await abrirLosPacks(c);
    await elegir(MEDIO);
    await despierto("ver-qr");
    await laHuellaContesta(false);
    await accion("ver-qr");
    await despierto("ver-qr");
    await foto("30-no-aparecio", { dice: ["¿No apareció nada?", "Nothing came up?"] });
    await laHuellaContesta(true);
    await accion("ver-qr");
    await fase("qr");
    exigir("salió más de una orden", servicio.m.proveedor.ordenes.size === 1);
  },

  /** La huella de este aparato no es la que abre su cuenta: sigue en el otro, o usa lo que ya compró. */
  async otro(c) {
    await empezar({ otroAparato: true, env: { PACKS_QR_FIRMA: "antes" } });
    await abrirLosPacks(c);
    await elegir(MEDIO);
    await despierto("ver-qr");
    await accion("ver-qr");
    await fase("otro-aparato");
    await foto("40-otro-aparato", { dice: ["se abre con tu celular", "opens with your phone"] });
    if (await enLaPagina(p, () => !!document.querySelector('[data-accion="seguir-celular"]'))) {
      await accion("seguir-celular", 900);
      await foto("41-el-codigo", { sinPrincipal: true, dice: ["Escaneá", "Scan"] });
    }
    await accion("sin-aparato");
    await fase("sin-aparato");
    await foto("42-ya-no-lo-tengo", { dice: ["siguen siendo tuyos", "are still yours"] });
  },

  /** Un celular sin huella, cara ni clave: la pone y sigue en el mismo pack. */
  async clave(c) {
    await empezar({ puede: false });
    await abrirLosPacks(c);
    await elegir(MEDIO);
    if (!forma.toque) {
      await fase("otro-aparato");
      return foto("50-compu-sin-clave");
    }
    await fase("sin-clave");
    await foto("50-sin-clave", { dice: ["le falta una clave", "needs a screen lock"] });
    await accion("ya-la-puse");
    await fase("sin-clave-no");
    await foto("51-no-puede", { dice: ["Seguí en otro", "Continue on another"] });
    await enLaPagina(p, () => void (globalThis.__puede = true));
    await accion("ya-la-puse");
    await fase("confirmar");
  },

  /** Lo que sobró: se ve en Tu cuenta, se usa en otro pack o se manda. */
  async sobra(c) {
    await empezar({ firma: "antes" });
    await abrirLosPacks(c);
    await hastaElQr();
    servicio.m.pagar();
    servicio.m.red.entrar(servicio.m.suCuenta("ana"), 9_500_000);
    await servicio.s.alDia(40_000);
    await fase("listo");
    await cerrarLaVentana();
    await tuCuenta(c);
    await enLaPagina(p, () => void document.querySelector(".packs-quedaron").scrollIntoView({ block: "center" }));
    await foto("60-tu-cuenta", { dice: ["Te quedaron", "left from a payment"], sinPrincipal: (await enLaPagina(p, () => [...document.querySelectorAll(".modal-back")].at(-1)?.querySelectorAll(".tecla").length ?? 0)) === 0 });
    await tocar(".packs-quedaron [data-accion=\"usarlos\"]");
    await fase("packs", "confirmar", "tiene");
    if (await enLaPagina(p, () => document.querySelector('[data-hoja="packs"]')?.dataset.fase === "packs")) await elegir(CHICO);
    await fase("tiene");
    await foto("61-ya-tenes", { dice: ["Ya tenés", "You already have"] });
    await accion("usarlos");
    await servicio.s.alDia(30_000);
    await fase("listo");
    await cerrarLaVentana();
    await tuCuenta(c);
    await tocar(".packs-quedaron [data-accion=\"mandarlos\"]", 800);
    await foto("62-a-que-cuenta", { dice: ["No uses la de una casa de cambio", "Do not use an exchange address"] });
    await accion("pegar");
    await despierto("mandar");
    await foto("63-mandar", { dice: ["Mandar US$", "Send US$"] });
    await accion("mandar");
    await espera("que se mande", () => document.querySelector('[data-hoja="mandar"] [data-accion="cerrar"]'));
    await foto("64-mandados", { dice: ["Llegan en menos de un minuto", "They arrive in less than a minute"] });
    await servicio.s.alDia(MIN);
    exigir("la plata no salió de su cuenta", servicio.m.red.saldo(servicio.m.suCuenta("ana")) === 0n && servicio.m.red.saldo(AFUERA) > 0n);
  },

  /** Las formas de pagar: la otra siempre a un toque, el QR frenado, desde afuera, y el precio que cambió recién. */
  async formas(c) {
    await empezar();
    await abrirLosPacks(c);
    await accion("otra-forma");
    await foto("70-en-dolares", { sinPrincipal: true, dice: ["Se paga con dólares digitales", "You pay with digital dollars"] });
    await accion("otra-forma");
    servicio.m.esta.venta = servicio.m.armar({ PACKS_QR_PRECIOS: PRECIOS.split(",").map((x) => x.split(":")).map(([id, bs, min]) => [id, id === MEDIO ? Number(bs) + 1 : bs, min].join(":")).join(",") });
    await elegir(MEDIO);
    await espera("el precio nuevo", () => document.querySelector('[data-hoja="packs"]')?.dataset.fase === "packs" && /cambió recién|just changed/.test(document.querySelector(".packs-dice").textContent));
    await foto("71-precio-nuevo", { sinPrincipal: true });
    await empezar();
    servicio.m.mundo.creditos = 5;
    await abrirLosPacks(c);
    await foto("72-qr-frenado", { sinPrincipal: true, dice: ["Ahora no se puede pagar con QR", "You cannot pay with the QR right now"] });
    await empezar({ dolares: false, desde: "PE", zona: "America/Lima" });
    await abrirLosPacks(c);
    await foto("73-desde-lima", { sinPrincipal: true, dice: ["un banco de Bolivia", "a bank in Bolivia"] });
  },

  /** Mandar dólares digitales: el resumen, la dirección, copiar, cerrar la página y volver con los eventos puestos. */
  async depositar(c) {
    await empezar({ deposito: true, ...DE_AFUERA });
    await abrirLosPacks(c);
    await foto("90-en-dolares", { sinPrincipal: true, dice: ["Se paga con dólares digitales", "You pay with digital dollars"] });
    await elegir("eventos10");
    await fase("confirmar");
    await despierto("ver-qr");
    await foto("91-resumen", { dice: ["Primero confirmás que sos vos", "First you confirm it is you"] });
    exigir("hay una dirección antes de la huella", await enLaPagina(p, () => !/0x/.test(document.querySelector('[data-hoja="packs"]').textContent)));
    await accion("ver-qr");
    await fase("deposito");
    await foto("92-deposito", { dice: ["Solo USDC por Base", "Only USDC on Base"] });
    const cuenta = await enLaPagina(p, () => {
      const e = document.querySelector(".dep-entera");
      getSelection().selectAllChildren(e);
      const elegida = getSelection().toString();
      getSelection().removeAllRanges();
      const b = document.querySelector('[data-accion="copiar-direccion"]').getBoundingClientRect();
      return { elegida, aLaVista: b.top >= 0 && b.bottom <= innerHeight };
    });
    exigir(`lo que se elige con el dedo no es la dirección entera: ${JSON.stringify(cuenta.elegida)}`, cuenta.elegida.toLowerCase() === servicio.m.suDeposito("ana"));
    exigir("copiar no está a la vista", cuenta.aLaVista);
    await accion("copiar-direccion");
    exigir("no copió la dirección", (await enLaPagina(p, () => globalThis.__copiado)) === cuenta.elegida);
    await foto("93-copiada", { dice: ["fijate que empiece con", "check that it starts with"] });
    if (await enLaPagina(p, () => !!document.querySelector('[data-accion="mostrar-qr"]'))) {
      await accion("mostrar-qr", 900);
      await foto("94-el-qr");
    }
    await tocar(".dep-qr img", 900);
    await espera("el QR en grande", () => document.querySelector("dialog.qr-grande[open] h2"));
    exigir("el QR en grande no dice la red y el monto", await enLaPagina(p, () => /USDC (?:por|on) Base\. .*4[.,]49/.test(document.querySelector("dialog.qr-grande h2").textContent)));
    await foto("96-qr-grande", { sinPrincipal: "tapada" });
    await tocar("dialog.qr-grande [data-cerrar]", 500);
    await accion("copiar-monto");
    exigir("el monto copiado no es el del pack", (await enLaPagina(p, () => globalThis.__copiado)) === servicio.m.esta.venta.libro.depositosQueEsperan()[0].dolares / 1e6 + "");
    await cerrarLaVentana();
    await p.send("Page.navigate", { url: "about:blank" });
    servicio.m.base.entrar(servicio.m.suDeposito("ana"), 4_290_000);
    await servicio.s.alDia(3 * MIN);
    await ir("", c);
    await fase("listo");
    await sleep(1_600);
    await foto("95-listo", { dice: ["Lo pusimos nosotros", "We covered it"] });
    exigir("los eventos no están", servicio.m.tiene("ana") === 10);
  },

  /** La otra red: la huella que no sale, la que sale, y lo que llega por la que no eligió. */
  async redes(c) {
    await empezar({ deposito: true, ...DE_AFUERA });
    await abrirLosPacks(c);
    await hastaLaDireccion();
    await laHuellaContesta(false);
    await tocar('[data-red="polygon"]', 9_500);
    await foto("100-no-aparecio", { dice: ["¿No apareció nada?", "Nothing came up?"] });
    exigir("se movió la marca sin la huella", await enLaPagina(p, () => document.querySelector('[data-red="base"]').getAttribute("aria-checked") === "true"));
    await laHuellaContesta(true);
    await tocar('[data-red="polygon"]', 1_500);
    await espera("Polygon marcada", () => document.querySelector('[data-red="polygon"]')?.getAttribute("aria-checked") === "true");
    await foto("101-polygon", { dice: ["Solo USDC por Polygon", "Only USDC on Polygon"] });
    servicio.m.base.entrar(servicio.m.suDeposito("ana"), 4_490_000);
    await servicio.s.alDia(20_000);
    await fase("toque");
    await foto("102-por-la-otra", { dice: ["Llegó por Base", "It arrived on Base"] });
    await accion("confirmar", 100);
    await servicio.s.alDia(40_000);
    await fase("listo");
  },

  /** Llegó una parte, descontó de más y no hay con qué completarlo, otra moneda y otra red. */
  async parte(c) {
    await empezar({ deposito: true, ...DE_AFUERA });
    await abrirLosPacks(c);
    await hastaLaDireccion();
    await enLaPagina(p, (ms) => void (globalThis.__mas = ms), 6 * MIN);
    await servicio.s.alDia(6 * MIN);
    await espera("que diga que no lo ve", () => /Todavía no lo vemos|We do not see it yet/.test(document.querySelector(".packs-tarda").textContent));
    const tarda = await enLaPagina(p, () => {
      const [aviso, copiar] = [".packs-tarda", '[data-accion="copiar-direccion"]'].map((x) => document.querySelector(x).getBoundingClientRect());
      return aviso.top >= 0 && aviso.bottom <= copiar.top && copiar.bottom <= innerHeight;
    });
    exigir("el aviso de que no lo vemos no está a la vista, arriba de los botones", tarda);
    await foto("110-todavia-no");
    const direccion = await enLaPagina(p, async () => {
      const e = document.querySelector(".dep-direccion");
      e.scrollIntoView({ block: "center" });
      await new Promise((f) => setTimeout(f, 200));
      const r = e.getBoundingClientRect();
      return [r.top + 4, r.top + r.height / 2, r.bottom - 4].every((y) => e.contains(document.elementFromPoint(r.left + r.width / 2, y)));
    });
    exigir("con ese aviso la dirección no se llega a ver entera", direccion);
    await foto("110b-la-direccion");
    servicio.m.base.entrar(servicio.m.suDeposito("ana"), 2_200_000);
    await servicio.s.alDia(20_000);
    await espera("lo que falta", () => document.querySelector('[data-accion="usarlos-en"]'));
    await foto("111-faltan", { dice: ["Faltan US$", "to go for this pack"] });

    await empezar({ deposito: true, sinFondo: true, ...DE_AFUERA });
    await abrirLosPacks(c);
    await hastaLaDireccion();
    servicio.m.base.entrar(servicio.m.suDeposito("ana"), 4_290_000);
    await servicio.s.alDia(20_000);
    await fase("toque");
    await foto("112-va-por-nuestra-cuenta", { dice: ["Va por nuestra cuenta", "It is on us"] });
    for (const [que, nombre, dice] of [["otra-moneda", "113-otra-moneda", ["Llegó USDT", "USDT arrived"]], ["otra-red", "114-otra-red", ["Llegó por BNB Smart Chain", "It arrived on BNB Smart Chain"]]]) {
      await empezar({ deposito: true, ...DE_AFUERA });
      await abrirLosPacks(c);
      await hastaLaDireccion();
      motor.mandarOtraCosa(servicio.m, que);
      await servicio.s.alDia(2 * MIN);
      await fase("ajena");
      await foto(nombre, { dice });
    }
  },

  /** No puedo pagar así: las salidas, pedírselo a alguien y pagar por Stellar. */
  async nopuedo(c) {
    await empezar({ deposito: true, ...DE_AFUERA });
    await abrirLosPacks(c);
    await elegir("eventos10");
    await despierto("ver-qr");
    await accion("otras-formas");
    await foto("120-otras-formas", { sinPrincipal: true, dice: ["Hay otras formas", "There are other ways"] });
    await accion("sin-dolares");
    await foto("121-alguien-puede", { dice: ["no se puede pagar con tarjeta", "cannot pay with a card"] });
    await accion("confirmar-antes", 1_200);
    await espera("Pedírselo", () => document.querySelector('[data-accion="pedirselo"]'));
    await foto("122-pedirselo");
    await accion("pedirselo");
    exigir("el mensaje no lleva su dirección", (await enLaPagina(p, () => globalThis.__mandado ?? "")).toLowerCase().includes(servicio.m.suDeposito("ana")));
    await accion("volver");
    await accion("por-stellar", 1_500);
    await espera("el panel de Stellar", () => document.querySelector(".packs-stellar .pago-panel"));
    await foto("123-por-stellar", { sinPrincipal: null, dice: ["Son US$", "It is US$"] });
    await accion("volver");
    await foto("124-vuelve", { sinPrincipal: true });

    await empezar({ deposito: true, puede: false, ...DE_AFUERA });
    await abrirLosPacks(c);
    await elegir("eventos10");
    await fase("sin-clave", "otro-aparato");
    await foto("125-sin-huella", { dice: ["Pagar por Stellar desde acá", "Pay on Stellar from here"] });
  },

  /** Llegó menos de lo que vale, y el servicio que no contesta. */
  async menos(c) {
    await empezar();
    await abrirLosPacks(c);
    await hastaElQr();
    servicio.m.pagar(servicio.m.proveedor.ultima(), 1_000_000);
    await servicio.s.alDia(70_000);
    await fase("menos");
    await foto("80-llego-menos", { dice: ["Llegaron US$", "arrived"] });
    await accion("otro-pack");
    await fase("packs");
    cerradas = true;
    await elegir(CHICO);
    await fase("sin-red");
    await foto("81-sin-respuesta", { dice: ["No hubo respuesta", "No answer"] });
  },
};

try {
  for (const v of lista("--vistas", "360,390,768,1366,zoom-celular,zoom-compu")) {
    for (const tema of lista("--temas", "light,dark")) {
      for (const idioma of lista("--idiomas", "es,en")) {
        clave = `${v}-${tema}-${idioma}`;
        await vista(v);
        for (const caso of lista("--casos", Object.keys(CASOS).join(","))) {
          try {
            await CASOS[caso]({ tema, idioma });
          } catch (e) {
            fallas++;
            decir(`MAL ${clave} ${caso}: ${String(e).slice(0, 300)}`);
            await foto(`fallo-${caso}`).catch(() => undefined);
          }
        }
        await juntarLasFotos();
      }
    }
  }
  decir(fallas ? `Fallas: ${fallas}.` : "Todo bien.");
} finally {
  clearTimeout(tope);
  await chrome.close();
  await sitio.cerrar();
}
process.exit(fallas ? 1 : 0);
