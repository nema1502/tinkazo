import "../logo.css";
import { texto as t } from "../idioma";
import { logoALienzo, type Logo } from "../logo";
import { AIRE, aHex, apoyo, contraste, luzDe, mirarLogo, proporcionLibre, type Caja, type Visto } from "../logo-apoyo";
import { AMARILLO, LUGARES, optico, type NombreDeLugar } from "../logo-lugares";

/**
 * La pieza del logo de la comunidad, la misma en cada pantalla y en la muestra de la ventana Tu logo: la placa con su
 * tamaño, su apoyo y, al lado, Hecho con Tinkazo en dos renglones (docs/ux.md, "El logo de la comunidad").
 *
 * El tamaño sale de la tabla de lugares (`logo-lugares.ts`) con una sola ley para la proporción: un apaisado y un cuadrado
 * pesan parecido. Lo que se ve lo decide la pantalla mirando el archivo que le llegó (`logo-apoyo.ts`), con la misma
 * función que usa la ventana sobre lo que exporta: un logo sin fondo lleva placa donde se perdería, un escudo lleva un aro
 * en el show, una placa que se confunde con el amarillo de Ganó lleva un borde, y una placa que se pierde en su fondo se
 * mide por la tinta.
 *
 * El logo se dibuja en un `<canvas>`, nunca por `innerHTML`: la imagen se valida antes (`validarLogo`) y queda el primer
 * cuadro, así que lo que llega de un enlace no ejecuta nada. No es parte del sorteo y nada de lo que se ve depende de él.
 */

/** Cómo queda un archivo en un lugar: el tamaño de lo que se ve, la placa entera y dónde cae la tinta. */
export interface Pose {
  /** Lo que se ve, en puntos de CSS: la placa, o la tinta si la placa se pierde en su fondo. */
  w: number;
  h: number;
  /** La placa entera, que puede ser más grande que lo que se ve. */
  pw: number;
  ph: number;
  /** Dónde empieza lo que se ve adentro de la placa, en puntos. */
  ox: number;
  oy: number;
  /** La esquina: 12 % del lado corto (o la que eligió quien organiza), la mitad en un círculo y nada en un logo suelto. */
  radio: string;
  /** El apoyo que le pone esta pantalla a un logo sin fondo: una placa de color, un aro, o nada. */
  apoyo: string | { aro: string } | null;
  /** El color de la placa que se ve, o null si va suelto. */
  placa: string | null;
  /** La placa se confunde con el amarillo de Ganó: lleva un borde ámbar fino. */
  borde: boolean;
  redondo: boolean;
}

const superficieDe = (s: string): string => (s === "tarjeta" ? "#ffffff" : s);

/**
 * El color liso que tiene detrás un elemento: el fondo del primero de sus padres que lo pinta, en `#rrggbb`. Así una pieza
 * sobre la tarjeta del tema decide su apoyo contra la tarjeta de verdad, clara u oscura. `si` vale si nadie pinta nada.
 */
export function fondoDe(el: Element | null, si = "#ffffff"): string {
  for (let e = el; e; e = e.parentElement) {
    const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:\s*[,/]\s*([\d.]+)(%?))?/.exec(getComputedStyle(e).backgroundColor);
    if (!m) continue;
    const a = m[4] === undefined ? 1 : parseFloat(m[4]) / (m[5] ? 100 : 1);
    if (a < 0.5) continue;
    return aHex([Number(m[1]), Number(m[2]), Number(m[3])]);
  }
  return si;
}

/** Quienes vuelven a medirse cuando cambia el tema. Cada uno dice si sigue en la página: el que no, deja de oír. */
const AL_TEMA = new Set<() => boolean>();
let temaOido = false;
const avisarTema = (): void => {
  for (const f of [...AL_TEMA]) if (!f()) AL_TEMA.delete(f);
};
/** Avisa cuando cambia el tema, forzado (`data-theme`) o el del sistema. `f` devuelve falso cuando ya no hace falta. */
export function alCambiarTema(f: () => boolean): void {
  AL_TEMA.add(f);
  if (temaOido) return;
  temaOido = true;
  new MutationObserver(avisarTema).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  if (typeof matchMedia === "function") matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", avisarTema);
}

