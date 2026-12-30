/**
 * El medidor de texto: cuántas palabras se ven en cada pantalla de la herramienta (docs/ux.md, "El presupuesto de texto").
 *
 *   CDP_PORT=9811 node scripts/audit-palabras-a-la-vista.mjs --base http://localhost:4173 \
 *     [--vistas celular,compu] [--idiomas es,en] [--temas claro,oscuro] [--sin-red] [--detalle] [--ficha momentos|mundo]
 *
 * Abre cada pantalla en Chrome y cuenta las palabras que de verdad se ven en la ventana, sin los nombres, el premio ni la
 * cabecera. Sale con 1 si alguna pasa su tope: 22 la ficha, vacía o lista, y 25 las demás. En todas avisa además si hay
 * un texto o un borde azul o violeta, algo subrayado (la única excepción es la palabra términos), una flecha o un enlace en
 * letra de máquina, y también sale con 1.
 *
 * Las pantallas: la ficha vacía y lista, Turnos y Amigo secreto, Premios distintos, Más formas, Luma, Más opciones, Veces
 * por persona, el stand, los equipos con cupón, Mis sorteos sin cuenta, la ventana de entrar y, con red, la lista cerrada, la
 * espera en grande, el resultado en grande, el resultado, el resultado con Más abierto y Verlo con otro juego. Por defecto en
 * el celular y en una laptop de 1280 x 720. El pie del sitio cuenta si entra en la primera vista, sin haber bajado la página:
 * en la herramienta queda debajo (ficha.css), y si un día sube, se nota acá.
 *
 * Con --ficha momentos mira la mesa por momentos: la hoja vacía y con nombres, la mesa sin premio, con uno y con dos renglones,
 * Turnos, Amigo secreto, y cada ventana (Luma o archivo, Con QR, Traer más, Participaciones, Oficial o Prueba y Bases). La hoja y la mesa
 * juntas de la compu tienen su tope (`mesaJunta`). La lista cerrada en adelante no cambia con la ficha: eso lo mira sin el parámetro, y al
 * final este medidor dice qué no midió.
 *
 * Con --ficha mundo mira la pantalla del mundo (#773), entera: vacía, con gente y con premios, sus ventanas (Tu gente, los premios, los
 * juegos, Detalles, Oficial o Prueba y a quién le tocó) y todo lo que viene después de cerrar la lista, que ahí es la misma página. Además,
 * el stand, los equipos con cupón, Mis sorteos y la ventana de entrar. La orden exacta:
 *   VITE_MUNDO=1 VITE_SITIO_NUEVO=1 VITE_ANOTARSE_NUEVO=1 pnpm build && pnpm preview &
 *   CDP_PORT=9811 node scripts/audit-palabras-a-la-vista.mjs --ficha mundo --base http://localhost:4173
 *
 * La lista cerrada, la espera y el resultado se miran en el modo libre (sin cuenta y sin sellar en ninguna cadena), con el
 * número público de verdad: hace falta internet. Con --sin-red se miran solo las pantallas de antes de sellar.
 */
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { A_LA_MESA_JS, fichaPedida, pedirFicha } from "./lib/ficha.mjs";
import { sumarUnPremio } from "./lib/flujo-mundo.mjs";
import { HERRAMIENTA_ARMADA_JS, HAY_VENTANA_JS } from "./lib/entrar.mjs";
import { TOPES, resumir, sonda } from "./lib/palabras-a-la-vista.mjs";

const args = process.argv.slice(2);
const arg = (k, def) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const BASE = arg("base", "http://localhost:4173").replace(/\/$/, "");
const idiomas = arg("idiomas", "es,en").split(",");
const temas = arg("temas", "claro,oscuro").split(",");
const detalle = args.includes("--detalle");
/** `--ficha momentos`: la mesa por momentos, con sus pantallas y sus ventanas. Lo que cuenta es lo mismo. */
const conMomentos = pedirFicha(args, process.env, ["momentos", "mundo"]);
/** `--ficha mundo`: la pantalla del mundo. */
const conMundo = fichaPedida(args) === "mundo";
const sinRed = args.includes("--sin-red");
const VISTAS = { celular: [390, 844, true], "celular-chico": [360, 640, true], tablet: [768, 1024, true], compu: [1440, 900, false], laptop: [1280, 720, false] };
const vistas = arg("vistas", "celular,laptop").split(",");
const desconocida = vistas.find((v) => !VISTAS[v]);
if (desconocida) {
  console.error(`No existe la vista ${desconocida}. Están: ${Object.keys(VISTAS).join(", ")}`);
  process.exit(2);
}

