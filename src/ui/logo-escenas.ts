import { avatar } from "../avatar";
import { esc } from "../dom";
import { getLang, textos } from "../idioma";
import { mirarLogo, versionDe, type Visto } from "../logo-apoyo";
import { LOGO_EN_TARJETA, LUGARES, OSCURO_SALA, PISO_EN_TARJETA, optico, type NombreDeLugar } from "../logo-lugares";
import { pintarPose, posar, type Pose } from "./logo-pieza";
import { qrDataUrl } from "./qr";
import { tx } from "./logo-ventana-textos";

/**
 * Las escenas de la muestra de la ventana Tu logo: las pantallas de Tinkazo donde sale el logo, a su tamaño de verdad y
 * achicadas enteras para que entren en su caja. Nunca se recortan y nunca se arma otra composición para el celular: lo
 * que sobra a los costados es el tono de la ventana.
 *
 * Son las mismas pantallas que arma el sitio, con datos de ejemplo y nombres inventados, y con las mismas clases: la
 * espera (`espera.ts`) y el show en la pantalla grande, el resultado en grande (`pantalla.ts`, la tarjeta amarilla con el
 * logo en su renglón), la foto que se comparte (la de verdad, dibujada por `foto.ts`, en el chat y en una historia) y el
 * celular de quien mira (la página de comprobar, que es lo que abre el QR). Solo lugares que ya salen: la muestra nunca
 * promete un lugar que el producto no cumple. El logo de cada una se dibuja con la misma pieza
 * (`posar` de `logo-pieza.ts`) y con la misma tabla de lugares. `logo-escenas.test.ts` compara la estructura de cada
 * escena con la de su pantalla. Todo texto entra escapado o por `textContent`, nunca como marcado. Las escenas son
 * dibujos: el lector de pantalla no las lee.
 */

export type Escena = "pantalla" | "gana" | "foto" | "celular";
export const ESCENAS: readonly Escena[] = ["pantalla", "gana", "foto", "celular"];

/** La pantalla grande se dibuja a 0,75 de 1920 x 1080: el logo del show mide lo de una sala de verdad. */
const SALA = 0.75;
const BANDA = Math.round((LUGARES.show.banda ?? 82) * SALA);
/** La captura de la carrera del selector (900 x 506), debajo de la banda de arriba que el juego nunca pisa con un nombre. */
export const FOTO_SHOW = { src: "/juegos/race.webp", w: 900, h: 506 };
const GENTE = ["Ana Rojas", "Beto Mamani", "Nora Flores", "Diego Cruz", "Elena Nina", "Fermín Poma", "Gabriela Soto", "Hugo Apaza", "Inés Arce", "Julián Rocha", "Karen Salazar", "Luis Calle", "Marta Paredes", "Néstor Ortiz", "Olga Huanca", "Pablo Ríos"];
/** Quien gana en la muestra: dos nombres y dos apellidos, completo, como sale cuando gana. */
export const GANA = ["Valeria Sofía", "Torrez Arce"] as const;

/** El hueco del logo. `escala` lleva el lugar de su pantalla de referencia a la escala de la escena. */
const lg = (lugar: NombreDeLugar, escala = 1, tope = 0): string =>
  `<span class="lg" data-lugar="${lugar}" data-escala="${escala}"${tope ? ` data-tope="${Math.round(tope)}"` : ""}></span>`;
/** La llama de Tinkazo, la de la firma sola de `logo-sorteo.ts`. */
const LLAMA =
  '<i class="llama"><svg viewBox="-1 -3 24 28"><rect x="2" y="11" width="16" height="7"/><rect x="15" y="3" width="4" height="10"/>' +
  '<rect x="14" y="0" width="8" height="4"/><rect x="20" y="-2" width="2" height="3"/><rect x="3" y="18" width="2.5" height="6"/>' +
  '<rect x="8" y="18" width="2.5" height="6"/><rect x="12.5" y="18" width="2.5" height="6"/><rect x="16" y="18" width="2.5" height="6"/>' +
  '<rect x="0" y="9" width="3" height="4"/></svg></i>';
