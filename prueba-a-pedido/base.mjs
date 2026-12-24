// Lo común a los recorridos de la auditoría: abrir el sitio publicado en un aparato, tocar como una persona, sacar fotos y medir lo que se tapa.
import { mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "../scripts/lib/browser.mjs";
export { sleep };
export const SITIO = "https://tinkazo.app";
/** Los aparatos. El primero es el celular del dueño, con la barra del navegador a la vista. */
export const APARATOS = {
  suyo: [412, 785, 2.6, true], chico: [360, 640, 2, true], minimo: [320, 568, 2, true], iphone: [390, 664, 3, true], grande: [430, 932, 3, true], acostado: [800, 360, 2, true],
  tableta: [820, 1180, 2, true], "tableta-acostada": [1180, 820, 2, true], compu: [1366, 768, 1, false], "compu-chica": [1280, 640, 1, false], fhd: [1920, 1080, 1, false], tele: [2560, 1440, 1, false],
};
const t0 = Date.now();
export const s = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
export const navegador = (port = 9700) => launch({ port, width: 1366, height: 768, exige3D: false });
/** Una pestaña nueva en un aparato. `red`: "lenta" es un 3G flojo, "corta" no tiene internet. */
export async function abrir(b, ruta = "/", { aparato = "suyo", tema = "dark", idioma = "es", red = "", espera = 2500, contexto } = {}) {
  const [w, h, d, toque] = APARATOS[aparato], p = await b.open("about:blank", contexto);
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: d, mobile: toque, screenWidth: w, screenHeight: h });
  if (toque) await p.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: tema }] });
  p.toque = toque;
  if (red) await conRed(p, red);
  const u = new URL(ruta, SITIO);
  if (idioma && !u.searchParams.has("lang")) u.searchParams.set("lang", idioma);
  await p.send("Page.navigate", { url: u.href });
  await sleep(espera);
  return p;
}
export async function conRed(p, red) {
  await p.send("Network.enable");
  await p.send("Network.emulateNetworkConditions", red === "corta" ? { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 } : red === "lenta" ? { offline: false, latency: 400, downloadThroughput: 60_000, uploadThroughput: 30_000 } : { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
}
/** Lo que se ve y se puede tocar, con su texto y su lugar. */
export const botones = (p) => p.eval(`[...document.querySelectorAll("button, a[href], input, textarea, select, [role=button], [role=radio], [role=tab], summary")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== "hidden" && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; }).map((e) => { const r = e.getBoundingClientRect(); return { t: (e.getAttribute("aria-label") || e.innerText || e.placeholder || e.value || "").trim().replace(/\\s+/g, " ").slice(0, 70), id: e.id, de: e.tagName.toLowerCase(), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), apagado: !!e.disabled }; })`);
/** Toca de verdad (con el dedo o el mouse) lo primero a la vista que diga `que` (texto, expresión regular o selector con #, . o [). Dice qué tocó, o null. */
export async function tocar(p, que, { espera = 900 } = {}) {
  const busca = que instanceof RegExp ? `(e) => ${que}.test((e.getAttribute("aria-label") || "") + "|" + (e.innerText || e.placeholder || ""))` : /^[#.[]/.test(que) ? `(e) => e.matches(${JSON.stringify(que)})` : `(e) => ((e.getAttribute("aria-label") || "") + "|" + (e.innerText || e.placeholder || "")).includes(${JSON.stringify(que)})`;
  const r = await p.eval(`(() => { const e = [...document.querySelectorAll("button, a, input, textarea, select, summary, label, [role=button], [role=radio], [role=tab], [tabindex]")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== "hidden" && !e.disabled; }).find(${busca}); if (!e) return null; e.scrollIntoView({ block: "center", behavior: "instant" }); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, arriba = document.elementFromPoint(x, y); return { x, y, t: (e.getAttribute("aria-label") || e.innerText || "").trim().slice(0, 60), tapado: arriba && !e.contains(arriba) && !arriba.contains(e) ? (arriba.id || arriba.className || arriba.tagName).toString().slice(0, 60) : "" }; })()`);
  if (!r) return null;
  if (p.toque) { await p.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: r.x, y: r.y }] }); await p.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
  else { for (const type of ["mousePressed", "mouseReleased"]) await p.send("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "left", clickCount: 1 }); }
  await sleep(espera);
  return r;
}
export const escribir = (p, texto) => p.send("Input.insertText", { text: texto });
export const tecla = async (p, key, code = key, n = { Enter: 13, Tab: 9, Escape: 27 }[key] ?? 0) => { for (const type of ["keyDown", "keyUp"]) await p.send("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: n, ...(key === "Enter" && type === "keyDown" ? { text: "\r" } : {}) }); };
const FOTOS = new URL("./fotos/", import.meta.url);
export async function foto(p, nombre, calidad = 80) {
  mkdirSync(FOTOS, { recursive: true });
  const { data } = await p.send("Page.captureScreenshot", { format: "jpeg", quality: calidad });
  writeFileSync(new URL(`${nombre}.jpg`, FOTOS), Buffer.from(data, "base64"));
}
/** Qué se tapa, se corta o se sale, en lo que está a la vista. */
export const encimado = (p) => p.eval(`(() => {
  const W = innerWidth, H = innerHeight, salen = [], di = (e) => { let t = ""; for (let x = e; x && x !== document.body && t.length < 60; x = x.parentElement) { const n = x.id ? "#" + x.id : x.className && typeof x.className === "string" ? "." + x.className.trim().split(/\\s+/)[0] : x.tagName.toLowerCase(); t = n + (t ? " > " + t : ""); if (x.id) break; } return t; };
  const seVe = (e) => { const s = getComputedStyle(e); if (s.visibility === "hidden" || +s.opacity < .05) return false; for (let x = e; x; x = x.parentElement) if (+getComputedStyle(x).opacity < .05) return false; return true; };
  if (document.documentElement.scrollWidth > W + 1) salen.push("se corre de costado: " + document.documentElement.scrollWidth + " de " + W);
  const textos = [], camina = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (camina.nextNode()) { const n = camina.currentNode, e = n.parentElement; if (!n.data.trim() || !e || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(e.tagName) || !seVe(e)) continue; const g = document.createRange(); g.selectNodeContents(n); for (const r of g.getClientRects()) if (r.width > 2 && r.height > 6 && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W) textos.push({ n, e, r }); }
  for (const { n, e, r } of textos) {
    const t = n.data.trim().replace(/\\s+/g, " ").slice(0, 40);
    if (r.left < -1 || r.right > W + 1) salen.push("se sale: " + t + " en " + di(e));
    const puntos = [[.1, .5], [.5, .5], [.9, .5]].map(([a, b]) => [r.left + r.width * a, r.top + r.height * b]).filter(([x, y]) => x > 0 && y > 0 && x < W && y < H), tapan = puntos.map(([x, y]) => document.elementFromPoint(x, y)).filter((a) => a && a !== e && !e.contains(a) && !a.contains(e));
    if (tapan.length) salen.push("tapado: " + t + " (" + di(e) + ") por " + di(tapan[0]));
    const s = getComputedStyle(e); if (e.scrollWidth > e.clientWidth + 2 && s.overflowX !== "visible" && s.overflowX !== "auto" && s.overflowX !== "scroll" && e.clientWidth > 0) salen.push("cortado: " + t + " en " + di(e));
  }
  for (let i = 0; i < textos.length; i++) for (let j = i + 1; j < textos.length; j++) { const a = textos[i], b = textos[j]; if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e)) continue; const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top); if (x > 3 && y > 4) salen.push("texto sobre texto: " + a.n.data.trim().slice(0, 30) + " / " + b.n.data.trim().slice(0, 30)); }
  return [...new Set(salen)].slice(0, 40);
})()`);
