/**
 * El recorrido del auditor de flujo en la pantalla del mundo (`node scripts/audit-flujo.mjs --ficha mundo`, #773 y #626).
 *
 * El mismo sorteo que recorre `audit-flujo.mjs` en la herramienta de antes, con la misma cuenta de prueba y la ronda de verdad, pero
 * con lo que esa pantalla promete: es un solo lugar, sin barra de lo que sigue, sin indicador de pasos a la vista y sin bajar la
 * página. En cada paso hay UNA tecla, siempre abajo, y dice lo que toca. En cada uno se mide, sin tocar nada:
 *
 *  - que haya una tecla y una sola, entera en la pantalla, sin nada encima, y que diga lo de ese paso;
 *  - que nada se pueda correr de costado ni hacia abajo, y que nada que se toca quede cortado ni fuera de la pantalla;
 *  - que lo que se toca mida 44 px o más;
 *  - que ningún botón corte su texto, y que ningún texto quede tapado por otra cosa;
 *  - que el texto se lea contra lo que de verdad tiene detrás: el mundo es un dibujo, así que el fondo se mide en píxeles, con una
 *    foto de la pantalla sin las letras;
 *  - que el teclado no quede parado en algo que no se ve, y que nada tapado se pueda alcanzar con él;
 *  - que la cuenta esté en la cabecera;
 *  - que lo que cambió se le diga al lector de pantalla (`#sig-aviso`), que ahí es quien reemplaza al indicador de pasos.
 *
 * Con una ventana o la escena de quien ganó abierta se mide eso, que es lo que se está mirando. Los botones se encuentran por su id,
 * por un atributo o por su nombre accesible, nunca por una clase de adorno.
 *
 * `juzgar` no abre nada: recibe lo medido y devuelve las comprobaciones, con su prueba en `src/auditores-mundo.test.ts`.
 */
import { join } from "node:path";
import { enLaPagina, sleep } from "./browser.mjs";
import { decodificarPng, luminancia, razon } from "./contraste.mjs";

/** La tecla del paso: en la página, en una ventana y en la escena. Se toma lo que se ve. */
export const TECLAS = "#mundo-traer, #btn-freeze, #mundo-sigue";

/** Lo que pasa por delante de un texto a propósito, y se va: el papel picado. */
export const ADORNOS = ".confetti";

/** La lista está cerrada: en el mundo lo dice el cuerpo de la página, porque la sección de antes no se ve nunca. Vale en las dos caras. */
export const SELLADA_JS =
  "(document.body.hasAttribute('data-mundo-vivo') ? document.body.hasAttribute('data-mundo-despues') : getComputedStyle(document.getElementById('sec-frozen')).display !== 'none')";

/** Lo que dice la tecla en cada paso, en los dos idiomas. */
export const DICE = {
  vacia: /^(Traé a tu gente|Bring your people)$/,
  lista: /^(Sortear(?: entre \d+)?|Draw(?: among \d+)?)$/,
  esperando: /^(Falta un momento|Just a moment)$/,
  numero: /^(Ver el juego|Watch the game)$/,
  sigue: /^(El que sigue: .+|Next up: .+)$/,
  siguiente: /^(Siguiente: .+ \d+ de \d+|Next: .+ \d+ of \d+)$/,
  otro: /^(Otro sorteo|Another draw)$/,
  todos: /^(Ver a todos|See everyone)$/,
};

