#!/usr/bin/env node
/**
 * Auditor de juegos de Tinkazo.
 *
 * Todo juego nuevo tiene que pasar esta auditoría antes de entrar. Lo que se
 * comprueba no es que se vea lindo: es que **el juego no decida nada**. El
 * ganador lo fija el protocolo (docs/protocolo.md) y el juego solo lo cuenta.
 *
 * Uso:
 *   node scripts/audit-game.mjs <juego> [--base http://localhost:4173] [--out docs/capturas]
 *
 * `<juego>` es el valor de `?demo=`: race, stellar, wheel…
 *
 * Sale con código 0 si pasan todas las comprobaciones. Con 1 si alguna falla, y
 * la lista dice cuál.
 */
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { launch } from "./lib/browser.mjs";
import { emitirJson } from "./lib/resumen.mjs";
import { BOTON_APAGADO_JS, comprobarEdicion, detalleDelBoton } from "./lib/juegos.mjs";
import { SAMPLE } from "../src/ejemplo.ts";
import { juegoBase } from "../src/games/ediciones.ts";

const args = process.argv.slice(2);
const game = args.find((a) => !a.startsWith("--"));
if (!game) {
  console.error("uso: node scripts/audit-game.mjs <juego> [--base URL] [--out DIR]");
  process.exit(2);
}
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const base = opt("--base", "http://localhost:4173").replace(/\/$/, "");
const outDir = opt("--out", "docs/capturas");
const lead = opt("--lead", "3");
// El motor nuevo es el de todos desde el 28 de septiembre (docs/motores.md);
// `--motor clasico` audita el juego en el motor anterior. El nuevo usa la placa de video.
const motor = opt("--motor", "");
if (motor !== "clasico") process.env.TINKAZO_GPU = "1";
const conMotor = motor ? `&motor=${motor}` : "";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const checks = [];
const check = (name, ok, detail = "") => {
  checks.push({ name, ok, detail });
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
};


/** Lee del DOM todo lo que la auditoría necesita. */
const READ_STATE = `JSON.stringify({
  winners: [...document.querySelectorAll('.winner-name')].map(e => e.textContent),
  proof: document.getElementById('proof')?.textContent || '',
  options: [...document.querySelectorAll('.gamepick button')].map(b => ({
    id: b.id, text: b.textContent, key: b.getAttribute('data-i') || b.querySelector('[data-i]')?.getAttribute('data-i') || '',
    on: b.classList.contains('on'), disabled: b.disabled,
    // Apagado: el botón está pero oculto (él mismo, no el paso que lo contiene); la misma definición que audit-ui.
    apagado: ${BOTON_APAGADO_JS}(b),
  })),
  actual: (document.getElementById('juego-actual')?.textContent || '').trim(),
  drandLink: document.getElementById('drand-link')?.getAttribute('href') || '',
  whatsapp: document.getElementById('btn-whatsapp')?.getAttribute('href') || '',
  stadiumVisible: getComputedStyle(document.getElementById('stadium')).display !== 'none',
  bodyOverflow: document.body.style.overflow,
  lore: (() => {
    const l = document.getElementById('lore-box');
    if (!l || getComputedStyle(l).display === 'none') return null;
    return {
      q: l.querySelector('.lore-q')?.textContent || '',
      a: l.querySelector('.lore-a')?.textContent || '',
      href: l.querySelector('a')?.getAttribute('href') || '',
      // Tiene que venir después del ganador, no antes.
      afterWinner: !!document.getElementById('winner-cards') &&
        (document.getElementById('winner-cards').compareDocumentPosition(l) & 4) !== 0,
    };
  })(),
})`;

/** La tarjeta de historia ya está en la página. */
const HAY_TARJETA = "!!document.querySelector('#lore-box .lore-q') && getComputedStyle(document.getElementById('lore-box')).display !== 'none'";

