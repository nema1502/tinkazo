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
 * El pie de hoy (issue 266) lleva a la vista Juegos, Cómo funciona, Precios,
 * Para empresas (con las campañas abiertas), Términos y Contanos qué mejorar, y
 * el resto plegado en un `<details>` con el título Más páginas, que sigue en el
 * HTML para los buscadores. Se exige que el pie lleve a todas las páginas, y el
 * pie se mide cerrado, que es lo que ve casi todo el mundo, y abierto, como lo
 * abre quien busca una página: el desborde, los enlaces cortados y, en el
 * celular, los blancos de toque de 44 px. Cerrado, la opinión tiene que verse y
 * la página actual no puede quedar escondida (`lib/pie-corto.mjs`). Se mide
 * también en inglés, a 320 y 390 px. Si la última fila queda con un enlace solo
 * que se podía evitar, sale un aviso con ! que no hace fallar.
 *
 * Uso:
 *   pnpm preview &                     # sirve dist/ en :4173
 *   node scripts/check-paginas.mjs     # o: pnpm check:paginas
 *   node scripts/check-paginas.mjs --sin-enlace --base <url del armado con la llave>   # solo la de costos
 *   node scripts/check-paginas.mjs --base http://localhost:5173
 *   node scripts/check-paginas.mjs --parte 2/3   # la segunda de tres partes, para repartirlas en varias máquinas
 */

import { fileURLToPath } from "node:url";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { ANCHOS_DE_LA_TARJETA, PANTALLAS_DE_LA_LUNA, PANTALLAS_DE_LA_TECLA, SONDA_LUNA, SONDA_TARJETAS, SONDA_TECLA, evaluarLuna, evaluarTarjetas, evaluarTecla } from "./lib/dibujo-del-blog.mjs";
import { paginasDelBlog } from "./lib/direcciones-del-sitio.mjs";
import { evaluarEnlacesDelPie, HREFS_BLOG } from "./lib/enlaces-del-pie.mjs";
import { SONDA_ENTRADA_EMPRESAS, evaluarEntradaEmpresas } from "./lib/entrada-empresas.mjs";
import { mirarLaLista } from "./lib/idioma.mjs";
import { laParte } from "./lib/partes.mjs";
import { SONDA_PIE_CORTO, evaluarPieCorto } from "./lib/pie-corto.mjs";
import { emitirJson } from "./lib/resumen.mjs";

const args = process.argv.slice(2);
const base = (() => {
  const i = args.indexOf("--base");
  return i >= 0 && args[i + 1] ? args[i + 1] : "http://localhost:4173";
})();

const PAGINAS = ["juegos", "como-funciona", "historia", "seguridad", "precios", "terminos", "sorteo-para-meetup", "sorteo-en-clase", "sorteo-verificable", "ruleta-de-nombres", "sorteo-para-eventos", "marca"];
/**
 * Las de lectura que se publican sin enlaces y sin que los buscadores las muestren, y solo en el armado con la llave de quien organiza
 * (`VITE_LLAVE`): con `--sin-enlace` se miran ellas y nada más, contra ese armado. Se miran igual que las otras (imágenes, traducciones, celular,
 * temas, blancos de toque y el pie, que tiene que ser el completo, con el enlace a cada página de PAGINAS), pero ninguna otra
 * página las enlaza: su nombre no está en PAGINAS, así que no se les pide a los pies. Al mostrarla, pasa a PAGINAS junto con
 * su enlace en el pie de todas (ver el comentario de su HTML).
 */
const SIN_ENLACE = ["costos"];
const SOLO_SIN_ENLACE = args.includes("--sin-enlace");
/** Qué parte de las páginas se mira (`2/3`). Sin pedir una, todas. */
const PARTE = args.includes("--parte") ? args[args.indexOf("--parte") + 1] || "?" : "";
/** El blog: la lista y cada entrada, leídas de su carpeta, en sus dos direcciones. Una entrada nueva se mira sola. En inglés, con su nombre en inglés. */
const BLOG = paginasDelBlog(fileURLToPath(new URL("..", import.meta.url)));
/** El idioma de una página del blog: el de su dirección, sin importar el del navegador (#780). */
const idiomaDelBlog = (p) => (p.startsWith("en/") ? "en" : "es");
const VISTAS = [
  { tema: "dark", ancho: 1280, alto: 900, como: "escritorio" },
  { tema: "light", ancho: 1280, alto: 900, como: "escritorio" },
  { tema: "dark", ancho: 390, alto: 844, como: "celular" },
];
/**
 * Las páginas de lectura se miran además a 1440 px, con un solo tema: desde ese ancho la entrada de las empresas de la
 * cabecera dice el nombre largo (Para empresas) y por debajo el corto (Empresas), que es la regla base de la hoja. A 1280 px
 * solo se ve el corto, así que sin esta vista un cambio que rompiera el nombre largo pasaba en verde (issue 308).
 */
