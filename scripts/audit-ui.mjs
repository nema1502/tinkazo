#!/usr/bin/env node
/**
 * Auditor de la interfaz: la ventana de ingreso, la cabecera, la cuenta, el paso
 * de fondos y el selector de juegos.
 *
 * Existe porque hubo cosas rotas que ninguna comprobación miraba: la foto de
 * perfil que no cargaba y dejaba el icono de imagen rota en el medio de la
 * cabecera, el nombre completo cortado a la mitad y, el 19 de octubre de 2026,
 * el panel de la cuenta cortado por arriba y por abajo en una laptop a 100 % de
 * zoom, con "Salir" y "Cancelar" fuera de la pantalla. Se probaba solo en
 * 1440x900 y 390x844, que son las pantallas donde nada se corta.
 *
 * Comprueba lo que se puede comprobar solo: que nada se salga de su caja, que
 * nada se pise, que el texto se lea, que las miniaturas estén animadas de
 * verdad y que los blancos de toque alcancen en un celular. Y la regla de las
 * ventanas: una ventana siempre entra en la pantalla o se recorre, y nada de lo
 * que se toca queda fuera de alcance. Para eso mira cuatro pantallas (escritorio,
 * laptop a 100 %, celular acostado y celular parado) en los dos temas, con un
 * historial de diez sorteos de nombres largos, y comprueba en el panel de la
 * cuenta que el encabezado con la ✕ y el pie con "Cerrar sesión" quedan dentro
 * de la pantalla sin hacer scroll de la página, que el cuerpo se recorre si es
 * más alto, que no hay scroll de costado, que los botones miden 44 px y que el
 * teclado funciona (el foco entra, no se escapa, Esc cierra y el foco vuelve).
 * Lo mismo, para la ventana de ingreso, para el paso de fondos (se llega con
 * una Freighter de mentira, ver `lib/freighter-falsa.mjs`) y para la de rearmar
 * un comprobante, que no trae alto máximo propio y depende de la regla general.
 *
 * Los botones del selector que están apagados (el propio botón con `hidden`, `display: none` o `visibility: hidden`: De pie
 * y El Trueque salieron del selector el 26 de octubre de 2026 y quedan en el HTML así) no cuentan para las miniaturas:
 * ni se miran ni se suman a «hay una miniatura por juego». La definición es la de `audit-game` («apagado», comprobación 7)
 * y está en un solo lugar, `BOTON_APAGADO_JS` en `lib/juegos.mjs`, para que los dos auditores no se desacuerden.
 *
 * Uso:
 *   node scripts/audit-ui.mjs [--base http://localhost:4173] [--out DIR]
 *                             [--pantalla laptop-100|cabecera] [--sin-juegos] [--ficha momentos] [--exigir-mundo]
 *
 *   --exigir-mundo: falla si la herramienta publicada no arrancó. No la fuerza por URL.
 *
 *   CDP_PORT=<puerto> si otra auditoría tiene el Chrome por defecto.
 */

import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { medirAlcance } from "./lib/alcance.mjs";
import { enLaPagina, launch } from "./lib/browser.mjs";
import { BOTON_APAGADO_JS } from "./lib/juegos.mjs";
import { ABRIR_COMO_SE_USA_JS, A_LA_MESA_JS, pedirFicha } from "./lib/ficha.mjs";
import { emitirJson } from "./lib/resumen.mjs";
import { HERRAMIENTA_ARMADA_JS, HAY_BOTON_ENTRAR_JS, HAY_VENTANA_JS, SELECTOR_CHIP_ENTRAR, TOCAR_CUENTA_DE_PRUEBA_JS, TOCAR_ENTRAR_JS } from "./lib/entrar.mjs";
import { CUENTA_FALSA, freighterFalsa } from "./lib/freighter-falsa.mjs";
import { elegirIdioma, mirarLaLista } from "./lib/idioma.mjs";
import { UMBRALES, sondaTexto } from "./lib/texto-minimo.mjs";
import { teclaConNombres } from "./lib/textos-de-la-tecla.mjs";
import {
  ANCHOS_CABECERA,
  ANCHOS_CABECERA_NUEVA,
  ANCHOS_CELULAR,
  ANCHOS_CELULAR_SIN_FILA,
  FORZAR_LETRA_ANCHA,
  PAGINA_DE_LECTURA,
  PREPARACIONES_CABECERA_NUEVA,
  PREPARACIONES_DE_LETRA,
  SESION_GUARDADA_JS,
  SONDA_CABECERA_NUEVA,
  SONDA_EMPRESAS_EN_MAS,
  SONDA_FILA_CABECERA,
  SONDA_FILA_CELULAR,
  SONDA_LISTA_MAS,
  cuentaAbiertaJs,
  evaluarCabeceraNueva,
  evaluarEmpresasEnMas,
  evaluarFilaCabecera,
  evaluarFilaCelular,
  evaluarListaMas,
} from "./lib/cabecera-fila.mjs";


const args = process.argv.slice(2);
/** `--ficha momentos`: la mesa por momentos (`?ficha=momentos`), con sus tres tarjetas de Cómo se usa y sin Opciones. */
const conMomentos = pedirFicha(args);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const base = opt("--base", "http://localhost:4173").replace(/\/$/, "");
const outDir = opt("--out", "docs/capturas");
const soloPantalla = opt("--pantalla", "");
const sinJuegos = args.includes("--sin-juegos");
const exigirMundo = args.includes("--exigir-mundo");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Un poco más de lo que la página espera después de cerrar una ventana para volver a contar los toques (`TOQUE_DE_MAS_MS`). */
const TRAS_CERRAR_MS = 450;

const checks = [];
const check = (name, ok, detail = "") => checks.push({ name, ok, detail });

/**
 * Las pantallas con las que se prueba. Las dos de siempre y las dos que se
 * habían quedado afuera: una laptop a 100 % de zoom (1362x632, donde
 * el panel medía 679 px) y el celular acostado (844x390, donde quedaba cortado
 * 144 px por arriba).
 */
const PANTALLAS = [
  { w: 1440, h: 900, etiqueta: "escritorio", movil: false },
  { w: 1362, h: 632, etiqueta: "laptop-100", movil: false },
  { w: 844, h: 390, etiqueta: "celular-h", movil: true },
  { w: 390, h: 844, etiqueta: "celular", movil: true },
];

/**
 * Mide contraste y desbordes.
 *
 * El fondo efectivo se busca subiendo por los padres hasta encontrar uno
 * opaco, porque un elemento transparente sobre otro transparente no dice nada
 * por sí solo.
 */
const PROBE = `(() => {
  const lum = (c) => { const [r,g,b] = c.map(v => { v /= 255; return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }); return 0.2126*r + 0.7152*g + 0.0722*b; };
  const nums = (s) => s.split(/[^0-9.]+/).filter(Boolean).map(Number).slice(0, 3);
  const opaque = (b) => b && b.indexOf('rgba(0, 0, 0, 0)') < 0 && b.indexOf('transparent') < 0;
  // Un fondo en degradado (el resaltado del título) cuenta por su último color
  // opaco: es el que queda detrás de las letras.
  const grad = (e) => { const g = getComputedStyle(e).backgroundImage; if (!g || g.indexOf('gradient(') < 0) return null; const cols = (g.match(/rgba?\\([^)]*\\)/g) || []).filter((c) => { const v = nums(c.replace(/^rgba?\\(/, '')); const a = c.startsWith('rgba') ? Number((c.match(/,\\s*([0-9.]+)\\s*\\)$/) || [0, 1])[1]) : 1; return a > 0.5 && v.length === 3; }); return cols.length ? nums(cols[cols.length - 1]) : null; };
  const bgOf = (el) => { let e = el; while (e) { const b = getComputedStyle(e).backgroundColor; if (opaque(b)) return nums(b); const gc = grad(e); if (gc) return gc; e = e.parentElement; } return [255,255,255]; };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return +(((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)).toFixed(2)); };

  const out = { texto: [], desbordes: [], toques: [], rotas: [] };
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    // El contenido de respaldo de un video o un audio no lo dibuja ningún
    // navegador que los reproduce, así que no tiene contraste que medir.
    if (el.closest('video, audio')) continue;

    // Una imagen que no carga deja el icono de rota a la vista.
    if (el.tagName === 'IMG' && el.complete && el.naturalWidth === 0 && el.getAttribute('src')) {
      out.rotas.push((el.className || 'img') + ' ' + String(el.getAttribute('src')).slice(0, 48));
    }

    // Texto propio, no el de los hijos.
    const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim();
    // Un botón desactivado está apagado a propósito: las pautas de contraste
    // no lo cuentan, y el "Seguir con el correo" vacío se marcaba solo.
    const apagado = !!el.closest('button:disabled');
    if (own.length > 1 && !apagado) {
      const size = parseFloat(cs.fontSize), w = parseInt(cs.fontWeight) || 400;
      const need = (size >= 24 || (size >= 18.66 && w >= 700)) ? 3 : 4.5;
      // La opacidad de los padres también cuenta: el formulario sin cuenta se
      // apagaba desde su contenedor y la letra de adentro se medía como si no.
      let op = 1;
      for (let e = el; e && e.nodeType === 1; e = e.parentElement) op *= parseFloat(getComputedStyle(e).opacity) || 1;
      const bg = bgOf(el);
      let col = nums(cs.color);
      if (op < 1) col = col.map((v, i) => v * op + bg[i] * (1 - op));
      const got = ratio(col, bg);
      if (got < need) out.texto.push({ t: own.slice(0, 26), r: got, need, sel: el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0] });
      // Texto recortado por su propia caja. Lo que está fuera de pantalla a
      // propósito para los lectores no cuenta: no lo ve nadie. Tampoco el que
      // se corta con puntos suspensivos: es un nombre largo que se abrevia a
      // propósito, con el texto entero en su title (el nombre de la cuenta, el
      // premio de un sorteo).
      const oculto = el.classList.contains('sr-only');
      const abreviado = cs.textOverflow === 'ellipsis';
      if (!oculto && !abreviado && el.scrollWidth > el.clientWidth + 2 && cs.overflow !== 'visible' && el.clientWidth > 4) {
        out.desbordes.push({ t: own.slice(0, 26), sw: el.scrollWidth, cw: el.clientWidth });
      }
    }

    // Blancos de toque. Un enlace dentro de un párrafo no es un blanco de
    // toque: es texto que ademas se puede tocar, y estirarlo a 44 px rompe el
    // renglón.
    const enLinea = el.tagName === 'A' && getComputedStyle(el).display.indexOf('inline') === 0;
    if (!enLinea && /^(BUTTON|A|SELECT)$/.test(el.tagName) && r.height > 0 && r.height < 44) {
      out.toques.push({ t: (el.textContent || '').trim().slice(0, 22), h: Math.round(r.height) });
    }
  }
  out.scroll = { doc: document.documentElement.scrollWidth, vista: document.documentElement.clientWidth };
  return JSON.stringify(out);
})()`;

/**
 * Pasa lo que midió `medirAlcance` (`lib/alcance.mjs`) a comprobaciones.
 *
 * La regla es "entra o se recorre". Las ventanas con alto máximo y cuerpo que se
 * recorre (la cuenta, el ingreso, el paso de fondos) tienen que **entrar**:
 * `entra` queda en true. La que depende del fondo para recorrerse (la de rearmar)
 * puede ser más alta que la pantalla (`entra: false`), pero no puede cortarse por
 * arriba ni de costado, y tiene que recorrerse.
 */
