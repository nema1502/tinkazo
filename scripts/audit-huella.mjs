#!/usr/bin/env node
/**
 * Entrar con la huella (#557), de punta a punta y sin salir a ninguna red: el sitio armado, el portero de verdad (su código, armado acá, con una
 * base en memoria) y un Chrome sin ventana con un autenticador virtual. Google y la red de prueba de Stellar son de mentira: el token se firma
 * acá y la cuenta de sellar nace en una red de mentira. La creación de la cuenta es lo único del portero que se simula.
 *
 *   VITE_LLAVE=prueba VITE_LLAVE_RP_ID=localhost VITE_LLAVE_DESPLEGADOR=<node scripts/audit-huella.mjs --desplegador> \
 *   VITE_GOOGLE_CLIENT_ID=prueba.tinkazo.invalid VITE_INGRESO_PROPIO=1 VITE_HUELLA_ENTRA=1 VITE_GRATIS_MES=1 VITE_GRATIS_MES_SORTEOS=5 \
 *   VITE_PATROCINIO_URL_TESTNET=http://127.0.0.1:8799 pnpm exec vite build --outDir dist-huella
 *   node scripts/audit-huella.mjs --servir dist-huella --out <carpeta> [--solo nombre,nombre]
 *
 * El navegador dice que sabe ofrecer las llaves callado (`immediateGet`), y aun así nunca se le pide nada sin una lista: cada caso lo cuenta. Que
 * salga una ventana del sistema se imita con el foco, porque Chrome sin ventana no lo pierde. Lo que muestra de verdad cada aparato se mira en el
 * piloto.
 */
import "./lib/importar-ts.mjs";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Keypair } from "@stellar/stellar-sdk/base";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { esDelOrigen, esDeLaDireccion } from "./lib/sitio-local.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? (args[args.indexOf(n) + 1] ?? d) : d);
const raiz = new URL("../", import.meta.url);
const ayuda = await import(new URL("src/llave/ayuda-de-pruebas.ts", raiz).href);
if (args.includes("--desplegador")) {
  console.log(ayuda.DESPLEGADOR_DE_PRUEBA.publicKey());
  process.exit(0);
}
const { FILA_DE_PRUEBA } = await import(new URL("src/llave/fila-de-prueba.ts", raiz).href);
const { aBase64url, deBase64url, loQueSeFirma } = await import(new URL("src/entrar-con-la-huella/contrato.ts", raiz).href);
const { VOLVER_A_ENTRAR, contar } = await import(new URL("src/ingreso/toques.ts", raiz).href);

const PUERTO = Number(opt("--puerto", "4183"));
const BASE = `http://localhost:${PUERTO}`;
const PORTERO = "http://127.0.0.1:8799";
const SALIDA = resolve(opt("--out", ".evidence/huella"));
const SOLO = opt("--solo", "").split(",").filter(Boolean);
const TOPE_MS = 60_000;
const RPCS = ["https://soroban-testnet.stellar.org", "https://rpc.ankr.com"];
const HORIZON = "https://horizon-testnet.stellar.org";
const GOOGLE = "https://accounts.google.com/gsi/client";
const LLAVES_DE_GOOGLE = "https://www.googleapis.com/oauth2/v3/certs";
const CLIENTE = "prueba.tinkazo.invalid";

// ---------------------------------------------------------------- el portero de verdad, en este proceso

