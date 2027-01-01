/**
 * Lo que `scripts/audit-legible.mjs` necesita y se puede probar sin Chrome: la
 * regla de tamaños, cómo se juzga una medida y el código que corre adentro de
 * la página (se escribe como funciones de verdad y se manda con `toString()`,
 * así `legible.test.mjs` lo ejecuta contra una página de mentira).
 *
 * La regla (la del 25 de octubre de 2026), en
 * píxeles CSS de la pantalla:
 *
 *   proyector 1920×1080: 28 px lo secundario, 48 px lo principal
 *   celular    390×844:  16 px lo secundario, 22 px lo principal
 *   herramienta:         16 px lo secundario, 22 px lo principal
 *
 * El proyector es lo que mira la sala: el lienzo y los subtítulos del estadio, y
 * el nombre del ganador. La herramienta es la página que usa quien organiza (la
 * portada, la lista, la espera, la ronda lista, el resultado), en el tamaño que
 * sea: la regla de letra dice que "lo que mira la sala se mide con 28/48 a
 * 1920 y 16/22 a 390; la herramienta, con 16/22". Medir la herramienta con la
 * regla del proyector llenaba el informe de textos que nadie proyecta (primera
 * corrida con Chrome, 26 de octubre de 2026).
 *
 * Principal es lo que se lee primero: los títulos, el botón de la acción, el
 * nombre del ganador y el cartel del estadio. Todo lo demás es secundario.
 */

export const REGLAS = {
  proyector: { nombre: "proyector", ancho: 1920, alto: 1080, celular: false, secundario: 28, principal: 48 },
  celular: { nombre: "celular", ancho: 390, alto: 844, celular: true, secundario: 16, principal: 22 },
  herramienta: { nombre: "herramienta", secundario: 16, principal: 22 },
  // El piso de las páginas de lectura y de la herramienta en todas las pantallas (`--paginas`). Se midió el
  // 1 de noviembre de 2026: ver `docs/ux.md`, «La letra, con la cifra medida».
  paginas: { nombre: "páginas", secundario: 14, principal: 18 },
};

/**
 * Cuánto se perdona por debajo del mínimo, en píxeles: un 15,9 que sale de un
 * tamaño en `rem` o en `vh` es un 16 que no se ve distinto.
 */
export const TOLERANCIA = 0.5;

/**
 * Cada cuántos cuadros mira el muestreador del estadio (a 1/64 s de juego cada uno): un cuarto de segundo entre muestras.
 */
export const CADA_CUADROS = 16;
export const SEGUNDOS_POR_MUESTRA = CADA_CUADROS / 64;

/**
 * Cuántas muestras (dos segundos de juego) a un tamaño parecido y por debajo del mínimo hacen una falla aunque la
 * mediana pase. La mediana dice el tamaño de la mayor parte del tiempo y dejó pasar a los nombres de la carrera, que en
 * el remate de un celular bajaban a 10,7 px durante diez segundos de veintiséis (26 de octubre de
 * 2026). Solo cuenta la letra que se queda chica: de la mitad del mínimo para arriba, y a un tamaño que no cambia más
 * de `VARIACION_SOSTENIDO`. Un nombre que entra, sale o se da vuelta, como las cartas de De pie al repartirse, pasa por
 * esos tamaños de camino y no es letra chica.
 */
export const MUESTRAS_SOSTENIDO = 8;
export const VARIACION_SOSTENIDO = 1.3;

/**
 * Lo que ganan las mayúsculas: lo que cuenta es el ángulo de la altura de la x,
 * y la letra versal de la marca gana un 35 %: "un rótulo de 14 en mayúsculas
 * vale como uno de 16" (regla de letra, 25 de octubre de 2026).
 */
export const FACTOR_MAYUSCULAS = 1.35;