/** Hecho con Tinkazo, en dos renglones, al lado del logo. Su letra la pone `poner`, con el alto del logo. Sola, con la llama. */
const firma = (sola = false): string =>
  `<span class="firma${sola ? " sola" : ""}">${sola ? LLAMA : ""}<small>${esc(tx("eHecho"))}</small> <b>Tinkazo</b></span>`;
const qr = (px: number): string => `<span class="qr" style="width:${px}px;height:${px}px"><img alt=""></span>`;
/** Los textos de las pantallas de verdad, del diccionario de la página: la muestra dice lo mismo que ellas. */
const t = (k: "pantallaQr" | "espMomento" | "cortinaSe" | "winsPrize" | "evOk"): string => {
  const v = textos()[k];
  return typeof v === "string" ? v : "";
};
const pie = (n: number): string => {
  const f = textos().espPie;
  return typeof f === "function" ? String((f as (n: number) => string)(n)) : String(n);
};
const nombreGana = (): string => `${esc(GANA[0])}<br>${esc(GANA[1])}`;

/* ---------- 1. La pantalla grande: abre con la espera y sigue con el show ---------- */
/** La banda de arriba del show con el logo, en puntos de la escena: lo que enseña de cerca Ver en grande en un celular. */
export const BANDA_DEL_SHOW = { w: 260, h: BANDA - 1 };
function pantalla(): [number, number, string] {
  const W = 1440, H = 810;
  const cinta = (desde: number): string =>
    GENTE.slice(desde, desde + 7).map((n) => `<span><img src="${avatar(n, 40)}" alt="">${esc(n)}</span>`).join("");
  const esquina = (escala: number): string =>
    `<div class="esquina" style="left:14px;top:8px;height:${(LUGARES.show.alto * SALA).toFixed(1)}px">${lg("show", escala)}${firma()}</div>`;
  return [W, H,
    `<div class="show"><img class="fondo" src="${FOTO_SHOW.src}" alt="" style="width:${W}px;left:0;top:${BANDA}px">` +
    `<span class="chapa" style="right:14px;top:12px;font-size:18px">${esc(tx("eSaltar"))}</span>` +
    `<span class="relator" style="bottom:20px;font-size:30px">${esc(tx("eRelator"))}</span></div>` +
    // La espera, como la arma espera.ts: arriba a la izquierda el logo y Hecho con Tinkazo solos, y a la derecha el juego.
    `<div class="espera"><div class="arriba" style="left:16px;top:16px">${lg("espera", SALA)}${firma()}</div>` +
    `<span class="chapa juego" style="right:16px;top:28px;font-size:20px">${esc(tx("eJuego"))}</span>` +
    `<p class="espera-premio" style="top:250px;font-size:40px">${esc(t("cortinaSe"))} <b>${esc(tx("ePremio"))}</b></p>` +
    `<p class="espera-reloj" style="top:316px;font-size:104px">${esc(t("espMomento"))}</p>` +
    `<div class="espera-nombres" style="top:470px"><div class="espera-cinta">${cinta(0)}</div><div class="espera-cinta">${cinta(7)}</div></div>` +
    `<p class="espera-pie" style="top:640px;font-size:24px">${esc(pie(18))}</p></div>` +
    esquina(SALA),
  ];
}

