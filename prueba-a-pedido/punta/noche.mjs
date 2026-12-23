// Abre Chrome. Una noche de cinco premios con 24 personas: uno, recarga, otro, cambio de juego, los tres que faltan juntos, recarga, quien no estaba y su reemplazo.
// node .tmp-agente/punta/noche.mjs <vivo|solo> <vista:tema,vista:tema> [juego] [juegoDespues]
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { enLaPagina, launch, sleep } from "../../scripts/lib/browser.mjs";
import { servicioLocal } from "../../scripts/lib/servicio-enlaces-local.mjs";

const [modo = "vivo", combos = "compu:dark", juego = "race", otro = "trompo", como = "pantalla", masUrl = ""] = process.argv.slice(2);
const vivo = modo === "vivo", porEspera = como === "espera";
const VISTAS = { compu: [1366, 768], celular: [390, 844], angosto: [360, 640], tele: [1920, 1080] };
const GENTE = ["Ana Quispe", "Beto Mamani", "Carla Paz", "Diego Flores", "Elena Condori", "Franco Arteaga", "Gabriela Villca", "Hugo Choque", "Isabel Arce", "Jorge Mendoza", "Lucía Paredes", "Mario Tapia", "Nora Salazar", "Omar Ortiz", "Paola Tórrez", "Quintín Vera", "Rosa Poma", "Saúl Roca", "Teresa Luna", "Ulises Calle", "Valeria Soto", "Wara Limachi", "Ximena Rocabado", "María Fernanda Gutiérrez"];
if (porEspera) GENTE.splice(0, 12, "Juan Carlos Mamani Quispe", "Juan Carlos Mamani Flores", "Ana Quispe", "Ana Quispe Rojas", "wara limachi", "José Luis de la Fuente Aramayo", "Ma. Eugenia Ñáñez", "Juan Mamani", "Bartolomé Constantino Villarroel", "Lucas", "Luz", "Ana María Quispe");
const PREMIOS = ["Termo", "Polera", "Parlante bluetooth", "Canasta navideña", "Bicicleta"];
const env = { ...process.env, VITE_MUNDO: "1", VITE_SITIO_NUEVO: "1", VITE_ANOTARSE_NUEVO: "1", VITE_NOMBRES: "1", VITE_INGRESO_PLAN_B: "1" };
let fallas = 0;
const anota = [];
const di = (...x) => { const l = x.map((y) => (typeof y === "string" ? y : JSON.stringify(y))).join(" "); console.log(l); anota.push(l); };
const check = (que, ok, det = "") => { if (!ok) fallas++; di(ok ? "OK   " : "FALLA", que, det ? `(${typeof det === "string" ? det : JSON.stringify(det)})` : ""); };

let base = "http://localhost:4173", servicio = null, vite = null, sirve = null;
if (vivo) {
  Object.assign(process.env, env);
  servicio = await servicioLocal(8798);
  process.env.VITE_ENLACES = servicio.url;
  const { createServer } = await import("vite");
  vite = await createServer({ server: { port: 4391, strictPort: true, hmr: false }, logLevel: "error" });
  await vite.listen();
  base = "http://localhost:4391";
} else {
  // El sitio ya lo armo la orden (pnpm build).
  sirve = spawn("pnpm", ["exec", "vite", "preview", "--port", "4173", "--strictPort"], { shell: true, env, stdio: "ignore" });
  await sleep(6000);
}
const chrome = await launch({ port: 9555, width: 1920, height: 1080, exige3D: false });
const CORTADOS = ["soroban", "rpc.ankr.com", "horizon", "friendbot", "lightsail", "p.tinkazo.app", "pm.tinkazo.app", "cuenta.tinkazo.app", "c.tinkazo.app", "pollar"].map((x) => `https://*${x}*`);

