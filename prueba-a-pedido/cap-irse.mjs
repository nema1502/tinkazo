// Jugar en celulares de punta a punta, con una sala de mentira: la pantalla juega y dos celulares miran.
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const T = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", svg: "image/svg+xml", webp: "image/webp", png: "image/png", json: "application/json", woff2: "font/woff2", mp3: "audio/mpeg", glb: "model/gltf-binary" };
const DIST = "dist", ANTES = process.env.ANTES === "1", QUIETO = process.env.QUIETO === "1", SAL = `.tmp-agente/${process.env.SAL ?? "despues2"}/`, SUF = QUIETO ? "-quieto" : "";
const t0 = Date.now(), dice = (...x) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}]`, ...x);
let sala = null, lasRondas = [];
const json = (r, c, s = 200) => { r.writeHead(s, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }); r.end(c === null ? undefined : JSON.stringify(c)); };
const cuerpo = async (q) => { let s = ""; for await (const c of q) s += c; return s; };
const atender = async (q, r) => {
  const u = new URL(q.url, "http://x"), p = decodeURIComponent(u.pathname);
  if (p.startsWith("/v1/")) {
    if (q.method === "OPTIONS") { dice("PREVIO", q.headers["access-control-request-method"], q.url.slice(0, 30)); return json(r, {}); }
    const [, , , id, que, n] = p.split("/");
    if (!id && q.method === "POST") { sala = { id: "AbCd1234", nombres: new Map(), estado: "abierta", ronda: null, seq: 0 }; return json(r, { id: sala.id, token: "t".repeat(22), vence: Date.now() + 3.6e7 }, 201); }
    if (!sala) return json(r, { error: "no-existe" }, 404);
    if (!que && q.method === "POST") { const a = JSON.parse(await cuerpo(q)); const m = ++sala.seq; sala.nombres.set(m, a.d); return json(r, { n: m }, 201); }
    if (!que && q.method === "DELETE") { sala = null; dice("LA SALA SE BORRÓ"); return json(r, null, 204); }
    if (que === "nombres" && q.method === "GET") return json(r, [...sala.nombres].filter(([k]) => k > Number(u.searchParams.get("desde") ?? 0)).map(([k, d]) => ({ n: k, d })));
    if (que === "nombres") { sala.nombres.delete(Number(n)); return json(r, null, 204); }
    if (que === "vivo") return json(r, { hay: sala.nombres.size, estado: sala.estado, ronda: sala.ronda, ns: [...sala.nombres.keys()], nombres: [...sala.nombres].filter(([k]) => k > Number(u.searchParams.get("desde") ?? 0)).map(([k, d]) => ({ n: k, d })) });
    if (que === "cierre") { sala.estado = "cerrada"; return json(r, null, 204); }
    if (que === "ronda") { sala.ronda = JSON.parse(await cuerpo(q)); lasRondas.push(Date.now()); dice("LA RONDA LLEGÓ A LA SALA"); return json(r, null, 204); }
    return json(r, { error: "no-existe" }, 404);
  }
  try { const b = await readFile(join(DIST, p === "/" ? "index.html" : p)); r.writeHead(200, { "content-type": T[p.split(".").pop() === "/" ? "html" : (p === "/" ? "html" : p.split(".").pop())] || "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); }
};
const srv = createServer(atender), otra = createServer(atender);
await new Promise((ok) => srv.listen(4273, ok));
await new Promise((ok) => otra.listen(4274, ok));
const base = "http://localhost:4273", SALA = "http://localhost:4274";
setTimeout(() => { console.log("tope"); process.exit(1); }, 540000).unref();
await mkdir(SAL, { recursive: true });
const br = await launch({ port: 9833, width: 1400, height: 950, extra: ["--mute-audio"], exige3D: false });
const abrir = async (w, h, movil) => {
  const p = await br.open("about:blank", { ventana: true });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: movil });
  if (QUIETO) await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  return p;
};
const foto = async (p, n) => writeFile(`${SAL}${n}${SUF}.png`, Buffer.from((await p.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const espera = async (p, cond, ms, que) => { const r = await p.waitFor(cond, ms); if (!r.ok) dice("NO LLEGÓ:", que); return r.ok; };
const enElCel = `(() => { const v = document.getElementById("vivo"); return v ? v.dataset.cara + " | " + (v.querySelector(".vv-escena")?.innerText ?? "").replace(/\\s+/g, " ").slice(0, 120) : "sin celular"; })()`;
const enElPanel = `(() => { const c = document.querySelector(".ji-capa"); return JSON.stringify({ panel: !c.hidden, resultado: !c.querySelector(".ji-resultado").hidden, dice: c.querySelector(".ji-resultado").innerText.replace(/\\s+/g, " "), corona: document.getElementById("race-canvas").dataset.corona ?? null, estadio: document.getElementById("stadium").style.display, tarjeta: !!document.querySelector(".game-card"), escena: !!document.querySelector(".sg"), ens: document.body.dataset.deEjemplo ?? null, dondeDice: document.getElementById("st-round").dataset.ens ?? null, foco: document.activeElement?.className }); })()`;
try {
  const [OW, OH] = (process.env.ORG ?? "1280x800").split("x").map(Number), compu = await abrir(OW, OH, OW < 900);
  await compu.send("Page.navigate", { url: `${base}/?lang=es&theme=light&sala=${encodeURIComponent(SALA)}#sortear` });
  await espera(compu, `document.getElementById("btn-interactivos")`, 30000, "la herramienta");
  await sleep(3000);
  // Que la sala sea la de mentira ya viene del armado (VITE_SALA).
  await compu.eval(`document.getElementById("btn-interactivos").click()`);
  await espera(compu, `document.querySelector(".ji-abrir")`, 10000, "el panel");
  // El enlace del QR se arma con la clave: se lee del cifrado, tomando la que genera la página.
  await compu.eval(`(() => { const f = crypto.getRandomValues.bind(crypto); window.__al = []; crypto.getRandomValues = (a) => { const r = f(a); if (a.length === 16) window.__al.push([...a]); return r; }; })()`);
  await compu.eval(`document.querySelector(".ji-abrir").click()`);
  await espera(compu, `!document.querySelector(".ji-viva").hidden`, 10000, "la sala");
  const clave = await compu.eval(`(() => btoa(String.fromCharCode(...window.__al[0])).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, ""))()`);
  dice("clave", clave.length);
  const datos = Buffer.from(JSON.stringify({ v: 1, id: "AbCd1234", clave, t: 60 })).toString("base64url");
  const cels = [];
  for (const nombre of ["Ana Quispe", "Beto Rojas"]) {
    const c = await abrir(390, 844, true);
    await c.send("Page.navigate", { url: "about:blank" });
    await c.send("Page.navigate", { url: `${base}/?lang=es&u=${cels.length}&sala=${encodeURIComponent(SALA)}#participante=${datos}` });
    await espera(c, `document.querySelector("#jv-soy-q")`, 30000, "anotarse");
    // Las dos pestañas comparten el navegador: cada una entra con su propia llave.
    await c.eval(`localStorage.clear()`);
    await c.eval(`(() => { const q = document.querySelector("#jv-soy-q"); q.value = ${nombre === "Ana Quispe" ? '"Ana Quispe"' : '"Beto Rojas"'}; q.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector(".pv-entrar").click(); })()`);
    await espera(c, `document.getElementById("vivo").dataset.cara === "hola"`, 15000, "adentro");
    cels.push(c);
  }
  await espera(compu, `document.querySelectorAll(".ji-nombres li").length === 2`, 20000, "los dos en la pantalla");
  await foto(compu, `celulares-${process.env.ORG ?? "1280x800"}-1-lista`);
  await compu.eval(`document.querySelector(".ji-cerrar-lista").click()`);
  await espera(compu, `!document.querySelector(".ji-sellar").disabled`, 10000, "lista cerrada");
  await sleep(4500);
  await foto(cels[0], "celulares-390x844-1-espera");
  dice("ANTES DE SORTEAR", await compu.eval(enElPanel));
  await compu.eval(`document.querySelector(".ji-sellar").click()`);
  const toque = Date.now();
  await foto(compu, `celulares-${process.env.ORG ?? "1280x800"}-1b-preparando`); dice("RECIEN TOCADO", await compu.eval(enElPanel), await compu.eval(`document.querySelector(".ji-sellar").textContent`));
  // La página se va en pleno juego, con la sala en otro origen.
  await espera(compu, `document.getElementById("stadium").style.display === "block"`, 25000, "el show");
  await sleep(3000);
  dice("SE VA", process.env.COMO, "corona", JSON.parse(await compu.eval(enElPanel)).corona);
  if (process.env.COMO === "cerrar") await compu.send("Page.close").catch(() => undefined);
  else if (process.env.COMO === "recargar") await compu.send("Page.reload");
  else await compu.send("Page.navigate", { url: "about:blank" });
  await sleep(4000);
  dice("LA SALA", sala === null ? "BORRADA" : "SIGUE", "rondas", lasRondas.length);
  await sleep(14000);
  dice("LOS CELULARES", await cels[0].eval(enElCel));
} finally { await br.close(); srv.close(); otra.close(); }
process.exit(0);