/** Corre en la página: todo lo que hace falta para juzgar el paso, en un solo viaje. Se basta sola: viaja como función. */
export function medirElMundo(teclas, adornos) {
  const visible = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 2 && r.height > 2 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  };
  const caja = (e) => {
    const r = e.getBoundingClientRect();
    return { top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, left: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10 };
  };
  const nombre = (e) => ((e.getAttribute("aria-label") || e.textContent || "").replace(/\s+/g, " ").trim().slice(0, 48) || (e.id ? `#${e.id}` : e.tagName.toLowerCase()));
  const quienEs = (e) => (e ? `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}${typeof e.className === "string" && e.className ? `.${e.className.split(" ")[0]}` : ""}` : "nada");
  const suyo = (e, q) => q !== null && (q === e || e.contains(q) || (q.closest("label")?.control ?? null) === e);
  const ventana = [...document.querySelectorAll("dialog[open], .modal-back")].filter(visible).pop() ?? null;
  const escena = document.querySelector(".sg");
  const zona = ventana ?? escena ?? document.body;
  const tocables = [...zona.querySelectorAll("button, a[href], summary, input, select, textarea")].filter(visible);
  // Las cajas que se deslizan y contienen a `e`, con su lugar y para qué lado. A lo que quedó afuera por ese lado se llega deslizando, y
  // solo eso se perdona: una lista que baja no tapa lo que se le sale de costado. La que se desliza para los dos lados es una tira si sus
  // cosas van en fila, y si no, una lista que se desbordó.
  const tiras = (e) => {
    const salen = [];
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p), y = /(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1;
      const x = /(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1 && (!y || (/flex/.test(s.display) && s.flexDirection === "row" && s.flexWrap === "nowrap"));
      if (x || y) salen.push({ r: p.getBoundingClientRect(), x, y });
    }
    return salen;
  };
  const deCostado = (r, ts, tope = 1) => !ts.some((t) => t.x) && [{ left: 0, right: innerWidth }, ...ts.map((t) => t.r)].some((c) => r.left < c.left - tope || r.right > c.right + tope);
  /** Se ve entero adentro de lo que se desliza: lo demás se mira cuando se llega ahí. */
  const aLaVista = (r, ts) => ts.every((t) => (!t.y || (r.top >= t.r.top - 1 && r.bottom <= t.r.bottom + 1)) && (!t.x || (r.left >= t.r.left - 1 && r.right <= t.r.right + 1)));
  /** Lo que queda pegado al borde mientras lo demás se desliza por debajo, como la tecla con poco alto: de ahí abajo se sale deslizando. */
  const pegado = (e) => {
    for (let p = e; p && p !== document.body; p = p.parentElement) if (/^(sticky|fixed)$/.test(getComputedStyle(p).position)) return p;
    return null;
  };
  const pasaPorDebajo = (e, q, ts) => ts.length > 0 && !!q && pegado(q) !== pegado(e);
  // Sin fondo ni borde, de un botón se ve la letra: el nombre del juego es una caja ancha y transparente entre las dos flechas.
  const loQueSeVe = (e) => {
    const s = getComputedStyle(e), entera = e.getBoundingClientRect();
    if (s.backgroundImage !== "none" || !/^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor) || s.borderTopStyle !== "none") return entera;
    const letras = [], andar = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = andar.nextNode(); n; n = andar.nextNode()) {
      // Lo escrito solo para el lector no se ve: de ese botón queda el dibujo, que es su caja.
      if (!n.nodeValue.trim() || !visible(n.parentElement)) continue;
      const rango = document.createRange();
      rango.selectNodeContents(n);
      letras.push(rango.getBoundingClientRect());
    }
    if (!letras.length) return entera;
    return { left: Math.min(...letras.map((r) => r.left)), right: Math.max(...letras.map((r) => r.right)), top: Math.min(...letras.map((r) => r.top)), bottom: Math.max(...letras.map((r) => r.bottom)) };
  };
  const arriba = (e) => {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    return x < 0 || y < 0 || x > innerWidth || y > innerHeight ? undefined : document.elementFromPoint(x, y);
  };
  // En la escena la acción es el botón lleno; en una ventana, el que la termina; en la página, la tecla, y cualquier otro botón lleno que
  // quede a la vista: los de la cara de antes siguen ahí, escondidos, y uno que se escape sería una segunda acción.
  const principales = [...zona.querySelectorAll(ventana ? ".mu-tecla, button.primary" : escena ? "button.primary" : `${teclas}, .mu-tecla, button.primary, a.primary`)].filter(visible).map((e) => {
    const q = arriba(e);
    return { id: e.id, texto: (e.textContent || "").replace(/\s+/g, " ").trim(), caja: caja(e), apagada: e.disabled === true || e.getAttribute("aria-disabled") === "true", encima: q === undefined ? "fuera de la pantalla" : suyo(e, q) ? "" : quienEs(q) };
  });
  const dice = (n) => n.nodeValue.replace(/\s+/g, " ").trim().slice(0, 48);
  /** Los renglones de un texto. El que se acorta con puntos suspensivos llega hasta el borde de su caja: lo que sigue no se dibuja. */
  const renglones = (n, x) => {
    const rango = document.createRange();
    rango.selectNodeContents(n);
    let c = null;
    for (let p = x; p && !c; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.textOverflow === "ellipsis" && s.overflowX !== "visible") c = p.getBoundingClientRect();
    }
    return [...rango.getClientRects()].map((r) => {
      const left = c ? Math.max(r.left, c.left) : r.left, right = c ? Math.min(r.right, c.right) : r.right;
      return { left, right, top: r.top, bottom: r.bottom, width: right - left, height: r.bottom - r.top };
    });
  };
  /** Una caja de más arriba ya no lo deja ver, o está escrito solo para el lector: una caja de un píxel. */
  const recortado = (x, r) => {
    for (let p = x; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p), c = p.getBoundingClientRect();
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      if (c.width <= 2 || c.height <= 2 || r.top < c.top - 1 || r.bottom > c.bottom + 1 || r.left < c.left - 1 || r.right > c.right + 1) return true;
    }
    return false;
  };
  const activo = document.activeElement;
  const chip = document.querySelector("#wallet-box .cuenta-chip"), cajaChip = chip && visible(chip) ? caja(chip) : null;
  const aviso = document.getElementById("sig-aviso");
  // La pantalla entera es una hoja fija: si algo sobra, es ella la que se corre.
  const hoja = document.querySelector(".mu-hoja");
  const gente = [...document.querySelectorAll("#mundo-salieron button")].filter(visible).map((e) => nombre(e));
  return {
    donde: ventana ? "ventana" : escena ? "escena" : "pagina",
    vivo: document.body.hasAttribute("data-mundo-vivo"),
    vp: { w: document.documentElement.clientWidth, h: innerHeight },
    principales,
    corre: { costado: document.documentElement.scrollWidth - document.documentElement.clientWidth, abajo: hoja ? hoja.scrollHeight - hoja.clientHeight : document.documentElement.scrollHeight - innerHeight, scrollY: Math.round(hoja ? hoja.scrollTop : scrollY) },
    chicos: tocables.filter((e) => !(e.tagName === "A" && getComputedStyle(e).display === "inline")).filter((e) => { const r = (e.closest("label") ?? e).getBoundingClientRect(); return Math.min(r.width, r.height) < 43.5; }).map((e) => { const r = e.getBoundingClientRect(); return `${nombre(e)} ${Math.round(r.width)}x${Math.round(r.height)}`; }),
    afuera: tocables.filter((e) => { const r = e.getBoundingClientRect(), ts = tiras(e); return deCostado(r, ts) || (!ts.some((t) => t.y) && (r.top < -1 || r.bottom > innerHeight + 1)); }).map((e) => nombre(e)),
    // Se puede alcanzar con el teclado o con el lector, y no se ve porque otra cosa lo tapa entero.
    tapados: tocables.filter((e) => !e.closest("[inert]") && e.tabIndex >= 0).filter((e) => {
      const r = e.getBoundingClientRect(), ts = tiras(e);
      if (!aLaVista(r, ts) || pasaPorDebajo(e, arriba(e), ts)) return false;
      const puntos = [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.15], [0.5, 0.85]].map(([a, b]) => [r.left + r.width * a, r.top + r.height * b]).filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
      return puntos.length > 0 && puntos.every(([x, y]) => !suyo(e, document.elementFromPoint(x, y)));
    }).map((e) => { const q = arriba(e); return `${nombre(e)} (lo tapa ${q === undefined ? "el borde" : quienEs(q)})`; }),
    // Dos cosas que se tocan, una montada sobre la otra: el dedo no sabe a cuál le da.
    encimados: tocables.filter((e) => !e.closest("[inert]") && aLaVista(e.getBoundingClientRect(), tiras(e))).flatMap((e, i, todos) => {
      const a = loQueSeVe(e);
      return todos.slice(i + 1).filter((o) => !pasaPorDebajo(e, o, tiras(e)) && !pasaPorDebajo(o, e, tiras(o))).filter((o) => !e.contains(o) && !o.contains(e) && e.closest("label") !== (o.closest("label") ?? o)).filter((o) => {
        const b = loQueSeVe(o);
        return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4;
      }).map((o) => `${nombre(e)} y ${nombre(o)}`);
    }),
    // La letra que se sale de una caja que la recorta. Se mide la letra y no la caja: un brillo que cruza la tecla también desborda.
    cortados: tocables.filter((e) => e.matches("button, summary, a")).filter((e) => {
      const andar = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let n = andar.nextNode(); n; n = andar.nextNode()) {
        const x = n.parentElement;
        if (!n.nodeValue.trim() || !visible(x)) continue;
        const rango = document.createRange();
        rango.selectNodeContents(n);
        const letra = rango.getBoundingClientRect(), suya = e.getBoundingClientRect();
        // La letra del QR va escrita al lado del cuadro, entera afuera del botón: no está cortada.
        if (letra.right <= suya.left + 1 || letra.left >= suya.right - 1) continue;
        for (let p = x; p && e.contains(p); p = p.parentElement) {
          const s = getComputedStyle(p), c = p.getBoundingClientRect();
          // Escrito solo para el lector, o un nombre largo que se acorta a propósito y entero lo dice el nombre accesible.
          if (c.width <= 2 || c.height <= 2 || (s.textOverflow === "ellipsis" && p.closest("[aria-label]"))) break;
          const corta = s.overflowX !== "visible" || s.overflowY !== "visible";
          if ((corta || p === e) && (letra.left < c.left - 1.5 || letra.right > c.right + 1.5 || (corta && (letra.top < c.top - 6 || letra.bottom > c.bottom + 6)))) return true;
        }
      }
      return false;
    }).map((e) => nombre(e)),
    // Un renglón partido por el borde de la pantalla, aunque no sea de un botón: un aviso, un nombre, un premio.
    salidos: (() => {
      const salen = new Set(), andar = document.createTreeWalker(zona, NodeFilter.SHOW_TEXT);
      for (let n = andar.nextNode(); n; n = andar.nextNode()) {
        const x = n.parentElement;
        if (!n.nodeValue.trim() || !x || x.closest("script, style, noscript, [aria-hidden='true']") || !visible(x)) continue;
        const ts = tiras(x);
        for (const r of renglones(n, x)) if (r.width > 3 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && deCostado(r, ts, 1.5)) salen.add(dice(n));
      }
      return [...salen];
    })(),
    // Un texto que se ve a medias porque otra cosa se le puso encima: un aviso, un nombre, un premio. Se mira en el medio y en las dos
    // puntas de cada renglón. No cuentan los adornos que pasan por delante a propósito, ni lo que no tapa nada: una caja transparente.
    bajoOtro: (() => {
      const salen = new Map(), andar = document.createTreeWalker(zona, NodeFilter.SHOW_TEXT);
      const pinta = (q, x, px, py) => {
        for (let p = q; p && !p.contains(x); p = p.parentElement) {
          const s = getComputedStyle(p), alfa = /^rgba\(.*[,/] *([\d.]+)\)$/.exec(s.backgroundColor);
          if (/^(img|canvas|video|svg)$/i.test(p.tagName) || p.ownerSVGElement || s.backgroundImage !== "none" || (s.backgroundColor !== "transparent" && (!alfa || Number(alfa[1]) >= 0.4))) return true;
        }
        // Sin fondo, lo que se monta es su letra.
        return [...q.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim() && renglones(n, q).some((r) => px >= r.left && px <= r.right && py >= r.top && py <= r.bottom));
      };
      for (let n = andar.nextNode(); n; n = andar.nextNode()) {
        const x = n.parentElement;
        if (n.nodeValue.trim().length < 2 || !x || x.closest("script, style, noscript, .sr-only, [aria-hidden='true'], [inert]") || !visible(x) || getComputedStyle(x).pointerEvents === "none") continue;
        const ts = tiras(x);
        for (const r of renglones(n, x)) {
          if (r.width <= 3 || r.height <= 6 || r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || !aLaVista(r, ts) || recortado(x, r)) continue;
          const y = r.top + r.height / 2, punta = Math.min(4, r.width / 4);
          for (const px of [r.left + r.width / 2, r.left + punta, r.right - punta]) {
            const q = document.elementFromPoint(px, y);
            if (!q || q === x || x.contains(q) || q.contains(x) || q.closest(adornos) || pasaPorDebajo(x, q, ts) || !pinta(q, x, px, y)) continue;
            salen.set(dice(n), quienEs(q));
            break;
          }
        }
      }
      return [...salen].map(([texto, q]) => `${texto} (lo tapa ${q})`);
    })(),
    // Al cambiar de momento el foco va a propósito al título, que en la mesa es solo para el lector: no se toca, y Tab sigue de ahí.
    foco: activo && activo !== document.body ? { quien: `${quienEs(activo)} "${nombre(activo).slice(0, 30)}"`, seVe: visible(activo) || (activo.tabIndex < 0 && /^H[1-6]$/.test(activo.tagName) && activo.checkVisibility({ visibilityProperty: true })), dentro: zona.contains(activo) } : null,
    cuenta: chip ? { estado: chip.dataset.estado || "", texto: (chip.getAttribute("aria-label") || chip.textContent || "").replace(/\s+/g, " ").trim(), caja: cajaChip } : null,
    aviso: aviso ? { dice: (aviso.textContent || "").trim(), vivo: aviso.getAttribute("aria-live") || (aviso.getAttribute("role") === "status" ? "polite" : "") } : null,
    paso: document.body.dataset.paso ?? "",
    escena: escena ? { titulo: (escena.getAttribute("aria-label") || document.getElementById(escena.getAttribute("aria-labelledby") || "")?.textContent || "").trim(), nombres: [...escena.querySelectorAll(".pantalla-nombre")].map((n) => n.textContent.trim()), dice: (escena.innerText || "").replace(/\s+/g, " ").trim().slice(0, 400), esDialogo: escena.getAttribute("role") === "dialog" && escena.getAttribute("aria-modal") === "true", cerrar: !!escena.querySelector("[data-cerrar]") } : null,
    salieron: gente,
  };
}

