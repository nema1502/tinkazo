#!/usr/bin/env node
/**
 * Un evento con su nombre, como una persona (#854): se acepta o se escribe el nombre arriba de la herramienta, se hacen dos sorteos, cada
 * uno con su juego, en modo Prueba, y otra persona abre la dirección en otro navegador y ve los dos. El servicio de enlaces corre acá con
 * su código de verdad (`lib/servicio-enlaces-de-verdad.mjs`). Los que leen Stellar quedan cortados: no se graba nada ni se le pide nada a
 * nadie. El número sale de la fuente pública.
 *
 *   CDP_PORT=9775 node scripts/probar-evento.mjs [--out carpeta] [--vistas celular,compu,chico] [--caras dark-es,light-en] [--solo-mesa] [--premios juntos,uno,solo,logo,logo-uno,logo-juntos,amigo] [--stand] [--con-juego]
 *
 * `--solo-mesa`: solo las capturas de la cinta, de Tu evento y de la foto, sin sortear. `--premios`: con dos premios, que el nombre no quede
 * debajo del QR ni del botón de sonido, ni encima del título, de quien ganó, de su cabeza o del premio que levanta, y que entre un premio y el
 * que sigue no aparezca nada. En `logo-uno`, que con el logo puesto el nombre se lea también con los premios que faltan a un costado. `amigo`:
 * el resultado del Amigo secreto. `--stand`: que en el modo stand nada tape el nombre del juego. `--con-juego`: con el juego entero, sin
 * saltarlo, y quien ganó en su mundo en 3D: ahí la persona se mira en la captura, no se mide. Sale con 1 si algo falla.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "vite";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { cerrarElQueArrancoSolo } from "./lib/evento-con-show.mjs";
import { servicioDeVerdad } from "./lib/servicio-enlaces-de-verdad.mjs";

const args = process.argv.slice(2);
const de = (nombre, si_no) => (args.includes(nombre) ? args[args.indexOf(nombre) + 1] : si_no);
const out = de("--out", "docs/capturas/evento"), vistas = de("--vistas", "celular,compu").split(","), caras = de("--caras", "dark-es,light-en").split(","), soloMesa = args.includes("--solo-mesa"), stand = args.includes("--stand"), conJuego = args.includes("--con-juego"), premios = de("--premios", "").split(",").filter(Boolean);
const VISTAS = { chico: [360, 640, 2], celular: [412, 915, 2], compu: [1366, 768, 1], zoom: [683, 384, 2], acostado: [844, 390, 2], "acostado-chico": [640, 360, 2], "acostado-grande": [932, 430, 2] };
const GENTE = ["Ana Rojas", "Beto Mamani", "Nora Paz", "Carla Suarez", "Diego Flores", "Elena Condori", "Franco Paz", "Gabriela Villca"];
const PUERTO = 4394, BASE = `http://localhost:${PUERTO}`;
mkdirSync(out, { recursive: true });

let fallas = 0;
const check = (que, ok, detalle = "") => {
  if (!ok) fallas++;
  console.log(`${ok ? "OK   " : "FALLA"} ${que}${detalle ? ` (${detalle})` : ""}`);
};

const servicio = await servicioDeVerdad(8798);
Object.assign(process.env, { VITE_MUNDO: "1", VITE_SITIO_NUEVO: "1", VITE_ANOTARSE_NUEVO: "1", VITE_NOMBRES: "1", VITE_INGRESO_PLAN_B: "1", VITE_ENLACES: servicio.url });
const vite = await createServer({ server: { port: PUERTO, strictPort: true, hmr: false }, logLevel: "error" });
await vite.listen();
const puerto = Number(process.env.CDP_PORT || 9775);
// Dos navegadores: el de quien organiza y el de quien abre la dirección, que no comparte nada con él.
const organiza = await launch({ port: puerto, extra: ["--enable-unsafe-swiftshader"], exige3D: false });
const mira = await launch({ port: puerto + 1, extra: ["--enable-unsafe-swiftshader"], exige3D: false });
const CORTADOS = ["soroban", "rpc.ankr.com", "horizon", "friendbot", "lightsail", "p.tinkazo.app", "pm.tinkazo.app", "cuenta.tinkazo.app", "c.tinkazo.app", "pollar"].map((x) => `https://*${x}*`);

async function abrir(chrome, vista) {
  const [ancho, alto, escala] = VISTAS[vista], cel = vista !== "compu", p = await chrome.open("about:blank", { ventana: true });
  await p.send("Network.enable");
  await p.send("Network.setBlockedURLs", { urls: CORTADOS });
  await p.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: escala, mobile: cel });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: "try { sessionStorage.setItem('tinkazo.sin-cuenta', '1'); } catch {}" });
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${anotarLoQueSePinta})()` });
  let paso = "abrir";
  const q = {
    p,
    async hasta(que, expresion, ms = 60_000) {
      paso = que;
      if ((await p.waitFor(expresion, ms)).ok) return;
      await p.screenshot(join(out, `trabado-${vista}.png`)).catch(() => undefined);
      throw new Error(`no llegó: ${paso} (${vista}, ${ms / 1000} s). ${p.exceptions.slice(-3).join(" | ").slice(0, 500)}`);
    },
    async tocar(sel, espera = 700) {
      const como = await enLaPagina(p, (s) => {
        const e = document.querySelector(s);
        if (!e) return "no está";
        if (!e.checkVisibility()) return "no se ve";
        if (e.disabled) return "está apagado";
        e.click();
        return "";
      }, sel);
      if (como) {
        await p.screenshot(join(out, `trabado-${vista}.png`)).catch(() => undefined);
        throw new Error(`no se pudo tocar ${sel}: ${como} (${vista}, después de ${paso})`);
      }
      await sleep(espera);
    },
    /** La foto dice tinkazo.app donde la página dice la dirección de esta máquina: es lo que va a verse publicado. */
    async foto(nombre) {
      await enLaPagina(p, (local) => {
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) if (w.currentNode.data.includes(local)) w.currentNode.data = w.currentNode.data.replaceAll(local, "tinkazo.app");
      }, `localhost:${PUERTO}`);
      await sleep(200);
      await p.screenshot(join(out, `${nombre}.png`));
    },
    texto: (sel) => enLaPagina(p, (s) => document.querySelector(s)?.textContent ?? "", sel),
    /** Lo que se sale, lo que no llega a 44 px, lo que otra cosa tapa y las letras chicas, entre lo que se puede tocar de `dentro`. */
    async revisar(que, dentro) {
      const malos = await enLaPagina(p, (sel) => {
        const malos = document.documentElement.scrollWidth > innerWidth + 1 ? ["la página corre de costado"] : [];
        for (const e of document.querySelectorAll(`${sel} :is(button, input)`)) {
          if (!e.checkVisibility()) continue;
          const r = e.getBoundingClientRect(), quien = (e.textContent || e.id).trim().slice(0, 30);
          if (r.left < -1 || r.right > innerWidth + 1) malos.push(`${quien} se sale`);
          if (r.height < 44 || r.width < 44) malos.push(`${quien} mide ${Math.round(r.width)} x ${Math.round(r.height)}`);
          if (parseFloat(getComputedStyle(e).fontSize) < 16) malos.push(`${quien} tiene letra chica`);
          if (r.top >= 0 && r.bottom <= innerHeight) for (const lado of [0.08, 0.5, 0.92]) {
            const arriba = document.elementFromPoint(r.left + r.width * lado, r.top + r.height / 2);
            // El nombre del juego ocupa todo el ancho y las flechas van sobre sus puntas, a propósito.
            if (arriba && !e.contains(arriba) && !arriba.contains(e) && e.id !== "mundo-juego") malos.push(`${quien} queda tapado por ${arriba.id || arriba.className}`);
          }
        }
        return malos;
      }, dentro);
      check(que, malos.length === 0, malos.slice(0, 5).join(", "));
    },
  };
  return q;
}

