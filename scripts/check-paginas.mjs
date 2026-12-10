/**
 * Las páginas de lectura, revisadas como las mira alguien: en los dos temas,
 * en celular y en los dos idiomas. Y las que se abren desde un enlace:
 * verificar, evento, el enlace corto y el de cada persona en un Amigo
 * secreto (ver `HERRAMIENTAS`).
 *
 * Comprueba lo que se rompe en silencio cuando se agrega una sección: una
 * imagen que no está, un texto sin traducir (queda vacío al cambiar de idioma),
 * scroll horizontal en celular, o un enlace del pie que apunta a una página que
 * no existe. Y la entrada de las empresas de la cabecera y del pie (issue 309),
 * que se ve solo con las campañas abiertas: con el sitio construido sin ellas
 * ninguna pieza se ve, y con ellas cada una se ve donde va
 * (`lib/entrada-empresas.mjs`).
 *
 * El pie de hoy (issue 266) lleva cinco enlaces a la vista y el resto plegado en
 * un `<details>` con el título Más páginas, que sigue en el HTML para los
 * buscadores: se exige que el pie lleve a todas las páginas y que cada enlace
 * mida 44 px, y los de adentro se miden con el plegado abierto, que cerrado un
 * enlace escondido mide 0 px y no se distingue de uno que se rompió.
 *
 * Uso:
 *   pnpm preview &                     # sirve dist/ en :4173
 *   node scripts/check-paginas.mjs     # o: pnpm check:paginas
 *   node scripts/check-paginas.mjs --base http://localhost:5173
 */

import { launch, sleep } from "./lib/browser.mjs";
import { SONDA_ENTRADA_EMPRESAS, evaluarEntradaEmpresas, sinEmpresas } from "./lib/entrada-empresas.mjs";
import { emitirJson } from "./lib/resumen.mjs";

const args = process.argv.slice(2);
const base = (() => {
  const i = args.indexOf("--base");
  return i >= 0 && args[i + 1] ? args[i + 1] : "http://localhost:4173";
})();

const PAGINAS = ["juegos", "como-funciona", "historia", "seguridad", "precios", "terminos", "sorteo-para-meetup", "sorteo-en-clase", "sorteo-verificable", "ruleta-de-nombres", "sorteo-para-eventos", "marca"];
const VISTAS = [
  { tema: "dark", ancho: 1280, alto: 900, como: "escritorio" },
  { tema: "light", ancho: 1280, alto: 900, como: "escritorio" },
  { tema: "dark", ancho: 390, alto: 844, como: "celular" },
];

/**
 * Las páginas que se abren desde un enlace: verificar, evento y la del enlace
 * corto (c.html). No son de lectura: su pie no lleva a las páginas de sorteo y
 * su titular lo escribe el script. Se miran igual, en los dos temas, en celular y en inglés, con lo que
 * se les rompió alguna vez (revisión visual, 21 de octubre de 2026): con
 * `?theme=` verificar no cambiaba de tema, en el celular los pasos para
 * rehacerlo se cortaban contra el borde, y con un enlace roto el titular del
 * evento quedaba en español también en inglés.
 *
 * El comprobante de verificar es el de los vectores de prueba (la lista de
 * ejemplo y una ronda real con su firma), sin anclar: se rehace entero en el
 * navegador, sin red. El evento va sin enlace, que es el caso del error, y el
 * enlace corto también: abierta sin id ni clave, la página dice que el enlace
 * no se puede abrir sin salir a la red.
 */
const COMPROBANTE = "r" + Buffer.from(JSON.stringify({
  v: 2,
  names: [
    "María Quispe", "Jorge Mamani", "Lucía Flores", "Carlos Choque", "Ana Vargas", "Diego Rojas",
    "Elena Condori", "Pablo Gutiérrez", "Sofía Aguilar", "Rodrigo Peña", "Valeria Torrez", "Miguel Arce",
    "Camila Suárez", "Andrés Villca", "Paola Mendoza", "Franco Ibáñez", "Daniela Cruz", "Óscar Limachi",
  ],
  round: 32254977,
  signature: "a77a689daae687c7b16e6f9388d4ebbb7b368d09d7a6c33ad1dfd75d32e4114cfbdcf3e2cc54f4fee659abf2ac7ef9ac",
}), "utf8").toString("base64url");
/**
 * El enlace de una persona en un Amigo secreto (confirmar.html): solo su parte, sin comprimir, igual que lo arma la
 * página sin compresión. Se mira con este enlace bueno y con uno roto (`#rx`). En el bueno el titular grande es el
 * nombre de a quién le regala, que no cambia con el idioma: lo que se traduce es la línea de arriba (`titular`). En el
 * roto, el regalo tiene que quedar escondido (`oculto`) y el titular es el del aviso.
 */
