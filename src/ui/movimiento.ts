/**
 * El movimiento de la herramienta (#626): las fichas (`MOV`, las mismas que `--mov-*` de src/movimiento.css), el registro de lo
 * que se mueve y los gestos con nombre.
 *
 * Las reglas que manda todo lo de acá:
 * - El estado va primero. El texto, el foco, la historia del navegador y el anuncio cambian en el cuadro del toque. Ningún
 *   código espera a que termine un movimiento y ningún movimiento cambia un estado: las demoras van en la demora de la
 *   animación, nunca en un reloj.
 * - Todo se corta sin mover nada bajo el dedo: un `pointerdown` pausa lo que se mueve justo donde se lo vio, y al soltar se
 *   termina. Una tecla o esconder la pestaña lo terminan en el acto.
 * - Lo que corre algo de lugar anima solo `transform` y `opacity`. Dos cosas que no corren nada se animan aparte: la marca, que es
 *   color, y el canto de lo que se hunde (`box-shadow` en src/movimiento.css, 40 ms al apretar y 160 al soltar), que acompaña a
 *   la cara para que no quede un hueco debajo.
 * - Con movimiento reducido nada se corre: queda la marca. Con `?instant=1` o `?movimiento=0`, nada.
 * - Nada usa el azar.
 *
 * Importarlo no corre nada: ni `matchMedia`, ni escuchas, ni `sessionStorage`. Lo arranca `iniciarMovimiento()`, que llama
 * `main.ts`. No importa `state.ts` a propósito: ese módulo trae los juegos, y esto tiene que poder probarse solo.
 */

export const MOV = {
  t: {
    hundir: 40,
    soltar: 160,
    cifra: 140,
    canto: 120,
    local: 180,
    ventana: 220,
    hoja: 240,
    sale: 140,
    paso: 260,
    viaje: 300,
    escena: 420,
    escribe: 120,
    escalon: 16,
    pausa: 70,
    tramo: 400,
    mira: 160,
    brillo: 500,
    marca: 700,
    presenta: 4000,
    quieto: 100,
  },
  corto: { local: 140, paso: 200, viaje: 240, escena: 320 },
  c: {
    llega: "cubic-bezier(.2,.8,.2,1)",
    sale: "cubic-bezier(.3,0,.8,.15)",
    mueve: "cubic-bezier(.2,0,0,1)",
    peso: "cubic-bezier(.3,1.35,.5,1)",
    show: "cubic-bezier(.34,1.56,.64,1)",
    cantoIda: "cubic-bezier(.7,0,.8,.3)",
    cantoVuelta: "cubic-bezier(.2,.8,.3,1)",
    suave: "cubic-bezier(.333,0,.667,1)",
    pareja: "linear",
  },
  d: { tecla: 4, renglon: 6, menu: 12, hoja: 40, tope: 6, regalo: 16 },
  z: { tocar: 0.97, nace: 0.96, latir: 1.08, salto: 1.04 },
  opacidad: { texto: 0.85 },
  tope: { renglones: 10, viajeRenglones: 1.5, vueloPantalla: 0.5, aLaVez: 2, fantasmaMs: 1000, tocaMinMs: 60, tocaMaxMs: 600, dedoMs: 60 },
} as const;

export type Modo = "normal" | "corto" | "quieto" | "apagado";
export type Prefijo = "mov:" | "luz:" | "sello:" | "esc:";

/** Donde queda en la pestaña qué firmas ya pasaron una vez: la segunda vez van en el modo corto. */
const CLAVE_VISTAS = "tinkazo.mov.vistas";
/** El modo para compartir (`state.ts`, `paraCompartir`): por Zoom el movimiento se ve a saltos, y va corto. */
const CLAVE_COMPARTIR = "tinkazo.compartir";

let almacen: Storage | null = null;
let reloj: () => number = () => Date.now();
let iniciado = false;
/** Cómo sacar cada escucha que puso `iniciarMovimiento`. */
let escuchas: Array<() => void> = [];

const params = (): URLSearchParams => new URLSearchParams(typeof location === "undefined" ? "" : location.search);