function chequearVentana(pre, m, movil, { entra = true } = {}) {
  if (!m) {
    check(`${pre}: se midió`, false, "la ventana no estaba abierta");
    return;
  }
  const donde = `tarjeta de ${m.card.top} a ${m.card.bottom} en una pantalla de ${m.vista[1]} px de alto, y de ${m.card.left} a ${m.card.right} de ${m.vista[0]} de ancho`;
  if (entra) check(`${pre}: entra en la pantalla`, m.entra, donde);
  else check(`${pre}: entra en la pantalla o se recorre, sin cortarse`, m.sinCortar && (m.entra || m.recorre), `${donde}; ${m.recorre ? "se recorre" : "no se recorre"}`);
  check(`${pre}: lo de adentro no queda cortado`, m.cortado === 0, `${m.cortado} px que no se ven y no se recorren`);
  check(`${pre}: todo lo que se toca se alcanza`, m.inalcanzables.length === 0, m.inalcanzables.slice(0, 3).join(" | "));
  check(`${pre}: sin scroll horizontal`, !m.scrollH && !m.cardScrollW);
  if (movil) check(`${pre}: blancos de toque de 44 px`, m.chicos.length === 0, m.chicos.slice(0, 3).join(" | "));
}

/** Una tecla de verdad (de confianza, con su acción por defecto: Tab mueve el foco). */
async function tecla(page, k, shift = false) {
  const code = { Tab: 9, Escape: 27, Enter: 13 }[k] ?? 0;
  const p = { key: k, code: k, windowsVirtualKeyCode: code, modifiers: shift ? 8 : 0 };
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...p });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...p });
  await sleep(120);
}

/** Un toque de verdad en el centro de un elemento (o en un punto, `{x, y}`): el botón recibe el foco, como con el dedo. */
async function clic(page, selOPunto) {
  const p = typeof selOPunto === "string"
    ? await enLaPagina(page, (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, selOPunto)
    : selOPunto;
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await sleep(150);
}

/**
 * Diez sorteos de quien ya sorteó mucho, con nombres largos: los cuatro más
 * nuevos (los que muestra el panel) llevan los más largos, uno de ellos sin
 * sortear y sin comprobante, y el sexto es uno hecho, con número y sin
 * comprobante: el que ofrece "Rearmar". La clave es la que lee `history.ts`.
 */
const NOMBRES = [
  "Sorteo de camisetas del hackathon de Cochabamba, edición verano 2026",
  "Jesica Jimena Gutierrez Aguilera",
  "nº 19, 18, 10, 6 de la lista",
  "Tubienestarprimero",
  "Fabiola", "Oscar", "Meetup de Cochabamba", "Cumpleaños de Dani", "Clerk + WTM", "Taller de Rust",
];
async function sembrarHistorial(page) {
  await page.eval(`(async () => {
    const dir = document.querySelector('#wallet-box .hello').title.split(': ').pop();
    const lista = ${JSON.stringify(NOMBRES)}.map((n, i) => ({
      organizer: dir, listHash: 'a'.repeat(64), count: 20 + i, numWinners: 1, round: 100 + i,
      sealedAt: 1760000000 + (10 - i) * 86400, prize: n,
      ...(i === 2 ? {} : { winners: ['Ana'] }),
      ...(i === 2 || i === 5 ? {} : { proof: 'https://tinkazo.app/verificar.html#x' + i }),
      ...(i === 5 ? { id: '5' } : {}),
    }));
    localStorage.setItem('tinkazo.history.testnet', JSON.stringify(lista));
    // Se escribió por fuera de la página, y ella solo dibuja "Mis sorteos" al conectar y cuando contesta la consulta a
    // la cadena. Si esa contestación llegaba antes, el historial quedaba sin dibujar (una de cada dos pasadas, desde
    // que el ingreso es más rápido) y "ofrece rearmar" fallaba por una carrera del auditor. Se le pide que dibuje ya.
    const u = (performance.getEntriesByType('resource').find((e) => /\\/assets\\/history-[^/?#]+\\.js/.test(e.name)) || {}).name;
    if (u) (await import(u)).renderHistory(dir);
    return true;
  })()`);
}

// Solo se descuenta el decorado recortado. Si la ventana se puede desplazar,
// ya se desplazó o sigue desbordando sin la escena, la falla se conserva.
async function alcanceIngreso(page) {
  const m = await enLaPagina(page, medirAlcance, ".ent-vt");
  if (m?.cardScrollW) {
    m.cardScrollW = await page.eval(`(() => {
      const d = document.querySelector('.ent-vt');
      const fondo = d.querySelector('.ent-escena');
      if (!fondo || d.scrollLeft || getComputedStyle(d).overflowX !== 'hidden') return true;
      if (fondo.querySelector('button, a, input, [tabindex]')) return true;
      const antes = fondo.style.overflow;
      try {
        fondo.style.overflow = 'clip';
        return d.scrollWidth > d.clientWidth + 1;
      } finally {
        fondo.style.overflow = antes;
      }
    })()`);
  }
  return m;
}

/**
 * Conecta con la cuenta de prueba, que es la única que no necesita a nadie.
 * Antes mide la ventana de entrar.
 */
async function connect(page, p, tema) {
  const etiqueta = p.etiqueta;
  await page.waitFor(HAY_BOTON_ENTRAR_JS, 20000);
  await sleep(500);
  await page.eval(TOCAR_ENTRAR_JS);
  const abrio = await page.waitFor(HAY_VENTANA_JS, 15000);
  check(`${etiqueta} ${tema}: se abre la ventana de ingreso`, abrio.ok);
  if (!abrio.ok) return null;
  await sleep(400);
  const v = JSON.parse(await page.eval(PROBE));
  chequearVentana(`${etiqueta} ${tema}: la ventana de ingreso`, await alcanceIngreso(page), p.movil);
  check(
    `${etiqueta} ${tema}: la ventana de ingreso sin texto recortado`,
    v.desbordes.length === 0,
    v.desbordes.slice(0, 2).map((d) => `"${d.t}" ${d.sw}>${d.cw}`).join(" | "),
  );
  check(
    `${etiqueta} ${tema}: contraste en la ventana de ingreso`,
    v.texto.length === 0,
    v.texto.slice(0, 3).map((x) => `"${x.t}" ${x.r}<${x.need}`).join(" | "),
  );
  await page.screenshot(join(outDir, `ui-ingreso-${etiqueta}-${tema}.png`));
  if (!(await page.eval(TOCAR_CUENTA_DE_PRUEBA_JS))) return false;
  const cerro = await page.waitFor(`!document.querySelector('.modal-back, .ent-velo')`, 90000);
  await sleep(600);
  return cerro.ok;
}

/**
 * El paso de fondos de la ventana de ingreso: una cuenta recién creada que no
 * tiene con qué pagar. Se llega por el camino de verdad con una Freighter de
 * mentira (la dirección es fija y Horizon dice que no existe todavía), en una
 * pestaña aparte, y se mide con la misma vara que las otras ventanas.
 */
async function pasoDeFondos(browser, p, tema) {
  const pre = `${p.etiqueta} ${tema}`;
  const page = await browser.open("about:blank");
  try {
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: p.w, height: p.h, deviceScaleFactor: 2, mobile: p.movil, screenWidth: p.w, screenHeight: p.h,
    });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: freighterFalsa() });
    await sinSesionGuardada(page);
    await page.send("Page.navigate", { url: `${base}/?theme=${tema}&red=prueba&lang=es` });
    await page.waitFor("document.readyState === 'complete' && document.fonts && document.fonts.status === 'loaded'", 15000);
    await page.waitFor(HAY_BOTON_ENTRAR_JS, 20000);
    await sleep(600);
    await page.eval(TOCAR_ENTRAR_JS);
    await page.waitFor(HAY_VENTANA_JS, 15000);
    await sleep(500);
    // Billetera sale solo en la compu: en el celular no hay ninguna que ande. En la compu, que falte es una falla.
    if (await page.eval(`!document.querySelector('.ent-velo [data-ir="billetera"]') || !!document.querySelector('.ent-velo [data-ir="billetera"]').closest("[hidden]")`)) {
      if (p.movil) console.log(`  (${pre}: sin Billetera en el celular, el paso de fondos no se mide)`);
      else check(`${pre}: Billetera se ofrece en la compu`, false, "el botón está escondido");
      return;
    }
    await page.eval(`document.querySelector('.ent-velo [data-ir="billetera"]').click(); true`);
    if (!(await page.waitFor(`document.querySelector('.ent-grupo') && document.querySelector('[data-billetera="Varial"]')`, 5000)).ok) {
      check(`${pre}: el paso de fondos se abre`, false, "la billetera Varial de mentira no aparece instalada");
      return;
    }
    await page.eval(`document.querySelector('[data-billetera="Varial"]').click(); true`);
    const ok = await page.waitFor(`document.querySelector('.modal-card .fund')`, 25000);
    check(`${pre}: el paso de fondos se abre`, ok.ok);
    if (!ok.ok) return;
    await sleep(600);
    chequearVentana(`${pre}: el paso de fondos`, await enLaPagina(page, medirAlcance, ".modal-card.login"), p.movil);
    await page.screenshot(join(outDir, `ui-fondos-${p.etiqueta}-${tema}.png`));
  } finally {
    try {
      await page.send("Page.close");
    } catch {
      /* ya cerrada */
    }
  }
}

/**
 * El panel de la cuenta, con diez sorteos de nombres largos en el historial.
 * Lo que se comprueba es lo que falló el 19 de octubre de 2026: que la ✕ y
 * "Cerrar sesión" estén a la vista sin mover la página, y que lo demás se pueda
 * recorrer. Y lo que se prometió al arreglarlo: el teclado.
 */