/* ---------- 2. Quien gana: el resultado en grande de pantalla.ts, en 1920 x 1080 ---------- */
function gana(): [number, number, string] {
  const letra = 132;
  return [1920, 1080,
    `<div class="sala-f"></div><div class="arriba" style="left:48px;top:36px">${firma(true)}</div>` +
    `<span class="boton" style="right:48px;top:36px">${esc(tx("cerrar"))}</span>` +
    `<div class="pantalla-ganadores" style="left:48px;top:200px;width:1150px;--letra:${letra}px">` +
    `<div class="pantalla-ganador"><img src="${avatar(GANA.join(" "), 160)}" alt="">` +
    `<div><div class="pantalla-marca">${lg("gano", 1, Math.max(PISO_EN_TARJETA, letra * LOGO_EN_TARJETA))}</div>` +
    `<p class="pantalla-nombre">${nombreGana()}</p><p class="pantalla-premio">${esc(t("winsPrize"))} ${esc(tx("ePremio"))}</p></div></div></div>` +
    `<aside class="pantalla-qr" style="right:64px;top:190px;width:560px">${qr(500)}<p>${esc(t("pantallaQr"))}</p><p class="mono">tinkazo.app</p></aside>`,
  ];
}

/* ---------- 3. La foto que se comparte: la de verdad, en el chat y en una historia ---------- */
/** La foto mide 1080 x 1350. En la escena va a 0,5 en el chat y a todo el ancho de una historia de 9 a 16. */
const FOTO = { w: 1080, h: 1350, chat: 0.5, historia: 440 / 1080 };
/** Dónde dibuja foto.ts el logo, en puntos de la foto: arriba a la izquierda, en el lugar de la marca, 124 de alto y hasta 300 de ancho. */
export const LOGO_EN_FOTO = { x: 84, y: 34, w: 300, h: 124 };
function foto(): [number, number, string] {
  const fw = FOTO.w * FOTO.chat, fh = FOTO.h * FOTO.chat, hw = FOTO.w * FOTO.historia, hh = FOTO.h * FOTO.historia;
  const hueco = (k: number): string =>
    `<span class="lg-foto" style="left:${LOGO_EN_FOTO.x * k}px;top:${LOGO_EN_FOTO.y * k}px">${lg("foto", k)}</span>`;
  return [1600, 900,
    `<div class="fondo-chat"></div>` +
    `<div class="chat" style="left:150px;top:60px;width:${fw + 24}px">` +
    `<div class="foto-caja" style="width:${fw}px;height:${fh}px"><canvas class="foto-c" data-k="${FOTO.chat}"></canvas>${hueco(FOTO.chat)}</div>` +
    `<p><span>${esc(tx("eGano"))} ${esc(GANA.join(" "))}</span><small>19:43</small></p></div>` +
    // La historia: la foto a todo el ancho, y arriba y abajo el mismo fondo de la foto, como lo arma la aplicación.
    `<div class="historia" style="left:900px;top:40px;width:460px;height:818px">` +
    `<div class="foto-caja" style="left:0;top:${(798 - hh) / 2}px;width:${hw}px;height:${hh}px"><canvas class="foto-c" data-k="${FOTO.historia}"></canvas>${hueco(FOTO.historia)}</div></div>`,
  ];
}

/* ---------- 4. El celular de quien mira: la página de comprobar, que es lo que abre el QR ---------- */
/**
 * Solo lo que ya sale: la página de comprobar lleva el logo debajo del veredicto. El show y Ganó en la página de quien
 * mira todavía no lo llevan, y la muestra no los enseña.
 */
function celular(): [number, number, string] {
  return [560, 900,
    `<div class="tel t-comp" style="left:85px;top:28px">` +
    `<p class="marca-tk" style="left:20px;top:22px">TINKA<span>ZO</span></p>` +
    `<p class="veredicto" style="left:14px;top:76px;width:338px"><i>${'<svg viewBox="0 0 24 24"><path d="M5 12.5l4.7 4.7L19 7.5"/></svg>'}</i>${esc(t("evOk"))}</p>` +
    `<div class="pantalla-ganador" style="left:14px;top:160px;width:338px;font-size:34px"><div><p class="kicker">${esc(tx("eGano"))}</p><p class="pantalla-nombre">${nombreGana()}</p></div></div>` +
    `<div class="logo-franja" style="left:14px;top:368px;width:338px">${lg("comprobar", 1)}${firma()}</div></div>`,
  ];
}