async function run() {
  await mkdir(outDir, { recursive: true });
  const browser = await launch({ width: 1280, height: 720, sinRecuerdo3D: true });
  try {
    // ---------------------------------------------------------- 1. el sorteo
    console.log(`\nAuditando "${game}" contra ${base}\n`);
    const url = `${base}/?demo=${encodeURIComponent(game)}&lead=${lead}${conMotor}`;
    const page = await browser.open(`${url}&lang=es`);
    const drew = await page.waitFor("document.querySelectorAll('.winner-name').length > 0", 240_000);
    check("el sorteo termina y muestra un ganador", drew.ok, `${(drew.elapsed / 1000).toFixed(1)} s`);
    if (!drew.ok) return;
    // La tarjeta de historia baja aparte y se escribe un momento después que el nombre.
    await page.waitFor(HAY_TARJETA, 20_000);

    const s = JSON.parse(await page.eval(READ_STATE));

    // -------------------------------------- 2. el juego no decide el ganador
    const m = /winners=\[([0-9,]+)\]/.exec(s.proof);
    const idx = m?.[1] ? m[1].split(",").map(Number) : [];
    const expected = idx.map((i) => SAMPLE[i]);
    check(
      "el ganador en pantalla es el que fijó el protocolo",
      idx.length > 0 && JSON.stringify(expected) === JSON.stringify(s.winners),
      `protocolo ${JSON.stringify(expected)} · pantalla ${JSON.stringify(s.winners)}`,
    );

    // --------------------------------- 3. la prueba de imparcialidad se llena
    check(
      "la prueba de la ronda quedó verificada",
      /(?:proof verified|prueba verificada) ✓/.test(s.proof) && /quicknet round=\d+/.test(s.proof),
      s.proof.slice(0, 60) + "…",
    );
    check("el enlace a la ronda pública apunta a drand", s.drandLink.includes("api.drand.sh"));
    check("el aviso al ganador queda armado", s.whatsapp.startsWith("https://wa.me/?text="));

    // ------------------------------------------- 4. la pantalla queda limpia
    check("el juego devolvió la pantalla al terminar", !s.stadiumVisible && s.bodyOverflow !== "hidden");

    // ------------------------------------- 5. el juego aparece en el selector
    const option = s.options.find((o) => o.id === `g-${game}`);
    // El resultado depende solo de que el botón exista; si está oculto, el detalle dice "apagado".
    // Una edición no lo tiene a propósito: se mira que su enlace la abra a ella (`comprobarEdicion`), cuando ya se sabe su nombre en inglés.
    const esEdicion = juegoBase(game) !== game;
    if (!esEdicion) check("el juego tiene su botón en el selector", !!option, detalleDelBoton(option, game));

    // ------------------------------------------------ 6. sin errores de JS
    check(
      "no hubo excepciones en consola",
      page.exceptions.length === 0,
      page.exceptions.slice(0, 2).join(" | "),
    );

    // ------------------------------------------- 8. la tarjeta que enseña
    // Sale después del ganador, con las dos frases traducidas y con su fuente.
    // Una clave sin traducir se delata sola: `t()` devuelve la clave.
    const lore = s.lore;
    check(
      "la tarjeta de historia sale después del ganador",
      !!lore && lore.afterWinner && lore.q.length > 4 && !/^lore[A-Z]/.test(lore.q),
      lore ? `"${lore.q}"` : "no apareció",
    );
    check(
      "la tarjeta cita una fuente",
      !!lore && /^https:\/\//.test(lore.href),
      lore?.href || "sin enlace",
    );

    await page.screenshot(join(outDir, `juego-${game}.png`));

    // ------------------------------ 7. con dos premios, el juego dice los dos
    // El sello fija los dos lugares, pero la sala los ve de a uno. El primer
    // show nombra al primero y, al pedir el siguiente premio, el segundo show
    // nombra al segundo. Antes esta comprobación esperaba los dos en el primer
    // show, así que ya no podía pasar. Ahora guarda el relato de cada show y
    // exige los dos índices en el comprobante antes de seguir.
    // Y corre en un celular, que es donde el cartel del ganador tiene más
    // chance de no entrar: el tamaño de la tipografía sale del alto de la
    // pantalla, y en vertical eso no dice nada del ancho.
    const dos = await browser.open("about:blank");
    await dos.send("Emulation.setDeviceMetricsOverride", {
      width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
      screenWidth: 390, screenHeight: 844,
    });
    await dos.send("Page.navigate", { url: `${url}&lang=es&nw=2` });
    const dichosPrimero = new Set();
    const dichosSegundo = new Set();
    let primero = false;
    let segundo = false;
    let selladoDos = false;
    let nombresPrimero = [];
    let cartel = null;
    // El pedido del siguiente premio: cuántas veces se tocó el botón, en qué
    // vuelta fue la última y si el segundo show llegó a arrancar.
    let clics = 0;
    let pedidoEn = -1;
    let arranco = false;
    // En la demostración la fila está oculta por estilo, pero el botón
    // conserva el recorrido real del siguiente premio. Dice si lo encontró.
    const pedirSiguiente = async () =>
      (await dos.eval(`(() => {
        const b = document.getElementById('btn-again-sin');
        if (!b) return 'falta';
        b.click();
        return 'tocado';
      })()`)) === "tocado";
    for (let i = 0; i < 1800 && !segundo; i++) {
      // Lo que dice el relator y lo que oye el lector de pantalla (`#commentary-sr`): la carrera nueva deja la caja del
      // relator vacía desde la meta y anuncia a quien gana en el cartel y en esa región (issue 650). Si no, la comprobación
      // dependía de que el relator la hubiera nombrado antes por casualidad.
      const lineas = JSON.parse(await dos.eval(
        `JSON.stringify([(document.querySelector('.commentary') || {}).textContent || '', (document.getElementById('commentary-sr') || {}).textContent || ''])`,
      ));
      // Entre un show y el otro queda a la vista la última línea del primero:
      // el relato del segundo se junta recién cuando ese show arrancó.
      for (const linea of lineas) {
        if (linea && !primero) dichosPrimero.add(linea.trim());
        else if (linea && arranco) dichosSegundo.add(linea.trim());
      }
      // El cartel es la BANDA amarilla ancha, no cualquier amarillo: el
      // confeti también es amarillo y cae contra los dos bordes, así que
      // contando píxeles sueltos la comprobación fallaba sola una de cada dos
      // corridas. Se mide por filas, quedándose con el tramo contiguo más
      // largo de cada una, y solo cuentan las filas donde ese tramo pasa el
      // cuarto del ancho. Si se sale del lienzo el navegador lo recorta sin
      // avisar, y eso se ve porque la banda toca los dos bordes a la vez.
      // Cada cuatro sondeos, no todos: leer el lienzo entero fuerza una
      // lectura de vuelta desde la GPU y le compite al juego por el hilo. El
      // cartel dura tres segundos, así que uno cada 0,8 no se pierde ninguno.
      const am = primero || i % 4 !== 0 ? "" : await dos.eval(`(() => {
        const cv = document.getElementById('pixi-canvas') || document.querySelector('.stadium canvas');
        if (!cv || document.getElementById('stadium').style.display !== 'block') return '';
        // Primero el rectángulo que anota el propio juego al dibujar el cartel,
        // en píxeles del lienzo. Buscarlo por el color confundía cualquier
        // franja amarilla ancha con el cartel: la tela del aguayo, en celular,
        // cruza la pantalla entera.
        const anotado = cv.dataset.cartel || document.getElementById('race-canvas')?.dataset.cartel;
        if (anotado) {
          const [x, y, w, h] = anotado.split(',').map(Number);
          return JSON.stringify({
            anotado: true, area: (w * h) / (cv.width * cv.height),
            izq: x < 8, der: x + w > cv.width - 12, arr: y < 8, aba: y + h > cv.height - 12,
          });
        }
        // Copiado a un lienzo 2D: así se lee igual un lienzo 2D que uno de WebGL.
        const cc = document.createElement('canvas');
        cc.width = cv.width; cc.height = cv.height;
        const cg = cc.getContext('2d', { willReadFrequently: true });
        cg.drawImage(cv, 0, 0);
        const d = cg.getImageData(0, 0, cv.width, cv.height).data;
        const esAmarillo = (i) => d[i] > 235 && d[i + 1] > 180 && d[i + 1] < 225 && d[i + 2] < 85;
        const ancho = cv.width, alto = cv.height;
        let n = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
        for (let y = 0; y < alto; y += 4) {
          let corre = 0, desde = 0, mejor = 0, mejorDesde = 0;
          for (let x = 0; x < ancho; x += 4) {
            if (esAmarillo((y * ancho + x) * 4)) {
              if (corre === 0) desde = x;
              corre += 4;
              if (corre > mejor) { mejor = corre; mejorDesde = desde; }
            } else corre = 0;
          }
          if (mejor > ancho * 0.25) {
            n += mejor / 4;
            x0 = Math.min(x0, mejorDesde); x1 = Math.max(x1, mejorDesde + mejor);
            y0 = Math.min(y0, y); y1 = Math.max(y1, y);
          }
        }
        if (x1 < 0) return '';
        const area = n / ((ancho / 4) * (alto / 4));
        return area > 0.02 ? JSON.stringify({
          area, izq: x0 < 8, der: x1 > ancho - 12, arr: y0 < 8, aba: y1 > alto - 12,
        }) : '';
      })()`);

      // El rectángulo anotado por el juego manda sobre uno encontrado por el
      // color, aunque el del color haya aparecido antes.
      const hallado = am ? JSON.parse(am) : null;
      if (hallado && (!cartel || (hallado.anotado && !cartel.anotado))) {
        cartel = hallado;
        await dos.screenshot(join(outDir, `juego-${game}-celular-ganador.png`));
      }
      const cantidad = Number(await dos.eval(`document.querySelectorAll('.winner-name').length`));
      if (!primero && cantidad > 0) {
        const primerState = JSON.parse(await dos.eval(READ_STATE));
        nombresPrimero = primerState.winners.map((x) => String(x).trim()).filter(Boolean);
        const sellado = /winners=\[(\d+),(\d+)\]/.exec(primerState.proof);
        selladoDos = !!sellado;
        primero = true;
        // Sin dos lugares sellados y un solo nombre no hay un segundo show que
        // pedir. La comprobación ya falló y no abre otro sorteo.
        if (!selladoDos || nombresPrimero.length !== 1) break;
        // El primer show acaba de terminar. Se espera unos segundos antes de
        // pedir el siguiente premio, como haría quien presenta la sala.
        await sleep(3000);
        // Sin el botón no hay segundo show que esperar: falla ahí y lo dice.
        if (!(await pedirSiguiente())) break;
        clics = 1;
        pedidoEn = i;
      } else if (primero && cantidad >= 2) {
        segundo = true;
        // Con el segundo nombre a la vista el show arrancó, aunque haya
        // empezado y terminado entre dos sondeos.
        arranco = true;
      } else if (primero && !arranco) {
        arranco = (await dos.eval(
          `String(document.getElementById('stadium').style.display === 'block')`,
        )) === "true";
        // Unos 15 segundos sin que arranque: se pide una vez más. Si tampoco
        // arranca, la comprobación falla ahí en lugar de esperar seis minutos.
        if (!arranco && i - pedidoEn > 75) {
          if (clics >= 2 || !(await pedirSiguiente())) break;
          clics += 1;
          pedidoEn = i;
        }
      }
      if (!segundo) await sleep(200);
    }
    const dosState = JSON.parse(await dos.eval(READ_STATE));
    const nombres = dosState.winners.map((x) => String(x).trim()).filter(Boolean);
    const anuncioPrimero = [...dichosPrimero].find(
      (x) => nombresPrimero.length === 1 && x.includes(nombresPrimero[0]),
    );
    const anuncioSegundo = [...dichosSegundo].find(
      (x) => nombres.length === 2 && x.includes(nombres[1]),
    );
    const completo = primero && segundo && selladoDos && nombresPrimero.length === 1 &&
      nombres.length === 2 && !!anuncioPrimero && !!anuncioSegundo;
    const detalle = anuncioPrimero && anuncioSegundo
      ? `primero "${anuncioPrimero.slice(0, 48)}" | segundo "${anuncioSegundo.slice(0, 48)}"`
      : `dos sellados ${selladoDos}, ` +
        (clics === 0
          ? "el siguiente premio no se pidió"
          : `siguiente premio pedido ${clics} vez/veces, segundo show ${arranco ? "arrancó" : "no arrancó"}`) +
        `, primer show ${JSON.stringify(nombresPrimero)}, final ${JSON.stringify(nombres)}`;
    check("con dos premios el juego anuncia a los dos", completo, detalle);

    check(
      "en un celular el cartel del ganador entra en la pantalla",
      !!cartel && !(cartel.izq && cartel.der) && !(cartel.arr && cartel.aba),
      cartel
        ? `ocupa el ${(cartel.area * 100).toFixed(0)}% · bordes ${cartel.izq ? "izq " : ""}${cartel.der ? "der " : ""}${cartel.arr ? "arr " : ""}${cartel.aba ? "aba" : ""}`.trim()
        : "no se encontró el cartel",
    );

    // ------------------------------------------------------- 8. en inglés
    const en = await browser.open(`${url}&lang=en&instant=1`);
    const enOk = await en.waitFor("document.querySelectorAll('.winner-name').length > 0", 240_000);
    await en.waitFor(HAY_TARJETA, 20_000);
    const enState = JSON.parse(await en.eval(READ_STATE));
    const enOption = enState.options.find((o) => o.id === `g-${game}`);
    check("el sorteo también corre en inglés", enOk.ok);
    check(
      "la tarjeta de historia también está en inglés",
      !!enState.lore && !!s.lore && enState.lore.a.length > 10 && enState.lore.a !== s.lore.a,
      enState.lore ? `"${enState.lore.q}"` : "no apareció",
    );
    // El nombre del juego tiene que estar en los dos diccionarios. No se puede
    // exigir que el texto cambie: "Pasanaku" es un nombre propio y en inglés se
    // dice igual. Lo que se comprueba es que la clave exista dos veces en
    // `src/i18n.ts`, una por idioma, que es lo que detecta la mitad olvidada.
    const key = option?.key || "";
    const dict = await readFile("src/i18n.ts", "utf8").catch(() => "");
    const times = key ? dict.split(`${key}:`).length - 1 : 0;
    if (esEdicion) {
      const { abre, nombre } = comprobarEdicion(game, { opcion: option, actual: { es: s.actual, en: enState.actual }, cartas: await readFile("src/ui/gamecard.ts", "utf8").catch(() => ""), diccionario: dict });
      check("la edición se abre con su enlace, y no ocupa un lugar en el selector", abre.ok, abre.detalle);
      check("el nombre del juego está en los dos diccionarios", nombre.ok, nombre.detalle);
    } else check(
      "el nombre del juego está en los dos diccionarios",
      !!enOption && times >= 2,
      key ? `${key} aparece ${times} vez/veces · en inglés "${enOption?.text.trim() ?? "?"}"` : "sin data-i",
    );

    // -------------------------------------------- 9. en la mano, no en un muro
    // El estadio está pensado para un proyector, y se auditaba sólo a 1280x720.
    // Pero el organizador prueba el sorteo en su celular antes del evento, y a
    // 390x844 la escena es vertical: la tarjeta del ganador, el comentario y el
    // encabezado tienen que entrar igual. Lo que se mira es que nada se salga
    // del lienzo ni se pise.
    const cel = await browser.open("about:blank");
    await cel.send("Emulation.setDeviceMetricsOverride", {
      width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
      screenWidth: 390, screenHeight: 844,
    });
    await cel.send("Page.navigate", { url: `${base}/?pose=${game === "race" ? "1" : game}&theme=dark${conMotor}` });
    const celOk = await cel.waitFor(
      `document.getElementById('stadium').style.display === 'block'`,
      30_000,
    );
    check("la escena arranca en un celular", celOk.ok);
    if (celOk.ok) {
      await sleep(1400);
      const m = JSON.parse(await cel.eval(`JSON.stringify((() => {
        const caben = [...document.querySelectorAll('.stadium .st-top, .stadium .commentary, .stadium .st-actions button')]
          .filter(e => getComputedStyle(e).display !== 'none')
          .map(e => { const r = e.getBoundingClientRect();
            return { sel: e.className || e.tagName, fuera: r.right > innerWidth + 1 || r.left < -1, h: Math.round(r.height) }; });
        const cv = document.getElementById('pixi-canvas') || document.querySelector('.stadium canvas');
        const r = cv.getBoundingClientRect();
        return {
          malos: caben.filter(x => x.fuera).map(x => x.sel),
          chicos: caben.filter(x => x.h > 0 && x.h < 40 && String(x.sel).indexOf('commentary') < 0).map(x => x.sel + ' ' + x.h),
          lienzo: [Math.round(r.width), Math.round(r.height)],
          vista: [innerWidth, innerHeight],
          scroll: document.documentElement.scrollWidth,
        };
      })())`));
      check(
        "en el celular nada se sale de la pantalla",
        m.malos.length === 0 && m.scroll <= m.vista[0] + 1,
        m.malos.length ? m.malos.join(" | ") : `scroll ${m.scroll} vs ${m.vista[0]}`,
      );
      check(
        "el lienzo ocupa la pantalla del celular",
        Math.abs(m.lienzo[0] - m.vista[0]) <= 2 && Math.abs(m.lienzo[1] - m.vista[1]) <= 2,
        `${m.lienzo.join("x")} en ${m.vista.join("x")}`,
      );
      await cel.screenshot(join(outDir, `juego-${game}-celular.png`));
    }

    // -------------------------------------------- 10. tema claro y oscuro
    for (const theme of ["light", "dark"]) {
      const p = await browser.open(`${base}/?pose=${game === "race" ? "1" : game}&theme=${theme}${conMotor}`);
      const painted = await p.waitFor(
        "getComputedStyle(document.getElementById('stadium')).display !== 'none'",
        20_000,
      );
      check(`la escena se dibuja en tema ${theme === "light" ? "claro" : "oscuro"}`, painted.ok);
      if (painted.ok) await p.screenshot(join(outDir, `juego-${game}-${theme}.png`));
    }

    // --------------------------- 11. la ruleta con varios premios en un show
    if (game === "wheel") await ruletaConVariosPremios(browser);
  } finally {
    await browser.close();
  }
}

