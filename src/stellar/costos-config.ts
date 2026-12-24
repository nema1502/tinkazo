import { STROOPS_POR_DOLAR, TOPE_DEL_COSTO, costoDelRetiro, cuentaDelRetiro, leerElCosto, montoEnTexto } from "./retiro-config";

/**
 * Los dos costos del sitio: el de mandar un premio y el de retirar (`retiro-config.ts`). Se suman dos variables del build, y las
 * dos nacen vacías:
 *
 * - `VITE_PREMIO_COSTO`: lo que cuesta mandar cada premio, escrito como `VITE_RETIRO_COSTO` y a su misma cuenta. Vacía, mandar un
 *   premio cuesta lo mismo que retirar, como siempre.
 * - `VITE_RETIRO_COSTO_ANTES`: el costo que había antes de un cambio. Con valor, el sitio puede volver a él si el servicio de
 *   comisiones todavía no conoce los nuevos (`costo-vigente.ts`), y da por pagado un evento que se pagó con él. Vacía, vale uno solo.
 *   En `0` también vale uno solo, y dice que el cambio terminó aunque el portero todavía tome el de antes.
 *
 * Los mismos nombres, sin `VITE_`, están en el portero y en la sala (`COSTO_PREMIO` y `COSTO_RETIRO_ANTES`). Sin el costo del
 * retiro cobrándose, ninguna de las dos hace nada. Es un archivo sin nada del navegador: lo lee también `vite.config.ts`.
 */

type Entorno = Record<string, unknown>;

/** El monto de una variable, `null` si está vacía y `undefined` si está mal escrita, pasa el tope o es cero. */
function montoDe(crudo: unknown): bigint | null | undefined {
  const l = leerElCosto(crudo);
  if (l.tipo === "vacio") return null;
  return l.tipo === "valido" && l.stroops > 0n ? l.stroops : undefined;
}

/** ¿El sitio tiene un costo propio para mandar un premio? Con eso cambian los textos que dicen los dos costos. */
export const hayCostoDelPremio = (env: Entorno): boolean => costoDelRetiro(env) !== null && typeof montoDe(env.VITE_PREMIO_COSTO) === "bigint";

/** Lo que cuesta mandar un premio, en stroops: el suyo o, sin él, el del retiro. `null` si no se cobra o está mal escrito. */
export function costoDelPremio(env: Entorno): bigint | null {
  const retiro = costoDelRetiro(env);
  const suyo = montoDe(env.VITE_PREMIO_COSTO);
  return retiro === null || suyo === undefined ? null : (suyo ?? retiro);
}

/** El costo que había antes de un cambio, en stroops, o `null` si no se está cambiando nada. */
export function costoDeAntes(env: Entorno): bigint | null {
  return costoDelRetiro(env) === null ? null : (montoDe(env.VITE_RETIRO_COSTO_ANTES) ?? null);
}

/** ¿El sitio dice que el cambio terminó? Con `0` deja el de antes a propósito, y vacía pudo ser un olvido. */
function cambioTerminado(env: Entorno): boolean {
  const l = leerElCosto(env.VITE_RETIRO_COSTO_ANTES);
  return l.tipo === "valido" && l.stroops === 0n;
}

/** Los costos con que esta página puede armar un pago de esa forma: primero el de ahora y, mientras dura un cambio, el de antes. */
export function costosDelBuild(env: Entorno, forma: "premio" | "retiro"): bigint[] {
  const suyo = forma === "premio" ? costoDelPremio(env) : costoDelRetiro(env);
  if (suyo === null || cuentaDelRetiro(env) === null) return [];
  const antes = costoDeAntes(env);
  return antes === null || antes === suyo ? [suyo] : [suyo, antes];
}

/** Un monto con su moneda adelante, como se dice en los textos con los dos costos: `US$ 1,25` y `US$ 1.25`. */
export const montoConMoneda = (stroops: bigint, idioma: "es" | "en"): string => `US$ ${montoEnTexto(stroops, idioma)}`;

export interface CostosDelPortero {
  /** Los que acepta en cada forma, con el de ahora primero. Vacía: esa forma no tiene un costo que valga. */
  premio: bigint[];
  retiro: bigint[];
}

/** Los costos que acepta el portero en cada forma, de sus variables. Con la misma regla que `leerConfig` de `workers/patrocinio`. */
export function costosDelPortero(v: Readonly<Record<string, string | undefined>>): CostosDelPortero {
  const retiro = montoDe(v.COSTO_RETIRO);
  const premio = montoDe(v.COSTO_PREMIO);
  const antes = montoDe(v.COSTO_RETIRO_ANTES);
  const con = (suyo: bigint | null | undefined): bigint[] => (typeof suyo !== "bigint" ? [] : typeof antes === "bigint" && antes !== suyo ? [suyo, antes] : [suyo]);
  return { retiro: con(retiro), premio: con(premio === null ? retiro : premio) };
}

