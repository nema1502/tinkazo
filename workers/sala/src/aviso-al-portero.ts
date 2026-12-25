/**
 * La sala le dice al portero quién ganó en un evento pagado (issue 848), firmado con el secreto que comparten, como lo demás que ya le dice.
 * Con eso la cuenta de quien ganó se abre siempre, aunque la puerta general esté llena, y su premio sale como premio. Lo que hace el portero
 * está en `workers/patrocinio/src/ganadoras.ts`.
 *
 * Le dice dos cosas de cada premio: que esa cuenta ganó ese puesto, cuando quien ganó la deja o la cambia, y que el premio le llegó, cuando la
 * red lo muestra. Todo en segundo plano: ni quien ganó ni la empresa esperan, y nadie ve nada distinto. Lo que el portero no contestó queda como
 * falta decir y se repite en la próxima lectura: de quien ganó, del panel o de la sala misma mientras espera.
 *
 * Solo con `PRECIO_EMPRESA` en "1" exacto y en la red principal. El plazo son los 7 días del premio (`premio-siete-dias.ts`) o, en una campaña
 * sin esa regla, lo que vive la sala. Al portero viajan el evento, el puesto, las dos cuentas, el premio y su plazo. Nunca un nombre, un correo
 * ni un código, y nada de esto va a un registro.
 */
import { type VariablesDeActivar, SALA_SECRETO_MINIMO, configDeActivar } from "./activar";
import { crearTabla } from "./premios";
import type { Ejecutar } from "./registro";

export interface VariablesDelPrecioDeEmpresa {
  /** Lo de cada evento de una empresa con el precio nuevo. Acá prende el aviso de quién ganó. Solo con "1", y nace apagada. */
  PRECIO_EMPRESA?: string;
}
export const avisaAlPortero = (env: VariablesDelPrecioDeEmpresa): boolean => env.PRECIO_EMPRESA === "1";

/** Lo más que se espera al portero, cada vez. Si no contesta se le dice una vez más: arrancando, puede tardar más que esto. */
export const ESPERA_DEL_PORTERO_MS = 2_000;

/** Algo que el portero todavía no sabe: que esa cuenta ganó o, con `mandado`, que su premio le llegó. */
export interface PorDecir extends Record<string, string | number> {
  linea: string;
  cuenta: string;
  mandado: 0 | 1;
}

/**
 * Lo que falta decir. `dicho` es la última cuenta que el portero sabe de ese premio, o `mandado`. Que llegó se dice solo si ya sabe de esa
 * cuenta y fue ahí: del pago que la sala leyó entero se sabe el destino, y los demás se buscaron en la red con la cuenta de quien ganó.
 */
export function porDecir(sql: Ejecutar): PorDecir[] {
  crearTabla(sql);
  return sql<PorDecir>(
    "SELECT linea, cuenta, estado IS 'mandado' AS mandado FROM campana_premios WHERE cuenta IS NOT NULL AND CASE WHEN estado IS 'mandado' " +
      "THEN comprobado = 1 AND dicho = cuenta AND (limite_tx IS NOT tx OR destino = cuenta) ELSE dicho IS NOT cuenta END",
  );
}

/** El portero ya lo sabe. Si mientras tanto quien ganó cambió de cuenta no se anota nada, y la nueva sigue por decir. */
export const quedoDicho = (sql: Ejecutar, { linea, cuenta, mandado }: PorDecir): void =>
  void sql("UPDATE campana_premios SET dicho = ? WHERE linea = ? AND cuenta = ?", mandado ? "mandado" : cuenta, linea, cuenta);

/** Con qué contesta el portero que no lo va a anotar aunque se repita: el evento no figura como pagado, por ejemplo. */
const YA_CONTESTO = [400, 403, 409];

/** Le dice eso al portero. `false` si no contestó, o si todavía no atiende este aviso: hay que repetirlo. Nunca lanza. */
export async function decirleAlPortero(pedir: (url: string, init: RequestInit) => Promise<Response>, env: VariablesDeActivar, aviso: object): Promise<boolean> {
  const portero = configDeActivar(env)?.portero;
  const secreto = env.SALA_SECRETO ?? "";
  if (portero === undefined || secreto.length < SALA_SECRETO_MINIMO) return false;
  for (let vez = 0; vez < 2; vez++) {
    try {
      const r = await pedir(`${portero}/v1/alta/ganadora`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-sala-secreto": secreto },
        body: JSON.stringify(aviso),
        signal: AbortSignal.timeout(ESPERA_DEL_PORTERO_MS),
      });
      return r.ok || YA_CONTESTO.includes(r.status);
    } catch {
      // Sin respuesta: una vez más.
    }
  }
  return false;
}
