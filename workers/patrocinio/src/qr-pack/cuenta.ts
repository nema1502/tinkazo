/**
 * La cuenta para pagar de una persona, del lado del servicio. Nace una sola vez, con las huellas que tenga activas ese día y en ese orden, y
 * no cambia nunca: el proveedor no acepta otra para el mismo usuario, y una cuenta nueva dejaría atrás lo que quedó en la vieja.
 *
 * Nace al calcularla. En la red se abre recién cuando hay algo para cobrar (`cobrador.ts`).
 */
import { cuentaDe, duenoDe } from "../../../../src/cuenta-para-pagar/direccion";
import { deBase64url } from "../../../../src/llave/contrato-portero";
import type { Sql } from "../cupos";
import type { Dueno, FilaCuenta, LibroDePacks } from "./libro";

const MAX_DUENOS = 20;

/** Las huellas activas de esa persona, la más vieja primero. Una que no se puede leer no se usa. */
export function duenosDe(sql: Sql, persona: string): Dueno[] {
  return sql
    .exec("SELECT credencial, pub, etiqueta FROM cuentas_llave WHERE persona = ? AND estado = 'activa' ORDER BY creada, pub LIMIT ?", persona, MAX_DUENOS)
    .toArray()
    .flatMap((f) => {
      const llave = deBase64url(f.pub);
      if (llave?.length !== 65 || llave[0] !== 4) return [];
      return [{ credencial: String(f.credencial), pub: duenoDe(llave), aparato: f.etiqueta === "compu" ? ("compu" as const) : ("celular" as const) }];
    });
}

/** El usuario de esa persona en el proveedor: siempre el mismo, y no dice quién es. */
export async function usuarioDe(nombre: string, persona: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cuenta para pagar|${persona}`)));
  return `${nombre}_${[...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** La cuenta de esa persona, y si no tiene, nace. Null sin ninguna huella. */
export async function laCuentaDe(persona: string, d: { sql: Sql; libro: LibroDePacks; nombre: string }, ahora: number): Promise<FilaCuenta | null> {
  const ya = d.libro.cuenta(persona);
  if (ya) return ya;
  const externo = await usuarioDe(d.nombre, persona);
  const mientras = d.libro.cuenta(persona);
  if (mientras) return mientras;
  const duenos = duenosDe(d.sql, persona);
  if (!duenos.length) return null;
  d.libro.nacerCuenta({ persona, cuenta: cuentaDe(duenos.map((x) => x.pub)), duenos, externo }, ahora);
  return d.libro.cuenta(persona);
}
