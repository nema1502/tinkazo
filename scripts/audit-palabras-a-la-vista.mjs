/**
 * El medidor de texto: cuántas palabras se ven en cada pantalla de la herramienta (docs/ux.md, "El presupuesto de texto").
 *
 *   CDP_PORT=9811 node scripts/audit-palabras-a-la-vista.mjs --base http://localhost:4173 \
 *     [--vistas celular,compu] [--idiomas es,en] [--temas claro,oscuro] [--sin-red] [--detalle]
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
 * La lista cerrada, la espera y el resultado se miran en el modo libre (sin cuenta y sin sellar en ninguna cadena), con el
 * número público de verdad: hace falta internet. Con --sin-red se miran solo las pantallas de antes de sellar.
 *
 * Las pantallas del piloto de entrar y Tu cuenta (#662) se miran en su muestra, que sirve `pnpm dev` y no viaja en el sitio:
 * con --cuenta http://localhost:5173 se suman la ventana de entrar con Google (y su fallo), el correo en la misma ventana (sus dos
 * pasos), las cuatro pantallas de la llave de acceso (la oferta, primero Google, guardando y Listo) y Tu cuenta con la fila de la
 * llave, con y sin ella. Con --solo-cuenta se miran solo esas.
 */
import { launch, sleep } from "./lib/browser.mjs";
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
const sinRed = args.includes("--sin-red");
const CUENTA = arg("cuenta", "").replace(/\/$/, "");
const soloCuenta = args.includes("--solo-cuenta");
if (soloCuenta && !CUENTA) {
  console.error("--solo-cuenta pide --cuenta con la dirección de pnpm dev (por ejemplo http://localhost:5173).");
  process.exit(2);
}
/** Las pantallas del piloto de entrar y Tu cuenta, en su muestra (`muestras/cuenta.html`). */
const PANTALLAS_DE_LA_CUENTA = ["A1", "A1-falla", "A1-app", "A2", "A2-codigo", "A3", "A3-sin", "A4", "A5", "A6", "A7", "A11", "A11-lista"];
const VISTAS = { celular: [390, 844, true], "celular-chico": [360, 640, true], tablet: [768, 1024, true], compu: [1440, 900, false], laptop: [1280, 720, false] };
const vistas = arg("vistas", "celular,laptop").split(",");
const desconocida = vistas.find((v) => !VISTAS[v]);
if (desconocida) {
  console.error(`No existe la vista ${desconocida}. Están: ${Object.keys(VISTAS).join(", ")}`);
  process.exit(2);
}

const NOMBRES = "Ana Quispe,Beto Mamani,Carla Flores,Diego Rojas,Elena Condori,Fabián Limachi,Gabriela Villca,Hugo Vargas,Isabel Choque,Jorge Mamani,Karen Torrez,Luis Condori,Miguel Arce,Nadia Peña,Oscar Limachi,Pablo Gutiérrez,Paola Mendoza,Rodrigo Peña,Rosa Mamani,Sofía Limachi,Tomás Villca,Valeria Torrez,Wara Choque,Ximena Rojas,Andrés Villca".split(",");

const filas = [];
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
          if (mobile) await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }).catch(() => {});
          const [antes, ancla = ""] = ruta.split("#");
          await page.send("Page.navigate", { url: `${BASE}${antes}${antes.includes("?") ? "&" : "?"}lang=${lang}&theme=${tema === "oscuro" ? "dark" : "light"}${ancla ? `#${ancla}` : ""}` });
          await page.waitFor("document.readyState === 'complete'", 30000);
          await sleep(1200);
          return page;
        };
        const escribir = (page, texto) => page.eval(`(() => { const t = document.getElementById('ta'); t.value = ${JSON.stringify(texto)}; t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
        const clic = (page, sel) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('falta ${sel}'); e.click(); return true; })()`);

        if (CUENTA) {
          for (const pantalla of PANTALLAS_DE_LA_CUENTA) {
            // La página se cierra siempre, y una muestra que no se arma es una falla de esa pantalla, no una caída del auditor.
            const page = await browser.open("about:blank");
            try {
              await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile, screenWidth: w, screenHeight: h });
              if (mobile) await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }).catch(() => {});
              await page.send("Page.navigate", { url: `${CUENTA}/muestras/cuenta.html?pantalla=${pantalla}&lang=${lang}&theme=${tema === "oscuro" ? "dark" : "light"}` });
              if (!(await page.waitFor("window.listo === true", 60000)).ok) {
                fallas++;
                console.log(`  MAL no se armó la muestra de cuenta, ${pantalla}`);
                continue;
              }
              await medir(page, `cuenta, ${pantalla}`, TOPES.demas, quien);
            } finally {
              await page.send("Page.close").catch(() => {});
            }
          }
          if (soloCuenta) continue;
        }

        let page = await abrir("/?red=prueba#sortear");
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
        if ((await page.waitFor("document.querySelector('.modal-back')", 15000)).ok) await medir(page, "entrar con la cuenta", TOPES.demas, quien);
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
console.log(`No mide: la ficha con la cuenta lista (los sorteos que quedan, Ya entraste, proteger la cuenta), el sello que falla, el aviso de la red${CUENTA ? "" : ", la ventana de entrar con Google y las pantallas de la llave (con --cuenta sí)"} y el pliegue Qué se guarda de Mis sorteos.`);
process.exit(fallas ? 1 : 0);