async function panelDeLaCuenta(page, p, tema, primera) {
  const pre = `${p.etiqueta} ${tema}`;
  await sembrarHistorial(page);
  await clic(page, "#wallet-box .hello");
  const abrio = await page.waitFor(`document.querySelector('.acct-card')`, 10000);
  check(`${pre}: se abre el panel de la cuenta`, abrio.ok);
  if (!abrio.ok) return false;
  await sleep(1300);

  const sem = JSON.parse(
    await page.eval(`JSON.stringify((() => {
      const d = document.querySelector('.acct-card');
      const l = d.getAttribute('aria-labelledby');
      const t = l && document.getElementById(l);
      const a = document.activeElement;
      return { rol: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), titulo: t ? t.textContent.trim() : '', foco: a === d || d.contains(a) };
    })())`),
  );
  check(
    `${pre}: el panel es un diálogo con título (role, aria-modal y aria-labelledby)`,
    sem.rol === "dialog" && sem.modal === "true" && !!sem.titulo,
    JSON.stringify(sem),
  );
  check(`${pre}: el foco entra a la ventana al abrir`, sem.foco);

  // El encabezado (con la ✕) y el pie (con "Cerrar sesión") dentro de la pantalla, sin scroll de la página.
  const g = JSON.parse(
    await page.eval(`JSON.stringify((() => {
      const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
      const dentro = (s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.height > 0 && r.top >= -0.5 && r.bottom <= vh + 0.5 && r.left >= -0.5 && r.right <= vw + 0.5; };
      const x = document.querySelector('.acct-x').getBoundingClientRect();
      const b = document.querySelector('.acct-body');
      const masAlto = b.scrollHeight > b.clientHeight + 1;
      let llega = true;
      if (masAlto) {
        b.scrollTop = b.scrollHeight;
        const ult = b.lastElementChild.getBoundingClientRect(), br = b.getBoundingClientRect();
        llega = ult.bottom <= br.bottom + 1 && /(auto|scroll)/.test(getComputedStyle(b).overflowY);
        b.scrollTop = 0;
      }
      return {
        tarjeta: dentro('.acct-card'), cabecera: dentro('.acct-head'), x: dentro('.acct-x'), pie: dentro('.acct-foot'), salir: dentro('.acct-out'),
        scrollY: window.scrollY, xw: Math.round(x.width), xh: Math.round(x.height), masAlto, llega,
        cuerpo: [b.clientHeight, b.scrollHeight],
      };
    })())`),
  );
  check(
    `${pre}: el encabezado (con la ✕) y el pie (con Cerrar sesión) quedan dentro de la pantalla sin hacer scroll`,
    g.tarjeta && g.cabecera && g.x && g.pie && g.salir,
    `tarjeta ${g.tarjeta} · encabezado ${g.cabecera} · ✕ ${g.x} · pie ${g.pie} · Cerrar sesión ${g.salir}`,
  );
  check(`${pre}: la ✕ mide 44 px como mínimo`, g.xw >= 44 && g.xh >= 44, `${g.xw}x${g.xh}`);
  check(
    `${pre}: el cuerpo se recorre si es más alto que la ventana`,
    g.llega,
    g.masAlto ? `el cuerpo mide ${g.cuerpo[1]} y se ve ${g.cuerpo[0]}` : "todo cabe sin recorrer",
  );

  const m = await enLaPagina(page, medirAlcance, ".acct-card");
  chequearVentana(`${pre}: el panel de la cuenta`, m, p.movil);
  check(
    `${pre}: sin scroll horizontal`,
    (await page.eval(`(() => { const b = document.querySelector('.acct-body'); return b.scrollWidth <= b.clientWidth + 1; })()`)) === true,
    "el cuerpo del panel",
  );

  const q = JSON.parse(await page.eval(PROBE));
  check(`${pre}: sin imágenes rotas`, q.rotas.length === 0, q.rotas.slice(0, 2).join(" | "));
  check(
    `${pre}: sin texto recortado`,
    q.desbordes.length === 0,
    q.desbordes.slice(0, 2).map((d) => `"${d.t}" ${d.sw}>${d.cw}`).join(" | "),
  );
  check(
    `${pre}: contraste del texto`,
    q.texto.length === 0,
    q.texto.slice(0, 3).map((x) => `"${x.t}" ${x.r}<${x.need}`).join(" | "),
  );
  check(`${pre}: sin scroll horizontal en la página`, q.scroll.doc <= q.scroll.vista + 1, `${q.scroll.doc} vs ${q.scroll.vista}`);
  if (p.movil) {
    check(`${pre}: blancos de toque de 44 px en toda la página`, q.toques.length === 0, q.toques.slice(0, 3).map((x) => `"${x.t}" ${x.h}px`).join(" | "));
  }
  await page.screenshot(join(outDir, `ui-cuenta-${p.etiqueta}-${tema}.png`));

  // Teclado: Tab da la vuelta sin escaparse; Esc cierra; el foco vuelve al botón.
  const n = Number(await page.eval(`document.querySelectorAll('.acct-card a[href], .acct-card button, .acct-card select').length`));
  let fuera = 0;
  for (let i = 0; i < n + 3; i++) {
    await tecla(page, "Tab");
    if (!(await page.eval(`!!(document.activeElement && document.activeElement.closest('.acct-card'))`))) fuera++;
  }
  check(`${pre}: Tab no se escapa de la ventana`, fuera === 0, `${fuera} de ${n + 3} pulsaciones salieron`);
  await tecla(page, "Escape");
  const cerro = await page.eval(`!document.querySelector('.acct-card')`);
  check(`${pre}: Esc cierra el panel`, cerro === true);
  const vuelve = await page.eval(`!!(document.activeElement && document.activeElement.classList.contains('hello'))`);
  check(`${pre}: al cerrar, el foco vuelve al botón que la abrió`, vuelve === true);

  // Tocar el fondo también cierra. Recién cerrada una ventana, un toque de más no cuenta (src/ui/toque-de-mas.ts): se espera a que pase.
  await sleep(TRAS_CERRAR_MS);
  await clic(page, "#wallet-box .hello");
  check(`${pre}: el panel se vuelve a abrir`, (await page.waitFor(`document.querySelector('.acct-card')`, 8000)).ok);
  await sleep(300);
  await clic(page, { x: 3, y: 3 });
  check(`${pre}: tocar el fondo cierra el panel`, (await page.eval(`!document.querySelector('.acct-card')`)) === true);

  // Con movimiento reducido no hay animación de entrada. Una vez alcanza: es CSS.
  if (primera) {
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await sleep(TRAS_CERRAR_MS);
    await clic(page, "#wallet-box .hello");
    await page.waitFor(`document.querySelector('.acct-card')`, 8000);
    const an = await page.eval(`getComputedStyle(document.querySelector('.acct-card')).animationName`);
    check(`${pre}: con movimiento reducido el panel no se anima al entrar`, an === "none", an);
    await tecla(page, "Escape");
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  }
  return true;
}

/**
 * Las dos formas del panel que no salen con la cuenta de prueba: una cuenta de
 * Google (sin saldo ni grifo mientras tenga menos de 1 XLM, con un nombre muy
 * largo) y una de Freighter con poco saldo (la insignia del saldo y el botón del
 * grifo, que es lo más alto que puede quedar el bloque de arriba). Se abre
 * `openAccount` con una vista inventada, importando el trozo `account-*.js` que
 * la página ya cargó, y se miden igual que el otro.
 */
async function variantesDelPanel(page, p, tema) {
  const pre = `${p.etiqueta} ${tema}`;
  const url = await page.eval(
    `(performance.getEntriesByType('resource').find((e) => /\\/assets\\/account-[^/?#]+\\.js/.test(e.name)) || {}).name || ''`,
  );
  if (!url) {
    check(`${pre}: las variantes del panel (Google, Freighter)`, false, "no encontré el trozo account-*.js de la página");
    return;
  }
  const abrirCon = async (vista) => {
    await page.eval(`(async () => {
      const m = await import(${JSON.stringify(url)});
      // El panel que hubiera quedado abierto se cierra con su ✕ (el trozo ya no exporta closeAccount: nadie de afuera lo usa, y el empaquetador lo saca).
      document.querySelector('.acct-card [data-k="x"]')?.click();
      m.openAccount({ ...${JSON.stringify(vista)}, onDisconnect() {}, onFund() {} });
      return true;
    })()`);
    const ok = await page.waitFor(`document.querySelector('.acct-card')`, 6000);
    await sleep(900);
    return ok.ok;
  };
  const cerrar = () => page.eval(`(() => { document.querySelector('.acct-card [data-k="x"]')?.click(); return true; })()`);

  if (await abrirCon({ address: CUENTA_FALSA, name: "Mateo Emir Mejía Agreda de la Torre Quispe Mamani", label: "Google", balance: 0 })) {
    const g = JSON.parse(
      await page.eval(`JSON.stringify({
        saldo: !!document.querySelector('.acct-badge:not(.net)'), grifo: !!document.querySelector('[data-k=fund]'),
        red: document.querySelector('.acct-badge.net').textContent, vacio: !!document.querySelector('.acct-empty'),
      })`),
    );
    check(`${pre}: con Google y menos de 1 XLM el panel no muestra el saldo ni el grifo`, !g.saldo && !g.grifo, JSON.stringify(g));
    check(`${pre}: sin sorteos el panel dice algo amable`, g.vacio);
    chequearVentana(`${pre}: el panel de una cuenta de Google con nombre largo`, await enLaPagina(page, medirAlcance, ".acct-card"), p.movil);
    await page.screenshot(join(outDir, `ui-cuenta-google-${p.etiqueta}-${tema}.png`));
  } else check(`${pre}: se abre el panel de una cuenta de Google`, false);

  if (await abrirCon({ address: CUENTA_FALSA, label: "Varial", balance: 5 })) {
    const f = JSON.parse(
      await page.eval(`JSON.stringify({ saldo: !!document.querySelector('.acct-badge:not(.net)'), grifo: !!document.querySelector('[data-k=fund]') })`),
    );
    check(`${pre}: con Varial y 5 XLM el panel muestra el saldo y el grifo`, f.saldo && f.grifo, JSON.stringify(f));
    chequearVentana(`${pre}: el panel de una cuenta de Varial con poco saldo`, await enLaPagina(page, medirAlcance, ".acct-card"), p.movil);
    await page.screenshot(join(outDir, `ui-cuenta-freighter-${p.etiqueta}-${tema}.png`));
  } else check(`${pre}: se abre el panel de una cuenta de Varial`, false);
  await cerrar();
}

/**
 * La ventana de rearmar un comprobante: una tarjeta sin alto máximo propio, que
 * depende de la regla general (el fondo se recorre y la tarjeta se centra con
 * `margin: auto`). Si esa regla se rompe, esta es la primera que se corta: en un
 * celular acostado perdía 40 px por arriba y "Rearmar" y "Cancelar" quedaban
 * fuera de alcance.
 */
async function ventanaDeRearmar(page, p, tema) {
  const pre = `${p.etiqueta} ${tema}`;
  await page.eval(`location.hash = '#mis-sorteos'`);
  const hay = await page.waitFor(`document.querySelector('[data-rearmar]')?.checkVisibility()`, 30000);
  check(`${pre}: el historial ofrece rearmar un comprobante`, hay.ok);
  if (!hay.ok) {
    await page.eval("location.hash = '#sortear'");
    return;
  }
  await page.eval(`document.querySelector('[data-rearmar]').click()`);
  const ok = await page.waitFor(`document.querySelector('.modal-back .modal-card')`, 5000);
  check(`${pre}: se abre la ventana de rearmar`, ok.ok);
  if (ok.ok) {
    await sleep(500);
    chequearVentana(`${pre}: la ventana de rearmar un comprobante`, await enLaPagina(page, medirAlcance, ".modal-back .modal-card"), p.movil, { entra: false });
    await tecla(page, "Escape");
    check(`${pre}: Esc cierra la ventana de rearmar`, (await page.eval(`!document.querySelector('.modal-back')`)) === true);
  }
  await page.eval(`location.hash = '#sortear'`);
  await sleep(300);
}

/**
 * Que el resaltado del título no tape letras de otra línea.
 *
 * El 29 de septiembre de 2026 el recuadro amarillo de "cualquiera puede
 * comprobar" le tapaba las colas a la "q" de "que", en la línea de arriba: el
 * interlineado era apretado y el resaltado, que se dibuja después, subía hasta
 * ahí. Ninguna comprobación lo veía, porque las cajas no se pisaban: se pisaba
 * lo pintado.
 *
 * Por eso se mide por píxeles: una foto del título tal cual y otra con el
 * resaltado sin fondo y con sus letras del color del resto, donde se ven todas
 * las letras del título enteras. Un píxel del centro de una letra de esa
 * segunda foto que en la primera no es de ningún color de letra (ni el del
 * título ni el del resaltado) es una letra tapada: por el amarillo, o por la
 * franja de otro renglón del mismo resaltado. Los bordes suavizados no
 * cuentan: ahí se mezclan los colores aunque nada tape nada.
 *
 * La primera versión solo miraba las letras de afuera del resaltado, y no vio
 * que el renglón de abajo del resaltado le cortaba la cola a la "q" de
 * "cualquiera", en el renglón de arriba. Lo encontró la revisión visual.
 */