const HACER: Record<Escena, () => [number, number, string]> = { pantalla, gana, foto, celular };
/** El lugar que manda en cada escena: el que se mide para saber si el logo se ve en la vista grande. */
export const PRINCIPAL: Record<Escena, NombreDeLugar> = { pantalla: "show", gana: "gano", foto: "foto", celular: "comprobar" };
/** El marcado de una escena: lo usan `armar` y la prueba que lo compara con su pantalla. */
export const marcado = (cual: Escena): [number, number, string] => HACER[cual]();

/** Una caja con su escena adentro, y cómo se achica. */
export interface CajaDeEscena extends HTMLElement {
  _k?: number;
  _w?: number;
  _h?: number;
  _visto?: Visto | null;
  _medir?: () => void;
  _fuente?: HTMLCanvasElement | null;
  /** La versión del dibujo de `_fuente` con que se pintó la foto. */
  _fv?: number;
  /** La escala, con los puntos del equipo, con que se pintó la foto: si la caja cambia de tamaño, se pinta otra vez. */
  _fk?: number;
}

let qrDeEjemplo: Promise<string | null> | null = null;
/**
 * Arma una escena adentro de `caja`, achicada entera para que entre en la caja: nunca se corta un nombre. Con `banda`, la
 * caja muestra de cerca solo la banda de arriba del show, la del logo, donde el juego nunca pone un nombre.
 */
export function armar(caja: CajaDeEscena, cual: Escena, banda = false): void {
  const [w, h, html] = HACER[cual]();
  caja.innerHTML = `<div class="tablero ${cual}" aria-hidden="true" data-pieza="${cual}" style="width:${w}px;height:${h}px">${html}</div>`;
  const tb = caja.firstElementChild as HTMLElement;
  caja._visto = null;
  caja._fuente = undefined;
  caja._w = w;
  caja._h = h;
  caja._medir = (): void => {
    if (banda) {
      const k = caja.clientWidth / BANDA_DEL_SHOW.w;
      tb.style.transform = `scale(${k})`;
      caja._k = k;
      return;
    }
    const cw = caja.clientWidth, ch = caja.clientHeight || (cw * h) / w, k = Math.min(cw / w, ch / h);
    tb.style.transform = `translate(${(cw - w * k) / 2}px, ${(ch - h * k) / 2}px) scale(${k})`;
    caja._k = k;
  };
  caja._medir();
  // El QR de ejemplo lleva al sitio. Se dibuja una vez y se reusa en todas las escenas.
  qrDeEjemplo ??= qrDataUrl("https://tinkazo.app");
  void qrDeEjemplo.then((u) => {
    if (u) for (const im of caja.querySelectorAll<HTMLImageElement>(".qr img")) im.src = u;
  });
}

/** El color del fondo de las pantallas en grande: el papel del tema. */
const papel = (): string => getComputedStyle(document.documentElement).getPropertyValue("--paper").trim() || "#fff6e9";
/** Lo que tiene detrás cada lugar en la escena: el amarillo y la escena son fijos, la sala sigue al tema, la tarjeta es blanca. */
const fondoDe = (l: NombreDeLugar): string => {
  const s = LUGARES[l].superficie;
  return s === OSCURO_SALA ? papel() : s;
};

/** Lo que llega a la escena: el lienzo ya aplanado y si la mano se está moviendo. */
export interface Dato {
  fuente: HTMLCanvasElement;
  vivo: boolean;
}

/**
 * Pone el logo (o el lugar que lo espera) en cada hueco de la escena. Lo que se sabe del archivo se mira una vez por
 * archivo. Mientras la mano se mueve (`vivo`) se usa lo último que se miró: mirarlo en cada cuadro trababa el arrastre.
 */