/** La cinta, el juego, los premios y la tecla a la vista a la vez, sin bajar. */
const loQueNoEntra = (q) =>
  enLaPagina(q.p, () => ["#evento-cinta", "#mundo-juego", "#mundo-cambiar-juego", "#mundo-repisa", "#btn-freeze"].filter((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect();
    return !r || !r.height || r.top < 0 || r.bottom > innerHeight + 1;
  }));

/** Cuánto de la gente queda a la vista arriba de la nota de la tecla, en px. Con menos de 48 se ven solo las cabezas. */
const loQueSeVeDeLaGente = (q) =>
  enLaPagina(q.p, () => {
    const publico = document.querySelector(".mu-publico"), { top, bottom, left, width } = publico.querySelector(".mu-grupo").getBoundingClientRect();
    let y = Math.ceil(top);
    // Hasta donde lo primero que hay en ese punto es la gente, o la escena donde está parada.
    for (; y < Math.min(bottom, innerHeight); y++) {
      const arriba = document.elementFromPoint(left + width / 2, y);
      if (arriba && !publico.contains(arriba) && !arriba.contains(publico)) break;
    }
    return Math.round(y - top);
  });

/** Hasta que se ve quién ganó. Si la espera no está abierta, el juego lo abre la tecla cuando ya está el número. */
const verQuienGano = (q, cual, ms) =>
  q.hasta(`quien ganó ${cual}`, `(() => {
    const b = document.getElementById("mundo-sigue");
    if (!document.querySelector(".sg, .espera") && b && !b.disabled && /Ver el juego|See the game|Watch the game|Ver los enlaces|links/.test(b.textContent)) b.click();
    return document.querySelector(".sg.sg-lista");
  })()`, ms);