/**
 * Cómo queda `fuente` en un lugar de `alto` x `ancho` puntos (el lado de un cuadrado y el tope de un apaisado), sobre
 * `superficie` (un color, `escena` o `tarjeta`). Con `visto` se usa lo que ya se miró del archivo.
 */
export function posar(fuente: HTMLCanvasElement, superficie: string, L: { alto: number; ancho: number }, visto: Visto = mirarLogo(fuente)): Pose {
  const r = fuente.width / Math.max(1, fuente.height), sup = superficieDe(superficie), suelto = visto.forma === "suelto";
  const ap = suelto ? apoyo(visto.tinta, sup) : null, aro = ap && typeof ap === "object" ? ap : null, conPlaca = typeof ap === "string" ? ap : null;
  const redondo = visto.forma === "circulo" || (suelto && !conPlaca && !!visto.tinta.propia && visto.tinta.radio < 0.56);
  const prop = conPlaca ? proporcionLibre(r) : r;
  const placa = conPlaca ?? (suelto ? null : visto.placa.color);
  // Una placa que da menos de 1,3 a 1 con su fondo no se ve: lo que se ve es la tinta, y el tamaño lo cumple la tinta.
  const fondoLiso = sup !== "escena" && sup.startsWith("#");
  let tinta: Caja = [0, 0, 1, 1];
  if (placa && fondoLiso && contraste(luzDe(placa), luzDe(sup)) < 1.3) {
    const t0 = visto.placa.tinta ?? [0, 0, 1, 1];
    if (conPlaca) {
      // La tinta de un logo sin fondo, adentro de la placa que le pone esta pantalla.
      const a = AIRE * Math.min(prop, 1), kw = (prop - 2 * a) / r, k = Math.min(kw, 1 - 2 * a), bx = (prop - k * r) / 2, by = (1 - k) / 2;
      tinta = [(bx + t0[0] * k * r) / prop, (by + t0[1] * k), (bx + t0[2] * k * r) / prop, by + t0[3] * k];
    } else tinta = t0;
  }
  const tw = tinta[2] - tinta[0], th = tinta[3] - tinta[1];
  const g = optico(L, (prop * tw) / Math.max(0.01, th), redondo);
  const pw = g.w / tw, ph = g.h / th;
  const borde = !!placa && superficie === AMARILLO && contraste(luzDe(placa), luzDe(AMARILLO)) < 1.5;
  const radio = redondo && !suelto ? "50%" : suelto && !conPlaca ? "0" : `${Math.min(pw, ph) * (conPlaca ? 0.12 : visto.esquina ?? 0.12)}px`;
  return { w: g.w, h: g.h, pw, ph, ox: tinta[0] * pw, oy: tinta[1] * ph, radio, apoyo: ap, placa, borde, redondo };
}

/**
 * Un escudo que ya es su placa, con un aro de 2 px que sigue su borde: así se despega de cualquier juego. El aro se arma
 * una vez por archivo y tamaño.
 */
