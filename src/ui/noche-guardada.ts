/**
 * El sorteo que la pestaña guarda para volver a su lugar al recargar (`mundo/noche.ts`), y de qué cuenta es (#773).
 *
 * En una compu compartida, quien sale de su cuenta no le deja su sorteo a quien viene después. Al salir se borra lo que ya terminó, y lo
 * que quedó sin terminar o sin guardar espera aparte, con su cuenta, hasta que esa misma cuenta vuelva a entrar. No es una frontera de
 * seguridad: sigue en el almacenamiento de la pestaña, solo que no se le muestra a nadie más.
 *
 * Vive aparte y sin dependencias porque la usa `wallet-ui.ts`, que no puede traer la pantalla del mundo.
 */
export const CLAVE_DE_LA_NOCHE = "tinkazo.mundo.noche";
/** La cuenta salió de esta página: la pantalla suelta su sorteo. El detalle es la cuenta. */
export const AVISO_SALIO = "tinkazo:salio";
/** Y salió a propósito: alguien tocó Salir, acá o en otra pestaña, y no es que su sesión venció. El detalle es la cuenta. */
export const AVISO_SE_FUE = "tinkazo:se-fue";
/**
 * Y lo que quedó guardado de su gente se borra (#744). No sale si otra pestaña solo cambió de cuenta. El detalle son las cuentas: la que
 * salió, la otra dirección de la misma persona y las que habían cambiado en este navegador.
 */
export const AVISO_BORRAR_LO_SUYO = "tinkazo:borrar-lo-suyo";

interface Un {
  sello?: { names?: string[]; sinCuenta?: boolean; numWinners?: number; raffleId?: string };
  firma?: string;
  drawn?: { revelados?: number; guardado?: boolean; noCoincide?: unknown; ausentes?: number[] };
}
export interface NocheGuardada {
  red: string;
  /** La cuenta con la que se selló. `null`: se selló sin cuenta. Lo guardado antes de que se anotara no la trae. */
  cuenta?: string | null;
  pila: Un[];
  ahora: Un | null;
}

const aparte = (red: string, cuenta: string): string => `${CLAVE_DE_LA_NOCHE}.${red}.${cuenta}`;

export function leerDe(clave: string): NocheGuardada | null {
  try {
    const g = JSON.parse(sessionStorage.getItem(clave) ?? "null") as NocheGuardada | null;
    return g && typeof g.red === "string" && Array.isArray(g.pila) ? g : null;
  } catch {
    return null;
  }
}

/** Ya salió todo y quedó guardado, o no había nada que guardar, y no falta sortear de nuevo ningún premio: no queda nada por hacer con ese sorteo. */
export function terminada({ ahora }: Pick<NocheGuardada, "ahora">): boolean {
  if (!ahora?.firma || !ahora.drawn || ahora.drawn.noCoincide || ahora.drawn.ausentes?.length) return false;
  return (ahora.drawn.revelados ?? Infinity) >= (ahora.sello?.numWinners ?? 1) && (ahora.sello?.raffleId === undefined || ahora.drawn.guardado === true);
}

/** Si lo guardado se le muestra a la cuenta que está adentro. Lo que se selló sin cuenta es de quien esté; lo que no dice de quién es, no. */
export const esDeLaCuenta = (de: string | null | undefined, adentro: string | null): boolean => adentro === null || de === null || de === adentro;

/**
 * Lo guardado deja de volver solo: lo terminado se borra, y lo que falta terminar espera aparte a su cuenta. `quien`: la cuenta que sale,
 * por si lo guardado no dice de quién es. Lo que se selló sin cuenta y sin terminar queda donde estaba: no tiene a qué cuenta volver.
 */
export function apartarLaNoche(quien: string | null): void {
  const g = leerDe(CLAVE_DE_LA_NOCHE);
  if (!g) return;
  const uno = g.ahora ?? g.pila[g.pila.length - 1];
  const cuenta = g.cuenta !== undefined ? g.cuenta : uno?.sello?.sinCuenta ? null : quien;
  try {
    if (!terminada(g)) {
      if (cuenta === null) return;
      sessionStorage.setItem(aparte(g.red, cuenta), JSON.stringify({ ...g, cuenta }));
    }
    sessionStorage.removeItem(CLAVE_DE_LA_NOCHE);
  } catch {
    /* sin lugar en la pestaña queda como estaba, con su cuenta anotada */
  }
}

/**
 * La cuenta que entró tiene un sorteo esperándola: vuelve a donde se lee al recargar. Nunca encima de otra lista: `cuadro` es la que
 * está escrita, y si no es la de ese sorteo, sigue esperando. A mitad de un reemplazo no hay sello puesto, y lo escrito es la lista del
 * último sorteo sin quien no estaba.
 */
export function traerLaApartada(red: string, cuenta: string, cuadro: readonly string[]): boolean {
  const clave = aparte(red, cuenta), g = leerDe(clave);
  if (!g || g.red !== red) return false;
  const nombres = (g.ahora ?? g.pila[g.pila.length - 1])?.sello?.names ?? [], hay = new Set(nombres);
  if (cuadro.length > 0 && !(g.ahora ? cuadro.join("\n") === nombres.join("\n") : cuadro.every((n) => hay.has(n)))) return false;
  try {
    sessionStorage.setItem(CLAVE_DE_LA_NOCHE, JSON.stringify(g));
    sessionStorage.removeItem(clave);
    return true;
  } catch {
    return false;
  }
}

/**
 * La persona salió de su cuenta: la pantalla suelta el sorteo, si está puesta, y lo guardado no espera a quien venga después. `vencio`: no
 * lo pidió, su sesión se terminó sola. El sorteo en vivo que ya mandó sigue (`../juntos/sala.ts`). `cambia`: otra pestaña entró con otra
 * cuenta, que no es Salir. `ademas`: otras cuentas que se van con ella.
 */
export function alSalirDeLaCuenta(cuenta: string | null, vencio = false, { cambia = false, ademas = [] }: { cambia?: boolean; ademas?: readonly string[] } = {}): void {
  document.dispatchEvent(new CustomEvent<string | null>(AVISO_SALIO, { detail: cuenta }));
  if (!vencio) document.dispatchEvent(new CustomEvent<string | null>(AVISO_SE_FUE, { detail: cuenta }));
  if (!vencio && !cambia) document.dispatchEvent(new CustomEvent<string[]>(AVISO_BORRAR_LO_SUYO, { detail: [...new Set([...(cuenta === null ? [] : [cuenta]), ...ademas])] }));
  apartarLaNoche(cuenta);
}