/** Corre en la página: los textos que se ven en la zona de adelante, con su color, su cuerpo y su caja. */
export function textosDelMundo() {
  const ventana = [...document.querySelectorAll("dialog[open], .modal-back")].filter((e) => e.checkVisibility()).pop() ?? null;
  const zona = ventana ?? document.querySelector(".sg") ?? document.body;
  const partes = (c) => (/rgba?\(([^)]+)\)/.exec(c)?.[1] ?? "0 0 0").split(/[ ,/]+/).filter(Boolean).map(Number);
  const salen = [];
  const andar = document.createTreeWalker(zona, NodeFilter.SHOW_TEXT);
  for (let n = andar.nextNode(); n; n = andar.nextNode()) {
    const e = n.parentElement;
    // El nombre de la marca no pide contraste (WCAG 1.4.3, los logotipos).
    if (!e || n.nodeValue.trim().length < 2 || e.closest("script, style, noscript, .sr-only, [aria-hidden='true'], button:disabled, .confetti, .wordmark")) continue;
    if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    // Lo que está solo para el lector va en una caja de un píxel: tiene letra, y no se ve.
    let soloLector = false;
    for (let p = e; p && p !== zona && !soloLector; p = p.parentElement) soloLector = getComputedStyle(p).overflowX !== "visible" && (p.clientWidth <= 2 || p.clientHeight <= 2);
    if (soloLector) continue;
    const r = document.createRange();
    r.selectNodeContents(n);
    const caja = [...r.getClientRects()].find((c) => c.width > 3 && c.height > 6 && c.left >= 0 && c.top >= 0 && c.right <= innerWidth + 1 && c.bottom <= innerHeight + 1);
    if (!caja) continue;
    // Lo que una lista que se desliza ya dejó afuera de su caja no se ve, aunque su lugar caiga adentro de la ventana.
    let recortado = false;
    for (let p = e; p && p !== zona && !recortado; p = p.parentElement) {
      const s = getComputedStyle(p), c = p.getBoundingClientRect();
      recortado = (s.overflowX !== "visible" || s.overflowY !== "visible") && (caja.top < c.top - 1 || caja.bottom > c.bottom + 1 || caja.left < c.left - 1 || caja.right > c.right + 1);
    }
    if (recortado) continue;
    const q = document.elementFromPoint(caja.left + caja.width / 2, caja.top + caja.height / 2);
    if (q && !(q === e || e.contains(q) || q.contains(e)) && getComputedStyle(e).pointerEvents !== "none") continue;
    const s = getComputedStyle(e);
    let opaco = 1;
    for (let p = e; p; p = p.parentElement) opaco *= Number(getComputedStyle(p).opacity);
    const [cr, cg, cb, ca = 1] = partes(s.webkitTextFillColor || s.color), px = parseFloat(s.fontSize);
    salen.push({ texto: n.nodeValue.trim().replace(/\s+/g, " ").slice(0, 28), color: [cr, cg, cb], alfa: ca * opaco, grande: px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700), x: caja.left, y: caja.top, w: caja.width, h: caja.height, sombra: s.textShadow !== "none" || s.webkitTextStrokeWidth !== "0px" });
  }
  return salen;
}

