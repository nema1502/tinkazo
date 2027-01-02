#!/usr/bin/env node
/**
 * Todo se lee y cada botón contesta al primer toque, medido en un navegador de verdad: lo que las pruebas de las hojas no pueden saber es
 * cuánto mide cada cosa.
 *
 *   toque     En el en vivo, al ponerle dirección al enlace, Usar este nombre no se mueve debajo del dedo y anda al primer toque, también con
 *             el zoom y con la letra al doble.
 *   encima    Con la dirección puesta nada se encima, el QR se puede escanear y siguen a la vista el premio, la gente y cuántos son, en
 *             celulares de varios tamaños, con un premio y con seis.
 *   listo     El botón de Comprobar yo es el mismo en el en vivo y en la campaña: quieto, con el mouse encima y apretado.
 *   lista     En la lista sellada del comprobante, un nombre largo lleva sus renglones juntos y los cortos miden lo de siempre.
 *   titulos   Con la letra al doble ningún título se sale de la pantalla.
 *
 *   node scripts/probar-se-toca.mjs [--solo toque,encima] [--out carpeta]
 *
 * Levanta el sitio con la cara nueva y el servicio de enlaces con su código de verdad, en esta máquina: no le pide nada a nadie. Va sin
 * animaciones, así lo que se mide está quieto. Sale con 1 si algo falla.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "vite";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { servicioDeVerdad } from "./lib/servicio-enlaces-de-verdad.mjs";

const args = process.argv.slice(2);
const opcion = (k) => (args.includes(`--${k}`) ? (args[args.indexOf(`--${k}`) + 1] ?? "") : "");
const out = opcion("out"), solo = opcion("solo").split(",").filter(Boolean);
const va = (parte) => solo.length === 0 || solo.includes(parte);
if (out) mkdirSync(out, { recursive: true });
/** Lo más que se espera cualquier cosa. */
const TOPE_MS = 60_000;

let fallas = 0;
const check = (que, ok, detalle = "") => {
  if (!ok) fallas++;
  console.log(`${ok ? "OK   " : "FALLA"} ${que}${detalle ? ` (${detalle})` : ""}`);
};

const PUERTO = Number(process.env.PUERTO || 4396), base = `http://localhost:${PUERTO}`;
const servicio = await servicioDeVerdad(PUERTO + 1);
Object.assign(process.env, { VITE_MUNDO: "1", VITE_SITIO_NUEVO: "1", VITE_ANOTARSE_NUEVO: "1", VITE_NOMBRES: "1", VITE_ENLACES: servicio.url });
const vite = await createServer({ server: { port: PUERTO, strictPort: true, hmr: false }, logLevel: "error" });
await vite.listen();
const chrome = await launch({ port: Number(process.env.CDP_PORT || 9866), exige3D: false });