async function resaltadoTapa(page) {
  const box = JSON.parse(await page.eval(`(() => { scrollTo(0, 0); const h = document.querySelector('h1'); if (!h || !h.querySelector('.hl')) return JSON.stringify({ w: 0 }); const r = h.getBoundingClientRect(); return JSON.stringify({ x: r.left, y: r.top, w: r.width, h: r.height }); })()`));
  if (!box.w) return { ok: true, detail: "sin resaltado en el título" };
  const clip = { x: Math.max(0, box.x - 4), y: Math.max(0, box.y - 4), width: box.w + 8, height: box.h + 8, scale: 1 };
  const shot = async () => (await page.send("Page.captureScreenshot", { format: "png", clip })).data;
  await sleep(200);
  const a = await shot();
  await page.eval(`(() => { const s = document.createElement('style'); s.id = '__sin-hl'; const tinta = getComputedStyle(document.querySelector('h1')).color; s.textContent = 'html body h1 .hl.hl.hl, html body h1 .hl.hl.hl * { background: none !important; color: ' + tinta + ' !important; }'; document.head.appendChild(s); return true; })()`);
  await sleep(150);
  const b = await shot();
  await page.eval(`(() => { document.getElementById('__sin-hl')?.remove(); return true; })()`);
  const r = JSON.parse(await page.eval(`(async () => {
    const load = async (d) => {
      const im = new Image();
      im.src = 'data:image/png;base64,' + d;
      await im.decode();
      const c = document.createElement('canvas');
      c.width = im.width; c.height = im.height;
      const x = c.getContext('2d');
      x.drawImage(im, 0, 0);
      return x.getImageData(0, 0, c.width, c.height).data;
    };
    const A = await load(${JSON.stringify(a)}), B = await load(${JSON.stringify(b)});
    const rgb = (css) => (css.match(/[0-9.]+/g) || []).slice(0, 3).map(Number);
    const tinta = rgb(getComputedStyle(document.querySelector('h1')).color);
    const tintaHl = rgb(getComputedStyle(document.querySelector('h1 .hl')).color);
    const cerca = (d, i, c) => Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]) < 110;
    const lum = (d, i) => (d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722) / 255;
    const fondo = lum(B, 0);
    const W = ${Math.round(clip.width * 2)}, H = B.length / 4 / W;
    // El interior de una letra: el píxel y sus vecinos a dos píxeles en las
    // cuatro direcciones son letra. Los bordes suavizados cambian apenas de una
    // foto a la otra aunque nada tape nada, y no cuentan.
    const letra = (x, y) => x >= 0 && y >= 0 && x < W && y < H && Math.abs(lum(B, (y * W + x) * 4) - fondo) > 0.55;
    let tapadas = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!(letra(x, y) && letra(x - 2, y) && letra(x + 2, y) && letra(x, y - 2) && letra(x, y + 2))) continue;
        // Tapada de verdad: ni ese píxel ni sus vecinos inmediatos tienen color
        // de letra en la foto normal. Una letra corrida un píxel entre las dos
        // fotos no cuenta; una cola tapada es una zona entera sin letra.
        let hay = false;
        for (let dy = -1; dy <= 1 && !hay; dy++) {
          for (let dx = -1; dx <= 1 && !hay; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            const j = (yy * W + xx) * 4;
            if (cerca(A, j, tinta) || cerca(A, j, tintaHl)) hay = true;
          }
        }
        if (!hay) tapadas++;
      }
    }
    return JSON.stringify({ tapadas });
  })()`));
  return { ok: r.tapadas <= 12, detail: `${r.tapadas} píxeles de letra tapados`, tapadas: r.tapadas };
}

/**
 * La lista sin cuenta (la puerta cerrada). Lo que se lee tiene que leerse: la
 * carga, los premios y las etiquetas no se apagan. El botón de sellar sigue con el
 * color de la casa y dice cuántos nombres hay, lo mismo que con cuenta ("Sellar los
 * 25 nombres", leído de las traducciones). Lleva aria-disabled: abre la entrada y no sella.
 */
const SIN_CUENTA = `JSON.stringify((() => {
  const opacidad = (el) => { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity) || 1; return o; };
  const apagados = ['#ta', '#prize', '#prize-etiqueta', '#btn-sample', '#btn-sala', '#nw-valor', '#nw-menos', '#nw-mas', 'label[for="nw"]', '#nw-atajos button', '#prize-chips button', 'label.chip.live']
    .map(s => document.querySelector(s)).filter(e => e && opacidad(e) < 1).map(e => e.id || e.className || e.tagName);
  const sellar = document.getElementById('btn-freeze');
  return {
    apagados,
    ariaSellar: sellar ? sellar.getAttribute('aria-disabled') : null,
    textoSellar: sellar ? sellar.textContent.trim() : '',
    mundo: document.body.hasAttribute('data-mundo-vivo'),
    principalSellar: !!sellar && sellar.classList.contains('primary') && (!document.body.hasAttribute('data-mundo-vivo') || sellar.checkVisibility()),
  };
})())`;

// En el mundo, Detalles abre Ayuda en un diálogo, no en la página.
async function abrirAyudaDelMundo(page, quien) {
  for (const id of ["mundo-abrir-detalles", "mundo-ver-como"]) {
    const visible = await page.waitFor(`document.getElementById('${id}')?.checkVisibility()`, 4000);
    if (!visible.ok) {
      check(`${quien}: no está el acceso a la ayuda`, false, id);
      return false;
    }
    await page.eval(`document.getElementById('${id}').click(); true`);
  }
  const dialogo = "#mundo-como-se-usa[open]";
  const abierto = await page.waitFor(`document.querySelector('${dialogo}')?.checkVisibility()`, 4000);
  check(`${quien}: se abre el diálogo de ayuda`, abierto.ok);
  if (!abierto.ok) return false;
  // Con Chrome por software el diálogo puede seguir entrando después de 700 ms.
  // Medir el contraste a mitad de la transición mezcla el texto con la mesa.
  const estable = await page.waitFor(`(() => {
    const d = document.querySelector('${dialogo}');
    return d && getComputedStyle(d).opacity === '1' &&
      !d.getAnimations().some(a => a.playState === 'running' || a.pending);
  })()`, 5000);
  if (!estable.ok) {
    check(`${quien}: el diálogo no terminó de abrirse`, false);
    return false;
  }
  return true;
}

async function ayudaMundo(page, quien, movil) {
  if (!await abrirAyudaDelMundo(page, quien)) return false;
  const dialogo = "#mundo-como-se-usa[open]";
  const t = await enLaPagina(page, (selector) => {
    const d = document.querySelector(selector);
    return {
      foco: d.contains(document.activeElement),
      pasos: [...d.querySelectorAll(".mu-paso")].filter(x => x.checkVisibility() && x.innerText.trim()).length,
      principales: d.querySelectorAll(".primary").length,
    };
  }, dialogo);
  check(`${quien}: el foco entra al diálogo`, t.foco);
  check(`${quien}: se ven los tres pasos`, t.pasos === 3, String(t.pasos));
  check(`${quien}: sin botones principales`, t.principales === 0);
  // Entra o se recorre, y se cierra con un toque: un celular no tiene Escape. Después se abre de nuevo para lo que sigue.
  chequearVentana(`${quien}: el diálogo`, await enLaPagina(page, medirAlcance, dialogo), movil, { entra: false });
  await clic(page, `${dialogo} .mu-cerrar`);
  const cerro = await page.waitFor(`!document.querySelector('${dialogo}')`, 4000);
  check(`${quien}: se cierra con un toque en la equis`, cerro.ok);
  return cerro.ok && abrirAyudaDelMundo(page, quien);
}

/**
 * "¿Cómo se usa?" (src/ui/tutorial.ts, diseño del onboarding del 22 de octubre
 * de 2026), en Más opciones: un panel en el lugar, que empuja la página y no tapa nada, sin
 * botones del color de la casa, con las cuatro tarjetas a la vista en
 * escritorio y de a una en el celular, el foco en su título al abrir y de
 * vuelta en el botón al cerrar con Escape. Y lo de siempre: contraste, blancos
 * de toque, sin scroll de costado.
 */
async function abrirTutorial(page, quien, movil) {
  await page.eval("(() => { const d = document.getElementById('mas-opciones'); if (d) d.open = true; return true; })()");
  await sleep(200);
  if (conMomentos) {
    // Con los momentos no hay Opciones: Cómo se usa está en la cabecera de la compu y, en el celular, primero en Más.
    await page.eval(ABRIR_COMO_SE_USA_JS);
  } else {
    const hay = await page.eval("!!document.getElementById('btn-como') && document.getElementById('btn-como').checkVisibility()");
    check(`${quien} está a la vista al abrir Más opciones`, hay);
    if (!hay) return false;
    await page.eval("document.getElementById('btn-como').scrollIntoView({ block: 'center' }); document.getElementById('btn-como').click(); true");
  }
  const panel = await page.waitFor("document.getElementById('como-panel')?.checkVisibility()", 4000);
  if (!panel.ok) {
    check(`${quien}: no apareció el panel`, false);
    return false;
  }
  await sleep(700);
  const t = JSON.parse(await page.eval(`JSON.stringify((() => {
    const p = document.getElementById('como-panel');
    const cs = getComputedStyle(p);
    const ver = [...p.querySelectorAll('.como-tarjeta')].filter((li) => getComputedStyle(li).display !== 'none');
    return {
      abierto: !p.hidden && cs.display !== 'none',
      enElFlujo: cs.position === 'static' || cs.position === 'relative',
      foco: document.activeElement && document.activeElement.id,
      tarjetas: ver.length,
      aca: (p.querySelector('.como-tarjeta.aca') || {}).dataset?.paso || '',
      principales: p.querySelectorAll('.primary').length,
      expandido: document.getElementById('btn-como').getAttribute('aria-expanded'),
    };
  })())`));
  check(`${quien} se abre en el lugar, empujando la página`, t.abierto && t.enElFlujo, JSON.stringify(t));
  check(`${quien}: el foco va a su título`, t.foco === "como-titulo", `foco en ${t.foco}`);
  check(`${quien}: sin ningún botón de color adentro`, t.principales === 0, `${t.principales}`);
  check(`${quien}: ${movil ? "una tarjeta a la vez" : conMomentos ? "las tres tarjetas" : "las cuatro tarjetas"}`, movil ? t.tarjetas === 1 : t.tarjetas === (conMomentos ? 3 : 4), `${t.tarjetas} a la vista`);
  check(`${quien}: abre en el paso en que se está ("Estás acá")`, t.aca === "2", `marca el ${t.aca || "ninguno"}`);
  return true;
}