const NOMBRES = "Ana Quispe,Beto Mamani,Carla Flores,Diego Rojas,Elena Condori,Fabián Limachi,Gabriela Villca,Hugo Vargas,Isabel Choque,Jorge Mamani,Karen Torrez,Luis Condori,Miguel Arce,Nadia Peña,Oscar Limachi,Pablo Gutiérrez,Paola Mendoza,Rodrigo Peña,Rosa Mamani,Sofía Limachi,Tomás Villca,Valeria Torrez,Wara Choque,Ximena Rojas,Andrés Villca".split(",");

const filas = [];
/** Lo que se tenía que mirar y no estaba en la página: se dice al final, para que el verde no lo tape. */
const omitidas = [];
let fallas = 0;

async function medir(page, pantalla, tope, quien) {
  await sleep(450);
  const r = resumir(JSON.parse(await page.eval(sonda())));
  const mal = r.palabras > tope || r.azules.length > 0 || r.subrayados.length > 0 || r.flechas.length > 0 || r.maquina.length > 0;
  if (mal) fallas++;
  filas.push({ pantalla, quien, palabras: r.palabras, tope });
  console.log(`  ${mal ? "MAL" : "ok "} ${String(r.palabras).padStart(3)} de ${tope}  ${pantalla}`);
  if (mal || detalle) console.log(`        ${r.textos.join(" | ")}`);
  for (const a of r.azules) console.log(`        azul o violeta: ${a}`);
  for (const s of r.subrayados) console.log(`        subrayado: ${s}`);
  for (const f of r.flechas) console.log(`        flecha: ${f}`);
  for (const m of r.maquina) console.log(`        enlace en letra de máquina: ${m}`);
}

/** ¿Está en la página y se ve? */
const seVe = (page, sel) => enLaPagina(page, (selector) => !!document.querySelector(selector)?.checkVisibility(), sel);

/**
 * Las pantallas del mundo, en el orden en que las ve una persona. Ninguna es opcional: si el botón que la abre no se ve, es una falla y no
 * algo que se saltea. En la compu la gente va al lado, y por eso su tope es el de la mesa junta.
 */