const medida = (p, ancho, alto) => p.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: 1, mobile: ancho < 700, screenWidth: ancho, screenHeight: alto });
async function ventana(ancho, alto) {
  const p = await chrome.open("about:blank", { ventana: true });
  await p.send("Network.enable");
  await p.send("Network.setBlockedURLs", { urls: ["https://*"] });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await medida(p, ancho, alto);
  return p;
}
/** Espera a que `fn` conteste algo que valga, y lo devuelve. Con el tope cumplido dice qué faltó. */
async function esperar(p, que, fn, ...datos) {
  const hasta = Date.now() + TOPE_MS;
  for (;;) {
    // Mientras navega, la página no contesta.
    const r = await enLaPagina(p, fn, ...datos).catch(() => null);
    if (r) return r;
    if (Date.now() > hasta) {
      if (out) await p.screenshot(join(out, "trabado.png")).catch(() => undefined);
      throw new Error(`no llegó: ${que}. ${p.exceptions.slice(-2).join(" | ").slice(0, 400)}`);
    }
    await sleep(100);
  }
}
/** Lo que mide la página cuando ya no cambia: lo mismo cinco veces seguidas. */
async function quieto(p, fn, ...datos) {
  const hasta = Date.now() + TOPE_MS;
  let antes = "", iguales = 0, r;
  while (iguales < 5 && Date.now() < hasta) {
    r = await enLaPagina(p, fn, ...datos);
    const ahora = JSON.stringify(r);
    iguales = ahora === antes ? iguales + 1 : 0;
    antes = ahora;
    await sleep(80);
  }
  return r;
}
/** La foto sale cuando la página ya no cambia: dos iguales seguidas. Sin carpeta no se saca ninguna. */
async function foto(p, nombre, entera = false) {
  if (!out) return;
  await enLaPagina(p, () => document.fonts.ready.then(() => true));
  let antes = "", data = "";
  for (let i = 0; i < 20 && (i === 0 || data !== antes); i++) {
    antes = data;
    await sleep(250);
    ({ data } = await p.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: entera, ...(entera ? { clip: { x: 0, y: 0, scale: 1, ...(await enLaPagina(p, () => ({ width: innerWidth, height: document.documentElement.scrollHeight }))) } } : {}) }));
  }
  writeFileSync(join(out, `${nombre}.png`), Buffer.from(data, "base64"));
}
const mouse = (p, type, { x, y }) => p.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
/** Dónde está algo ahora mismo, sin lo que se hunde al apretarlo, y su centro. */
const lugar = (p, sel) =>
  enLaPagina(p, (s) => {
    const e = document.querySelector(s), r = e?.getBoundingClientRect(), hundido = e ? new DOMMatrix(getComputedStyle(e).transform).f : 0;
    return r ? { arriba: Math.round((r.top - hundido) * 10) / 10, izquierda: Math.round(r.left * 10) / 10, x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  }, sel);

/* ------------------------------------------------------------------ el en vivo, con su dirección */
const GENTE = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Inés Roca", "Juan Choque", "Nora Vargas", "Luis Tapia"];
const PREMIOS = ["Bici", "Termo", "Mochila", "Parlante", "Libro", "Polera"];
const USAR = ".vp [data-nom-usar]";

async function abrirElEnVivo(p) {
  await p.send("Page.navigate", { url: `${base}/?lang=es&theme=light#sortear` });
  await esperar(p, "la herramienta", () => document.body?.dataset.vista === "app" && document.body.hasAttribute("data-mundo-vivo") && !!document.getElementById("btn-invitar"));
  await enLaPagina(p, async (lista) => (await import("/src/ui/participants.ts")).setList(lista), GENTE.join("\n"));
  await esperar(p, "el botón de invitar", () => !document.getElementById("btn-invitar").hidden);
  await enLaPagina(p, () => document.getElementById("btn-invitar").click());
  await esperar(p, "el QR y el botón del nombre", () => document.querySelector(".vp .vp-qr img")?.hidden === false && !!document.querySelector(".vp [data-nom-poner]"));
}
/** Escribe el nombre y aprieta Usar este nombre con el campo todavía en foco, como una persona. Dice si el botón se corrió y si anduvo. */
async function ponerElNombre(p, nombre, letraAlDoble = false) {
  await enLaPagina(p, () => document.querySelector(".vp :is([data-nom-poner], [data-nom-cambiar])").click());
  await esperar(p, "el campo del nombre", () => document.activeElement?.matches(".vp .nom input"));
  if (letraAlDoble) await enLaPagina(p, () => {
    const todos = [...document.querySelectorAll(".vp .nom, .vp .nom *")].map((e) => [e, parseFloat(getComputedStyle(e).fontSize)]);
    for (const [e, px] of todos) e.style.setProperty("font-size", `${px * 2}px`, "important");
  });
  // Si está libre se pregunta al abrir: que eso termine antes de escribir.
  await quieto(p, () => document.querySelector(".vp .nom-estado").textContent);
  await enLaPagina(p, () => document.activeElement.select());
  await p.send("Input.insertText", { text: nombre });
  await quieto(p, (s) => document.querySelector(s).getBoundingClientRect().top, USAR);
  await enLaPagina(p, (s) => document.querySelector(s).scrollIntoView({ block: "nearest" }), USAR);
  const antes = await lugar(p, USAR);
  await mouse(p, "mouseMoved", antes);
  await mouse(p, "mousePressed", antes);
  // Lo que tarda un dedo en soltar. Lo que mueve al botón pasa apenas el campo pierde el foco.
  await sleep(120);
  const apretado = await lugar(p, USAR);
  await mouse(p, "mouseReleased", antes);
  const hasta = Date.now() + 15_000;
  let puesto = false;
  while (!puesto && Date.now() < hasta) {
    puesto = await enLaPagina(p, () => document.querySelector(".vp .nom")?.dataset.paso === "puesto");
    if (!puesto) await sleep(100);
  }
  return { antes, apretado, puesto };
}
/** Lo que se lee y lo que se toca en la pantalla grande, con sus cajas, y quién cae encima de quién. */
const LO_QUE_SE_ENCIMA = () => {
  const cosas = { titulo: ".vp h2", premios: ".vp-premios", qr: ".vp-codigo", lema: ".vp-lema", placa: ".vp .nom-placa", lapiz: ".vp [data-nom-cambiar]", entraron: ".vp .nom-cuantos", estado: ".vp-estado", cuantos: ".vp-cuantos", gente: ".vp-grupo", nota: ".vp-nota", mandar: ".vp [data-mandar]" };
  // La gente sin su lugar mide cero y se corta: lo de adentro no se ve, aunque tenga su medida.
  const sinGente = document.querySelector(".vp-gente").clientHeight === 0;
  const cajas = Object.entries(cosas).flatMap(([que, sel]) => {
    const e = sinGente && /^(cuantos|gente)$/.test(que) ? null : document.querySelector(sel), r = e?.getBoundingClientRect();
    return r && r.width > 1 && r.height > 1 && e.checkVisibility() && (!("textContent" in e) || e.matches("img, .vp-grupo") || e.textContent.trim()) ? [{ que, r }] : [];
  });
  const encima = [];
  cajas.forEach((a, i) => {
    for (const b of cajas.slice(i + 1)) {
      const ancho = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), alto = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (ancho > 1 && alto > 1) encima.push(`${a.que} y ${b.que}: ${Math.round(alto)} px`);
    }
  });
  const ve = (que) => cajas.some((c) => c.que === que);
  const mide = (sel) => Math.round(document.querySelector(sel).getBoundingClientRect().height);
  return { lema: ve("lema"), altoDeLaGente: mide(".vp-gente"), premio: mide(".vp-cosa"), encima, qr: Math.round(document.querySelector(".vp-codigo").getBoundingClientRect().width), premios: ve("premios"), gente: ve("gente"), cuantos: ve("cuantos"), apretada: document.querySelector(".vp").dataset.apretada ?? "", dibujadas: document.querySelectorAll(".vp-grupo .vg-f").length };
};