const AROS = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();
function conAro(x: CanvasRenderingContext2D, fuente: HTMLCanvasElement, W: number, H: number, color: string, px: number): void {
  const a = Math.max(1, px), dw = W - 2 * a - 1, dh = H - 2 * a - 1, ox = (W - dw) / 2, oy = (H - dh) / 2, clave = `${W}x${H}${color}`;
  let mapa = AROS.get(fuente);
  if (!mapa) AROS.set(fuente, (mapa = new Map()));
  let anillo = mapa.get(clave);
  if (!anillo) {
    anillo = document.createElement("canvas");
    anillo.width = W;
    anillo.height = H;
    const c = anillo.getContext("2d");
    if (c) {
      for (let i = 0; i < 8; i++) {
        const g = (i / 8) * Math.PI * 2;
        c.drawImage(fuente, ox + Math.cos(g) * a, oy + Math.sin(g) * a, dw, dh);
      }
      c.globalCompositeOperation = "source-in";
      c.fillStyle = color;
      c.fillRect(0, 0, W, H);
    }
    mapa.set(clave, anillo);
  }
  x.save();
  x.shadowColor = "rgba(10, 5, 22, .38)";
  x.shadowBlur = a * 3;
  x.shadowOffsetY = a;
  x.drawImage(anillo, 0, 0);
  x.restore();
  x.drawImage(fuente, ox, oy, dw, dh);
}

/** Dibuja `fuente` en `c` con su pose, a `dpr` puntos del equipo por punto. */
export function pintarPose(c: HTMLCanvasElement, fuente: HTMLCanvasElement, pose: Pose, dpr = Math.min(3, devicePixelRatio || 1)): void {
  const W = Math.max(1, Math.round(pose.pw * dpr)), H = Math.max(1, Math.round(pose.ph * dpr));
  if (c.width !== W || c.height !== H) {
    c.width = W;
    c.height = H;
  }
  const x = c.getContext("2d");
  if (!x) return;
  x.imageSmoothingQuality = "high";
  x.clearRect(0, 0, W, H);
  const r = fuente.width / Math.max(1, fuente.height);
  if (typeof pose.apoyo === "string") {
    x.fillStyle = pose.apoyo;
    x.fillRect(0, 0, W, H);
    const a = AIRE * Math.min(W, H), k = Math.min((W - 2 * a) / r, H - 2 * a);
    x.drawImage(fuente, (W - k * r) / 2, (H - k) / 2, k * r, k);
  } else if (pose.apoyo) conAro(x, fuente, W, H, pose.apoyo.aro, 2 * dpr);
  else x.drawImage(fuente, 0, 0, W, H);
  c.style.width = `${pose.pw}px`;
  c.style.height = `${pose.ph}px`;
  c.style.borderRadius = pose.radio;
}

export interface OpcionesPieza {
  /** El lugar de la tabla: de ahí salen el tamaño y lo que tiene detrás. */
  lugar: NombreDeLugar;
  /** La escala de la pantalla contra la de referencia del lugar. Por defecto, la de la ventana. */
  escala?: number;
  /** Un tope de alto, en puntos: el 0,8 del cuerpo de la letra de un nombre. Una función se mira cada vez que se mide. */
  tope?: number | (() => number);
  /**
   * Lo que tiene detrás, si no es el de la tabla: el papel o la tarjeta del tema en las pantallas que lo siguen. Una función
   * se mira cada vez que se mide, y la pieza se vuelve a medir sola cuando cambia el tema.
   */
  superficie?: string | (() => string);
  /** Hecho con Tinkazo al lado, en dos renglones. Sin él donde ya dice Tinkazo. */
  hecho?: boolean;
  /** Una clase más para el contenedor. */
  clase?: string;
  /**
   * Si el logo no se puede abrir (un archivo que este navegador ya no decodifica): la pieza se quita sola y avisa, para que
   * quien la puso saque también lo que armó alrededor (la marca de la tarjeta, Hecho con suelto, la banda del show).
   */
  alFallar?: () => void;
}

/**
 * La escala de la ventana contra la pantalla de referencia de un lugar. La lista y la espera en grande no bajan de 0,4: en
 * un celular, achicadas desde 1920, la letra de un logo apaisado quedaba de cuatro puntos.
 */
export const escalaDe = (lugar: NombreDeLugar): number => {
  const [w, h] = LUGARES[lugar].ref, k = Math.min(innerWidth / w, innerHeight / h);
  return lugar === "lista" || lugar === "espera" ? Math.max(0.4, k) : k;
};

