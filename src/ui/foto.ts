import type { ColorDeCampana } from "../campana/modelo";
import { cargaOpcional } from "../carga-opcional";
import { marcarQr } from "../contar";
import { abrirLogoDeEmpresa, type LogoDeEmpresa } from "../foto/logo-de-empresa";
import { colorDeLaMarca } from "../foto/marca";
import { type Figurantes, type Imagenes, lienzoDe, pngDe, type TelaDeLaFoto } from "../foto/pintar";
import type { Medidor, Plan } from "../foto/medir";
import { type Foto, LADO_DEL_QR, planCuadrada, planVertical } from "../foto/resultado";
import type { Lang } from "../idioma";
import { logoALienzo, type Logo } from "../logo";
import { qrLienzo } from "./qr";

/**
 * Las fotos para compartir un resultado. Qué dicen y cómo se ven lo arma `src/foto/resultado.ts`. Acá se abre el logo, se arma
 * el QR y se elige qué foto sale de cada botón:
 *
 * - `fotoParaMandar`: la cuadrada que viaja con el mensaje de un orden de turnos. Es la única que lleva el QR con el enlace, porque el
 *   mensaje ya lo trae. La de un sorteo no viaja: dice quién ganó.
 * - `fotoParaBajar`: la misma, sin QR. Termina en una red o en una cartelera, donde la ve cualquiera, y el enlace abre la lista.
 * - `fotoParaHistoria`: la vertical, sin QR por lo mismo.
 *
 * Las dos últimas no reciben el enlace: no hay manera de que lo lleven.
 *
 * Se dibujan en el navegador y no mandan nada a ningún lado. No importa `i18n.ts`: la usa la página de verificación, y los textos
 * llegan ya traducidos.
 */

/** La empresa que sortea, tal como la guarda su campaña. */
export interface Empresa {
  nombre: string;
  color: ColorDeCampana | null;
  logo: LogoDeEmpresa | null;
}

/** Lo que dice la foto, con las imágenes todavía sin abrir. */
export interface DatosDeFoto extends Omit<Foto, "empresa" | "logo"> {
  empresa?: Empresa;
  /** El logo de una comunidad (`logo.ts`). En el sorteo de una empresa va el de ella. */
  logo?: Logo;
  /** En qué idioma está escrito el premio: de ahí sale su dibujo. */
  idioma: Lang;
}

/** Lo que se esperan los personajes. Con mala señal la foto no se frena por ellos: sale con la llama en el lugar de quien ganó. */
const PLAZO_DE_LOS_PERSONAJES = 4_000;
/** Lo que se espera la pancarta: es un adorno, y con un pedido colgado la foto sale con el logo en su lugar. */
const PLAZO_DE_LA_PANCARTA = 4_000;
/** Lo que se espera la placa del logo: sin ella uno oscuro no se ve sobre la foto, que es de noche. Solo la corta un pedido que ya no va a llegar. */
const PLAZO_DE_LA_PLACA = 20_000;
const aTiempo = <T>(baja: Promise<T>, plazo: number): Promise<T | undefined> => Promise.race([baja, new Promise<undefined>((r) => setTimeout(r, plazo, undefined))]);
/**
 * Lo que se esperan las imágenes de los premios, con los personajes ya acá: Mandar está apagado mientras tanto. La que no llegó sale con
 * su silueta. Y nunca más que lo que quede del plazo de los personajes: con mala señal nadie espera las dos cosas.
 */
const PLAZO_DE_LOS_PREMIOS = 800;
let bajando: Promise<typeof import("../foto/figurantes") | undefined> | null = null;

/** Los personajes y los premios dibujados. Bajan recién al compartir, una sola vez. Si no llegan, la próxima foto los vuelve a pedir. */
export async function traerFigurantes(idioma: Lang, plazo?: number): Promise<Figurantes | null> {
  bajando ??= cargaOpcional(import("../foto/figurantes")).then((m) => {
    if (!m) bajando = null;
    return m;
  });
  const m = await Promise.race([bajando, new Promise<undefined>((r) => setTimeout(r, PLAZO_DE_LOS_PERSONAJES, undefined))]);
  return m?.crearFigurantes(idioma, plazo) ?? null;
}

/**
 * El logo de una comunidad con su placa, si le hace falta. Lo que mira el logo baja recién con uno: la página de comprobar, que abren
 * todos a la vez con el QR, no lo trae. Si no baja, el logo va como llegó y la foto sale igual.
 */
const conSuPlaca = async (logo: HTMLCanvasElement): Promise<HTMLCanvasElement> => (await aTiempo(cargaOpcional(import("../foto/logo-de-comunidad")), PLAZO_DE_LA_PLACA))?.conSuApoyo(logo) ?? logo;