/** Lo que mide cada cosa, para leerlo al lado de la comprobación. */
const COMO_QUEDA = (m) => `QR ${m.qr}, premio ${m.premio}, gente ${m.altoDeLaGente}, paso ${m.apretada || "0"}`;
async function elEnVivo() {
  const p = await ventana(1366, 768);
  await abrirElEnVivo(p);
  if (va("encima")) for (const [ancho, alto] of [[360, 740], [375, 812], [390, 844], [412, 915]]) {
    await enLaPagina(p, () => { const e = document.getElementById("prize"); e.value = "Bici"; for (const que of ["input", "change"]) e.dispatchEvent(new Event(que, { bubbles: true })); });
    await medida(p, ancho, alto);
    await sleep(300);
    const m = await quieto(p, LO_QUE_SE_ENCIMA);
    check(`${ancho}x${alto}, sin la dirección: nada se encima y no se va nada`, m.encima.length === 0 && m.premios && m.gente && m.cuantos && m.lema, `${m.encima.join(", ")} ${COMO_QUEDA(m)}`);
    // Debajo del QR hay solo un botón: la gente no se achica, y el premio solo en el que algo se encimaba.
    check(`${ancho}x${alto}, sin la dirección: la gente sigue de su tamaño`, m.altoDeLaGente >= Math.floor(alto * 0.13), COMO_QUEDA(m));
    if (alto > 800) check(`${ancho}x${alto}, sin la dirección: el premio sigue de su tamaño`, !m.apretada.includes("3"), COMO_QUEDA(m));
    await foto(p, `en-vivo-sin-direccion-${ancho}x${alto}`);
  }
  // Con el zoom al doble, y con la letra al doble en uno angosto, lo que dice si está libre ocupa más de un renglón. El último nombre es
  // largo: es el que queda puesto para medir lo que se encima.
  const TOQUES = [[1366, 768, "Feria del barrio"], [195, 422, "Kermes del colegio"], [320, 640, "Noche de juegos", true], [390, 844, "Noche de cine"], [360, 740, "Feria de emprendedores del sur"]];
  for (const [ancho, alto, nombre, letraAlDoble = false] of TOQUES) {
    await medida(p, ancho, alto);
    await sleep(300);
    const { antes, apretado, puesto } = await ponerElNombre(p, nombre, letraAlDoble), como = `${ancho}x${alto}${letraAlDoble ? " con la letra al doble" : ""}`;
    if (!va("toque")) continue;
    check(`${como}: Usar este nombre no se mueve al apretarlo`, antes.arriba === apretado?.arriba && Math.abs(antes.izquierda - apretado.izquierda) <= 4, `de ${antes.izquierda}, ${antes.arriba} a ${apretado?.izquierda}, ${apretado?.arriba}`);
    check(`${como}: la dirección queda puesta al primer toque`, puesto);
    if (!puesto) await enLaPagina(p, (s) => document.querySelector(s).click(), USAR);
    await esperar(p, "la dirección puesta", () => document.querySelector(".vp .nom")?.dataset.paso === "puesto");
  }
  if (!va("encima")) return;
  for (const cuantos of [1, 6]) {
    await enLaPagina(p, (premios) => {
      const poner = (id, valor) => { const e = document.getElementById(id); e.value = valor; for (const que of ["input", "change"]) e.dispatchEvent(new Event(que, { bubbles: true })); };
      poner("nw", String(premios.length));
      poner("prize", premios.length === 1 ? premios[0] : premios.map((x, i) => `${i + 1}.º premio: ${x}`).join(", "));
    }, PREMIOS.slice(0, cuantos));
    // El de 320 va solo con las fotos: con la letra de Linux, más ancha que la de un teléfono, una dirección larga ahí no entra de ninguna forma.
    for (const [ancho, alto] of [...(out ? [[320, 640]] : []), [360, 640], [375, 667], [360, 740], [360, 800], [375, 812], [390, 844], [412, 915], [430, 932], [1366, 768]]) {
      await medida(p, ancho, alto);
      await sleep(300);
      const m = await quieto(p, LO_QUE_SE_ENCIMA), como = `${ancho}x${alto}, ${cuantos === 1 ? "un premio" : "seis premios"}`;
      check(`${como}: con la dirección puesta nada se encima`, m.encima.length === 0, m.encima.join(", "));
      // Tres puntos por cuadrito es lo menos que lee cualquier celular. En los más chicos no hay de dónde sacar más lugar.
      if (alto > 640) check(`${como}: cada cuadrito del QR mide tres puntos o más`, m.qr >= 135, COMO_QUEDA(m));
      // En uno de 700 px o menos los premios y la gente dejan su lugar (pantalla.css), y ningún paso se lo saca al QR.
      if (alto <= 700) check(`${como}: la gente no le saca lugar al QR`, m.altoDeLaGente === 0, COMO_QUEDA(m));
      else check(`${como}: siguen a la vista el premio, la gente y cuántos son`, m.premios && m.gente && m.cuantos, `premios ${m.premios}, gente ${m.gente}, cuántos ${m.cuantos}, ${COMO_QUEDA(m)}`);
      for (const tema of out ? ["light", "dark"] : []) {
        await enLaPagina(p, (t) => void (document.documentElement.dataset.theme = t), tema);
        await quieto(p, LO_QUE_SE_ENCIMA);
        await foto(p, `en-vivo-${ancho}x${alto}-${cuantos}-${tema}`);
      }
    }
  }
}

