// Lo común a los recorridos de "cuando algo falla".
import { gzipSync } from "node:zlib";
import { SITIO, arrancar, dormir, s, sinClave } from "../base.mjs";
export * from "../base.mjs";
const ERRORES = ["*c.tinkazo.app/v1/errores*"];
export const di = (...a) => console.log(s(), ...a);
/** Todos los de drand que usa el código. */
export const DRAND = ["*api.drand.sh*", "*api2.drand.sh*", "*api3.drand.sh*", "*drand.cloudflare.com*"];
export const SERVICIOS = { sala: ["*s.tinkazo.app*"], enlaces: ["*c.tinkazo.app*"], portero: ["*p.tinkazo.app*"], stellar: ["*soroban-testnet.stellar.org*"], horizon: ["*horizon-testnet.stellar.org*"], friendbot: ["*friendbot.stellar.org*"], drand: DRAND };

/** Una persona que nunca manda errores de estas pruebas al contador de errores. */
export async function alguien(nav, nombre, opciones) {
  const x = await nav.persona(nombre, opciones);
  const bloquear = x.bloquear;
  x.bloquear = (c) => bloquear([...ERRORES, ...c]);
  await x.bloquear([]);
  return x;
}
/** Cada situación aparte: si una falla, las demás siguen. */
export async function paso(nombre, fn) {
  di(`---- ${nombre}`);
  try { await fn(); di(`---- fin ${nombre}`); return true; } catch (e) { di(`!!!! ${nombre}: ${sinClave(e.message)}`); return false; }
}
/** Foto, lo que se lee y los botones. */
export async function mirar(x, foto, { botones = true } = {}) {
  await x.foto(`fallas-${foto}`).catch((e) => di("sin foto", e.message));
  di(`[${foto}] se lee: ${sinClave((await x.texto().catch(() => ["?"])).join(" / ")).slice(0, 900)}`);
  if (botones) di(`[${foto}] botones: ${sinClave((await x.botones().catch(() => ["?"])).join(" ; ")).slice(0, 900)}`);
}
/** Anota cada cambio de lo que se lee, con su segundo. parar() devuelve cuánto fue lo más largo sin que nada cambie. */
export function cronica(x, nombre) {
  let sigue = true, antes = [], ultimo = Date.now(), peor = 0;
  const t0 = Date.now();
  const anda = (async () => {
    while (sigue) {
      const ahora = await x.texto().catch(() => null);
      if (ahora) {
        const nuevos = ahora.filter((t) => !antes.includes(t));
        if (nuevos.length || ahora.length !== antes.length) {
          peor = Math.max(peor, Date.now() - ultimo); ultimo = Date.now();
          if (nuevos.length) console.log(`   · ${nombre} +${((Date.now() - t0) / 1000).toFixed(0)}s: ${sinClave(nuevos.join(" / ")).slice(0, 330)}`);
        }
        antes = ahora;
      }
      await dormir(700);
    }
  })();
  return { async parar() { sigue = false; await anda; peor = Math.max(peor, Date.now() - ultimo); di(`   · ${nombre}: lo más largo sin que cambie nada, ${(peor / 1000).toFixed(0)} s`); return peor / 1000; } };
}
export const antesDeAbrir = (x, fuente) => x.p.send("Page.addScriptToEvaluateOnNewDocument", { source: fuente });
/** localStorage lleno. */
export const LLENO = `(() => { const antes = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { let suyo = false; try { suyo = this === window.localStorage; } catch {} if (suyo) throw new DOMException("The quota has been exceeded.", "QuotaExceededError"); return antes.call(this, k, v); }; })()`;
/** Las cookies y lo guardado, cortados desde los ajustes del navegador. */
export const SIN_COOKIES = `(() => { const no = () => { throw new DOMException("Access is denied for this document.", "SecurityError"); }; for (const k of ["localStorage", "sessionStorage", "indexedDB"]) Object.defineProperty(window, k, { configurable: true, get: no }); Object.defineProperty(Document.prototype, "cookie", { configurable: true, get: () => "", set: () => undefined }); })()`;
/** Guarda cada dibujo 3D para poder dejarlo sin memoria. */
export const CUENTA_GL = `(() => { window.__gls = []; for (const C of [HTMLCanvasElement, globalThis.OffscreenCanvas].filter(Boolean)) { const g = C.prototype.getContext; C.prototype.getContext = function (tipo, ...a) { const r = g.call(this, tipo, ...a); if (r && /webgl/.test(tipo) && !window.__gls.includes(r)) window.__gls.push(r); return r; }; } })()`;
export const PERDER_GL = `(() => { let n = 0; window.__sueltos = []; for (const g of window.__gls ?? []) { if (g.isContextLost()) continue; const e = g.getExtension("WEBGL_lose_context"); if (e) { e.loseContext(); window.__sueltos.push(e); n++; } } return n + " de " + (window.__gls ?? []).length; })()`;
export const VOLVER_GL = `(() => { let n = 0; for (const e of window.__sueltos ?? []) try { e.restoreContext(); n++; } catch {} return n; })()`;
/** Todo el sitio a la velocidad de un celular con poca señal: cada archivo espera su turno. kb por segundo. */
export async function lento(x, nav, { kb = 50, demora = 400 } = {}) {
  let libre = Date.now(), bajado = 0;
  x.p.ws.addEventListener("message", async (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params, u = new URL(request.url);
    try {
      const r = await fetch(`http://127.0.0.1:${nav.servidor.puerto}${u.pathname}${u.search}`, { method: request.method, redirect: "manual" }), cuerpo = Buffer.from(await r.arrayBuffer());
      const pesa = /javascript|css|html|json|svg|text/.test(r.headers.get("content-type") ?? "") ? gzipSync(cuerpo).length : cuerpo.length;
      libre = Math.max(libre, Date.now()) + (pesa / (kb * 1024)) * 1000; bajado += pesa;
      await dormir(Math.max(0, libre - Date.now()) + demora);
      const cabeceras = [...r.headers].filter(([k]) => !/^(content-encoding|content-length|transfer-encoding|connection|keep-alive|date)$/i.test(k)).map(([name, value]) => ({ name, value }));
      await x.p.send("Fetch.fulfillRequest", { requestId, responseCode: r.status, responseHeaders: cabeceras, body: cuerpo.toString("base64") }, 60_000);
    } catch { await x.p.send("Fetch.failRequest", { requestId, errorReason: "Failed" }, 5_000).catch(() => undefined); }
  });
  await x.p.send("Fetch.enable", { patterns: [{ urlPattern: `${SITIO}/*` }] });
  return { bajado: () => Math.round(bajado / 1024) };
}
/** Se publicó otra versión: los pedazos de antes contestan 404 y la página nueva nombra otros. Al recargar, todo vuelve. */
export async function versionVieja(x, nav) {
  const faltaron = [];
  x.p.ws.addEventListener("message", async (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method !== "Fetch.requestPaused") return;
    const { requestId, request, resourceType } = m.params, u = new URL(request.url);
    try {
      if (resourceType === "Document") { await x.p.send("Fetch.continueRequest", { requestId }); await x.p.send("Fetch.disable"); di("(recargó: ahora baja la versión nueva)"); return; }
      if (u.pathname.startsWith("/assets/")) { faltaron.push(u.pathname); await x.p.send("Fetch.fulfillRequest", { requestId, responseCode: 404, responseHeaders: [{ name: "content-type", value: "text/html" }], body: Buffer.from("no está").toString("base64") }); return; }
      if (/^\/(en\/)?$|^\/[a-z-]+(\.html)?$/.test(u.pathname)) {
        const html = (await (await fetch(`http://127.0.0.1:${nav.servidor.puerto}${u.pathname}`)).text()).replace(/(<script[^>]*type="module"[^>]*src="[^"]*?)(\.js")/, "$1NUEVA$2");
        await x.p.send("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "text/html; charset=utf-8" }], body: Buffer.from(html).toString("base64") }); return;
      }
      await x.p.send("Fetch.continueRequest", { requestId });
    } catch { await x.p.send("Fetch.failRequest", { requestId, errorReason: "Failed" }, 5_000).catch(() => undefined); }
  });
  await x.p.send("Fetch.enable", { patterns: [{ urlPattern: `${SITIO}/*` }] });
  return faltaron;
}
/** Un final con lo que se rompió. */
export async function fin(nav) { console.log("ROTO:", JSON.stringify(nav.roto()).slice(0, 6000)); await nav.cerrar(); process.exit(0); }
export { arrancar };
/** Un servicio que no contesta nunca, ni bien ni mal (peor que cortado: no hay error). soltar() lo devuelve. */
export async function colgar(x, cuales) {
  const colgados = [];
  let suelto = false;
  x.p.ws.addEventListener("message", (ev) => { const m = JSON.parse(ev.data); if (m.method !== "Fetch.requestPaused" || !cuales.some((c) => m.params.request.url.includes(c.replaceAll("*", "")))) return; if (suelto) void x.p.send("Fetch.continueRequest", { requestId: m.params.requestId }).catch(() => undefined); else colgados.push(m.params.requestId); });
  await x.p.send("Fetch.enable", { patterns: cuales.map((urlPattern) => ({ urlPattern })) });
  return { cuantos: () => colgados.length, async soltar() { suelto = true; for (const requestId of colgados) await x.p.send("Fetch.failRequest", { requestId, errorReason: "TimedOut" }, 5_000).catch(() => undefined); await x.p.send("Fetch.disable"); } };
}
