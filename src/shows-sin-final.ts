/**
 * Los shows que se empezaron en esta pestaña y se fueron con ella (docs/ux.md, La página del evento también es su show). En un teléfono viejo
 * el show puede dejar a la pestaña sin memoria: el navegador la carga de nuevo, el show arranca solo y todo empieza otra vez, en círculo.
 *
 * Se cuenta al empezar y se descuenta si terminó en la página, o si la persona recarga, cierra o se va a otra aplicación con el show andando.
 * Una pestaña que se cae no avisa nada, y queda contado. Se borra cuando el show corona. Va por la clave de ese show, sin ningún nombre
 * (`shows-vistos.ts`), y sin almacenamiento no se cuenta nada.
 */
const GUARDADO = "tinkazo.shows-sin-final";
/** Uno le pasa a cualquiera. Desde el segundo la página no lo arranca sola. */
const SIEMPRE = 2;
/** Mientras anda, el show avisa cada segundo que avanzó. Con más que esto callado, se trabó. */
const SE_TRABO_MS = 3000;
/** El rato en que es normal que todavía esté llegando. */
const LLEGANDO_MS = 15_000;

type Anotado = readonly [clave: string, veces: number];
function anotados(): Anotado[] {
  try {
    const son: unknown = JSON.parse(sessionStorage.getItem(GUARDADO) ?? "[]");
    return Array.isArray(son) ? son.filter((x): x is Anotado => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "number") : [];
  } catch {
    return [];
  }
}
const cuantos = (clave: string): number => anotados().find(([c]) => c === clave)?.[1] ?? 0;
function anotar(clave: string, veces: number): void {
  const quedan = [...anotados().filter(([c]) => c !== clave), ...(veces > 0 ? [[clave, veces] as const] : [])];
  try {
    if (quedan.length) sessionStorage.setItem(GUARDADO, JSON.stringify(quedan));
    else sessionStorage.removeItem(GUARDADO);
  } catch {
    /* sin dónde anotarlo, el show arranca solo como siempre */
  }
}

/** El de esta página: desde cuándo se lo mira, cuándo avanzó por última vez y si ya se lo contó. */
let este: { readonly clave: string; desde: number; avanzo: number; contado: boolean } | null = null;
function contar(si: boolean): void {
  if (!este || este.contado === si) return;
  este.contado = si;
  anotar(este.clave, cuantos(este.clave) + (si ? 1 : -1));
}
/** La persona se va. Si el show andaba, o todavía estaba llegando, no es uno que se cayó. */
function alIrse(): void {
  if (!este) return;
  const ahora = performance.now();
  if (ahora - este.avanzo < SE_TRABO_MS || ahora - este.desde < LLEGANDO_MS || document.querySelector(".game-card")) contar(false);
}
addEventListener("pagehide", alIrse);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return alIrse();
  if (este) este.desde = performance.now();
  contar(true);
});

/** Ese show se llevó la pestaña más de una vez, y nunca se lo vio entero. */
export const seCayoSiempre = (clave: string): boolean => cuantos(clave) >= SIEMPRE;
export function empiezaElShow(clave: string): void {
  este = { clave, desde: performance.now(), avanzo: -Infinity, contado: false };
  // Con la pestaña tapada el teléfono la puede cerrar para hacer lugar: se cuenta cuando alguien lo mira.
  if (!document.hidden) contar(true);
}
export function avanzaElShow(): void {
  if (este) este.avanzo = performance.now();
}
/** Terminó con la página en pie. `vio`: se supo quién ganó, y lo de antes ya no cuenta. */
export function terminaElShow(clave: string, vio: boolean): void {
  if (vio) anotar(clave, 0);
  else contar(false);
  este = null;
}