const taller = mkdtempSync(join(tmpdir(), "tinkazo-huella-"));
async function armarElPortero() {
  const { build } = await import("vite");
  await build({
    configFile: false,
    logLevel: "error",
    root: resolve(new URL(".", raiz).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
    plugins: [{ name: "objeto-durable", enforce: "pre", resolveId: (id) => (id === "cloudflare:workers" ? "\0objeto" : null), load: (id) => (id === "\0objeto" ? "export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }" : null) }],
    ssr: { noExternal: true },
    build: { ssr: "workers/patrocinio/src/index.ts", outDir: taller, emptyOutDir: false, rollupOptions: { output: { entryFileNames: "portero.mjs" } } },
  });
  return pathToFileURL(join(taller, "portero.mjs")).href;
}

const parRsa = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const JWK = { ...(await crypto.subtle.exportKey("jwk", parRsa.publicKey)), kid: "auditor", alg: "RS256", use: "sig" };
const PERSONAS = { ana: { sub: "1001", name: "Ana Pérez Quispe", email: "ana@example.org" }, beto: { sub: "2002", name: "Beto 🦙 Ñandú", email: "beto@example.org" } };
async function tokenDe(quien, nonce) {
  const s = Math.floor(Date.now() / 1000);
  const parte = (o) => aBase64url(new TextEncoder().encode(JSON.stringify(o)));
  const entrada = `${parte({ alg: "RS256", typ: "JWT", kid: "auditor" })}.${parte({ iss: "https://accounts.google.com", aud: CLIENTE, ...PERSONAS[quien], email_verified: true, nonce, iat: s, exp: s + 3600 })}`;
  return `${entrada}.${aBase64url(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", parRsa.privateKey, new TextEncoder().encode(entrada))))}`;
}
// Lo único que el portero pide afuera son las llaves de Google. Todo lo demás que no sea esta máquina falla.
const fetchDeVerdad = globalThis.fetch;
globalThis.fetch = (url, o) => {
  const u = String(url instanceof Request ? url.url : url);
  if (esDeLaDireccion(u, LLAVES_DE_GOOGLE)) return Promise.resolve(new Response(JSON.stringify({ keys: [JWK] }), { headers: { "cache-control": "max-age=3600" } }));
  const { hostname } = new URL(u);
  return hostname === "127.0.0.1" || hostname === "localhost" ? fetchDeVerdad(url, o) : Promise.reject(new TypeError("sin red en el auditor"));
};

const elPortero = await armarElPortero();
let mundos = 0;
// El portero anota en la consola: acá solo interesa lo del auditor.
const decir = console.log.bind(console);
console.log = (linea) => (typeof linea === "string" && linea.startsWith("{") && process.env.TINKAZO_DEPURAR !== "1" ? undefined : decir(linea));

/** Un mundo nuevo: la base del portero, la red de mentira y lo que se le pide a cada uno. */
async function crearMundo() {
  // El portero recién arrancado: lo que recuerda en su memoria (el freno, por un minuto) no pasa de un caso al siguiente.
  const portero = await import(`${elPortero}?mundo=${++mundos}`);
  const db = new DatabaseSync(":memory:");
  const exec = (consulta, ...enlaces) => {
    const st = db.prepare(consulta);
    const filas = /^\s*(select|with|pragma|explain)/i.test(consulta) ? st.all(...enlaces) : (st.run(...enlaces), []);
    return { toArray: () => filas };
  };
  let n = 0;
  const transactionSync = (fn) => {
    const punto = `t${++n}`;
    db.exec(`SAVEPOINT ${punto}`);
    try {
      const v = fn();
      db.exec(`RELEASE ${punto}`);
      return v;
    } catch (e) {
      db.exec(`ROLLBACK TO ${punto}`);
      db.exec(`RELEASE ${punto}`);
      throw e;
    }
  };
  const sorteadora = Keypair.random();
  const env = {
    RED: "testnet", LLAVE: "1", LLAVE_PRUEBA: "1", HUELLA_ENTRA: "1", GOOGLE_CLIENT_ID: CLIENTE, LLAVE_RP_ID: "localhost", LLAVE_ORIGENES: BASE,
    CUENTA_DESPLEGADOR: ayuda.DESPLEGADOR_DE_PRUEBA.publicKey(), CUENTAS_SELLADORAS: Keypair.random().publicKey(), SORTEO_SERVIDOR: "1",
    CUENTA_SORTEADORA: sorteadora.publicKey(), CLAVE_SORTEADORA: sorteadora.secret(), SESION_SECRETO: "s".repeat(32), PERSONA_SECRETO_V1: "p".repeat(32),
    CORREO_SECRETO_V1: "c".repeat(32), CLAVE_DESPLEGADOR: ayuda.DESPLEGADOR_DE_PRUEBA.secret(), CLAVE_SELLADORAS: Keypair.random().secret(),
    CUENTA_PATROCINADORA: Keypair.random().publicKey(), CLAVE_PATROCINADOR: Keypair.random().secret(),
  };
  const objeto = new portero.Patrocinio({ storage: { sql: { exec }, transactionSync, getAlarm: async () => null, setAlarm: async () => undefined } }, env);
  env.PATROCINIO = { idFromName: (x) => x, get: () => objeto };
  const red = ayuda.redDeMentira([], { ultimoLedger: 900_000 });
  const mundo = { exec, env, red, pedidos: [], quien: "ana", cuelga: false, caido: false, apagado: false, sinLista: 0 };
  const filaDe = (sql, ...x) => exec(sql, ...x).toArray()[0];

  /** La creación de la cuenta: la fila que deja el portero y la cuenta nacida en la red de mentira. */
  async function crear(cuerpo, autorizacion) {
    const p = JSON.parse(cuerpo);
    const carga = JSON.parse(Buffer.from(String(autorizacion).split(".")[1] ?? "", "base64url").toString() || "{}");
    const c = ayuda.cuentaNacida(FILA_DE_PRUEBA, deBase64url(p.publicKey), deBase64url(p.credentialId));
    red.cuentas.set(c.cuenta, c);
    exec(
      "INSERT OR IGNORE INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, etiqueta, gastada, hash_interno, hash_externo, ledger_nacimiento, sobre, creada, actualizada) VALUES (?, ?, ?, ?, 'localhost', 'activa', ?, 1, ?, ?, ?, ?, ?, ?)",
      p.credentialId, c.cuenta, carga.p, p.publicKey, p.etiqueta, c.hashInterno, c.hash, c.ledger, c.sobre, Date.now(), Date.now(),
    );
    return { estado: "activa", credentialId: p.credentialId, cuenta: c.cuenta, publicKey: p.publicKey, nacimiento: { hash: c.hash, hashInterno: c.hashInterno, ledger: c.ledger, sobre: c.sobre } };
  }
  mundo.atender = async (request, cuerpo) => {
    const { pathname } = new URL(request.url);
    mundo.pedidos.push(`${request.method} ${pathname}`);
    if (mundo.apagado) env.HUELLA_ENTRA = "0";
    if (mundo.cuelga && request.method === "POST" && pathname === "/v1/llave/huella") return new Promise(() => undefined);
    // Solo crear con una sesión que el portero acepta para crear: si no, contesta él (`vieja`).
    if (pathname === "/v1/llave/crear" && request.method === "POST" && !mundo.crearDeVerdad) {
      return new Response(JSON.stringify(await crear(cuerpo, request.headers.get("authorization"))), { headers: { "content-type": "application/json", "access-control-allow-origin": BASE } });
    }
    const esperas = [];
    const r = await portero.default.fetch(request, env, { waitUntil: (p) => void esperas.push(p) });
    await Promise.all(esperas);
    if (process.env.TINKAZO_DEPURAR === "1") decir(`    [portero] ${request.method} ${pathname} ${r.status} ${(await r.clone().text()).slice(0, 160)}`);
    return r;
  };
  mundo.filaDe = filaDe;
  return mundo;
}

let mundo = null;
const servidor = createServer((req, res) => {
  const partes = [];
  req.on("data", (x) => partes.push(x));
  req.on("end", async () => {
    try {
      const url = new URL(req.url ?? "/", PORTERO);
      if (url.pathname === "/auditor/google") {
        res.writeHead(200, { "access-control-allow-origin": "*" });
        return res.end(await tokenDe(mundo.quien, url.searchParams.get("nonce")));
      }
      if (url.pathname === "/auditor/sin-lista") {
        mundo.sinLista++;
        res.writeHead(200, { "access-control-allow-origin": "*" });
        return res.end();
      }
      if (mundo.caido) return req.socket.destroy();
      const cuerpo = Buffer.concat(partes).toString();
      const headers = Object.fromEntries(Object.entries(req.headers).filter(([, v]) => typeof v === "string"));
      const r = await mundo.atender(new Request(url, { method: req.method, headers, ...(req.method === "POST" ? { body: cuerpo } : {}) }), cuerpo);
      res.writeHead(r.status, Object.fromEntries(r.headers.entries()));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      decir(`  el portero falló: ${e?.stack ?? e}`);
      res.writeHead(500);
      res.end();
    }
  });
});
await new Promise((listo, no) => servidor.once("error", no).listen(8799, "127.0.0.1", listo));

// ---------------------------------------------------------------- lo que corre adentro de la página

/** Google de mentira: su botón pide un token firmado para el desafío que le pasó la página. */
const GUION_DE_GOOGLE = `(() => {
  let conf = null;
  window.google = { accounts: { id: {
    initialize(c) { conf = c; },
    renderButton(el, o) {
      const b = document.createElement('div');
      b.setAttribute('role', 'button'); b.tabIndex = 0; b.className = 'gis-falso'; b.textContent = 'Continuar con Google';
      b.style.cssText = 'min-height:44px;display:flex;align-items:center;justify-content:center;border:1px solid #747775;border-radius:22px;background:#fff;color:#1f1f1f;font:500 15px Roboto,Arial,sans-serif;cursor:pointer';
      b.addEventListener('click', () => { o?.click_listener?.(); fetch('${PORTERO}/auditor/google?nonce=' + encodeURIComponent(conf.nonce)).then((r) => r.text()).then((credential) => conf.callback({ credential })); });
      el.append(b);
    },
    prompt() {}, cancel() {}, disableAutoSelect() {},
  } } };
})();`;

/** Cada pedido de la llave, cuáles se cortaron, y lo que la persona hace con la ventana del sistema (`auditor.sistema`). */
const INSTRUMENTO = `(() => {
  const g = window;
  // De fábrica anota los primeros 250 archivos, y la herramienta baja más.
  performance.setResourceTimingBufferSize(9_999);
  g.__huella = { toque: -1, toques: 0, pedidas: [], ventanas: [], cortadas: 0 };
  document.addEventListener('click', (e) => { if (e.isTrusted) { g.__huella.toques++; g.__huella.toque = performance.now(); } }, true);
  new MutationObserver(() => { const hay = !!document.querySelector('.ent-velo:not(.vn-saludo)'); if (hay !== !!g.__huella.hay) { g.__huella.hay = hay; if (hay) g.__huella.ventanas.push(Math.round(performance.now() - g.__huella.toque)); } }).observe(document, { childList: true, subtree: true });
  if (!navigator.credentials || !g.PublicKeyCredential) return;
  PublicKeyCredential.getClientCapabilities = async () => ({ immediateGet: true });
  const get = navigator.credentials.get.bind(navigator.credentials);
  navigator.credentials.get = async (o) => {
    const lista = (o.publicKey.allowCredentials || []).length;
    const que = sessionStorage.getItem('auditor.sistema') || 'pone';
    g.__huella.pedidas.push({ lista, activo: navigator.userActivation.isActive, ms: Math.round(performance.now() - g.__huella.toque), ventana: !!document.querySelector('.ent-velo:not(.vn-saludo)') });
    o.signal?.addEventListener('abort', () => g.__huella.cortadas++);
    if (lista === 0) await fetch('${PORTERO}/auditor/sin-lista');
    if (que === 'cancela') { g.dispatchEvent(new Event('blur')); await new Promise((r) => setTimeout(r, 300)); throw new DOMException('no', 'NotAllowedError'); }
    return get(o);
  };
})();`;

// ---------------------------------------------------------------- el recorrido

const CELULAR = { nombre: "celular", ancho: 390, alto: 844, dpr: 2, celular: true };
const COMPU = { nombre: "compu", ancho: 1362, alto: 632, dpr: 1, celular: false };
const UA_DE_CELULAR = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36";
const LA_VENTANA = ".ent-velo:not(.vn-saludo)";
let fallas = 0;
const check = (nombre, ok, detalle = "") => {
  if (!ok) fallas++;
  decir(`  ${ok ? "ok " : "MAL"} ${nombre}${detalle === "" ? "" : `: ${detalle}`}`);
};

const { preview } = await import("vite");
const sitio = await preview({ configFile: false, logLevel: "error", build: { outDir: resolve(opt("--servir", "dist-huella")) }, preview: { port: PUERTO, strictPort: true, host: "localhost" } });
await mkdir(SALIDA, { recursive: true });
// Con la seguridad entre sitios de siempre: así también se prueba que el sitio pueda hablar con el portero.
const browser = await launch({ width: 1280, height: 800 });

/** Una pestaña nueva, con lo suyo guardado vacío, su autenticador y sin nada que salga a la red. */
async function abrir({ vista = CELULAR, tema = "light", idioma = "es", credenciales = [], sistema = "pone", lento = 0, ua = null, conservar = false, seCopia = false } = {}) {
  const page = await browser.open("about:blank");
  await page.send("Emulation.setDeviceMetricsOverride", { width: vista.ancho, height: vista.alto, deviceScaleFactor: vista.dpr, mobile: vista.celular });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Page.bringToFront");
  if (ua ?? vista.celular) await page.send("Emulation.setUserAgentOverride", { userAgent: ua ?? UA_DE_CELULAR });
  await page.send("WebAuthn.enable", { enableUI: false });
  const { authenticatorId } = await page.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, defaultBackupEligibility: seCopia, defaultBackupState: seCopia } });
  for (const credential of credenciales) await page.send("WebAuthn.addCredential", { authenticatorId, credential });
  const semilla = { "auditor.sistema": sistema, "tinkazo.red": "prueba" };
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `if (location.hostname === 'localhost' && !sessionStorage.getItem('auditor.sembrado')) { ${conservar ? "" : "localStorage.clear();"} sessionStorage.setItem('auditor.sembrado', '1'); sessionStorage.setItem('tinkazo.red', 'prueba'); }`,
  });
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: INSTRUMENTO });
  page.ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    void (async () => {
      const { url } = request;
      if (esDelOrigen(url, BASE)) {
        if (lento && /\/assets\/main-[^/]*\.js/.test(url)) await sleep(lento);
        return page.send("Fetch.continueRequest", { requestId });
      }
      if (esDelOrigen(url, PORTERO)) return page.send("Fetch.continueRequest", { requestId });
      let r = null;
      if (request.method === "OPTIONS" && (RPCS.some((x) => esDelOrigen(url, x)) || esDelOrigen(url, HORIZON))) r = { texto: "", tipo: "text/plain" };
      else if (esDeLaDireccion(url, GOOGLE)) r = { texto: GUION_DE_GOOGLE, tipo: "application/javascript" };
      else if (RPCS.some((x) => esDelOrigen(url, x)) && request.method === "POST") r = { texto: await (await mundo.red.fetch(ayuda.RPC_DE_MENTIRA, { method: "POST", body: request.postData ?? "{}" })).text(), tipo: "application/json" };
      else if (esDelOrigen(url, HORIZON)) r = { texto: await (await mundo.red.fetch(`${ayuda.HORIZON_DE_MENTIRA}${new URL(url).pathname}`)).text(), tipo: "application/json" };
      if (!r) return page.send("Fetch.failRequest", { requestId, errorReason: "ConnectionFailed" });
      return page.send("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: r.tipo }, { name: "access-control-allow-origin", value: "*" }, { name: "access-control-allow-headers", value: "*" }], body: Buffer.from(r.texto).toString("base64") });
    })().catch(() => undefined);
  });
  await page.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  const ir = async (camino = "/") => {
    const u = new URL(camino, BASE);
    u.searchParams.set("lang", idioma);
    u.searchParams.set("theme", tema);
    await page.send("Page.navigate", { url: u.href });
    await hasta(page, "document.readyState === 'complete'", "cargó la página");
  };
  // La semilla de la pestaña va antes de la primera página de verdad.
  await ir("/marca.html");
  await enLaPagina(page, (s) => Object.entries(s).forEach(([k, v]) => sessionStorage.setItem(k, v)), semilla);
  return { page, authenticatorId, ir, sistema: (que) => enLaPagina(page, (q) => sessionStorage.setItem("auditor.sistema", q), que) };
}
async function hasta(page, expresion, que, ms = TOPE_MS) {
  const r = await page.waitFor(expresion, ms);
  if (!r.ok) {
    const como = await page.eval("JSON.stringify({ donde: location.href, vista: document.body?.dataset.vista, chip: document.querySelector('.cuenta-chip')?.textContent, ventana: document.querySelector('.ent-velo')?.textContent?.slice(0, 120), tecla: document.getElementById('btn-freeze')?.textContent, huella: window.__huella })").catch(() => "");
    throw new Error(`no llegó a: ${que}. ${como} ${page.exceptions.slice(-3).join(" | ").slice(0, 400)}`);
  }
  return r;
}
/** Toca lo que está quieto y sin nada encima: si la tarjeta está entrando, o el botón se pinta de nuevo, apretar y soltar no es un toque. */
async function tocar(page, selector) {
  const r = await enLaPagina(page, async (s) => {
    let antes = null;
    let era = null;
    for (const fin = performance.now() + 5_000; performance.now() < fin; await new Promise((f) => setTimeout(f, 80))) {
      const el = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length > 0);
      if (!el) continue;
      el.scrollIntoView({ block: "center", behavior: "instant" });
      const b = el.getBoundingClientRect();
      const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
      const encima = document.elementFromPoint(x, y);
      if (era === el && antes === `${x} ${y}` && encima && (el.contains(encima) || encima.contains(el))) return { x, y };
      [era, antes] = [el, `${x} ${y}`];
    }
    return null;
  }, selector);
  if (!r) throw new Error(`no se pudo tocar ${selector}`);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "left", clickCount: 1 });
}
const loDeLaHuella = (page) => enLaPagina(page, () => window.__huella);
const ADENTRO = "document.querySelector('#wallet-box .cuenta-chip')?.dataset.estado === 'dentro'";
const AFUERA = "document.querySelector('#wallet-box .cuenta-chip')?.dataset.estado === 'fuera'";
const CON_VENTANA = `!!document.querySelector('${LA_VENTANA}')`;
const nombre = (page) => enLaPagina(page, () => document.querySelector("#wallet-box .cuenta-chip")?.textContent?.trim() ?? "");
/** Lo que se ve en la cabecera, y lo que oye quien no la ve. */
const comoSeDice = (page) => enLaPagina(page, () => ({ dice: document.querySelector("#wallet-box .cuenta-chip")?.textContent?.trim() ?? "", lector: `${document.querySelector("#wallet-box .cuenta-chip")?.getAttribute("aria-label")} ${document.getElementById("cuenta-aviso")?.textContent ?? ""}`.trim() }));
const linea = (page) => enLaPagina(page, () => { const l = document.getElementById("ent-linea"); return l && !l.hidden && !l.closest("[hidden]") ? l.textContent : ""; });
const foto = (page, cual) => page.screenshot(join(SALIDA, `${cual}.png`));
const ENTRAR = "#wallet-box .cuenta-chip";
/** La página está quieta y, si en este navegador hay una llave anotada, ya bajó la pieza que la pide. Antes de dibujarse, Chrome tira los toques. */
async function quieta(page) {
  const anotada = "(JSON.parse(localStorage.getItem('tinkazo.ingreso.huella.testnet') || '{}').llaves || []).some((l) => !l.pide)";
  await hasta(page, `${AFUERA} && performance.getEntriesByName('first-contentful-paint').length > 0 && (!${anotada} || performance.getEntriesByType('resource').some((r) => /\\/pedir-[^/]*\\.js/.test(r.name) && r.responseEnd > 0))`, "la cabecera dice Entrar, con la huella a mano");
  await sleep(700);
}
/** Lo que guarda ese navegador, para que dos pestañas hagan de dos aparatos: comparten lo guardado, y cada una trae lo suyo cuando le toca. */
const loSuyo = (page, sinSesion = false) => enLaPagina(page, (sin) => Object.entries(localStorage).filter(([k]) => !sin || k !== "tinkazo.ingreso.sesion.testnet"), sinSesion);
async function conLoSuyo(page, guardado) {
  await page.send("Page.bringToFront");
  await enLaPagina(page, (x) => {
    localStorage.clear();
    for (const [k, v] of x) localStorage.setItem(k, v);
  }, guardado);
  await page.send("Page.reload");
  await sleep(300);
}
async function salir(page, captura = null) {
  await tocar(page, ENTRAR);
  await hasta(page, "!!document.querySelector('.in-salir')", "Tu cuenta");
  if (captura) await sleep(600).then(() => foto(page, captura));
  await tocar(page, ".in-salir");
  await hasta(page, AFUERA, "salió");
  // Al salir, la cabecera se pinta más de una vez.
  await sleep(1_000);
}
/** El aparato quedó con su llave, y anotada para entrar con ella. */
async function quedaLista(page) {
  await hasta(page, "!document.querySelector('.ll-aparato') && !!localStorage.getItem('tinkazo.llave.testnet.cuentas')", "aparato listo");
  await hasta(page, "(JSON.parse(localStorage.getItem('tinkazo.ingreso.huella.testnet') || '{}').llaves || []).length > 0", "la llave quedó anotada");
  await sleep(600);
}
/** La primera vez: Google, Preparar y la cuenta de sellar de este aparato. Devuelve lo que quedó en el aparato. */
async function prepararse(p, quien = "ana", { preparar = true, captura = null } = {}) {
  mundo.quien = quien;
  await tocar(p.page, ENTRAR);
  await hasta(p.page, `${CON_VENTANA} && !!document.querySelector('.gis-falso')`, "la ventana con Google");
  await tocar(p.page, ".gis-falso");
  await hasta(p.page, ADENTRO, "adentro con Google");
  if (!preparar) return null;
  await hasta(p.page, "document.querySelector('.ll-aparato')?.dataset.pantalla === 'P0'", "Preparar");
  if (captura) await sleep(600).then(() => foto(p.page, captura));
  await tocar(p.page, ".ll-aparato .cl-principal");
  await quedaLista(p.page);
  const { credentials } = await p.page.send("WebAuthn.getCredentials", { authenticatorId: p.authenticatorId });
  return credentials;
}
const yaSello = () => mundo.exec("UPDATE cuentas_llave SET ultimo_sello = ?", Date.now());

