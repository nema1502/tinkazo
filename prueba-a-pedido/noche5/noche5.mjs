// Una noche de cinco premios con 24 personas, con la sala en cuatro pantallas, un celular a la par y otro que llega tarde.
//   node .tmp-agente/noche5/noche5.mjs compu dark
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "vite";
import { enLaPagina, launch, sleep } from "../../scripts/lib/browser.mjs";
import { medirElMundo, TECLAS } from "../../scripts/lib/flujo-mundo.mjs";
import { servicioLocal } from "../../scripts/lib/servicio-enlaces-local.mjs";

if (!process.env.GITHUB_ACTIONS) { console.log("solo en GitHub"); process.exit(9); }
const [cual = "compu", tema = "dark", idioma = "es"] = process.argv.slice(2);
const out = `.tmp-agente/noche5/fotos-${cual}-${tema}`;
mkdirSync(out, { recursive: true });
const SALAS = { compu: [1366, 768, false, 1], c390: [390, 844, true, 2], c360: [360, 640, true, 2], tele: [1920, 1080, false, 1] };
const NOMBRES = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Inés Roca", "Juan Choque", "Kenia Prado", "Luis Tapia", "María Fernanda Gutiérrez Villarroel", "Nora Vargas", "Óscar Limachi", "Pablo Arce", "Rita Condori", "Saúl Méndez", "Tito Barja", "Úrsula Nina", "Vero Salas", "Wara Colque", "Ximena del Carmen Peñaranda", "Zoe Arias"];
const PREMIOS = ["Termo", "Polera", "Mochila", "Parlante", "Bicicleta"];
const CORTADOS = ["soroban", "rpc.ankr.com", "horizon", "friendbot", "lightsail", "p.tinkazo.app", "pm.tinkazo.app", "cuenta.tinkazo.app", "c.tinkazo.app", "pollar", "accounts.google"].map((x) => `https://*${x}*`);
for (const v of ["MUNDO", "SITIO_NUEVO", "ANOTARSE_NUEVO"]) process.env[`VITE_${v}`] = "1";
const servicio = await servicioLocal(8798);
process.env.VITE_ENLACES = servicio.url;
const vite = await createServer({ server: { port: 4391, strictPort: true, hmr: false }, logLevel: "error" });
await vite.listen();
const base = "http://localhost:4391";
const chrome = await launch({ port: 9781, exige3D: false });
setTimeout(() => { console.log("TOPE"); process.exit(3); }, 40 * 60_000).unref();
const t0 = Date.now(), dice = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s]`, ...a);

const abiertas = {};
async function ventana(nombre, [w, h, cel, dpr]) {
  const p = await chrome.open("about:blank", { ventana: true });
  await p.send("Network.enable");
  await p.send("Network.setBlockedURLs", { urls: CORTADOS });
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: cel, screenWidth: w, screenHeight: h });
  await p.send("Emulation.setTouchEmulationEnabled", { enabled: cel, maxTouchPoints: cel ? 5 : 1 });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }, { name: "prefers-color-scheme", value: tema }] });
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { window.__m = []; document.addEventListener("tinkazo:show", (e) => window.__m.push([Date.now(), e.detail.momento, JSON.stringify(e.detail)])); window.__cartas = []; let u = ""; setInterval(() => { const c = document.querySelector(".game-card"); const x = c ? c.innerText.replace(/\\s+/g, " ").trim() : ""; if (x && x !== u) window.__cartas.push(x); u = x; }, 150); })();` });
  p.nombre = nombre;
  abiertas[nombre] = p;
  return p;
}
let n = 0;
const foto = async (paso, quienes = Object.keys(abiertas)) => {
  const k = String(++n).padStart(2, "0");
  await Promise.all(quienes.map((q) => abiertas[q].screenshot(join(out, `${k}-${paso}-${q}.png`)).catch((e) => dice("sin foto", paso, q, e.message))));
  dice("foto", k, paso);
};
const LEE = `(() => { const v = (e) => e && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }), t = (s) => [...document.querySelectorAll(s)].filter(v).map((e) => e.innerText.replace(/\\s+/g, " ").trim() || e.getAttribute("aria-label")); return { tecla: t("${TECLAS}"), junto: t("#mundo-junto, .mu-nota"), lado: t("#mundo-lado button"), salieron: [...document.querySelectorAll("#mundo-salieron > *")].filter(v).map((e) => e.getAttribute("aria-label")), escena: document.querySelector(".sg")?.getAttribute("aria-label") ?? null, que: document.querySelector("#sg-que")?.textContent ?? null, abajo: t(".sg-abajo button, .sg-abajo summary"), tabla: t(".sg-tabla > li"), titulo: t(".sg-titulo"), grab: t(".sg-grab") }; })()`;
const mide = async (paso) => {
  const p = abiertas.sala;
  try {
    const m = await enLaPagina(p, medirElMundo, TECLAS), l = await p.eval(LEE);
    dice("LEE", paso, JSON.stringify(l));
    const mal = { principales: m.principales.map((x) => `${x.texto}|${JSON.stringify(x.caja)}|${x.apagada ? "apagada" : ""}|${x.encima}`), corre: m.corre, chicos: m.chicos, afuera: m.afuera, tapados: m.tapados, encimados: m.encimados, cortados: m.cortados, salidos: m.salidos };
    dice("MIDE", paso, m.donde, JSON.stringify(mal));
  } catch (e) { dice("no se midió", paso, e.message.slice(0, 200)); }
};
const mideCel = async (paso, q) => {
  const p = abiertas[q]; if (!p) return;
  const r = await p.eval(`(() => { const W = innerWidth, H = innerHeight, r = []; const caja = (s) => [...document.querySelectorAll(s)].filter((e) => !e.closest(".sr-only") && e.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map((e) => [e, e.getBoundingClientRect()]).filter(([, b]) => b.width > 1 && b.height > 1);
    if (document.documentElement.scrollWidth > W + 1) r.push("costado " + document.documentElement.scrollWidth);
    const t = caja("#vivo button, #vivo a, .vv-tabla, #vivo h1, .vv-suyo, .vv-dice");
    for (const [e, b] of t) { if (b.left < -1 || b.right > W + 1 || b.top < -1 || b.bottom > H + 1) r.push("fuera " + e.className + ":" + e.textContent.trim().slice(0, 24)); if (e.tagName === "BUTTON" && Math.min(b.width, b.height) < 43.5) r.push("chico " + e.textContent.trim().slice(0, 20)); }
    for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const [x, a] = t[i], [y, b] = t[j]; if (x.contains(y) || y.contains(x)) continue; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) r.push("pisan " + (x.className || x.tagName) + " / " + (y.className || y.tagName)); }
    return { cara: document.getElementById("vivo")?.dataset.cara, texto: document.getElementById("vivo")?.innerText.replace(/\\s+/g, " ").slice(0, 420), mal: r }; })()`).catch((e) => e.message);
  dice("CEL", paso, q, JSON.stringify(r));
};
const mideTodo = async (paso) => { await mide(paso); await mideCel(paso, "par"); await mideCel(paso, "tarde"); };
const esperar = async (p, que, exp, ms = 60_000) => {
  const r = await p.waitFor(exp, ms);
  if (r.ok) return true;
  dice("NO LLEGÓ", p.nombre, que, JSON.stringify(p.exceptions.slice(-3)).slice(0, 900), (p.consoleErrors ?? []).slice(-4).join(" | ").slice(0, 700));
  await foto("trabado-" + que.replace(/\W+/g, "-").slice(0, 30));
  throw new Error("no llegó: " + que);
};
const toca = async (p, sel) => {
  const r = await p.eval(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.checkVisibility({ visibilityProperty: true })); if (!e) return "no está"; const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, q = document.elementFromPoint(x, y); const tapa = q === e || e.contains(q) || (q && q.contains(e)) ? "" : (q ? q.tagName + "#" + q.id + "." + q.className : "afuera"); e.click(); return tapa ? "tapado por " + tapa : "ok"; })()`);
  dice("toca", p.nombre, sel, r);
  return r;
};
const sellar = async (nombres, premio, cuantos, falta, id) => enLaPagina(abiertas.sala, async (names, prize, w, falta, id) => {
  const [{ resumeFrozen }, { listHash }, q] = await Promise.all([import("/src/ui/freeze.ts"), import("/src/protocol/canonical.ts"), import("/src/protocol/quicknet.ts")]), ahora = Math.floor(Date.now() / 1000);
  resumeFrozen({ names, listHash: q.bytesToHex(listHash(names)), sealedAt: ahora, prize, round: q.targetRound(ahora, falta), numWinners: w, id });
}, nombres, premio, cuantos, falta, id);
const momentos = (p) => p.eval(`window.__m.length`);
const hastaMomento = (p, cual, desde, ms) => esperar(p, `momento ${cual}`, `window.__m.slice(${desde}).some((x) => x[1] === ${JSON.stringify(cual)})`, ms);
const elShow = async (paso, tarde) => {
  const { sala } = abiertas, d = 0;
  await esperar(sala, "la tarjeta", `document.querySelector(".game-card.sg-entra")`, 120_000);
  await sleep(1500);
  await foto(paso + "-tarjeta");
  await hastaMomento(sala, "corre", d, 90_000);
  if (tarde) await tarde();
  await sleep(6000);
  await foto(paso + "-juego");
  await esperar(sala, "el golpe", `document.querySelector(".sg-gano, .sg-todos")`, 240_000);
  await sleep(500);
  await foto(paso + "-golpe");
  await esperar(sala, "el resultado", `document.querySelector(".sg.sg-lista")`, 90_000);
  await sleep(4500);
  await foto(paso + "-salio");
  await mideTodo(paso + "-salio");
  dice("TARJETAS", paso, JSON.stringify(await sala.eval("window.__cartas")), "cel", JSON.stringify(await abiertas.par?.eval("window.__cartas").catch(() => 0)));
};
const limpiar = async () => { for (const p of Object.values(abiertas)) await p.eval("window.__m.length = 0; window.__cartas.length = 0; 1").catch(() => 0); };
const alCelular = (enlace, quien) => enlace.replace("//localhost", `//${quien}.localhost`).replace("#", `?lang=${idioma}&theme=${tema}#`);