export function poner(caja: CajaDeEscena, dato: Dato | null): void {
  if (dato && !(dato.vivo && caja._visto)) caja._visto = mirarLogo(dato.fuente);
  const dpr = Math.min(3, devicePixelRatio || 1);
  const conFoto = !!caja.querySelector(".foto-c");
  for (const e of caja.querySelectorAll<HTMLElement>(".lg")) {
    const nombre = e.dataset.lugar as NombreDeLugar, f = Number(e.dataset.escala) || 1, L0 = LUGARES[nombre];
    const L = { ancho: L0.ancho * f, alto: Math.min(L0.alto * f, Number(e.dataset.tope) || Infinity) };
    const fir = e.nextElementSibling instanceof HTMLElement && e.nextElementSibling.classList.contains("firma") ? e.nextElementSibling : null;
    // En la foto el logo lo dibuja foto.ts: el hueco queda solo mientras no hay logo.
    if (conFoto && nombre === "foto") {
      e.className = "lg hueco";
      e.hidden = !!dato;
      const m = optico(L, 1.74);
      Object.assign(e.style, { width: `${m.w}px`, height: `${m.h}px`, borderRadius: `${Math.min(m.w, m.h) * 0.12}px` });
      e.innerHTML = HUECO;
      continue;
    }
    if (!dato || !caja._visto) {
      const m = optico(L, 1.74);
      e.className = "lg hueco";
      Object.assign(e.style, { width: `${m.w}px`, height: `${m.h}px`, borderRadius: `${Math.min(m.w, m.h) * 0.12}px` });
      e.innerHTML = HUECO;
      if (fir) fir.style.fontSize = `${Math.max(10, m.h * 0.28)}px`;
      continue;
    }
    const sup = fondoDe(nombre);
    const pose: Pose = posar(dato.fuente, sup, L, caja._visto);
    e.className = "lg";
    e.classList.toggle("suelto", !pose.placa && !pose.apoyo);
    e.classList.toggle("en-escena", sup === "escena");
    e.classList.toggle("borde", pose.borde);
    Object.assign(e.style, { width: `${pose.w}px`, height: `${pose.h}px`, borderRadius: "" });
    let c = e.firstElementChild;
    if (!(c instanceof HTMLCanvasElement)) {
      c = document.createElement("canvas");
      e.replaceChildren(c);
    }
    const cv = c as HTMLCanvasElement;
    // Se dibuja con los puntos que de verdad ocupa en la pantalla del equipo, no con los de la escena.
    pintarPose(cv, dato.fuente, pose, (caja._k ?? 1) * dpr);
    Object.assign(cv.style, { left: `${-pose.ox}px`, top: `${-pose.oy}px` });
    if (fir) fir.style.fontSize = `${Math.max(10, pose.h * 0.28)}px`;
  }
  if (conFoto && !dato?.vivo) void pintarFotos(caja, dato?.fuente ?? null);
  viaje(caja);
}
const HUECO = '<svg viewBox="0 0 24 24"><path d="M4 5h16v14H4zM4 16l4.5-4.5 3.5 3.5 3-3 5 5"/><circle cx="15.5" cy="9" r="1.6"/></svg>';

/**
 * La foto de verdad, dibujada por foto.ts con datos de ejemplo y el logo que se está editando. Se dibuja una vez por
 * dibujo del archivo y se reusa en el chat, en la historia y en todas las cajas que la muestran. Baja recién al mirarla.
 * Mientras se edita llega siempre el mismo lienzo, redibujado: lo guardado vale para su versión (`versionDe`), y la foto se
 * arma con una copia del momento, así nada que se dibuje después la cambia a la mitad.
 */