async function tutorialEnLaPagina(page, etiqueta, tema, movil) {
  const quien = `${etiqueta} ${tema}: "¿Cómo se usa?"`;
  const mundo = await page.eval("document.body.hasAttribute('data-mundo-vivo')");
  if (mundo) {
    if (!await ayudaMundo(page, quien, movil)) return;
  } else if (!await abrirTutorial(page, quien, movil)) return;
  const q = JSON.parse(await page.eval(PROBE));
  check(`${quien}: contraste del texto`, q.texto.length === 0, q.texto.slice(0, 3).map((x) => `"${x.t}" ${x.r}<${x.need}`).join(" | "));
  check(`${quien}: sin scroll horizontal`, q.scroll.doc <= q.scroll.vista + 1, `${q.scroll.doc} vs ${q.scroll.vista}`);
  check(`${quien}: nada se sale de su caja`, q.desbordes.length === 0, q.desbordes.slice(0, 3).map((x) => `"${x.t}" ${x.sw}>${x.cw}`).join(" | "));
  if (movil) check(`${quien}: blancos de toque de 44 px`, q.toques.length === 0, q.toques.slice(0, 3).map((x) => `"${x.t}" ${x.h}px`).join(" | "));
  if (!mundo) await page.eval("document.getElementById('como-panel').scrollIntoView({ block: 'start' }); true");
  await sleep(300);
  await page.screenshot(join(outDir, `ui-tutorial-${etiqueta}-${tema}.png`));
  // De a una: "Siguiente" pasa a la tarjeta que sigue.
  if (!mundo && movil) {
    await page.eval("document.getElementById('como-sig').click(); true");
    await sleep(200);
    const paso = await page.eval("[...document.querySelectorAll('#como-panel .como-tarjeta')].find((li) => getComputedStyle(li).display !== 'none')?.dataset.paso || ''");
    check(`${quien}: "Siguiente" pasa de tarjeta`, paso === "3", `se ve la ${paso}`);
  }
  if (!mundo) await page.eval("document.getElementById('como-titulo').focus(); true");
  await tecla(page, "Escape");
  // Recién cerrada una ventana, un toque de más no cuenta (`TOQUE_DE_MAS_MS`, 400 ms): lo que sigue es un toque de verdad.
  await sleep(600);
  if (mundo) {
    const volvio = await page.eval("!document.querySelector('#mundo-como-se-usa[open]') && document.activeElement.id === 'mundo-abrir-detalles'");
    check(`${quien}: Escape lo cierra y el foco vuelve a Detalles`, volvio);
    return;
  }
  const c = JSON.parse(await page.eval("JSON.stringify({ cerrado: document.getElementById('como-panel').hidden, foco: document.activeElement && (document.activeElement.id || document.activeElement.className) })"));
  check(`${quien}: Escape lo cierra y el foco vuelve al botón`, c.cerrado && (conMomentos ? ["momento-como-fila", "mas-btn"] : ["btn-como"]).includes(c.foco), JSON.stringify(c));
}

/**
 * Cada pestaña empieza sin una sesión guardada. Todas comparten el almacenamiento del
 * sitio, y la cuenta de prueba de una pantalla volvía sola en la siguiente: desde el
 * 22 de octubre de 2026, mientras vuelve una sesión guardada la puerta dice
 * "Retomando tu cuenta…" sin botón, y la que vuelve deja la cabecera con la cuenta, así
 * que "sin cuenta", la ventana de ingreso y el paso de fondos no se podían mirar.
 * Antes funcionaba de casualidad: el botón de la puerta aparecía antes de que la
 * sesión terminara de volver. Solo se borra qué tipo de sesión había (la pestaña que ya
 * tiene la suya la conserva en memoria) y la marca de Google.
 */
async function sinSesionGuardada(page) {
  // La página carga más recursos que los 250 que Chrome conserva por defecto.
  // Sin esto se pierden las URL de account e history aunque estén cargados.
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: "performance.setResourceTimingBufferSize(5000)",
  });
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: "(() => { try { for (const k of Object.keys(localStorage)) if (/^tinkazo\.session\.kind\.|^tinkazo\.pollar\.intent$/.test(k)) localStorage.removeItem(k); } catch {} })()",
  });
}

/**
 * La cuenta, siempre a la vista (26 de octubre de 2026, docs/ux.md, "La cabecera"). Lo que se mide del chip de la
 * cabecera, en la herramienta (`#wallet-box .cuenta-chip`) y en las páginas de lectura (`header .pg-auth`).
 */
const SONDA_CHIP = `JSON.stringify((() => {
  const chip = document.querySelector('#wallet-box .cuenta-chip, header .pg-auth');
  const marca = document.querySelector('header .wordmark');
  if (!chip || !marca) return { hay: false };
  const r = chip.getBoundingClientRect();
  const m = marca.getBoundingClientRect();
  const vp = document.documentElement.clientWidth;
  const aviso = document.getElementById('cuenta-aviso');
  return {
    hay: true,
    estado: chip.dataset.estado || '',
    etiqueta: chip.tagName.toLowerCase(),
    texto: (chip.textContent || '').replace(/\\s+/g, ' ').trim(),
    aria: chip.getAttribute('aria-label') || '',
    ocupado: chip.getAttribute('aria-busy') === 'true',
    rol: chip.getAttribute('role') || '',
    titulo: chip.getAttribute('title') || '',
    boton: chip.tagName === 'BUTTON' || chip.tagName === 'A',
    alto: Math.round(r.height), ancho: Math.round(r.width),
    arriba: Math.round(r.top), derecha: Math.round(r.right), vp, barDer: Math.round(document.querySelector('header .bar').getBoundingClientRect().right),
    mismaFila: Math.abs(r.top + r.height / 2 - (m.top + m.height / 2)) < 40,
    cabecera: Math.round(document.querySelector('header').getBoundingClientRect().height),
    desborda: chip.scrollWidth > chip.clientWidth + 2,
    primaria: chip.classList.contains('primary'),
    cara: !!chip.querySelector('.hello-face'),
    visto: !!chip.querySelector('.cc-ok'),
    fotoRota: [...chip.querySelectorAll('img')].some((i) => i.complete && i.naturalWidth === 0),
    scrollX: document.documentElement.scrollWidth - vp,
    avisoVivo: aviso ? { texto: (aviso.textContent || '').trim(), rol: aviso.getAttribute('role'), live: aviso.getAttribute('aria-live') } : null,
  };
})())`;

/** Si el sitio que se mira lleva la cabecera nueva: se pregunta una vez, en la portada. */
async function tieneCabeceraNueva(browser) {
  const c = await browser.open("about:blank");
  try {
    await c.send("Page.navigate", { url: `${base}/` });
    await c.waitFor("document.readyState === 'complete' && !!document.querySelector('header')", 20000);
    return (await c.eval("!!document.querySelector('header.s-cab')")) === true;
  } finally {
    await c.send("Page.close").catch(() => undefined);
  }
}

/** Lo común a los tres estados: está, arriba a la derecha y en la fila del logo, de 44 px, sin salirse ni agrandar la página. */
function chequearChip(pre, c, p) {
  check(`${pre}: la cuenta se ve en la cabecera`, c.hay);
  if (!c.hay) return;
  check(`${pre}: arriba a la derecha, en la fila del logo`, c.mismaFila && c.arriba < 130 && c.derecha <= c.vp + 1 && c.derecha >= c.barDer - 48, `arriba ${c.arriba}, derecha ${c.derecha} (la cabecera termina en ${c.barDer}) de ${c.vp}, ${c.mismaFila ? "misma fila" : "otra fila"}`);
  check(`${pre}: mide 44 px de alto como mínimo`, c.alto >= 43.5, `${c.alto} px`);
  check(`${pre}: no se corta ni agranda la página`, !c.desborda && c.scrollX <= 1 + (p.w === 761 ? 10 : 0), `desborda ${c.desborda}, scroll de costado ${c.scrollX} px`);
  // Una sola fila de cabecera donde la cabecera es de una línea (más de 1100 px): la cuenta no cae debajo del logo.
  if (p.w > 1100) check(`${pre}: la cabecera queda en una sola fila`, c.cabecera <= 100, `${c.cabecera} px de alto`);
  check(`${pre}: no lleva el color de la casa`, !c.primaria);
}

/**
 * Los tres estados del chip y las páginas de lectura. `sinCuenta` es la herramienta sin sesión. Después, una página
 * con una sesión guardada que tarda en volver (Freighter, que no está: la librería tarda dos segundos en rendirse) para
 * ver "Retomando…", y las páginas de lectura, sin cuenta y con una guardada.
 */
async function chipsFueraYRetomando(browser, sinCuenta, p, tema) {
  const pre = `${p.etiqueta} ${tema}`;
  const f = JSON.parse(await sinCuenta.eval(SONDA_CHIP));
  chequearChip(`${pre}: sin cuenta`, f, p);
  if (f.hay) {
    check(`${pre}: sin cuenta, dice "Entrar" y es un botón con nombre`, f.estado === "fuera" && f.etiqueta === "button" && /Entrar/.test(f.aria) && /Entrar/.test(f.texto), `"${f.texto}" · ${f.aria}`);
    await sinCuenta.screenshot(join(outDir, `ui-chip-fuera-${p.etiqueta}-${tema}.png`));
  }

  // Retomando: una sesión de Freighter guardada que no vuelve (no hay extensión) tarda un par de segundos en rendirse.
  const r = await browser.open("about:blank");
  try {
    await r.send("Emulation.setDeviceMetricsOverride", { width: p.w, height: p.h, deviceScaleFactor: 2, mobile: p.movil, screenWidth: p.w, screenHeight: p.h });
    await r.send("Page.addScriptToEvaluateOnNewDocument", { source: "(() => { try { localStorage.setItem('tinkazo.session.kind.testnet', 'freighter'); } catch {} })()" });
    await r.send("Page.navigate", { url: `${base}/?theme=${tema}&red=prueba&lang=es#sortear` });
    const vi = await r.waitFor("document.querySelector('#wallet-box [data-estado=\"retomando\"]')", 6000);
    check(`${pre}: mientras la sesión guardada vuelve, el chip dice "Retomando…"`, vi.ok);
    if (vi.ok) {
      const c = JSON.parse(await r.eval(SONDA_CHIP));
      check(`${pre}: "Retomando…" no es un botón y avisa que está ocupado`, !c.boton && c.ocupado && c.rol === "status", `${c.etiqueta} · aria-busy ${c.ocupado} · role ${c.rol}`);
      check(`${pre}: "Retomando…" no agranda la cabecera`, c.mismaFila && c.scrollX <= 1, `${c.mismaFila ? "misma fila" : "otra fila"}, ${c.scrollX} px de costado`);
      const gate = JSON.parse(await r.eval("JSON.stringify({ texto: document.getElementById('gate').textContent.trim(), botones: document.querySelectorAll('#gate button').length })"));
      check(`${pre}: y la puerta no ofrece entrar de nuevo`, gate.botones === 0 && /Retomando/.test(gate.texto), JSON.stringify(gate));
      await r.screenshot(join(outDir, `ui-chip-retomando-${p.etiqueta}-${tema}.png`));
    }
    // Sin la extensión, la sesión no vuelve: la cuenta queda como "Entrar" y no se repite la espera.
    const fin = await r.waitFor("document.querySelector('#wallet-box [data-estado=\"fuera\"]')", 15000);
    check(`${pre}: si la sesión no vuelve, el chip pasa a "Entrar"`, fin.ok);
  } finally {
    await r.send("Page.close").catch(() => undefined);
  }

  // Las páginas de lectura (juegos.html): "Entrar" y, con una sesión guardada, "Mi cuenta · Google".
  for (const guardada of [null, "google"]) {
    const l = await browser.open("about:blank");
    try {
      await l.send("Emulation.setDeviceMetricsOverride", { width: p.w, height: p.h, deviceScaleFactor: 2, mobile: p.movil, screenWidth: p.w, screenHeight: p.h });
      await l.send("Page.addScriptToEvaluateOnNewDocument", {
        source: guardada
          ? `(() => { try { localStorage.setItem('tinkazo.session.kind.testnet', '${guardada}'); localStorage.setItem('tinkazo.pollar.intent', 'google'); } catch {} })()`
          : "(() => { try { for (const k of Object.keys(localStorage)) if (/^tinkazo\\.session\\.kind\\.|^tinkazo\\.pollar\\.intent$/.test(k)) localStorage.removeItem(k); } catch {} })()",
      });
      await l.send("Page.navigate", { url: `${base}/juegos.html?theme=${tema}&red=prueba&lang=es` });
      await l.waitFor("document.readyState === 'complete' && !!document.querySelector('header .pg-auth')", 20000);
      await sleep(400);
      const c = JSON.parse(await l.eval(SONDA_CHIP));
      const quien = `${pre}: en juegos.html ${guardada ? "con una sesión guardada" : "sin cuenta"}`;
      chequearChip(quien, c, p);
      if (c.hay) {
        if (guardada) check(`${quien}, dice "Mi cuenta" y por dónde entró`, c.estado === "dentro" && c.etiqueta === "a" && /Mi cuenta/.test(c.texto) && /Google/.test(c.texto) && c.cara && c.visto, `"${c.texto}"`);
        else check(`${quien}, dice "Entrar" y lleva a la herramienta`, c.estado === "fuera" && c.etiqueta === "a" && /Entrar/.test(c.texto), `"${c.texto}"`);
        // En inglés se lee en inglés (los textos de la página traen "Sign in" y "My account").
        await elegirIdioma(l, "en");
        await sleep(300);
        const en = JSON.parse(await l.eval(SONDA_CHIP));
        check(`${quien}, en inglés se lee en inglés`, guardada ? /My account/.test(en.texto) && /Google/.test(en.texto) : /Sign in/.test(en.texto) || /Sign in/.test(en.aria), `"${en.texto}"`);
        await l.screenshot(join(outDir, `ui-chip-lectura-${guardada ? "dentro" : "fuera"}-${p.etiqueta}-${tema}.png`));
        // El idioma se recuerda en el navegador: sin esto, todo lo que se mira después (otra página, otro tema, otra
        // pantalla) se leía en inglés y las comprobaciones en español fallaban.
        await elegirIdioma(l, "es");
        const idiomas = await mirarLaLista(l);
        check(`${quien}, la lista de idiomas entra en la pantalla y cada uno se toca`, idiomas.ok, idiomas.detalle);
      }
      check(`${pre}: juegos.html ${guardada ? "con sesión" : "sin cuenta"}, sin excepciones`, l.exceptions.length === 0, l.exceptions.slice(0, 2).join(" | "));
    } finally {
      await l.send("Page.close").catch(() => undefined);
    }
  }
}