const ANOTADOR = `(() => {
  window.__shows = []; window.__caras = []; window.__avisos = [];
  for (const k of ["warn", "error"]) { const f = console[k]; console[k] = (...a) => { window.__avisos.push(a.map((x) => x?.message ?? String(x)).join(" ").slice(0, 260)); f.apply(console, a); }; }
  document.addEventListener("DOMContentLoaded", () => {
    const r = document.getElementById("race-canvas");
    if (r) new MutationObserver(() => {
      const { arranco, corona } = r.dataset, u = window.__shows.at(-1);
      if (arranco && u?.arranco !== arranco) window.__shows.push({ arranco, vio: Date.now() });
      const x = window.__shows.at(-1);
      if (corona && x && !x.corona) x.corona = Date.now();
    }).observe(r, { attributes: true });
    const v = document.getElementById("vivo");
    let antes = "", hay = "";
    const de = Date.now(); window.__pasos = [];
    for (const e of ["fullscreenchange", "visibilitychange"]) document.addEventListener(e, () => window.__pasos.push([e, !!document.fullscreenElement, document.visibilityState, Date.now() - de]), true);
    setInterval(() => { const s = document.querySelector(".sg"), x = s ? String(s.className).slice(0, 60) : document.querySelector(".espera") ? "espera" : ""; if (x !== hay) { hay = x; window.__pasos.push(["escena", x, Date.now() - de]); } }, 50);
    setInterval(() => { const c = document.getElementById("vivo")?.dataset.cara ?? ""; if (c !== antes) { antes = c; window.__caras.push([c, Date.now()]); } }, 60);
  });
})();`;

/** Lo que se ve: teclas, nombres cortados, textos tapados y lo que se sale. */
const MIRAR = `JSON.stringify((() => {
  const W = innerWidth, H = innerHeight, cj = (e) => e.getBoundingClientRect();
  const ve = (e) => { const r = cj(e); return r.width > 2 && r.height > 2 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }); };
  const zona = document.querySelector("dialog[open]") ?? document.querySelector(".cj-tira") ?? document.querySelector(".sg") ?? document.querySelector(".espera") ?? document.querySelector(".vp") ?? document.getElementById("vivo") ?? document.body;
  const dice = (e) => ((e.id ? "#" + e.id : "." + String(e.className?.baseVal ?? e.className).split(" ").join(".")) + " " + (e.textContent || e.getAttribute("aria-label") || "").trim().replace(/\\s+/g, " ").slice(0, 40));
  const todos = [...zona.querySelectorAll("*")].filter((e) => !e.closest(".sr-only, canvas, svg, [aria-hidden=true]") && ve(e));
  const conLetra = todos.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()));
  const tapados = [], cortados = [], afuera = [];
  // Lo que quedo del otro lado de una lista que se recorre no esta tapado.
  const recorrido = (e, x, y) => { for (let p = e.parentElement; p; p = p.parentElement) { const c = getComputedStyle(p); if (/auto|scroll|hidden|clip/.test(c.overflowX + c.overflowY)) { const r = cj(p); if (x < r.left || x > r.right || y < r.top || y > r.bottom) return true; } } return false; };
  for (const e of conLetra) {
    const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(), c = getComputedStyle(e);
    if (!r.width) continue;
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (recorrido(e, x, y)) continue;
    if (r.right > W + 1 || r.left < -1) afuera.push(dice(e));
    if ((c.overflow !== "visible" || c.textOverflow === "ellipsis") && (e.scrollWidth > e.clientWidth + 1 || (c.overflowY === "hidden" && e.scrollHeight > e.clientHeight + 2))) cortados.push(dice(e));
    if (x > 0 && y > 0 && x < W && y < H) { const q = document.elementFromPoint(x, y); if (q && !e.contains(q) && !q.contains(e)) tapados.push(dice(e) + " <- " + dice(q)); }
    else if (y >= H) afuera.push("abajo: " + dice(e));
  }
  const botones = todos.filter((e) => e.matches("button, a.primary, a.vv-boton, summary") && !recorrido(e, cj(e).left + cj(e).width / 2, cj(e).top + cj(e).height / 2));
  const pisan = [];
  for (let i = 0; i < botones.length; i++) for (let j = i + 1; j < botones.length; j++) { const a = cj(botones[i]), b = cj(botones[j]); if (!botones[i].contains(botones[j]) && !botones[j].contains(botones[i]) && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) pisan.push(dice(botones[i]) + " x " + dice(botones[j])); }
  const s = (q) => [...document.querySelectorAll(q)].filter(ve).map((e) => e.textContent.trim().replace(/\\s+/g, " "));
  return {
    zona: dice(zona).slice(0, 40), principal: botones.filter((e) => e.matches(".primary, .mu-tecla, .cta, .vv-boton.primary")).map(dice),
    botones: botones.map((e) => (e.getAttribute("aria-label") || e.textContent).trim().replace(/\\s+/g, " ").slice(0, 60)),
    tecla: s(".mu-sigue-t"), nota: s(".mu-nota"), tarjeta: s(".game-card"), gano: [...document.querySelectorAll(".sg .pantalla-nombre, .sg #sg-que")].map((e) => e.textContent.trim()), titulo: s(".sg-titulo"), tabla: s(".sg-tabla li, .vv-tabla li"),
    salieron: [...document.querySelectorAll("#mundo-salieron > *")].filter(ve).map((e) => e.getAttribute("aria-label")), vivo: document.getElementById("vivo")?.checkVisibility() ? document.getElementById("vivo").innerText.replace(/\\s+/g, " ").slice(0, 420) : undefined, cara: document.getElementById("vivo")?.dataset.cara,
    tapados: tapados.slice(0, 8), cortados: cortados.slice(0, 8), afuera: afuera.slice(0, 8), pisan: pisan.slice(0, 6), ancho: document.documentElement.scrollWidth - W, blancos: botones.filter((e) => cj(e).width < 43.5 || cj(e).height < 43.5).map(dice).slice(0, 6),
  };
})())`;