/* ------------------------------------------------------------------ Listo, en Comprobar yo */
async function elListo() {
  const caras = {};
  for (const [donde, ruta] of [["en-vivo", "/vivo.html?lang=es&theme=dark"], ["campana", "/participar.html?demo=campana&lang=es&theme=dark"]]) {
    const p = await ventana(390, 844);
    await p.send("Page.navigate", { url: base + ruta });
    await esperar(p, `la página ${donde}`, () => document.readyState === "complete" && (document.getElementById("vivo")?.dataset.cara === "aviso" || !!document.querySelector("#cmp-saber .primary")));
    // La hoja que trae el sorteo en vivo, que baja mientras la persona escribe su nombre.
    if (donde === "en-vivo") await enLaPagina(p, () => import("/src/juntos/mundo/noche.ts").then(() => true));
    await enLaPagina(p, async () => {
      const { abrirPanel } = await import("/src/campana/comprobar-panel.ts");
      const bien = { estado: "bien", renglones: ["si", "si", "si"], personas: 120, lugar: 14, segundos: 45, puesto: null };
      abrirPanel({ idioma: "es", quien: "cuenta", detalles: "/verificar.html", consulta: () => ({}), comprobar: async () => bien }, document.body);
    });
    await esperar(p, "Listo", () => document.querySelector(".cyo .primary")?.textContent === "Listo");
    const cara = () =>
      quieto(p, () => {
        const b = document.querySelector(".cyo .primary"), c = getComputedStyle(b);
        return Object.fromEntries(["background-color", "color", "border-top-width", "border-top-left-radius", "box-shadow", "transform", "font-size", "font-weight", "line-height", "letter-spacing", "text-transform", "height", "width"].map((k) => [k, c.getPropertyValue(k)]));
      });
    const centro = await lugar(p, ".cyo .primary");
    const c = { quieto: await cara() };
    await foto(p, `listo-${donde}`);
    await mouse(p, "mouseMoved", centro);
    c["con el mouse encima"] = await cara();
    await mouse(p, "mousePressed", centro);
    c.apretado = await cara();
    await mouse(p, "mouseReleased", { x: 1, y: 1 });
    caras[donde] = c;
  }
  for (const como of Object.keys(caras.campana)) {
    const a = caras["en-vivo"][como], b = caras.campana[como], distinto = Object.keys(b).filter((k) => a[k] !== b[k]);
    check(`Listo es el mismo botón en el en vivo y en la campaña, ${como}`, distinto.length === 0, distinto.map((k) => `${k}: ${a[k]} y ${b[k]}`).join(", "));
  }
}