async function recorrer(vista, cara) {
  const [tema, lang] = cara.split("-"), es = lang === "es", pre = `${vista}-${cara}`, q = await abrir(organiza, vista);
  await q.p.send("Page.navigate", { url: `${BASE}/?mundo=1&instant=1&lead=25&lang=${lang}&theme=${tema}#sortear` });
  await q.hasta("la herramienta", "document.body?.hasAttribute('data-mundo-vivo') && document.getElementById('evento-cinta')");
  // Cada recorrido empieza de cero: el navegador es el mismo y se acuerda del evento de antes.
  await q.p.eval("localStorage.clear(); location.reload()");
  await sleep(1000);
  await q.hasta("la herramienta, de cero", "document.body?.hasAttribute('data-mundo-vivo') && document.getElementById('evento-usar')");
  await enLaPagina(q.p, async (lista) => (await import("/src/ui/participants.ts")).setList(lista), GENTE.join("\n"));
  await q.tocar("#mundo-premio-mas");
  await enLaPagina(q.p, (dice) => { const e = document.getElementById("mundo-premio-nombre"); e.value = dice; e.form.requestSubmit(); }, es ? "Termo" : "Mug");
  await sleep(500);
  if (soloMesa) await enLaPagina(q.p, (dice) => { const e = document.getElementById("mundo-premio-nombre"); e.value = dice; e.form.requestSubmit(); }, es ? "Polera" : "Shirt");
  await sleep(500);
  await q.tocar("dialog[open] .mu-cerrar", 1800);
  await q.foto(`${pre}-1-sugerido`);
  let mal = await loQueNoEntra(q);
  if (vista !== "zoom") check(`${pre}: el nombre, el juego, los premios y la tecla entran juntos`, mal.length === 0, mal.join(", "));
  await q.revisar(`${pre}: la mesa se puede tocar toda`, ".mu-escena");
  await q.tocar("#evento-cinta");
  await q.foto(`${pre}-2-escribir`);
  await q.revisar(`${pre}: escribir el nombre`, "#mundo-evento");
  // Cada recorrido con su nombre: las direcciones son de todos.
  const nombre = es ? `Feria de ${vista}` : `Fair of ${vista}`;
  await enLaPagina(q.p, (dice) => { const e = document.getElementById("evento-nombre"); e.value = dice; e.dispatchEvent(new Event("input", { bubbles: true })); e.form.requestSubmit(); }, nombre);
  await q.hasta("la dirección", "document.querySelector('#mundo-evento .nom-placa') && document.querySelector('#mundo-evento .ea-qr')?.src");
  await sleep(700);
  const dir = await q.texto("#mundo-evento .nom-dir b");
  check(`${pre}: nace su dirección`, dir === nombre.toLowerCase().replaceAll(" ", "-"), dir);
  await q.foto(`${pre}-3-tu-evento`);
  await q.revisar(`${pre}: Tu evento`, "#mundo-evento");
  await q.tocar("#mundo-evento .mu-cerrar", 1500);
  await q.foto(`${pre}-4-con-nombre`);
  mal = await loQueNoEntra(q);
  if (vista !== "zoom") check(`${pre}: con el nombre puesto entra todo`, mal.length === 0, mal.join(", "));
  if (vista.startsWith("acostado")) await nadaTapaElJuego(q, pre);
  const gente = await loQueSeVeDeLaGente(q);
  // Acostado, la gente está más abajo que la tecla: se la ve al bajar.
  if (vista !== "zoom" && !vista.startsWith("acostado")) check(`${pre}: la nota no tapa a la gente`, gente >= 48, `${gente} px a la vista`);
  if (soloMesa) {
    // Las fotos, con un nombre largo arriba y con un logo abajo.
    for (const cual of ["mandar", "historia"]) {
    const foto = await enLaPagina(q.p, async (lang, gente, evento, cual) => {
      const [c, f] = await Promise.all([import("/src/ui/compartir.ts"), import("/src/ui/foto.ts")]), lienzo = document.createElement("canvas");
      lienzo.width = lienzo.height = 240;
      const x = lienzo.getContext("2d");
      x.fillStyle = "#0a7d5a";
      x.fillRect(0, 0, 240, 240);
      const d = c.fotoDeSorteo(lang, { enlace: "", ganadores: [gente[2]], total: gente.length, premio: lang === "es" ? "Termo" : "Mug", fecha: 1_798_000_000, red: "testnet", gente, evento, logo: { t: "image/png", b: lienzo.toDataURL("image/png").split(",")[1] } });
      const b = await (cual === "mandar" ? f.fotoParaMandar(d, "https://tinkazo.app/feria") : f.fotoParaHistoria(d));
      return b && new Promise((r) => { const l = new FileReader(); l.onload = () => r(String(l.result).split(",")[1]); l.readAsDataURL(b); });
    }, lang, GENTE, es ? "Feria de ciencias del colegio San Martin" : "Science fair at San Martin school", cual);
    check(`${pre}: la foto para ${cual} sale con el nombre del evento`, !!foto);
    if (foto) writeFileSync(join(out, `${pre}-foto-${cual}.png`), Buffer.from(foto, "base64"));
    }
    return q.p.send("Page.close").catch(() => undefined);
  }

  /* Alguien entra antes del primer sorteo. */
  const otra = await abrir(mira, vista);
  await otra.p.send("Page.navigate", { url: `${BASE}/${dir}?lang=${lang}&theme=${tema}` });
  await otra.hasta("la página del evento, sin sorteos", "location.pathname === '/evento.html' && document.getElementById('ev-mirar')");
  await sleep(600);
  await otra.foto(`${pre}-5-pagina-vacia`);
  check(`${pre}: antes del primer sorteo la página no dice que hay un error`, !(await otra.p.eval("document.getElementById('ev-veredicto').classList.contains('bad')")));

  /* Dos sorteos, cada uno con su juego. */
  const juegos = [await q.texto("#mundo-juego")];
  await q.tocar("#btn-freeze");
  await q.hasta("la lista sellada", "document.body.hasAttribute('data-mundo-despues')");
  await sleep(1200);
  if (!(await q.p.eval("!!document.querySelector('.espera')"))) await q.tocar("#mundo-sigue");
  await q.hasta("la espera", "document.querySelector('.espera')");
  await sleep(1500);
  check(`${pre}: el nombre se lee en la espera`, (await q.texto(".espera-evento")) === nombre);
  await q.foto(`${pre}-6-espera`);
  await verQuienGano(q, "el primero");
  await sleep(2200);
  await q.foto(`${pre}-7-gano`);
  const arriba = await enLaPagina(q.p, () => getComputedStyle(document.querySelector(".sg.sg-lista"), "::after").content);
  check(`${pre}: el nombre se lee con quien ganó`, arriba === JSON.stringify(nombre), arriba);
  await q.tocar(".sg-x", 1500);
  await q.foto(`${pre}-8-despues`);
  await q.revisar(`${pre}: después de quien ganó`, ".mu-escena");
  await q.tocar("#mundo-sigue", 1500);
  await q.hasta("la mesa del segundo", "!document.body.hasAttribute('data-mundo-despues')");
  if (!(await q.p.eval("!!document.querySelector('#mundo-repisa .mu-premio .mu-n')"))) await sleep(800);
  await q.tocar("#mundo-cambiar-juego", 900);
  // El que sale solo ya pudo cambiar: se elige uno que no sea el del primero.
  const otro = await enLaPagina(q.p, (usado) => [...document.querySelectorAll("#mundo-juegos .mu-carta:not([aria-disabled])")].find((b) => b.querySelector("b")?.textContent !== usado)?.dataset.juego, juegos[0]);
  await q.tocar(`#mundo-juegos .mu-carta[data-juego="${otro}"]`, 1200);
  await enLaPagina(q.p, () => document.querySelector("dialog[open] .mu-cerrar")?.click());
  await sleep(900);
  juegos.push(await q.texto("#mundo-juego"));
  check(`${pre}: el segundo va con otro juego`, juegos[0] !== juegos[1], juegos.join(" y "));
  await q.tocar("#btn-freeze");
  await q.hasta("la segunda lista sellada", "document.body.hasAttribute('data-mundo-despues')");
  await verQuienGano(q, "el segundo");
  await sleep(1800);
  await q.tocar(".sg-x", 1200);
  await q.hasta("los dos sorteos en su página", "JSON.parse(localStorage.getItem('tinkazo.evento-de-ahora.testnet') ?? '{}').ahora?.falta === undefined && JSON.parse(localStorage.getItem('tinkazo.eventos.testnet') ?? '[]').at(-1)?.sorteos.length === 2");
  await q.tocar("#evento-cinta");
  await q.foto(`${pre}-9-dos-sorteos`);

  /* Y quien estaba mirando toca Volver a mirar. */
  await otra.tocar("#ev-mirar", 1500);
  await otra.hasta("los dos sorteos, desde otro navegador", "document.querySelectorAll('#ev-lista > *').length === 2");
  // No vio ninguno: el show del primero arranca solo y tapa la página. Se lo cierra para mirar lo de atrás.
  const conSuShow = await cerrarElQueArrancoSolo(otra.p);
  check(`${pre}: a quien abre la página le arranca el show`, conSuShow === "", conSuShow);
  await sleep(2500);
  await otra.foto(`${pre}-10-pagina-con-dos`);
  await otra.p.eval("document.querySelector('.ev-cabeza').scrollIntoView()");
  await sleep(900);
  await otra.foto(`${pre}-11-pagina-lista`);
  check(`${pre}: la página sigue en su idioma`, (await otra.p.eval("document.documentElement.lang")) === lang);
  check(`${pre}: la página dice cómo se llama`, (await otra.texto("#ev-titulo")) === nombre);
  await q.p.send("Page.close").catch(() => undefined);
  await otra.p.send("Page.close").catch(() => undefined);
}

