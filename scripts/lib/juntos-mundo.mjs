/**
 * La noche entera con la pantalla del mundo: una sala y tres celulares a la vez. Lo llama `../probar-juntos.mjs --mundo`.
 *
 * Es la página de verdad, con el servicio de enlaces de mentira y el sello inventado, igual que el recorrido de siempre: no se graba
 * nada ni se le pide nada a nadie. El número lo da la fuente pública.
 *
 *  - `gana`: entra temprano, se busca y espera. Antes del segundo premio pasa a ser la persona a la que le va a tocar, para poder ver
 *    su fiesta. A quién le toca lo sabe esta prueba, que lo lee de la sala. El celular no.
 *  - `mira`: un teléfono chico, de alguien a quien no le toca el primero.
 *  - `tarde`: entra con el primer juego en marcha y solo quiere mirar.
 *
 * De cada momento saca la foto de los cuatro en el mismo instante y las junta en una (`junto-*.png`). Comprueba lo mismo que importa
 * siempre: que cada celular arranque a la vez que la sala y nunca antes, y que nadie vea ni lea quién ganó antes que ella. En cada
 * foto mide además que nada se pise, que no haya que correrse a los costados y que lo que se toca alcance para un dedo.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "vite";
import { enLaPagina, launch, sleep } from "./browser.mjs";
import { servicioLocal } from "./servicio-enlaces-local.mjs";

const DETRAS_MAX_MS = 1_200;
/** Los nombres de quienes ganaron que no se leen enteros sin tocar nada: cortados, afuera de la pantalla, o detrás de lo de arriba o de los botones. */
export const NOMBRES_CORTADOS = `(() => {
  const arriba = Math.max(0, ...[...document.querySelectorAll("#vivo .jv-sonido, #vivo .en-vivo")].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().bottom));
  const tabla = document.querySelector("#vivo .vv-tabla"), cuerpo = document.querySelector("#vivo > .jv-cuerpo"), filas = [...document.querySelectorAll("#vivo .vv-tabla li")];
  if (!tabla || !filas.length) return ["no hay nombres"];
  const recorta = [tabla, cuerpo].filter((e) => getComputedStyle(e).overflowY !== "visible").map((e) => e.getBoundingClientRect());
  return filas.flatMap((li) => {
    const b = li.querySelector("b"), g = document.createRange();
    g.selectNodeContents(b);
    const n = g.getBoundingClientRect(), f = li.getBoundingClientRect(), techo = Math.max(arriba, ...recorta.map((r) => r.top)), piso = Math.min(innerHeight, ...recorta.map((r) => r.bottom));
    return n.top < techo - 1 || n.bottom > piso + 1 || n.left < f.left || n.right > f.right + 1 || n.bottom > f.bottom + 1 ? [b.textContent] : [];
  });
})()`;
/** Lo que se le dice con todos a la vista: nada si no se buscó, que ganó si le tocó, y si no, su nombre y que esta vez no. */
export const leeLoSuyo = (seBusco, corto, ganadores, dice) => (!seBusco ? dice === "" : ganadores.includes(seBusco) ? dice !== "" && !dice.includes(corto) : dice.startsWith(corto));
const NOMBRES = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Inés Roca", "Juan Choque", "Karen Suárez", "Luis Tapia", "María Fernanda Gutiérrez", "Nora Vargas", "Óscar Limachi", "Pablo Arce", "Rita Condori", "Saúl Méndez"];
const PREMIOS = "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo";
const CORTADOS = ["soroban", "rpc.ankr.com", "horizon", "friendbot", "lightsail", "p.tinkazo.app", "pm.tinkazo.app", "cuenta.tinkazo.app", "c.tinkazo.app", "pollar"].map((x) => `https://*${x}*`);
const VISTAS = {
  sala: { ancho: 1366, alto: 768 },
  gana: { ancho: 390, alto: 844, celular: true },
  mira: { ancho: 320, alto: 640, celular: true },
  tarde: { ancho: 412, alto: 915, celular: true },
};

