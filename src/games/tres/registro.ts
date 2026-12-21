import type { Lanzador } from "./tipos";

/**
 * Qué juegos tienen versión en 3D y cómo se lanzan. Sin editar este archivo: cada `<juego>-3d.ts` de esta carpeta que
 * exporte `lanzador3D` queda registrado solo, con el nombre del juego (el id de `Game`: `trompo-3d.ts` es el trompo,
 * `wheel-3d.ts` la ruleta, `teleferico-3d.ts` el teleférico...). Así nueve personas portan nueve juegos y nadie toca el
 * mismo archivo compartido.
 *
 * Cada módulo se baja recién cuando el 3D está prendido y el juego se va a jugar (`import.meta.glob` perezoso): sin la
 * bandera, el 3D no suma nada a lo que baja el sitio. Y three.js viaja en un trozo con nombre propio que todos
 * comparten (`vite.config.ts`), así que se baja una sola vez por sesión.
 *
 * Si el módulo no baja (el wifi del evento se cortó justo) o no tiene versión, devuelve `null`: el juego sigue en 2D.
 */
type Modulo = { lanzador3D?: () => Promise<Lanzador> };

const MODULOS = import.meta.glob<Modulo>("./*-3d.ts");

/**
 * Dónde queda en el navegador qué juegos ya bajaron su 3D: `{ v, j }`, la versión del sitio y los juegos. Una publicación
 * nueva trae otros archivos, así que con otra versión lo anotado no cuenta y se empieza de cero. Sin la versión publicada
 * (`local`: un armado sin el commit, donde todas las publicaciones se llamarían igual) no se anota ni se lee: vale solo en
 * la página. Que esté anotado no asegura que el navegador lo siga guardando (puede haberlo soltado para hacer lugar): por
 * eso, con la conexión lenta, el show no lo espera más que `topeDel3D` (`engine.ts`).
 */
export const CLAVE_BAJADOS_3D = "tinkazo.bajado3d";

/** Los juegos cuyo módulo en 3D ya bajó en esta página. Si el navegador no deja guardar, queda al menos esto. */
const bajados = new Set<string>();
/** Los que se están bajando con la página quieta (`bajarEnReposo`): uno a la vez por juego. */
const enCamino = new Map<string, Promise<boolean>>();

/** La versión del sitio: la de `<meta name="version">` (`vite.config.ts`), o `local` si no hay. */
function versionDelSitio(): string {
  try {
    return document.querySelector<HTMLMetaElement>('meta[name="version"]')?.content.split(" ")[0] || "local";
  } catch {
    return "local";
  }
}