/**
 * Corre en la página: anota cada imagen que se pinta en el lienzo de quien ganó, desde el último fondo. La persona y su premio no son elementos
 * de la página, así que es la única manera de saber dónde quedaron de verdad.
 */
function anotarLoQueSePinta() {
  const { drawImage, fillRect } = CanvasRenderingContext2D.prototype, suyo = (c) => c.canvas instanceof HTMLCanvasElement && c.canvas.classList.contains("sg-lienzo");
  window.loPintado = [];
  CanvasRenderingContext2D.prototype.fillRect = function (...n) {
    if (suyo(this) && n[0] === 0 && n[1] === 0 && Math.abs(n[2] - innerWidth) < 1) window.loPintado = [];
    return fillRect.apply(this, n);
  };
  CanvasRenderingContext2D.prototype.drawImage = function (img, ...n) {
    if (suyo(this)) {
      const [sx, sy, sw, sh, x, y, w, h] = n.length === 8 ? n : [0, 0, img.width, img.height, ...n], m = this.getTransform(), k = this.canvas.width / innerWidth;
      // Lo que se ve de la imagen, sin lo transparente de alrededor.
      const chico = document.createElement("canvas"), c = chico.getContext("2d", { willReadFrequently: true });
      chico.width = chico.height = 96;
      drawImage.call(c, img, sx, sy, sw, sh, 0, 0, 96, 96);
      const { data } = c.getImageData(0, 0, 96, 96);
      let [izq, arr, der, aba] = [96, 96, 0, 0];
      for (let i = 0; i < 96 * 96; i++) if (data[i * 4 + 3] > 90) [izq, arr, der, aba] = [Math.min(izq, i % 96), Math.min(arr, Math.floor(i / 96)), Math.max(der, (i % 96) + 1), Math.max(aba, Math.floor(i / 96) + 1)];
      const a = m.transformPoint({ x: x + (w * izq) / 96, y: y + (h * arr) / 96 }), b = m.transformPoint({ x: x + (w * der) / 96, y: y + (h * aba) / 96 });
      if (der) window.loPintado.push({ left: a.x / k, top: a.y / k, right: b.x / k, bottom: b.y / k, cuadrada: img.width === img.height && (img.width === 384 || img.width === 768) });
    }
    return drawImage.call(this, img, ...n);
  };
}