const ENLACE_AMIGO = "r" + Buffer.from(JSON.stringify({
  v: 1, kind: "amigo", round: 32254977, from: "Ana Vargas", to: "Jorge Mamani", prize: "Amigo secreto de la oficina",
}), "utf8").toString("base64url");
const HERRAMIENTAS = [
  {
    p: "verificar",
    hash: `#${COMPROBANTE}`,
    listo: "!/working/.test(document.getElementById('verdict').className) && document.getElementById('v-steps').textContent.length > 0",
  },
  { p: "evento", hash: "", listo: "!/working/.test(document.getElementById('ev-veredicto').className)" },
  { p: "c", hash: "", listo: "!!document.body.dataset.estado && document.body.dataset.estado !== 'abriendo'" },
  // La vuelta de la verificación de identidad de la compra con QR: suelta, sin nada del sitio, en public/.
  { p: "verificado", hash: "", listo: "document.body.dataset.listo === '1'" },
  // La página del celular de una campaña, con su demostración: sin sala, sin Google y sin red, y abre aunque la bandera
  // de las campañas esté apagada. `consulta` suma el parámetro de la demostración a la dirección.
  { p: "participar", consulta: "&demo=campana", hash: "", listo: "!!document.querySelector('#cmp-saber .primary')" },
  { p: "confirmar", hash: `#${ENLACE_AMIGO}`, titular: "#c-para", listo: "!document.getElementById('c-ok').hidden" },
  {
    p: "confirmar",
    hash: "#rx",
    oculto: "#c-ok",
    listo: "!document.getElementById('c-error').hidden && document.getElementById('c-ok').hidden",
  },
];

let fallos = 0;
const registro = [];
const check = (ok, que, detalle = "") => {
  registro.push({ nombre: que, ok, detalle });
  if (!ok) fallos++;
  console.log(`  ${ok ? "✓" : "✗"} ${que}${detalle ? ` · ${detalle}` : ""}`);
};

/**
 * Abre el resto del pie, que va plegado en un `<details>` (issue 266), y dice cuántos plegados había.
 * Cerrado, lo de adentro mide 0 px de alto: un enlace escondido no se distingue de uno roto. Se mide
 * abierto, como lo abre quien busca una página.
 */
const abrirElPlegado = (page) =>
  page.eval(`(() => {
    const plegados = [...document.querySelectorAll('footer .pies details')];
    for (const d of plegados) d.open = true;
    return plegados.length;
  })()`);