async function recorrer(vista, tema) {
  const SALE = join(".tmp-agente/punta/fotos", `${modo}-${vista}-${tema}`);
  mkdirSync(SALE, { recursive: true });
  const abiertas = {};
  const ventana = async (nombre, ancho, alto, cel) => {
    const p = await chrome.open("about:blank", { ventana: true });
    await p.send("Network.enable");
    await p.send("Network.setBlockedURLs", { urls: CORTADOS });
    await p.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: cel ? 2 : 1, mobile: cel, screenWidth: ancho, screenHeight: alto });
    await p.send("Emulation.setTouchEmulationEnabled", { enabled: cel });
    await p.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: ANOTADOR });
    p.nombre = nombre;
    return p;
  };
  let van = 0;
  const foto = async (que, quienes = Object.keys(abiertas)) => {
    const n = String(++van).padStart(2, "0");
    await Promise.all(quienes.map((q) => abiertas[q].screenshot(join(SALE, `${n}-${que}-${q}.png`)).catch((e) => di("sin foto", q, e.message))));
    for (const q of quienes) {
      const m = JSON.parse(await abiertas[q].eval(MIRAR).catch(() => "null"));
      if (!m) continue;
      const { tapados, cortados, afuera, pisan, ancho: corre, blancos, ...resto } = m;
      di(`[${vista} ${tema}] ${n}-${que} ${q}`, JSON.stringify(Object.fromEntries(Object.entries(resto).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)))));
      const mal = Object.fromEntries(Object.entries({ tapados, cortados, afuera, pisan, blancos }).filter(([, v]) => v.length));
      if (Object.keys(mal).length || corre > 0) di("     OJO", JSON.stringify({ ...mal, ...(corre > 0 ? { corre } : {}) }));
    }
  };
  const hasta = async (p, x, que, ms = 60_000) => { const r = await p.waitFor(x, ms); if (!r.ok) throw new Error(`no llegó en ${p.nombre}: ${que}. ${[...p.exceptions].slice(-3).join(" | ").slice(0, 500)}`); return r.elapsed; };
  /** Un toque de verdad, con el mouse, donde se ve: abre la pantalla completa como cuando toca una persona. */
  const toca = async (p, q, ms = 900) => {
    const r = await enLaPagina(p, (s) => { const e = [...document.querySelectorAll(s)].find((x) => x.checkVisibility({ visibilityProperty: true })); if (!e) return null; e.scrollIntoView({ block: "nearest", inline: "nearest" }); const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2, z = document.elementFromPoint(x, y); const libre = !!z && (e.contains(z) || z.contains(e)); if (!libre) e.click(); return { x, y, libre, z: z ? (z.id || String(z.className)) + " " + z.textContent.trim().slice(0, 30) : "fuera de la pantalla" }; }, q);
    if (!r) check(`tocar ${q} en ${p.nombre}`, false, "no está");
    else if (!r.libre) check(`tocar ${q} en ${p.nombre}`, false, `tapado por ${r.z}`);
    else for (const type of ["mousePressed", "mouseReleased"]) await p.send("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "left", clickCount: 1 });
    await sleep(ms);
    return !!r;
  };
  const conNumero = async (sala, id) => { if (vivo) await enLaPagina(sala, async (n) => { const { app } = await import("/src/state.ts"); if (app.frozen) { app.frozen.raffleId = BigInt(n); delete app.frozen.sinCuenta; document.dispatchEvent(new Event("tinkazo:cuenta")); } }, id); };
  const ganadores = (sala) => (vivo ? enLaPagina(sala, async () => { const { app } = await import("/src/state.ts"); return app.drawn?.winners.map((i) => app.frozen.names[i]) ?? []; }) : []);
  const mide = async (sala, que) => {
    const a = await sala.eval("window.__shows.at(-1) ?? null");
    for (const [q, p] of Object.entries(abiertas)) {
      if (q === "sala") continue;
      const b = await p.eval("({ s: window.__shows.at(-1) ?? null, caras: window.__caras.slice(-4) })");
      const llego = b.s?.corona ?? b.caras.findLast(([c]) => /gano|todos/.test(c))?.[1];
      const gano = b.caras.findLast(([c]) => /gano|todos/.test(c))?.[1] ?? Infinity;
      check(`${que}: ${q} no se adelanta a la sala`, !!a?.corona && (!b.s?.corona || b.s.arranco < a.arranco - 5000 || b.s.corona >= a.corona) && gano >= (a.corona ?? 0) - 0 || gano < (a?.vio ?? 0), { sala: a?.corona, golpe: b.s?.corona ? b.s.corona - a.corona : null, cara: gano - a.corona, llego: llego - a.corona });
    }
  };
  /** Un show, desde la tarjeta hasta quien ganó. */
  const show = async (sala, cual, enMedio) => {
    await hasta(sala, "document.querySelector('.game-card') || document.getElementById('stadium')?.style.display === 'block' || document.querySelector('.sg.sg-lista')", `el show ${cual}`, 150_000);
    await sleep(900);
    await foto(`${cual}-tarjeta`);
    await sleep(5000);
    await foto(`${cual}-juego`);
    await enMedio?.();
    await sleep(5000);
    await foto(`${cual}-juego-b`);
    await hasta(sala, "window.__shows.at(-1)?.corona || document.querySelector('.sg')", `el golpe ${cual}`, 240_000);
    await sleep(700);
    await foto(`${cual}-golpe`);
    const llego = await sala.waitFor("document.querySelector('.sg.sg-lista')", 90_000);
    di(`pasos ${cual}`, await sala.eval("window.__pasos.slice(-25)"));
    if (!llego.ok) { await foto(`${cual}-sin-escena`); throw new Error(`no llegó en sala: quien ganó ${cual}`); }
    await sleep(3500);
    await foto(`${cual}-gano`);
    di("ganadores", await ganadores(sala));
    await mide(sala, cual);
    if (vivo) { await sleep(5000); await foto(`${cual}-gano-despues`); }
  };
  try {
    const [ancho, alto] = VISTAS[vista], cel = ancho < 700;
    const sala = (abiertas.sala = await ventana("sala", ancho, alto, cel));
    // La ventana del que llega tarde ya esta abierta: abrirla en medio del juego le saca la pantalla completa a la sala.
    const tarde = vivo ? await ventana("tarde", 360, 640, true) : null;
    const antesDeTiempo = vivo ? await ventana("temprano", 390, 844, true) : null;
    await sala.send("Page.bringToFront").catch(() => undefined);
    await sala.send("Page.addScriptToEvaluateOnNewDocument", { source: "try { sessionStorage.setItem('tinkazo.sin-cuenta', '1'); } catch {}" });
    await sala.send("Page.navigate", { url: `${base}/?lang=es&theme=${tema}&lead=45${masUrl}#sortear` });
    await hasta(sala, "document.body.hasAttribute('data-mundo-vivo')", "la mesa", 150_000);
    await sleep(3000);
    await foto("mesa-vacia");
    await enLaPagina(sala, (l) => { const ta = document.getElementById("ta"); ta.value = l; ta.dispatchEvent(new Event("input", { bubbles: true })); }, GENTE.join("\n"));
    await sleep(6000);
    await toca(sala, "#mundo-premio-mas");
    for (const x of PREMIOS) { await enLaPagina(sala, (v) => { const e = document.getElementById("mundo-premio-nombre"); e.value = v; e.form.requestSubmit(); }, x); await sleep(700); }
    await foto("premios");
    await toca(sala, "dialog[open] .mu-cerrar", 2000);
    if (vivo) await enLaPagina(sala, async (g) => { const s = await import("/src/state.ts"), f = await import("/src/ui/freeze.ts"); s.setPace("rapido"); f.setGame(g); }, juego);
    await sleep(1500);
    await foto("mesa-lista");
    let enlace = "";
    const alCelular = (q) => enlace.replace("//localhost", `//${q}.localhost`).replace("#", `?lang=es&theme=${tema}#`);
    const llegaTemprano = async () => {
      const t = (abiertas.temprano = antesDeTiempo);
      await t.send("Page.navigate", { url: alCelular("temprano") });
      await hasta(t, "document.getElementById('vivo')?.dataset.cara", "algo en el celular", 120_000);
      await sleep(700);
      await foto("celular-llega-por-la-espera");
      if ((await t.waitFor("document.querySelector('#jv-soy-q')?.checkVisibility()", 6_000)).ok) {
        await enLaPagina(t, () => { const q = document.getElementById("jv-soy-q"); q.focus(); q.value = "maria fer"; q.dispatchEvent(new Event("input")); });
        await sleep(1200);
        await foto("celular-se-busca", ["temprano"]);
        await t.eval("[...document.querySelectorAll('.jv-soy-op')].find((b) => b.textContent.includes('María'))?.click()");
        await sleep(1500);
        await foto("celular-hola", ["temprano"]);
      } else di("no pudo buscarse en la espera");
    };
    if (vivo && !porEspera) {
      if (!(await toca(sala, "#mundo-pantalla", 2500))) await sala.eval(`document.getElementById("mundo-pantalla-detalles").click()`);
      await hasta(sala, "document.querySelector('.vp-qr img')?.hidden === false", "la pantalla con el QR", 40_000);
      await sleep(1500);
      await foto("pantalla-qr");
      enlace = await sala.eval(`import("/src/juntos/sala.ts").then((m) => m.enlaceDeLaNoche())`);
      const t = (abiertas.temprano = antesDeTiempo);
      await t.send("Page.navigate", { url: alCelular("temprano") });
      await hasta(t, "document.getElementById('vivo')?.dataset.cara === 'quien' && document.querySelector('#jv-soy-q')?.offsetParent", "quién sos", 120_000);
      await sleep(1500);
      await foto("celular-llega");
      await enLaPagina(t, () => { const q = document.getElementById("jv-soy-q"); q.focus(); q.value = "maria"; q.dispatchEvent(new Event("input")); });
      await hasta(t, "document.querySelector('.jv-soy-op')", "su nombre", 30_000);
      await foto("celular-se-busca", ["temprano"]);
      await t.eval("[...document.querySelectorAll('.jv-soy-op')].find((b) => b.textContent.includes('María')).click()");
      await sleep(2500);
      await foto("celular-hola", ["temprano"]);
      await toca(sala, ".vp [data-cerrar]", 1500);
    }
    await foto("antes-de-sortear", ["sala"]);
    await toca(sala, "#btn-freeze", 100);
    await hasta(sala, "document.body.hasAttribute('data-mundo-despues')", "la lista sellada", 60_000);
    await conNumero(sala, "999999001");
    const t0 = Date.now();
    if (vivo && porEspera) {
      await hasta(sala, "document.querySelector('.espera')", "la espera", 30_000);
      const q = await sala.waitFor("(() => { const f = document.querySelector('.espera-qr'), i = f?.querySelector('img'); return !!i?.src && i.checkVisibility() && i.naturalWidth > 0; })()", 20_000);
      const qr = await sala.eval("(() => { const f = document.querySelector('.espera-qr'); return { datos: { ...(f?.dataset ?? {}) }, texto: f?.innerText }; })()");
      enlace = await sala.eval(`import("/src/juntos/sala.ts").then((m) => m.enlaceDeLaNoche())`);
      check("el QR de la espera sale", q.ok, { ms: Date.now() - t0, qr, enlace });
      if (enlace) await llegaTemprano();
    }
    await sleep(Math.max(0, 5000 - (Date.now() - t0)));
    if (!(await sala.eval("!!document.querySelector('.espera')"))) { di("la espera no se abrio sola"); await toca(sala, "#mundo-sigue", 2500); }
    await foto("espera");
    await sleep(porEspera ? 5000 : 12_000);
    await foto("espera-b");
    if (vivo && porEspera) {
      const qr = () => sala.eval("(() => { const f = document.querySelector('.espera-qr'); return JSON.stringify({ e: f?.dataset.enlace, s: f?.dataset.estado }); })()");
      const antes = await qr();
      await enLaPagina(sala, async (g) => { const f = await import("/src/ui/freeze.ts"); f.setGame(g); document.dispatchEvent(new CustomEvent("tinkazo:cambio-con-qr")); }, juego);
      const tras = [];
      for (let k = 0; k < 6; k++) { await sleep(400); tras.push(await qr()); }
      check("cambiar el juego en la espera no cambia el QR", tras.every((x) => x === antes), { antes, tras });
      await foto("espera-tras-cambiar", ["sala"]);
    }

    /* ---------- uno */
    await show(sala, "uno");
    await toca(sala, ".sg-x", 2500);
    await foto("uno-la-mesa");
    await sala.send("Page.reload");
    await sleep(3000);
    await hasta(sala, "document.querySelector('.mu-sigue-t')?.textContent.startsWith('El que sigue')", "la mesa recargada", 150_000);
    await sleep(6000);
    await foto("uno-recargada");

    /* ---------- dos, con otro celular que llega tarde */
    await toca(sala, "#mundo-sigue", 300);
    await show(sala, "dos", vivo ? async () => {
      const l = (abiertas.tarde = tarde);
      await l.send("Page.navigate", { url: alCelular("tarde") });
      await hasta(l, "document.querySelector('[data-mirar]')?.offsetParent || /juego|gano/.test(document.getElementById('vivo')?.dataset.cara ?? '')", "el que llega tarde", 120_000).catch((e) => check("el que llega tarde entra", false, e.message));
      await foto("dos-llega-tarde", ["tarde", "sala"]);
      // Se busca: es quien se va a llevar el ultimo premio. Lo sabe la prueba, no el celular.
      const [suya] = await ganadores(sala);
      const puede = await enLaPagina(l, (n) => { const q = document.getElementById("jv-soy-q"); if (!q?.checkVisibility()) return false; q.focus(); q.value = n; q.dispatchEvent(new Event("input")); return true; }, suya);
      di("el que llega tarde es", suya, puede ? "y se busca" : "y no puede buscarse");
      if (puede && (await l.waitFor("document.querySelector('.jv-soy-op')", 8_000)).ok) await l.eval("document.querySelector('.jv-soy-op').click()");
      else await l.eval("document.querySelector('[data-mirar]')?.click()");
      await sleep(1500);
      await foto("dos-tarde-adentro", ["tarde", "sala"]);
    } : undefined);

    /* ---------- cambia de juego y los que faltan, juntos */
    if (await toca(sala, ".sg .cj-carta", 1500)) {
      await foto("dos-tira-de-juegos", ["sala"]);
      await toca(sala, `.cj-tira [data-juego="${otro}"]`, 1500);
      await foto("dos-otro-juego-elegido", ["sala"]);
    }
    if (await toca(sala, ".sg .sg-juntos", 1100)) {
      await foto("dos-seguro-juntos", ["sala"]);
      await toca(sala, ".sg .sg-juntos", 300);
    } else await toca(sala, "#btn-again-sin", 300);
    await show(sala, "juntos");
    await toca(sala, ".sg-x", 2500);
    await foto("juntos-la-mesa");
    await sala.send("Page.reload");
    await sleep(3000);
    await hasta(sala, "document.querySelectorAll('#mundo-salieron .mu-salio').length === 5", "los cinco después de recargar", 150_000);
    await sleep(6000);
    await foto("juntos-recargada");
    await toca(sala, "#mundo-lado-todos", 4500);
    await foto("ver-a-todos", ["sala"]);
    await toca(sala, ".sg-x", 1500);

    /* ---------- quien no estaba */
    await toca(sala, "#mundo-salieron .mu-salio:nth-of-type(4)", 1800);
    await foto("persona", ["sala"]);
    await toca(sala, "#mundo-persona [data-ausente]", 900);
    await foto("no-esta-pregunta", ["sala"]);
    await toca(sala, "#mundo-persona [data-ausente-si]", 3000);
    await foto("no-esta-la-mesa");
    if (vivo) { await sleep(15_000); await foto("no-esta-los-celulares", ["temprano", "tarde"]); }
    await toca(sala, "#btn-freeze", 100);
    await hasta(sala, "document.body.hasAttribute('data-mundo-despues')", "el reemplazo sellado", 60_000);
    await conNumero(sala, "999999002");
    await sleep(6000);
    if (!(await sala.eval("!!document.querySelector('.espera')"))) { di("la espera no se abrio sola"); await toca(sala, "#mundo-sigue", 2500); }
    await foto("reemplazo-espera");
    await sleep(10_000);
    await foto("reemplazo-espera-b");
    await show(sala, "reemplazo");
    await toca(sala, ".sg-x", 2500);
    await foto("reemplazo-la-mesa");
    await toca(sala, "#mundo-lado-todos", 4500);
    await foto("final-ver-a-todos");
    await toca(sala, ".sg-x", 1500);
    await sala.send("Page.reload");
    await sleep(3000);
    await hasta(sala, "document.querySelectorAll('#mundo-salieron .mu-salio').length === 5", "los cinco al final", 150_000);
    await sleep(6000);
    await foto("final-recargada");
  } catch (e) {
    check(`${vista} ${tema}: el recorrido`, false, e.message);
    await foto("se-trabo");
  }
  for (const [q, p] of Object.entries(abiertas)) {
    di("errores", q, JSON.stringify([...new Set(p.exceptions)].slice(0, 5)).slice(0, 1200), "avisos", JSON.stringify([...new Set((await p.eval("window.__avisos").catch(() => [])) ?? [])].slice(-8)).slice(0, 1600));
    await p.send("Page.close").catch(() => undefined);
  }
  writeFileSync(join(SALE, "notas.txt"), anota.splice(0).join("\n"));
}
for (const c of combos.split(",")) await recorrer(...c.split(":"));
await chrome.close();
await vite?.close();
await servicio?.cerrar();
if (sirve) { sirve.kill(); spawnSync("taskkill", ["/pid", String(sirve.pid), "/T", "/F"], { shell: true }); }
di(`fallas: ${fallas}`);
process.exit(0);