/** Quien ganó, con su gorro, y el premio que levanta, como quedaron pintados: los que van en el medio, arriba de la placa. El premio se pinta último, y su lienzo es cuadrado. */
const quienGanoYSuPremio = (q) =>
  enLaPagina(q.p, () => {
    const placa = (document.querySelector(".sg-lienzo")?.dataset.cartel ?? "").split(",").map(Number)[1] / (document.querySelector(".sg-lienzo").width / innerWidth);
    return window.loPintado.filter((r) => r.top < placa - 20 && (r.cuadrada || Math.abs((r.left + r.right) / 2 - innerWidth / 2) < innerWidth * 0.16)).map((r, i, todos) => ({ ...r, que: i && i === todos.length - 1 ? "el premio" : "la persona" }));
  });

/** Lo que tapa el nombre del juego, arriba de todo, en cada uno de los juegos. */
async function nadaTapaElJuego(q, pre) {
  const mal = [], vistos = new Set();
  for (let i = 0; i < 7; i++) {
    const [juego, que] = await enLaPagina(q.p, () => {
      const letras = document.querySelector("#mundo-juego .mu-letras"), texto = document.createRange(), que = [];
      texto.selectNodeContents(letras);
      const n = texto.getBoundingClientRect();
      for (const b of document.querySelectorAll(".mu-nivel .mu-flecha, .mu-abajo > *")) {
        const r = b.getBoundingClientRect();
        if (b.checkVisibility() && r.width && r.left < n.right - 1 && r.right > n.left + 1 && r.top < n.bottom - 1 && r.bottom > n.top + 1) que.push(`${b.id} desde ${Math.round(r.left)}, el nombre de ${Math.round(n.left)} a ${Math.round(n.right)}`);
      }
      return [letras.textContent, que];
    });
    vistos.add(juego);
    mal.push(...que.map((x) => `${juego}: ${x}`));
    await q.tocar("#mundo-juego-despues", 1100);
  }
  check(`${pre}: nada tapa el nombre del juego`, mal.length === 0 && vistos.size > 2, mal.slice(0, 4).join(", ") || `${vistos.size} juegos`);
}

