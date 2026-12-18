/**
 * Unir la cuenta de siempre al preparar el aparato (#570). Si en este navegador hay una sesión del proveedor abierta (la persona
 * entró con su cuenta de siempre, como hoy), apenas llega la sesión del portero se llama a la ruta de unir (`/v1/llave/unir`) con
 * las dos sesiones, sin mostrar nada si sale bien: así se unen también las cuentas cuyo correo no es de Gmail, que el portero no
 * une solo. Si el portero contesta `otra-cuenta` (la cuenta de siempre es de otro correo), la pantalla lo dice y esa sesión del
 * proveedor no se usa para nada más en esta página.
 *
 * Lo que el portero contesta de una vez (unida, otra cuenta, ya unida a otra persona) se recuerda para esa sesión del portero y no se
 * vuelve a preguntar. Con otra sesión (cerró la suya y entró otra persona, en la misma página), todo empieza de nuevo: nadie hereda
 * lo que se contestó para otra. Un fallo de paso (el proveedor caído, el freno, una pausa, la sesión del portero vencida, sin respuesta) no: la
 * próxima vez se pregunta de nuevo. De fondo (`deFondo`), después de un fallo de paso se espera `ESPERA_DE_FONDO_MS`, así una
 * página abierta no gasta los intentos por hora que el portero deja.
 *
 * La sesión propia del portero nunca va hacia el proveedor: viaja solo en la cabecera del pedido al portero, y el token del proveedor
 * en el cuerpo. Nada de esto lanza ni espera a nadie: lo que falla se deja, y la preparación sigue igual.
 */
import type { ClientePortero } from "./portero-llave";

/** Cómo terminó unir: `unida` (o ya lo estaba), `otra-cuenta` (no es la misma persona) o `nada` (no había qué unir o no se supo). */
export type ResultadoDeUnir = "unida" | "otra-cuenta" | "nada";

/** Cuánto se espera de fondo, después de un fallo de paso, antes de preguntar otra vez. */
export const ESPERA_DE_FONDO_MS = 2 * 60_000;

export interface UnionAlPreparar {
  /**
   * Une la cuenta de siempre con la persona de esta sesión del portero. Lo que el portero contestó de una vez no se vuelve a
   * preguntar. Con `deFondo`, después de un fallo de paso espera `ESPERA_DE_FONDO_MS`. Nunca lanza.
   */
  unir(sesion: string, o?: { deFondo?: boolean }): Promise<ResultadoDeUnir>;
  /**
   * Si el portero dijo, para esta sesión del portero, que la cuenta de siempre de este navegador es de otra persona: entonces no se
   * usa para nada más. Con otra sesión, o sin ninguna, no.
   */
  descartada(sesion: string | null): boolean;
  /**
   * Si el portero contestó, para esta sesión del portero, que la unión no sale (otra cuenta, o ya unida a otra persona): no cambia
   * por preguntar otra vez. Con otra sesión, o sin ninguna, no.
   */
  sinVuelta(sesion: string | null): boolean;
}

export function unionAlPreparar(o: { cliente: Pick<ClientePortero, "unir">; tokenDelProveedor?: () => Promise<string | null>; ahora?: () => number }): UnionAlPreparar {
  const ahora = o.ahora ?? Date.now;
  /** La sesión del portero para la que vale lo de abajo: con otra, se empieza de nuevo (`para`). */
  let de: string | null = null;
  /** Lo que el portero contestó de una vez para esa sesión (unida, otra cuenta, ocupada), o null mientras no. */
  let final: ResultadoDeUnir | null = null;
  /** Si contestó que la cuenta de siempre de este navegador es de otra persona. */
  let deOtra = false;
  /** Desde cuándo se puede volver a preguntar de fondo, después de un fallo de paso. */
  let deFondoDesde = 0;
  let enCurso: { sesion: string; promesa: Promise<ResultadoDeUnir> } | null = null;

  /** Lo recordado pasa a ser de `sesion`: si era de otra, se olvida. */
  function para(sesion: string): void {
    if (sesion === de) return;
    de = sesion;
    final = null;
    deOtra = false;
    deFondoDesde = 0;
  }

  async function una(sesion: string): Promise<ResultadoDeUnir> {
    // Lo que se contesta para una sesión que ya no es la de ahora no se anota: es de la persona que estaba antes.
    const sigue = (): boolean => de === sesion;
    if (!o.tokenDelProveedor) return "nada";
    let token: string | null = null;
    try {
      token = await o.tokenDelProveedor();
    } catch {
      token = null;
    }
    // Sin sesión del proveedor no hay qué unir. La sesión propia nunca se manda como si fuera la del proveedor.
    if (!token || token === sesion) return "nada";
    try {
      const r = await o.cliente.unir(sesion, token);
      if (r.tipo === "ok") {
        if (sigue()) final = "unida";
        return "unida";
      }
      if (r.tipo === "error" && r.motivo === "otra-cuenta") {
        if (sigue()) {
          deOtra = true;
          final = "otra-cuenta";
        }
        return "otra-cuenta";
      }
      // Ya unida a otra persona: no cambia por preguntar otra vez.
      if (r.tipo === "error" && r.motivo === "union-ocupada") {
        if (sigue()) final = "nada";
        return "nada";
      }
    } catch {
      /* un fallo de paso, como los de abajo */
    }
    // El proveedor caído, el freno, una pausa, la sesión del portero vencida o sin respuesta: se puede probar de nuevo.
    if (sigue()) deFondoDesde = ahora() + ESPERA_DE_FONDO_MS;
    return "nada";
  }

  return {
    unir(sesion, op) {
      para(sesion);
      if (final !== null) return Promise.resolve(final);
      if (enCurso?.sesion === sesion) return enCurso.promesa;
      if (op?.deFondo === true && ahora() < deFondoDesde) return Promise.resolve("nada");
      const promesa = una(sesion).finally(() => {
        if (enCurso?.promesa === promesa) enCurso = null;
      });
      enCurso = { sesion, promesa };
      return promesa;
    },
    descartada: (sesion) => sesion !== null && sesion === de && deOtra,
    sinVuelta: (sesion) => sesion !== null && sesion === de && final !== null && final !== "unida",
  };
}