const FOTOS = new WeakMap<object, { v: number; p: Promise<HTMLCanvasElement | null> }>();
const SIN_LOGO = {};
function copia(c: HTMLCanvasElement): HTMLCanvasElement {
  const d = document.createElement("canvas");
  d.width = c.width;
  d.height = c.height;
  const x = d.getContext("2d");
  if (!x) return c;
  x.drawImage(c, 0, 0);
  return d;
}
export function fotoDe(fuente: HTMLCanvasElement | null): Promise<HTMLCanvasElement | null> {
  const clave = fuente ?? SIN_LOGO, v = fuente ? versionDe(fuente) : 0;
  const ya = FOTOS.get(clave);
  if (ya && ya.v === v) return ya.p;
  const logo = fuente ? copia(fuente) : null;
  const p = (async (): Promise<HTMLCanvasElement | null> => {
    try {
      const [{ dibujarFoto }, { fotoDeSorteo }] = await Promise.all([import("./foto"), import("./compartir")]);
      const lang = getLang();
      // Con un logo de mentira para que la foto lleve el Hecho con Tinkazo de verdad: el dibujo usa el lienzo que llega.
      const f = fotoDeSorteo(lang, { enlace: "", ganadores: [GANA.join(" ")], total: 25, premio: tx("ePremio"), fecha: 1797638400, ...(logo ? { logo: { t: "image/png", b: "" } } : {}) }, "https://tinkazo.app/4k7m2q9");
      return await dibujarFoto({ ...f, ...(logo ? { logoLienzo: logo } : {}) });
    } catch {
      return null;
    }
  })();
  FOTOS.set(clave, { v, p });
  return p;
}
async function pintarFotos(caja: CajaDeEscena, fuente: HTMLCanvasElement | null): Promise<void> {
  const v = fuente ? versionDe(fuente) : 0, dpr = Math.min(3, devicePixelRatio || 1), e = Math.round((caja._k ?? 1) * dpr * 1000) / 1000;
  if (caja._fuente === fuente && caja._fv === v && caja._fk === e) return;
  caja._fuente = fuente;
  caja._fv = v;
  caja._fk = e;
  const f = await fotoDe(fuente);
  if (!f || caja._fuente !== fuente || caja._fv !== v || caja._fk !== e) return;
  for (const c of caja.querySelectorAll<HTMLCanvasElement>(".foto-c")) {
    const k = Number(c.dataset.k) || 0.5, w = Math.max(1, Math.round(FOTO.w * k * e)), h = Math.max(1, Math.round(FOTO.h * k * e));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const x = c.getContext("2d");
    if (!x) continue;
    x.imageSmoothingQuality = "high";
    x.drawImage(f, 0, 0, w, h);
  }
  // La historia toma el fondo de la foto arriba y abajo: la pantalla parada queda llena, sin un negro vacío.
  const hist = caja.querySelector<HTMLElement>(".historia"), px = f.getContext("2d")?.getImageData(f.width >> 1, 24, 1, 1).data;
  if (hist && px) hist.style.background = `rgb(${px[0]}, ${px[1]}, ${px[2]})`;
}

/**
 * El viaje: en la espera el logo está grande, y cuando arranca el show viaja a su esquina. El logo del show se dibuja
 * primero encima del lugar de la espera (con la misma pieza, más grande) y después vuelve a su esquina.
 */
function viaje(caja: CajaDeEscena, vueltas = 0): void {
  const show = caja.querySelector<HTMLElement>(".tablero > .esquina .lg"), espera = caja.querySelector<HTMLElement>(".espera .lg");
  if (!show || !espera) return;
  // Sin medidas todavía (la caja recién armada): se prueba en el cuadro siguiente. Mientras tanto la espera muestra su
  // logo, porque solo se esconde cuando el viaje ya está calculado (`viaja`).
  if (!show.offsetWidth || !espera.offsetWidth) {
    caja.classList.remove("viaja");
    if (vueltas < 30) requestAnimationFrame(() => viaje(caja, vueltas + 1));
    return;
  }
  // Con los lugares sin transformar: el del show puede estar en medio del viaje.
  const en = (e: HTMLElement): [number, number] => {
    let x = 0, y = 0;
    for (let n: HTMLElement | null = e; n && !n.classList.contains("tablero"); n = n.offsetParent as HTMLElement | null) {
      x += n.offsetLeft;
      y += n.offsetTop;
    }
    return [x, y];
  };
  const [ax, ay] = en(espera), [bx, by] = en(show);
  caja.style.setProperty("--viaje", `translate(${ax - bx}px, ${ay - by}px) scale(${espera.offsetWidth / show.offsetWidth})`);
  caja.classList.add("viaja");
}
