/**
 * La cuenta para pagar de una persona, del lado del servicio. Nace con las huellas que tenga activas ese día y en ese orden, y desde que se usa no
 * cambia sola: una cuenta nueva dejaría atrás lo que quedó en la vieja. Cambia en tres casos, y la de antes queda guardada con lo que tenga:
 *
 *  - Nadie la usó todavía y esa persona sumó o sacó un aparato.
 *  - Uno de los que la abren se marcó perdido, y no hay en ella nada a medias ni plata que se pueda mandar. Unos centavos sueltos no la retienen.
 *  - Lo pide la persona y lo hace quien opera (`cambiarla`): perdió el aparato y no lo marcó, o le quedó algo adentro.
 *
 * El proveedor no acepta otra cuenta para el mismo usuario, así que cada cuenta va con el suyo. Con las mismas huellas vuelve la misma cuenta, y
 * con ella su usuario de antes.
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

/** El usuario de esa persona en el proveedor: uno por cada cuenta que tuvo, y no dice quién es. `antes`: cuántas tuvo antes de esta. */
export async function usuarioDe(nombre: string, persona: string, antes = 0): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cuenta para pagar|${persona}${antes ? `|${antes}` : ""}`)));
  return `${nombre}_${[...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Cuáles de esas huellas se marcaron perdidas: no autorizan nada más desde acá, aunque en la red la cuenta las siga aceptando. */
export function perdidas(sql: Sql, duenos: readonly Dueno[]): string[] {
  const con = (d: Dueno, estado: string): boolean => sql.exec("SELECT 1 AS n FROM cuentas_llave WHERE credencial = ? AND estado = ? LIMIT 1", d.credencial, estado).toArray().length > 0;
  return duenos.filter((d) => con(d, "perdida") && !con(d, "activa")).map((d) => d.credencial);
}

/** A esa cuenta no la abre nadie más que un aparato perdido: nada que entre ahí se puede confirmar. */
export const todosPerdidos = (sql: Sql, duenos: readonly Dueno[]): boolean => perdidas(sql, duenos).length === duenos.length;

const lasMismas = (a: readonly Dueno[], b: readonly Dueno[]): boolean => a.length === b.length && a.every((x) => b.some((y) => y.pub === x.pub));

interface DeDonde {
  sql: Sql;
  libro: LibroDePacks;
  nombre: string;
  miradaMs: number;
  /** Con menos que esto adentro no hay nada que se pueda mandar: no retiene la cuenta. */
  resto: number;
  transaccion: <T>(f: () => T) => T;
}

/** La que tiene sirve, o no se puede cambiar ahora. */
function sigueSirviendo(c: FilaCuenta, d: DeDonde, ahora: number): boolean {
  if (lasMismas(c.duenos, duenosDe(d.sql, c.persona))) return true;
  if (d.libro.cuentaSinUsar(c.persona)) return false;
  return c.saldo >= d.resto || perdidas(d.sql, c.duenos).length === 0 || d.libro.frenaElCambio(c.persona, ahora, d.miradaMs) !== null;
}

/** La que tiene se dejaría por otra en la próxima compra: antes hay que saber que no le queda nada adentro. */
export function seVaACambiar(persona: string, d: DeDonde, ahora: number): boolean {
  const c = d.libro.cuenta(persona);
  return c !== null && !sigueSirviendo(c, d, ahora) && duenosDe(d.sql, persona).length > 0;
}

/** La cuenta de esa persona, y si no tiene, nace. Null sin ninguna huella que la pueda abrir. */
export async function laCuentaDe(persona: string, d: DeDonde, ahora: number): Promise<FilaCuenta | null> {
  const laQueSirve = (): FilaCuenta | null => {
    const ya = d.libro.cuenta(persona);
    return ya && sigueSirviendo(ya, d, ahora) ? ya : null;
  };
  const sirve = laQueSirve();
  if (sirve) return sirve;
  const externo = await usuarioDe(d.nombre, persona, d.libro.cuentasDeAntes(persona) + (d.libro.cuenta(persona) ? 1 : 0));
  // Dejar la de antes y hacer la nueva es una sola jugada, mirando otra vez: en el medio pudo entrar un pago.
  return d.transaccion(() => {
    const otra = laQueSirve();
    if (otra) return otra;
    const ya = d.libro.cuenta(persona);
    const duenos = duenosDe(d.sql, persona);
    if (!duenos.length) return ya && !todosPerdidos(d.sql, ya.duenos) ? ya : null;
    if (ya) d.libro.jubilarCuenta(persona, null, ahora);
    d.libro.nacerCuenta({ persona, cuenta: cuentaDe(duenos.map((x) => x.pub)), duenos, externo }, ahora);
    return d.libro.cuenta(persona);
  });
}

/**
 * Lo que frena que quien opera la cambie, o las compras que quedaron para mirar si se cambió. `dejar`: ya se sabe que lo que tiene adentro queda ahí,
 * también lo de una compra que esperaba la huella de ese aparato.
 */
export function cambiarla(persona: string, d: DeDonde, dejar: boolean, ref: string, ahora: number): { motivo: string; desde?: number; saldo?: number } | string[] {
  const c = d.libro.cuenta(persona);
  if (!c) return { motivo: "sin-cuenta" };
  const frena = d.libro.frenaElCambio(persona, ahora, d.miradaMs, true);
  if (frena) return frena;
  if (lasMismas(c.duenos, duenosDe(d.sql, persona))) return { motivo: "mismas-huellas" };
  if (!dejar && (c.saldo > 0 || d.libro.enToque(persona) !== null)) return { motivo: "tiene-saldo", saldo: c.saldo };
  const quedan = d.libro.sinSuAparato(persona, ref, ahora);
  d.libro.jubilarCuenta(persona, ref, ahora);
  return quedan;
}
