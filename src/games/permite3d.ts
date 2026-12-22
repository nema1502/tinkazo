/**
 * Lo que decide con qué se ve un juego (docs/motores.md). Puro, para probarlo.
 *
 * Desde el pedido 773 (diciembre de 2026) **todo aparato con WebGL ve el 3D**, en Prueba y en Oficial, en la demostración, en
 * la repetición y en el celular de quien mira. Un equipo sin placa de video, con poca memoria, con dos núcleos o que ya
 * tropezó no cambia de motor: cambia de calidad (`tres/calidad.ts`). El ahorro de datos y una conexión lenta tampoco lo
 * apagan: el juego se baja antes, con la página quieta (`engine.ts`). Sin WebGL no hay 3D que dibujar, y el show es el mundo
 * del juego en una imagen con las personas adentro (`mundo/`).
 *
 * 1. `permite3D`: ¿este navegador da WebGL? Es la única pregunta.
 * 2. `quiere3D`: ¿se pidió el 3D? Los juegos de la lista (`JUEGOS_CON_3D`), siempre. `?motor=` queda para probar y para los
 *    auditores: `3d` lo pide en cualquier juego con versión, y cualquier otro valor (`clasico`, `2d`, `pixi`) es el dibujo
 *    en dos dimensiones, que nadie más ve.
 */
export interface Entorno3D {
  webgl: boolean;
}

/** La misma regla para todos los juegos y todos los aparatos. */
export const permite3D = (e: Entorno3D): boolean => e.webgl;

/**
 * Dónde se recuerda que en este navegador un show tuvo que bajar a la calidad mínima: la hora de cada vez, en milisegundos, con
 * un espacio en medio. Alcanzan las dos últimas. Lo guardado de antes, una hora sola, vale como una vez.
 */
export const CLAVE_SIN_3D = "tinkazo.sin3d";
/**
 * Cuántos días vale cada vez. Con dos shows que tropezaron, el 3D abre derecho en la calidad mínima. Con uno solo, que puede
 * haber sido un mal momento de un equipo bueno, abre un nivel más abajo y se vuelve a medir (`nivelInicial3D`). Después se olvida y abre en el nivel de siempre
 * de ese equipo: un tropiezo de un día (el ahorro de batería, otra pestaña pesada) no lo deja en lo mínimo para siempre.
 */
export const DIAS_NIVEL_BAJO = 7;

/**
 * Las horas de la última semana en que un show de este navegador bajó hasta la calidad mínima, de la más vieja a la más nueva.
 * Lo que no es una hora del pasado no cuenta.
 */
export function tropiezos(guardado: string | null, ahora: number): number[] {
  return (guardado ?? "")
    .split(" ")
    .map(Number)
    .filter((h) => Number.isFinite(h) && h > 0 && h <= ahora && ahora - h < DIAS_NIVEL_BAJO * 86_400_000);
}

/**
 * Si un show que arrancó en 3D puede terminar en dos dimensiones: nunca. Los juegos todavía lo preguntan porque su dibujo
 * anterior sigue en el código, detrás de `?motor=`, para los auditores. Se va con él.
 */
export function conSalidaA2D(_motor: string | null): boolean {
  return false;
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
