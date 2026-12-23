#!/usr/bin/env node
/**
 * La noche en vivo (`src/juntos/`) de punta a punta, con dos navegadores a la vez: la sala y un celular.
 *
 * La sala corre la página de verdad: la lista, invitar a mirar, la espera en grande, el sorteo que sale solo y Siguiente
 * premio. El celular entra por el enlace corto de verdad. El número lo da la fuente pública. Lo único de mentira es el
 * servicio de enlaces, que corre acá (`lib/servicio-enlaces-local.mjs`), y el sello: se retoma uno inventado y los servicios
 * que leen Stellar quedan cortados, así que no se graba nada ni se le pide nada a nadie.
 *
 * El reloj del celular va corrido cuatro minutos a propósito. Mira que:
 *
 *  - el celular entre antes de sortear, espere adentro y encuentre su nombre escribiendo;
 *  - los tres premios arranquen solos en el celular, y cuánto después que en la sala (en milisegundos);
 *  - el celular nunca muestre quién ganó antes que la sala, y muestre lo mismo;
 *  - otro celular, atrasado cuatro minutos, que entra con el segundo premio en marcha y sin medir su reloj, tampoco se adelante;
 *  - con el celular un rato sin internet, y con la sala recargada, el mismo enlace siga andando;
 *  - al terminar el en vivo no quede guardado nada en el servicio, y el celular lo diga.
 *
 *   CDP_PORT=9771 node scripts/probar-juntos.mjs [--out carpeta] [--juego race] [--ritmo rapido] [--falta 32]
 *
 * Con `--mundo` recorre la misma noche con la pantalla del mundo y tres celulares (`lib/juntos-mundo.mjs`), y deja cada momento
 * de los cuatro lado a lado.
 *
 * Tarda unos cuatro minutos. Sale con 1 si algo falla.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "vite";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { servicioLocal } from "./lib/servicio-enlaces-local.mjs";

const args = process.argv.slice(2);
if (args.includes("--mundo")) process.exit(await (await import("./lib/juntos-mundo.mjs")).recorrerLaNoche(args));
const opt = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const out = opt("--out", "docs/capturas/juntos");
const juego = opt("--juego", "race");
const ritmo = opt("--ritmo", "rapido");
/** Los segundos hasta el número del primer sorteo. Sin placa de video la sala tarda más en mostrar la espera. */
const falta = Number(opt("--falta", "32"));
/** Siguiente premio y los nombres de quienes ganaron, en la pantalla de siempre y en la de la cara nueva (`VITE_MUNDO=1`). */
const SIGUIENTE = ".pantalla [data-siguiente], .sg #btn-again-sin";
const GANADORES = ".pantalla .pantalla-nombre, .sg-tabla .sg-dice b";
/** Lo más que puede arrancar el celular después que la sala: medio segundo a propósito, y lo que se corran los dos relojes. */
const DETRAS_MAX_MS = 1_200;
const CORRIDO_MS = 4 * 60_000;
const NOMBRES = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Inés Roca", "Juan Choque", "Karen Suárez", "Luis Tapia"];
const PREMIOS = "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo";
mkdirSync(out, { recursive: true });

let fallas = 0;
const check = (que, ok, detalle = "") => {
  if (!ok) fallas++;
  console.log(`${ok ? "OK   " : "FALLA"} ${que}${detalle ? ` (${detalle})` : ""}`);
  return ok;
};
const medidas = [];

const servicio = await servicioLocal(8798);
process.env.VITE_ENLACES = servicio.url;
const vite = await createServer({ server: { port: 4391, strictPort: true, hmr: false }, logLevel: "error" });
await vite.listen();
const base = "http://localhost:4391";
// Sin placa de video (la máquina de la revisión), WebGL por software: sin él el juego lo dibuja el motor anterior, que no sigue
// una hora fija. El 3D cae solo al 2D.
process.env.TINKAZO_GPU ??= "1";
const chrome = await launch({ port: Number(process.env.CDP_PORT || 9771), extra: ["--enable-unsafe-swiftshader"] });