/**
 * La pancarta con el logo, para ponerla atrás de quienes ganaron, como en la pantalla. Baja recién con uno. Si no baja a tiempo, o si el archivo no trae
 * nada que se vea, el logo queda en su lugar de siempre. `de`, el logo que se abrió, para que vaya el mismo dibujo que en la pantalla.
 */
async function telaDe(logo: HTMLCanvasElement | ImageBitmap | null, de?: { readonly t: string; readonly b: string }): Promise<TelaDeLaFoto | null> {
  if (!logo) return null;
  try {
    const suyo = "getContext" in logo ? logo : enLienzo(logo);
    const tela = suyo && (await aTiempo(cargaOpcional(import("../foto/pancarta")).then((m) => m?.telaDeLaFoto(suyo, de as Logo | undefined)), PLAZO_DE_LA_PANCARTA));
    // Lo que mide se lee acá: si falla, falla adentro.
    return tela ? { ...tela } : null;
  } catch {
    return null;
  }
}
/** Pinta la foto. Si con la pancarta falla algo, se pinta de nuevo sin ella, con el logo en su lugar de siempre: la foto sale igual. */
async function conTelaOSinElla(plan: (medir: Medidor, foto: Foto) => Plan, foto: Foto, imagenes: Imagenes): Promise<HTMLCanvasElement> {
  if (imagenes.tela) {
    try {
      return await lienzoDe((medir) => plan(medir, foto), imagenes);
    } catch (err) {
      console.warn("[foto] va sin la pancarta", err);
    }
  }
  const { tela: _tela, ...sinElla } = foto;
  return lienzoDe((medir) => plan(medir, sinElla), { ...imagenes, tela: null });
}
/** Lo que la foto necesita saber de ella. `alto`, el del dibujo que va en el lugar de siempre, con su placa si la lleva. */
const medidaDe = (tela: TelaDeLaFoto | null, alto: number): Pick<Foto, "tela"> => (tela ? { tela: { ancho: tela.ancho, logo: tela.logo, enSuLugar: tela.tinta / Math.max(1, alto) } } : {});
/** El logo de una empresa en un lienzo: la pancarta mira sus puntos. */
function enLienzo(imagen: ImageBitmap): HTMLCanvasElement | null {
  const l = document.createElement("canvas"), c = ((l.width = imagen.width), (l.height = imagen.height), l.getContext("2d"));
  c?.drawImage(imagen, 0, 0);
  return c ? l : null;
}

/** Abre el logo que toque y deja la foto lista para medir. Un logo que no abre nunca frena la foto. `cerrar` suelta la memoria del logo. */
async function abrir(d: DatosDeFoto): Promise<{ foto: Foto; logo: CanvasImageSource | null; tela: TelaDeLaFoto | null; cerrar: () => void }> {
  const { empresa, logo, idioma: _idioma, ...foto } = d;
  if (empresa) {
    const l = await abrirLogoDeEmpresa(empresa.logo), tela = await telaDe(l?.imagen ?? null, empresa.logo ? { t: empresa.logo.tipo, b: empresa.logo.datos } : undefined);
    return { tela, foto: { ...foto, ...medidaDe(tela, l?.imagen.height ?? 1), empresa: { nombre: empresa.nombre, color: colorDeLaMarca(empresa.color), ...(l ? { logo: l.medidas } : {}) } }, logo: l?.imagen ?? null, cerrar: () => l?.imagen.close() };
  }
  const abierto = logo ? await logoALienzo(logo).catch(() => null) : null;
  // Las dos a la vez: con mala señal nadie espera un plazo detrás del otro.
  const [l, tela] = await Promise.all([abierto && conSuPlaca(abierto), telaDe(abierto, logo)]);
  return { tela, foto: { ...foto, ...medidaDe(tela, l?.height ?? 1), ...(l ? { logo: l.width / l.height } : {}) }, logo: l, cerrar: () => undefined };
}

/** Todos los premios que pueden salir dibujados en la foto. */
const losPremios = ({ premio, filas }: Pick<Foto, "premio" | "filas">): string[] =>
  [premio, ...filas.flatMap((f) => [f.premio, f.icono, ...(f.quienes ?? []).map((q) => q.premio)])].filter((p): p is string => !!p?.trim());

/** Quien dibuja lo de esta foto, con las imágenes de sus premios si llegaron a tiempo. Pedirlo antes de la foto adelanta la espera. */
export async function traerDibujos(d: DatosDeFoto, plazo?: number): Promise<Figurantes | null> {
  const desde = performance.now(), figurantes = await traerFigurantes(d.idioma, plazo);
  const queda = Math.min(PLAZO_DE_LOS_PREMIOS, PLAZO_DE_LOS_PERSONAJES - (performance.now() - desde));
  await Promise.race([figurantes?.premios?.(losPremios(d)), new Promise((r) => setTimeout(r, Math.max(0, queda)))]);
  return figurantes;
}

