/**
 * La revisión previa al sello (`prepararSello`), con red y mientras la lista está en pantalla: todo lo que el toque necesita
 * leer, leído antes, para que el toque no espere nada antes de pedir el desbloqueo (decisión 6 del diseño).
 *
 * - el último ledger, para el vencimiento de la firma (se relee cada 20 s con la pantalla a la vista: `refrescarLectura`; con
 *   una lectura de más de 60 s el botón vuelve a Revisando: `sigueListo`);
 * - el control en vivo de la cuenta de este aparato, contra el RPC y sin el portero (`controlEnVivo`);
 * - la llave y la credencial de la cuenta sembrada, ya en bytes.
 *
 * El acceso (los sorteos oficiales de la persona) lo consulta quien arma la pantalla con su sesión: no hace falta para firmar.
 */
import { deBase64url } from "./contrato-portero";
import { controlEnVivo } from "./control-vivo";
import { lecturaVigente, type Lectura } from "./entrada";
import type { LlaveDelAparato } from "./estado";
import type { PermisoEnLaCuenta } from "./permiso";
import type { RedDeLlave } from "./red-base";
import type { RpDeLaLlave } from "./rp";
import { leerUltimoLedger, type LlamadorRpc } from "./rpc-llave";

/** Lo que el toque necesita, ya leído. */
export interface SelloPreparado {
  fila: Readonly<RedDeLlave>;
  rp: RpDeLaLlave;
  cuenta: LlaveDelAparato;
  llave: Uint8Array;
  credencial: Uint8Array;
  lectura: Lectura;
  /** Cómo quedó el control en vivo: `archivada` sella igual (el portero restaura dentro de su tope). */
  control: "ok" | "archivada";
  /** Los permisos por horas que ya tiene la cuenta, vencidos o no (issue 850). Sin ninguno no viene. */
  permisos?: PermisoEnLaCuenta[];
}

export type ResultadoDeLaRevision =
  | { listo: SelloPreparado }
  /** La cuenta no es de esta página: otro RP ID u otra red. */
  | { falla: "otra-pagina" }
  /** El control en vivo probó que la cuenta cambió: no sella más (F5b). */
  | { falla: "alterada"; motivo: string }
  /** El RPC no contestó: se vuelve a probar (el botón sigue en Revisando). */
  | { falla: "sin-respuesta"; detalle: string };

export interface OpcionesDeLaRevision {
  fila: Readonly<RedDeLlave>;
  rp: RpDeLaLlave;
  cuenta: LlaveDelAparato;
  rpc: LlamadorRpc;
  ahora?: () => number;
  /** La hora de cierre del ledger leído, en segundos: con el reloj del aparato corrido, la ronda se elige con la hora de la red. */
  alLeerElCierre?: (cierreS: number) => Promise<void>;
}

/** Lee el último ledger y cuenta su hora de cierre, si el nodo la dio. Lo de la hora nunca hace fallar la lectura. */
async function leerConLaHora(rpc: LlamadorRpc, ahora?: () => number, alLeerElCierre?: (cierreS: number) => Promise<void>): Promise<Lectura> {
  const lectura = await leerUltimoLedger(rpc, ahora);
  if (lectura.cierre !== undefined) await alLeerElCierre?.(lectura.cierre).catch(() => undefined);
  return lectura;
}

export async function prepararSello(o: OpcionesDeLaRevision): Promise<ResultadoDeLaRevision> {
  if (o.rp.red !== o.fila.nombre || o.cuenta.rpId !== o.rp.rpId) return { falla: "otra-pagina" };
  const llave = deBase64url(o.cuenta.publicKey);
  const credencial = deBase64url(o.cuenta.credentialId);
  if (!llave || !credencial) return { falla: "otra-pagina" };
  const [lectura, control] = await Promise.allSettled([leerConLaHora(o.rpc, o.ahora, o.alLeerElCierre), controlEnVivo({ cuenta: o.cuenta.cuenta, fila: o.fila, llave, credencial }, o.rpc)]);
  if (control.status === "rejected") return { falla: "sin-respuesta", detalle: "control" };
  const c = control.value;
  // Primero lo que prueba una alteración, aunque el ledger no haya contestado.
  if (c.estado === "alterada") return { falla: "alterada", motivo: c.motivo };
  if (c.estado === "sin-respuesta") return { falla: "sin-respuesta", detalle: c.detalle };
  if (lectura.status === "rejected") return { falla: "sin-respuesta", detalle: "ledger" };
  return { listo: { fila: o.fila, rp: o.rp, cuenta: o.cuenta, llave, credencial, lectura: lectura.value, control: c.estado, ...(c.permisos ? { permisos: c.permisos } : {}) } };
}

/** El mismo sello preparado con el último ledger leído de nuevo (cada 20 s con la pantalla a la vista). */
export async function refrescarLectura(p: SelloPreparado, rpc: LlamadorRpc, ahora?: () => number, alLeerElCierre?: (cierreS: number) => Promise<void>): Promise<SelloPreparado> {
  return { ...p, lectura: await leerConLaHora(rpc, ahora, alLeerElCierre) };
}

/** Si el sello preparado todavía se puede firmar: la lectura del ledger tiene 60 s o menos. */
export const sigueListo = (p: SelloPreparado, ahoraMs: number): boolean => lecturaVigente(p.lectura, ahoraMs);
