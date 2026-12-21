/**
 * El modo para compartir pantalla, leído de la pestaña: lo mismo que `paraCompartir` (`state.ts`), que es lo que prende y
 * apaga el botón Para compartir y lo que mira el 2D. `?compartir=1` lo prende al abrir porque `state.ts` lo pasa a la
 * pestaña, así que acá no se lee la dirección: si se abrió con `?compartir=1` y después se apagó con el botón, está
 * apagado. Este archivo no trae `state.ts` (que lee la dirección y trae medio sitio al cargarse): la calidad del 3D y la
 * salida al 2D se prueban en Node sin eso. La clave es la misma, y una prueba lo comprueba (`tres.test.ts`).
 */
export const CLAVE_COMPARTIR = "tinkazo.compartir";

/** `true` si el modo para compartir está prendido en esta pestaña. Sin almacenamiento, apagado, como en el 2D. */
export function compartiendo(): boolean {
  try {
    return sessionStorage.getItem(CLAVE_COMPARTIR) === "1";
  } catch {
    return false;
  }
}

/**
 * Dónde se recuerda, solo en esta pestaña, que un show cayó al 2D mientras se compartía la pantalla (`anotarSalida`,
 * `salida-2d.ts`): por lento, o por el segundo corte del contexto. El navegador no queda sin 3D por un día: lo que no
 * alcanzó fue el equipo transmitiendo. Pero mientras siga transmitiendo, los shows que vienen en esta pestaña abren directo
 * en 2D (`sin3DCompartiendo`) y no vuelven a caer a la mitad, show tras show. Al apagar el modo se olvida
 * (`olvidarSin3DCompartiendo`, que llama `setParaCompartir`): si se vuelve a prender, el 3D se prueba de nuevo. En otra
 * pestaña, también.
 */
export const CLAVE_SIN_3D_COMPARTIENDO = "tinkazo.sin3d.compartir";

/**
 * Dónde se anota, en esta pestaña, un corte del contexto de WebGL mientras se comparte. Uno solo le pasa a un equipo capaz
 * (el proyector que se enchufa, la placa que se reinicia) y no deja la pestaña sin 3D. El segundo, mientras siga el modo, sí
 * (`anotarCorteCompartiendo`).
 */
export const CLAVE_CORTE_COMPARTIENDO = "tinkazo.sin3d.compartir.corte";

/** Lo mínimo de `sessionStorage` que se usa acá. */
export interface Pestana {
  setItem(clave: string, valor: string): void;
  getItem?(clave: string): string | null;
}

/** El almacenamiento de esta pestaña, o null si no hay (una prueba en Node, una ventana privada que no deja). */
export function pestanaDeLaPagina(): Pestana | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

/** Anota en la pestaña que el 3D no alcanzó mientras se compartía. Si no se puede guardar, no pasa nada. */
export function recordarSin3DCompartiendo(pestana: Pestana | null = pestanaDeLaPagina()): void {
  try {
    pestana?.setItem(CLAVE_SIN_3D_COMPARTIENDO, "1");
  } catch {
    /* sin lugar o sin permiso: el show igual sigue en 2D */
  }
}

/**
 * Anota en la pestaña un corte del contexto mientras se comparte. Si ya había otro, la deja sin 3D mientras siga el modo
 * (`recordarSin3DCompartiendo`). Si no se puede leer o guardar, no pasa nada.
 */
export function anotarCorteCompartiendo(pestana: Pestana | null = pestanaDeLaPagina()): void {
  let antes: string | null = null;
  try {
    antes = pestana?.getItem?.(CLAVE_CORTE_COMPARTIENDO) ?? null;
  } catch {
    antes = null;
  }
  if (antes === "1") {
    recordarSin3DCompartiendo(pestana);
    return;
  }
  try {
    pestana?.setItem(CLAVE_CORTE_COMPARTIENDO, "1");
  } catch {
    /* sin lugar o sin permiso */
  }
}

/** Olvida lo que se anotó en la pestaña mientras se compartía: lo llama `setParaCompartir` al apagar el modo. Nunca falla. */
export function olvidarSin3DCompartiendo(): void {
  try {
    sessionStorage.removeItem(CLAVE_SIN_3D_COMPARTIENDO);
    sessionStorage.removeItem(CLAVE_CORTE_COMPARTIENDO);
  } catch {
    /* sin almacenamiento de la pestaña, no hay nada que olvidar */
  }
}

/** `true` si el modo para compartir sigue prendido y en esta pestaña un show ya cayó al 2D mientras se compartía. */
export function sin3DCompartiendo(): boolean {
  if (!compartiendo()) return false;
  try {
    return sessionStorage.getItem(CLAVE_SIN_3D_COMPARTIENDO) === "1";
  } catch {
    return false;
  }
}