/** Los servicios que leen o escriben en Stellar, cortados: no se graba nada y no se le pide nada a nadie. */
const CORTADOS = ["soroban", "rpc.ankr.com", "horizon", "friendbot", "lightsail", "p.tinkazo.app", "pm.tinkazo.app", "cuenta.tinkazo.app", "c.tinkazo.app", "pollar"].map((x) => `https://*${x}*`);

async function ventana({ ancho, alto, celular = false, corrido = 0, nombre }) {
  const p = await chrome.open("about:blank", { ventana: true });
  await p.send("Network.enable");
  await p.send("Network.setBlockedURLs", { urls: CORTADOS });
  await p.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: 1, mobile: celular, screenWidth: ancho, screenHeight: alto });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  // Un Windows de servidor pide menos movimiento, y con eso no hay show que medir.
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  // La hora de verdad queda a mano para medir: el celular cree que son otras.
  await p.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      const DeVerdad = Date; const ahora = DeVerdad.now.bind(DeVerdad); window.__ahora = ahora;
      const corrido = ${corrido};
      if (!corrido) return;
      window.Date = class extends DeVerdad { constructor(...a) { if (a.length) super(...a); else super(ahora() + corrido); } static now() { return ahora() + corrido; } };
    })();`,
  });
  p.foto = async (que) => p.screenshot(join(out, `${nombre}-${que}.png`));
  return p;
}

/** Espera algo en una página, con tope, y dice en qué paso se quedó. */
async function esperar(p, que, expresion, ms = 60_000) {
  const r = await p.waitFor(expresion, ms);
  if (!r.ok) {
    await p.foto?.(`trabado`).catch(() => undefined);
    const estado = await p.eval(`JSON.stringify({ shows: window.__shows, estadio: { ...document.getElementById("race-canvas")?.dataset }, motor: !!document.getElementById("pixi-canvas"), menosMovimiento: matchMedia("(prefers-reduced-motion: reduce)").matches })`).catch(() => "");
    console.log(`      así quedó la página: ${estado}. Avisos: ${(p.consoleErrors ?? []).slice(-4).join(" | ").slice(0, 600)}`);
    throw new Error(`no llegó: ${que} (${ms / 1000} s). ${p.exceptions.slice(-3).join(" | ").slice(0, 800)}`);
  }
  return r.elapsed;
}
const texto = (p, sel) => enLaPagina(p, (s) => document.querySelector(s)?.textContent ?? "", sel);

try {
  /* ---------------------------------------------------------------- la sala, con su lista */
  const sala = await ventana({ ancho: 1366, alto: 768, nombre: "sala" });
  await sala.send("Page.navigate", { url: `${base}/?lang=es&theme=light#sortear` });
  await esperar(sala, "la herramienta", `document.body.dataset.vista === "app" && document.getElementById("btn-invitar")`, 120_000);
  // La mesa de la cara nueva baja aparte y acomoda este botón al llegar.
  if (process.env.VITE_MUNDO === "1") await esperar(sala, "la mesa", `document.body.hasAttribute("data-mundo-vivo")`, 60_000);
  await sleep(2_000);
  await enLaPagina(sala, async (lista, cual, paso) => { const m = await import("/src/ui/participants.ts"); m.setList(lista); const s = await import("/src/state.ts"); s.app.game = cual; s.setPace(paso); }, NOMBRES.join("\n"), juego, ritmo);
  await esperar(sala, "el botón de invitar", `!document.getElementById("btn-invitar").hidden`, 10_000);
  // Con la hoja puesta, no solo sin el atributo: una cabecera escondida se lo llevaba puesto y el toque por código andaba igual.
  const seToca = `(() => { const b = document.getElementById("btn-invitar"); if (!b.checkVisibility({ visibilityProperty: true })) return false; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })()`;
  check("el botón para que lo vean en su celular está a la vista y se puede tocar", await sala.eval(seToca));
  await sala.eval(`document.getElementById("btn-invitar").click()`);
  await esperar(sala, "el QR en grande", `document.querySelector(".jv-invitar-qr img")?.hidden === false`, 30_000);
  await sleep(400);
  await sala.foto("1-invitar");
  const enlace = await sala.eval(`import("/src/juntos/sala.ts").then((m) => m.enlaceDeLaNoche())`);
  /** Lo de la noche hasta acá: la lista y la pizarra. Después nace también el enlace corto del comprobante, que se queda. */
  const hojas = servicio.quedan();
  check("el enlace nace antes de sortear", /\/c\/[0-9A-Za-z]{8}#/.test(enlace ?? ""), enlace?.replace(/#.*/, ""));
  await sala.eval(`document.querySelector(".jv-invitar [data-cerrar]").click()`);
  await sala.eval(`document.getElementById("btn-sala").click()`);
  await esperar(sala, "el mismo enlace en la lista en grande", `document.querySelector(".sala")?.dataset.url === ${JSON.stringify(enlace)}`, 15_000);
  await sleep(300);
  await sala.foto("1-lista-en-grande");
  await sala.eval(`document.querySelector(".sala [data-cerrar]").click()`);

  /* ---------------------------------------------------------------- el celular entra temprano */
  const cel = await ventana({ ancho: 390, alto: 844, celular: true, corrido: CORRIDO_MS, nombre: "celular" });
  await cel.send("Page.navigate", { url: `${enlace.replace("#", "?lang=es&theme=light#")}` });
  await esperar(cel, "la espera del celular", `document.querySelector(".juntos .jv-cuerpo")?.dataset.cara === "espera" && document.querySelector("#jv-soy-q")`, 60_000);
  check("el celular espera adentro y ve cuánta gente hay", (await texto(cel, ".jv-cuantos")).includes(String(NOMBRES.length)), await texto(cel, ".jv-cuantos"));
  await sleep(500);
  await cel.foto("1-espera");
  await cel.eval(`(() => { const q = document.getElementById("jv-soy-q"); q.value = "ines"; q.dispatchEvent(new Event("input")); })()`);
  await sleep(200);
  await cel.foto("2-soy");
  check("se encuentra escribiendo, sin tilde ni mayúscula", (await texto(cel, ".jv-soy-op")) === "Soy Inés Roca", await texto(cel, ".jv-soy-op"));
  await cel.eval(`document.querySelector(".jv-soy-op").click()`);
  // Si la primera medida no sale (una ronda que llegó tarde), el celular la repite a los veinte segundos.
  await cel.eval(`import("/src/reloj-de-la-ronda.ts").then((m) => void (window.__medido = m.relojComprobado))`);
  await cel.waitFor(`window.__medido()`, 45_000);
  const reloj = await cel.eval(`import("/src/reloj-de-la-ronda.ts").then((m) => ({ ok: m.relojComprobado(), error: Math.round(m.horaDeLaRonda() * 1000 - window.__ahora()) }))`);
  check("con el reloj corrido cuatro minutos, el celular sabe la hora", reloj.ok && Math.abs(reloj.error) < 1_500, `se corre ${reloj.error} ms de la hora de esta compu`);

  /* ---------------------------------------------------------------- tres premios */
  await enLaPagina(sala, async (nombres, prize, falta) => {
    const [{ resumeFrozen }, { listHash }, q] = await Promise.all([import("/src/ui/freeze.ts"), import("/src/protocol/canonical.ts"), import("/src/protocol/quicknet.ts")]);
    const ahora = Math.floor(Date.now() / 1000);
    resumeFrozen({ names: nombres, listHash: q.bytesToHex(listHash(nombres)), sealedAt: ahora, prize, round: q.targetRound(ahora, falta), numWinners: 3, id: "999999999" });
  }, NOMBRES, PREMIOS, falta);
  await esperar(sala, "el botón de la espera en grande", `document.getElementById("btn-espera")?.offsetParent || (document.body.hasAttribute("data-mundo-despues") && document.getElementById("mundo-sigue")?.checkVisibility())`, 15_000);
  // Con la mesa nueva el botón de la página está escondido y lo toca su tecla.
  await sala.eval(`(document.getElementById("btn-espera").offsetParent ? document.getElementById("btn-espera") : document.getElementById("mundo-sigue")).click()`);
  await esperar(sala, "el QR en la espera", `document.querySelector(".espera-qr")?.dataset.estado === "listo"`, 15_000);
  check("la espera muestra el mismo enlace", (await sala.eval(`document.querySelector(".espera-qr").dataset.enlace`)) === enlace);
  await esperar(cel, "la cuenta en el celular", `document.querySelector(".juntos .jv-cuerpo")?.dataset.cara === "cuenta"`, 12_000);
  await sleep(600);
  await sala.foto("2-espera");
  await cel.foto("3-cuenta");

  /** Deja anotado en la página cuándo arrancó cada show y cuándo se vio quién ganó, con la hora de verdad. */
  const ANOTAR = `(() => {
    const r = document.getElementById("race-canvas"); window.__shows = [];
    new MutationObserver(() => {
      const { arranco, corona } = r.dataset; const u = window.__shows.at(-1);
      if (arranco && u?.arranco !== arranco) window.__shows.push({ arranco });
      const x = window.__shows.at(-1);
      if (corona && x && !x.corona) x.corona = window.__ahora();
    }).observe(r, { attributes: true });
  })()`;
  await sala.eval(ANOTAR);
  // Cómo va la sala con su horario: sin esto no se sabe por qué un celular esperó el aviso en vez de ver el final a la par.
  await sala.eval(`(async () => {
    const [h, r] = await Promise.all([import("/src/games/en-hora.ts"), import("/src/reloj-de-la-ronda.ts")]);
    setInterval(() => {
      const x = window.__shows.at(-1); const e = h.estadoDelShow();
      if (!x || x.corona || !e?.arranco) return;
      x.atraso = Math.max(x.atraso ?? 0, Math.round(e.atraso * 1000)); x.pasos = (x.pasos ?? 0) + 1; x.tarde = Math.round(e.tardeAlArrancar * 1000);
      if (e.falta !== undefined && e.falta < 7 && e.falta > 0) (x.cerca ??= []).push(Math.round(e.atraso * 1000));
      x.seFue = x.seFue || e.seEscondio || e.oculto || e.reanclado; x.medida = r.atrasoDeLaMedida();
    }, 250);
  })()`);
  await cel.eval(ANOTAR);

  let tarde = null;
  for (const n of [1, 2, 3]) {
    if (n > 1) {
      await esperar(sala, `Siguiente premio (${n})`, `document.querySelector(${JSON.stringify(SIGUIENTE)})?.checkVisibility()`, 60_000);
      await sleep(3_000);
      if (n === 2) await cel.foto("5-lo-que-salio");
      await enLaPagina(sala, (s) => document.querySelector(s).click(), SIGUIENTE);
    }
    await esperar(sala, `el show ${n} en la sala`, `window.__shows?.length >= ${n}`, (n === 1 ? falta + 30 : 60) * 1000);
    if (n === 2) {
      // Entra con el juego empezado, con otro reloj, y anota cuándo ve a dos que ganaron.
      tarde = await ventana({ ancho: 360, alto: 740, celular: true, corrido: -CORRIDO_MS, nombre: "celular-tarde" });
      await tarde.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `setInterval(() => { if (!window.__vio && (document.getElementById("race-canvas")?.dataset.corona || document.querySelectorAll(".juntos .espectador-ganadores li").length >= 2)) window.__vio = window.__ahora(); }, 50);`,
      });
      await tarde.send("Page.navigate", { url: `${enlace.replace("#", "?lang=es&theme=light#")}` });
    }
    await esperar(cel, `el show ${n} en el celular`, `window.__shows?.length >= ${n}`, 60_000);
    await sleep(5_000);
    // De a una por premio: cada captura tarda, y con dos seguidas la segunda llegaría con el juego terminado.
    if (n === 1) await sala.foto("3-juego");
    if (n === 2) await cel.foto("4-juego");
    await esperar(sala, `quién ganó el ${n} en la sala`, `window.__shows[${n - 1}]?.corona`, 90_000);
    await esperar(cel, `quién ganó el ${n} en el celular`, `window.__shows[${n - 1}]?.corona`, 40_000);
    const [a, b] = [await sala.eval(`window.__shows[${n - 1}]`), await cel.eval(`window.__shows[${n - 1}]`)];
    // `arranco` es la hora del segundo cero del juego según el reloj de cada página: al del celular se le saca lo corrido.
    const detras = Number(b.arranco) - CORRIDO_MS - Number(a.arranco);
    const corona = b.corona - a.corona;
    const { atraso, tarde: tardo, cerca, seFue, medida } = a;
    medidas.push({ premio: n, arranque: detras, corona, sala: { atraso, tarde: tardo, cerca, seFue, medida } });
    console.log(`      la sala: atraso máximo ${atraso} ms, reloj medido con ${medida === null ? "nada" : `${Math.round(medida)} ms`} de más, y cerca del final [${(cerca ?? []).join(" ")}]`);
    check(`premio ${n}: el celular arranca solo, detrás de la sala y a lo sumo ${DETRAS_MAX_MS} ms`, detras >= 0 && detras <= DETRAS_MAX_MS, `${detras} ms`);
    check(`premio ${n}: el celular no muestra quién ganó antes que la sala`, corona >= 0, `${corona} ms después`);
    // La misma pantalla en los dos: con la cara nueva prendida, el celular que mira no abre la herramienta y tiene que bajarla igual.
    const conCara = `import("/src/ui/show/enganche.ts").then((m) => m.pantallaDelShow() !== null)`;
    const [caraDeLaSala, caraDelCelular] = [await sala.eval(conCara), await cel.eval(conCara)];
    check(`premio ${n}: el celular muestra quién ganó con la misma pantalla que la sala`, caraDeLaSala === caraDelCelular, caraDeLaSala ? "la nueva" : "la de siempre");
    if (n === 2) {
      await esperar(tarde, "quién ganó en el que entró tarde", `window.__vio`, 180_000);
      const tras = Math.round((await tarde.eval(`window.__vio`)) - a.corona);
      check("el que entró con el juego empezado y el reloj atrasado tampoco se adelanta", tras >= 0, `${tras} ms después`);
      await sleep(1_000);
      await tarde.foto("1-entro-tarde");
      await tarde.send("Page.navigate", { url: "about:blank" });
    }
  }
  await esperar(cel, "los tres en el celular", `document.querySelectorAll(".juntos .espectador-ganadores li").length === 3`, 30_000);
  await esperar(sala, "el resultado en la sala", `document.querySelectorAll(${JSON.stringify(GANADORES)}).length === 3 || document.getElementById("sg-ver-todos")?.checkVisibility()`, 30_000);
  // Con la cara nueva, los tres juntos salen con un toque.
  await sala.eval(`document.getElementById("sg-ver-todos")?.click()`);
  await esperar(sala, "los tres en la sala", `document.querySelectorAll(${JSON.stringify(GANADORES)}).length === 3`, 15_000);
  await sleep(800);
  await sala.foto("4-resultado");
  await cel.foto("6-los-tres");
  const deLaSala = await enLaPagina(sala, (s) => [...document.querySelectorAll(s)].map((x) => x.textContent.trim()), GANADORES);
  const delCelular = await cel.eval(`[...document.querySelectorAll(".juntos .espectador-ganadores li span")].map((x) => x.firstChild.textContent.trim())`);
  check("los dos muestran lo mismo", JSON.stringify(deLaSala) === JSON.stringify(delCelular), delCelular.join(", "));
  const gano = delCelular.includes("Inés Roca");
  check("el celular festeja solo si salió su nombre", gano === ((await texto(cel, ".jv-mio")) !== ""), gano ? "salió" : "no salió");

  /* ---------------------------------------------------------------- sin internet, y la sala recargada */
  await cel.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await esperar(cel, "el aviso de sin internet", `document.querySelector(".jv-red")?.hidden === false`, 40_000);
  check("sin internet lo dice y lo que salió sigue a la vista", (await cel.eval(`document.querySelectorAll(".juntos .espectador-ganadores li").length`)) === 3);
  await cel.foto("7-sin-internet");
  await sala.send("Page.reload");
  await esperar(sala, "la herramienta recargada", `document.body.dataset.vista && document.getElementById("btn-invitar")`, 120_000);
  // La página termina de cargar y retoma la noche sola: nadie toca nada.
  const despues = await sala.eval(`import("/src/juntos/sala.ts").then(async (m) => { for (let i = 0; i < 80 && !m.enlaceDeLaNoche(); i++) await new Promise((r) => setTimeout(r, 250)); return m.enlaceDeLaNoche(); })`);
  check("con la sala recargada, el enlace es el mismo", despues === enlace, despues === enlace ? "" : String(despues).replace(/#.*/, ""));
  await cel.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await esperar(cel, "que vuelva internet", `document.querySelector(".jv-red")?.hidden === true`, 40_000);
  check("al volver internet, el celular sigue solo", true);

  /* ---------------------------------------------------------------- otro sorteo, en el mismo enlace */
  // Con la cara nueva, lo que ya salió vuelve a su lugar al recargar. El sorteo que sigue empieza con su botón, como lo hace la gente.
  if (process.env.VITE_MUNDO === "1") {
    await esperar(sala, "lo que salió, de vuelta en su lugar", `document.querySelector("#mundo-sigue .mu-sigue-t")?.textContent === "Otro premio"`, 40_000);
    check("la sala recargada muestra lo que ya salió", (await sala.eval(`document.querySelectorAll("#mundo-salieron .mu-salio").length`)) === 3);
    await sala.eval(`document.getElementById("mundo-sigue").click()`);
    await esperar(sala, "la mesa para otro sorteo", `!document.body.hasAttribute("data-mundo-despues")`, 15_000);
  }
  await enLaPagina(sala, async (nombres) => {
    location.hash = "#sortear";
    const [{ resumeFrozen }, { listHash }, q] = await Promise.all([import("/src/ui/freeze.ts"), import("/src/protocol/canonical.ts"), import("/src/protocol/quicknet.ts")]);
    const ahora = Math.floor(Date.now() / 1000);
    resumeFrozen({ names: nombres, listHash: q.bytesToHex(listHash(nombres)), sealedAt: ahora, prize: "Un libro", round: q.targetRound(ahora, 40), numWinners: 1, id: "999999998" });
  }, NOMBRES.slice(3));
  const tardo = await esperar(cel, "el sorteo que sigue", `document.querySelector(".juntos .jv-cuerpo")?.dataset.cara === "cuenta" && document.querySelector(".jv-que")?.textContent.includes("Un libro")`, 25_000);
  check("el sorteo que sigue aparece solo en el mismo celular", true, `${(tardo / 1000).toFixed(1)} s`);
  await cel.foto("8-otro-sorteo");

  /* ---------------------------------------------------------------- terminar */
  await sala.eval(`document.getElementById("btn-invitar").click()`);
  await esperar(sala, "Terminar el en vivo", `document.querySelector(".jv-invitar [data-terminar]") && document.querySelector(".jv-invitar-qr img")?.hidden === false`, 15_000);
  await sala.eval(`document.querySelector("[data-terminar]").click()`);
  await sleep(400);
  await sala.foto("5-terminar");
  await sala.eval(`document.querySelector("[data-terminar]").click()`);
  await esperar(cel, "que el celular diga que terminó", `document.querySelector(".juntos .jv-cuerpo")?.textContent.includes("terminó")`, 30_000);
  await cel.foto("9-termino");
  const quedan = servicio.quedan().filter((id) => hojas.includes(id));
  check("al terminar no queda guardada ni la lista ni la pizarra", hojas.length === 2 && quedan.length === 0, `quedan ${quedan.length} de ${hojas.length}`);
  const errores = [...sala.exceptions, ...cel.exceptions].filter((e) => !/Failed to fetch|NetworkError|net::/.test(e));
  check("sin errores en ninguna de las dos páginas", errores.length === 0, errores.slice(0, 3).join(" | ").slice(0, 600));
} catch (e) {
  fallas++;
  console.error(`FALLA ${e.message}`);
} finally {
  console.log(`\nCuánto después que la sala arranca el celular, por premio: ${medidas.map((m) => `${m.arranque} ms`).join(", ")}`);
  console.log(`Y cuánto después muestra quién ganó: ${medidas.map((m) => `${m.corona} ms`).join(", ")}`);
  console.log(`Pedidos al servicio de mentira: ${JSON.stringify(servicio.cuenta)}`);
  writeFileSync(join(out, "medidas.json"), JSON.stringify({ juego, ritmo, medidas, pedidos: servicio.cuenta }, null, 1));
  await chrome.close();
  await vite.close();
  await servicio.cerrar();
}
process.exit(fallas ? 1 : 0);
