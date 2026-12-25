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
 *    en dos dimensiones, que nadie más ve: fuera de una prueba, un enlace con eso abre el juego de siempre (`motorPedido`).
 */
export interface Entorno3D {
  webgl: boolean;
}

/** Esta misma compu: ahí corren los auditores y quien desarrolla. */
const DE_ESTA_COMPU: readonly (string | undefined)[] = ["localhost", "127.0.0.1", "[::1]"];

/** Si la página se abrió para probarla: en esta compu, o con `?auditar=`, que es lo que piden los auditores. */
export const esDePrueba = (q: URLSearchParams, sitio: string | undefined): boolean => DE_ESTA_COMPU.includes(sitio) || !!q.get("auditar");

/**
 * Lo que vale de `?motor=`. Es el único lugar que lo lee. Los dibujos de antes (`clasico`, `2d`, `pixi`) son solo para probar: en el sitio,
 * con cualquier sorteo, un enlace que los pida es como uno que no pide nada. Así nadie llega a la carrera vieja. `3d` vale en todos lados.
 */
export function motorPedido(q: URLSearchParams, sitio: string | undefined): string | null {
  const motor = q.get("motor");
  return motor === "3d" || esDePrueba(q, sitio) ? motor || null : null;
}

/**
 * Qué juego abre `?demo=<juego>`. Los cohetes y las balsas de totora salieron del selector y son la carrera con otra piel, que solo está dibujada
 * en dos dimensiones: quien llega con un enlace viejo ve la carrera de llamas. Para probarlos siguen ahí (`esDePrueba`).
 */
export const demoQueAbre = <G extends string>(juego: G, q: URLSearchParams, sitio: string | undefined): G | "race" =>
  (juego === "rockets" || juego === "totora") && !esDePrueba(q, sitio) ? "race" : juego;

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
  /** Lo que vale de `?motor=` (`motorPedido`), si está. */
  motor: string | null;
  /** `ofrece3D` de este juego: tiene versión en 3D y está en la lista. */
  ofrecido: boolean;
}

/** `true` si lo que se pidió (o la regla de siempre) es el 3D. Después hay que sumarle `permite3D`. */
export function quiere3D(p: Pedido3D): boolean {
  if (p.motor) return p.motor === "3d";
  return p.ofrecido;
}
