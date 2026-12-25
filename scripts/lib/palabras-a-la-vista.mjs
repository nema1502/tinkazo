/**
 * Cuántas palabras se ven de verdad en una pantalla (docs/ux.md, "El presupuesto de texto").
 *
 * La sonda corre en la página, sin dependencias: recorre los textos, se queda con los que se ven en la ventana (ni
 * escondidos, ni recortados para el lector de pantalla, ni tapados por otra cosa) y cuenta las palabras. Suma también lo que
 * escribe la hoja de estilos (::before y ::after) y el texto de ayuda de un campo vacío, que se leen igual. No cuenta la
 * cabecera, los nombres de las personas ni el premio, pero sus colores y sus rayas se miran como los de todo lo demás.
 */

/**
 * Los topes, por pantalla. Si una pantalla los pasa, se recorta la pantalla: el tope no se sube. La excepción son los dos de `mesaJunta`:
 * en la compu, la mesa por momentos muestra juntas la hoja y la mesa, que en el celular son dos pantallas (docs/ux.md).
 */
export const TOPES = { fichaLista: 22, fichaVacia: 22, demas: 25, mesaJunta: 25, mesaJuntaPremios: 29 };

/** Lo que no cuenta: la cabecera, los nombres, el premio y el adorno que no se lee. */
export const NO_CUENTA = [
  "body > header", "#ta", "#names", "#prize", ".premio-lugares input", "#prize-chips", ".winner-name", ".winner-prize b", ".espera-nombres",
  ".espera-teaser-caja", ".espera-premio b", ".varias-nombre", ".pantalla-nombre", ".hist-card", ".sala-nombres",
  "#ta-columnas", ".ss-nombres", ".eq-equipos", ".cerrada-premio",
  // Cuántas veces participa cada uno es un dato, como su nombre. El pie del sitio cuenta solo en la primera vista (`sonda`):
  // ahí compite con lo que se está haciendo. Después de bajar la página, aparecer al final es lo esperable.
  ".varias-num",
  // La hoja plegada de la mesa por momentos (`?ficha=momentos`): los tres primeros nombres de la lista.
  ".mesa-plegada-nombres",
  // La pantalla del mundo (#773): los renglones de Tu gente, los letreros con el premio y a quién le tocó, los premios de los estantes
  // (como los que se proponían en `#prize-chips`) y, en la escena, los nombres y los premios de cada quien.
  ".mu-renglones", ".mu-premio:not(.mu-mas) .mu-n", ".mu-premio .mu-de-que", ".mu-cosas", ".mu-quien-n", ".mu-quien-p", ".sg-premio",
  // Los nombres que pasan en el viaje de la espera en grande, y los que quedan escritos con el movimiento reducido.
  ".mi-globo", ".mi-lista",
];

/** Lo único que puede ir subrayado en todo el producto: la palabra términos, en el renglón de entrar. */
export const SUBRAYADO_PERMITIDO = /^(t[ée]rminos|terms)$/i;

/** La palabra términos dentro de su renglón (`.hero-terminos`, `.login-terminos`): la sonda lo marca por el elemento, no por el texto. */
const terminosEnSuRenglon = (x) => x.terminos === true && SUBRAYADO_PERMITIDO.test(x.texto);

/** Las flechas no se escriben en nada visible: lo que lleva a otra parte es un botón con su ícono. */
export const FLECHA = /[\u2190-\u21ff\u2794-\u27bf\u2b00-\u2b0d]/u;

/** Las palabras de un texto: grupos con alguna letra o cifra. Un signo suelto no es una palabra. */
export const contarPalabras = (texto) => String(texto ?? "").split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;

/** Un color del navegador (`rgb(…)` o `rgba(…)`) partido en sus partes, o null. */
export function partesDelColor(color) {
  const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?\s*\)/.exec(String(color ?? ""));
  return m ? { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) } : null;
}

/**
 * ¿Se ve azul o violeta? Por el matiz (de 190 a 300 grados) y solo si el color es intenso: las tintas del tema oscuro
 * tienen una pizca de violeta y se leen grises.
 */