// No forzar ?mundo=1: interesa detectar también un armado con la cara equivocada.
async function hayMesa(page, pre) {
  if (!exigirMundo) return true;
  const lista = await page.waitFor("document.body.hasAttribute('data-mundo-vivo') && document.getElementById('mundo-abrir-detalles')?.checkVisibility()", 8000);
  if (!lista.ok) check(`${pre}: no apareció la mesa del mundo`, false);
  return lista.ok;
}

async function run() {
  await mkdir(outDir, { recursive: true });
  const browser = await launch({ width: 1440, height: 900 });
  try {
    console.log(`\nAuditando la interfaz contra ${base}\n`);

    let primera = true;
    for (const p of PANTALLAS) {
      if (soloPantalla && soloPantalla !== p.etiqueta) continue;
      const etiqueta = p.etiqueta;
      for (const tema of ["dark", "light"]) {
        const page = await browser.open("about:blank");
        await page.send("Emulation.setDeviceMetricsOverride", {
          width: p.w, height: p.h, deviceScaleFactor: 2, mobile: p.movil,
          screenWidth: p.w, screenHeight: p.h,
        });
        await sinSesionGuardada(page);
        await page.send("Page.navigate", { url: `${base}/?theme=${tema}&red=prueba&lang=es` });
        await page.waitFor("document.readyState === 'complete' && document.fonts && document.fonts.status === 'loaded'", 15000);

        const tapa = await resaltadoTapa(page);
        check(`${etiqueta} ${tema}: el resaltado del título no tapa letras`, tapa.ok, tapa.detail);

        // Antes de conectar, la lista en su pantalla: sin cuenta se arma igual y
        // solo el botón de sellar queda apagado. Va en otra pestaña, para no
        // tocar el recorrido de la cuenta. La lista de ejemplo deja el botón
        // habilitado (no `disabled`), así su contraste sí se mide.
        const sinCuenta = await browser.open("about:blank");
        try {
          await sinCuenta.send("Emulation.setDeviceMetricsOverride", {
            width: p.w, height: p.h, deviceScaleFactor: 2, mobile: p.movil,
            screenWidth: p.w, screenHeight: p.h,
          });
          await sinSesionGuardada(sinCuenta);
          await sinCuenta.send("Page.navigate", { url: `${base}/?theme=${tema}&red=prueba&lang=es#sortear` });
          await sinCuenta.waitFor("document.readyState === 'complete' && document.fonts && document.fonts.status === 'loaded'", 15000);
          const lista = await sinCuenta.waitFor(`${HAY_BOTON_ENTRAR_JS} && ${HERRAMIENTA_ARMADA_JS}`, 20000);
          if (!lista.ok) {
            check(`${etiqueta} ${tema}: no apareció la herramienta sin cuenta`, false);
            continue;
          }
          await sinCuenta.eval(`document.getElementById('btn-sample').click(); true`);
          await sleep(900);
          await sinCuenta.eval(A_LA_MESA_JS);
          if (!await hayMesa(sinCuenta, `${etiqueta} ${tema}`)) return;
          const f = JSON.parse(await sinCuenta.eval(SIN_CUENTA));
          check(
            `${etiqueta} ${tema}: sin cuenta, lo que se lee no se apaga`,
            f.apagados.length === 0,
            f.apagados.join(", "),
          );
          check(
            `${etiqueta} ${tema}: sin cuenta, "${f.mundo || conMomentos ? "Entrar para sellar" : "Sellar los N nombres"}" es la acción principal`,
            f.ariaSellar === "true" && (f.mundo || conMomentos ? /^(Entrar para sellar|Sign in to seal)$/ : teclaConNombres()).test(f.textoSellar) && f.principalSellar,
            `aria-disabled ${f.ariaSellar}, "${f.textoSellar}", principal ${f.principalSellar}`,
          );
          const sq = JSON.parse(await sinCuenta.eval(PROBE));
          check(
            `${etiqueta} ${tema}: sin cuenta, contraste del texto`,
            sq.texto.length === 0,
            sq.texto.slice(0, 3).map((x) => `"${x.t}" ${x.r}<${x.need}`).join(" | "),
          );
          check(`${etiqueta} ${tema}: sin cuenta, sin scroll horizontal`, sq.scroll.doc <= sq.scroll.vista + 1, `${sq.scroll.doc} vs ${sq.scroll.vista}`);
          if (p.movil) {
            check(`${etiqueta} ${tema}: sin cuenta, blancos de toque de 44 px`, sq.toques.length === 0, sq.toques.slice(0, 3).map((x) => `"${x.t}" ${x.h}px`).join(" | "));
          }
          // Nada pide entrar encima de "Pegar lista" (1 de noviembre de 2026): la cuenta se pide con el chip "Entrar" de la
          // cabecera, que es secundario, y con la tecla de sellar, que abre la entrada.
          const g = await enLaPagina(sinCuenta, (selector) => {
            const puerta = document.getElementById("gate"), b = document.querySelector(selector);
            return { visible: getComputedStyle(puerta).display !== "none", alto: Math.round(puerta.getBoundingClientRect().height), chip: !!b && b.getBoundingClientRect().width > 0 && !b.classList.contains("primary") };
          }, SELECTOR_CHIP_ENTRAR);
          check(`${etiqueta} ${tema}: sin cuenta, la puerta no se ve y la cabecera ofrece Entrar sin color de la casa`, !g.visible && g.alto === 0 && g.chip, `puerta ${g.visible ? "visible" : "escondida"}, chip ${g.chip}`);
          // La cuenta, siempre a la vista: "Entrar", "Retomando…" y las páginas de lectura.
          await chipsFueraYRetomando(browser, sinCuenta, p, tema);
          await tutorialEnLaPagina(sinCuenta, etiqueta, tema, p.w <= 760);
          // La letra grande (docs/ux.md): ningún texto del flujo por debajo de 16 px (13 en rótulos, pasos y cuenta).
          const tx = JSON.parse(await sinCuenta.eval(sondaTexto({ solo: "main" })));
          check(
            `${etiqueta} ${tema}: letra grande, ningún texto del flujo por debajo de ${UMBRALES.flujo} px`,
            !tx.error && tx.chicos.length === 0,
            tx.error || tx.chicos.slice(0, 3).map((x) => `"${x.texto}" ${x.px} px (${x.donde})`).join(" | "),
          );
          const campos = JSON.parse(await sinCuenta.eval(`JSON.stringify([...document.querySelectorAll('main textarea, main input:not([type=file]):not([type=hidden]), main select')].filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => (e.id || e.tagName) + ' ' + getComputedStyle(e).fontSize))`));
          check(`${etiqueta} ${tema}: los campos son de 16 px, para que el celular no agrande la página al tocarlos`, campos.length === 0, campos.join(", "));
          // No alcanza con que la tecla parezca la principal: tiene que abrir el ingreso.
          if (f.mundo && f.principalSellar) {
            await clic(sinCuenta, "#btn-freeze");
            const ingreso = await sinCuenta.waitFor(HAY_VENTANA_JS, 5000);
            check(`${etiqueta} ${tema}: la acción principal de la mesa abre el ingreso`, ingreso.ok);
          }
        } finally {
          try {
            await sinCuenta.send("Page.close");
          } catch {
            /* ya cerrada */
          }
        }

        const ok = await connect(page, p, tema);
        if (ok !== null) check(`${etiqueta} ${tema}: conecta una cuenta`, ok);
        if (!ok) continue;

        // La cabecera, con la sesión abierta.
        const cab = JSON.parse(await page.eval(`JSON.stringify((() => {
          const box = document.getElementById('wallet-box');
          const r = box.getBoundingClientRect();
          const hello = box.querySelector('.hello');
          const hr = hello ? hello.getBoundingClientRect() : null;
          return {
            dentro: r.right <= innerWidth + 1 && r.left >= -1,
            nombre: hello ? hello.textContent.trim() : '',
            cortado: hello ? hello.scrollWidth > hello.clientWidth + 2 : false,
            foto: !!box.querySelector('.hello-face'),
          };
        })())`));
        check(`${etiqueta} ${tema}: la cabecera entra en la pantalla`, cab.dentro);
        check(`${etiqueta} ${tema}: el nombre no queda cortado`, !cab.cortado, cab.nombre);
        // La cuenta de adentro: la cara con su ✓, el nombre y por dónde entró, arriba a la derecha.
        const dentro = JSON.parse(await page.eval(SONDA_CHIP));
        chequearChip(`${etiqueta} ${tema}: con la cuenta adentro`, dentro, p);
        if (dentro.hay) {
          check(
            `${etiqueta} ${tema}: con la cuenta adentro, el chip es el de la cuenta (cara con su ✓), sin imagen rota, y su título termina en la dirección`,
            dentro.estado === "dentro" && dentro.cara && dentro.visto && !dentro.fotoRota && /: G[A-Z0-9]{20,}$/.test(dentro.titulo) && /Cuenta de prueba|Test account/.test(dentro.aria),
            `${dentro.estado} · "${dentro.texto}" · ${dentro.aria}`,
          );
          check(`${etiqueta} ${tema}: al entrar se anuncia a los lectores de pantalla`, !!dentro.avisoVivo && /cuenta de prueba|test account/i.test(dentro.avisoVivo.texto) && dentro.avisoVivo.rol === "status", dentro.avisoVivo ? `"${dentro.avisoVivo.texto}"` : "no hay #cuenta-aviso");
          await page.screenshot(join(outDir, `ui-chip-dentro-${etiqueta}-${tema}.png`));
        }

        await page.screenshot(join(outDir, `ui-cabecera-${etiqueta}-${tema}.png`));

        // El panel de la cuenta, en sus tres formas, y el paso de fondos.
        if (await panelDeLaCuenta(page, p, tema, primera)) {
          primera = false;
          await variantesDelPanel(page, p, tema);
        }
        await ventanaDeRearmar(page, p, tema);
        await pasoDeFondos(browser, p, tema);

        // El selector de juegos, que aparece al congelar.
        if (tema === "dark" && !sinJuegos) {
          await page.eval(`document.getElementById('btn-sample').click()`);
          // Sellar en testnet a veces falla de pasada ("La red rechazó la
          // transacción. Suele ser pasajero"): la pantalla misma dice que se
          // pruebe de nuevo, y el auditor lo hace hasta tres veces. Cada intento
          // espera a que la lista se congele o a que el botón vuelva a estar
          // disponible con el error a la vista. Si no se congela, el detalle
          // dice qué mostraba la pantalla: así se distingue la red de un defecto.
          let cong = { ok: false };
          let estado = "";
          for (let intento = 1; intento <= 3 && !cong.ok; intento++) {
            await page.eval(`document.getElementById('btn-freeze').click()`);
            await page.waitFor(
              `getComputedStyle(document.getElementById('sec-frozen')).display !== 'none' || (!document.getElementById('btn-freeze').disabled && !!((document.getElementById('seal-status') || {}).textContent || '').trim() && getComputedStyle(document.getElementById('seal-status')).display !== 'none')`,
              120000,
            );
            cong = { ok: (await page.eval(`getComputedStyle(document.getElementById('sec-frozen')).display !== 'none'`)) === true };
            estado = await page.eval(`((document.getElementById('seal-status') || {}).textContent || '').trim().slice(0, 100)`);
          }
          check(`${etiqueta}: la lista se congela`, cong.ok, cong.ok ? "" : `la pantalla decía: "${estado}"`);
          if (cong.ok) {
            // Las miniaturas son capturas reales del juego, una por tema: a la vista
            // (las de debajo cargan al llegar), cada botón enciende solo la de su tema,
            // sin imagen rota. Esperar un poco: son perezosas.
            // Los juegos salen al tocar Cambiar.
            await page.eval("(() => { if (!document.getElementById('sec-frozen').classList.contains('ver-juegos')) document.getElementById('btn-cambiar').click(); return true; })()");
            await page.eval(`document.querySelector('.gamepick').scrollIntoView({block:'center'})`);
            await sleep(1500);
            const mini = JSON.parse(await page.eval(`JSON.stringify([...document.querySelectorAll('.gamepick button')].filter((b) => !${BOTON_APAGADO_JS}(b)).map((b) => {
              const vis = [...b.querySelectorAll('img.sel-img')].filter((i) => getComputedStyle(i).display !== 'none');
              const i = vis[0];
              return { id: b.id, visibles: vis.length, cargada: !!i && i.complete && i.naturalWidth > 0, claro: !!i && /-light\.webp$/.test(i.getAttribute('src') || ''), ancho: i ? Math.round(i.getBoundingClientRect().width) : 0, alto: i ? Math.round(i.getBoundingClientRect().height) : 0 };
            }))`));
            // Contra los botones del selector, no contra un número escrito a
            // mano: eran seis, y al sumar juegos el auditor fallaba solo.
            const botones = Number(await page.eval(`[...document.querySelectorAll('.gamepick button')].filter((b) => !${BOTON_APAGADO_JS}(b)).length`));
            check(`${etiqueta}: hay una miniatura por juego`, mini.length === botones && botones > 0 && mini.every((m) => m.visibles === 1), `${mini.filter((m) => m.visibles === 1).length} de ${botones}`);
            const rotas = mini.filter((m) => !m.cargada);
            check(`${etiqueta}: las miniaturas cargan, ninguna rota`, rotas.length === 0, rotas.map((m) => m.id).join(", "));
            const deOtroTema = mini.filter((m) => m.claro !== (tema === "light"));
            check(`${etiqueta}: cada miniatura es la del tema ${tema}`, deOtroTema.length === 0, deOtroTema.map((m) => m.id).join(", "));
            const sinTamano = mini.filter((m) => m.ancho < 60 || m.alto < 30);
            check(`${etiqueta}: las miniaturas se ven de un tamaño legible`, sinTamano.length === 0, sinTamano.map((m) => `${m.id} ${m.ancho}x${m.alto}`).join(", "));
            // Desde el pedido 629 no hay interruptor En 3D / En 2D: el 3D es lo que se ve siempre y el 2D es solo el respaldo
            // de los equipos que no pueden. Con la carrera elegida, se comprueba que no aparezca nada para elegirlo.
            await sleep(200);
            // Al sellar se abre la espera en grande, que tapa la página: «Volver a la página» la cierra y deja ver el selector.
            await page.eval(`document.querySelector('[data-volver]')?.click()`);
            await sleep(500);
            await page.eval(`(() => { const c = document.getElementById('btn-cambiar'); if (c && c.getBoundingClientRect().width > 0) c.click(); })()`);
            await sleep(300);
            await page.eval(`document.getElementById('g-race').click()`);
            await sleep(400);
            const sinInterruptor = await page.eval(`!document.getElementById('btn-3d') && !document.getElementById('ver3d-row')`);
            check(`${etiqueta}: no hay interruptor para pasar del 3D al 2D`, sinInterruptor === true, String(sinInterruptor));
            await sleep(200);
            await page.screenshot(join(outDir, `ui-juegos-${etiqueta}.png`));
          }
        }

        check(`${etiqueta} ${tema}: sin excepciones`, page.exceptions.length === 0, page.exceptions.slice(0, 2).join(" | "));
        try {
          await page.send("Page.close");
        } catch {
          /* ya cerrada */
        }
      }
    }
    // El estadio en un proyector (1920x1080) y en una laptop (1366x768): el subtítulo y los botones se leen
    // desde el fondo, y no queda el número de la ronda ni la marca con texto. Los nombres y los contadores
    // de adentro del lienzo los mide audit-identidad.
    if (!soloPantalla || soloPantalla === "proyector") {
      for (const [w, h] of [[1920, 1080], [1366, 768]]) {
        const e = await browser.open("about:blank");
        try {
          await e.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false, screenWidth: w, screenHeight: h });
          await sinSesionGuardada(e);
          await e.send("Page.navigate", { url: `${base}/?demo=wheel&lead=6&theme=dark&lang=es` });
          const abrio = await e.waitFor("document.getElementById('stadium') && document.getElementById('stadium').style.display === 'block' && document.getElementById('commentary').textContent.trim() !== ''", 60000);
          check(`proyector ${w}x${h}: el estadio arranca con subtítulo`, abrio.ok);
          if (abrio.ok) {
            const m = JSON.parse(await e.eval(`JSON.stringify((() => {
              const vis = (el) => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden'; };
              const px = (sel) => { const el = document.querySelector(sel); return el ? parseFloat(getComputedStyle(el).fontSize) : 0; };
              const cont = document.querySelector('#stadium .st-actions');
              return {
                alto: innerHeight,
                sub: px('#commentary'),
                boton: Math.min(px('#st-sound'), px('#st-skip')),
                ronda: vis(document.getElementById('st-round')),
                marca: [...document.querySelectorAll('.st-brand > span')].filter((s) => s.textContent.trim() && vis(s) && !s.querySelector('svg')).length,
                escondidos: !!cont && getComputedStyle(cont).transitionProperty.includes('opacity'),
              };
            })())`));
            check(`proyector ${w}x${h}: el subtítulo mide ${Math.round(m.sub)} px (${((m.sub / m.alto) * 100).toFixed(1)} % del alto)`, m.sub / m.alto >= UMBRALES.estadio.subtitulo);
            check(`proyector ${w}x${h}: Sonido y Saltar miden ${Math.round(m.boton)} px (${((m.boton / m.alto) * 100).toFixed(1)} % del alto)`, m.boton / m.alto >= UMBRALES.estadio.botones);
            check(`proyector ${w}x${h}: sin el número de la ronda ni la marca con texto`, !m.ronda && m.marca === 0, `ronda visible ${m.ronda}, marca ${m.marca}`);
          }
          check(`proyector ${w}x${h}: sin excepciones`, e.exceptions.length === 0, e.exceptions.slice(0, 2).join(" | "));
        } finally {
          await e.send("Page.close").catch(() => undefined);
        }
      }
    }
    // La cabecera del sitio nuevo (<header class="s-cab">) es otra: el logo, los enlaces o el botón de Más, un solo botón del idioma y
    // la cuenta, siempre en una fila. Se mide en la portada y en una página de lectura, del celular más angosto a la compu, con las
    // mismas letras del peor caso. Las comprobaciones de más abajo son de la cabecera de antes y se corren solo cuando está ella.
    const conCabeceraNueva = !soloPantalla || soloPantalla === "cabecera" ? await tieneCabeceraNueva(browser) : false;
    if (conCabeceraNueva) {
      for (const [ruta, quien] of [["/?red=oficial", "la portada"], [`/${PAGINA_DE_LECTURA}?red=prueba`, PAGINA_DE_LECTURA]]) {
        for (const idioma of ["es", "en"]) {
          for (const ancho of ANCHOS_CABECERA_NUEVA) {
            for (const { nombre, preparar, marca } of [{ nombre: "su letra", preparar: "true", marca: "normal" }, ...PREPARACIONES_CABECERA_NUEVA]) {
              const c = await browser.open("about:blank");
              const movil = ancho < 760;
              try {
                await c.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: 800, deviceScaleFactor: movil ? 2 : 1, mobile: movil, screenWidth: ancho, screenHeight: 800 });
                await sinSesionGuardada(c);
                const tema = idioma === "es" ? "dark" : "light";
                await c.send("Page.navigate", { url: `${base}${ruta}&theme=${tema}&lang=${idioma}` });
                await c.waitFor("document.readyState === 'complete' && document.fonts && document.fonts.status === 'loaded' && !!document.querySelector('header.s-cab .cuenta-chip')", 20000);
                await c.eval(preparar);
                await sleep(400);
                const r = evaluarCabeceraNueva(JSON.parse(await c.eval(SONDA_CABECERA_NUEVA)));
                check(`cabecera nueva de ${quien} ${ancho} px ${idioma} con ${nombre}: una sola fila, sin pisarse y con dónde tocar`, r.ok, r.detalle);
                await c.screenshot(join(outDir, `ui-cabecera-nueva-${ruta.startsWith("/?") ? "portada" : "lectura"}-${ancho}-${idioma}-${marca}.png`));
              } finally {
                await c.send("Page.close").catch(() => undefined);
              }
            }
          }
        }
      }
    }
    // La cabecera de escritorio en una sola fila, en el modo Oficial (la marca más ancha), con las campañas abiertas, con la letra
    // ancha del peor caso y con la cuenta abierta (la de quien organiza, que es la más ancha), en español y en inglés, en los cuatro
    // saltos de la cabecera (1101, 1200, 1280 y 1440 px). Con cinco entradas en la fila, el grupo de la derecha (idioma, marca y cuenta)
    // cayó a una segunda fila y nada lo avisó. La cuenta abierta se arma a mano (cuentaAbiertaJs) porque en modo Oficial no hay forma
    // de abrir una sesión de verdad sin Google: es una estimación del ancho, y la medida con la sesión real la hace audit-flujo.mjs.
    // La evaluación vive en `lib/cabecera-fila.mjs`, con su prueba.
    if (!conCabeceraNueva && (!soloPantalla || soloPantalla === "cabecera")) {
      for (const tema of ["dark", "light"]) {
        for (const idioma of ["es", "en"]) {
          for (const ancho of ANCHOS_CABECERA) {
            const c = await browser.open("about:blank");
            try {
              await c.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: 800, deviceScaleFactor: 1, mobile: false, screenWidth: ancho, screenHeight: 800 });
              await sinSesionGuardada(c);
              await c.send("Page.navigate", { url: `${base}/?theme=${tema}&red=oficial&lang=${idioma}` });
              await c.waitFor("document.readyState === 'complete' && document.fonts && document.fonts.status === 'loaded' && !!document.querySelector('header .header-lado') && !!document.querySelector('#wallet-box .cuenta-chip')", 20000);
              // La cuenta abierta con un nombre de pila largo, en lugar del chip de Entrar.
              const puesta = await c.eval(cuentaAbiertaJs(idioma));
              // Con la letra ancha del peor caso (la de las máquinas de GitHub), no la de esta máquina: ver lib/cabecera-fila.mjs.
              const cambiados = await c.eval(FORZAR_LETRA_ANCHA);
              await sleep(400);
              const medida = JSON.parse(await c.eval(SONDA_FILA_CABECERA));
              const r = !puesta
                ? { ok: false, detalle: "no se pudo poner la cuenta abierta en la cabecera: la medida no sería la de quien organiza" }
                : cambiados > 0
                  ? evaluarFilaCabecera(medida)
                  : { ok: false, detalle: "no se pudo poner la letra ancha en la cabecera: la medida no sería la del peor caso" };
              check(`cabecera ${ancho} px ${tema} ${idioma} en modo Oficial con la cuenta abierta: el grupo de la derecha queda en la fila del logo`, r.ok, r.detalle);
              await c.screenshot(join(outDir, `ui-cabecera-${ancho}-${idioma}-${tema}.png`));
            } finally {
              await c.send("Page.close").catch(() => undefined);
            }
          }
        }
      }
    }
    // La fila del celular: con la letra ancha de las máquinas de GitHub y con la letra del sistema agrandada al 120 %, al 130 % y al
    // 150 % (los saltos de Android), en español y en inglés, y también por debajo de 412 px, donde Empresas vive dentro de Más. La
    // flecha de Más no puede quedar pegada al borde ni empujar la página de costado. Empresas puede achicarse con puntos suspensivos:
    // es lo que la fila hace cuando no hay lugar. Las mismas letras miden la fila del celular de la página de lectura, más abajo.
    if (!conCabeceraNueva && (!soloPantalla || soloPantalla === "cabecera")) {
      for (const idioma of ["es", "en"]) {
        for (const ancho of ANCHOS_CELULAR) {
          for (const { nombre, preparar, marca } of PREPARACIONES_DE_LETRA) {
            const c = await browser.open("about:blank");
            try {
              await c.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: 800, deviceScaleFactor: 2, mobile: true, screenWidth: ancho, screenHeight: 800 });
              await sinSesionGuardada(c);
              await c.send("Page.navigate", { url: `${base}/?theme=dark&red=oficial&lang=${idioma}` });
              await c.waitFor("document.readyState === 'complete' && document.fonts && document.fonts.status === 'loaded' && !!document.querySelector('header .topnav .mas-btn')", 20000);
              await c.eval(preparar);
              await sleep(400);
              const r = evaluarFilaCelular(JSON.parse(await c.eval(SONDA_FILA_CELULAR)));
              check(`cabecera celular ${ancho} px ${idioma} con ${nombre}: la flecha de Más queda a la vista`, r.ok, r.detalle);
              await c.screenshot(join(outDir, `ui-cabecera-celular-${ancho}-${idioma}-${marca}.png`));
              // Y la lista que abre Más: la regla que aprieta el relleno de la fila no puede quitarle a sus renglones los 16 px de aire.
              const lista = evaluarListaMas(JSON.parse(await c.eval(SONDA_LISTA_MAS)));
              check(`cabecera celular ${ancho} px ${idioma} con ${nombre}: la lista de Más conserva el relleno de sus renglones`, lista.ok, lista.detalle);
            } finally {
              await c.send("Page.close").catch(() => undefined);
            }
          }
        }
      }
    }
    // La cabecera de una página de lectura (issue 309), que lleva la misma entrada de las empresas que la portada y con sus mismas
    // reglas. Se mide PAGINA_DE_LECTURA (juegos.html, la de los botones del idioma más grandes) con una sesión de Google guardada:
    // su chip, Mi cuenta y la vía, es el más ancho de esas páginas, que no llevan la marca del modo. En escritorio, en los cuatro
    // saltos y con la letra ancha, que el idioma y la cuenta queden en la fila del logo con su aire y que Empresas diga el nombre
    // de su ancho. En el celular, en los mismos anchos y con las mismas letras, lo mismo que en la portada. Y por debajo de 412 px,
    // en la portada y en la página, que Empresas siga dentro de Más. La evaluación vive en `lib/cabecera-fila.mjs`, con su prueba.
    if (!conCabeceraNueva && (!soloPantalla || soloPantalla === "cabecera")) {
      const LISTO = "document.readyState === 'complete' && document.fonts && document.fonts.status === 'loaded'";
      const abrir = async (ruta, ancho, movil, antes) => {
        const c = await browser.open("about:blank");
        await c.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: 800, deviceScaleFactor: movil ? 2 : 1, mobile: movil, screenWidth: ancho, screenHeight: 800 });
        await antes(c);
        await c.send("Page.navigate", { url: `${base}${ruta}` });
        return c;
      };
      const conSesion = (c) => c.send("Page.addScriptToEvaluateOnNewDocument", { source: SESION_GUARDADA_JS });
      for (const tema of ["dark", "light"]) {
        for (const idioma of ["es", "en"]) {
          for (const ancho of ANCHOS_CABECERA) {
            const c = await abrir(`/${PAGINA_DE_LECTURA}?theme=${tema}&red=prueba&lang=${idioma}`, ancho, false, conSesion);
            try {
              await c.waitFor(`${LISTO} && !!document.querySelector('header .pg-lado .pg-auth')`, 20000);
              const dentro = await c.eval("document.querySelector('header .pg-auth').dataset.estado === 'dentro'");
              const cambiados = await c.eval(FORZAR_LETRA_ANCHA);
              await sleep(400);
              const medida = JSON.parse(await c.eval(SONDA_FILA_CABECERA));
              const r = dentro !== true
                ? { ok: false, detalle: "la sesión guardada no puso Mi cuenta en la cabecera: la medida no sería la del chip más ancho" }
                : cambiados > 0
                  ? evaluarFilaCabecera(medida)
                  : { ok: false, detalle: "no se pudo poner la letra ancha en la cabecera: la medida no sería la del peor caso" };
              check(`cabecera de ${PAGINA_DE_LECTURA} ${ancho} px ${tema} ${idioma} con la cuenta guardada: el idioma y la cuenta quedan en la fila del logo`, r.ok, r.detalle);
              await c.screenshot(join(outDir, `ui-cabecera-lectura-${ancho}-${idioma}-${tema}.png`));
            } finally {
              await c.send("Page.close").catch(() => undefined);
            }
          }
        }
      }
      for (const idioma of ["es", "en"]) {
        for (const ancho of ANCHOS_CELULAR) {
          for (const { nombre, preparar, marca } of PREPARACIONES_DE_LETRA) {
            const c = await abrir(`/${PAGINA_DE_LECTURA}?theme=dark&red=prueba&lang=${idioma}`, ancho, true, sinSesionGuardada);
            try {
              await c.waitFor(`${LISTO} && !!document.querySelector('header .topnav .mas-btn')`, 20000);
              await c.eval(preparar);
              await sleep(400);
              const r = evaluarFilaCelular(JSON.parse(await c.eval(SONDA_FILA_CELULAR)));
              check(`cabecera de ${PAGINA_DE_LECTURA} celular ${ancho} px ${idioma} con ${nombre}: la flecha de Más queda a la vista`, r.ok, r.detalle);
              await c.screenshot(join(outDir, `ui-cabecera-lectura-celular-${ancho}-${idioma}-${marca}.png`));
              const lista = evaluarListaMas(JSON.parse(await c.eval(SONDA_LISTA_MAS)));
              check(`cabecera de ${PAGINA_DE_LECTURA} celular ${ancho} px ${idioma} con ${nombre}: la lista de Más conserva el relleno de sus renglones`, lista.ok, lista.detalle);
            } finally {
              await c.send("Page.close").catch(() => undefined);
            }
          }
        }
      }
      for (const [ruta, quien, archivo] of [["/?theme=dark&red=oficial", "la portada", "portada"], [`/${PAGINA_DE_LECTURA}?theme=dark&red=prueba`, PAGINA_DE_LECTURA, "lectura"]]) {
        for (const idioma of ["es", "en"]) {
          for (const ancho of ANCHOS_CELULAR_SIN_FILA) {
            const c = await abrir(`${ruta}&lang=${idioma}`, ancho, true, sinSesionGuardada);
            try {
              await c.waitFor(`${LISTO} && !!document.querySelector('header .topnav .mas-btn')`, 20000);
              await c.eval(FORZAR_LETRA_ANCHA);
              await sleep(400);
              const r = evaluarEmpresasEnMas(JSON.parse(await c.eval(SONDA_EMPRESAS_EN_MAS)));
              check(`cabecera celular de ${quien} ${ancho} px ${idioma} con letra ancha: por debajo de 412 px Empresas va dentro de Más`, r.ok, r.detalle);
              await c.screenshot(join(outDir, `ui-cabecera-sin-fila-${archivo}-${ancho}-${idioma}.png`));
            } finally {
              await c.send("Page.close").catch(() => undefined);
            }
          }
        }
      }
    }
    // "¿Cómo se usa?" también a 200 % de zoom (la laptop de 1362x632 al doble: 681x316), sin cuenta.
    if (!soloPantalla || soloPantalla === "zoom-200") {
      for (const tema of ["dark", "light"]) {
        const z = await browser.open("about:blank");
        try {
          await z.send("Emulation.setDeviceMetricsOverride", { width: 681, height: 316, deviceScaleFactor: 2, mobile: false, screenWidth: 681, screenHeight: 316 });
          await sinSesionGuardada(z);
          await z.send("Page.navigate", { url: `${base}/?theme=${tema}&red=prueba&lang=es#sortear` });
          const lista = await z.waitFor(HERRAMIENTA_ARMADA_JS, 20000);
          if (!lista.ok) {
            check(`zoom-200 ${tema}: no apareció la herramienta sin cuenta`, false);
            continue;
          }
          await z.eval("document.getElementById('btn-sample').click(); true");
          await sleep(900);
          await z.eval(A_LA_MESA_JS);
          if (!await hayMesa(z, `zoom-200 ${tema}`)) return;
          await tutorialEnLaPagina(z, "zoom-200", tema, true);
          check(`zoom-200 ${tema}: sin excepciones`, z.exceptions.length === 0, z.exceptions.slice(0, 2).join(" | "));
        } finally {
          await z.send("Page.close").catch(() => undefined);
        }
      }
    }
  } finally {
    await browser.close();
  }
}

run()
  .catch((e) => check("la auditoría corrió sin caerse", false, String(e).slice(0, 160)))
  .finally(() => {
    let malas = 0;
    for (const c of checks) {
      if (!c.ok) malas++;
      console.log(`  ${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` · ${c.detail}` : ""}`);
    }
    console.log("");
    console.log(malas ? `RECHAZADO: ${checks.length - malas}/${checks.length}` : `APROBADO: ${checks.length}/${checks.length} comprobaciones`);
    console.log(`Capturas en ${outDir}/ui-*.png\n`);
    emitirJson({ auditor: "audit-ui", objetivo: "sitio", checks });
    process.exit(malas ? 1 : 0);
  });