/* ------------------------------------------------------------------ la lista sellada del comprobante */
const LARGO = "María Fernanda Gutiérrez de la Fuente Villarroel";
const COMPROBANTE = "r" + Buffer.from(JSON.stringify({
  v: 2,
  names: ["Ana Vargas", LARGO, "Beto Rojas", "Juan Sebastián Montenegro de los Ríos Santa Cruz", "Nora Paz", "Eva Luna", "Luis Tapia", "Óscar Limachi"],
  round: 32254977,
  signature: "a77a689daae687c7b16e6f9388d4ebbb7b368d09d7a6c33ad1dfd75d32e4114cfbdcf3e2cc54f4fee659abf2ac7ef9ac",
}), "utf8").toString("base64url");

async function laLista() {
  const p = await ventana(390, 844);
  for (const [ancho, alto] of [[320, 640], [360, 740], [390, 844], [1366, 768]]) for (const tema of out ? ["light", "dark"] : ["dark"]) {
    await medida(p, ancho, alto);
    await p.send("Page.navigate", { url: "about:blank" });
    await p.send("Page.navigate", { url: `${base}/verificar.html?instant=1&lang=es&theme=${tema}#${COMPROBANTE}` });
    // Este comprobante no quedó guardado: la lista está recién después de Ver igual.
    await esperar(p, "Ver igual", () => { const b = document.getElementById("v-ver-igual"); if (!b?.checkVisibility()) return false; b.click(); return true; });
    await esperar(p, "la lista sellada", () => document.querySelectorAll("#v-names i").length === 8);
    await enLaPagina(p, () => {
      for (let e = document.getElementById("v-names"); e; e = e.parentElement) if (e.matches("details")) e.open = true;
      document.getElementById("v-names").scrollIntoView({ block: "center" });
    });
    const nombres = await quieto(p, () =>
      [...document.querySelectorAll("#v-names i")].map((i) => {
        const caja = i.getBoundingClientRect(), cara = i.querySelector(".s-carita")?.getBoundingClientRect(), r = document.createRange();
        const texto = [...i.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.data.trim()) ?? i;
        r.selectNodeContents(texto);
        const renglones = [...new Set([...r.getClientRects()].map((x) => Math.round(x.top)))].sort((a, b) => a - b), t = r.getBoundingClientRect();
        return {
          nombre: i.textContent.trim(), alto: caja.height, renglones: renglones.length, letra: parseFloat(getComputedStyle(i).fontSize),
          entre: renglones.length > 1 ? Math.max(...renglones.slice(1).map((y, n) => y - renglones[n])) : 0,
          // Cuánto se corre el medio del texto del medio de la cara, y cuánto hay de la cara al borde de abajo.
          corrido: cara ? Math.abs((t.top + t.bottom) / 2 - (cara.top + cara.bottom) / 2) : null, piso: cara ? caja.bottom - cara.bottom : null, sale: t.right > caja.right + 1 || t.bottom > caja.bottom + 1 || t.top < caja.top - 1,
        };
      }));
    await foto(p, `lista-${ancho}x${alto}-${tema}`);
    const mal = nombres.filter((n) => n.corrido === null || n.sale || (n.renglones === 1 ? n.alto !== 46 || n.piso !== 0 : n.entre > n.letra * 1.4 || n.corrido > n.letra));
    check(`${ancho}x${alto}, ${tema}: los renglones de cada nombre van juntos, con su cara al lado, y los cortos miden 46`, mal.length === 0, mal.map((n) => JSON.stringify(n)).join(" "));
    if (ancho <= 390) check(`${ancho}x${alto}, ${tema}: hay un nombre de más de un renglón para mirar`, nombres.some((n) => n.renglones > 1));
  }
}