/** `proyector=28:48,celular=16:22,herramienta=16:22`: otra regla, sin tocar el código. */
export function reglasDe(texto = "") {
  const r = { proyector: { ...REGLAS.proyector }, celular: { ...REGLAS.celular }, herramienta: { ...REGLAS.herramienta }, paginas: { ...REGLAS.paginas } };
  for (const par of texto.split(",").filter(Boolean)) {
    const m = /^(proyector|celular|herramienta|paginas)=(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(par.trim());
    if (!m) throw new Error(`regla mal escrita: «${par}» (se espera proyector=28:48, celular=16:22, herramienta=16:22 o paginas=14:18)`);
    r[m[1]].secundario = Number(m[2]);
    r[m[1]].principal = Number(m[3]);
  }
  return r;
}

/**
 * Las páginas que se miden con `--paginas` (las de lectura, la herramienta y las que abre un enlace), con
 * la ruta que se abre. `{LIBRE}` y `{EVENTO}` se arman en el auditor con los de muestra, sin red. Con `true`, el show no baja:
 * el evento se mide como lo encuentra quien no vio ninguno, sin que arranque.
 */
export const PAGINAS = [
  ["index", "/"],
  ["juegos", "/juegos.html"],
  ["historia", "/historia.html"],
  ["seguridad", "/seguridad.html"],
  ["precios", "/precios.html"],
  ["terminos", "/terminos.html"],
  ["como-funciona", "/como-funciona.html"],
  ["marca", "/marca.html"],
  ["lista", "/lista.html"],
  ["verificar", "/verificar.html?instant=1#{LIBRE}"],
  ["evento", "/evento.html?instant=1#{EVENTO}"],
  ["evento-por-ver", "/evento.html#{EVENTO}", true],
  ["c", "/c.html"],
  ["vivo", "/vivo.html"],
];

/** Un comprobante sin anclar, con la ronda de los vectores: abre verificar.html y evento.html sin red. */
const GENTE = ["María Quispe", "Jorge Mamani", "Lucía Flores", "Carlos Choque", "Ana Vargas", "Diego Rojas", "Elena Condori", "Pablo Gutiérrez", "Sofía Aguilar", "Rodrigo Peña", "Valeria Torrez", "Miguel Arce"];
export const COMPROBANTE_DE_MUESTRA = { v: 2, names: GENTE, round: 32254977, signature: "a77a689daae687c7b16e6f9388d4ebbb7b368d09d7a6c33ad1dfd75d32e4114cfbdcf3e2cc54f4fee659abf2ac7ef9ac" };
/** El mismo sorteo en la página de un evento, con quien sale de verdad: si no cuadra, no tiene show. */
export const EVENTO_DE_MUESTRA = { v: 1, kind: "evento", titulo: "Evento de prueba", sorteos: [{ ...COMPROBANTE_DE_MUESTRA, ganadores: ["Valeria Torrez"] }] };

/** Las pantallas de `docs/ux.md` y los anchos de celular que no cubren: [nombre, ancho, alto, celular]. */
export const PANTALLAS = [
  ["laptop-100", 1362, 632, false],
  ["escritorio", 1280, 720, false],
  ["tablet-h", 1024, 560, false],
  ["celular-h", 844, 390, true],
  ["celular", 390, 844, true],
  ["zoom-200", 681, 316, false],
  ["celular-320", 320, 640, true],
];

export const minimoPara = (tamano, principal) => (principal ? tamano.principal : tamano.secundario);

const mediana = (xs) => {
  const v = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return v.length ? v[v.length >> 1] : NaN;
};

/**
 * Los textos del DOM contra la regla. Los que comparten selector, tamaño y
 * rol se juntan en una sola falla (el pie de página son cuarenta enlaces con
 * el mismo estilo: se arregla una vez), y la falla cuenta cuántos son.
 * Devuelve `{ medidos, grupos }`, cada grupo con su primer texto (`caja`) para la captura.
 *
 * Con `herramienta` (la regla de la página de quien organiza), los textos que no
 * son para la sala se juzgan con ella y solo los marcados `sala` (el nombre del
 * ganador) con la del tamaño. Sin ella, todos con la del tamaño: así se juzga el
 * DOM del estadio, que es todo para la sala.
 *
 * `factorMayusculas` es lo que vale la letra en mayúsculas: 1.35 para el estadio y
 * 1 en las páginas (`--paginas`), donde 13 px son 13 px aunque sean mayúsculas.
 */
export function evaluarDom(textos, tamano, herramienta = null, factorMayusculas = FACTOR_MAYUSCULAS) {
  const vistos = new Map();
  for (const t of textos) {
    const k = `${t.ruta}|${t.texto}`;
    const previo = vistos.get(k);
    if (!previo || t.px > previo.px) vistos.set(k, t);
  }
  const unicos = [...vistos.values()];
  const grupos = new Map();
  for (const t of unicos) {
    const deHerramienta = !!herramienta && !t.sala;
    const minimo = minimoPara(deHerramienta ? herramienta : tamano, t.principal);
    if ((t.mayusculas ? t.px * factorMayusculas : t.px) >= minimo - TOLERANCIA) continue;
    const k = `${t.ruta}|${t.px.toFixed(1)}|${t.principal ? "p" : "s"}|${deHerramienta ? "h" : "r"}|${t.mayusculas ? "m" : "n"}`;
    const g = grupos.get(k) ?? { ruta: t.ruta, px: t.px, minimo, principal: !!t.principal, herramienta: deHerramienta, mayusculas: !!t.mayusculas, textos: [], caja: { x: t.x, y: t.y, w: t.w, h: t.h } };
    g.textos.push(t.texto);
    grupos.set(k, g);
  }
  return { medidos: unicos.length, grupos: [...grupos.values()].sort((a, b) => a.px / a.minimo - b.px / b.minimo) };
}

/**
 * Los textos que dibuja Pixi contra la regla: los que se vieron en al menos dos
 * muestras y cuya mediana (el tamaño que tuvieron la mayor parte del tiempo,
 * sin el instante de entrar o salir) queda debajo del mínimo de su capa. El
 * cartel del ganador es lo principal; nombres, marcador y escena, lo secundario.
 */
export function evaluarEstadio(textos, tamano) {
  const malos = [];
  let medidos = 0;
  for (const t of textos) {
    if (t.n < 2) continue;
    medidos++;
    const minimo = minimoPara(tamano, t.capa === "podio");
    const chico = t.mediana < minimo - TOLERANCIA;
    // Aunque la mediana pase: pasó dos segundos o más leyéndose chico (`MUESTRAS_SOSTENIDO`).
    const sostenido = !chico && (t.estable ?? 0) >= MUESTRAS_SOSTENIDO;
    if (!chico && !sostenido) continue;
    malos.push({
      texto: t.s, capa: t.capa, mediana: t.mediana, max: t.max, n: t.n, minimo, caja: t.box, recorte: t.recorte ?? null,
      sostenido, bajo: t.estable ?? 0, min: t.menorBajo ?? t.min,
    });
  }
  const peor = (m) => (m.sostenido ? m.min : m.mediana) / m.minimo;
  malos.sort((a, b) => peor(a) - peor(b));
  return { medidos, malos };
}

/**
 * Los textos del lienzo que quedaron bajo la regla, juntos por capa y por
 * tamaño: veinte nombres con la misma etiqueta chica son una sola falla, que
 * se arregla en un solo lugar, y la falla dice cuántos son.
 */
export function agruparEstadio(malos) {
  const g = new Map();
  for (const m of malos) {
    // Los que se leen chico la mayor parte del tiempo, por su mediana; los que solo lo pasan un rato, por lo más chico
    // que sostuvieron, de a dos píxeles (un nombre a 10,7 y otro a 10,9 son la misma falla).
    const medida = m.sostenido ? m.min : m.mediana;
    const k = `${m.capa}|${m.sostenido ? "s" : "m"}|${m.sostenido ? Math.round(medida / 2) * 2 : Math.round(medida)}`;
    const x = g.get(k) ?? { capa: m.capa, mediana: medida, minimo: m.minimo, textos: [], max: m.max, recorte: null, sostenido: !!m.sostenido, bajo: 0 };
    x.textos.push(m.texto);
    x.max = Math.max(x.max, m.max);
    x.mediana = Math.min(x.mediana, medida);
    x.bajo = Math.max(x.bajo, m.bajo ?? 0);
    if (!x.recorte && m.recorte) x.recorte = m.recorte;
    g.set(k, x);
  }
  return [...g.values()].sort((a, b) => a.mediana / a.minimo - b.mediana / b.minimo);
}

/* ───────── lo que corre adentro de la página ───────── */

/**
 * Los textos visibles del DOM bajo una raíz (o de toda la página), con su
 * tamaño de letra en píxeles de pantalla (el de CSS por la escala con que se
 * dibuja) y su caja en coordenadas de la página.
 */
export function escanearDom(raizSel) {
  const raiz = raizSel ? document.querySelector(raizSel) : document.body;
  if (!raiz) return [];
  // Un `h2.kicker` es un rótulo (una etiqueta sobre el título), no el título.
  const PRINCIPAL = "h1, h2:not(.kicker), .winner-name, #btn-draw, #btn-freeze, #btn-again-sin, button.primary";
  // Lo que mira la sala aunque esté en la página de quien organiza: el nombre del ganador.
  const SALA = ".winner-name, #winner-cards";
  // `.sr-only` es texto solo para lectores de pantalla (una caja de 1 px): no se ve, no se mide.
  const OCULTOS = "script, style, noscript, template, svg, canvas, [aria-hidden='true'], .sr-only, [inert]";
  const ruta = (el) => {
    const id = el.id ? `#${el.id}` : "";
    const cls = el.classList.length ? `.${[...el.classList].slice(0, 2).join(".")}` : "";
    return `${el.tagName.toLowerCase()}${id}${cls}`;
  };
  const visible = (el) => {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.2) return false;
    }
    return true;
  };
  const salida = [];
  const cache = new Map();
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const n = w.currentNode;
    const texto = (n.nodeValue || "").replace(/\s+/g, " ").trim();
    if (texto.length < 2) continue;
    const p = n.parentElement;
    if (!p || p.closest(OCULTOS)) continue;
    if (!cache.has(p)) cache.set(p, visible(p));
    if (!cache.get(p)) continue;
    const r = document.createRange();
    r.selectNodeContents(n);
    const rect = r.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    const caja = p.getBoundingClientRect();
    // Una caja de 2 px o menos no es texto a la vista (lo escondido con recorte, como `.sr-only`).
    if (caja.width <= 2 || caja.height <= 2) continue;
    const escala = p.offsetWidth > 0 && caja.width > 0 ? caja.width / p.offsetWidth : 1;
    const px = parseFloat(getComputedStyle(p).fontSize) * (escala > 0.05 && escala < 20 ? escala : 1);
    salida.push({
      texto: texto.slice(0, 60),
      px: Math.round(px * 100) / 100,
      ruta: ruta(p),
      principal: !!p.closest(PRINCIPAL),
      sala: !!p.closest(SALA),
      mayusculas: getComputedStyle(p).textTransform === "uppercase",
      x: rect.left + window.scrollX,
      y: rect.top + window.scrollY,
      w: rect.width,
      h: rect.height,
    });
  }
  return salida;
}

