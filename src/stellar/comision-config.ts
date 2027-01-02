import type { CobroDelEvento } from "../campana/cobro-evento";
import { DOLAR } from "../campana/comision-cuenta";
import { costoDeAntes, costoDelPremio } from "./costos-config";
import { leerBolivianos, leerElCobroDelEvento } from "./evento-config";
import { costoDelRetiro, cuentaDelRetiro, leerLaCuenta } from "./retiro-config";

/**
 * La configuración de lo que Tinkazo le cobra a una empresa por su sorteo, antes de abrir la inscripción. Son tres variables del
 * build y van juntas:
 *
 * - `VITE_EVENTO_EMPRESA_PRECIO` y `VITE_EVENTO_EMPRESA_PERSONAS`: lo que cuesta, siempre lo mismo, y hasta cuántas personas
 *   (`evento-config.ts`). Los mismos números que la sala.
 * - `VITE_COMISION_CUENTA`: la cuenta de Tinkazo que recibe el cobro. Una cuenta común que no es la de cobros del portero
 *   ni ninguna otra suya. Su dirección no se escribe en el código: sale solo de esta variable.
 *
 * El cobro viaja por el camino del retiro (`VITE_RETIRO_COSTO`, `retiro-config.ts`): una transacción con dos pagos. Por eso el precio
 * no puede bajar de lo que el retiro permite (el costo más 1 dólar), y sin el costo del retiro configurado no hay cobro. Sin las tres
 * variables no se cobra y nada cambia en ninguna pantalla.
 *
 * Es un archivo sin nada del navegador a propósito: lo lee también `vite.config.ts`.
 */

type Entorno = Record<string, unknown>;

/** Lo que el sitio necesita para cobrar: el precio y su tope de personas, la cuenta que recibe, el costo del retiro y la cuenta de cobros. */
export interface ConfigDeComision extends CobroDelEvento {
  cuenta: string;
  costo: bigint;
  cobros: string;
  /** El mismo precio en bolivianos, si se dice (`VITE_EVENTO_EMPRESA_BS`). Nada se cobra con este número. */
  bolivianos?: number;
  /** Lo que cuesta mandar cada premio, si no es lo mismo que retirar (`costos-config.ts`). */
  costoPremio?: bigint;
  /** El costo del retiro que había antes de un cambio, mientras dura: un evento que se pagó con él también está pagado. */
  costoAntes?: bigint;
  /** El costo de mandar un premio que había antes de un cambio, mientras dura: con lo cargado para ese alcanza para mandarlos. */
  costoPremioAntes?: bigint;
}

/**
 * La configuración del cobro, o `null` si está apagada: sin alguna de las tres variables, con una fuera de forma, sin el costo
 * del retiro, con la cuenta igual a la de cobros o con un precio que el camino del retiro no puede pagar. Con cualquier cosa
 * rara devuelve `null` y el panel queda como hoy: lo que el build no deja salir, tampoco prende acá.
 */
export function comisionDelBuild(env: Entorno): ConfigDeComision | null {
  const cuenta = leerLaCuenta(env.VITE_COMISION_CUENTA);
  if (cuenta.tipo !== "valida") return null;
  const costo = costoDelRetiro(env);
  const cobros = cuentaDelRetiro(env);
  if (costo === null || cobros === null || cuenta.cuenta === cobros) return null;
  const cobro = leerElCobroDelEvento({ precio: env.VITE_EVENTO_EMPRESA_PRECIO, personas: env.VITE_EVENTO_EMPRESA_PERSONAS }, costo);
  if (cobro === null) return null;
  const premio = costoDelPremio(env);
  // Mandar un premio con un costo que no se entiende: el cobro queda apagado, como con cualquier otra cosa rara.
  if (premio === null) return null;
  const antes = costoDeAntes(env);
  const bolivianos = leerBolivianos(env.VITE_EVENTO_EMPRESA_BS);
  return {
    ...cobro,
    ...(bolivianos === null ? {} : { bolivianos }),
    cuenta: cuenta.cuenta,
    costo,
    cobros,
    ...(premio !== costo ? { costoPremio: premio } : {}),
    ...(antes !== null && antes !== costo ? { costoAntes: antes } : {}),
    ...(antes !== null && antes !== premio ? { costoPremioAntes: antes } : {}),
  };
}

/** Lo que paga cada sorteo y hasta cuántas personas, de la misma configuración, o `null` si no se cobra. */
export function eventoDelBuild(env: Entorno): CobroDelEvento | null {
  const c = comisionDelBuild(env);
  return c === null ? null : { precio: c.precio, personas: c.personas };
}

/**
 * Los valores de la sección `[env.mainnet.vars]` de `workers/patrocinio/wrangler.toml` que se piden, leídos del texto. Solo
 * lee: no escribe ni toca el archivo. Lo que no está queda fuera. La sala tiene los suyos en otra sección, `vars`.
 */
export function variablesDelPorteroEnElToml(toml: string, nombres: readonly string[], deLaSeccion = "env.mainnet.vars"): Record<string, string> {
  const salida: Record<string, string> = {};
  let seccion = "";
  for (const linea of toml.split(/\r?\n/)) {
    const encabezado = /^\s*\[{1,2}([^\]]+)\]{1,2}\s*(?:#.*)?$/.exec(linea);
    if (encabezado) {
      seccion = (encabezado[1] ?? "").trim();
      continue;
    }
    if (seccion !== deLaSeccion) continue;
    const valor = /^\s*([A-Z0-9_]+)\s*=\s*"([^"]*)"/.exec(linea);
    const nombre = valor?.[1];
    if (valor && nombre !== undefined && nombres.includes(nombre)) salida[nombre] = (valor[2] ?? "").trim();
  }
  return salida;
}

/** Las cuentas del portero de la red principal (la patrocinadora, la de cobros y la sorteadora), sin las vacías. */
export function cuentasDelPorteroEnElToml(toml: string): string[] {
  const v = variablesDelPorteroEnElToml(toml, ["CUENTA_PATROCINADORA", "CUENTA_COBROS", "CUENTA_SORTEADORA"]);
  return Object.values(v).filter((c) => c !== "");
}

/** El costo del retiro que exige el portero, en stroops, leído de `COSTO_RETIRO`, o `null` si no está o no tiene forma. */
export function costoDelRetiroDelToml(toml: string): bigint | null {
  const crudo = variablesDelPorteroEnElToml(toml, ["COSTO_RETIRO"]).COSTO_RETIRO;
  if (crudo === undefined || !/^\d{1,3}(\.\d{1,7})?$/.test(crudo)) return null;
  const [enteros = "0", decimales = ""] = crudo.split(".");
  return BigInt(enteros) * DOLAR + BigInt(decimales.padEnd(7, "0"));
}

/** ¿El portero de la red principal atiende retiros? `RETIROS` en `1`. */
export const retirosDelToml = (toml: string): boolean => variablesDelPorteroEnElToml(toml, ["RETIROS"]).RETIROS === "1";