async function medirElMundo({ abrir, quien, escribir, clic, junta }) {
  const conNombres = junta ? TOPES.mesaJunta : TOPES.fichaLista;
  const listo = async (page) => {
    if (!(await page.waitFor("document.body.hasAttribute('data-mundo-vivo')", 20000)).ok) throw new Error("no se armó la pantalla del mundo");
    await sleep(900);
  };
  const falta = (nombre, porque) => {
    fallas++;
    omitidas.push(`${quien}: ${nombre}, porque ${porque} no se ve`);
    console.log(`  MAL sin medir  ${nombre}: ${porque} no se ve`);
  };
  const ventana = async (page, abre, nombre) => {
    if (!(await seVe(page, abre))) return falta(nombre, abre);
    await clic(page, abre);
    if (!(await page.waitFor("!!document.querySelector('dialog[open], .modal-back')", 8000)).ok) throw new Error(`no se abrió ${nombre}`);
    await sleep(500);
    await medir(page, nombre, TOPES.demas, quien);
    // Cada una se cierra con su propio botón.
    await page.eval("(document.querySelector('dialog[open] .mu-cerrar') ?? document.querySelector('dialog[open] [id$=cerrar], .modal-back [data-close], .modal-back .modal-x'))?.click(); true");
    if (!(await page.waitFor("!document.querySelector('dialog[open], .modal-back')", 4000)).ok) throw new Error(`no se cerró ${nombre}`);
    await sleep(400);
  };
  let page = await abrir("/?red=prueba#sortear");
  await listo(page);
  await medir(page, "el mundo, vacío", TOPES.fichaVacia, quien);
  await escribir(page, NOMBRES.join("\n"));
  await sleep(500);
  await medir(page, "el mundo, con gente", conNombres, quien);
  // En la compu la gente va al lado, siempre a la vista: ahí no hay ventana que abrir.
  if (!junta) await ventana(page, "#mundo-cuantas", "ventana Tu gente");
  await clic(page, "#mundo-premio-mas");
  await sleep(600);
  await medir(page, "ventana de los premios, vacía", TOPES.demas, quien);
  for (const premio of ["Un termo", "Una bici"]) {
    await sumarUnPremio(page, premio);
    await sleep(500);
  }
  await medir(page, "ventana de los premios, con dos", TOPES.demas, quien);
  await clic(page, "dialog[open] .mu-tecla");
  await sleep(700);
  await medir(page, "el mundo, con gente y dos premios", conNombres, quien);
  await ventana(page, "#mundo-juego", "ventana de los juegos");
  await ventana(page, "#mundo-abrir-detalles", "ventana Detalles");
  await ventana(page, "#mesa-ficha-modo", "ventana Oficial o Prueba");
  for (const [boton, nombre] of [["#btn-turnos", "el mundo en Turnos"], ["#btn-amigo", "el mundo en Amigo secreto"]]) {
    await clic(page, boton);
    await sleep(600);
    await medir(page, nombre, conNombres, quien);
  }
  await page.send("Page.close").catch(() => {});

  for (const [ruta, nombre] of [["/?stand", "el stand"], ["/?equipos#sortear", "equipos con cupón"], ["/?red=prueba#mis-sorteos", "mis sorteos, sin cuenta"]]) {
    page = await abrir(ruta);
    await sleep(900);
    await medir(page, nombre, TOPES.demas, quien);
    await page.send("Page.close").catch(() => {});
  }
  page = await abrir("/?red=oficial#sortear");
  await listo(page);
  await escribir(page, NOMBRES.join("\n"));
  await sleep(400);
  await clic(page, "#btn-freeze");
  if (!(await page.waitFor(HAY_VENTANA_JS, 15000)).ok) throw new Error("no se abrió la ventana de la cuenta");
  await medir(page, "entrar con la cuenta", TOPES.demas, quien);
  await page.send("Page.close").catch(() => {});
  if (sinRed) return;

  page = await abrir("/?red=prueba&lead=30&instant=1&grande=0#sortear");
  await listo(page);
  await escribir(page, NOMBRES.join("\n"));
  await clic(page, "#mundo-premio-mas");
  await sleep(500);
  for (const premio of ["Un termo", "Una bici"]) {
    await sumarUnPremio(page, premio);
    await sleep(500);
  }
  await clic(page, "dialog[open] .mu-tecla");
  await sleep(600);
  // Sin cuenta la tecla abre la entrada: el modo libre arma el mismo recorrido sin sellar en ninguna cadena.
  await page.eval("sessionStorage.setItem('tinkazo.sin-cuenta', '1'); document.querySelector('#sec-participants .body').classList.remove('locked'); document.getElementById('btn-freeze').removeAttribute('aria-disabled'); document.getElementById('btn-freeze').click(); true");
  if (!(await page.waitFor("document.body.hasAttribute('data-mundo-despues')", 20000)).ok) throw new Error("no se cerró la lista");
  await sleep(1200);
  if (!(await page.eval("!!document.querySelector('.espera')"))) await clic(page, "#mundo-sigue");
  if (!(await page.waitFor("!!document.querySelector('.espera')", 8000)).ok) throw new Error("no se abrió la espera en grande");
  await sleep(1500);
  await medir(page, "la espera en grande", TOPES.demas, quien);
  await clic(page, ".espera [data-volver]");
  await sleep(700);
  await medir(page, "la lista cerrada", TOPES.demas, quien);
  await ventana(page, "#mundo-abrir-detalles", "ventana Detalles, con la lista cerrada");
  const NACIO = "/^(Ver el juego|Watch the game)$/.test((document.getElementById('mundo-sigue')?.textContent || '').trim())";
  if (!(await page.waitFor(NACIO, 90000)).ok) throw new Error("no llegó el número");
  await medir(page, "el número listo", TOPES.demas, quien);
  const gano = async (nombre) => {
    await clic(page, "#mundo-sigue");
    if (!(await page.waitFor("!!document.querySelector('.sg.sg-lista')", 60000)).ok) throw new Error(`no salió ${nombre}`);
    await sleep(1500);
    await medir(page, nombre, TOPES.demas, quien);
  };
  await gano("quien ganó, falta un premio");
  await page.eval("(() => { const m = document.querySelector('.sg #mas-resultado'); if (m) m.open = true; return true; })()");
  await sleep(400);
  await medir(page, "quien ganó, con Más abierto", TOPES.demas, quien);
  await clic(page, ".sg [data-cerrar]");
  await sleep(900);
  await medir(page, "de vuelta en la página, falta un premio", TOPES.demas, quien);
  await ventana(page, "#mundo-salieron button", "ventana de a quién le tocó");
  await gano("quien ganó, el último");
  await clic(page, ".sg [data-cerrar]");
  await sleep(900);
  await medir(page, "de vuelta en la página, todo entregado", TOPES.demas, quien);
  if (await seVe(page, "#mundo-lado-todos")) {
    await clic(page, "#mundo-lado-todos");
    if (!(await page.waitFor("!!document.querySelector('.sg .sg-tabla')", 20000)).ok) throw new Error("no se abrió la foto de todos");
    await sleep(1200);
    await medir(page, "todos juntos", TOPES.demas, quien);
  } else falta("todos juntos", "#mundo-lado-todos");
  await page.send("Page.close").catch(() => {});
}