/**
 * Los textos que no se leen: el contraste de cada uno contra los píxeles que tiene detrás, en una foto sin las letras. Sobre un dibujo el
 * fondo cambia de punto a punto: vale el peor décimo de su caja, que es donde la letra se pierde.
 */
export function textosQueNoSeLeen(textos, foto, escala) {
  const malos = [];
  for (const t of textos) {
    const x0 = Math.max(0, Math.floor(t.x * escala)), y0 = Math.max(0, Math.floor(t.y * escala));
    const x1 = Math.min(foto.ancho, Math.ceil((t.x + t.w) * escala)), y1 = Math.min(foto.alto, Math.ceil((t.y + t.h) * escala));
    const da = [], paso = Math.max(1, Math.floor(((x1 - x0) * (y1 - y0)) / 4000));
    for (let i = 0, y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++, i++) {
        if (i % paso) continue;
        const o = (y * foto.ancho + x) * 4, f = [foto.datos[o], foto.datos[o + 1], foto.datos[o + 2]];
        const l = t.color.map((v, k) => v * t.alfa + f[k] * (1 - t.alfa));
        da.push(razon(luminancia(...l), luminancia(...f)));
      }
    }
    if (!da.length) continue;
    da.sort((a, b) => a - b);
    const peor = da[Math.floor(da.length * 0.1)], pide = t.grande ? 3 : 4.5;
    if (peor < pide) malos.push({ texto: t.texto, da: Math.round(peor * 100) / 100, pide, sombra: t.sombra });
  }
  return malos;
}

/** El contraste de lo que se ve ahora, con la foto sin letras. */
export async function medirLoQueNoSeLee(page) {
  const textos = await enLaPagina(page, textosDelMundo);
  if (!textos.length) return [];
  // Solo la letra: lo que tiene detrás, y su sombra, quedan.
  await page.eval(`(() => { const s = document.createElement('style'); s.id = 'tinkazo-sin-letras'; s.textContent = '*, *::before, *::after { -webkit-text-fill-color: transparent !important; transition: none !important; caret-color: transparent !important; } ::placeholder { color: transparent !important; }'; document.head.append(s); return true; })()`);
  try {
    await sleep(80);
    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    const foto = decodificarPng(Buffer.from(data, "base64"));
    const ancho = await page.eval("innerWidth");
    return textosQueNoSeLeen(textos, foto, foto.ancho / ancho);
  } finally {
    await page.eval(`document.getElementById('tinkazo-sin-letras')?.remove(); true`);
  }
}

const lista = (xs, n = 4) => xs.slice(0, n).join(" | ") + (xs.length > n ? ` y ${xs.length - n} más` : "");

/**
 * Lo que se comprueba en un paso. `espera.dice`: lo que la tecla tiene que decir (una expresión). `espera.apagada`: si va apagada.
 * `espera.sinTecla`: en ese paso no hay ninguna (el show). `espera.avisoAntes`: lo que el lector ya había oído, para saber que le
 * hablaron de nuevo. Devuelve `[{ que, ok, detalle }]`.
 */