/** En qué paso del sorteo está la página (los botones son los de `audit-flujo`). */
export function estadoDelSorteo() {
  const visible = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return false;
    const cs = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    return cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0;
  };
  const draw = document.getElementById("btn-draw");
  return {
    lista: visible("#btn-freeze"),
    esperando: visible("#btn-draw") && !!draw && !!draw.disabled,
    ronda: visible("#btn-draw") && !!draw && !draw.disabled,
    resultado: document.querySelectorAll(".winner-name").length > 0,
  };
}

/**
 * El muestreador del estadio: cada cierto número de cuadros mira los textos
 * que dibuja Pixi (se llega a ellos por `window.__app`, el gancho que Pixi
 * llama al arrancar), anota su tamaño en pantalla y, de los que quedan chicos,
 * se guarda un recorte del lienzo para la captura. Es el mismo cálculo que
 * `audit-pantalla.mjs` (tamaño de letra por la escala de la transformación
 * del mundo), pero guarda cada texto y no solo el más chico del cuadro.
 */
export function instalarMuestreador(config) {
  const L = { textos: new Map(), muestras: 0, vio: false, fin: false, errores: [], recortes: 0 };
  window.__legible = L;
  const CAPAS = ["fondo", "escena", "hud", "nombres", "podio"];
  const minimo = (capa) => (capa === "podio" ? config.principal : config.secundario);
  // Cuántas de las medidas chicas caben en una ventana de tamaños parecidos: la más grande no pasa de `variacion`
  // veces la más chica (1,3 si no se pide otra). Es lo que distingue letra chica de letra que pasa por esos tamaños.
  const estables = (medidas) => {
    const variacion = config.variacion ?? 1.3;
    const v = [...medidas].sort((a, b) => a - b);
    let mejor = 0;
    for (let i = 0, j = 0; i < v.length; i++) {
      while (v[i] > v[j] * variacion) j++;
      mejor = Math.max(mejor, i - j + 1);
    }
    return mejor;
  };
  const recortar = (b) => {
    const cv = document.getElementById("pixi-canvas");
    if (!cv || !cv.width || !window.innerWidth) return null;
    const k = cv.width / window.innerWidth;
    const x0 = Math.max(0, b.x - 16);
    const y0 = Math.max(0, b.y - 16);
    const w = Math.min(window.innerWidth - x0, b.width + 32);
    const h = Math.min(window.innerHeight - y0, b.height + 32);
    if (w < 4 || h < 4 || w * h > 640 * 360) return null;
    const c2 = document.createElement("canvas");
    c2.width = Math.ceil(w * k);
    c2.height = Math.ceil(h * k);
    c2.getContext("2d").drawImage(cv, x0 * k, y0 * k, w * k, h * k, 0, 0, c2.width, c2.height);
    return c2.toDataURL("image/png");
  };
  const registrar = (s, capa, px, nodo) => {
    const k = `${capa}|${s.slice(0, 40)}`;
    let r = L.textos.get(k);
    if (!r) {
      r = { s: s.slice(0, 40), capa, px: [], max: 0, box: null, recorte: null, pxRecorte: 0, veces: 0, bajo: 0, menorBajo: 1e9, chicos: [] };
      L.textos.set(k, r);
    }
    if (r.px.length < 400) r.px.push(px);
    // Cuántas muestras se leyó chico (de la mitad del mínimo para arriba, y sin el medio píxel de tolerancia):
    // la mediana no ve al nombre que pasa un rato achicado.
    if (px >= 0.5 * minimo(capa) && px < minimo(capa) - 0.5) {
      r.bajo++;
      if (r.chicos.length < 400) r.chicos.push(px);
      if (px < r.menorBajo) r.menorBajo = px;
    }
    const b = nodo.getBounds();
    if (px > r.max) {
      r.max = px;
      r.box = [b.x, b.y, b.width, b.height];
    }
    if (px < minimo(capa) && r.veces < 3 && (r.recorte === null ? L.recortes < 8 : px > r.pxRecorte)) {
      try {
        const rec = recortar(b);
        if (rec) {
          if (r.recorte === null) L.recortes++;
          r.recorte = rec;
          r.pxRecorte = px;
          r.veces++;
        }
      } catch (e) {
        L.errores.push(String(e));
      }
    }
  };
  const visitar = (nodo, capa, alfaPadre) => {
    if (!nodo.visible || !nodo.renderable) return;
    const a = alfaPadre * nodo.alpha;
    // Lo que entra o sale, apenas visible, no cuenta.
    if (a < 0.5) return;
    if (typeof nodo.text === "string" && nodo.style) {
      const s = nodo.text.trim();
      if (s.length >= 2) {
        const wt = nodo.worldTransform;
        // Un texto a escala cero (la carta que todavía no entró) mide cero, no uno: con `|| 1` se anotaba a su tamaño natural.
        const escala = Math.hypot(wt.a, wt.b);
        const px = (parseFloat(nodo.style.fontSize) || 0) * (Number.isFinite(escala) ? escala : 1);
        if (px > 0) registrar(s, capa, px, nodo);
      }
    }
    for (const h of nodo.children || []) visitar(h, capa, a);
  };
  L.muestrear = () => {
    const est = document.getElementById("stadium");
    const abierto = !!est && getComputedStyle(est).display === "block";
    if (abierto) L.vio = true;
    else if (L.vio) L.fin = true;
    const app = window.__app;
    if (!abierto || !app || !app.stage) return;
    L.muestras++;
    // Los juegos en 3D suman arriba de la escena la capa de los nombres que siguen a cada muñeco: contarla corría a todas las demás.
    let i = 0;
    for (const raiz of app.stage.children) visitar(raiz, raiz.label === "etiquetas" ? "nombres" : CAPAS[i++] || "otra", 1);
  };
  L.resumen = () =>
    [...L.textos.values()].map((r) => {
      const v = [...r.px].sort((x, y) => x - y);
      return { s: r.s, capa: r.capa, n: v.length, mediana: v[v.length >> 1], max: r.max, min: v[0], bajo: r.bajo, estable: estables(r.chicos), menorBajo: r.bajo ? r.menorBajo : null, box: r.box, recorte: r.recorte };
    });
}