const CASOS = {
  /** Quien entra por primera vez no nota nada: la ventana de siempre, en el acto. */
  async primera() {
    for (const [vista, tema, idioma] of [[CELULAR, "light", "es"], [COMPU, "dark", "en"]]) {
      const p = await abrir({ vista, tema, idioma });
      await p.ir("/");
      await quieta(p.page);
      // La herramienta baja por detrás: se mide el toque de quien se quedó un momento mirando la portada.
      await sleep(3_000);
      await tocar(p.page, ENTRAR);
      await hasta(p.page, CON_VENTANA, "la ventana de entrar");
      await sleep(1_200);
      const h = await loDeLaHuella(p.page);
      check(`${vista.nombre}: sin ninguna llave anotada se abre la ventana de siempre, y no se le pide nada al sistema ni al servicio`, h.pedidas.length === 0 && !mundo.pedidos.some((x) => x.endsWith("/llave/huella")), JSON.stringify(h.pedidas));
      check(`${vista.nombre}: la ventana sale enseguida`, h.ventanas[0] <= 3_000, `${h.ventanas[0]} ms`);
      check(`${vista.nombre}: una sola ventana y sin cartel`, h.ventanas.length === 1 && (await linea(p.page)) === "", await linea(p.page));
      await foto(p.page, `primera-${vista.nombre}-${tema}-${idioma}`);
    }
  },

  /** Entrar, preparar, salir y volver: un toque y la huella, con su nombre. */
  async volver() {
    for (const [vista, quien] of [[CELULAR, "ana"], [COMPU, "beto"]]) {
      const p = await abrir({ vista });
      await p.ir("/");
      await quieta(p.page);
      await prepararse(p, quien, { captura: `preparar-${vista.nombre}` });
      const antes = await nombre(p.page);
      await salir(p.page, `tu-cuenta-${vista.nombre}`);
      const de = await loDeLaHuella(p.page);
      await tocar(p.page, ENTRAR);
      await hasta(p.page, ADENTRO, "adentro con la huella");
      const h = await loDeLaHuella(p.page);
      const pedida = h.pedidas.at(-1);
      check(`${vista.nombre}: la huella sale en el toque, con la llave anotada y sin la ventana de siempre`, h.pedidas.length === de.pedidas.length + 1 && pedida.lista === 1 && pedida.activo && !pedida.ventana && h.ventanas.length === de.ventanas.length, JSON.stringify(pedida));
      check(`${vista.nombre}: nada la hace esperar`, pedida.ms <= 60, `${pedida.ms} ms`);
      const suyos = contar(VOLVER_A_ENTRAR);
      check(`${vista.nombre}: ${suyos.toques} toque y ${suyos.desbloqueos} desbloqueo`, h.toques - de.toques === suyos.toques, String(h.toques - de.toques));
      const { dice, lector } = await comoSeDice(p.page);
      check(`${vista.nombre}: el mismo nombre, y dice que entró sin decir con qué`, antes.includes("Entraste con Google") && dice === antes.replace("Entraste con GoogleGoogle", "EntrasteEntraste") && !/Google/.test(dice + lector), `${dice}. ${lector}`);
      await sleep(700);
      await foto(p.page, `volver-${vista.nombre}`);
      await sleep(3_000);
      check(`${vista.nombre}: no ofrece preparar otra vez`, await enLaPagina(p.page, () => !document.querySelector(".ll-aparato")));
    }
  },

  /** Tocar Entrar antes de que baje la herramienta: la huella sale en ese toque. */
  async "antes-de-la-herramienta"() {
    const p = await abrir({});
    await p.ir("/");
    await quieta(p.page);
    await prepararse(p);
    await salir(p.page);
    await enLaPagina(p.page, () => sessionStorage.removeItem("tinkazo.abrir"));
    const q = await abrir({ lento: 6_000, conservar: true, credenciales: (await p.page.send("WebAuthn.getCredentials", { authenticatorId: p.authenticatorId })).credentials });
    await q.ir("/");
    await sleep(4_500);
    const llego = await enLaPagina(q.page, () => performance.getEntriesByType("resource").some((r) => /\/main-[^/]*\.js/.test(r.name) && r.responseEnd > 0));
    await tocar(q.page, "[data-cta-entrar], #wallet-box .cuenta-chip");
    await sleep(300);
    const h = await loDeLaHuella(q.page);
    check("la huella sale en el toque de la portada", h.pedidas.length === 1 && h.pedidas[0].lista === 1, `${JSON.stringify(h.pedidas)} herramienta ${llego ? "ya" : "todavía no"}`);
    await hasta(q.page, ADENTRO, "adentro al llegar la herramienta");
    const d = await loDeLaHuella(q.page);
    check("no se pide dos veces ni se abre la ventana", d.pedidas.length === 1 && d.ventanas.length === 0, JSON.stringify(d.ventanas));
  },

  /** Cancela: los tres botones sin cartel, y en esa pestaña no se ofrece más. Dos visitas, y la tercera tampoco. */
  async cancela() {
    const p = await abrir({});
    await p.ir("/");
    await quieta(p.page);
    const credenciales = await prepararse(p);
    await salir(p.page);
    for (const visita of [1, 2, 3]) {
      const q = await abrir({ conservar: true, credenciales, sistema: "cancela" });
      await q.ir("/");
      await quieta(q.page);
      await tocar(q.page, ENTRAR);
      await hasta(q.page, CON_VENTANA, "los tres botones");
      await sleep(900);
      const h = await loDeLaHuella(q.page);
      check(`visita ${visita}: ${visita < 3 ? "se ofrece" : "ya no se ofrece"}, y quedan los tres botones sin cartel`, h.pedidas.length === (visita < 3 ? 1 : 0) && (await linea(q.page)) === "", `${h.pedidas.length} ${await linea(q.page)}`);
      if (visita > 1) continue;
      await tocar(q.page, ".ent-x");
      await sleep(600);
      await tocar(q.page, ENTRAR);
      await hasta(q.page, CON_VENTANA, "otra vez los tres botones");
      check("en la misma pestaña no se vuelve a ofrecer", (await loDeLaHuella(q.page)).pedidas.length === 1);
    }
  },

  /** Una compu donde nunca entró, con la llave que copió su sistema: la primera vez con Google, usa esa misma, y desde ahí entra con la huella. */
  async "compu-nueva"() {
    const p = await abrir({ seCopia: true });
    await p.ir("/");
    await quieta(p.page);
    const credenciales = await prepararse(p);
    yaSello();
    const q = await abrir({ vista: COMPU, credenciales, seCopia: true });
    await q.ir("/");
    await quieta(q.page);
    await tocar(q.page, ENTRAR);
    await hasta(q.page, `${CON_VENTANA} && !!document.querySelector('.gis-falso')`, "la ventana con Google");
    await sleep(900);
    check("en un aparato nuevo no se pide nada, aunque su sistema tenga la llave: los botones de siempre, sin cartel", (await loDeLaHuella(q.page)).pedidas.length === 0 && (await linea(q.page)) === "", await linea(q.page));
    await tocar(q.page, ".gis-falso");
    await hasta(q.page, ADENTRO, "adentro con Google en la compu nueva");
    await hasta(q.page, "document.querySelector('.ll-aparato')?.dataset.pantalla === 'P0'", "Preparar");
    await tocar(q.page, ".ll-aparato .cl-principal");
    await hasta(q.page, "document.querySelector('.ll-aparato')?.dataset.pantalla === 'P2b'", "esta compu ya tiene tu llave");
    await sleep(600);
    await foto(q.page, "compu-nueva-ya-tiene");
    await tocar(q.page, ".ll-aparato .cl-principal");
    await quedaLista(q.page);
    check("usa la misma llave, sin otra cuenta", mundo.filaDe("SELECT COUNT(*) AS n FROM cuentas_llave").n === 1);
    await salir(q.page);
    const de = await loDeLaHuella(q.page);
    await tocar(q.page, ENTRAR);
    await hasta(q.page, ADENTRO, "la próxima entra con la huella");
    const h = await loDeLaHuella(q.page);
    check("desde ahí entra con la huella, sin la ventana", h.pedidas.length === de.pedidas.length + 1 && h.pedidas.at(-1).lista === 1 && h.ventanas.length === de.ventanas.length, JSON.stringify(h.pedidas.at(-1)));
    await foto(q.page, "compu-nueva-lista");
  },

  /** Salir en todos, sacar un aparato y una sesión de la huella que quiere sumar otra llave. */
  async ataques() {
    const p = await abrir({});
    await p.ir("/");
    await quieta(p.page);
    await prepararse(p);
    await salir(p.page);
    await tocar(p.page, ENTRAR);
    await hasta(p.page, ADENTRO, "adentro con la huella");
    const sesion = await enLaPagina(p.page, () => JSON.parse(localStorage.getItem("tinkazo.ingreso.sesion.testnet")).sesion);
    const pedir = (ruta, metodo, cuerpo) => fetchDeVerdad(`${PORTERO}/v1/llave/${ruta}`, { method: metodo, headers: { Origin: BASE, Authorization: `Bearer ${sesion}`, "Content-Type": "application/json" }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) });
    mundo.crearDeVerdad = true;
    const intrusa = ayuda.autenticadorDePrograma({ semilla: "intrusa", rpId: "localhost", origen: BASE });
    const { response } = await intrusa.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)) } });
    const texto = (x) => aBase64url(new Uint8Array(x));
    const falsa = await pedir("crear", "POST", { credentialId: texto(intrusa.credencial), publicKey: texto(intrusa.llave), clientDataJSON: texto(response.clientDataJSON), authenticatorData: texto(response.getAuthenticatorData()), etiqueta: "compu" });
    const dijo = await falsa.json();
    mundo.crearDeVerdad = false;
    check("con una sesión recién nacida de la huella no se suma otra llave", falsa.status === 401 && dijo.razon === "vieja", JSON.stringify(dijo));
    check("Salir en todos", (await pedir("cerrar-sesiones", "POST", {})).status === 200);
    await p.page.send("Page.reload");
    await sleep(300);
    await hasta(p.page, AFUERA, "la sesión cortada sale");
    await enLaPagina(p.page, () => sessionStorage.removeItem("tinkazo.ingreso.huella-salto"));
    await quieta(p.page);
    await tocar(p.page, ENTRAR);
    await hasta(p.page, CON_VENTANA, "los tres botones");
    await sleep(900);
    check("después de Salir en todos la huella no abre, y dice que falta Google", /Ya casi/.test(await linea(p.page)), await linea(p.page));
    await foto(p.page, "falta-google-celular");
    mundo.exec("UPDATE cuentas_llave SET estado = 'perdida'");
    await tocar(p.page, ".ent-x");
    await sleep(600);
    await tocar(p.page, ENTRAR);
    await hasta(p.page, CON_VENTANA, "los tres botones, sin pedirla");
    await sleep(900);
    check("en esa pestaña no la vuelve a pedir hasta pasar por Google", (await linea(p.page)) === "", await linea(p.page));
    await tocar(p.page, ".ent-x");
    // Como en otra visita.
    await enLaPagina(p.page, () => sessionStorage.removeItem("tinkazo.ingreso.huella-no"));
    await sleep(2_500);
    await tocar(p.page, ENTRAR);
    await hasta(p.page, CON_VENTANA, "los tres botones otra vez");
    await sleep(900);
    check("la de un aparato que se sacó lo dice", /ya no se entra/.test(await linea(p.page)), await linea(p.page));
    await foto(p.page, "sacada-celular");
  },

  /** Después de Salir en todos, un Google en el celular le devuelve la huella al celular, y a la otra compu no. */
  async "cada-aparato"() {
    const aparatos = [];
    for (const vista of [CELULAR, COMPU]) {
      const p = await abrir({ vista });
      await p.ir("/");
      await quieta(p.page);
      await prepararse(p);
      aparatos.push({ ...p, guardado: await loSuyo(p.page, true) });
    }
    const [celular, compu] = aparatos;
    const sesion = await enLaPagina(celular.page, () => JSON.parse(localStorage.getItem("tinkazo.ingreso.sesion.testnet")).sesion);
    const r = await fetchDeVerdad(`${PORTERO}/v1/llave/cerrar-sesiones`, { method: "POST", headers: { Origin: BASE, Authorization: `Bearer ${sesion}`, "Content-Type": "application/json" }, body: "{}" });
    const piden = () => Number(mundo.exec("SELECT COUNT(*) AS n FROM llaves_piden_google").toArray()[0].n);
    check("al salir en todos, las dos llaves piden Google", r.status === 200 && piden() === 2, `${r.status} ${piden()}`);
    await sleep(1_100);
    const entrar = async (p, adonde, que) => {
      await tocar(p.page, ENTRAR);
      await hasta(p.page, adonde, que);
      await sleep(900);
    };
    await conLoSuyo(celular.page, celular.guardado);
    await quieta(celular.page);
    await entrar(celular, `${CON_VENTANA} && !!document.querySelector('.gis-falso')`, "falta Google en el celular");
    check("en el celular falta Google", /Ya casi/.test(await linea(celular.page)), await linea(celular.page));
    await tocar(celular.page, ".gis-falso");
    await hasta(celular.page, ADENTRO, "adentro con Google");
    for (let i = 0; piden() > 1 && i < 50; i++) await sleep(100);
    check("con ese Google, la del celular ya no lo pide", piden() === 1, String(piden()));
    await sleep(1_500);
    await salir(celular.page);
    await entrar(celular, ADENTRO, "la próxima entra directo");
    check("la próxima entra directo con la huella", (await loDeLaHuella(celular.page)).pedidas.length === 2, JSON.stringify((await loDeLaHuella(celular.page)).pedidas));
    await conLoSuyo(compu.page, compu.guardado);
    await quieta(compu.page);
    await entrar(compu, CON_VENTANA, "falta Google en la compu");
    check("en la compu la huella sigue sin abrir", /Ya casi/.test(await linea(compu.page)) && piden() === 1, await linea(compu.page));
  },

  /** Una llave que se copia a otros aparatos: después de Salir en todos no abre más sola en ninguno, y preparar el aparato otra vez da una que sí. */
  async "se-copia"() {
    const p = await abrir({ seCopia: true });
    await p.ir("/");
    await quieta(p.page);
    const credenciales = await prepararse(p);
    check("es una llave que se copia", credenciales.length === 1 && credenciales[0].backupEligibility === true && credenciales[0].backupState === true, JSON.stringify(credenciales.map((x) => x.backupEligibility)));
    // La compu prestada la tiene también, y ahí ya se entraba con ella.
    const prestada = await loSuyo(p.page, true);
    await tocar(p.page, ENTRAR);
    await hasta(p.page, "!!document.querySelector('#in-aparatos')", "Tu cuenta");
    await tocar(p.page, "#in-aparatos");
    await hasta(p.page, "!!document.querySelector('.ll-salir-todos:not([hidden]) .ll-salir-abrir')", "Tus aparatos");
    await sleep(600);
    await foto(p.page, "tus-aparatos-celular");
    await tocar(p.page, ".ll-salir-abrir");
    await sleep(400);
    await foto(p.page, "salir-en-todos-celular");
    await tocar(p.page, ".ll-salir-si");
    await hasta(p.page, AFUERA, "salió en todos");
    await sleep(1_200);
    const entrarConGoogle = async () => {
      await tocar(p.page, ENTRAR);
      await hasta(p.page, `${CON_VENTANA} && !!document.querySelector('.gis-falso')`, "los tres botones");
      await sleep(900);
      const dice = await linea(p.page);
      await tocar(p.page, ".gis-falso");
      await hasta(p.page, ADENTRO, "adentro con Google");
      await sleep(2_500);
      return dice;
    };
    const dice = await entrarConGoogle();
    check("después de Salir en todos la huella no abre, y dice qué tocar", /Ya casi/.test(dice) && (await loDeLaHuella(p.page)).pedidas.length === 1, dice);
    const piden = () => Number(mundo.exec("SELECT COUNT(*) AS n FROM llaves_piden_google").toArray()[0].n);
    check("ese Google en el celular no le saca la marca", piden() === 1, String(piden()));
    const suyo = await loSuyo(p.page);
    const q = await abrir({ vista: COMPU, credenciales, seCopia: true });
    await q.ir("/");
    await conLoSuyo(q.page, prestada);
    await quieta(q.page);
    await tocar(q.page, ENTRAR);
    await hasta(q.page, CON_VENTANA, "los tres botones en la compu prestada");
    await sleep(900);
    check("en la compu prestada sigue sin abrir, con la misma llave", (await loDeLaHuella(q.page)).pedidas.length === 1 && /Ya casi/.test(await linea(q.page)) && (await enLaPagina(q.page, () => document.querySelector("#wallet-box .cuenta-chip")?.dataset.estado)) === "fuera", await linea(q.page));
    await q.page.send("Page.navigate", { url: "about:blank" });
    await conLoSuyo(p.page, suyo);
    await hasta(p.page, ADENTRO, "el celular sigue adentro");
    await salir(p.page);
    const otra = await entrarConGoogle();
    check("la próxima en el celular va derecho a los tres botones: no pide una huella que no va a abrir", otra === "" && (await loDeLaHuella(p.page)).pedidas.length === 0, JSON.stringify((await loDeLaHuella(p.page)).pedidas));
    // Cómo se vuelve a entrar sin Google: lo dice Tus aparatos, y se hace con sus dos botones.
    await tocar(p.page, ENTRAR);
    await hasta(p.page, "!!document.querySelector('#in-aparatos')", "Tu cuenta");
    await sleep(600);
    const enTuCuenta = await enLaPagina(p.page, () => document.querySelector("#in-aparatos")?.textContent ?? "");
    await foto(p.page, "se-copia-tu-cuenta-celular");
    await tocar(p.page, "#in-aparatos");
    await hasta(p.page, "!!document.querySelector('.ll-panel-aviso')?.parentElement && [...document.querySelectorAll('.ll-panel-aviso')].some((x) => /sin Google/.test(x.textContent))", "cómo volver a entrar sin Google");
    await sleep(600);
    const ofrece = await enLaPagina(p.page, () => [...document.querySelectorAll(".ll-panel-aviso")].map((x) => x.textContent).join(""));
    check("Tu cuenta no dice que este celular la reconoce, y Tus aparatos dice cómo volver a entrar sin Google", !/reconoce/.test(enTuCuenta) && /sacá este celular y preparalo otra vez/.test(ofrece), `${enTuCuenta}. ${ofrece}`);
    await foto(p.page, "se-copia-tus-aparatos-celular");
    await tocar(p.page, ".ll-ya-no-uso");
    await hasta(p.page, "!!document.querySelector('.ll-aparato .gis-falso')", "confirmar con Google para sacarlo");
    await tocar(p.page, ".ll-aparato .gis-falso");
    await hasta(p.page, "document.querySelector('.ll-aparato')?.dataset.pantalla === 'ya-no-usa-hecho'", "sacado");
    await tocar(p.page, ".ll-aparato .cl-principal");
    await hasta(p.page, "!document.querySelector('.ll-aparato')", "de vuelta en Tus aparatos");
    await sleep(900);
    await foto(p.page, "se-copia-sacado-celular");
    await tocar(p.page, ".login-modo");
    await hasta(p.page, "!!document.querySelector('#in-preparar')", "Preparar este celular");
    await sleep(600);
    await foto(p.page, "se-copia-preparar-celular");
    await tocar(p.page, "#in-preparar");
    await hasta(p.page, "document.querySelector('.ll-aparato')?.dataset.pantalla === 'P0'", "Preparar");
    await tocar(p.page, ".ll-aparato .cl-principal");
    await quedaLista(p.page);
    const filas = mundo.exec("SELECT credencial, estado FROM cuentas_llave ORDER BY creada").toArray();
    check("prepararlo otra vez le da una llave nueva, sin la marca", filas.map((f) => f.estado).join() === "perdida,activa" && mundo.exec("SELECT 1 AS n FROM llaves_piden_google g JOIN cuentas_llave c ON c.cuenta = g.cuenta WHERE c.estado = 'activa'").toArray().length === 0, JSON.stringify(filas.map((f) => f.estado)));
    await salir(p.page);
    const de = await loDeLaHuella(p.page);
    await tocar(p.page, ENTRAR);
    await hasta(p.page, ADENTRO, "entra otra vez con la huella");
    const h = await loDeLaHuella(p.page);
    check("y vuelve a entrar con la huella: un toque, y se pide solo la nueva", h.pedidas.length === de.pedidas.length + 1 && h.pedidas.at(-1).lista === 1 && h.ventanas.length === de.ventanas.length, JSON.stringify(h.pedidas.at(-1)));
  },

  /** El celular no abre ninguna ventana ni da un error: la espera tiene salida, y el toque siguiente la pide de nuevo. */
  async "no-contesta"() {
    const p = await abrir({});
    await p.ir("/");
    await quieta(p.page);
    await prepararse(p);
    await salir(p.page);
    await p.page.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId: p.authenticatorId, enabled: false });
    await tocar(p.page, ENTRAR);
    const r = await hasta(p.page, CON_VENTANA, "los tres botones");
    await sleep(900);
    check("nadie contesta: a los 7 segundos, los tres botones, sin cartel", r.elapsed >= 6_000 && r.elapsed <= 8_500 && (await linea(p.page)) === "", `${r.elapsed} ms ${await linea(p.page)}`);
    await foto(p.page, "no-contesta-celular");
    await p.page.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId: p.authenticatorId, enabled: true });
    await tocar(p.page, ".ent-x");
    await sleep(3_000);
    const de = await loDeLaHuella(p.page);
    await tocar(p.page, ENTRAR);
    await hasta(p.page, ADENTRO, "el toque siguiente entra");
    const h = await loDeLaHuella(p.page);
    check("y el toque siguiente la pide otra vez y entra: un pedido por toque", h.pedidas.length === de.pedidas.length + 1 && h.toques === de.toques + 1, JSON.stringify(h.pedidas.length));
    // Otra vez no contesta, y entra con Google: lo que quedó pedido se corta, y la próxima huella (preparar, sellar) sale enseguida.
    await salir(p.page);
    await enLaPagina(p.page, () => sessionStorage.removeItem("tinkazo.ingreso.huella-salto"));
    await sleep(2_500);
    await p.page.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId: p.authenticatorId, enabled: false });
    const { cortadas } = await loDeLaHuella(p.page);
    await tocar(p.page, ENTRAR);
    await hasta(p.page, `${CON_VENTANA} && !!document.querySelector('.gis-falso')`, "los tres botones otra vez");
    await sleep(900);
    check("los tres botones, con la huella todavía pedida", (await loDeLaHuella(p.page)).cortadas === cortadas);
    await tocar(p.page, ".gis-falso");
    await hasta(p.page, ADENTRO, "adentro con Google");
    await p.page.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId: p.authenticatorId, enabled: true });
    const sale = await enLaPagina(p.page, async () => {
      const { id } = JSON.parse(localStorage.getItem("tinkazo.ingreso.huella.testnet")).llaves[0];
      const bytes = Uint8Array.from(atob(id.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      const pedir = navigator.credentials.get({ publicKey: { challenge: new Uint8Array(32), rpId: "localhost", userVerification: "required", allowCredentials: [{ type: "public-key", id: bytes }] } });
      return Promise.race([pedir.then(() => "salió", (e) => `${e.name}: ${e.message}`), new Promise((r) => setTimeout(() => r("nunca contestó"), 5_000))]);
    });
    check("al entrar con Google lo que quedó pedido se corta, y la huella siguiente sale", (await loDeLaHuella(p.page)).cortadas === cortadas + 1 && sale === "salió", `${(await loDeLaHuella(p.page)).cortadas - cortadas} ${sale}`);
  },

  /** El servicio que no contesta, que se corta y que se apaga. */
  async servicio() {
    const p = await abrir({});
    await p.ir("/");
    await quieta(p.page);
    await prepararse(p);
    await salir(p.page);
    const ALTO = () => Math.round(document.getElementById("gate")?.getBoundingClientRect().height ?? 0);
    mundo.cuelga = true;
    await tocar(p.page, ENTRAR);
    await sleep(1_200);
    check("mientras tarda poco, la página no salta", (await enLaPagina(p.page, ALTO)) === 0);
    await hasta(p.page, "!!document.querySelector('#wallet-box .cuenta-chip') && /Terminando/.test(document.getElementById('cuenta-aviso')?.textContent ?? '')", "Terminando de entrar");
    await foto(p.page, "terminando-celular");
    const r = await hasta(p.page, CON_VENTANA, "los tres botones");
    await sleep(900);
    check("el servicio que no contesta nunca: los tres botones a los 8 segundos, con su cartel", r.elapsed <= 9_500 && /Esta vez no salió/.test(await linea(p.page)), `${r.elapsed} ms ${await linea(p.page)}`);
    await foto(p.page, "no-salio-celular");
    mundo.cuelga = false;
    await tocar(p.page, ".ent-x");
    await sleep(3_000);
    await tocar(p.page, ENTRAR);
    await hasta(p.page, ADENTRO, "el toque siguiente entra");
    check("y el toque siguiente entra", true);
    await salir(p.page);
    await enLaPagina(p.page, () => sessionStorage.removeItem("tinkazo.ingreso.huella-salto"));
    mundo.exec("INSERT INTO ajustes (clave, valor, cambiado) VALUES ('llave_huella', '1', 0) ON CONFLICT(clave) DO UPDATE SET valor = '1'");
    await sleep(2_500);
    await tocar(p.page, ENTRAR);
    await hasta(p.page, CON_VENTANA, "los tres botones con el freno");
    await sleep(900);
    check("con el freno puesto, los tres botones y nada más", (await linea(p.page)) === "", await linea(p.page));
  },

  /** Nunca sin un toque en esa página, ni adentro de una app. Desde Precios, se pide ahí y entra. */
  async "sin-un-toque"() {
    const p = await abrir({});
    await p.ir("/");
    await quieta(p.page);
    const credenciales = await prepararse(p);
    await salir(p.page);
    const q = await abrir({ conservar: true, credenciales });
    await enLaPagina(q.page, () => sessionStorage.setItem("tinkazo.ingresar", "1"));
    await q.ir("/#sortear");
    await hasta(q.page, CON_VENTANA, "la ventana que se abre sola");
    await sleep(1_500);
    check("la ventana que se abre sin un toque no pide la huella", (await loDeLaHuella(q.page)).pedidas.length === 0);
    const r = await abrir({ conservar: true, credenciales, ua: "Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/150.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android" });
    await r.ir("/");
    await quieta(r.page);
    await tocar(r.page, ENTRAR);
    await hasta(r.page, CON_VENTANA, "la ventana de la app");
    check("adentro de una app no se pide", (await loDeLaHuella(r.page)).pedidas.length === 0);
    const s = await abrir({ conservar: true, credenciales, vista: COMPU });
    await s.ir("/precios.html");
    await sleep(1_500);
    await tocar(s.page, ".pg-auth");
    await hasta(s.page, `location.pathname === '/' && ${ADENTRO}`, "adentro desde Precios");
    await sleep(1_500);
    check("desde Precios, la huella en ese toque y la herramienta ya adentro", (await loDeLaHuella(s.page)).ventanas.length === 0);
    await foto(s.page, "desde-precios-compu");
    // Sin ninguna llave anotada, Entrar es el enlace de siempre.
    const t = await abrir({});
    await t.ir("/precios.html");
    await sleep(1_500);
    await enLaPagina(t.page, () => document.addEventListener("click", (e) => sessionStorage.setItem("auditor.navego-solo", String(!e.defaultPrevented))));
    await tocar(t.page, ".pg-auth");
    await hasta(t.page, `location.pathname === '/' && ${CON_VENTANA}`, "la ventana de entrar desde Precios");
    check("sin nada que pedir, Entrar en Precios navega en el acto", (await enLaPagina(t.page, () => sessionStorage.getItem("auditor.navego-solo"))) === "true");
  },

  /** Lo que queda guardado en el servicio no se puede leer, y la firma que se lleva no sirve para sellar. */
  async guardado() {
    const p = await abrir({});
    await p.ir("/");
    await quieta(p.page);
    await prepararse(p);
    const fila = mundo.filaDe("SELECT * FROM quien_entra");
    const crudo = JSON.stringify(Object.values(fila)) + Buffer.from(fila.quien, "base64url").toString("latin1");
    check("ni el nombre, ni el correo, ni el identificador se pueden leer", !/Ana|Quispe|example|1001/.test(crudo.replace(fila.persona, "")) && fila.persona.startsWith("v1:"));
    const d = aBase64url(crypto.getRandomValues(new Uint8Array(32)));
    check("lo que firma la llave no es lo que manda el servicio", aBase64url(await loQueSeFirma(d)) !== d);
  },
};

let codigo = 0;
try {
  for (const [cual, caso] of Object.entries(CASOS)) {
    if (SOLO.length && !SOLO.includes(cual)) continue;
    decir(`\n${cual}`);
    mundo = await crearMundo();
    const desde = Date.now();
    try {
      await caso();
    } catch (e) {
      check(cual, false, e.message);
    }
    check(`nunca se pidió sin una lista (${Math.round((Date.now() - desde) / 1000)} s)`, mundo.sinLista === 0, String(mundo.sinLista));
  }
  codigo = fallas > 0 ? 1 : 0;
  decir(`\n${fallas === 0 ? "Todo bien" : `${fallas} comprobaciones mal`}. Capturas en ${SALIDA}`);
} finally {
  await browser.close();
  await sitio.close();
  servidor.closeAllConnections();
  servidor.close();
  rmSync(taller, { recursive: true, force: true });
}
process.exit(codigo);