/**
 * Crea la pieza. Sale vacía y se llena cuando el logo está decodificado. Si no se puede abrir, se quita sola y avisa con
 * `alFallar`: nunca queda un hueco ni un error. `alAbrir` avisa cuando quedó lista (la vista en grande vuelve a medir).
 * `medir()` la vuelve a medir si cambió la pantalla.
 */
export function crearPieza(logo: Logo, op: OpcionesPieza, alAbrir?: () => void): HTMLElement & { medir?: () => void } {
  const pieza: HTMLElement & { medir?: () => void } = document.createElement("span");
  pieza.className = `logo-pieza${op.clase ? ` ${op.clase}` : ""}`;
  pieza.dataset.logoPieza = op.lugar;
  const placa = document.createElement("span");
  placa.className = "logo-placa";
  pieza.append(placa);
  let hecho: HTMLElement | null = null;
  if (op.hecho) {
    hecho = document.createElement("span");
    hecho.className = "logo-hecho";
    // Dos renglones: Hecho con, chico, y la marca. El lector lee la frase entera.
    const a = document.createElement("small");
    a.dataset.i = "logoHechoCon";
    a.textContent = t("logoHechoCon");
    const b = document.createElement("b");
    b.className = "logo-firma";
    b.textContent = "Tinkazo";
    hecho.append(a, " ", b);
    pieza.append(hecho);
  }
  void logoALienzo(logo).then((fuente) => {
    if (!fuente) {
      pieza.remove();
      op.alFallar?.();
      return;
    }
    const c = document.createElement("canvas");
    c.setAttribute("role", "img");
    c.dataset.iAria = "logoAlt";
    c.setAttribute("aria-label", t("logoAlt"));
    placa.append(c);
    const L = LUGARES[op.lugar];
    pieza.medir = (): void => {
      const k = op.escala ?? escalaDe(op.lugar);
      const tope = typeof op.tope === "function" ? op.tope() : (op.tope ?? Infinity);
      const sup = typeof op.superficie === "function" ? op.superficie() : (op.superficie ?? L.superficie);
      const pose = posar(fuente, sup, { alto: Math.min(L.alto * k, tope || Infinity), ancho: L.ancho * k });
      pintarPose(c, fuente, pose);
      placa.style.width = `${pose.w}px`;
      placa.style.height = `${pose.h}px`;
      c.style.left = `${-pose.ox}px`;
      c.style.top = `${-pose.oy}px`;
      // Si la placa se mide por la tinta, lo que sobra de ella ocupa su lugar: nunca se sale de la pantalla ni pisa lo de al lado.
      placa.style.margin = pose.ox || pose.oy ? `${pose.oy}px ${pose.pw - pose.w - pose.ox}px ${pose.ph - pose.h - pose.oy}px ${pose.ox}px` : "";
      placa.classList.toggle("suelto", !pose.placa && !pose.apoyo);
      placa.classList.toggle("borde", pose.borde);
      placa.classList.toggle("en-escena", L.superficie === "escena");
      // La firma siempre con menos superficie que el logo: su letra sale del alto de lo que se ve. Entre los dos, un aire fijo
      // de 0,45 del alto del logo: Hecho con nunca queda pegado a la placa.
      if (hecho) {
        hecho.style.fontSize = `${Math.max(14, Math.round(pose.h * 0.3))}px`;
        pieza.style.setProperty("--aire", `${Math.max(10, Math.round(pose.h * 0.45))}px`);
      }
    };
    pieza.medir();
    // Lo que tiene detrás sigue al tema: al cambiarlo, el apoyo se decide otra vez. Una pieza que ya salió de la página deja de oír.
    if (typeof op.superficie === "function") alCambiarTema(() => (pieza.isConnected ? (pieza.medir?.(), true) : false));
    pieza.dataset.listo = "1";
    alAbrir?.();
  });
  return pieza;
}
