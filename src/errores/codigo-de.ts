/**
 * Del texto que se mostró a su código (issue 525). La clave la da quien eligió la frase, así lo que se lee y lo que se avisa
 * salen del mismo lugar. Un mismo texto puede tener varias causas: ahí el error dice cuál.
 */
import { type Codigo, claseDe, codigoDeLaClave } from "../../workers/enlaces/src/errores";
import { esCorteDeRed } from "./limpiar";

/** La clave más fina de un no del portero del patrocinio, que la pantalla junta en una sola frase. */
function claveDelPortero(e: unknown): string | null {
  const x = e as { name?: unknown; motivo?: unknown } | null | undefined;
  if (typeof x !== "object" || x === null || x.name !== "ErrorPortero") return null;
  // El tope por conexión y el origen que el portero no conoce: se leen igual que otros y se arreglan distinto.
  if (x.motivo === "cupo-ip") return "portero-cupo-ip";
  return x.motivo === "origen" ? "portero-origen" : null;
}

/** El código de una clave, o `null` si no se avisa: es de la persona o del negocio (`sin-codigo.ts`). */
export function codigoDe(clave: string, e: unknown, enLinea: boolean): Codigo | null {
  let fina = clave;
  try {
    fina = claveDelPortero(e) ?? clave;
  } catch {
    /* un error que lanza al leerlo: vale la clave de la pantalla */
  }
  const codigo = codigoDeLaClave(fina);
  if (codigo === null) return null;
  const corte = esCorteDeRed(e);
  // Sin internet no hay otra causa que buscar, salvo en lo grave.
  if (!enLinea && (corte || codigo === "CEL-07") && claseDe(codigo) !== "grave") return "RED-03";
  // El celular dice que no hay conexión también cuando falla el código: si de verdad no contestó la sala, es otro.
  return codigo === "CEL-01" && corte ? "CEL-07" : codigo;
}
