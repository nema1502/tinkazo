/**
 * Auditor de choques del sitio con la cara nueva: textos cortados, botones tapados, cosas encimadas y scroll de costado, bajando cada
 * página de punta a punta en diez tamaños (de 320 px a pantalla grande, con el celular acostado y el zoom al 200 %), en los dos temas
 * y en los dos idiomas, y la portada también en portugués. Mira además que haya un solo titular, que ninguna foto falte, los blancos de
 * toque de 44 px y que la lista de idiomas entre en la pantalla y se pueda tocar.
 *
 * Uso:
 *   VITE_SITIO_NUEVO=1 VITE_CAMPANAS=1 pnpm build
 *   node scripts/probar-sitio.mjs                       # sirve dist/ solo
 *   node scripts/probar-sitio.mjs precios,inicio --base http://localhost:4173
 *
 * Sale con 1 si encuentra algo.
 */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join, normalize } from "node:path";
import { launch, sleep } from "./lib/browser.mjs";
import { LO_QUE_MUESTRA_EL_SHOW } from "./lib/evento-con-show.mjs";
import { mirarLaLista } from "./lib/idioma.mjs";

const args = process.argv.slice(2);
const opcion = (nombre) => (args.includes(nombre) ? args[args.indexOf(nombre) + 1] : undefined);
const PUERTO_CDP = Number(process.env.CDP_PORT ?? 9517);
const TOPE_MS = Number(process.env.TOPE_MS ?? 14 * 60_000);

/** El comprobante de los vectores de prueba: abre la página con su lista y su resultado sin salir a la red de Stellar. */
const NOMBRES = [
  "María Quispe", "Jorge Mamani", "Lucía Flores", "Carlos Choque", "Ana Vargas", "Diego Rojas", "Elena Condori", "Pablo Gutiérrez", "Sofía Aguilar",
  "Rodrigo Peña", "Valeria Torrez", "Miguel Arce", "Camila Suárez", "Andrés Villca", "Paola Mendoza", "Franco Ibáñez", "Daniela Cruz", "Óscar Limachi",
];
const SORTEO = { v: 2, names: NOMBRES, round: 32254977, signature: "a77a689daae687c7b16e6f9388d4ebbb7b368d09d7a6c33ad1dfd75d32e4114cfbdcf3e2cc54f4fee659abf2ac7ef9ac" };
const enlace = (algo) => "r" + Buffer.from(JSON.stringify(algo), "utf8").toString("base64url");
const LARGO = "Termo de acero inoxidable de un litro con el logo de la comunidad";
const EVENTO = { v: 1, kind: "evento", titulo: "Fiesta de fin de año", sorteos: ["Termo", LARGO, "50 USDC"].map((prize) => ({ ...SORTEO, prize, ganadores: ["Ana Vargas"], sealedAt: 1766000000 })) };

const PAGINAS = {
  inicio: "/", precios: "/precios.html", juegos: "/juegos.html", "como-funciona": "/como-funciona.html", seguridad: "/seguridad.html", historia: "/historia.html", terminos: "/terminos.html",
  comprobar: `/verificar.html?instant=1#${enlace({ ...SORTEO, prize: LARGO })}`, "comprobar-mal": `/verificar.html?instant=1#${enlace({ ...SORTEO, signature: SORTEO.signature.replace("a77a", "a77b") })}`, "comprobar-vacio": "/verificar.html",
  evento: `/evento.html?instant=1#${enlace(EVENTO)}`, "evento-por-ver": `/evento.html#${enlace(EVENTO)}`, "evento-vacio": "/evento.html", corto: "/c.html",
  eventos: "/sorteo-para-eventos.html", clase: "/sorteo-en-clase.html", meetup: "/sorteo-para-meetup.html", ruleta: "/ruleta-de-nombres.html", verificable: "/sorteo-verificable.html", marca: "/marca.html", "no-esta": "/404.html",
  equipo: "/equipos.html", amigo: `/confirmar.html#${enlace({ v: 1, kind: "amigo", round: 32254977, from: "María Fernanda Gutiérrez", to: "Maximiliano Villarroel Condori", prize: "Fiesta de fin de año" })}`, "amigo-roto": "/confirmar.html#rx",
};
const elegidas = args[0] && !args[0].startsWith("--") ? args[0].split(",") : Object.keys(PAGINAS);
/** Uno que todavía no se vio arranca solo, también con menos movimiento: sin lo que lo muestra, la página queda quieta con sus tarjetas cerradas. */
const SIN_SU_SHOW = new Set(["evento-por-ver"]);
/** Ancho, alto y si es de tocar con el dedo. La de 683 es una laptop de 1366 con el zoom al 200 %. */
const TAMANOS = [[320, 568, true], [360, 640, true], [390, 844, true], [844, 390, true], [683, 384, false], [768, 1024, true], [1100, 700, false], [1280, 720, false], [1366, 768, false], [1920, 1080, false]];

