import type { ColorDeCampana } from "../campana/modelo";
import { marcarQr } from "../contar";
import { abrirLogoDeEmpresa, type LogoDeEmpresa } from "../foto/logo-de-empresa";
import { colorDeLaMarca } from "../foto/marca";
import { type Imagenes, lienzoDe, pngDe } from "../foto/pintar";
import { type Foto, LADO_DEL_QR, planCuadrada, planVertical } from "../foto/resultado";
import { logoALienzo, type Logo } from "../logo";
import { qrLienzo } from "./qr";

/**
 * Las fotos para compartir un resultado. Qué dicen y cómo se ven lo arma `src/foto/resultado.ts`. Acá se abre el logo, se arma
 * el QR y se elige qué foto sale de cada botón:
 *
 * - `fotoParaMandar`: la cuadrada que viaja con el mensaje. Es la única que lleva el QR con el enlace, porque el mensaje ya lo trae.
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
}

/** Abre el logo que toque y deja la foto lista para medir. Un logo que no abre nunca frena la foto. */
async function abrir(d: DatosDeFoto): Promise<{ foto: Foto; logo: CanvasImageSource | null }> {
  const { empresa, logo, ...foto } = d;
  if (empresa) {
    const l = await abrirLogoDeEmpresa(empresa.logo);
    return { foto: { ...foto, empresa: { nombre: empresa.nombre, color: colorDeLaMarca(empresa.color), ...(l ? { logo: l.medidas } : {}) } }, logo: l?.imagen ?? null };
  }
  const l = logo ? await logoALienzo(logo).catch(() => null) : null;
  return { foto: { ...foto, ...(l ? { logo: l.width / l.height } : {}) }, logo: l };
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
    const [{ foto, logo }, qr] = await Promise.all([abrir(d), qrDe(enlace)]);
    return lienzoDe((medir) => planCuadrada(medir, foto, !!qr), { logo, qr });
  });
}

/** La misma foto para bajar: sin QR. */
export function fotoParaBajar(d: DatosDeFoto): Promise<Blob | null> {
  return pngDe(async () => {
    const { foto, logo } = await abrir(d);
    return lienzoDe((medir) => planCuadrada(medir, foto, false), { logo });
  });
}

/** La vertical para historias y estados: sin QR. */
export function fotoParaHistoria(d: DatosDeFoto): Promise<Blob | null> {
  return pngDe(async () => {
    const { foto, logo } = await abrir(d);
    return lienzoDe((medir) => planVertical(medir, foto), { logo });
  });
}