/** Las pantallas de la mesa por momentos, en el orden en que las ve una persona. */
async function medirMomentos(page, { quien, escribir, clic, junta }) {
  const conNombres = junta ? TOPES.mesaJunta : TOPES.fichaLista;
  const premio = (n, texto) =>
    enLaPagina(page, (id, valor) => {
      const p = document.getElementById(id);
      p.value = valor;
      p.dispatchEvent(new Event("input", { bubbles: true }));
      p.focus();
      p.blur();
    }, `momento-premio-${n}`, texto);
  const ventana = async (abrir, nombre, cerrar) => {
    await clic(page, abrir);
    await medir(page, nombre, TOPES.demas, quien);
    await clic(page, cerrar);
  };
  const aLaHoja = async () => {
    if (await seVe(page, "#mesa-plegada-cambiar")) await clic(page, "#mesa-plegada-cambiar");
  };
  await medir(page, "la hoja vacía", TOPES.fichaVacia, quien);
  await ventana("#momento-subir", "ventana Luma o archivo", "#momento-agregar-cerrar");
  await ventana("#momento-qr", "ventana Con QR", "#momento-qr-menu-cerrar");
  await escribir(page, NOMBRES.join("\n"));
  await medir(page, "la hoja con nombres", conNombres, quien);
  await ventana("#momento-agregar", "ventana Traer más", "#momento-agregar-cerrar");
  await clic(page, "#momento-agregar");
  await clic(page, "#momento-agregar-varias");
  await medir(page, "ventana Participaciones", TOPES.demas, quien);
  await clic(page, "#btn-varias-listo");
  await page.eval(A_LA_MESA_JS);
  await medir(page, "la mesa, sin premio", conNombres, quien);
  if (await seVe(page, "#mesa-ficha-modo")) await ventana("#mesa-ficha-modo", "ventana Oficial o Prueba", "#mesa-modo-ventana-cerrar");
  else omitidas.push(`${quien}: la ventana Oficial o Prueba, porque la ficha del modo no se ve`);
  await premio(1, "Un termo");
  await medir(page, "la mesa, con un premio", conNombres, quien);
  await ventana("#mesa-ficha-bases", "ventana Bases", "#mesa-bases-cerrar");
  await clic(page, "#momento-otro-premio");
  await premio(2, "Una bici");
  await medir(page, "la mesa, con dos renglones de premios", junta ? TOPES.mesaJuntaPremios : TOPES.demas, quien);
  for (const [boton, nombre] of [["#btn-turnos", "la mesa en Turnos"], ["#btn-amigo", "la mesa en Amigo secreto"]]) {
    await aLaHoja();
    await clic(page, boton);
    await page.eval(A_LA_MESA_JS);
    await medir(page, nombre, conNombres, quien);
  }
}