/** `?instant=1` o `?movimiento=0`: nada se mueve. */
export function movimientoApagado(search?: string): boolean {
  const p = search === undefined ? params() : new URLSearchParams(search);
  return p.get("instant") === "1" || p.get("movimiento") === "0";
}

const reducido = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function leerVistas(): string[] {
  try {
    const crudo = almacen?.getItem(CLAVE_VISTAS);
    const v: unknown = crudo ? JSON.parse(crudo) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** ¿Es la primera vez en la sesión que pasa esta firma? La anota: la próxima ya no lo es. */
export function primeraVez(firma: string): boolean {
  const vistas = leerVistas();
  if (vistas.includes(firma)) return false;
  try {
    almacen?.setItem(CLAVE_VISTAS, JSON.stringify([...vistas, firma]));
  } catch {
    /* sin almacenamiento, cada vez es la primera */
  }
  return true;
}

const compartiendo = (): boolean => {
  try {
    return almacen?.getItem(CLAVE_COMPARTIR) === "1";
  } catch {
    return false;
  }
};

/**
 * El modo de ahora: apagado con `?instant=1` o `?movimiento=0`, quieto con movimiento reducido, corto si la firma ya pasó en
 * la sesión (sin anotarla) o con el modo para compartir, y normal en lo demás.
 */
export function modo(firma?: string): Modo {
  if (movimientoApagado()) return "apagado";
  if (reducido()) return "quieto";
  if (compartiendo()) return "corto";
  if (firma !== undefined && leerVistas().includes(firma)) return "corto";
  return "normal";
}

/* ---------------------------------------------------------------- el registro */

/** Lo que se mueve ahora, con su clave: una pieza no tiene dos movimientos con el mismo nombre. */
const vivas = new Set<Animation>();
/**
 * Hasta cuándo puede seguir viva una tapa de CSS de los renglones (`escribir`), con un segundo de margen para un aparato lento.
 * Fuera de ese rato ni una tecla ni un toque le preguntan a la página por sus animaciones, que obliga a recalcular los estilos de
 * todo: escribir una lista larga a mano cuesta lo mismo que sin la mesa.
 */
let tapasHasta = 0;
const MARGEN_DE_TAPA_MS = 1000;
const porPieza = new WeakMap<Element, Map<string, Animation>>();
const fantasmas = new Set<HTMLElement>();

const puedeAnimar = (el: Element): boolean => typeof (el as Element & { animate?: unknown }).animate === "function";

/**
 * Anima sin tocar el estado y lo anota. La clave es el prefijo más el nombre (`mov:` por defecto). Un movimiento nuevo con la
 * misma clave en la misma pieza cancela el anterior. Con `seguir`, si el anterior todavía corre, el nuevo arranca desde donde se
 * lo ve y no desde el reposo: un número que late dos veces seguidas no salta. Las demoras van en `demora`, que es la de la
 * animación. Devuelve `null` donde no hay `animate` (las pruebas), con movimiento reducido o apagado.
 */
export function mover(el: Element, nombre: string, cuadros: Keyframe[], o: { dura: number; curva: string; demora?: number; prefijo?: Prefijo; seguir?: boolean }): Animation | null {
  const m = modo();
  const prefijo = o.prefijo ?? "mov:";
  // La marca es color: con movimiento reducido queda. Lo demás, no.
  if (m === "apagado" || (m === "quieto" && prefijo !== "luz:") || !puedeAnimar(el)) return null;
  const clave = `${prefijo}${nombre}`;
  const deLaPieza = porPieza.get(el) ?? new Map<string, Animation>();
  porPieza.set(el, deLaPieza);
  const anterior = deLaPieza.get(clave);
  let desde = cuadros;
  if (anterior) {
    // Donde se lo ve ahora, leído antes de cancelar: cancelar lo devuelve de golpe al reposo.
    const [primero, ...resto] = cuadros;
    if (o.seguir && primero && anterior.playState === "running" && typeof getComputedStyle === "function") {
      const ahora = getComputedStyle(el).transform;
      if (ahora && ahora !== "none") desde = [{ ...primero, transform: ahora }, ...resto];
    }
    vivas.delete(anterior);
    try {
      anterior.cancel();
    } catch {
      /* ya no estaba */
    }
  }
  const a = el.animate(desde, { duration: o.dura, easing: o.curva, delay: o.demora ?? 0, fill: "none" });
  a.id = clave;
  deLaPieza.set(clave, a);
  vivas.add(a);
  const soltar = (): void => {
    vivas.delete(a);
    if (deLaPieza.get(clave) === a) deLaPieza.delete(clave);
  };
  a.onfinish = soltar;
  a.oncancel = soltar;
  return a;
}

/** ¿Es una animación que se corta con el toque? La marca (`luz:`), el sello (`sello:`) y la escena (`esc:`) siguen. */
const seCorta = (a: Animation): boolean => (a.id ?? "").startsWith("mov:") || (a.id ?? "") === "";

/** Las animaciones de CSS de la herramienta (`mov-*`), las que el navegador sabe decir. Las infinitas no se cortan. */
function animacionesDeCss(): Animation[] {
  if (typeof document === "undefined" || typeof document.getAnimations !== "function") return [];
  return document.getAnimations().filter((a) => {
    const nombre = (a as Animation & { animationName?: string }).animationName;
    if (typeof nombre !== "string" || !nombre.startsWith("mov-")) return false;
    const it = a.effect?.getTiming?.().iterations;
    return it !== Infinity;
  });
}

/** La página lleva la mesa por momentos: solo ahí hay animaciones de CSS de la herramienta. */
const conBandera = (): boolean => typeof document !== "undefined" && document.body?.dataset.ficha === "momentos";

/** ¿Puede haber una tapa de CSS viva? Solo con la bandera y en el rato que sigue a `escribir`. */
const hayTapas = (): boolean => conBandera() && reloj() < tapasHasta;

/**
 * ¿Hay algo que cortar? Lo propio que sigue vivo y, solo si puede haber una tapa de CSS viva, las animaciones de la página: fuera
 * de eso no se le pregunta, que obliga al navegador a recalcular los estilos de todo. Así una tecla o un toque cuestan lo mismo
 * que antes, con la bandera o sin ella.
 */
const loQueSeCorta = (): Animation[] => [...vivas, ...(hayTapas() ? animacionesDeCss() : [])].filter(seCorta);

/**
 * `pointerdown`: lo que se mueve queda quieto justo donde la persona lo vio, también la tapa de CSS de los renglones, y el toque
 * llega a lo que apuntó.
 */
export function pausarTodo(): void {
  if (vivas.size === 0 && !hayTapas()) return;
  for (const a of loQueSeCorta()) {
    try {
      a.pause();
    } catch {
      /* ya terminó */
    }
  }
}

/**
 * Al soltar, con una tecla, al esconder la pestaña o al cambiar la preferencia de movimiento: todo lo que se corta termina en
 * su lugar final. Un `finish()` que falla no frena a los demás. Con el registro vacío y sin tapas vivas no hace nada.
 */
export function terminarTodo(): void {
  if (vivas.size === 0 && !hayTapas()) return;
  for (const a of loQueSeCorta()) {
    const it = a.effect?.getTiming?.().iterations;
    if (it === Infinity) continue;
    try {
      a.finish();
    } catch {
      /* una animación que no se puede terminar no frena a las demás */
    }
  }
}

/** La rueda, el desplazamiento y un `resize` que cambia el ancho borran los fantasmas, que van fijos donde estaban. */
export function borrarFantasmas(): void {
  for (const f of fantasmas) f.remove();
  fantasmas.clear();
}

/** Cuántas animaciones se cortan con el toque siguen vivas. Para las pruebas y los auditores. */
export const movimientosVivos = (): number => [...vivas].filter(seCorta).length;

/* ---------------------------------------------------------------- medir y viajar */

/** Las cajas de ahora, por clave. Lo que mide 0 (escondido) no se anota: no viaja. */
export function medir<T extends Element>(els: Iterable<T>, clave: (el: T) => string): Map<string, DOMRect> {
  const out = new Map<string, DOMRect>();
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    out.set(clave(el), r);
  }
  return out;
}

/** Lo que decide un viaje: viajar desde donde estaba, marcarse en su lugar (iba muy lejos) o nada (no estaba). */
export type Viaje = "viaja" | "marca" | "nada";

/**
 * Sin página: si una pieza viaja de `antes` a `ahora`. Una caja de tamaño 0 no viaja. Lo que va más lejos que `tope` píxeles
 * (por defecto, 1,5 renglones de `alto`) o más lejos que media pantalla, o cambia de columna, no viaja: aparece con la marca.
 */
export function decidirViaje(antes: { x: number; y: number; w: number; h: number } | undefined, ahora: { x: number; y: number; w: number; h: number }, o: { alto?: number; tope?: number; pantalla?: number } = {}): Viaje {
  if (!antes) return "nada";
  if (antes.w === 0 || antes.h === 0 || ahora.w === 0 || ahora.h === 0) return "nada";
  const dx = ahora.x - antes.x;
  const dy = ahora.y - antes.y;
  if (dx === 0 && dy === 0) return "nada";
  const tope = o.tope ?? (o.alto ?? ahora.h) * MOV.tope.viajeRenglones;
  const pantalla = (o.pantalla ?? Infinity) * MOV.tope.vueloPantalla;
  if (Math.abs(dx) > 1 || Math.abs(dy) > tope || Math.hypot(dx, dy) > pantalla) return "marca";
  return "viaja";
}

/** FLIP: primero lee todas las cajas nuevas y después anima cada pieza desde donde estaba. */
export function viajar<T extends HTMLElement>(antes: Map<string, DOMRect>, els: readonly T[], clave: (el: T) => string, o: { dura: number; tope?: number }): void {
  if (antes.size === 0) return;
  const pantalla = typeof innerHeight === "number" ? innerHeight : Infinity;
  const plan = els.map((el) => {
    const r = el.getBoundingClientRect();
    const a = antes.get(clave(el));
    return { el, r, a, que: decidirViaje(a && { x: a.left, y: a.top, w: a.width, h: a.height }, { x: r.left, y: r.top, w: r.width, h: r.height }, { tope: o.tope, pantalla }) };
  });
  for (const p of plan) {
    if (p.que === "marca") marcar(p.el, "izquierda");
    else if (p.que === "viaja" && p.a) {
      const dy = Math.round(p.a.top - p.r.top);
      mover(p.el, "viaje", [{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], { dura: o.dura, curva: MOV.c.mueve });
    }
  }
}

/* ---------------------------------------------------------------- los gestos con nombre */

/**
 * La tapa de los renglones nuevos, de una vez, en los diez primeros: cada uno se escribe 16 ms después del anterior. La segunda
 * vez en la sesión (modo corto) todos juntos. Con movimiento reducido, la marca. Al terminar la tapa el renglón deja la clase: si
 * después cambia de lugar en la hoja, no se vuelve a escribir.
 */
export function escribir(renglones: readonly HTMLElement[], firma = "escribir"): void {
  const m = modo(firma);
  if (m === "apagado") return;
  const primeros = renglones.slice(0, MOV.tope.renglones);
  if (m === "quieto") {
    for (const r of primeros) marcar(r, "izquierda");
    return;
  }
  primeros.forEach((r, i) => {
    r.style.setProperty("--i", String(m === "corto" ? 0 : i));
    if (r.classList.contains("mov-escribe")) return;
    r.classList.add("mov-escribe");
    // Termina o se corta (la hoja se esconde a mitad de la tapa): en los dos casos deja la clase, así no se vuelve a escribir.
    const fin = (): void => {
      r.classList.remove("mov-escribe");
      r.removeEventListener("animationend", fin);
      r.removeEventListener("animationcancel", fin);
    };
    r.addEventListener("animationend", fin);
    r.addEventListener("animationcancel", fin);
  });
  if (primeros.length > 0) tapasHasta = Math.max(tapasHasta, reloj() + MOV.t.escribe + primeros.length * MOV.t.escalon + MARGEN_DE_TAPA_MS);
  primeraVez(firma);
}

/** Un número que ya cambió late hasta 1,08 y se corre 2 px hacia donde cambió (para arriba si sube). */
export function latir(el: Element, signo: 1 | -1): void {
  const dy = signo > 0 ? -2 : 2;
  mover(el, "latir", [{ transform: "translateY(0) scale(1)" }, { transform: `translateY(${dy}px) scale(${MOV.z.latir})`, offset: 0.4 }, { transform: "translateY(0) scale(1)" }], {
    dura: MOV.t.cifra,
    curva: MOV.c.peso,
    seguir: true,
  });
}

/** La tinta del tema, leída de la página: los cuadros no aceptan `var()`. */
function tinta(el: Element): string {
  if (typeof getComputedStyle !== "function") return "#191919";
  const v = getComputedStyle(el).getPropertyValue("--ink").trim();
  return v || "#191919";
}

/** La raya de tinta de 3 px en el borde por donde entró lo que cambió, que se apaga en 700 ms. Es color: queda con reducido. */
export function marcar(el: Element, borde: "izquierda" | "abajo"): void {
  const forzados = typeof matchMedia === "function" && matchMedia("(forced-colors: active)").matches;
  if (forzados) {
    mover(el, "marca", [{ outline: "2px solid Highlight" }, { outline: "2px solid Highlight" }], { dura: MOV.t.marca, curva: MOV.c.pareja, prefijo: "luz:" });
    return;
  }
  const color = tinta(el);
  const sombra = borde === "izquierda" ? "inset 3px 0 0" : "inset 0 -3px 0";
  mover(el, "marca", [{ boxShadow: `${sombra} ${color}` }, { boxShadow: `${sombra} transparent` }], { dura: MOV.t.marca, curva: MOV.c.pareja, prefijo: "luz:" });
}

/**
 * Algo llega a su lugar. Lo que se toca (la tecla) se arma desde abajo: sube desde hundido a su lugar, así su caja cubre su
 * lugar en todo momento. Lo demás llega desde unos píxeles más arriba.
 */
export function asentar(el: HTMLElement, o: { tocable?: boolean; desde?: number } = {}): void {
  const desde = o.desde ?? MOV.d.tecla;
  const y = o.tocable ? desde : -desde;
  mover(el, "asentar", [{ transform: `translateY(${y}px)` }, { transform: "translateY(0)" }], { dura: 220, curva: MOV.c.peso, seguir: true });
}

/** La tecla cambia de función: arranca 3 px hundida y vuelve con peso. Es la misma tecla, que se vuelve a apoyar con otro nombre. */
export function reasentar(tecla: HTMLElement): void {
  mover(tecla, "reasentar", [{ transform: "translateY(3px)" }, { transform: "translateY(0)" }], { dura: MOV.t.local, curva: MOV.c.peso });
}

/** Lo que nace se abre en su lugar: su escala vertical va de .9 a 1 desde arriba y baja 6 px. Sin rebote: puede llevar un campo. */
export function abrir(el: HTMLElement): void {
  mover(
    el,
    "abrir",
    [
      { transform: `translateY(-${MOV.d.renglon}px) scaleY(.9)`, transformOrigin: "50% 0" },
      { transform: "translateY(0) scaleY(1)", transformOrigin: "50% 0" },
    ],
    { dura: MOV.t.local, curva: MOV.c.llega },
  );
}

let capaDeFantasmas: HTMLElement | null = null;

/**
 * Un `div` nuevo que dibuja la salida de algo que ya se fue: adentro va solo el texto, nunca una copia con botones, ids o campos.
 * No toma toques y el lector no lo lee. Va en una capa propia, fija donde estaba, y se borra al terminar o al segundo.
 */
export function fantasma(de: HTMLElement, cuadros: Keyframe[], o: { dura: number; curva: string }): HTMLElement | null {
  if (modo() !== "normal" && modo() !== "corto") return null;
  if (typeof document === "undefined") return null;
  const r = de.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  if (!capaDeFantasmas || !capaDeFantasmas.isConnected) {
    capaDeFantasmas = document.createElement("div");
    capaDeFantasmas.className = "mov-fantasmas";
    capaDeFantasmas.setAttribute("aria-hidden", "true");
    capaDeFantasmas.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:40;overflow:hidden";
    document.body.append(capaDeFantasmas);
  }
  const f = document.createElement("div");
  f.setAttribute("aria-hidden", "true");
  f.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;pointer-events:none;overflow:hidden`;
  f.textContent = de.textContent ?? "";
  capaDeFantasmas.append(f);
  fantasmas.add(f);
  const quitar = (): void => {
    f.remove();
    fantasmas.delete(f);
  };
  const a = mover(f, "fantasma", cuadros, o);
  if (a) a.addEventListener("finish", quitar);
  setTimeout(quitar, MOV.tope.fantasmaMs);
  return f;
}

/** El enchufe del sonido de más adelante: `tinkazo:mov` con el nombre de la firma. Hoy nadie lo escucha. */
export function avisar(firma: string): void {
  if (typeof document === "undefined") return;
  document.dispatchEvent(new CustomEvent("tinkazo:mov", { detail: { firma } }));
}

/* ---------------------------------------------------------------- el toque: data-toca */

/** Lo que se hunde al tocarlo: botones, renglones de menú y pestañas. */
const TOCABLE = "button, [role='button'], label.cuadro-op, .momento-op, .modo-op";

/** Lo que está pegado abajo (la tecla, la barra de la acción): se hunde en el acto también con el dedo. */
const PEGADO = ".tecla, .momento-accion, #siguiente";

const apagadoEl = (el: Element): boolean => (el as HTMLButtonElement).disabled === true || el.getAttribute("aria-disabled") === "true";

interface Toque {
  el: HTMLElement;
  desde: number;
  /** El reloj que pone el atributo con el dedo dentro de una zona que se desplaza. */
  espera: ReturnType<typeof setTimeout> | null;
  /** El reloj que lo saca. */
  saca: ReturnType<typeof setTimeout> | null;
  tope: ReturnType<typeof setTimeout> | null;
}

let toque: Toque | null = null;

function poner(t: Toque): void {
  if (!t.el.isConnected || apagadoEl(t.el)) return;
  t.el.setAttribute("data-toca", "");
  t.desde = reloj();
}

/** Saca el atributo. Con `enElActo` no espera el mínimo de 60 ms a la vista. */
function sacar(enElActo: boolean): void {
  const t = toque;
  if (!t) return;
  if (t.espera) {
    // El dedo se soltó antes de los 60 ms: se hunde ahora y se queda el mínimo a la vista.
    clearTimeout(t.espera);
    t.espera = null;
    if (!enElActo) poner(t);
  }
  const quitar = (): void => {
    if (t.tope) clearTimeout(t.tope);
    if (t.saca) clearTimeout(t.saca);
    t.el.removeAttribute("data-toca");
    if (toque === t) toque = null;
  };
  if (enElActo || !t.el.hasAttribute("data-toca")) {
    quitar();
    return;
  }
  const falta = Math.max(0, MOV.tope.tocaMinMs - (reloj() - t.desde));
  if (t.saca) clearTimeout(t.saca);
  t.saca = setTimeout(quitar, falta);
}

/** Hunde lo tocado. Con el dedo, lo que vive en una zona que se desplaza se hunde a los 60 ms o al soltar, lo que llegue primero. */
export function tocar(el: HTMLElement, o: { dedo?: boolean } = {}): void {
  if (toque) sacar(true);
  if (apagadoEl(el)) return;
  const t: Toque = { el, desde: reloj(), espera: null, saca: null, tope: null };
  toque = t;
  // Nunca queda pegado: a los 600 ms se va, pase lo que pase.
  t.tope = setTimeout(() => sacar(true), MOV.tope.tocaMaxMs);
  if (o.dedo && !el.closest(PEGADO)) t.espera = setTimeout(() => {
    t.espera = null;
    poner(t);
  }, MOV.tope.dedoMs);
  else poner(t);
}

/** Al soltar: el atributo queda 60 ms a la vista como mínimo. */
export const soltarToque = (): void => sacar(false);
/** `pointercancel`, `lostpointercapture`, `blur` o la pieza que se apaga: en el acto. */
export const cortarToque = (): void => sacar(true);

/**
 * `lostpointercapture`: con el dedo el navegador la manda justo después de `pointerup`. Si el toque ya se soltó y espera su
 * mínimo a la vista, no lo corta: el hundido se ve igual con un toque rápido. Antes de soltar, sí corta en el acto.
 */
const alPerderLaCaptura = (): void => {
  if (toque?.saca) return;
  cortarToque();
};

function alApretar(e: PointerEvent): void {
  pausarTodo();
  if (!conBandera() || e.button > 0) return;
  const el = (e.target as Element | null)?.closest<HTMLElement>(TOCABLE);
  if (el) tocar(el, { dedo: e.pointerType === "touch" });
}

function alTecla(e: KeyboardEvent): void {
  terminarTodo();
  if (!conBandera() || e.repeat || (e.key !== "Enter" && e.key !== " ")) return;
  const el = (e.target as Element | null)?.closest<HTMLElement>(TOCABLE);
  if (el && el === e.target) tocar(el);
}

function alSoltarTecla(e: KeyboardEvent): void {
  if (e.key === "Enter" || e.key === " ") soltarToque();
}

/**
 * Pone las escuchas, una sola vez. El reloj y el almacén se inyectan para las pruebas (por defecto, `Date.now` y
 * `sessionStorage`). Con `?instant=1` o `?movimiento=0` la página lleva `data-mov="apagado"`.
 */
export function iniciarMovimiento(o: { reloj?: () => number; almacen?: Storage | null } = {}): void {
  reloj = o.reloj ?? (() => Date.now());
  try {
    almacen = o.almacen !== undefined ? o.almacen : typeof sessionStorage !== "undefined" ? sessionStorage : null;
  } catch {
    almacen = null;
  }
  if (typeof document === "undefined") return;
  // La marca va solo con la mesa por momentos: sin la bandera la página queda exactamente como siempre.
  if (movimientoApagado() && conBandera()) document.documentElement.dataset.mov = "apagado";
  else delete document.documentElement.dataset.mov;
  if (iniciado) return;
  iniciado = true;
  const pasivo = { capture: true, passive: true } as const;
  const escuchar = (donde: Document | Window, tipo: string, f: (e: never) => void, op: AddEventListenerOptions | boolean = pasivo): void => {
    donde.addEventListener(tipo, f as EventListener, op);
    escuchas.push(() => donde.removeEventListener(tipo, f as EventListener, op));
  };
  escuchar(document, "pointerdown", alApretar);
  escuchar(document, "pointerup", () => {
    terminarTodo();
    soltarToque();
  });
  escuchar(document, "pointercancel", () => {
    terminarTodo();
    cortarToque();
  });
  escuchar(document, "lostpointercapture", alPerderLaCaptura);
  escuchar(
    document,
    "focusout",
    (e: FocusEvent) => {
      if (toque && e.target === toque.el) cortarToque();
    },
    false,
  );
  escuchar(document, "keydown", alTecla);
  escuchar(document, "keyup", alSoltarTecla);
  escuchar(document, "visibilitychange", terminarTodo, false);
  escuchar(window, "wheel", borrarFantasmas, { passive: true });
  escuchar(window, "scroll", borrarFantasmas, { passive: true });
  let ancho = typeof innerWidth === "number" ? innerWidth : 0;
  escuchar(
    window,
    "resize",
    () => {
      // El teclado del celular, la barra del navegador o la pantalla completa no cambian el ancho: no cortan nada.
      if (innerWidth === ancho) return;
      ancho = innerWidth;
      borrarFantasmas();
    },
    false,
  );
  if (typeof matchMedia === "function") {
    const q = matchMedia("(prefers-reduced-motion: reduce)");
    if (typeof q.addEventListener === "function") {
      q.addEventListener("change", terminarTodo);
      escuchas.push(() => q.removeEventListener("change", terminarTodo));
    }
  }
}

/** Para las pruebas: deja el módulo como recién importado. */
export function reiniciarMovimiento(): void {
  if (toque) {
    if (toque.espera) clearTimeout(toque.espera);
    if (toque.saca) clearTimeout(toque.saca);
    if (toque.tope) clearTimeout(toque.tope);
    toque.el.removeAttribute("data-toca");
  }
  toque = null;
  vivas.clear();
  tapasHasta = 0;
  borrarFantasmas();
  for (const q of escuchas) q();
  escuchas = [];
  iniciado = false;
}
