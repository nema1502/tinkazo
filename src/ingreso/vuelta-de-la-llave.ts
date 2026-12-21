/**
 * Ahora no tiene vuelta (#694): preparar este aparato queda a mano fuera del momento del sorteo, en Tu cuenta y en la ventana de la
 * otra forma de sellar que abre la tecla, aunque la persona haya dicho Ahora no antes. Ahora no solo apaga la oferta que se abre sola
 * (`ofertaAlAbrir` de `momento.ts`), nunca el camino.
 */
import { hayCuentaGuardada } from "../llave/sin-resolver";
import type { EstadoDelMomento } from "./momento";
import { ETIQUETA_PROPIA, enElMomento, estadoDe, tipoDelAparato, type TipoDelAparato } from "./tecla";

/**
 * Si se puede ofrecer preparar este aparato con un botón quieto: lo mismo que la oferta al abrir la herramienta, sin mirar Ahora no.
 * Con la sesión propia en Oficial, sin la llave en este aparato, un aparato que puede guardarla y una respuesta firme del estado (hasta
 * entonces no se sabe si tiene una llave de una cuenta de antes).
 */
export function sePuedePrepararAMano(e: EstadoDelMomento): boolean {
  if (!e.oficial || e.sinGrabar || e.sesion !== "propia" || e.llave || e.leida === false) return false;
  return e.aparato === "sirve" || e.aparato === "sin-mirar";
}

/**
 * Con lo que la página sabe de `persona`: si se le ofrece preparar este aparato, como un celular o una compu, o null. En el momento del
 * sorteo, nunca (docs/ux.md, principio 9). Nunca lanza.
 */
export function prepararAManoPara(red: string, persona: string | null): TipoDelAparato | null {
  if (!persona || enElMomento()) return null;
  try {
    const llave = hayCuentaGuardada(red, localStorage, persona);
    const e = estadoDe({ red, sesion: { label: ETIQUETA_PROPIA, address: persona }, retomando: false, llave, ganadores: 1 });
    return sePuedePrepararAMano(e) ? tipoDelAparato() : null;
  } catch {
    return null;
  }
}