export function juzgar(m, noSeLee, espera = {}) {
  const salen = [];
  const di = (que, ok, detalle = "") => salen.push({ que, ok, detalle: ok ? "" : detalle });
  di("es la pantalla del mundo", m.vivo, "la página es otra: el mundo no se armó");
  const enteras = m.principales.filter((p) => p.caja.top >= -1 && p.caja.left >= -1 && p.caja.bottom <= m.vp.h + 1 && p.caja.right <= m.vp.w + 1);
  if (espera.sinTecla) di("ninguna tecla de más a la vista", m.principales.length === 0, lista(m.principales.map((p) => `"${p.texto}"`)));
  else {
    di("una tecla a la vista, y una sola", enteras.length === 1 && m.principales.length === 1, m.principales.length === 0 ? "no hay ninguna" : m.principales.map((p) => `"${p.texto}" en ${Math.round(p.caja.top)}-${Math.round(p.caja.bottom)} de ${m.vp.h}`).join(" y "));
    const una = enteras[0] ?? m.principales[0];
    if (una) {
      if (espera.dice) di("la tecla dice lo que toca", espera.dice.test(una.texto), `dice "${una.texto}"`);
      di("la tecla se puede tocar", una.encima === "" && (espera.apagada === undefined || una.apagada === espera.apagada), una.encima ? `encima hay ${una.encima}` : `está ${una.apagada ? "apagada" : "encendida"}`);
    }
  }
  di("la página no se corre de costado", m.corre.costado <= 1, `${m.corre.costado} px`);
  if (m.donde === "pagina") di("entra entera, sin bajar la página", m.corre.abajo <= 1 && m.corre.scrollY === 0, `sobran ${m.corre.abajo} px hacia abajo${m.corre.scrollY ? `, y está bajada ${m.corre.scrollY} px` : ""}`);
  di("nada que se toca queda fuera de la pantalla", m.afuera.length === 0, lista(m.afuera));
  di("nada tapado se alcanza con el teclado", m.tapados.length === 0, lista(m.tapados));
  di("nada que se toca está montado sobre otra cosa que se toca", m.encimados.length === 0, lista(m.encimados));
  di("lo que se toca mide 44 px o más", m.chicos.length === 0, lista(m.chicos));
  di("ningún texto se corta en el borde de la pantalla", m.salidos.length === 0, lista(m.salidos));
  di("ningún texto queda tapado", m.bajoOtro.length === 0, lista(m.bajoOtro));
  di("ningún botón corta su texto", m.cortados.length === 0, lista(m.cortados));
  di("el texto se lee contra lo que tiene detrás", noSeLee.length === 0, lista(noSeLee.map((x) => `"${x.texto}" ${x.da} de ${x.pide}`)));
  di("el teclado no queda en algo que no se ve", m.foco === null || (m.foco.seVe && (m.donde === "pagina" || m.foco.dentro)), m.foco ? m.foco.quien : "");
  if (m.donde !== "pagina") di("el teclado está adentro de lo que se abrió", m.foco !== null && m.foco.dentro, m.foco ? `está en ${m.foco.quien}` : "está en la página de atrás");
  else if (espera.conCuenta !== false) {
    const c = m.cuenta;
    di("la cuenta está en la cabecera", !!c && c.estado === "dentro" && !!c.caja && c.caja.top >= 0 && c.caja.right <= m.vp.w + 1, c ? `${c.estado || "sin estado"}, "${c.texto}"${c.caja ? "" : ", y no se ve"}` : "no está");
  }
  if (espera.avisoAntes !== undefined) di("lo que cambió se le dice al lector de pantalla", !!m.aviso && m.aviso.vivo === "polite" && m.aviso.dice !== "" && m.aviso.dice !== espera.avisoAntes, m.aviso ? `la región dice "${m.aviso.dice}"` : "no hay región para avisar");
  return salen;
}

export const medir = (page) => enLaPagina(page, medirElMundo, TECLAS, ADORNOS);

/** Suma un premio en su ventana, ya abierta: escribe su nombre y manda el formulario, como Enter. */
export const sumarUnPremio = (page, premio) =>
  enLaPagina(page, (nombre) => {
    const e = document.getElementById("mundo-premio-nombre");
    e.value = nombre;
    e.dispatchEvent(new Event("input", { bubbles: true }));
    e.form.requestSubmit();
  }, premio);

/**
 * Los recorridos del mundo, con las ayudas de `audit-flujo.mjs`: la cuenta de prueba, el conteo de comprobaciones y la espera de la
 * página quieta son las mismas en las dos caras.
 */