/**
 * Lo que dice el relator en una escena, en orden y sin repetir la línea que sigue a la vista, hasta que el estadio se
 * cierra. Devuelve las líneas, la lista y los ganadores de la escena (`window.__pose`).
 */
async function relatoDeLaEscena(browser, url) {
  const p = await browser.open(url);
  const lineas = [];
  let visto = false;
  let cerro = false;
  for (let i = 0; i < 1500; i++) {
    const e = JSON.parse(await p.eval(`JSON.stringify({
      l: ((document.querySelector('.commentary') || {}).textContent || '').trim(),
      v: document.getElementById('stadium')?.style.display === 'block',
    })`));
    if (e.v) visto = true;
    if (e.l && lineas[lineas.length - 1] !== e.l) lineas.push(e.l);
    if (visto && !e.v) {
      cerro = true;
      break;
    }
    await sleep(120);
  }
  const pose = JSON.parse(await p.eval(`JSON.stringify(window.__pose || null)`));
  const excepciones = [...p.exceptions];
  try {
    await p.send("Page.close");
  } catch {
    /* ya cerrada */
  }
  return { lineas, pose, excepciones, cerro };
}

/**
 * Con varios premios en un solo show la ruleta gira una sola vez, con una flecha por premio, y al trabarse cada uno tiene su
 * tinkazo, del último lugar al primero ("¡Premio 2: Beto!"). Se mira con el relato de la escena fija (`&nw=3`, con dieciocho
 * y con sesenta personas): cada ganador nombrado en su tinkazo y en ese orden, y la línea del cartel final con los tres. Y en
 * el sorteo normal, cada Siguiente premio gira con su propio azar y no nombra a quien ya ganó antes de su corona. Con el motor
 * anterior la ruleta gira una vez y el cartel nombra a todos.
 */