export async function recorrerLaNoche(args) {
  const opt = (n, d) => (args.includes(n) ? (args[args.indexOf(n) + 1] ?? d) : d);
  const out = opt("--out", "docs/capturas/juntos-mundo"), juego = opt("--juego", "race"), ritmo = opt("--ritmo", "rapido"), tema = opt("--tema", "dark"), idioma = opt("--idioma", "es");
  // Otro tamaño para cualquiera de los cuatro: `--tarde 844x390`.
  for (const n of Object.keys(VISTAS)) {
    const [ancho, alto] = opt(`--${n}`, "").split("x").map(Number);
    if (ancho && alto) Object.assign(VISTAS[n], { ancho, alto });
  }
  mkdirSync(out, { recursive: true });
  let fallas = 0;
  const check = (que, ok, detalle = "") => {
    if (!ok) fallas++;
    console.log(`${ok ? "OK   " : "FALLA"} ${que}${detalle ? ` (${detalle})` : ""}`);
  };
  const medidas = [];
  const servicio = await servicioLocal(8798);
  process.env.VITE_ENLACES = servicio.url;
  const vite = await createServer({ server: { port: 4391, strictPort: true, hmr: false }, logLevel: "error" });
  await vite.listen();
  const base = "http://localhost:4391";
  process.env.TINKAZO_GPU ??= "1";
  const chrome = await launch({ port: Number(process.env.CDP_PORT || 9771), exige3D: false });

  const ventana = async (nombre) => {
    const { ancho, alto, celular = false } = VISTAS[nombre];
    const p = await chrome.open("about:blank", { ventana: true });
    await p.send("Network.enable");
    await p.send("Network.setBlockedURLs", { urls: CORTADOS });
    await p.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: 1, mobile: celular, screenWidth: ancho, screenHeight: alto });
    await p.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    // Cuándo arranca cada show y cuándo se ve quién ganó, y cada vez que vibra.
    await p.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        window.__shows = []; window.__vibro = [];
        try { navigator.vibrate = (x) => (window.__vibro.push(x), true); } catch {}
        // Por dónde fue cada show, para entender el que no llega al final.
        window.__pasos = [];
        const anotar = (que) => window.__pasos.push(Math.round(performance.now() / 100) / 10 + " " + que);
        document.addEventListener("tinkazo:show", (e) => anotar(e.detail.momento));
        // Lo que la página del celular tiene escrito mientras se juega, también lo que no se ve: si nombra a quien gana antes del golpe, se sabe.
        window.__dijo = "";
        // Y lo que cuenta el relato del juego, a la vista o para el lector, con su hora: nombra a quien va primero, pero nadie ganó todavía.
        window.__relato = [];
        let jugando = false;
        document.addEventListener("tinkazo:show", ({ detail: { momento } }) => { if (momento === "corre") { window.__dijo = ""; window.__relato = []; } jugando = momento === "corre"; }, true);
        setInterval(() => {
          if (!jugando) return;
          const dice = [...document.querySelectorAll("#vivo .vv-escena, #vivo .vv-dice, .vv-oir")].map((x) => x.textContent).join(" ");
          if (!window.__dijo.includes(dice)) window.__dijo += " " + dice;
          for (const x of document.querySelectorAll(".commentary, #commentary-sr, .mundo-show, .stadium [aria-live], .stadium [role=status]")) if (x.textContent && !window.__relato.some((r) => r.dice === x.textContent)) window.__relato.push({ dice: x.textContent, t: Date.now() });
        }, 100);
        for (const c of ["warn", "error"]) { const antes = console[c]; console[c] = (...a) => { anotar(c + ": " + a.map((x) => x?.message ?? x).join(" ").slice(0, 160)); antes(...a); }; }
        const mirar = () => {
          const r = document.getElementById("race-canvas");
          if (!r) return;
          new MutationObserver(() => {
            const { arranco, corona } = r.dataset, u = window.__shows.at(-1);
            if (arranco && u?.arranco !== arranco) window.__shows.push({ arranco });
            const x = window.__shows.at(-1);
            if (corona && x && !x.corona) x.corona = Date.now();
          }).observe(r, { attributes: true });
          // Si la sala terminó mucho antes, el celular corta su juego y pasa a lo que salió: vale desde que se ve.
          const vivo = document.getElementById("vivo");
          if (vivo) new MutationObserver(() => {
            const x = window.__shows.at(-1);
            if (x && !x.corona && /gano|todos/.test(vivo.dataset.cara)) Object.assign(x, { corona: Date.now(), sinFinal: true });
          }).observe(vivo, { attributeFilter: ["data-cara"] });
        };
        document.addEventListener("DOMContentLoaded", mirar);
      })();`,
    });
    p.nombre = nombre;
    return p;
  };
  const abiertas = {};
  async function hasta(p, fn, ms, datos) {
    for (const t0 = Date.now(); ; ) {
      // La página puede estar navegando.
      const ok = await enLaPagina(p, fn, ...datos).catch(() => false), elapsed = Date.now() - t0;
      if (ok || elapsed >= ms) return { ok: !!ok, elapsed };
      await sleep(400);
    }
  }
  /** `que` se espera con una expresión, o con una función y sus datos: un dato nunca se pega adentro de un código. */
  async function esperar(p, que, cuando, ms = 60_000, ...datos) {
    const r = typeof cuando === "string" ? await p.waitFor(cuando, ms) : await hasta(p, cuando, ms, datos);
    if (r.ok) return r.elapsed;
    await p.screenshot(join(out, `trabado-${p.nombre}.png`)).catch(() => undefined);
    console.log(`      ${p.nombre} pasó por: ${(await p.eval("window.__pasos.slice(-14).join(' | ')").catch(() => ""))}`);
    throw new Error(`no llegó en ${p.nombre}: ${que} (${ms / 1000} s). ${[...p.exceptions, ...(p.consoleErrors ?? [])].slice(-4).join(" | ").slice(0, 900)}`);
  }
  /** La foto de los que estén abiertos, en el mismo instante, y las cuatro juntas en una. */
  const fotos = async (paso) => {
    const quienes = Object.entries(abiertas);
    await Promise.all(quienes.map(([n, p]) => p.screenshot(join(out, `${paso}-${n}.png`))));
    juntas.push([paso, quienes.map(([n]) => n)]);
    // Con todo cerrado de golpe no hay nada que medir.
    if (!paso.startsWith("99")) await revisar(paso);
  };
  const juntas = [];
  const juntarLasFotos = async () => {
    const p = await chrome.open("about:blank", { ventana: true });
    for (const [paso, quienes] of juntas) {
      const imgs = quienes.map((n) => `<figure><img src="data:image/png;base64,${readFileSync(join(out, `${paso}-${n}.png`)).toString("base64")}"><figcaption>${n}</figcaption></figure>`).join("");
      const ancho = quienes.reduce((s, n) => s + Math.round((VISTAS[n].ancho * 720) / VISTAS[n].alto) + 16, 16);
      await p.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: 780, deviceScaleFactor: 1, mobile: false });
      const { frameTree } = await p.send("Page.getFrameTree");
      await p.send("Page.setDocumentContent", { frameId: frameTree.frame.id, html: `<body style="margin:0;padding:16px;display:flex;gap:16px;background:#555;font:16px sans-serif;color:#fff"><style>figure{margin:0}img{height:720px;display:block}</style>${imgs}` });
      await sleep(250);
      await p.screenshot(join(out, `junto-${paso}.png`));
    }
  };
  /** Lo que se pisa, se sale de la pantalla o es chico para un dedo, en lo que se ve ahora. */
  const LO_CORTADO = `const loCortado = (pie) => { const c = pie.getBoundingClientRect(); return [...pie.querySelectorAll("b, .vv-dice")].flatMap((e) => { const g = document.createRange(); g.selectNodeContents(e); const x = g.getBoundingClientRect(); return x.width && (x.top < c.top - 1 || x.bottom > c.bottom + 1 || x.left < c.left - 1 || x.right > c.right + 1) ? ["el pie corta: " + e.textContent] : []; }); };`;
  /** El pie con la letra al doble, como con la letra grande del teléfono: crece, no corta nada y el juego le deja su lugar. */
  const pieConLetraDoble = (p) => p.eval(`(async () => { ${LO_CORTADO}
    const pie = document.querySelector("#vivo > .vv-pie"), letras = [...pie.querySelectorAll("b, .vv-dice")];
    if (!pie.offsetHeight) return ["no está"];
    for (const e of letras) e.style.fontSize = parseFloat(getComputedStyle(e).fontSize) * 2 + "px";
    for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r));
    const r = loCortado(pie), reserva = parseFloat(document.documentElement.style.getPropertyValue("--reserva-abajo"));
    if (pie.querySelector("b").textContent && innerHeight - pie.offsetTop > reserva + 8) r.push("el juego le deja " + reserva + " y ocupa " + (innerHeight - pie.offsetTop));
    for (const e of letras) e.style.fontSize = "";
    return r; })()`);
  const loQueSePisa = (p) => p.eval(`(() => { ${LO_CORTADO}
    const W = innerWidth, H = innerHeight, r = [], detras = document.getElementById("vivo").classList.contains("detras");
    if (document.documentElement.scrollWidth > W + 1) r.push("hay que correrse a los costados: " + document.documentElement.scrollWidth);
    const caja = (s) => [...document.querySelectorAll(s)].filter((e) => !e.closest(".sr-only") && e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && getComputedStyle(e).display !== "none").map((e) => [e, e.getBoundingClientRect()]).filter(([, b]) => b.width > 1 && b.height > 1);
    for (const [e, b] of caja("#vivo button")) {
      if (b.width < 44 || b.height < 44) r.push("chico para un dedo: " + e.textContent + " " + Math.round(b.width) + "x" + Math.round(b.height));
      if (b.left < -1 || b.right > W + 1) r.push("se sale: " + e.textContent);
    }
    const pisa = (a, b) => { for (const [x, p] of caja(a)) for (const [y, q] of caja(b)) if (x !== y && !x.contains(y) && !y.contains(x) && Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) r.push(a + " y " + b); };
    if (detras) for (const x of [".commentary:not(:empty)", ".mundo-show"]) pisa("#vivo > .vv-pie", x);
    else { pisa("#vivo > .vv-pie", ".vv-acciones"); pisa(".vv-acciones > *", ".vv-acciones > *"); pisa(".vv-tabla", ".vv-acciones"); for (const x of [".jv-sonido", ".en-vivo", ".jv-red"]) pisa(x, ".jv-soy-lugar .vv-boton"); pisa(".jv-red", "#vivo h1"); }
    for (const [e] of caja("#vivo > .vv-pie")) for (const x of loCortado(e)) r.push(x);
    return r; })()`);
  const revisar = async (paso) => {
    for (const [n, p] of Object.entries(abiertas)) {
      if (n === "sala") continue;
      const mal = await loQueSePisa(p);
      check(`${paso}, ${n}: nada se pisa ni queda chico`, mal.length === 0, mal.slice(0, 4).join(" | "));
    }
  };
  const texto = (p, sel) => enLaPagina(p, (s) => document.querySelector(s)?.textContent ?? "", sel);
  const cara = (p, cual, ms) => esperar(p, `la cara ${cual}`, (c) => document.getElementById("vivo")?.dataset.cara === c, ms, cual);
  /** Cada celular en su propia dirección de esta máquina, así no comparten lo que recuerdan. */
  const alCelular = (enlace, quien) => enlace.replace("//localhost", `//${quien}.localhost`).replace("#", `?lang=${idioma}&theme=${tema}#`);
  const buscarse = async (p, nombre, escribe) => {
    await esperar(p, "el campo", `document.querySelector("#jv-soy-q")?.offsetParent`);
    await enLaPagina(p, (x) => {
      const q = document.getElementById("jv-soy-q");
      q.focus();
      q.value = x;
      q.dispatchEvent(new Event("input"));
    }, escribe);
    await esperar(p, `${nombre} entre los que coinciden`, (n) => [...document.querySelectorAll(".jv-soy-op b")].some((b) => b.textContent === n), 30_000, nombre);
  };
  const soyEse = (p, nombre) => enLaPagina(p, (n) => [...document.querySelectorAll(".jv-soy-op")].find((b) => b.querySelector("b").textContent === n).click(), nombre);

  try {
    /* -------------------------------------------------------------- la sala y su pantalla */
    const sala = (abiertas.sala = await ventana("sala"));
    await sala.send("Page.navigate", { url: `${base}/?lang=${idioma}&theme=${tema}&mundo=1#sortear` });
    await esperar(sala, "la herramienta del mundo", `document.body.dataset.vista === "app" && document.body.hasAttribute("data-mundo-listo") && document.getElementById("mundo-pantalla")`);
    await enLaPagina(sala, (x) => localStorage.setItem("tinkazo.evento", x), JSON.stringify({ nombre: idioma === "es" ? "Fiesta de fin de año" : "Year end party", noche: null, t: Date.now() }));
    await sleep(1_500);
    await enLaPagina(sala, async (lista, cual, a, dice) => {
      (await import("/src/ui/participants.ts")).setList(lista);
      const s = await import("/src/state.ts"), p = document.getElementById("prize"), w = document.getElementById("nw");
      s.app.game = cual;
      s.setPace(a);
      w.value = "3";
      w.dispatchEvent(new Event("change"));
      p.value = dice;
      p.dispatchEvent(new Event("input"));
    }, NOMBRES.slice(0, 14).join("\n"), juego, ritmo, PREMIOS);
    await esperar(sala, "Pantalla en la cabecera", `document.getElementById("mundo-pantalla").offsetParent`, 10_000);
    await sala.eval(`document.getElementById("mundo-pantalla").click()`);
    await esperar(sala, "el QR grande", `document.querySelector(".vp-qr img")?.hidden === false`, 30_000);
    await sleep(1_800);
    await fotos("00-pantalla-con-mandos");
    // Llegan cuatro más: caen y se acomodan.
    await enLaPagina(sala, async (lista) => (await import("/src/ui/participants.ts")).setList(lista), NOMBRES.join("\n"));
    await esperar(sala, "que caigan los que llegaron", `document.querySelector(".vp-cuantos b").textContent === "${NOMBRES.length}"`, 10_000);
    await esperar(sala, "que se escondan los botones", `document.querySelector(".vp").hasAttribute("data-quieta")`, 15_000);
    const enlace = await sala.eval(`import("/src/juntos/sala.ts").then((m) => m.enlaceDeLaNoche())`);
    check("el enlace es el del celular del mundo", /\/v\/[0-9A-Za-z]{8}#/.test(enlace ?? ""), enlace?.replace(/#.*/, ""));
    check("la pantalla no dice ningún nombre de la lista", !(await enLaPagina(sala, (nombres) => nombres.some((n) => document.querySelector(".vp").textContent.includes(n)), NOMBRES)));

    /* -------------------------------------------------------------- dos entran temprano */
    const gana = (abiertas.gana = await ventana("gana")), mira = (abiertas.mira = await ventana("mira"));
    await Promise.all([gana, mira].map((p) => p.send("Page.navigate", { url: alCelular(enlace, p.nombre) })));
    await Promise.all([gana, mira].map((p) => cara(p, "quien", 60_000)));
    await Promise.all([gana, mira].map((p) => esperar(p, "los premios", `document.querySelector(".vv-premios li")`, 30_000)));
    await sleep(700);
    await fotos("01-quien-sos");
    await Promise.all([buscarse(gana, "Inés Roca", "ines"), buscarse(mira, "María Fernanda Gutiérrez", "maria")]);
    check("solo aparece quien coincide", (await gana.eval(`document.querySelectorAll(".jv-soy-op").length`)) === 1);
    await fotos("02-te-encontraste");
    await Promise.all([soyEse(gana, "Inés Roca"), soyEse(mira, "María Fernanda Gutiérrez")]);
    await Promise.all([gana, mira].map((p) => cara(p, "hola")));
    await sleep(2_000);
    await fotos("03-hola");
    for (const p of [gana, mira]) {
      await p.eval(`import("/src/reloj-de-la-ronda.ts").then((m) => void (window.__medido = m.relojComprobado))`);
      // Sin el reloj medido, comparar horas no prueba nada.
      check(`${p.nombre}: midió su reloj`, (await p.waitFor(`window.__medido()`, 45_000)).ok);
    }

    /* -------------------------------------------------------------- el viaje */
    await sala.eval(`document.querySelector(".vp [data-cerrar]").click()`);
    await enLaPagina(sala, async (names, prize) => {
      const [{ resumeFrozen }, { listHash }, q] = await Promise.all([import("/src/ui/freeze.ts"), import("/src/protocol/canonical.ts"), import("/src/protocol/quicknet.ts")]), ahora = Math.floor(Date.now() / 1000);
      resumeFrozen({ names, listHash: q.bytesToHex(listHash(names)), sealedAt: ahora, prize, round: q.targetRound(ahora, 40), numWinners: 3, id: "999999999" });
    }, NOMBRES, PREMIOS);
    // Con la lista sellada el botón de la página está escondido, y lo toca la tecla del mundo.
    await esperar(sala, "la espera en grande", `document.getElementById("btn-espera")?.offsetParent || (document.body.hasAttribute("data-mundo-despues") && document.getElementById("mundo-sigue")?.checkVisibility())`, 15_000);
    await sala.eval(`(document.getElementById("btn-espera").offsetParent ? document.getElementById("btn-espera") : document.getElementById("mundo-sigue")).click()`);
    await Promise.all([gana, mira].map((p) => cara(p, "viaje", 15_000)));
    await sleep(3_500);
    await fotos("04-el-viaje");
    for (const p of [gana, mira]) {
      const mal = await pieConLetraDoble(p);
      check(`${p.nombre}: con la letra al doble, su nombre se lee entero`, mal.length === 0, mal.join(" | "));
    }
    // Pasan varios micros: en el suyo, su ventanilla va marcada.
    const suVentanilla = `[...document.querySelectorAll(".mi-gente[data-yo]")].some((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.left > 0 && r.right < innerWidth; })`;
    const pasa = await mira.waitFor(suVentanilla, 25_000);
    if (pasa.ok) await fotos("04-su-ventanilla");
    check("en el viaje pasa su micro, con su ventanilla marcada", pasa.ok);

    /* -------------------------------------------------------------- tres premios */
    let tarde = null;
    for (const n of [1, 2, 3]) {
      if (n > 1) {
        await esperar(sala, `Siguiente premio (${n})`, `document.querySelector(".sg #btn-again-sin")`, 60_000);
        await sleep(2_500);
        await fotos(`${n === 2 ? "08" : "12"}-lo-que-salio-${n - 1}`);
        if (n === 2) {
          // La persona que sale en el segundo: con la página abierta de nuevo, como quien bloqueó el teléfono y volvió.
          const sale = await sala.eval(`Promise.all([import("/src/state.ts"), import("/src/ui/orden-de-premios.ts")]).then(([s, o]) => s.app.frozen.names[s.app.drawn.winners[o.lugarDelProximoShow(3, 1, s.app.frozen.prize)]])`);
          await enLaPagina(gana, (nombre) => localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ ...JSON.parse(localStorage.getItem("tinkazo.juntos.soy")), nombre })), sale);
          await gana.send("Page.reload");
          await cara(gana, "gano", 40_000);
          await gana.eval(`import("/src/reloj-de-la-ronda.ts").then((m) => void (window.__medido = m.relojComprobado))`);
          check("gana, al volver: midió su reloj", (await gana.waitFor(`window.__medido()`, 45_000)).ok);
          // Un teléfono vibra solo si la persona ya tocó la página.
          for (const type of ["mousePressed", "mouseReleased"]) await gana.send("Input.dispatchMouseEvent", { type, x: 60, y: 200, button: "left", clickCount: 1 });
        }
        for (const p of Object.values(abiertas)) await p.eval(`void (window.__shows.length = 0)`);
        await sala.eval(`document.querySelector("#btn-again-sin").click()`);
      }
      await esperar(sala, `el show ${n}`, `window.__shows.length`);
      if (n === 1) {
        tarde = abiertas.tarde = await ventana("tarde");
        await tarde.send("Page.navigate", { url: alCelular(enlace, "tarde") });
        await esperar(tarde, "Solo quiero mirar", `document.querySelector("[data-mirar]")`, 40_000);
        await tarde.eval(`document.querySelector("[data-mirar]").click()`);
      }
      const suyos = [gana, mira, tarde];
      await Promise.all([gana, mira].map((p) => esperar(p, `el show ${n}`, `window.__shows.length`, 40_000)));
      await sleep(4_000);
      await fotos(`${["05", "09", "13"][n - 1]}-el-juego-${n}`);
      await esperar(sala, `quién ganó el ${n}`, `window.__shows.at(-1)?.corona`, 90_000);
      await Promise.all(suyos.map((p) => esperar(p, `quién ganó el ${n}`, `window.__shows.at(-1)?.corona`, 40_000)));
      await sleep(2_600);
      await fotos(`${["06", "10", "14"][n - 1]}-gano-${n}`);
      const a = await sala.eval(`window.__shows.at(-1)`);
      // Los cuatro corren en la misma compu: lo que se separan sus relojes medidos es error de la medida.
      const relojes = await Promise.all([sala, ...suyos].map((p) => p.eval(`import("/src/reloj-de-la-ronda.ts").then((m) => m.relojComprobado() ? Math.round(m.desfaseDeLaRonda() * 1000) : null)`)));
      console.log(`      relojes, sala y celulares: ${relojes.join(", ")} ms`);
      for (const p of suyos) {
        const b = await p.eval(`window.__shows.at(-1)`), detras = Number(b.arranco) - Number(a.arranco), corona = b.corona - a.corona;
        medidas.push({ premio: n, quien: p.nombre, arranque: detras, corona });
        // El que entró tarde se puso al día: su hora de arranque es la misma, y se ve en marcha.
        check(`premio ${n}, ${p.nombre}: arranca detrás de la sala y a lo sumo ${DETRAS_MAX_MS} ms`, detras >= 0 && detras <= DETRAS_MAX_MS, `${detras} ms`);
        check(`premio ${n}, ${p.nombre}: no ve quién ganó antes que la sala`, corona >= 0, `${corona} ms después`);
        check(`premio ${n}, ${p.nombre}: ve el final de su juego`, !b.sinFinal);
        // Quién ganó este, leído de la sala, y todo lo que este celular dijo mientras corría.
        const quien = await sala.eval(`Promise.all([import("/src/state.ts"), import("/src/ui/orden-de-premios.ts")]).then(([s, o]) => s.app.frozen.names[s.app.drawn.winners[o.lugarRecienVisto(3, ${n}, s.app.frozen.prize)]])`);
        const dijo = await p.eval(`window.__dijo`), relato = await p.eval(`window.__relato`);
        // Quien gana tiene su nombre en el pie desde el principio: eso no se mira. Que le digan que es suyo, sí.
        check(`premio ${n}, ${p.nombre}: nada escrito nombra a quien gana antes del golpe`, !!quien && !dijo.includes(quien) && !/Es tuyo|It's yours/.test(dijo), quien);
        // El relato lo canta en el cuadro en que cruza la meta, uno antes de que se abra la escena: lo que vale es que no sea antes que la sala.
        const [nombre] = (quien ?? "").split(" "), adelanta = relato.filter(({ dice, t }) => t < a.corona && dice.toUpperCase().includes(nombre.toUpperCase()) && /gan[aóo]|\bwon\b|\bwins\b|winner/i.test(dice));
        check(`premio ${n}, ${p.nombre}: el relato no dice que ganó antes que la sala`, adelanta.length === 0, adelanta.slice(0, 2).map((x) => x.dice).join(" | ") || `${relato.length} frases`);
      }
      if (n === 2) {
        check("a quien le tocó, el celular le dice que es suyo", (await texto(gana, ".vv-dice")) !== "", await texto(gana, ".vv-dice"));
        check("y vibra", (await gana.eval(`window.__vibro.length`)) > 0);
        await cara(gana, "gano", 20_000);
        await sleep(1_200);
        await fotos("11-su-fiesta");
      }
    }
    await Promise.all([mira, tarde].map((p) => cara(p, "todos", 40_000)));
    if (await sala.eval(`!!document.getElementById("sg-ver-todos")`)) await sala.eval(`document.getElementById("sg-ver-todos").click()`);
    if ((await gana.eval(`document.getElementById("vivo").dataset.cara`)) !== "todos") await gana.eval(`document.querySelector(".vv-ver-todos")?.click()`);
    await cara(gana, "todos", 20_000);
    await sleep(1_500);
    await fotos("15-todos");
    const deLaSala = await sala.eval(`[...document.querySelectorAll(".sg .pantalla-nombre")].map((x) => x.textContent.trim())`);
    for (const p of [gana, mira, tarde]) {
      const suyo = await p.eval(`[...document.querySelectorAll(".vv-tabla .pantalla-nombre")].map((x) => x.textContent.trim())`);
      check(`${p.nombre} ve lo mismo que la sala`, suyo.length === 3 && JSON.stringify(suyo) === JSON.stringify(deLaSala), suyo.join(", "));
      const cortados = await p.eval(NOMBRES_CORTADOS);
      check(`${p.nombre}: los tres nombres se leen enteros sin tocar nada`, cortados.length === 0, cortados.join(", "));
      // Lo que se toca con todo a la vista contesta, haya entrado como haya entrado.
      await p.eval(`document.querySelector("[data-comprobar]").click()`);
      const abrio = await p.waitFor(`document.querySelector("dialog.cyo[open] .cyo-t")?.textContent && document.querySelector("dialog.cyo .cyo-acc button")`, 60_000);
      await p.screenshot(join(out, `15-comprobar-${p.nombre}.png`));
      check(`${p.nombre}: Comprobar abre su ventana y contesta`, abrio.ok, await texto(p, "dialog.cyo .cyo-t"));
      await p.eval(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
      // El pie lleva el nombre corto y la tabla el completo: si le tocó se sabe por el nombre con el que se buscó.
      const yo = await p.eval(`document.querySelector(".vv-pie b").textContent`), dice = await texto(p, ".vv-suyo");
      const seBusco = await p.eval(`JSON.parse(localStorage.getItem("tinkazo.juntos.soy") ?? "null")?.nombre ?? ""`);
      check(`${p.nombre}: lee lo suyo si se buscó`, leeLoSuyo(seBusco, yo, suyo, dice), dice);
    }

    /* -------------------------------------------------------------- lo que puede salir mal */
    await mira.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await esperar(mira, "el aviso de sin internet", `document.querySelector(".jv-red")?.hidden === false`, 40_000);
    await fotos("16-sin-internet");
    await mira.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await esperar(mira, "que vuelva internet", `document.querySelector(".jv-red")?.hidden === true`, 40_000);
    await sala.eval(`import("/src/juntos/sala.ts").then((m) => m.terminarLaNoche())`);
    await Promise.all([gana, mira, tarde].map((p) => esperar(p, "que la noche terminó", `!document.querySelector(".en-vivo")`, 40_000)));
    await sleep(600);
    await fotos("17-termino");
    // La misma dirección con numeral no vuelve a cargar: se sale y se entra.
    await Promise.all([gana, mira].map((p) => p.send("Page.navigate", { url: "about:blank" })));
    await Promise.all([gana, mira].map((p) => p.send("Page.navigate", { url: alCelular(enlace, p.nombre) })));
    await Promise.all([gana, mira].map((p) => cara(p, "aviso", 40_000)));
    await sleep(700);
    await fotos("18-llego-con-todo-cerrado");
    for (const p of Object.values(abiertas)) {
      // La red se corta a propósito solo en este celular. En los demás, un pedido que falla es una falla.
      const errores = p.exceptions.filter((e) => p.nombre !== "mira" || !/Failed to fetch|NetworkError|net::/.test(e));
      check(`${p.nombre}: sin errores en la página`, errores.length === 0, errores.slice(0, 3).join(" | ").slice(0, 600));
    }
  } catch (e) {
    fallas++;
    console.error(`FALLA ${e.message}`);
    await fotos("99-asi-quedo").catch(() => undefined);
  } finally {
    await juntarLasFotos().catch((e) => console.warn(`no se juntaron las fotos: ${e.message}`));
    writeFileSync(join(out, "medidas.json"), JSON.stringify({ juego, ritmo, tema, medidas, pedidos: servicio.cuenta }, null, 1));
    await chrome.close();
    await vite.close();
    await servicio.cerrar();
  }
  return fallas ? 1 : 0;
}
