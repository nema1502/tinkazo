import { getLang } from "../i18n";

/** Lo que dice Mis sorteos de la dirección de un evento (#854), en los dos idiomas. Baja con Mis sorteos, y no con cada página. */
export const TEXTOS_DE_SU_DIRECCION = {
  es: { dejaDeAbrir: "{dir} deja de abrir.", seVe: "Lo que sumes se va a ver en {dir}.", alSumar: "se va a ver en {dir}" },
  en: { dejaDeAbrir: "{dir} stops opening.", seVe: "What you add will show at {dir}.", alSumar: "it will show at {dir}" },
} as const;

/** Una de esas frases, con la dirección entera adentro. */
export const deSuDireccion = (clave: keyof (typeof TEXTOS_DE_SU_DIRECCION)["es"], dir: string): string =>
  TEXTOS_DE_SU_DIRECCION[getLang()][clave].replace("{dir}", () => `${location.host}/${dir}`);
