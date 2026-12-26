// Lo propio de este recorrido: anotar la hora de cada cosa que se ve o que oye un lector de pantalla, en cada aparato (todos en la misma máquina, así que el reloj es uno).
import { dormir, s, sinClave } from "./base.mjs";
export const hitos = [];
const VIGIA = `(() => {
  if (window.__vigia) return; window.__vigia = 1;
  const di = (q, t) => { try { window.__hito(JSON.stringify({ q, t: String(t).slice(0, 220), h: performance.timeOrigin + performance.now() })); } catch {} };
  document.addEventListener("tinkazo:show", (e) => di("show", e.detail.momento + (e.detail.nombres ? " " + e.detail.nombres.join(", ") : "") + (e.detail.lugar ? " lugar " + e.detail.lugar : "")));
  let cara = "", grande = "";
  const dichos = new WeakMap();
  const mira = () => {
    const v = document.getElementById("vivo"); if (v && v.dataset.cara !== cara) di("cara", cara = v.dataset.cara);
    const g = [...document.querySelectorAll(".sg.sg-lista .pantalla-nombre")].map((e) => e.textContent.trim()).join(", "); if (g !== grande) di("en grande", grande = g);
    for (const e of document.querySelectorAll("[role=status], [role=alert], [aria-live]:not([aria-live=off])")) {
      const t = e.closest("[inert], [aria-hidden=true]") || !e.checkVisibility() ? "" : e.textContent.replace(/\\s+/g, " ").trim();
      if (dichos.get(e) !== t) { if (t || dichos.get(e)) di("lector", (e.id ? "#" + e.id : "." + String(e.className).split(" ").join(".")) + ": " + t); dichos.set(e, t); }
    }
  };
  const empieza = () => { mira(); let va = 0; new MutationObserver(() => { if (va) return; va = 1; setTimeout(() => { va = 0; mira(); }, 60); }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["data-cara", "class", "hidden", "inert", "aria-hidden"] }); setInterval(mira, 500); };
  document.documentElement ? empieza() : document.addEventListener("readystatechange", empieza, { once: true });
})()`;
export async function vigilar(x) {
  x.p.ws.addEventListener("message", (ev) => { const m = JSON.parse(ev.data); if (m.method === "Runtime.bindingCalled" && m.params.name === "__hito") hitos.push({ quien: x.nombre, ...JSON.parse(m.params.payload) }); });
  await x.p.send("Runtime.addBinding", { name: "__hito" });
  await x.p.send("Page.addScriptToEvaluateOnNewDocument", { source: VIGIA });
  await x.p.send("Runtime.evaluate", { expression: VIGIA });
  return x;
}
export const di = (...a) => console.log(s(), ...a);
let mal = 0;
export const huboMal = () => mal;
/** Una situación: si falla, se escribe y sigue la que viene. */
export async function caso(nombre, f) { di("--", nombre); try { return await f(); } catch (e) { mal++; di("MAL", nombre, "=>", sinClave(e.message)); } }
export const ver = async (x, foto, n = 30) => { await x.foto(foto).catch((e) => di("sin foto", foto, e.message)); di(`[${foto}] ${x.nombre}:`, (await x.texto().catch((e) => [e.message])).slice(0, n).map(sinClave).join(" / ")); };
export async function soyYo(x, escribe, foto) {
  await x.esperar("el campo Quién sos", "document.querySelector('#jv-soy-q')?.offsetParent", 60);
  await x.toca("#jv-soy-q", { espera: 400 });
  await x.escribir(escribe);
  await dormir(1200);
  if (foto) await ver(x, foto, 12);
  await x.esperar("su nombre para tocar", "document.querySelector('.jv-soy-op')", 40);
  const r = await x.toca(".jv-soy-op", { espera: 1800 });
  di(`${x.nombre} se encontró: ${r.dice}`);
}
export const girar = (x, w, h) => x.p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true, screenWidth: w, screenHeight: h, screenOrientation: w > h ? { type: "landscapePrimary", angle: 90 } : { type: "portraitPrimary", angle: 0 } });
/** La pantalla se apaga: la página deja de verse y se congela. */
export async function apagar(x) { await x.p.send("Runtime.evaluate", { expression: "Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))" }); await dormir(400); await x.p.send("Page.setWebLifecycleState", { state: "frozen" }); }
export async function prender(x) { await x.p.send("Page.setWebLifecycleState", { state: "active" }); await x.p.send("Runtime.evaluate", { expression: "delete document.visibilityState;delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))" }); }
export function escribirHitos(desdeGolpe = true) {
  console.log("\n===== LA HORA DE CADA COSA (segundos desde el primer hito)");
  const o = hitos.slice().sort((a, b) => a.h - b.h), t0 = o[0]?.h ?? 0;
  for (const x of o) console.log(((x.h - t0) / 1000).toFixed(2).padStart(8), x.quien.padEnd(14), x.q.padEnd(9), sinClave(x.t));
  console.log("\n===== QUIEN GANO, EN CADA PANTALLA");
  for (const x of o.filter((y) => (y.q === "show" && y.t.startsWith("golpe")) || y.q === "en grande")) console.log(((x.h - t0) / 1000).toFixed(2).padStart(8), x.quien.padEnd(14), x.q, x.t);
}