const VISTAS_LECTURA = [...VISTAS, { tema: "dark", ancho: 1440, alto: 900, como: "escritorio de 1440 px" }];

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
    // Abrir un sorteo arranca su show (docs/ux.md, principio 12): acá se mira la página de después.
    consulta: "&instant=1",
    hash: `#${COMPROBANTE}`,
    listo: "!/working/.test(document.getElementById('verdict').className) && document.getElementById('v-steps').textContent.length > 0",
  },
  { p: "evento", hash: "", listo: "!/working/.test(document.getElementById('ev-veredicto').className)" },
  { p: "c", hash: "", listo: "!!document.body.dataset.estado && document.body.dataset.estado !== 'abriendo'" },
  // El celular de quien sigue el sorteo, sin enlace: dice que no abre, con la misma cara, sin salir a la red. Es una pantalla entera,
  // como el show, y no lleva pie: lo que tiene que haber es el botón para seguir.
  { p: "vivo", hash: "", sinPie: "#vivo .vv-tecla", titular: ".vv-dice-hola h1", listo: "document.getElementById('vivo').dataset.cara === 'aviso'" },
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

/** Lo que conviene mirar pero no hace fallar: se cuenta aparte y queda en el registro como aprobado. */
let avisos = 0;
const avisar = (que, detalle) => {
  avisos++;
  registro.push({ nombre: que, ok: true, detalle: `aviso: ${detalle}` });
  console.log(`  ! ${que} · ${detalle}`);
};

/**
 * El pie, medido cerrado y abierto (issue 266): cada comprobación de `lib/pie-corto.mjs` con la etiqueta de la vista. La
 * sonda deja el plegado como estaba. La de un enlace solo en la última fila, cuando se podía evitar, es un aviso.
 */
const mirarElPie = async (page, etiqueta, como) => {
  const pie = JSON.parse(await page.eval(SONDA_PIE_CORTO));
  for (const c of evaluarPieCorto(pie, { celular: como === "celular" })) {
    if (c.aviso) avisar(`${etiqueta}: ${c.que}`, c.detalle);
    else check(c.ok, `${etiqueta}: ${c.que}`, c.detalle);
  }
};

/**
 * El pie en inglés, en los dos anchos de celular más angostos que se miran: los nombres cambian de largo (Tell us what to
 * improve es más largo que Contanos qué mejorar) y la fila se arma distinta. La página ya está abierta en inglés.
 */
const mirarElPieEnIngles = async (page) => {
  for (const [ancho, alto] of [[320, 640], [390, 844]]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: 1, mobile: true });
    await sleep(300);
    await mirarElPie(page, `inglés ${ancho} px`, "celular");
  }
};

/** Los dibujos del blog en los tamaños donde se rompen (`lib/dibujo-del-blog.mjs`): la luna y las letras, la tecla y la imagen de cada tarjeta. */
const mirarElDibujo = async (p) => {
  const page = await browser.open("about:blank");
  const medir = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await medir(...PANTALLAS_DE_LA_LUNA[0]);
  await page.send("Page.navigate", { url: `${base}/${p}.html?theme=dark` });
  await page.waitFor("document.readyState === 'complete' && !!document.querySelector('.bl-mundo')", 20000);
  for (const [ancho, alto] of PANTALLAS_DE_LA_LUNA) {
    await medir(ancho, alto);
    await sleep(300);
    const luna = evaluarLuna(JSON.parse(await page.eval(SONDA_LUNA)));
    check(luna.ok, `${ancho} px: la luna no pasa por detrás de las letras`, luna.detalle);
  }
  // Con el movimiento ya terminado, que dura menos de cinco segundos.
  if (!p.endsWith("blog/index")) await page.waitFor("document.getAnimations().every((a) => a.playState !== 'running')", 8000);
  for (const [ancho, alto] of p.endsWith("blog/index") ? [] : PANTALLAS_DE_LA_TECLA) {
    await medir(ancho, alto);
    await sleep(300);
    const tecla = evaluarTecla(JSON.parse(await page.eval(SONDA_TECLA)));
    check(tecla.ok, `${ancho} por ${alto}: la tecla de la primera pantalla se ve entera y se puede tocar`, tecla.detalle);
  }
  if (p.endsWith("blog/index")) {
    await page.eval("for (const i of document.images) i.loading = 'eager'");
    await page.waitFor("[...document.images].every((i) => i.complete && i.naturalWidth > 0)", 10000);
    for (const ancho of ANCHOS_DE_LA_TARJETA) {
      await medir(ancho, 900);
      await sleep(300);
      const tarjetas = evaluarTarjetas(JSON.parse(await page.eval(SONDA_TARJETAS)));
      check(tarjetas.ok, `${ancho} px: la imagen de la tarjeta se ve con toda su gente`, tarjetas.detalle);
    }
  }
  await page.send("Page.close").catch(() => {});
};