async function ruletaConVariosPremios(browser) {
  const marca = (linea, k, nombre) => linea.includes(nombre) && new RegExp(`(premio|prize) ${k}\\b`, "i").test(linea);
  for (const gente of [0, 60]) {
    const conGente = gente ? `&n=${gente}` : "";
    const r = await relatoDeLaEscena(browser, `${base}/?pose=wheel&nw=3&pace=rapido&theme=dark${conGente}${conMotor}`);
    const ganadores = (r.pose?.winners ?? []).slice(0, 3).map((i) => r.pose.names[i]);
    const donde = ganadores.map((nombre, k) => r.lineas.findIndex((l) => marca(l, k + 1, nombre)));
    const final = r.lineas.findLastIndex((l) => ganadores.length === 3 && ganadores.every((nombre) => l.includes(nombre)));
    const quien = `${gente || 18} personas`;
    if (motor === "clasico") {
      // El motor anterior gira una vez: ninguna marca de premio, y el cartel con todos.
      check(
        `con tres premios y ${quien}, el motor anterior gira una vez y el cartel nombra a todos`,
        r.cerro && donde.every((x) => x < 0) && final >= 0 && r.excepciones.length === 0,
        `marcas ${JSON.stringify(donde)} · cartel ${final >= 0 ? `"${r.lineas[final].slice(0, 60)}"` : "sin los tres"}`,
      );
      continue;
    }
    const enOrden = donde.every((x) => x >= 0) && donde[2] < donde[1] && donde[1] < donde[0] && final > donde[0];
    check(
      `con tres premios y ${quien}, la ruleta nombra a cada uno en su tinkazo, del último lugar al primero, y el cartel a los tres`,
      r.cerro && enOrden && r.excepciones.length === 0,
      donde.every((x) => x >= 0)
        ? `${donde.map((x) => `"${r.lineas[x].slice(0, 44)}"`).join(" | ")} · final ${final >= 0 ? `"${r.lineas[final].slice(0, 48)}"` : "sin los tres"}`
        : `marcas ${JSON.stringify(donde)} de ${JSON.stringify(ganadores)} en ${r.lineas.length} líneas${r.excepciones[0] ? ` · ${r.excepciones[0].slice(0, 80)}` : ""}`,
    );
  }
  if (motor === "clasico") return;

  // El sorteo normal con tres lugares: el primer show es del 1.º, y Siguiente premio juega el 2.º con su propio giro.
  // Mientras gira, quien ganó el 1.º no se nombra (ni como señuelo del amague) hasta que sale la corona del 2.º.
  const p = await browser.open(`${base}/?demo=wheel&nw=3&lead=${lead}&pace=rapido${conMotor}`);
  const primero = await p.waitFor("document.querySelectorAll('.winner-name').length > 0", 240_000);
  let detalle = "el primer show no terminó";
  let ok = false;
  if (primero.ok) {
    const proof = String(await p.eval(`document.getElementById('proof')?.textContent || ''`));
    const sellados = (/winners=\[([0-9,]+)\]/.exec(proof)?.[1] ?? "").split(",").filter(Boolean).map(Number);
    const n1 = SAMPLE[sellados[0]] ?? "";
    const n2 = SAMPLE[sellados[1]] ?? "";
    await sleep(2000);
    await p.eval(`document.getElementById('btn-again-sin')?.click(); true`);
    const lineas = [];
    let visto = false;
    for (let i = 0; i < 900; i++) {
      const e = JSON.parse(await p.eval(`JSON.stringify({
        l: ((document.querySelector('.commentary') || {}).textContent || '').trim(),
        v: document.getElementById('stadium')?.style.display === 'block',
      })`));
      if (e.v) visto = true;
      if (visto && e.l && lineas[lineas.length - 1] !== e.l) lineas.push(e.l);
      if (visto && !e.v) break;
      await sleep(150);
    }
    // La corona: "¡GANA X!", "¡SE LO LLEVA X!", "¡ES PARA X!" o "¡EL TINKAZO ES PARA X!", en mayúsculas.
    const corona = lineas.findIndex((l) => l.includes(n2) && /GANA|LLEVA|ES PARA|TINKAZO|WINS|TAKES|IT'S/.test(l));
    const antes = corona >= 0 ? lineas.slice(0, corona) : lineas;
    const nombraAlPrimero = antes.filter((l) => n1 && l.includes(n1));
    ok = visto && corona >= 0 && nombraAlPrimero.length === 0 && sellados.length === 3;
    detalle = corona >= 0
      ? `${lineas.length} líneas del 2.º show · ${nombraAlPrimero.length ? `nombra a ${n1}: "${nombraAlPrimero[0]}"` : `${n1} no se nombra`} · corona "${lineas[corona].slice(0, 44)}"`
      : `el segundo show ${visto ? "no llegó a la corona" : "no arrancó"} (${lineas.length} líneas)`;
  }
  check("en un Siguiente premio de la ruleta, quien ya ganó no se nombra antes de la corona", ok, detalle);
  try {
    await p.send("Page.close");
  } catch {
    /* ya cerrada */
  }
}

run()
  .catch((e) => check("la auditoría corrió sin caerse", false, e.message))
  .finally(() => {
    const failed = checks.filter((c) => !c.ok);
    console.log(
      `\n${failed.length === 0 ? "APROBADO" : "RECHAZADO"}: ${checks.length - failed.length}/${checks.length} comprobaciones\n`,
    );
    if (failed.length) console.log("Fallaron:\n" + failed.map((c) => `  · ${c.name}`).join("\n") + "\n");
    emitirJson({ auditor: "audit-game", objetivo: game, checks });
    process.exitCode = failed.length === 0 ? 0 : 1;
  });
