/**
 * Abrir en el navegador en la página del celular, cuando se abrió dentro de una app (Instagram, Facebook, TikTok y parecidos), donde
 * Google no deja entrar. Es el ayudante de todo el sitio (`src/ui/abrir-afuera.ts`) con los textos del HTML de la página. Baja aparte:
 * la vista previa lo pide apenas se pinta en una app, y la entrada de una campaña de personas lo trae con su conexión. Quien no está en
 * una app no lo baja nunca.
 *
 * Si el pase del QR vence en el camino, no hace falta nada acá: la página que se abre en el navegador consulta la sala con el pase del
 * enlace, y si ya cambió pide sola escanear el QR otra vez (`celular.ts`, la pantalla del pase).
 */

import { entornoDelNavegador, montarAbrirAfuera, type ClaveDeAbrir } from "../ui/abrir-afuera";
import type { DepsDelCelular } from "./celular";

/** Los textos del ayudante, con las claves de la página. */
const CLAVES: Readonly<Record<ClaveDeAbrir, string>> = {
  abrir: "cpAbrirNavegador",
  copiar: "cpCopiar",
  noSalio: "cpNoSeAbrio",
  copiado: "cpCopiadoAfuera",
  noCopio: "cpNoSeCopio",
  enlace: "cpEnlace",
};

/** Arma el botón: su icono, Abrir en el navegador y, de respaldo, Copiar el enlace. `aviso` es la línea que dice qué pasó. */
export function ponerAbrirAfuera(boton: HTMLButtonElement, aviso: HTMLElement, lugar: HTMLElement, deps: Pick<DepsDelCelular, "tx" | "enlace">): void {
  montarAbrirAfuera({ boton, estado: aviso, lugar, enlace: deps.enlace, tx: (c) => deps.tx(CLAVES[c]), entorno: entornoDelNavegador() });
}