const browser = await launch({ port: Number(process.env.CDP_PORT || 9222), width: 1440, height: 900 });
try {
  for (const vista of vistas) {
    for (const lang of idiomas) {
      for (const tema of temas) {
        const quien = `${vista} ${lang} ${tema}`;
        console.log(`\n== ${quien}`);
        const [w, h, mobile] = VISTAS[vista];
        const abrir = async (ruta) => {
          const page = await browser.open("about:blank");
          await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile, screenWidth: w, screenHeight: h });
          // Como lo ve casi todo el mundo. Con el movimiento reducido hay pantallas que escriben otra cosa, y hay máquinas que lo piden de fábrica.
          if (conMundo) await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
          if (mobile) await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }).catch(() => {});
          const [antes, ancla = ""] = ruta.split("#");
          await page.send("Page.navigate", { url: `${BASE}${antes}${antes.includes("?") ? "&" : "?"}lang=${lang}&theme=${tema === "oscuro" ? "dark" : "light"}${ancla ? `#${ancla}` : ""}` });
          await page.waitFor(HERRAMIENTA_ARMADA_JS, 30000);
          await sleep(1200);
          return page;
        };
        const escribir = (page, texto) =>
          enLaPagina(page, (lista) => {
            const t = document.getElementById("ta");
            t.value = lista;
            t.dispatchEvent(new Event("input", { bubbles: true }));
          }, texto);
        const clic = (page, sel) =>
          enLaPagina(page, (selector) => {
            const e = document.querySelector(selector);
            if (!e) throw new Error(`falta ${selector}`);
            e.click();
          }, sel);

        if (conMundo) {
          // Una pantalla que se corta no tapa a las demás.
          await medirElMundo({ abrir, quien, escribir, clic, junta: w >= 900 }).catch((e) => {
            fallas++;
            console.log(`  MAL el recorrido de ${quien} se cortó: ${e instanceof Error ? e.message : e}`);
          });
          continue;
        }
        let page = await abrir("/?red=prueba#sortear");
        if (conMomentos) {
          await medirMomentos(page, { quien, escribir, clic, junta: w >= 900 });
          await page.send("Page.close").catch(() => {});
          continue;
        }
        await medir(page, "ficha vacía", TOPES.fichaVacia, quien);
        await escribir(page, NOMBRES.join("\n"));
        await medir(page, "ficha lista, sin premio", TOPES.fichaLista, quien);
        await page.eval("(() => { const p = document.getElementById('prize'); p.value = '1 libro'; p.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
        await medir(page, "ficha lista", TOPES.fichaLista, quien);
        await clic(page, "#btn-turnos");
        await medir(page, "turnos, lista", TOPES.fichaLista, quien);
        await escribir(page, "");
        await medir(page, "turnos, vacía", TOPES.fichaVacia, quien);
        await clic(page, "#btn-amigo");
        await medir(page, "amigo secreto, vacía", TOPES.fichaVacia, quien);
        await clic(page, "#btn-modo-sorteo");
        await clic(page, "#btn-mas-formas");
        await medir(page, "más formas", TOPES.demas, quien);
        await clic(page, "#luma-q");
        await medir(page, "luma", TOPES.demas, quien);
        await clic(page, "#luma-q");
        await clic(page, "#btn-mas-formas");
        // Cada una desde la ficha lista, como la abre una persona: abrir una no deja abierta la anterior.
        await escribir(page, NOMBRES.join("\n"));
        await clic(page, "#mas-opciones > summary");
        await page.eval("document.getElementById('mas-opciones').scrollIntoView({ block: 'center' }); true");
        await medir(page, "más opciones", TOPES.demas, quien);
        await clic(page, "#btn-varias");
        await page.eval("document.getElementById('sec-participants').scrollIntoView({ block: 'start' }); true");
        await medir(page, "veces por persona", TOPES.demas, quien);
        await clic(page, "#btn-varias-listo");
        await page.eval("scrollTo(0, 0); true");
        await clic(page, "#nw-mas");
        await clic(page, "#nw-mas");
        await clic(page, "#btn-premios-lugar");
        await page.eval("document.activeElement?.blur(); document.getElementById('ganadores-control').scrollIntoView({ block: 'center' }); true");
        await medir(page, "premios distintos", TOPES.demas, quien);
        await page.send("Page.close").catch(() => {});

        page = await abrir("/?stand");
        await sleep(800);
        await medir(page, "el stand", TOPES.demas, quien);
        await page.send("Page.close").catch(() => {});

        page = await abrir("/?equipos#sortear");
        await medir(page, "equipos con cupón", TOPES.demas, quien);
        await page.send("Page.close").catch(() => {});

        page = await abrir("/?red=prueba#mis-sorteos");
        await medir(page, "mis sorteos, sin cuenta", TOPES.demas, quien);
        await page.send("Page.close").catch(() => {});

        page = await abrir("/?red=oficial#sortear");
        await escribir(page, NOMBRES.join("\n"));
        await clic(page, "#btn-freeze");
        if ((await page.waitFor(HAY_VENTANA_JS, 15000)).ok) await medir(page, "entrar con la cuenta", TOPES.demas, quien);
        else throw new Error("no se abrió la ventana de la cuenta");
        await page.send("Page.close").catch(() => {});

        if (sinRed) continue;
        page = await abrir("/?red=prueba&lead=40&instant=1#sortear");
        await escribir(page, NOMBRES.join("\n"));
        // Sin cuenta la tecla abre la entrada: el modo libre arma el mismo recorrido sin sellar en ninguna cadena.
        await page.eval("document.querySelector('#sec-participants .body').classList.remove('locked'); document.getElementById('btn-freeze').removeAttribute('aria-disabled'); document.getElementById('btn-freeze').click(); true");
        if (!(await page.waitFor("document.body.dataset.paso === '3'", 20000)).ok) throw new Error("no se cerró la lista");
        await page.waitFor("!document.querySelector('.modal-back')", 2000);
        // La espera en grande se abre sola solo si el navegador da la pantalla completa: si no, con su botón.
        if (!(await page.eval("!!document.querySelector('.espera')"))) await clic(page, "#btn-espera");
        if ((await page.waitFor("!!document.querySelector('.espera')", 8000)).ok) {
          await page.waitFor("document.querySelector('.espera img')?.complete", 8000);
          await medir(page, "la espera en grande", TOPES.demas, quien);
          await clic(page, ".espera [data-volver]");
          await sleep(700);
        }
        await medir(page, "la lista cerrada", TOPES.demas, quien);
        if (!(await page.waitFor("!document.getElementById('btn-draw').disabled || !!document.querySelector('.pantalla')", 90000)).ok) throw new Error("no llegó el número");
        if (!(await page.eval("!!document.querySelector('.pantalla')"))) await clic(page, "#btn-draw");
        if (!(await page.waitFor("document.body.dataset.paso === '4'", 60000)).ok) throw new Error("no salió el resultado");
        await sleep(2500);
        if (!(await page.eval("!!document.querySelector('.pantalla')"))) {
          await clic(page, "#btn-grande");
          await page.waitFor("!!document.querySelector('.pantalla')", 8000);
          await sleep(900);
        }
        if (await page.eval("!!document.querySelector('.pantalla')")) {
          await medir(page, "el resultado en grande", TOPES.demas, quien);
          await clic(page, ".pantalla [data-cerrar]");
          await sleep(700);
        }
        await page.eval("scrollTo(0, 0); true");
        await medir(page, "el resultado", TOPES.demas, quien);
        // Más, abierto como lo abre una persona, con su final pegado al borde de abajo: es cuando más se ve de lo de arriba.
        await clic(page, "#mas-resultado > summary");
        await page.eval("document.getElementById('mas-resultado').scrollIntoView({ block: 'end' }); true");
        await medir(page, "el resultado, con Más abierto", TOPES.demas, quien);
        await clic(page, "#mas-resultado > summary");
        await page.eval("scrollTo(0, 0); true");
        await clic(page, "#btn-otro-juego");
        await sleep(600);
        await medir(page, "verlo con otro juego", TOPES.demas, quien);
        await page.send("Page.close").catch(() => {});
      }
    }
  }
} catch (e) {
  console.error("No se pudo medir:", e instanceof Error ? e.message : e);
  fallas++;
} finally {
  await browser.close();
}
console.log(`\n${filas.length} pantallas medidas, ${fallas ? `${fallas} con algo para recortar` : "todas en su tope"}.`);
// Lo que este medidor no abre: que el verde no se lea como si lo cubriera.
console.log("No mide: la ficha con la cuenta lista (los sorteos que quedan, Ya entraste, proteger la cuenta), el sello que falla, el aviso de la red, la ventana de entrar con Google y el pliegue Qué se guarda de Mis sorteos.");
if (conMomentos) console.log("Tampoco mide, con --ficha momentos: la lista cerrada, la espera, el resultado ni el premio que sigue. Se miran corriéndolo sin el parámetro.");
for (const o of omitidas) console.log(`Se omitió, ${o}.`);
process.exit(fallas ? 1 : 0);