/** Los juegos anotados en el navegador para esta versión del sitio. Lo que no se entiende, o es de otra versión, no cuenta. */
function anotados(version: string): string[] {
  if (version === "local") return [];
  try {
    const d: unknown = JSON.parse(localStorage.getItem(CLAVE_BAJADOS_3D) ?? "null");
    if (!d || typeof d !== "object") return [];
    const { v, j } = d as { v?: unknown; j?: unknown };
    return v === version && Array.isArray(j) ? j.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/**
 * `true` si el módulo en 3D de este juego ya está en el aparato: bajó en esta página, o en otra con esta misma versión del
 * sitio (el navegador lo guarda). Una conexión lenta no apaga lo que ya está (`permite3d.ts`).
 */
export const bajado3D = (juego: string): boolean => bajados.has(juego) || anotados(versionDelSitio()).includes(juego);

/** Anota que el módulo en 3D de este juego ya está bajado, en la página y en el navegador. Si no se puede guardar, no falla. */
export function marcarBajado3D(juego: string): void {
  bajados.add(juego);
  const v = versionDelSitio();
  if (v === "local") return;
  const j = anotados(v);
  if (j.includes(juego)) return;
  try {
    localStorage.setItem(CLAVE_BAJADOS_3D, JSON.stringify({ v, j: [...j, juego] }));
  } catch {
    /* sin lugar o sin permiso: queda en esta página */
  }
}

const archivoDe = (juego: string): string => `./${juego}-3d.ts`;

/**
 * Lo que baja el módulo en 3D de un juego, o `null` si el juego no está en la lista. El nombre viene de afuera (el enlace,
 * `?pose=`): se busca solo entre lo que la lista tiene como propio, en un `Map`, y se usa solo si es una función. Así un
 * nombre como `__proto__`, `constructor` o `toString` no encuentra nada y el juego sigue en 2D.
 */
function cargaDe<M>(juego: string, modulos: Record<string, () => Promise<M>>): (() => Promise<M>) | null {
  const carga: unknown = new Map(Object.entries(modulos)).get(archivoDe(juego));
  return typeof carga === "function" ? (carga as () => Promise<M>) : null;
}

/** `true` si el juego tiene versión en 3D (sin bajarla). */
export const tiene3D = (juego: string): boolean => cargaDe(juego, MODULOS) !== null;

/**
 * `p`, pero si no termina en `ms` milisegundos, `siVence`. Sin `ms` (null), espera lo que haga falta. Lo de `p` sigue su
 * curso igual: si después termina, lo que anota queda anotado.
 */
export function conTope<T>(p: Promise<T>, ms: number | null, siVence: T): Promise<T> {
  if (ms === null) return p;
  return new Promise<T>((listo, mal) => {
    const reloj = setTimeout(() => listo(siVence), ms);
    p.then(
      (v) => {
        clearTimeout(reloj);
        listo(v);
      },
      (err: unknown) => {
        clearTimeout(reloj);
        mal(err);
      },
    );
  });
}

/**
 * La versión en 3D del juego lista para lanzar, o null si no hay o no se pudo bajar. `tope`: cuánto se la espera como
 * mucho, en ms (`topeDel3D`, con la conexión lenta). Si no llega a tiempo, null y el show sigue en 2D; lo que baja
 * después queda anotado para el que sigue.
 */
export async function lanzador3D(
  juego: string,
  modulos: Record<string, () => Promise<Modulo>> = MODULOS,
  tope: number | null = null,
): Promise<Lanzador | null> {
  const carga = cargaDe(juego, modulos);
  if (!carga) return null;
  const todo = (async (): Promise<Lanzador | null> => {
    const m = await carga();
    marcarBajado3D(juego);
    return (await m.lanzador3D?.()) ?? null;
  })().catch((err: unknown) => {
    console.warn("[3d] no bajó, sigue el 2D", err);
    return null;
  });
  return conTope(todo, tope, null);
}

/** Baja el módulo del juego sin arrancarlo (la cuenta regresiva sirve para eso) y lo anota al terminar. Nunca falla. */
export function precargar3D(juego: string, modulos: Record<string, () => Promise<Modulo>> = MODULOS): Promise<void> {
  const carga = cargaDe(juego, modulos);
  if (!carga) return Promise.resolve();
  return carga().then(
    () => marcarBajado3D(juego),
    () => undefined,
  );
}

/** Cuándo la página está quieta: `requestIdleCallback`, o el mismo plazo donde no existe (Safari). */
export type Reposo = (fn: () => void) => void;

/** Cuánto se espera, como mucho, a que la página se aquiete: una página que nunca para (una animación) baja igual. */
const PLAZO_DE_REPOSO = 3000;

const reposoDeLaPagina: Reposo = (fn) => {
  const w = globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout?: number }) => number };
  if (typeof w.requestIdleCallback === "function") w.requestIdleCallback(() => fn(), { timeout: PLAZO_DE_REPOSO });
  else setTimeout(fn, PLAZO_DE_REPOSO);
};

/**
 * Con la conexión informada lenta (el wifi de un evento), el 3D que todavía no bajó no se usa en el show, pero se baja
 * igual cuando la página está quieta (o a los tres segundos, si no se aquieta) y queda anotado (`marcarBajado3D`). El 3D
 * se decide al lanzar el show (`usa3D`): si terminó antes del toque de Sortear, ese show ya lo usa. Si no, ese show va
 * entero en 2D y el que sigue lo tiene en el aparato. Quien llama decide si se puede (`puedeBajar3D`, `engine.ts`: nunca con ahorro de datos). Uno
 * a la vez por juego, y nada si ya está. `carga`: lo que baja (por defecto, el módulo del juego en esta carpeta; la
 * carrera pasa el suyo). Devuelve si quedó bajado. Nunca falla.
 */
export function bajarEnReposo(
  juego: string,
  carga: (() => Promise<unknown>) | undefined = cargaDe(juego, MODULOS) ?? undefined,
  reposo: Reposo = reposoDeLaPagina,
): Promise<boolean> {
  if (bajados.has(juego)) return Promise.resolve(true);
  if (!carga) return Promise.resolve(false);
  const ya = enCamino.get(juego);
  if (ya) return ya;
  const p = new Promise<boolean>((listo) => {
    reposo(() => {
      carga().then(
        () => {
          marcarBajado3D(juego);
          listo(true);
        },
        () => listo(false),
      );
    });
  }).finally(() => enCamino.delete(juego));
  enCamino.set(juego, p);
  return p;
}