const TIPOS = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", svg: "image/svg+xml", webp: "image/webp", png: "image/png", jpg: "image/jpeg", json: "application/json", ico: "image/x-icon" };
async function servir(carpeta) {
  const servidor = createServer(async (pedido, respuesta) => {
    const ruta = decodeURIComponent(new URL(pedido.url ?? "/", "http://sitio").pathname), archivo = normalize(join(carpeta, ruta === "/" ? "index.html" : ruta));
    try {
      if (!archivo.startsWith(normalize(carpeta))) throw new Error("afuera");
      const cuerpo = await readFile(archivo);
      respuesta.writeHead(200, { "content-type": TIPOS[archivo.split(".").pop() ?? ""] ?? "application/octet-stream" }).end(cuerpo);
    } catch {
      respuesta.writeHead(404).end();
    }
  });
  await new Promise((listo) => servidor.listen(0, "127.0.0.1", listo));
  return { base: `http://localhost:${servidor.address().port}`, cerrar: () => servidor.close() };
}

/** Lo que se mira en cada altura de la página. Corre adentro del navegador y devuelve lo que encontró. */
function mirar() {
  const hallazgos = [], ancho = document.documentElement.clientWidth, alto = innerHeight;
  const seVe = (e) => {
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05 && r.width > 1 && r.height > 1;
  };
  /** Lo de adentro de un detalle cerrado tiene medidas y no se ve: se mira cerrado, que es como lo encuentra la gente. */
  const plegado = (e) => {
    for (let d = e.closest("details"); d; d = d.parentElement?.closest("details") ?? null) if (!d.open && d.querySelector(":scope > summary") !== e.closest("summary")) return true;
    return false;
  };
  const nombre = (e) => `${e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}.${String(e.className).split(" ").slice(0, 2).join(".")}`} (${(e.innerText || e.getAttribute("aria-label") || "").replace(/\s+/g, " ").slice(0, 30)})`;
  /** Lo que queda fijo encima de la página al bajar tapa lo que pasa por abajo, y está bien. */
  const FIJO = ".s-cab, .s-barra, #version-nueva";
  /** Lo que se recorre por su cuenta corta a propósito. */
  const RECORRE = ".names, pre, .winner-turnos";
  if (document.documentElement.scrollWidth > ancho + 1) hallazgos.push(`la página se corre de costado ${document.documentElement.scrollWidth - ancho} px`);
  const mirados = [...document.querySelectorAll("main a, main button, main input, main summary, main h1, main h2, main h3, main p, main li, main td, main b, main figcaption, .s-cab a, .s-cab button, .s-pie a, .s-pie summary")]
    .filter((e) => seVe(e) && !e.closest("[aria-hidden=true], .sr-only") && !plegado(e));
  for (const e of mirados) {
    const r = e.getBoundingClientRect(), recorre = e.closest(RECORRE);
    if (r.bottom < 2 || r.top > alto - 2) continue;
    if (!recorre && (r.left < -1 || r.right > ancho + 1)) hallazgos.push(`se sale ${nombre(e)}: de ${Math.round(r.left)} a ${Math.round(r.right)}`);
    if (!recorre && e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && e.tagName !== "INPUT" && getComputedStyle(e).display !== "inline" && !e.matches(".s-tecla")) hallazgos.push(`texto cortado ${nombre(e)}: ${e.scrollWidth - e.clientWidth} px`);
    // Una entrada con su mundo corta lo que sobra de ella: lo que se lee tiene que entrar entero.
    const escena = e.closest(".s-esc")?.getBoundingClientRect();
    if (escena && !recorre && !e.matches(".sr-only") && r.width > 2 && (r.bottom > escena.bottom + 1 || r.top < escena.top - 1)) hallazgos.push(`cortado por el borde de su entrada ${nombre(e)}: ${Math.round(Math.max(r.bottom - escena.bottom, escena.top - r.top))} px`);
    // Un botón más ancho que la columna que le toca se mete en la de al lado. La caja de al lado crece con él: se mira hasta afuera.
    if (e.matches("main a, main button") && !recorre) for (let caja = e.parentElement; caja && !caja.matches("main"); caja = caja.parentElement) {
      if (!caja.clientWidth || e.offsetWidth <= caja.clientWidth + 1) continue;
      hallazgos.push(`más ancho que su columna ${nombre(e)}: ${e.offsetWidth - caja.clientWidth} px`);
      break;
    }
    if (!e.matches("a, button, input, summary") || e.disabled || recorre) continue;
    const enlaceEnUnaFrase = getComputedStyle(e).display === "inline";
    if (!enlaceEnUnaFrase && Math.min(r.width, r.height) < 43.5) hallazgos.push(`blanco chico ${nombre(e)}: ${Math.round(r.width)} por ${Math.round(r.height)}`);
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (enlaceEnUnaFrase || y < 0 || y > alto || x < 0 || x > ancho) continue;
    const encima = document.elementFromPoint(x, y);
    if (encima && encima !== e && !e.contains(encima) && !encima.contains(e) && !encima.closest(FIJO)) hallazgos.push(`tapado ${nombre(e)} por ${nombre(encima)}`);
  }
  // Dos textos o botones que se pisan. Uno adentro del otro no cuenta, ni lo fijo.
  const sueltos = mirados.filter((e) => e.matches("h1, h2, h3, p, .s-tecla, .s-boton, .s-prueba, .verdict, .s-rotulo") && !e.closest(FIJO) && !e.closest(RECORRE) && (e.innerText || "").trim())
    .map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.top < alto && r.bottom > 0);
  for (let i = 0; i < sueltos.length; i++) for (let j = i + 1; j < sueltos.length; j++) {
    const [a, ra] = sueltos[i], [b, rb] = sueltos[j];
    if (a.contains(b) || b.contains(a)) continue;
    const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    if (w > 4 && h > 6) hallazgos.push(`se pisan ${nombre(a)} y ${nombre(b)}: ${Math.round(w)} por ${Math.round(h)}`);
  }
  // La cabecera es una sola fila: el logo, el menú, el idioma y la cuenta no se tocan entre ellos.
  const fila = [...document.querySelectorAll(".s-cab .wordmark, .s-cab .topnav a, .s-cab button, .s-cab .cuenta-chip")].filter(seVe).filter((e, _, todos) => !todos.some((o) => o !== e && o.contains(e))).map((e) => [e, e.getBoundingClientRect()]).sort((a, b) => a[1].left - b[1].left);
  for (let i = 1; i < fila.length; i++) if (fila[i][1].left < fila[i - 1][1].right - 1) hallazgos.push(`en la cabecera se pisan ${nombre(fila[i - 1][0])} y ${nombre(fila[i][0])}`);
  // Un premio que flota suelto no se mete con lo que se lee ni con la cabecera. Entre él y la gente o el fondo, sí.
  const leer = [...document.querySelectorAll(".s-cab .wordmark, .s-cab button, main h1, .s-esc .s-bajada, main .s-tecla")].filter(seVe);
  for (const premio of [...document.querySelectorAll(".s-flotan .s-premio")].filter(seVe)) for (const e of leer) {
    const a = premio.getBoundingClientRect(), b = e.getBoundingClientRect(), w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (scrollY === 0 && w > 6 && h > 6) hallazgos.push(`un premio suelto se encima a ${nombre(e)}: ${Math.round(w)} por ${Math.round(h)}`);
  }
  for (const img of document.images) if (img.complete && img.naturalWidth === 0 && seVe(img)) hallazgos.push(`falta la foto ${img.currentSrc || img.src}`);
  return [...new Set(hallazgos)];
}

const propio = opcion("--base") ? null : await servir(opcion("--carpeta") ?? "dist"), base = opcion("--base") ?? propio.base;
const reloj = setTimeout(() => { console.error("Pasó el tope de tiempo."); process.exit(1); }, TOPE_MS);
reloj.unref();
const navegador = await launch({ port: PUERTO_CDP, width: 1366, height: 768 });
let total = 0, vistas = 0;
try {
  const p = await navegador.open("about:blank");
  await p.send("Network.enable");
  for (const pagina of elegidas) for (const [ancho, alto, dedo] of TAMANOS) for (const [tema, idioma] of [["dark", "es"], ["light", "en"], ...(pagina === "inicio" ? [["dark", "pt"]] : [])]) {
    await p.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: 1, mobile: dedo });
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: tema }, { name: "prefers-reduced-motion", value: "reduce" }] });
    const destino = new URL(PAGINAS[pagina], base);
    destino.searchParams.set("lang", idioma);
    await p.send("Page.navigate", { url: "about:blank" });
    await p.send("Network.setBlockedURLs", { urls: SIN_SU_SHOW.has(pagina) ? [LO_QUE_MUESTRA_EL_SHOW] : [] });
    await p.send("Page.navigate", { url: destino.href });
    await p.waitFor("document.readyState === 'complete' && document.querySelector('.s-pie') && !document.querySelector('.verdict.working') && !/none|^$/.test(document.getElementById('c-acciones') ? getComputedStyle(document.getElementById('c-acciones')).display : 'si')", 12_000);
    if (SIN_SU_SHOW.has(pagina) && !(await p.waitFor("document.body.dataset.evShow === undefined && document.querySelector('#ev-lista [data-ver]:not([aria-busy])')", 30_000)).ok) throw new Error("la página del evento no quedó quieta con su show por ver");
    await sleep(250);
    // El portugués baja aparte: se mira cuando ya está puesto.
    if (idioma === "pt" && !(await p.waitFor("document.documentElement.lang === 'pt-BR'", 12_000)).ok) throw new Error("la portada no se puso en portugués");
    const encontrado = new Set(), titulares = await p.eval("document.querySelectorAll('h1').length");
    if (titulares !== 1 && pagina !== "inicio") encontrado.add(`hay ${titulares} titulares`);
    const largo = await p.eval("document.documentElement.scrollHeight");
    for (let y = 0; y < largo; y += Math.max(120, Math.round(alto * 0.8))) {
      await p.eval(`window.scrollTo({ top: ${y}, behavior: "instant" })`);
      await sleep(40);
      for (const h of await p.eval(`(${mirar.toString()})()`)) encontrado.add(h);
    }
    await p.eval("window.scrollTo({ top: 0, behavior: 'instant' })");
    // Con todo abierto, el menú y el pie no dicen dos veces lo mismo.
    const repetidos = await p.eval(`(() => {
      const mas = document.querySelector(".s-cab .mas"), pie = document.querySelector(".s-pie details");
      mas?.classList.add("abierto");
      if (pie) pie.open = true;
      const dobles = [".s-cab .topnav a", ".s-pie a"].flatMap((donde) => {
        const dichos = [...document.querySelectorAll(donde)].filter((a) => a.getClientRects().length).map((a) => a.textContent.trim());
        return dichos.filter((d, i) => dichos.indexOf(d) !== i).map((d) => d + " está dos veces en " + donde);
      });
      const ancho = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      mas?.classList.remove("abierto");
      if (pie) pie.open = false;
      return ancho > 1 ? [...dobles, "con el menú abierto la página se corre de costado"] : dobles;
    })()`);
    for (const r of repetidos) encontrado.add(r);
    const lista = idioma === "en" ? { ok: true } : await mirarLaLista(p);
    if (!lista.ok) encontrado.add(`la lista de idiomas: ${lista.detalle}`);
    vistas++;
    for (const e of p.exceptions?.splice(0) ?? []) encontrado.add(`error en la página: ${String(e).slice(0, 160)}`);
    if (!encontrado.size) continue;
    total += encontrado.size;
    console.log(`\n${pagina}, ${ancho} por ${alto}, ${tema}, ${idioma}`);
    for (const h of [...encontrado].slice(0, 12)) console.log(`  x ${h}`);
  }
} finally {
  await navegador.close();
  propio?.cerrar();
}
console.log(total ? `\n${total} cosas para arreglar en ${vistas} vistas.` : `\nNada se pisa ni se corta en ${vistas} vistas.`);
process.exit(total ? 1 : 0);