/** El modo stand, con el QR para anotarse a la vista: acostado, el nombre del juego tiene solo la columna de al lado. */
async function enElStand(vista, cara) {
  const [tema, lang] = cara.split("-"), pre = `${vista}-${cara}-stand`, q = await abrir(organiza, vista);
  await q.p.send("Page.navigate", { url: `${BASE}/?stand&red=prueba&mundo=1&lang=${lang}&theme=${tema}` });
  await q.hasta("el stand", "document.body?.dataset.stand === '1' && document.body.hasAttribute('data-mundo-vivo') && document.querySelector('.mu-cartel')");
  // La sala no contesta acá: el cartel se muestra igual, que es lo que le saca el lugar al nombre.
  await enLaPagina(q.p, () => document.querySelector(".mu-cartel").removeAttribute("hidden"));
  await sleep(1500);
  await q.foto(`${pre}`);
  await nadaTapaElJuego(q, pre);
  await q.p.send("Page.close").catch(() => undefined);
}

/** Con qué se pisa el nombre en la pantalla de quien ganó. */
const loQueElNombrePisa = (q, pintado) =>
  enLaPagina(q.p, (pintado) => {
    const sg = document.querySelector(".sg.sg-lista"), s = getComputedStyle(sg, "::after"), px = (k) => parseFloat(s[k]) || 0;
    // Con border-box la medida ya trae el relleno adentro.
    const suma = s.boxSizing === "border-box" ? 0 : 1, ancho = px("width") + suma * (px("paddingLeft") + px("paddingRight")), corre = s.transform === "none" ? 0 : ancho / 2;
    const izq = px("left") + px("marginLeft") - corre, n = { izq, der: izq + ancho, arr: px("top"), aba: px("top") + px("height") + suma * (px("paddingTop") + px("paddingBottom")) };
    const mal = n.izq < 0 || n.der > innerWidth || ancho < 60 ? [`queda de ${Math.round(n.izq)} a ${Math.round(n.der)}`] : [];
    for (const que of [".sg-qr", ".sg-x", "#st-sound", ".sg-titulo", ".sg-logo", ".sg-fila"]) for (const e of sg.querySelectorAll(que)) {
      if (!e.checkVisibility()) continue;
      // Del título, las letras: su caja lleva el lugar del QR.
      const texto = document.createRange();
      texto.selectNodeContents(e);
      for (const r of que === ".sg-titulo" ? texto.getClientRects() : [e.getBoundingClientRect()]) if (r.width && r.left < n.der - 1 && r.right > n.izq + 1 && r.top < n.aba - 1 && r.bottom > n.arr + 1) mal.push(`${que} de ${Math.round(r.left)} a ${Math.round(r.right)} y ${Math.round(r.top)} a ${Math.round(r.bottom)}, el nombre de ${Math.round(n.izq)} a ${Math.round(n.der)} y ${Math.round(n.arr)} a ${Math.round(n.aba)}`);
    }
    for (const r of pintado) if (r.left < n.der && r.right > n.izq && r.top < n.aba && r.bottom > n.arr) mal.push(`${r.que} desde ${Math.round(r.top)}, el nombre hasta ${Math.round(n.aba)}`);
    return [...new Set(mal)];
  }, pintado);