/** Quien dibujó la primera foto de cada una: si no le faltó ningún premio, a las demás tampoco. */
const primeros = new WeakMap<DatosDeFoto, Figurantes>();

/** Lo que se espera a los demás desde que llegó el primero: uno que no llega nunca no puede dejar en silueta a los que sí llegaron. */
const PLAZO_DE_LOS_DEMAS = 20_000;
/** Llegó alguno, y los demás llegaron o tuvieron su rato. */
export async function cuandoAlcance(tarde: readonly Promise<unknown>[]): Promise<void> {
  await Promise.race(tarde);
  await Promise.race([Promise.all(tarde), new Promise((r) => setTimeout(r, PLAZO_DE_LOS_DEMAS))]);
}
/** Cuando llegan los premios que salieron en silueta en la foto. Dice si había alguno: si no, la foto ya está completa. */
export async function premiosTarde(d: DatosDeFoto, lugar: Node): Promise<boolean> {
  const tarde = primeros.get(d)?.tarde?.(lugar) ?? [];
  if (tarde.length) await cuandoAlcance(tarde);
  return tarde.length > 0;
}

/** La foto pintada, y el logo cerrado en cuanto ya no hace falta, también si algo falla. */
async function pintada(d: DatosDeFoto, plan: (medir: Medidor, foto: Foto) => Plan, qr: Imagenes["qr"] = null): Promise<HTMLCanvasElement> {
  const figurantes = await traerDibujos(d);
  if (figurantes && !primeros.has(d)) primeros.set(d, figurantes);
  const { foto, logo, tela, cerrar } = await abrir(d);
  try {
    return await conTelaOSinElla(plan, foto, { logo, tela, qr, figurantes });
  } finally {
    cerrar();
  }
}

/**
 * Lo mínimo que puede medir un cuadrito del QR, en píxeles. Medido con la foto achicada a 800 px y recomprimida en JPEG al 60 %,
 * lo que hace un chat: con 5 px se leyeron 23 de 23 enlaces, con 4 px, 60 de 61.
 */
export const CUADRITO_MINIMO = 5;

/** El QR para la foto, o null si el enlace es tan largo que no se leería: ahí va sin QR, y el mensaje trae el enlace igual. */
async function qrDe(enlace: string): Promise<Imagenes["qr"]> {
  if (!enlace) return null;
  // Con la marca del QR (`o=qr`, src/contar.ts), y sin ella si así no entra.
  for (const texto of new Set([marcarQr(enlace), enlace])) {
    const q = await qrLienzo(texto, LADO_DEL_QR, 1, { nivel: "M", margen: 3 }).catch(() => null);
    if (q && q.modulo >= CUADRITO_MINIMO && q.lado <= LADO_DEL_QR) return { lienzo: q.canvas, lado: q.lado };
  }
  return null;
}

/** La foto para el chat, con el QR del enlace que va en el mensaje. Sin enlace, o con uno que no se leería, sin QR. */
export function fotoParaMandar(d: DatosDeFoto, enlace: string): Promise<Blob | null> {
  return pngDe(async () => {
    const qr = await qrDe(enlace);
    return pintada(d, (medir, foto) => planCuadrada(medir, foto, !!qr), qr);
  });
}

/** La misma foto para bajar: sin QR. */
export function fotoParaBajar(d: DatosDeFoto): Promise<Blob | null> {
  return pngDe(() => pintada(d, (medir, foto) => planCuadrada(medir, foto, false)));
}

/**
 * Las dos fotos en un lienzo, con un logo que todavía se está editando: la muestra de la ventana Tu logo (`logo-escenas.ts`). La
 * cuadrada lleva el QR de `enlace`, si se le pasa uno.
 */
export async function fotosDeMuestra(d: DatosDeFoto, logo: HTMLCanvasElement, enlace: string): Promise<{ cuadrada: HTMLCanvasElement; vertical: HTMLCanvasElement }> {
  const { empresa: _empresa, logo: _logo, idioma: _idioma, ...resto } = d;
  // Nadie está por mandarla: se espera a que los muñecos estén, para no mostrar un cartel que después es otro.
  const figurantes = await traerDibujos(d, 8_000);
  const suyo = await conSuPlaca(logo), tela = await telaDe(logo);
  const foto: Foto = { ...resto, ...medidaDe(tela, suyo.height), logo: suyo.width / Math.max(1, suyo.height) };
  const qr = await qrDe(enlace);
  return {
    cuadrada: await conTelaOSinElla((medir, f) => planCuadrada(medir, f, !!qr), foto, { logo: suyo, tela, qr, figurantes }),
    vertical: await conTelaOSinElla(planVertical, foto, { logo: suyo, tela, figurantes }),
  };
}

/** La vertical para historias y estados: sin QR. */
export function fotoParaHistoria(d: DatosDeFoto): Promise<Blob | null> {
  return pngDe(() => pintada(d, planVertical));
}