/* ------------------------------------------------------------------ los títulos, con la letra al doble */
/** El blog tiene una dirección por idioma, y el portugués está solo en la portada. */
const PAGINAS = [["", ["es", "en", "pt"]], ...["precios.html", "juegos.html", "seguridad.html", "terminos.html", "verificar.html"].map((x) => [x, ["es", "en"]]), ["blog/sorteo-en-instagram.html", ["es"]], ["blog/dinamicas-para-sortear.html", ["es"]], ["en/blog/google-forms", ["en"]]];
async function losTitulos() {
  const p = await ventana(390, 844);
  for (const [pagina, idiomas] of PAGINAS) for (const idioma of idiomas) for (const [ancho, alto] of out ? [[360, 740], [390, 844], [1366, 768]] : [[360, 740], [390, 844]]) {
    await medida(p, ancho, alto);
    await p.send("Page.navigate", { url: "about:blank" });
    await p.send("Page.navigate", { url: `${base}/${pagina}?lang=${idioma}&theme=dark${pagina.startsWith("verificar") ? "&instant=1" : ""}` });
    await esperar(p, `los títulos de ${pagina || "la portada"}`, (l) => document.readyState === "complete" && document.documentElement.lang.startsWith(l) && document.querySelectorAll("h1, h2").length > 0, idioma);
    const nombre = `${(pagina || "portada").replaceAll("/", "-").replace(".html", "")}-${idioma}-${ancho}`;
    await foto(p, `titulos-normal-${nombre}`, true);
    // Como el tamaño de letra del teléfono: cada texto al doble, y la pantalla igual de ancha.
    await enLaPagina(p, () => {
      const todos = [...document.body.querySelectorAll("*")].filter((e) => e instanceof HTMLElement).map((e) => [e, parseFloat(getComputedStyle(e).fontSize)]);
      for (const [e, px] of todos) e.style.setProperty("font-size", `${px * 2}px`, "important");
    });
    const cortados = await quieto(p, () =>
      [...document.querySelectorAll("h1, h2, h3")].filter((e) => e.checkVisibility()).flatMap((e) => {
        const r = document.createRange();
        r.selectNodeContents(e);
        const sale = Math.round(Math.max(...[...r.getClientRects()].map((x) => x.right)) - document.documentElement.clientWidth);
        return sale > 0 ? [`${e.textContent.trim().slice(0, 50)}: ${sale} px`] : [];
      }));
    await foto(p, `titulos-doble-${nombre}`);
    check(`${nombre}: con la letra al doble ningún título se corta`, cortados.length === 0, cortados.join(" | "));
  }
}

const PARTES = [[["toque", "encima"], elEnVivo], [["listo"], elListo], [["lista"], laLista], [["titulos"], losTitulos]];
try {
  for (const [nombres, correr] of PARTES) {
    if (!nombres.some(va)) continue;
    // Una parte que se traba no deja sin mirar a las demás.
    await correr().catch((e) => check(nombres.join(" y "), false, e.message));
  }
} finally {
  await chrome.close();
  await vite.close();
  await servicio.cerrar();
}
console.log(fallas ? `✗ ${fallas} cosas no se leen o no se tocan bien` : "todo se lee y cada botón contesta al primer toque");
process.exit(fallas ? 1 : 0);
