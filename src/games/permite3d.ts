/**
 * Lo que decide si el 3D de un juego (docs/motores.md) puede correr y si se usa. Puro, para probarlo.
 *
 * Dos preguntas distintas:
 *
 * 1. `permite3D`: ¿este equipo y esta conexión pueden con el 3D? No: sin WebGL, con ahorro de datos (`prefers-reduced-data`,
 *    `saveData`), con conexión de 3G o menos salvo que el juego ya esté bajado en el aparato (`yaBajado`: lo que ya está
 *    en el aparato no se vuelve a bajar, y el wifi de un evento suele informarse lento), y en los equipos más justos: el
 *    navegador que dice tener 2 GB de memoria o menos, o 2 núcleos o menos
 *    (`deviceMemory` y `hardwareConcurrency`; los cuadros por segundo se midieron con la CPU frenada cuatro veces, que no
 *    frena la placa de video, así que en lo más básico no se promete). Donde el navegador no lo dice, se confía, en todos
 *    los juegos: si no alcanza, el gobernador y la salida al 2D lo resuelven en el show. Tampoco hay 3D donde el navegador
 *    dibuja sin placa de video (`software`) ni en el navegador que ya mostró que no alcanza (`sin3D`: el show bajó solo al
 *    2D en el último día, lo que dura un evento, `tres/salida-2d.ts`). Al día siguiente se vuelve a probar el 3D, desde
 *    el nivel bajo durante una semana (`yaNoAlcanzo`, `tres/calidad.ts`), y después desde el nivel de siempre de ese
 *    equipo. Sin esto el show es el 2D de siempre, sin aviso: es el único respaldo, nunca algo que la persona elige.
 * 2. `quiere3D`: ¿se pidió el 3D? Desde el pedido 629 (diciembre de 2026) no hay interruptor ni preferencia guardada: los
 *    juegos de la lista (`JUEGOS_CON_3D`) se ven en 3D en todo equipo que `permite3D` deja. Los equipos medianos (4 núcleos,
 *    4 GB) ya no caen al 2D: abren la misma escena con una calidad más liviana (`tres/calidad.ts`). `?motor=` queda solo
 *    para probar y para los auditores: `3d` lo pide en cualquier juego con versión, y cualquier otro valor (`clasico`, `2d`,
 *    `pixi`) es el 2D.
 */
export interface Entorno3D {
  webgl: boolean;
  ahorroDeDatos: boolean;
  conexion: string | null;
  /**
   * El modo para compartir (pantalla transmitida, Zoom): ya no apaga el 3D. El modo sigue estando porque el dibujo lo
   * mira para gastar menos (`tres/calidad.ts`: todos los juegos abren como mucho en el nivel medio y con la mitad de las
   * partículas, y la carrera no tiene partículas que recortar) y con letra más grande (`stage.ts`). Una salida al 2D por lento mientras se comparte no se recuerda en el navegador, solo
   * en la pestaña mientras siga compartiendo (`sin3D`, `tres/compartir.ts`).
   */
  compartir: boolean;
  /**
   * El juego en 3D ya está bajado en este aparato (en esta página, o anotado en el navegador para esta versión del sitio,
   * `tres/registro.ts`): una conexión lenta no lo apaga.
   */
  yaBajado?: boolean;
  /** GB de memoria que dice tener el equipo (`navigator.deviceMemory`, solo en Chrome), si lo dice. */
  memoriaGB?: number | null;
  /** Núcleos de CPU (`navigator.hardwareConcurrency`), si lo dice. */
  nucleos?: number | null;
  /** El navegador dibuja WebGL sin placa de video (`dibujaPorSoftware`): escritorio remoto, máquina virtual, placa bloqueada. */
  software?: boolean;
  /**
   * En este navegador un show ya bajó solo al 2D porque el 3D no alcanzaba, hace menos de un día (`sin3DVigente`), o en
   * esta pestaña mientras se comparte la pantalla (`sin3DCompartiendo`).
   */
  sin3D?: boolean;
}

/** La misma regla para todos los juegos: desde el pedido 629 ninguno pide más que los otros. */
export function permite3D(e: Entorno3D): boolean {
  if (!e.webgl || e.software || e.sin3D || e.ahorroDeDatos) return false;
  if ((e.memoriaGB ?? 99) <= 2 || (e.nucleos ?? 99) <= 2) return false;
  return e.conexion === null || e.conexion === "4g" || e.yaBajado === true;
}

/** Dónde se recuerda que el 3D no alcanzó en este navegador: la hora, en milisegundos. */
export const CLAVE_SIN_3D = "tinkazo.sin3d";
/**
 * Cuánto dura el recuerdo: lo que dura un evento. Al día siguiente se vuelve a probar el 3D, desde el nivel bajo (el
 * aparato pudo estar con el ahorro de batería, o con otra pestaña pesada).
 */
export const HORAS_SIN_3D = 24;
/**
 * Cuántos días, desde la última vez que no alcanzó, el 3D vuelve a probar desde el nivel bajo. Después se olvida y abre en
 * el nivel de siempre de ese equipo: un tropiezo de un día no deja el 3D en lo mínimo para siempre.
 */
export const DIAS_NIVEL_BAJO = 7;

/** La hora guardada en que el 3D no alcanzó, o null si lo guardado no es una hora del pasado. */
function horaGuardada(guardado: string | null, ahora: number): number | null {
  if (!guardado) return null;
  const cuando = Number(guardado);
  if (!Number.isFinite(cuando) || cuando <= 0 || cuando > ahora) return null;
  return cuando;
}

/** `true` si lo guardado (la hora en que el 3D no alcanzó) tiene menos de un día. Lo que no es una hora no cuenta. */
export function sin3DVigente(guardado: string | null, ahora: number): boolean {
  const cuando = horaGuardada(guardado, ahora);
  return cuando !== null && ahora - cuando < HORAS_SIN_3D * 3_600_000;
}

/**
 * `true` si el 3D no alcanzó en este navegador en la última semana (`DIAS_NIVEL_BAJO`): el show lo vuelve a probar desde
 * el nivel bajo. Pasada la semana, `false`.
 */
export function yaNoAlcanzo(guardado: string | null, ahora: number): boolean {
  const cuando = horaGuardada(guardado, ahora);
  return cuando !== null && ahora - cuando < DIAS_NIVEL_BAJO * 86_400_000;
}

/**
 * `true` si el show puede bajar solo al 2D cuando el 3D no alcanza. No con `?motor=3d`: ahí lo pidió quien prueba o un
 * auditor que quiere medir el 3D aunque ande lento.
 */
export function conSalidaA2D(motor: string | null): boolean {
  return motor !== "3d";
}

export interface Pedido3D {
  /** `?motor=` de la dirección, si está. */
  motor: string | null;
  /** `ofrece3D` de este juego: tiene versión en 3D y está en la lista. */
  ofrecido: boolean;
}

/** `true` si lo que se pidió (o la regla de siempre) es el 3D. Después hay que sumarle `permite3D`. */
export function quiere3D(p: Pedido3D): boolean {
  if (p.motor) return p.motor === "3d";
  return p.ofrecido;
}
