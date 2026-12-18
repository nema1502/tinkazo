/**
 * Unir la cuenta de siempre al preparar el aparato (#570). Si en este navegador hay una sesión del proveedor abierta (la persona
 * entró con su cuenta de siempre, como hoy), apenas llega la sesión del portero se llama una vez a la ruta de unir (`/v1/llave/unir`)
 * con las dos sesiones, sin mostrar nada si sale bien: así se unen también las cuentas cuyo correo no es de Gmail, que el portero no
 * une solo. Si el portero contesta `otra-cuenta` (la cuenta de siempre es de otro correo), la pantalla lo dice con el aviso que ya
 * existe (`llErrOtraPersona`) y esa sesión del proveedor no se usa para nada más en esta página.
 *
 * La sesión propia del portero nunca va hacia el proveedor: viaja solo en la cabecera del pedido al portero, y el token del proveedor
 * en el cuerpo. Nada de esto lanza ni espera a nadie: lo que falla se deja, y la preparación sigue igual.
 */
import type { ClientePortero } from "./portero-llave";

/** Cómo terminó unir: `unida` (o ya lo estaba), `otra-cuenta` (no es la misma persona) o `nada` (no había qué unir o no se supo). */
export type ResultadoDeUnir = "unida" | "otra-cuenta" | "nada";

export interface UnionAlPreparar {
  /** Une la cuenta de siempre con la persona de esta sesión del portero, una sola vez por página. Nunca lanza. */
  unir(sesion: string): Promise<ResultadoDeUnir>;
  /** Si el portero dijo que la cuenta de siempre de este navegador es de otra persona: entonces no se usa para nada más. */
  descartada(): boolean;
}

export function unionAlPreparar(o: { cliente: Pick<ClientePortero, "unir">; tokenDelProveedor?: () => Promise<string | null> }): UnionAlPreparar {
  /** Si el portero ya contestó en esta página (unió, ya estaba, otra persona, ocupada, en pausa): no se vuelve a preguntar. */
  let contesto = false;
  /** Si contestó que la cuenta de siempre de este navegador es de otra persona. */
  let deOtra = false;
  let enCurso: Promise<ResultadoDeUnir> | null = null;

  async function una(sesion: string): Promise<ResultadoDeUnir> {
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
        contesto = true;
        return "unida";
      }
      // Una sesión del portero que ya no sirve, o sin respuesta: se puede probar en la próxima preparación.
      if (r.tipo !== "error" || r.motivo === "sesion") return "nada";
      contesto = true;
      if (r.motivo === "otra-cuenta") {
        deOtra = true;
        return "otra-cuenta";
      }
      return "nada";
    } catch {
      return "nada";
    }
  }

  return {
    unir(sesion) {
      if (contesto) return Promise.resolve(deOtra ? "otra-cuenta" : "nada");
      enCurso ??= una(sesion).finally(() => {
        enCurso = null;
      });
      return enCurso;
    },
    descartada: () => deOtra,
  };
}