try {
  const sala = await ventana("sala", SALAS[cual]);
  const URL_SALA = `${base}/?lang=${idioma}&theme=${tema}&motor=3d&calidad=${process.env.CALIDAD || "media"}#sortear`;
  await sala.send("Page.navigate", { url: URL_SALA });
  await esperar(sala, "la herramienta", `document.body.dataset.vista === "app" && document.body.hasAttribute("data-mundo-listo") && document.body.hasAttribute("data-mundo-vivo")`, 150_000);
  await sleep(3000);
  await foto("vacia"); await mide("vacia");
  await enLaPagina(sala, async (lista) => { (await import("/src/ui/participants.ts")).setList(lista); (await import("/src/state.ts")).setPace("rapido"); }, NOMBRES.join("\n"));
  await sleep(6000);
  await foto("con-gente"); await mide("con-gente");
  await toca(sala, "#mundo-premio-mas");
  await sleep(900);
  await foto("premios-vacia");
  for (const x of PREMIOS) {
    await enLaPagina(sala, (v) => { const i = document.getElementById("mundo-premio-nombre"); i.focus(); i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); i.closest("form").requestSubmit(); }, x);
    await sleep(700);
  }
  await sleep(1200);
  await foto("premios-llena"); await mide("premios-llena");
  dice("ORDEN", JSON.stringify(await sala.eval(`[...document.querySelectorAll("#mundo-premios-orden li")].map((l) => l.querySelector(".mu-asa b")?.textContent + " " + l.querySelector("input")?.value + " " + (l.querySelector(".cj-carta")?.textContent ?? ""))`)));
  await toca(sala, "#mundo-premios > .mu-tecla, #mundo-premios .mu-tecla");
  await sleep(1500);
  await foto("mesa-lista"); await mide("mesa-lista");
  const premio = await sala.eval(`import("/src/ui/premios.ts").then((m) => m.premioActual())`);
  dice("SELLA", premio, await sala.eval(`document.getElementById("nw").value`));

  if (SALAS[cual][2]) { await toca(sala, "#mundo-cuantas"); await sleep(1500); await foto("tu-gente"); await mide("tu-gente"); }
  await toca(sala, "#btn-invitar");
  await sleep(6000);
  await foto("invitar"); await mide("invitar");
  const enlace = await sala.eval(`import("/src/juntos/sala.ts").then(async (m) => { for (let i = 0; i < 60 && !m.enlaceDeLaNoche(); i++) await new Promise((r) => setTimeout(r, 300)); return m.enlaceDeLaNoche(); })`);
  dice("enlace", enlace?.replace(/#.*/, ""));
  if (!enlace) throw new Error("sin enlace");
  const par = await ventana("par", [390, 844, true, 1]);
  await par.send("Page.navigate", { url: alCelular(enlace, "par") });
  await esperar(par, "quien sos", `document.querySelector("#jv-soy-q")?.offsetParent`, 90_000);
  await sleep(1500);
  await foto("cel-llega", ["par"]);
  await enLaPagina(par, () => { const q = document.getElementById("jv-soy-q"); q.focus(); q.value = "maria"; q.dispatchEvent(new Event("input")); });
  await esperar(par, "se encuentra", `document.querySelector(".jv-soy-op")`, 20_000);
  await toca(par, ".jv-soy-op");
  await sleep(2500);
  await foto("cel-hola", ["par"]);
  await sala.eval(`(document.querySelector("dialog[open] [data-cerrar], .jv-invitar [data-cerrar], .vp [data-cerrar]") ?? document.querySelector("dialog[open] button"))?.click()`);
  await sleep(1000);

  await sellar(NOMBRES, premio, 5, 55, "999999999");
  await sleep(2500);
  await foto("sellada"); await mideTodo("sellada");
  await toca(sala, "#mundo-sigue");
  await sleep(6000);
  await foto("espera"); await mideTodo("espera");
  dice("ESPERA", await sala.eval(`document.querySelector(".espera, .sala")?.innerText.replace(/\\s+/g, " ").slice(0, 500) ?? ""`));

  await elShow("p1");
  // Entre premio y premio: cambiar de juego.
  await toca(sala, ".sg-abajo .cj-carta");
  await sleep(1500);
  await foto("p1-tira"); await mide("p1-tira");
  dice("JUEGOS", JSON.stringify(await sala.eval(`[...document.querySelectorAll(".cj-op")].map((b) => b.dataset.juego + ":" + b.getAttribute("aria-pressed"))`)));
  await toca(sala, `.cj-op[data-juego="wheel"]`);
  await sleep(1500);
  await foto("p1-otro-juego"); await mide("p1-otro-juego");
  await limpiar();
  await toca(sala, ".sg-abajo #btn-again-sin");
  await elShow("p2", async () => {
    const t = await ventana("tarde", [360, 740, true, 1]);
    await t.send("Page.navigate", { url: alCelular(enlace, "tarde") });
    await t.waitFor(`document.querySelector("[data-mirar]")?.offsetParent`, 45_000);
    await foto("tarde-llega", ["tarde"]);
    await toca(t, "[data-mirar]");
  });
  // Cierra la escena, mira la página y recarga.
  await toca(sala, ".sg-x");
  await sleep(2500);
  await foto("p2-pagina"); await mideTodo("p2-pagina");
  // Quien no va a estar: el celular a la par pasa a ser esa persona.
  const falta = await sala.eval(`import("/src/state.ts").then((s) => s.app.frozen.names[s.app.drawn.winners[1]])`);
  dice("quien no estará", falta, "ganadores", await sala.eval(`import("/src/state.ts").then((s) => JSON.stringify(s.app.drawn.winners.map((i) => s.app.frozen.names[i])))`));
  await sala.send("Page.navigate", { url: "about:blank" }); await sleep(300);
  await sala.send("Page.navigate", { url: URL_SALA });
  await esperar(sala, "la página recargada", `document.body.hasAttribute("data-mundo-vivo") && document.querySelectorAll("#mundo-salieron > *").length > 0`, 150_000);
  await sleep(1200);
  await foto("recargada-ya");
  await sleep(9000);
  await foto("recargada"); await mideTodo("recargada");
  await enLaPagina(par, (nombre) => { const x = JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "{}"); localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ ...x, nombre })); }, falta);
  await par.send("Page.reload");
  await sleep(9000);
  await mideCel("par-vuelve", "par");
  await limpiar();
  // Desde la página, el que sigue. Primero se mira quién ganó el segundo y se vuelve.
  await toca(sala, "#mundo-salieron button:nth-of-type(2)");
  await sleep(1500);
  await foto("persona", ["sala"]); await mide("persona");
  await sala.eval(`document.querySelector("dialog[open] [data-cerrar], #mundo-persona [data-cerrar], #mundo-persona .mu-cerrar, #mundo-persona button")?.click()`);
  await sleep(800);
  await toca(sala, "#mundo-sigue");
  await elShow("p3");
  // Los que faltan, juntos.
  await foto("p3-antes-de-juntos", ["sala"]);
  await toca(sala, ".sg-juntos");
  await sleep(700);
  await foto("p3-seguro", ["sala"]); await mide("p3-seguro");
  await sleep(4500);
  await limpiar();
  // Los dos toques adentro de la página: allá una foto tarda más que lo que espera el segundo.
  dice("juntos", await sala.eval(`(async () => { const b = document.querySelector(".sg-juntos"); b.click(); await new Promise((r) => setTimeout(r, 900)); const dice = b.textContent; b.click(); return dice; })()`, true));
  await elShow("juntos");
  // Uno no estaba.
  if (await sala.eval(`!!document.querySelector("#sg-ver-todos")`)) { await toca(sala, "#sg-ver-todos"); await sleep(6000); await foto("todos"); await mideTodo("todos"); }
  const corto = await sala.eval(`(() => { const li = [...document.querySelectorAll(".sg-tabla > li")].find((l) => l.dataset.k === "1"); return li?.querySelector(".pantalla-nombre")?.textContent ?? ""; })()`);
  dice("falta en la lista", corto);
  if (await sala.eval(`!!document.querySelector("#sg-falta-abre")?.checkVisibility() && !document.querySelector('.sg-tabla > li[data-k="1"] .sg-ausente button')?.checkVisibility()`)) {
    await toca(sala, "#sg-falta-abre");
    await sleep(900);
    await foto("quien-falta", ["sala"]); await mide("quien-falta");
    await sala.eval(`[...document.querySelectorAll(".sg-falta-lista button")].find((b) => b.querySelector("b").textContent === ${JSON.stringify(corto)})?.click()`);
  } else await toca(sala, `.sg-tabla > li[data-k="1"] .sg-ausente button`);
  await sleep(900);
  await foto("no-esta-pregunta", ["sala"]); await mide("no-esta-pregunta");
  await toca(sala, ".sg [data-ausente-si]");
  await sleep(3000);
  await foto("reemplazo-mesa"); await mideTodo("reemplazo-mesa");
  await sleep(6000);
  await foto("reemplazo-mesa-despues");
  await limpiar();
  const [quedan, otra, cuantos] = await sala.eval(`Promise.all([import("/src/ui/participants.ts"), import("/src/ui/premios.ts")]).then(([a, b]) => [a.parseNames(), b.premioActual(), Number(document.getElementById("nw").value)])`);
  dice("REEMPLAZO", quedan.length, otra, cuantos);
  await sellar(quedan, otra, cuantos, 40, "999999998");
  await sleep(2500);
  await foto("reemplazo-sellada"); await mideTodo("reemplazo-sellada");
  await toca(sala, "#mundo-sigue");
  await sleep(5000);
  await foto("reemplazo-espera"); await mideTodo("reemplazo-espera");
  await elShow("reemplazo");
  if (await sala.eval(`!!document.querySelector("#sg-ver-todos")`)) { await toca(sala, "#sg-ver-todos"); await sleep(6000); await foto("los-cinco"); await mideTodo("los-cinco"); }
  await toca(sala, ".sg-abajo summary");
  await sleep(900);
  await foto("los-cinco-mas", ["sala"]); await mide("los-cinco-mas");
  await toca(sala, ".sg-x");
  await sleep(3000);
  await foto("fin-pagina"); await mideTodo("fin-pagina");
  for (const p of Object.values(abiertas)) if (p.exceptions.length) dice("EXCEPCIONES", p.nombre, JSON.stringify(p.exceptions.slice(0, 6)).slice(0, 1800));
  dice("FIN");
} catch (e) {
  dice("CORTÓ", e.stack?.slice(0, 900));
  await foto("asi-quedo").catch(() => 0);
  await mideTodo("asi-quedo").catch(() => 0);
}
writeFileSync(join(out, "pedidos.json"), JSON.stringify(servicio.cuenta));
await chrome.close(); await vite.close(); await servicio.cerrar();
process.exit(0);