async function conPremios(vista, cara, modo) {
  const [tema, lang] = cara.split("-"), es = lang === "es", pre = `${vista}-${cara}-${modo}`, q = await abrir(organiza, vista), nombre = es ? "Feria de ciencias del colegio San Martin" : "Science fair at San Martin school";
  await q.p.send("Page.navigate", { url: `${BASE}/?mundo=1${conJuego ? "" : "&instant=1"}${modo === "amigo" ? "&modo=amigo" : ""}&lead=25&lang=${lang}&theme=${tema}#sortear` });
  await q.hasta("la herramienta", "document.body?.hasAttribute('data-mundo-vivo') && document.getElementById('evento-cinta')");
  await q.p.eval("localStorage.clear(); sessionStorage.removeItem('tinkazo.juego-por-premio'); location.reload()");
  await sleep(1000);
  await q.hasta("la herramienta, de cero", "document.body?.hasAttribute('data-mundo-vivo') && document.getElementById('evento-usar')");
  if (modo.startsWith("logo")) {
    const puesto = await enLaPagina(q.p, async () => {
      // El logo es de una empresa: va con su marca puesta.
      const [l, g, m, a] = await Promise.all([import("/src/logo.ts"), import("/src/logo-guardado.ts"), import("/src/marca-de-empresa/marca.ts"), import("/src/marca-de-empresa/activa.ts")]), c = document.createElement("canvas");
      c.width = 360;
      c.height = 120;
      const x = c.getContext("2d");
      x.fillStyle = "#0a7d5a";
      x.fillRect(0, 0, 360, 120);
      const leido = l.validarLogo({ t: "image/png", b: c.toDataURL("image/png").split(",")[1] });
      return leido ? m.guardarMarca({ nombre: "Nora", logo: leido.logo }) && a.sortearConMiMarca() && g.logoActual() !== null : "no vale";
    });
    check(`${pre}: el logo queda puesto`, puesto === true, String(puesto));
  }
  await enLaPagina(q.p, async (lista) => (await import("/src/ui/participants.ts")).setList(lista), GENTE.join("\n"));
  if (modo !== "amigo") {
    await q.tocar("#mundo-premio-mas");
    for (const premio of ["solo", "logo"].includes(modo) ? ["Termo"] : modo === "logo-uno" ? ["Termo", "Polera", "Libro", "Mochila"] : ["Termo", "Polera"]) {
      await enLaPagina(q.p, (dice) => { const e = document.getElementById("mundo-premio-nombre"); e.value = dice; e.form.requestSubmit(); }, premio);
      await sleep(500);
    }
    await q.tocar("dialog[open] .mu-cerrar", 1500);
  }
  if (!["solo", "logo", "amigo"].includes(modo)) await q.tocar(`#mundo-salen [data-modo="${modo.endsWith("juntos") ? "juntos" : "deAUno"}"]`);
  const conNombre = modo !== "uno";
  if (conNombre) {
    // En el Amigo secreto, el nombre que ya viene puesto: ese tiene que entrar siempre.
    await enLaPagina(q.p, async (dice, lang) => { const j = await import("/src/evento-ahora/juntar.ts"); j.empezar(dice || j.sugerir(lang)); }, modo === "amigo" ? "" : `${nombre} ${vista} ${tema} ${modo}`.slice(0, 60), lang);
    await sleep(500);
  }
  await q.tocar("#btn-freeze");
  await q.hasta("la lista sellada", "document.body.hasAttribute('data-mundo-despues')");
  await verQuienGano(q, modo, conJuego ? 300_000 : 60_000);
  await sleep(3500);
  await q.foto(`${pre}-gano`);
  if (conNombre) {
    const deUna = !conJuego && !modo.endsWith("juntos") && modo !== "amigo", pintado = deUna ? await quienGanoYSuPremio(q) : [], pisa = await loQueElNombrePisa(q, pintado);
    if (deUna) check(`${pre}: se midió a quien ganó y al premio que levanta`, new Set(pintado.map((r) => r.que)).size === 2, pintado.map((r) => `${r.que} de ${Math.round(r.top)} a ${Math.round(r.bottom)}`).join(", "));
    if (modo === "amigo") {
      const [ancho, texto] = await enLaPagina(q.p, () => {
        const s = getComputedStyle(document.querySelector(".sg.sg-lista"), "::after"), c = document.createElement("canvas").getContext("2d");
        c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        return [parseFloat(s.width) - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), c.measureText(JSON.parse(s.content)).width];
      });
      check(`${pre}: el nombre que viene puesto se lee entero`, texto > 60 && ancho >= texto - 1, `${Math.round(texto)} px en ${Math.round(ancho)}`);
    }
    check(`${pre}: el botón del sonido está con quien ganó`, await q.p.eval("!!document.querySelector('.sg.sg-lista > #st-sound')?.checkVisibility()"));
    if (modo.startsWith("logo")) {
      const mide = await enLaPagina(q.p, () => [parseFloat(getComputedStyle(document.querySelector(".sg.sg-lista"), "::after").width), document.querySelectorAll(".sg.sg-lista > .sg-fila").length]);
      // Es un nombre largo: usa todo el ancho, menos el de los dibujos de lo que falta. Con todos juntos, o acostado, va entre lo de los costados.
      check(`${pre}: con el logo puesto el nombre se lee`, mide[0] >= (modo.endsWith("juntos") ? 150 : vista === "acostado-chico" ? 180 : mide[1] || vista.startsWith("acostado") ? 200 : 300), `${Math.round(mide[0])} px, ${mide[1] ? "con" : "sin"} los premios que faltan al costado`);
    }
    check(`${pre}: el nombre tiene su lugar con quien ganó`, pisa.length === 0, pisa.join(", "));
  } else {
    await q.tocar(".sg-x", 1500);
    await q.foto(`${pre}-entre-premios`);
    const hay = await enLaPagina(q.p, () => [document.querySelectorAll(".ea-lugar > *").length, document.getElementById("mundo-sigue")?.textContent]);
    check(`${pre}: entre un premio y el que sigue no se ofrece nada`, hay[0] === 0, String(hay[1]));
    check(`${pre}: entre un premio y el que sigue se ve Cambiar juego`, await q.p.eval("document.getElementById('mundo-cambiar-juego').checkVisibility()"));
    await q.revisar(`${pre}: entre premios se puede tocar todo`, ".mu-escena");
    await q.tocar("#mundo-sigue", 1500);
    await q.hasta("el segundo premio", "document.querySelector('.sg.sg-lista')");
    await sleep(2500);
    await q.tocar(".sg-x", 1500);
    await q.foto(`${pre}-todos-vistos`);
    check(`${pre}: con todos vistos se le puede poner el nombre`, await q.p.eval("!!document.getElementById('evento-usar')"));
    // En un celular chico acostado no entra Usar: la misma ventana se abre con el nombre.
    await q.tocar(await q.p.eval("document.getElementById('evento-usar').checkVisibility()") ? "#evento-usar" : "#evento-cinta");
    await q.foto(`${pre}-usar`);
    check(`${pre}: antes del toque dice quién la puede ver`, /adivine|guesses/.test(await q.texto("#mundo-evento")) && !(await q.p.eval("localStorage.getItem('tinkazo.evento-de-ahora.testnet')")));
    await q.tocar("#evento-usar-este");
    await q.hasta("la dirección, con el sorteo que se veía", "JSON.parse(localStorage.getItem('tinkazo.evento-de-ahora.testnet') ?? '{}').ahora?.dir && JSON.parse(localStorage.getItem('tinkazo.eventos.testnet') ?? '[]').at(-1)?.sorteos.length === 1");
    await sleep(900);
    await q.foto(`${pre}-puesto`);
    await q.revisar(`${pre}: Tu evento`, "#mundo-evento");
    await q.tocar("#evento-sacar", 500);
    await q.foto(`${pre}-sacar`);
    await q.tocar("#evento-sacar", 500);
    await q.hasta("sin dirección", "document.querySelectorAll('#mundo-evento .mu-tecla').length === 1 && !document.querySelector('#mundo-evento .ea-qr')");
    await q.foto(`${pre}-sin-direccion`);
  }
  await q.p.send("Page.close").catch(() => undefined);
}

try {
  for (const vista of vistas) for (const cara of caras) {
    try {
      if (stand) await enElStand(vista, cara);
      else if (premios.length) for (const modo of premios) await conPremios(vista, cara, modo);
      else await recorrer(vista, cara);
    } catch (e) {
      check(`${vista}-${cara}`, false, e instanceof Error ? e.message : String(e));
    }
  }
} finally {
  await organiza.close();
  await mira.close();
  await vite.close();
  await servicio.cerrar?.();
}
console.log(fallas ? `${fallas} fallas` : "todo bien");
process.exit(fallas ? 1 : 0);