/**
 * Lo que se inyecta antes de que cargue la página del estadio: el reloj en
 * turbo de `audit-emocion.mjs` (veinte cuadros de juego por cuadro real, de a
 * 1/64 s, así que la animación es la misma que a velocidad normal), el gancho
 * de Pixi y el muestreador, que mira cada `cada` cuadros.
 */
export function preludioEstadio({ cada = CADA_CUADROS, principal, secundario }) {
  return `(() => {
  const RAF = window.requestAnimationFrame.bind(window);
  let virt = 0, id = 0, cuadro = 0;
  const cbs = new Map();
  window.__app = null;
  window.__PIXI_APP_INIT__ = (app) => { window.__app = app; };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => virt;
  (${instalarMuestreador.toString()})(${JSON.stringify({ principal, secundario, variacion: VARIACION_SOSTENIDO })});
  const bombear = () => {
    // Al menos un cuadro por cuadro real, aunque el juego ya no pida ninguno: así
    // el muestreador se entera de que el estadio se cerró.
    for (let i = 0; i < 20; i++) {
      const lote = [...cbs.values()];
      cbs.clear();
      virt += 1000 / 64;
      cuadro++;
      for (const cb of lote) { try { cb(virt); } catch (e) {} }
      if (cuadro % ${cada} === 0) { try { window.__legible.muestrear(); } catch (e) { window.__legible.errores.push(String(e)); } }
      if (!cbs.size) break;
    }
    RAF(bombear);
  };
  RAF(bombear);
})()`;
}

/** Una expresión para evaluar una función de arriba en la página. */
export const llamar = (fn, ...argumentos) => `JSON.stringify((${fn.toString()})(${argumentos.map((a) => JSON.stringify(a)).join(", ")}))`;

/** La mediana de una lista, para quien la necesite fuera de la página. */
export { mediana };

/** Un nombre de archivo seguro para una captura. */
export const archivoDe = (...partes) =>
  `${partes
    .join("-")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w.-]+/g, "_")
    .slice(0, 90)}.png`;
