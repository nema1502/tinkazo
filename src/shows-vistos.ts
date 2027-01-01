/**
 * Qué shows ya se vieron hasta el final en este aparato (docs/ux.md, Un enlace para todo el evento). Quién ganó se descubre en el show: a
 * quien ya lo vio se le dice de una, y a quien no, se le muestra. Lo anotan la página del evento, la de comprobar y cualquiera que muestre un
 * show con `ui/reproducir-show.ts`. Lo que se vio en la herramienta sale de Mis sorteos (`visto-al-sortear.ts`).
 *
 * Se guarda la ronda, la huella de la lista y cuántos salieron, y nunca un nombre. No sale del aparato. Sin almacenamiento vale mientras
 * la página está abierta.
 */
const GUARDADO = "tinkazo.shows-vistos";
/** Más que lo que nadie mira. Pasado esto se olvidan los primeros. */
export const SE_RECUERDAN = 500;

/**
 * Cómo se anota un sorteo. Con la misma ronda, la misma lista y la misma cantidad salen siempre las mismas personas: la clave dice qué se
 * vio, y sale de lo que se rehace en este aparato. El número del enlace no: cuando el testigo es el historial nadie lo comprueba, y con el
 * de un sorteo ya visto se diría de golpe quién ganó otro.
 */
export const claveDelShow = ({ ronda, huella, k }: { readonly ronda: number; readonly huella: string; readonly k: number }): string => `${ronda}:${huella}:${k}`;

const deAhora = new Set<string>();
/** Lo último que se leyó: la página pregunta muchas veces por lo mismo, y solo se lee de nuevo si otra pestaña lo cambió. */
let leido: { de: string | null; son: readonly string[] } = { de: null, son: [] };
function guardados(): readonly string[] {
  try {
    const de = localStorage.getItem(GUARDADO);
    if (de === leido.de) return leido.son;
    const son: unknown = JSON.parse(de ?? "[]");
    leido = { de, son: Array.isArray(son) ? son.filter((x): x is string => typeof x === "string") : [] };
    return leido.son;
  } catch {
    return [];
  }
}

export const yaVioElShow = (clave: string): boolean => deAhora.has(clave) || guardados().includes(clave);

/** Donde la página en vivo y el celular de la sala anotan los lugares que esa persona vio ganar: por red, contrato y número. */
const EN_VIVO = "tinkazo.vistos";
/** Siguió ese sorteo en vivo o en la sala, con este aparato, y vio ganar a los `k`. Solo se lee. */
export function loSiguioEnVivo({ red, contrato, id }: { readonly red: string; readonly contrato: string; readonly id: string }, k: number): boolean {
  try {
    const son: unknown = JSON.parse(localStorage.getItem(EN_VIVO) ?? "[]"), suyo: unknown = Array.isArray(son) ? son.find((x) => Array.isArray(x) && x[0] === `${red}:${contrato}:${id}`) : null;
    const lugares: unknown = Array.isArray(suyo) ? suyo[1] : null;
    return k > 0 && Array.isArray(lugares) && Array.from({ length: k }, (_, i) => i).every((i) => lugares.includes(i));
  } catch {
    return false;
  }
}

/** Vio quién ganó en ese sorteo: el show coronó delante suyo. */
export function anotarQueVioElShow(clave: string): void {
  deAhora.add(clave);
  try {
    // Se lee de nuevo cada vez: otra pestaña pudo anotar lo suyo.
    localStorage.setItem(GUARDADO, JSON.stringify([...guardados().filter((x) => x !== clave), clave].slice(-SE_RECUERDAN)));
  } catch {
    /* sin almacenamiento, dura lo que la página */
  }
}