export function recorridosDelMundo({ base, outDir, lang, temas, selloMax, check, info, hayFalla, quieto, exigirModoPrueba, conectarCuentaDePrueba, sinTildes }) {
  const PREMIOS = lang === "en" ? ["Thermos", "Shirt"] : ["Termo", "Polera"];
  const tocar = async (page, sel) => {
    const estaba = await enLaPagina(page, (selector) => { const e = document.querySelector(selector); e?.click(); return !!e; }, sel);
    hayFalla(!estaba, `no está ${sel}`);
  };
  const hasta = async (page, cond, que, ms) => {
    const r = await page.waitFor(cond, ms);
    hayFalla(!r.ok, `no llegó ${que}`);
    return r;
  };
  /** Mide el paso, lo juzga y saca la foto. */
  const paso = async (page, ctx, nombre, espera = {}) => {
    await quieto(page);
    const m = await medir(page), noSeLee = await medirLoQueNoSeLee(page);
    console.log(`\n  ${ctx.quien}, ${nombre}`);
    for (const c of juzgar(m, noSeLee, espera)) check(`${ctx.quien}, ${nombre}: ${c.que}`, c.ok, c.detalle);
    ctx.van = (ctx.van ?? 0) + 1;
    await page.screenshot(join(outDir, `mundo-${ctx.archivo}-${String(ctx.van).padStart(2, "0")}-${sinTildes(nombre).replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`));
    return m;
  };
  /** Lo mismo, con la página como la dejó otro recorrido: el de la red que falla. */
  const mirar = async (page, quien) => {
    const m = await medir(page);
    for (const c of juzgar(m, await medirLoQueNoSeLee(page))) check(`${quien}: ${c.que}`, c.ok, c.detalle);
  };
  const LISTO = "document.body.hasAttribute('data-mundo-vivo') && !!document.querySelector('#mundo-traer, #btn-freeze')";

  /** La herramienta abierta, con el mundo armado. Con la red lenta puede quedar la mesa de respaldo: eso corta el recorrido, con su frase. */
  const abrir = async (browser, [, ancho, alto, dpr, celular], ruta, antes = "") => {
    const page = await browser.open("about:blank");
    await page.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: dpr, mobile: celular, screenWidth: ancho, screenHeight: alto });
    if (celular) await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    // Con el movimiento reducido no hay show: una máquina que lo pide de fábrica saltaría justo lo que se mira.
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
    if (antes) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: antes });
    await page.send("Page.navigate", { url: `${base}${ruta}` });
    await page.waitFor("document.readyState === 'complete'", 20000);
    await exigirModoPrueba(page);
    await hasta(page, LISTO, "la pantalla del mundo (quedó la mesa de respaldo: tardó más de dos segundos en bajar)", 20000);
    await sleep(1200);
    return page;
  };

  /** Los nombres, por el campo de siempre: es el que llena Pegar lista. */
  const cargar = (page, nombres) =>
    enLaPagina(page, (texto) => {
      const ta = document.getElementById("ta");
      ta.value = texto;
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    }, nombres.join("\n"));

  /** Los premios, por su ventana, como los suma una persona. */
  const premiar = async (page, ctx, premios, mirarla) => {
    await tocar(page, "#mundo-premio-mas");
    await hasta(page, "document.querySelector('dialog[open] #mundo-premio-nombre')", "la ventana de premios", 8000);
    await sleep(700);
    for (const premio of premios) {
      await sumarUnPremio(page, premio);
      await sleep(600);
    }
    if (mirarla) await paso(page, ctx, "la ventana de premios", { dice: /^(Listo|Done)$/ });
    await tocar(page, "dialog[open] .mu-tecla");
    await hasta(page, "!document.querySelector('dialog[open]')", "cerrar la ventana de premios", 8000);
    await sleep(700);
  };

  /** Del toque de Sortear a la lista cerrada, con el motivo si el sello falla. */
  const sellar = async (page) => {
    await tocar(page, "#btn-freeze");
    const r = await page.waitFor(`${SELLADA_JS} || (document.getElementById('seal-status').style.display === 'block' && !document.getElementById('btn-freeze').disabled && !document.getElementById('seal-status').textContent.includes('…'))`, selloMax);
    if (!(await page.eval(SELLADA_JS))) {
      const motivo = await page.eval("(document.getElementById('seal-status')?.textContent || '').trim()");
      throw new Error(`el sellado ${r.ok ? "falló" : `no terminó en ${Math.round(selloMax / 1000)} s`}${motivo ? ` (${motivo.slice(0, 90)})` : ""}`);
    }
    info(`sellada en ${(r.elapsed / 1000).toFixed(1)} s`);
    await sleep(1500);
  };

  /** Corre el show y espera a quien ganó. Devuelve la medida de la escena. `puedeIrDerecho`: con una sola persona para el último no hay juego. */
  const show = async (page, ctx, nombre, espera, conFotoDelJuego, puedeIrDerecho = false) => {
    const estadio = await page.waitFor(`document.getElementById('stadium').style.display === 'block'${puedeIrDerecho ? " || !!document.querySelector('.sg.sg-lista')" : ""}`, 60000);
    hayFalla(!estadio.ok, "el juego no arrancó");
    await sleep(2500);
    if (conFotoDelJuego) {
      const m = await medir(page);
      check(`${ctx.quien}, el juego: no queda ninguna tecla de la página encima`, m.principales.every((p) => p.encima !== ""), m.principales.map((p) => `"${p.texto}"`).join(" y "));
      check(`${ctx.quien}, el juego: hay cómo adelantarlo, a la vista`, await page.eval("(() => { const b = document.getElementById('st-skip'), r = b.getBoundingClientRect(); return b.checkVisibility() && r.width >= 43.5 && r.height >= 43.5 && r.top >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1; })()"));
      await page.screenshot(join(outDir, `mundo-${ctx.archivo}-juego.png`));
    }
    if (!(await page.eval("!!document.querySelector('.sg.sg-lista')"))) await tocar(page, "#st-skip");
    await hasta(page, "document.querySelector('.sg.sg-lista')", "la escena de quien ganó", 60000);
    await sleep(4000);
    return paso(page, ctx, nombre, espera);
  };
  const volver = async (page) => {
    await tocar(page, ".sg [data-cerrar]");
    await hasta(page, "!document.querySelector('.sg')", "volver a la página desde la escena", 8000);
    await sleep(1200);
  };

  async function recorrer(browser, vista, tema, caso) {
    const [etiqueta, , , , celular] = vista;
    const ctx = { quien: `${etiqueta} ${tema}${caso === "sin-resto" ? " sin nadie más" : ""}`, archivo: `${etiqueta}-${tema}${caso === "sin-resto" ? "-sin-nadie-mas" : ""}`, celular };
    const entero = caso !== "sin-resto";
    let page = null;
    try {
      page = await abrir(browser, vista, `/?theme=${tema}&lang=${lang}&pace=rapido&red=prueba&grande=0#sortear`);
      await conectarCuentaDePrueba(page);
      await hasta(page, LISTO, "la pantalla del mundo con la cuenta", 20000);
      await sleep(800);
      if (entero) await paso(page, ctx, "vacía", { dice: DICE.vacia, apagada: false });
      const nombres = entero ? ["Rojas", "Choque", "Paz", "Arce"].flatMap((a) => ["Ana", "Beto", "Nora", "Luz", "Iván"].map((n) => `${n} ${a}`)) : ["Ana Quispe", "Beto Mamani"];
      await cargar(page, nombres);
      await sleep(900);
      if (entero) await paso(page, ctx, "con gente", { dice: DICE.lista, apagada: false });
      await premiar(page, ctx, PREMIOS, entero);
      const antes = (await paso(page, ctx, "con premios", { dice: DICE.lista, apagada: false })).aviso?.dice ?? "";

      await sellar(page);
      const sellada = await paso(page, ctx, "sellada y esperando", { dice: DICE.esperando, apagada: false, avisoAntes: antes });
      if (entero) {
        // La espera en grande se abre con la misma tecla, y al cerrarla el lugar es el mismo.
        await tocar(page, "#mundo-sigue");
        const abrio = await page.waitFor("document.querySelector('.espera')", 15000);
        check(`${ctx.quien}: la tecla vuelve a abrir la espera en grande`, abrio.ok);
        await sleep(900);
        await page.screenshot(join(outDir, `mundo-${ctx.archivo}-espera-en-grande.png`));
        await tocar(page, ".espera [data-volver]");
        await hasta(page, "!document.querySelector('.espera')", "cerrar la espera en grande", 8000);
        await sleep(700);
        const vuelta = await medir(page);
        check(`${ctx.quien}: al cerrarla el lugar es el mismo, con su tecla`, vuelta.principales.length === 1 && vuelta.principales[0].encima === "", vuelta.principales.map((p) => `"${p.texto}" ${p.encima}`).join(" y "));
        // Y con la cuenta abierta: es una ventana, y al cerrarla vuelve lo mismo.
        await tocar(page, "#wallet-box .hello");
        const panel = await page.waitFor("document.querySelector('.modal-back')", 15000);
        check(`${ctx.quien}: la cuenta se abre desde la cabecera`, panel.ok);
        await page.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true");
        const cerro = await page.waitFor("!document.querySelector('.modal-back')", 8000);
        check(`${ctx.quien}: Escape la cierra`, cerro.ok);
        if (!cerro.ok) await page.eval("document.querySelectorAll('.modal-back').forEach((e) => e.remove()); true");
        await sleep(500);
      }

      const nacio = await page.waitFor(`${DICE.numero}.test((document.getElementById('mundo-sigue')?.textContent || '').trim())`, 180000);
      hayFalla(!nacio.ok, "el número no nació en tres minutos");
      await sleep(600);
      await paso(page, ctx, "número listo", { dice: DICE.numero, apagada: false, avisoAntes: sellada.aviso?.dice ?? "" });
      if (entero) {
        // Con el movimiento reducido la tecla queda quieta.
        await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
        await sleep(400);
        const seMueve = await page.eval("document.getElementById('mundo-sigue').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length");
        check(`${ctx.quien}, número listo: con movimiento reducido la tecla queda quieta`, seMueve === 0, `${seMueve} animaciones corriendo`);
        await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
        await sleep(300);
      }

      await tocar(page, "#mundo-sigue");
      const uno = await show(page, ctx, "quien ganó el primero", { dice: DICE.siguiente, apagada: false }, entero);
      const ganadores = async () => JSON.parse(await page.eval("JSON.stringify([...document.querySelectorAll('#winner-cards .winner-name')].map((e) => e.textContent.trim()))"));
      const revisarEscena = async (m, cual, premio) => {
        const quien = m.escena?.nombres[0] ?? "", dicen = await ganadores();
        check(`${ctx.quien}, ${cual}: el nombre en grande es el del resultado`, quien !== "" && dicen.includes(quien), `en grande "${quien}", en el resultado ${dicen.map((x) => `"${x}"`).join(", ")}`);
        check(`${ctx.quien}, ${cual}: es una ventana con nombre, y tiene cómo volver`, !!m.escena?.esDialogo && m.escena.titulo.includes(quien) && m.escena.cerrar, m.escena ? `"${m.escena.titulo}"` : "no hay escena");
        const seLleva = m.escena?.titulo ?? "";
        check(`${ctx.quien}, ${cual}: dice qué se lleva`, seLleva.includes(premio), `"${seLleva}"`);
        return quien;
      };
      // Los premios se ven del último al primero: el primero de la lista es el del final.
      const primero = await revisarEscena(uno, "quien ganó el primero", PREMIOS.find((p) => !uno.principales[0]?.texto.includes(p)) ?? PREMIOS[0]);
      await volver(page);
      const medio = await paso(page, ctx, "de vuelta, falta uno", { dice: DICE.sigue, apagada: false });
      check(`${ctx.quien}, de vuelta, falta uno: se ve a quién le tocó lo que ya salió`, medio.salieron.length === 1 && medio.salieron[0].includes(primero), lista(medio.salieron));
      await tocar(page, "#mundo-sigue");
      // Con dos premios el último invita a verlos juntos: si ese botón falta, falta la foto que se comparte.
      const dos = await show(page, ctx, "quien ganó el último", { dice: DICE.todos, apagada: false }, false, !entero);
      const ultimo = await revisarEscena(dos, "quien ganó el último", PREMIOS.find((p) => uno.principales[0]?.texto.includes(p)) ?? PREMIOS[1]);
      check(`${ctx.quien}, quien ganó el último: no es la misma persona`, ultimo !== primero, `"${primero}" y "${ultimo}"`);
      await tocar(page, "#sg-ver-todos");
      await hasta(page, "document.querySelectorAll('.sg .sg-tabla li').length >= 2", "la foto de todos", 20000);
      await sleep(3500);
      const todos = await paso(page, ctx, "todos juntos", { dice: /./, apagada: false });
      check(`${ctx.quien}, todos juntos: están los dos, cada uno una vez`, [...(todos.escena?.nombres ?? [])].sort().join() === [primero, ultimo].sort().join(), lista(todos.escena?.nombres ?? []));
      await volver(page);
      const fin = await paso(page, ctx, "todo entregado", { dice: DICE.otro, apagada: false });
      check(`${ctx.quien}, todo entregado: se ve a quién le tocó cada premio`, fin.salieron.length === 2 && [primero, ultimo].every((n) => fin.salieron.some((s) => s.includes(n))), lista(fin.salieron));
      check(`${ctx.quien}, todo entregado: al lado están mandarlo y ver a todos`, await page.eval("['mundo-lado-mandar', 'mundo-lado-todos'].every((id) => document.getElementById(id)?.checkVisibility())"));
      await tocar(page, "#mundo-sigue");
      await hasta(page, `!${SELLADA_JS}`, "la lista para otro sorteo", 20000);
      await sleep(900);
      await paso(page, ctx, "otro sorteo", entero ? { dice: DICE.lista, apagada: false } : { dice: /./ });
      return { ok: true, page };
    } catch (error) {
      await page?.screenshot(join(outDir, `mundo-${ctx.archivo}-se-corto.png`)).catch(() => undefined);
      return { ok: false, page, error };
    }
  }

  /**
   * La cinta de versión nueva (`src/version-nueva.ts`), como sale cuando un pedazo del sitio ya no baja después de publicar: la página
   * pedida de nuevo trae otra entrada. Con el mundo va adentro de la cabecera, que deja pasar el toque: se mide como un paso más y se
   * cierra con un toque de verdad.
   */
  const conLaCinta = async (page, ctx) => {
    await enLaPagina(page, () => {
      const entrada = document.querySelector("script[type='module'][src]").getAttribute("src"), pedir = window.fetch;
      window.fetch = async (a, o) => {
        const r = await pedir(a, o);
        if (a !== location.pathname) return r;
        window.fetch = pedir;
        return new Response((await r.text()).replaceAll(entrada, entrada.replace(/[^/]+$/, "otra-version.js")), { headers: { "content-type": "text/html" } });
      };
      window.dispatchEvent(new Event("vite:preloadError"));
    });
    await hasta(page, "document.querySelector('#version-nueva [data-cerrar]')", "la cinta de versión nueva", 10000);
    await paso(page, ctx, "con la cinta de versión nueva", { dice: DICE.vacia, conCuenta: false });
    const donde = await enLaPagina(page, () => {
      const r = document.querySelector("#version-nueva [data-cerrar]").getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...donde, button: "left", clickCount: 1 });
    // El dedo se levanta: el puntero no queda apoyado en lo que aparece debajo de la cinta.
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
    await sleep(400);
    check(`${ctx.quien}: Ahora no cierra la cinta de versión nueva`, await page.eval("!document.getElementById('version-nueva')"));
  };

  /**
   * Los anchos de celular que las pantallas del recorrido no cubren, sin cuenta y sin grabar nada. Con `?lead=20` el número tarda en
   * nacer lo que hace falta para medir también la espera. Lo que un ancho rompe es
   * lo mismo que mira cada paso: el texto de los botones, lo que se sale y lo que se tapa.
   */
  async function anchosDeCelular(browser, ancho) {
    const ctx = { quien: `celular de ${ancho} px`, archivo: `ancho-${ancho}`, celular: true };
    let page = null;
    try {
      page = await abrir(browser, ["", ancho, 740, 2, true], `/?theme=${temas[0]}&lang=${lang}&lead=20&pace=rapido&red=prueba&grande=0#sortear`, "try { sessionStorage.setItem('tinkazo.sin-cuenta', '1'); } catch {}");
      // Sin cuenta la tecla abre la entrada, salvo en un armado con esa salida: así se arma el mismo recorrido en cualquiera.
      const soltar = () => page.eval("document.querySelector('#sec-participants .body')?.classList.remove('locked'); document.getElementById('btn-freeze').removeAttribute('aria-disabled'); true");
      await soltar();
      await paso(page, ctx, "vacía", { dice: DICE.vacia, conCuenta: false });
      await conLaCinta(page, ctx);
      await cargar(page, ["Ana Quispe", "Beto Mamani", "Nora Paz", "Luz Arce", "Iván Rojas", "Guadalupe Villarroel Santa Cruz"]);
      await sleep(700);
      await premiar(page, ctx, PREMIOS, true);
      await soltar();
      await sleep(300);
      await paso(page, ctx, "con premios", { conCuenta: false });
      await tocar(page, "#btn-freeze");
      await hasta(page, SELLADA_JS, "la lista cerrada", 20000);
      await sleep(1500);
      await paso(page, ctx, "sellada y esperando", { dice: DICE.esperando, conCuenta: false });
      await hasta(page, `${DICE.numero}.test((document.getElementById('mundo-sigue')?.textContent || '').trim())`, "el número", 60000);
      await sleep(600);
      await paso(page, ctx, "número listo", { dice: DICE.numero, conCuenta: false });
      await tocar(page, "#mundo-sigue");
      await show(page, ctx, "quien ganó", { dice: DICE.siguiente }, false);
      await volver(page);
      await paso(page, ctx, "de vuelta, falta uno", { dice: DICE.sigue, conCuenta: false });
      await tocar(page, "#mundo-sigue");
      await show(page, ctx, "quien ganó el último", { dice: DICE.todos }, false);
      await volver(page);
      await paso(page, ctx, "todo entregado", { dice: DICE.otro, conCuenta: false });
      check(`${ctx.quien}: sin excepciones`, page.exceptions.length === 0, page.exceptions.slice(0, 2).join(" | "));
    } catch (e) {
      await page?.screenshot(join(outDir, `mundo-${ctx.archivo}-se-corto.png`)).catch(() => undefined);
      check(`${ctx.quien}: el recorrido llegó hasta el final`, false, String(e?.message ?? e).slice(0, 160));
    } finally {
      await page?.send("Page.close").catch(() => undefined);
    }
  }

  /** Anota lo que se pinta escrito en el lienzo de quien ganó, que no es texto de la página. Corre en la página, antes del juego. */
  function anotarLoPintado() {
    const lienzo = CanvasRenderingContext2D.prototype, deSiempre = lienzo.fillText;
    globalThis.loPintado = new Set();
    lienzo.fillText = function (texto, ...donde) {
      if (this.canvas.classList?.contains("sg-lienzo")) globalThis.loPintado.add(String(texto));
      return deSiempre.call(this, texto, ...donde);
    };
  }
  /**
   * Lo que se ve escrito en `selector`: sin lo que solo oye un lector de pantalla, y con lo pintado en el lienzo de quien ganó
   * (`anotarLoPintado`). Corre en la página.
   */
  function textoALaVista(selector) {
    const raiz = document.querySelector(selector);
    if (!raiz) return "";
    const partes = raiz.querySelector(".sg-lienzo") ? [...(globalThis.loPintado ?? [])] : [];
    const nodos = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    while (nodos.nextNode()) {
      const de = nodos.currentNode.parentElement;
      if (de && !de.closest(".sr-only, script, style") && de.getClientRects().length && getComputedStyle(de).visibility !== "hidden") partes.push(nodos.currentNode.data);
    }
    return partes.join(" ").replace(/\s+/g, " ").trim();
  }

  /**
   * Seguir sin sello de verdad: lo que se lee mientras se espera, en la espera en grande y, si `completo`, con quien ganó, dice que no hay
   * sello, no dice sellada y no invita a comprobar. No manda nada: el envío está cortado por quien llama.
   */
  async function sinSello(page, { etiqueta, tema }, completo, quien, { honesto, diceSinSello }) {
    const leer = (sel) => enLaPagina(page, textoALaVista, sel);
    const mirar = async (donde, sel, foto) => {
      const dice = await leer(sel);
      check(`${quien}, sin sello, ${donde}: lo dice a la vista`, diceSinSello.test(dice), `"${dice.slice(0, 160)}"`);
      check(`${quien}, sin sello, ${donde}: no dice sellada ni invita a comprobar`, honesto(dice), `"${dice.slice(0, 160)}"`);
      await page.screenshot(join(outDir, `mundo-${etiqueta}-${tema}-sin-sello-${foto}.png`));
    };
    await tocar(page, "#btn-freeze");
    const confirma = await page.waitFor("document.querySelector('#red-estado [data-i=redConfirmaSi]')", 10000);
    check(`${quien}, sin sello: pide confirmar`, confirma.ok);
    if (!confirma.ok) return;
    await sleep(1300);
    await tocar(page, "#red-estado [data-i=redConfirmaSi]");
    const sigue = await page.waitFor(SELLADA_JS, 30000);
    check(`${quien}, sin sello: la lista queda cerrada`, sigue.ok);
    if (!sigue.ok) return;
    await sleep(1500);
    if (await page.eval("!!document.querySelector('.espera')")) await tocar(page, ".espera [data-volver]");
    await sleep(700);
    await mirar("esperando", "main", "esperando");
    await tocar(page, "#mundo-sigue");
    if ((await page.waitFor("document.querySelector('.espera')", 15000)).ok) {
      await sleep(700);
      await mirar("la espera en grande", ".espera", "espera-en-grande");
      await tocar(page, ".espera [data-volver]");
      await sleep(700);
    } else check(`${quien}, sin sello: se abre la espera en grande`, false);
    if (!completo) return;
    const nacio = await page.waitFor(`${DICE.numero}.test((document.getElementById('mundo-sigue')?.textContent || '').trim())`, 180000);
    check(`${quien}, sin sello: el número nació`, nacio.ok);
    if (!nacio.ok) return;
    await enLaPagina(page, anotarLoPintado);
    await tocar(page, "#mundo-sigue");
    await hasta(page, "document.getElementById('stadium').style.display === 'block'", "el juego sin sello", 60000);
    await sleep(1500);
    await tocar(page, "#st-skip");
    await hasta(page, "document.querySelector('.sg .sg-lienzo')", "quien ganó sin sello", 60000);
    await sleep(3500);
    await mirar("quien ganó", ".sg", "quien-gano");
    const conQr = await enLaPagina(page, () => !!document.querySelector(".sg .sg-qr")?.checkVisibility());
    check(`${quien}, sin sello, quien ganó: no hay QR, porque no hay nada que comprobar`, !conQr);
    await volver(page);
    await mirar("de vuelta en la página", "main", "de-vuelta");
  }

  return { recorrer, anchosDeCelular, sinSello, mirar };
}