const browser = await launch({ port: Number(process.env.CDP_PORT || 9351), width: 1280, height: 900 });
try {
  for (const p of PAGINAS) {
    console.log(`\n${p}.html`);
    for (const { tema, ancho, alto, como } of VISTAS) {
      const page = await browser.open(`${base}/${p}.html?theme=${tema}`);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: ancho, height: alto, deviceScaleFactor: 1, mobile: ancho < 500,
      });
      // Sin esperar la carga, `document.body` puede no existir todavía: la
      // revisión se caía en la segunda vista de la misma página.
      await page.waitFor("document.readyState === 'complete' && !!document.body", 20000);
      // Las imágenes son `loading="lazy"`: sin bajar hasta el final, las de
      // abajo figuran como no cargadas sin estar rotas. Y se baja de a una
      // pantalla, como quien lee: saltando directo al final, en un celular
      // las del medio de una página larga nunca entraban en pantalla.
      // Hasta 90 pantallas: la página de marca mide unas 44 en un celular, y con 40
      // las imágenes del final quedaban sin pedir y se contaban como rotas.
      for (let i = 0; i < 90; i++) {
        const fin = await page.eval("window.scrollBy(0, window.innerHeight); window.innerHeight + window.scrollY >= document.body.scrollHeight - 2");
        await sleep(120);
        if (fin === true || fin === "true") break;
      }
      // Recién abiertas, con el navegador todavía tibio, alguna imagen sigue en
      // vuelo cuando se cuenta y figuraba como rota sin estarlo (siempre la
      // primera página, la primera pantalla). Antes de contar se espera a que
      // todas las pedidas terminen, cargadas o con error, hasta 10 segundos.
      // Si alguna sigue sin terminar, se vuelve arriba de a una pantalla, como
      // quien relee, y se espera otra vez antes de contarla como colgada. Ese
      // reintento nació de la carrera del tema forzado: pagina.ts corre con el
      // HTML ya abierto y el navegador podía haber pedido ya la versión del
      // sistema. Desde que fijarElTema deja cada captura con una sola fuente, la
      // del tema, esa carrera no debería darse, y el reintento queda como red de
      // seguridad para una imagen lenta. Por eso avisa en la consola cada vez que
      // entra: si vuelve a hacer falta, el arreglo del tema dejó de funcionar y
      // el aviso no puede quedar tapado por una corrida en verde. La carrera en
      // sí, sin reintento y con diez recargas sin caché, la mira
      // check-tema-capturas.mjs.
      await page.waitFor("[...document.images].every((i) => i.complete)", 10000);
      // Primero se cuentan los enlaces que se ven con el pie cerrado, que son los cinco del issue 266, y
      // después se abre el resto: lo de adentro no tiene alto hasta que el plegado se abre, y el blanco de
      // toque de 44 px se mide ahí, como lo mide una persona que busca una página.
      const aLaVista = await page.eval(
        "[...document.querySelectorAll('.pies > a')].filter((a) => a.getClientRects().length > 0).length",
      );
      const plegados = await abrirElPlegado(page);
      const mirar = async () => JSON.parse(await page.eval(`JSON.stringify((() => {
        const pedidas = [...document.images];
        const rotas = pedidas.filter((i) => i.complete && i.naturalWidth === 0)
          .map((i) => (i.currentSrc || i.getAttribute("src") || "(sin src)").slice(0, 120));
        const colgadas = pedidas.filter((i) => !i.complete)
          .map((i) => ((i.getAttribute("src") || "(sin src)").slice(0, 120)));
        return {
          titulo: document.title,
          desborde: document.documentElement.scrollWidth - window.innerWidth,
          total: pedidas.length,
          rotas: rotas.length,
          cualesRotas: rotas.slice(0, 5).join(" | "),
          colgadas: colgadas.length,
          cualesColgadas: colgadas.slice(0, 5).join(" | "),
          vacios: [...document.querySelectorAll('[data-i], [data-i-html]')].filter(e => !e.textContent.trim()).length,
          enlaces: [...document.querySelectorAll('.pies a')].map((a) => a.getAttribute('href')),
          // Todos menos Para empresas escondido: con las campañas cerradas sigue en el pie sin verse y no se toca. Cualquier otro enlace escondido por error mide 0 y falla.
          toque: [...document.querySelectorAll('.pies a')].filter(a => !a.hasAttribute('data-campana-enlace') || a.getClientRects().length > 0).every(a => a.getBoundingClientRect().height >= 44),
        };
      })())`));
      let r = await mirar();
      if (r.colgadas > 0) {
        console.log(`  ! ${p}.html ${tema} ${como}: entró el reintento, ${r.colgadas} de ${r.total} imágenes seguían sin terminar (${r.cualesColgadas})`);
        for (let i = 0; i < 90; i++) {
          const inicio = await page.eval("window.scrollBy(0, -window.innerHeight); window.scrollY <= 0");
          await sleep(120);
          if (inicio === true || inicio === "true") break;
        }
        await page.waitFor("[...document.images].every((i) => i.complete)", 10000);
        r = await mirar();
        console.log(`    ${r.colgadas === 0 ? "el reintento las dejó cargadas" : `el reintento no alcanzó, quedan ${r.colgadas}`}`);
      }
      const etiqueta = `${tema} ${como}`;
      check(!!r.titulo, `${etiqueta}: tiene título`, r.titulo);
      check(r.desborde <= 1, `${etiqueta}: sin scroll horizontal`, `${r.desborde}px`);
      check(r.rotas === 0, `${etiqueta}: sin imágenes rotas`, r.rotas ? `${r.rotas} de ${r.total}: ${r.cualesRotas}` : `${r.total} imágenes`);
      check(r.colgadas === 0, `${etiqueta}: las imágenes terminan de cargar`, r.colgadas ? `${r.colgadas} de ${r.total} sin terminar: ${r.cualesColgadas}` : `${r.total} imágenes`);
      check(r.vacios === 0, `${etiqueta}: sin textos sin traducir`);
      // Cada página de lectura, más el código. Se compara contra la lista de
      // arriba y no contra un número: con un número, agregar una página
      // obligaba a acordarse de cambiarlo acá. Para empresas se cuenta aparte,
      // con la entrada de la cabecera: se ve o no según la bandera.
      const faltan = PAGINAS.filter((p) => !r.enlaces.includes(`/${p}.html`));
      const propios = sinEmpresas(r.enlaces);
      check(faltan.length === 0 && propios.length === PAGINAS.length + 3, `${etiqueta}: el pie lleva a todas`, faltan.length ? `falta ${faltan.join(", ")}` : `${propios.length} enlaces y ${r.enlaces.length - propios.length} a la campaña`);
      // Cinco a la vista, que sin las campañas abiertas son cuatro: Para empresas no se ve, no se esconde un
      // enlace de más. El resto, adentro del plegado, se cuenta con el pie abierto.
      check(
        plegados === 1 && aLaVista >= 4 && aLaVista <= 5 && r.enlaces.length > aLaVista,
        `${etiqueta}: cinco enlaces a la vista y el resto plegado`,
        `${aLaVista} a la vista, ${plegados} plegado y ${r.enlaces.length} en total`,
      );
      const empresas = evaluarEntradaEmpresas(JSON.parse(await page.eval(SONDA_ENTRADA_EMPRESAS)));
      check(empresas.ok, `${etiqueta}: la entrada de las empresas, en la cabecera y en el pie`, empresas.detalle);
      if (como === "celular") check(r.toque, `${etiqueta}: blancos de toque de 44 px`);
      check(page.exceptions.length === 0, `${etiqueta}: sin excepciones`, page.exceptions[0] ?? "");
    }
    // Y en inglés: si una clave falta, el texto queda en español y se nota acá.
    const en = await browser.open(`${base}/${p}.html?lang=en`);
    await sleep(1200);
    const ingles = await en.eval(`document.querySelector('h1')?.textContent || ''`);
    check(ingles.length > 0, "inglés: el titular está traducido", ingles);
  }

  for (const { p, consulta = "", hash, listo, titular: deTitular = "h1", oculto = "" } of HERRAMIENTAS) {
    // Dos filas de la misma página (el enlace bueno y el roto) se distinguen por el principio del fragmento.
    console.log(`\n${p}.html${hash ? ` ${hash.slice(0, 12)}` : ""}`);
    let titular = "";
    let titulo = "";
    for (const { tema, ancho, alto, como } of VISTAS) {
      const page = await browser.open("about:blank");
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: ancho, height: alto, deviceScaleFactor: 1, mobile: ancho < 500,
      });
      // Estas páginas siguen el idioma del navegador (un enlace compartido se abre
      // en el idioma de quien lo recibe): el castellano se pide explícito, porque
      // el Chrome de la CI está en inglés y el titular salía igual en los dos.
      await page.send("Page.navigate", { url: `${base}/${p}.html?theme=${tema}&lang=es${consulta}${hash}` });
      await page.waitFor("document.readyState === 'complete' && !!document.body", 20000);
      const termino = await page.waitFor(listo, 30000);
      await sleep(500);
      // Como arriba: antes de contar se espera a que las imágenes pedidas
      // terminen, hasta 10 segundos. La que sigue sin terminar se cuenta
      // aparte, como colgada, y no como rota.
      await page.waitFor("[...document.images].every((i) => i.complete)", 10000);
      await abrirElPlegado(page);
      const r = JSON.parse(await page.eval(`JSON.stringify((() => {
        const pedidas = [...document.images];
        const rotas = pedidas.filter((i) => i.complete && i.naturalWidth === 0)
          .map((i) => (i.currentSrc || i.getAttribute("src") || "(sin src)").slice(0, 120));
        const colgadas = pedidas.filter((i) => !i.complete)
          .map((i) => ((i.getAttribute("src") || "(sin src)").slice(0, 120)));
        return {
          titulo: document.title,
          titular: document.querySelector(${JSON.stringify(deTitular)})?.textContent || '',
          oculto: (() => {
            const e = ${oculto ? `document.querySelector(${JSON.stringify(oculto)})` : "null"};
            return !e || getComputedStyle(e).display === 'none';
          })(),
          tema: document.documentElement.dataset.theme || '',
          desborde: document.documentElement.scrollWidth - window.innerWidth,
          total: pedidas.length,
          rotas: rotas.length,
          cualesRotas: rotas.slice(0, 5).join(" | "),
          colgadas: colgadas.length,
          cualesColgadas: colgadas.slice(0, 5).join(" | "),
          vacios: [...document.querySelectorAll('[data-i], [data-i-html]')].filter(e => !e.textContent.trim()).length,
          enlaces: [...document.querySelectorAll('.pies a')].map((a) => a.getAttribute('href')),
          toque: [...document.querySelectorAll('.pies a')].filter(a => !a.hasAttribute('data-campana-enlace') || a.getClientRects().length > 0).every(a => a.getBoundingClientRect().height >= 44),
          pasos: (() => { const e = document.getElementById('v-steps'); return e ? e.scrollWidth - e.clientWidth : 0; })(),
        };
      })())`));
      if (!titular) titular = r.titular;
      if (!titulo) titulo = r.titulo;
      const etiqueta = `${tema} ${como}`;
      check(termino.ok, `${etiqueta}: termina de revisar`);
      if (oculto) check(r.oculto, `${etiqueta}: ${oculto} no se ve`);
      check(!!r.titulo, `${etiqueta}: tiene título`, r.titulo);
      check(r.tema === tema, `${etiqueta}: ?theme= se aplica`, r.tema || "(sin data-theme)");
      check(r.desborde <= 1, `${etiqueta}: sin scroll horizontal`, `${r.desborde}px`);
      check(r.rotas === 0, `${etiqueta}: sin imágenes rotas`, r.rotas ? `${r.rotas} de ${r.total}: ${r.cualesRotas}` : `${r.total} imágenes`);
      check(r.colgadas === 0, `${etiqueta}: las imágenes terminan de cargar`, r.colgadas ? `${r.colgadas} de ${r.total} sin terminar: ${r.cualesColgadas}` : `${r.total} imágenes`);
      check(r.vacios === 0, `${etiqueta}: sin textos sin traducir`);
      const ajenas = r.enlaces.filter((h) => h.startsWith("/") && !PAGINAS.some((q) => h === `/${q}.html`));
      check(r.enlaces.length > 0 && ajenas.length === 0, `${etiqueta}: el pie lleva a páginas que existen`, ajenas.join(", "));
      if (p === "verificar") check(r.pasos <= 1, `${etiqueta}: los pasos para rehacerlo no se cortan`, `${r.pasos}px de más`);
      if (como === "celular") check(r.toque, `${etiqueta}: blancos de toque de 44 px`);
      check(page.exceptions.length === 0, `${etiqueta}: sin excepciones`, page.exceptions[0] ?? "");
      await page.send("Page.close").catch(() => {});
    }
    // En inglés el titular lo pone el script: tiene que cambiar de idioma.
    const en = await browser.open(`${base}/${p}.html?lang=en${consulta}${hash}`);
    await en.waitFor(listo, 30000);
    await sleep(500);
    const ingles = await en.eval(`document.querySelector(${JSON.stringify(deTitular)})?.textContent || ''`);
    check(ingles.length > 0 && ingles !== titular, "inglés: el titular está traducido", `${ingles} · en español: ${titular}`);
    // La que pide su título por clave (data-titulo-clave) lo cambia de idioma: sin la clave quedaba en castellano.
    const enTitulo = JSON.parse(await en.eval("JSON.stringify([document.title, !!document.documentElement.dataset.tituloClave])"));
    if (enTitulo[1]) check(enTitulo[0] !== titulo, "inglés: el título de la pestaña está traducido", `${enTitulo[0]} · en español: ${titulo}`);
    await en.send("Page.close").catch(() => {});
  }
} finally {
  await browser.close();
}

console.log(fallos ? `\nRECHAZADO: ${fallos} comprobaciones` : "\nAPROBADO: las páginas de lectura están sanas");
emitirJson({ auditor: "check-paginas", objetivo: "paginas", checks: registro });
process.exit(fallos ? 1 : 0);
