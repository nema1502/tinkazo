// La página de un evento: antes y después, en celular y en compu.
import { mkdirSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { preview, runnerImport } from "vite";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const [cual = "despues", pasosPedidos = "todo", vistas = "celular,compu"] = process.argv.slice(2), out = `.tmp-agente/${cual}`;
mkdirSync(out, { recursive: true });
setTimeout(() => { console.log("FALLA pasó el tope general"); process.exit(1); }, 20 * 60_000).unref();
const { module: P } = await runnerImport("./src/protocol/select.ts"), { module: C } = await runnerImport("./src/protocol/canonical.ts"), { module: D } = await runnerImport("./src/protocol/drand.ts");
const GENTE = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Karina Suárez", "Luis Tapia", "Nora Vargas", "Pablo Arce", "Rosa Poma", "Omar Ortiz"];
const hex = (b) => Buffer.from(b).toString("hex");
const firma = async (r) => (await (await fetch(`https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/${r}`)).json());
let gente = [...GENTE];
const sorteos = [], claves = [];
for (const [i, [prize, k, show]] of [["Una bici", 1, "1:race.0"], ["Un termo", 1, undefined], ["1.er premio: Auriculares, 2.º premio: Polera, 3.er premio: Taza", 3, "1:trompo.0.1.2"], ["Entradas para el cine", 1, "1:pinata.0"], ["", 1, "1:wheel.0"]].entries()) {
  const round = 14000000 + i * 200, { signature, randomness } = await firma(round), huella = C.listHash(gente);
  const g = P.select(Uint8Array.from(Buffer.from(randomness, "hex")), huella, gente.length, k).map((x) => gente[x]);
  sorteos.push({ v: 2, names: gente, round, signature, prize, sealedAt: 1766000000 + i * 900, ganadores: g, ...(show ? { show } : {}) });
  claves.push(`${round}:${hex(huella)}:${k}`);
  gente = gente.filter((n) => !g.includes(n));
}
const frag = "z" + deflateRawSync(JSON.stringify({ v: 1, kind: "evento", titulo: "Fiesta de fin de año", sorteos })).toString("base64url");
const sitio = await preview({ preview: { port: 4318, strictPort: true }, logLevel: "error" });
const chrome = await launch({ port: 9872, exige3D: false });
const VISTAS = { celular: [390, 844, 2, true], compu: [1366, 768, 1, false], acostado: [844, 390, 2, true], chico: [320, 568, 2, true], zoom: [683, 384, 2, false] };
async function abrir(vista, { quieto = false, tema = "light", vistos = 0, q = "" } = {}) {
  const [width, height, deviceScaleFactor, mobile] = VISTAS[vista], p = await chrome.open("about:blank", { ventana: true });
  await p.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor, mobile });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: quieto ? "reduce" : "no-preference" }, { name: "prefers-color-scheme", value: tema }] });
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `if (location.hostname === "localhost") localStorage.setItem("tinkazo.shows-vistos", ${JSON.stringify(JSON.stringify(claves.slice(0, vistos)))})` });
  await p.send("Page.navigate", { url: `http://localhost:4318/evento.html?lang=es&theme=${tema}${q}#${frag}` });
  p.vista = vista;
  return p;
}
const foto = (p, n) => p.screenshot(`${out}/${n}.png`);
async function entera(p, n) {
  const { writeFileSync } = await import("node:fs"), { cssContentSize: c } = await p.send("Page.getLayoutMetrics");
  const { data } = await p.send("Page.captureScreenshot", { format: "jpeg", quality: 80, captureBeyondViewport: true, clip: { x: 0, y: 0, width: c.width, height: Math.min(c.height, 6000), scale: p.vista === "celular" ? 0.6 : 0.8 } });
  writeFileSync(`${out}/${n}.jpg`, Buffer.from(data, "base64"));
}
const cerrar = (p) => p.send("Page.navigate", { url: "about:blank" }).catch(() => undefined);
const espera = async (p, x, ms = 60_000) => { const r = await p.waitFor(x, ms); if (!r.ok) { console.log("FALLA no llegó:", x); await foto(p, `trabado-${Date.now()}`); } else console.log("  ", (r.elapsed / 1000).toFixed(1), "s", x.slice(0, 80)); return r.ok; };
const LISTO = `/partial|ok|bad/.test(document.getElementById("ev-veredicto")?.className ?? "") && document.querySelectorAll(".ev-sorteo[data-estado]").length === ${sorteos.length}`;
const LARGA = `document.getElementById("race-canvas")?.dataset.arranco`, CORONA = `document.getElementById("race-canvas")?.dataset.corona !== undefined`;
const SEGURO = `(() => { const c = document.body.cloneNode(true); c.querySelectorAll("script,a,#stadium").forEach((e) => e.remove()); return ${JSON.stringify(sorteos.map((s) => s.ganadores))}.map((g) => g.filter((n) => c.innerHTML.includes(n)).length); })()`;
const anchos = `[document.documentElement.scrollWidth, innerWidth]`;
const pasos = {
  /** Con todo visto, o como era antes. */
  async vista(v) { for (const tema of ["light", "dark"]) { const p = await abrir(v, { vistos: 9, tema }); await espera(p, LISTO); await sleep(6000); await foto(p, `arriba-${v}-${tema}`); await entera(p, `entera-${v}-${tema}`); console.log("ancho", await p.eval(anchos)); await cerrar(p); } },
  /** Nada visto, sin que arranque solo: así se ve la página de atrás. */
  async callada(v) { for (const tema of ["light", "dark"]) { const p = await abrir(v, { quieto: true, tema }); await espera(p, LISTO); await sleep(5000); console.log("nombran", await p.eval(SEGURO), "ancho", await p.eval(anchos)); await foto(p, `arriba-${v}-${tema}-callada`); await entera(p, `entera-${v}-${tema}-callada`); await cerrar(p); } },
  /** Quienes quedaron de suplentes, con el mismo pedazo que escribe la página, y el show que se prepara. */
  async suplente(v) {
    const p = await abrir(v, { vistos: 9 }); await espera(p, LISTO); await sleep(4000);
    await p.eval(`(() => { const g = document.querySelector(".ev-gana"), s = document.createElement("span"), b = document.createElement("strong"); s.className = "ev-suplentes"; b.textContent = "Suplente"; s.append(b, " Nora Vargas"); g.append(s); g.closest(".ev-sorteo").scrollIntoView({ block: "center" }); })()`); await sleep(400); await foto(p, `suplente-${v}`); await cerrar(p);
    const q = await abrir(v, { quieto: true }); await espera(q, LISTO); await sleep(3000);
    await q.send("Network.enable"); await q.send("Network.emulateNetworkConditions", { offline: false, latency: 4000, downloadThroughput: 20000, uploadThroughput: 20000 });
    await q.eval(`(() => { const b = document.querySelector("[data-ver]"); b.closest(".ev-sorteo").scrollIntoView({ block: "center" }); b.click(); })()`); await sleep(700); await foto(q, `prepara-${v}`);
    console.log("prepara", await q.eval(`JSON.stringify([...document.querySelectorAll("[data-ver]")].map((b) => [b.textContent, getComputedStyle(b).visibility]))`)); await cerrar(q);
  },
  async solo(v) {
    const p = await abrir(v);
    for (let i = 0; i < 6; i++) { await sleep(1000); await foto(p, `abre-${i}-${v}`); }
    if (!(await espera(p, LARGA))) return;
    await sleep(2500); console.log("nombran con el show", await p.eval(SEGURO)); await foto(p, `corre-${v}`);
    await p.eval(`document.querySelector(".rep-x").click()`); await espera(p, `!document.body.dataset.repitiendo`); await sleep(1500);
    await foto(p, `a-la-mitad-${v}`); console.log("a la mitad", await p.eval(SEGURO), await p.eval(`document.activeElement?.textContent`));
    await p.eval(`document.getElementById("ev-seguir").click()`); await sleep(3000); await espera(p, LARGA); await sleep(1500); await p.eval(`document.getElementById("st-skip").click()`);
    await espera(p, CORONA); await sleep(2500); await foto(p, `corona-${v}`); await p.eval(`document.querySelector(".rep-x")?.click()`); await espera(p, `!document.body.dataset.repitiendo`);
    await sleep(500); await foto(p, `revela-0-${v}`); await sleep(5000); await foto(p, `revela-${v}`); await entera(p, `revela-entera-${v}`);
    console.log("al revelar", await p.eval(SEGURO), await p.eval(`document.activeElement?.textContent`), await p.eval(`document.getElementById("ev-seguir").textContent`)); await cerrar(p);
  },
  async chico(v) {
    const p = await abrir(v); if (!(await espera(p, LARGA))) return; await sleep(3000);
    await p.eval(`document.querySelector(".rep-x").click()`); await sleep(2500); await foto(p, `chico-${v}`);
    console.log("chico", await p.eval(SEGURO), await p.eval(`JSON.stringify([document.activeElement?.textContent, [".ev-hueco", "#stadium"].map((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r && [r.left, r.top, r.width, r.height].map(Math.round); }), [...document.querySelectorAll("[data-ver]")].map((b) => getComputedStyle(b).visibility)])`));
    await sleep(3000); await foto(p, `chico-b-${v}`); await p.eval(`document.getElementById("ev-seguir").click()`); await sleep(2000); await foto(p, `volvio-${v}`); await cerrar(p);
  },
  async cabe(v) { for (const vistos of [0, 1]) { const p = await abrir(v, { quieto: true, vistos }); await espera(p, LISTO); await sleep(4000); await foto(p, `cabe-${v}-${vistos}`); await p.eval(`document.querySelector(".ev-sorteo").scrollIntoView({ block: "center" })`); await sleep(500); await foto(p, `cabe-tarjeta-${v}-${vistos}`); console.log("ancho", await p.eval(anchos)); await cerrar(p); } },
};
try {
  for (const paso of pasosPedidos === "todo" ? ["vista", "callada", "suplente", "solo"] : pasosPedidos.split(",")) for (const v of vistas.split(",")) {
    console.log(`== ${paso} ${v}`);
    try { await pasos[paso](v); } catch (e) { console.log("FALLA", paso, v, String(e?.stack ?? e).slice(0, 500)); }
  }
} finally { await chrome.close(); await new Promise((r) => sitio.httpServer.close(r)); }
process.exit(0);