export function esAzulOVioleta(color) {
  const c = partesDelColor(color);
  if (!c || c.a < 0.1) return false;
  const [r, g, b] = [c.r / 255, c.g / 255, c.b / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (max === 0 || d < 0.18 || d / max < 0.3) return false;
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60 >= 190 && h * 60 <= 300;
}

/**
 * Si un texto se ve subrayado: lo subraya su elemento o un elemento en línea que lo contiene, o el enlace o botón que lo
 * contiene aunque esté en flex o en bloque (un enlace en `inline-flex` con el texto en un `span` deja el `span` en bloque, y
 * mirar solo los elementos en línea se lo saltaba). Corre en la página, dentro de la sonda, y en las pruebas con `win`.
 */
export function subrayado(el, win = globalThis) {
  for (let p = el; p; p = p.parentElement) {
    const s = win.getComputedStyle(p);
    if (s.textDecorationLine.includes('underline')) return true;
    if (s.display !== 'inline') break;
  }
  const accion = el.closest('a, button, .enlace');
  return !!accion && win.getComputedStyle(accion).textDecorationLine.includes('underline');
}

/**
 * El código que corre en la página: devuelve, en JSON, cada texto visible con su lugar, su color y si va subrayado. Lo que no cuenta
 * como palabra sale con `noCuenta`.
 */
export const sonda = (noCuenta = NO_CUENTA) => `(() => {
  const NO_CUENTA = ${JSON.stringify(noCuenta.join(","))};
  const subrayado = ${subrayado.toString()};
  const fuera = (el) => !!el.closest('script, style, noscript, svg') || (scrollY > 0 && !!el.closest('body > footer'));
  const camino = (el) => el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.classList[0] ? '.' + el.classList[0] : '');
  const seVe = (el, r) => {
    if (r.width < 2 || r.height < 2) return false;
    // Lo de adentro de un pliegue cerrado tiene su caja, pero no se dibuja.
    if (el.checkVisibility && !el.checkVisibility()) return false;
    const x1 = Math.max(0, r.left), x2 = Math.min(innerWidth, r.right), y1 = Math.max(0, r.top), y2 = Math.min(innerHeight, r.bottom);
    if (x2 - x1 < 2 || y2 - y1 < Math.min(6, r.height / 2)) return false;
    for (let p = el; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false;
      if (s.clip !== 'auto' && /rect\\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\\)/.test(s.clip)) return false;
      if (s.overflow !== 'visible' && s.position !== 'static') { const c = p.getBoundingClientRect(); if (c.width <= 2 || c.height <= 2) return false; }
      if (/(auto|scroll|hidden)/.test(s.overflowY + s.overflowX)) { const c = p.getBoundingClientRect(); if (y2 <= c.top + 1 || y1 >= c.bottom - 1 || x2 <= c.left + 1 || x1 >= c.right - 1) return false; }
    }
    const arriba = document.elementFromPoint((x1 + x2) / 2, (y1 + y2) / 2);
    return !arriba || arriba === el || el.contains(arriba) || arriba.contains(el) || getComputedStyle(el).pointerEvents === 'none';
  };
  const salida = [];
  // Los colores de las barras y contornos que se dibujan: los cuatro lados y el contorno, del texto y de lo que lo contiene.
  const LADOS = ['Top', 'Right', 'Bottom', 'Left'];
  const lineasDe = (s) => {
    const r = LADOS.filter((l) => s['border' + l + 'Style'] !== 'none' && s['border' + l + 'Width'] !== '0px').map((l) => s['border' + l + 'Color']);
    if (s.outlineStyle !== 'none' && s.outlineWidth !== '0px') r.push(s.outlineColor);
    return r;
  };
  const bordesDe = (el, estilo) => {
    const r = lineasDe(estilo);
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) r.push(...lineasDe(getComputedStyle(p)));
    return r;
  };
  const anotar = (el, texto, rect, estilo) => {
    if (!texto.trim() || !seVe(el, rect)) return;
    const raya = subrayado(el, window);
    const enlace = el.closest('a');
    const maquina = !!enlace && /mono/i.test(getComputedStyle(enlace).fontFamily + ' ' + enlace.className);
    salida.push({ noCuenta: !!el.closest(NO_CUENTA), donde: camino(el), texto: texto.trim().replace(/\\s+/g, ' '), color: estilo.color, borde: estilo.borderTopWidth !== '0px' ? estilo.borderTopColor : '', bordes: bordesDe(el, estilo), subrayado: raya, maquina, ficha: !!el.closest('#sec-participants'), terminos: !!el.closest('.hero-terminos, .login-terminos, .ent-legal') });
  };
  // Un título que se anima letra por letra se lee entero: la primera letra lleva la palabra y las demás no se cuentan de nuevo.
  const letra = (el) => el.children.length === 0 && [...el.textContent.trim()].length <= 1;
  const deLetras = (el) => { const p = el.parentElement; return p && p.children.length > 1 && letra(el) && [...p.children].every(letra) && /^[\\p{L}\\s]+$/u.test(p.textContent) ? p : null; };
  const andar = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = andar.nextNode(); n; n = andar.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.nodeValue.trim() || fuera(el)) continue;
    const suelta = deLetras(el);
    if (suelta) {
      if ([...suelta.children].find((x) => x.textContent.trim()) === el) anotar(el, suelta.textContent, el.getBoundingClientRect(), getComputedStyle(el));
      continue;
    }
    const r = document.createRange(); r.selectNodeContents(n);
    const caja = [...r.getClientRects()].find((c) => c.width > 1 && c.bottom > 0 && c.top < innerHeight) || r.getBoundingClientRect();
    anotar(el, n.nodeValue, caja, getComputedStyle(el));
  }
  for (const el of document.body.querySelectorAll('*')) {
    if (fuera(el)) continue;
    for (const p of ['::before', '::after']) {
      const s = getComputedStyle(el, p);
      const m = /^"(.*)"$/.exec(s.content);
      // La copia de una letra para su sombra no es otra letra.
      if (m && m[1].trim() && s.display !== 'none' && !(deLetras(el) && m[1].trim() === el.textContent.trim())) anotar(el, m[1], el.getBoundingClientRect(), s);
    }
  }
  for (const el of document.querySelectorAll('input[placeholder], textarea[placeholder]')) {
    if (!el.value && el.id !== 'ta') anotar(el, el.placeholder, el.getBoundingClientRect(), getComputedStyle(el));
  }
  return JSON.stringify(salida);
})()`;

/**
 * Lo que dice la sonda, resumido: cuántas palabras y cuáles (sin lo que no cuenta), los textos o bordes azules o violetas, lo subrayado, las flechas
 * y los enlaces en letra de máquina, en cualquier pantalla de la herramienta. La única excepción es la palabra términos en su
 * renglón: puede ir subrayada y dentro de una tarjeta con borde de color, pero su letra nunca va azul ni violeta.
 */
export function resumir(textos) {
  const cuentan = textos.filter((x) => !x.noCuenta);
  return {
    palabras: cuentan.reduce((s, x) => s + contarPalabras(x.texto), 0),
    textos: cuentan.map((x) => x.texto),
    azules: textos
      .filter((x) => esAzulOVioleta(x.color) || ((esAzulOVioleta(x.borde) || (x.bordes ?? []).some(esAzulOVioleta)) && !terminosEnSuRenglon(x)))
      .map((x) => `${x.donde}: ${x.texto}`),
    subrayados: textos.filter((x) => x.subrayado && !terminosEnSuRenglon(x)).map((x) => `${x.donde}: ${x.texto}`),
    flechas: textos.filter((x) => FLECHA.test(x.texto)).map((x) => `${x.donde}: ${x.texto}`),
    maquina: textos.filter((x) => x.maquina).map((x) => `${x.donde}: ${x.texto}`),
  };
}