/** Las variables del portero que miran los costos. */
export const VARIABLES_DE_LOS_COSTOS = ["COSTO_RETIRO", "COSTO_PREMIO", "COSTO_RETIRO_ANTES"] as const;

/**
 * Lo que frena el build por los dos costos (`VITE_PREMIO_COSTO` y `VITE_RETIRO_COSTO_ANTES`), en español y sin los valores.
 * `portero` son las variables del portero de la red principal, o `null` si no se pudieron leer. Con las dos vacías, y también en el
 * portero, no mira nada. Si no, cada una tiene que estar bien escrita, con el costo del retiro cobrándose, y el portero del
 * repositorio tiene que aceptar lo que el sitio va a cobrar en cada forma: si no, nadie podría mandar ni retirar. El costo de antes
 * del sitio es el mismo que el del portero, que es el último en sacarlo. Un sitio que ya cobra otro número mientras el portero sigue
 * con el de antes tiene que decir cuál era, o `0` si el cambio terminó: vacío, un evento pagado con el de antes le parecería sin pagar.
 */
export function problemasDeLosDosCostos(env: Entorno, portero: Readonly<Record<string, string | undefined>> | null): string[] {
  const problemas: string[] = [];
  const mira = ["VITE_PREMIO_COSTO", "VITE_RETIRO_COSTO_ANTES"].filter((k) => montoDe(env[k]) !== null && !(k === "VITE_RETIRO_COSTO_ANTES" && cambioTerminado(env)));
  const enElPortero = portero !== null && [portero.COSTO_PREMIO, portero.COSTO_RETIRO_ANTES].some((x) => montoDe(x) !== null);
  if (mira.length === 0 && !enElPortero) return [];
  for (const k of mira) {
    if (montoDe(env[k]) === undefined) {
      problemas.push(`${k} está mal escrita: va un monto en dólares con punto, mayor que cero y hasta ${TOPE_DEL_COSTO / STROOPS_POR_DOLAR} dólares, sin letras y sin coma.`);
    }
  }
  const retiro = costoDelRetiro(env);
  if (retiro === null) {
    if (mira.length > 0) problemas.push(`${mira.join(" y ")} va con el costo del retiro cobrándose (VITE_RETIRO_COSTO y VITE_RETIRO_CUENTA): sin él no se cobra nada.`);
    return problemas;
  }
  if (problemas.length > 0) return problemas;
  if (portero === null) return ["No se pudo leer workers/patrocinio/wrangler.toml: sin él no se puede comprobar que el portero acepte los costos del sitio."];
  const acepta = costosDelPortero(portero);
  for (const forma of ["retiro", "premio"] as const) {
    const [deAhora] = costosDelBuild(env, forma);
    if (deAhora === undefined || !acepta[forma].includes(deAhora)) {
      problemas.push(
        `El portero (workers/patrocinio/wrangler.toml) no acepta el costo que el sitio cobra ${forma === "premio" ? "al mandar un premio" : "al retirar"}: ` +
          "primero se despliega el portero, con el costo de antes en COSTO_RETIRO_ANTES (docs/operacion.md).",
      );
    }
  }
  if (problemas.length > 0) return problemas;
  const antes = costoDeAntes(env);
  const delPortero = montoDe(portero.COSTO_RETIRO_ANTES);
  const yaCobraOtro = (["retiro", "premio"] as const).some((forma) => costosDelBuild(env, forma)[0] !== delPortero);
  if (antes === null && !cambioTerminado(env) && typeof delPortero === "bigint" && yaCobraOtro) {
    problemas.push(
      "Falta VITE_RETIRO_COSTO_ANTES: el portero (workers/patrocinio/wrangler.toml) sigue tomando el costo de antes en COSTO_RETIRO_ANTES. " +
        "Va el mismo monto, o 0 si el cambio ya terminó (docs/operacion.md).",
    );
  }
  if (antes !== null && antes !== delPortero) {
    problemas.push(
      "VITE_RETIRO_COSTO_ANTES no es el COSTO_RETIRO_ANTES del portero (workers/patrocinio/wrangler.toml): tiene que ser el mismo monto, " +
        "y al terminar el cambio se saca primero del sitio (docs/operacion.md).",
    );
  }
  return problemas;
}