const browser = await launch({ port: Number(process.env.CDP_PORT || 9351), width: 1280, height: 900 });
try {
  for (const p of laParte(SOLO_SIN_ENLACE ? SIN_ENLACE : [...PAGINAS, ...BLOG], PARTE)) {
    console.log(`\n${p}.html`);
    for (const { tema, ancho, alto, como } of VISTAS_LECTURA) {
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
      // De un salto y no deslizando: con el desplazamiento suave de la hoja, en una máquina lenta cada paso quedaba corto.
      for (let i = 0; i < 90; i++) {
        const fin = await page.eval("window.scrollBy({ top: window.innerHeight, behavior: 'instant' }); window.innerHeight + window.scrollY >= document.body.scrollHeight - 2");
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
        };
      })())`));
      let r = await mirar();
      if (r.colgadas > 0) {
        console.log(`  ! ${p}.html ${tema} ${como}: entró el reintento, ${r.colgadas} de ${r.total} imágenes seguían sin terminar (${r.cualesColgadas})`);
        for (let i = 0; i < 90; i++) {
          const inicio = await page.eval("window.scrollBy({ top: -window.innerHeight, behavior: 'instant' }); window.scrollY <= 0");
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
      const pie = evaluarEnlacesDelPie(r.enlaces, PAGINAS, BLOG.includes(p) ? [idiomaDelBlog(p) === "en" ? "/en/blog" : "/blog"] : undefined);
      check(pie.ok, `${etiqueta}: el pie lleva a todas, una vez a cada una`, pie.detalle);
      // Siete a la vista con las campañas abiertas y seis con ellas cerradas, la opinión a la vista, la página actual sin
      // esconder, y el pie cerrado y abierto sin salirse de la pantalla.
      await mirarElPie(page, etiqueta, como);
      const idiomas = await mirarLaLista(page);
      check(idiomas.ok, `${etiqueta}: la lista de idiomas entra en la pantalla y cada uno se toca`, idiomas.detalle);
      const empresas = evaluarEntradaEmpresas(JSON.parse(await page.eval(SONDA_ENTRADA_EMPRESAS)));
      check(empresas.ok, `${etiqueta}: la entrada de las empresas, en la cabecera y en el pie`, empresas.detalle);
      check(page.exceptions.length === 0, `${etiqueta}: sin excepciones`, page.exceptions[0] ?? "");
    }
    // Y en inglés: si una clave falta, el texto queda en español y se nota acá. Una del blog no cambia aunque se lo pidan: el
    // inglés está en su propia dirección.
    const en = await browser.open(`${base}/${p}.html?lang=en`);
    await sleep(1200);
    const ingles = await en.eval(`document.querySelector('h1')?.textContent || ''`);
    if (BLOG.includes(p)) {
      const idioma = await en.eval("document.documentElement.lang");
      check(idioma === idiomaDelBlog(p), "se lee en el idioma de su dirección", `${idioma}: ${ingles}`);
    } else check(ingles.length > 0, "inglés: el titular está traducido", ingles);
    if (!BLOG.includes(p) || idiomaDelBlog(p) === "en") await mirarElPieEnIngles(en);
    await en.send("Page.close").catch(() => {});
    if (BLOG.includes(p)) await mirarElDibujo(p);
  }

  for (const { p, consulta = "", hash, listo, titular: deTitular = "h1", oculto = "", sinPie = "" } of laParte(SOLO_SIN_ENLACE ? [] : HERRAMIENTAS, PARTE)) {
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
      const ajenas = r.enlaces.filter((h) => h.startsWith("/") && !HREFS_BLOG.includes(h) && !PAGINAS.some((q) => h === `/${q}.html`));
      if (sinPie) check(await enLaPagina(page, (s) => !!document.querySelector(s)?.textContent.trim(), sinPie), `${etiqueta}: sin pie, tiene por dónde seguir`);
      else check(r.enlaces.length > 0 && ajenas.length === 0, `${etiqueta}: el pie lleva a páginas que existen`, ajenas.join(", "));
      if (p === "verificar") check(r.pasos <= 1, `${etiqueta}: los pasos para rehacerlo no se cortan`, `${r.pasos}px de más`);
      // El pie corto de verificar, evento, c y confirmar se mide como el de las páginas de lectura. El suelto
      // (participar y verificado) no tiene plegado y solo se mira en el blanco de toque del celular.
      if (!sinPie) await mirarElPie(page, etiqueta, como);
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
    if (!sinPie) await mirarElPieEnIngles(en);
    await en.send("Page.close").catch(() => {});
  }
} finally {
  await browser.close();
}

// Con más partes que páginas, a una no le toca ninguna: que lo diga, en vez de aprobar sin haber abierto nada.
if (!registro.length) check(false, "le tocó alguna página para mirar", PARTE && `la parte ${PARTE} quedó vacía`);
if (avisos) console.log(`\n${avisos} ${avisos === 1 ? "aviso" : "avisos"} (marcados con !): no hacen fallar, pero conviene mirarlos.`);
console.log(fallos ? `\nRECHAZADO: ${fallos} comprobaciones` : "\nAPROBADO: las páginas de lectura están sanas");
emitirJson({ auditor: "check-paginas", objetivo: "paginas", checks: registro });
process.exit(fallos ? 1 : 0);
