/**
 * El permiso por horas (issue 850), la parte pura: sin red, sin WebCrypto y sin nada del navegador. La importan el sitio, para
 * armar y firmar, y el portero, para leer lo que llega, así los dos lados nunca lo entienden distinto.
 *
 * Qué es: una regla más de la cuenta de sellar, que la persona autoriza una sola vez con su huella. La regla dice que una llave
 * del navegador (Ed25519, que no se puede sacar del aparato) puede firmar por la cuenta, y solo:
 *
 *   - para llamar al contrato oficial del sorteo (`CallContract(contrato)`): ni mover plata, ni cambiar la cuenta, ni otra cosa;
 *   - hasta un ledger fijo, unas doce horas después (`VIDA_DEL_PERMISO_LEDGERS`): lo vence la red, no Tinkazo;
 *   - con un solo firmante, el verificador Ed25519 publicado de la red, y sin políticas.
 *
 * Abrir es `add_context_rule` y renovar es `update_context_rule_valid_until`, las dos sobre la cuenta misma y firmadas con la
 * passkey (la regla 0). Nada más se acepta: `leerLlamadaDePermiso` vuelve a armar la llamada con lo que leyó y exige los mismos
 * bytes, así que un campo distinto, de más o en otro orden no pasa.
 *
 * Los números de regla de la cuenta no se reusan y nadie las saca, así que son 0, 1, 2 y así. La cuenta guarda las vencidas: por
 * eso hay un tope de cuántas se abren (`MAX_PERMISOS_ABIERTOS`), y al llegar se sigue sellando con la huella.
 */
import { Address, Keypair, StrKey, xdr } from "@stellar/stellar-sdk/base";
import { ErrorDeFirma, bytesDe, credencialesDe, entradaFirmada, firmaDeLaEntrada, mapaCon, resumenDeEntrada, simboloDe } from "./firma";
import type { RedDeLlave } from "./red-base";

/** Cuánto dura un permiso, en ledgers: unas doce horas, a uno cada cinco segundos. */
export const VIDA_DEL_PERMISO_LEDGERS = 8_640;
/** Lo que un permiso puede pasarse de esa vida: el sitio y el portero leen el ledger en momentos distintos. */
export const HOLGURA_DEL_PERMISO_LEDGERS = 60;
/**
 * Cuánto puede ir atrás el nodo que contesta sin que un permiso de los nuestros parezca más largo de lo que es: un día. Dar una
 * cuenta por alterada no tiene vuelta, así que es holgado a propósito.
 */
export const MARGEN_DE_UN_NODO_ATRASADO_LEDGERS = 17_280;
/** Lo mínimo que le tiene que quedar a un permiso que se abre o se renueva: menos no sirve para nada. */
export const MINIMO_DEL_PERMISO_LEDGERS = 120;
/** Cuántos permisos se le abren a una cuenta en toda su vida. Renovar no cuenta. */
export const MAX_PERMISOS_ABIERTOS = 8;
/** Con cuántas reglas de permiso una cuenta sigue siendo la de siempre para el control en vivo. */
export const MAX_REGLAS_DE_PERMISO = 10;
/** El nombre de la regla en la cuenta (hasta 20 bytes). */
export const NOMBRE_DEL_PERMISO = "tinkazo";
export const ABRIR_PERMISO = "add_context_rule";
export const RENOVAR_PERMISO = "update_context_rule_valid_until";
const LARGO_LLAVE_DEL_PERMISO = 32;
const LARGO_FIRMA_DEL_PERMISO = 64;

/** Lo que el permiso necesita de la fila de la red. */
export type FilaDelPermiso = Pick<RedDeLlave, "contrato" | "verificadorPermiso">;
/** Lo que hace falta para leer las reglas que ya están en una cuenta: también las que nombran un contrato o un verificador de antes. */
export type FilaParaLeerPermisos = FilaDelPermiso & Pick<RedDeLlave, "otrosContratos" | "otrosVerificadoresPermiso">;

/** Una regla de permiso como está en la cuenta. */
export interface PermisoEnLaCuenta {
  /** Su número de regla (de 1 en adelante). */
  regla: number;
  /** La llave pública Ed25519 del navegador que puede firmar: 32 bytes. */
  llave: Uint8Array;
  /** El último ledger en que vale. */
  vence: number;
  /** Nombra otro contrato oficial del sorteo, u otro verificador de los nuestros: no sirve para sellar, y tampoco altera la cuenta. */
  deAntes?: true;
}

const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
const esLedger = (n: number): boolean => Number.isSafeInteger(n) && n >= 1 && n <= 0xffffffff;
const esRegla = (n: number): boolean => Number.isSafeInteger(n) && n >= 1 && n <= 0xffffffff;
const direccion = (contrato: string): xdr.ScVal => xdr.ScVal.scvAddress(Address.fromString(contrato).toScAddress());

/** El firmante del permiso: `External(verificador Ed25519, llave)`. */
export function firmanteDelPermiso(verificador: string, llave: Uint8Array): xdr.ScVal {
  if (!StrKey.isValidContract(verificador)) throw new ErrorDeFirma("verificador");
  if (llave.length !== LARGO_LLAVE_DEL_PERMISO) throw new ErrorDeFirma("llave");
  return xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), direccion(verificador), xdr.ScVal.scvBytes(Uint8Array.from(llave))]);
}

/** Si un permiso sirve para firmar algo que vence en `hasta`, visto en `ledger`: es del contrato vigente, sigue vivo y no dura más de lo que se abre. */
export function permisoUsable(p: Pick<PermisoEnLaCuenta, "vence" | "deAntes">, ledger: number, hasta: number): boolean {
  return !p.deAntes && p.vence >= hasta && p.vence >= ledger && p.vence <= ledger + VIDA_DEL_PERMISO_LEDGERS + HOLGURA_DEL_PERMISO_LEDGERS;
}

// ---------- abrir y renovar ----------

/** Lo que pide una llamada de permiso: abrir uno para una llave, o estirar el que ya está. */
export type PedidoDePermisoLeido = { que: "abrir"; llave: Uint8Array; hasta: number } | { que: "renovar"; regla: number; hasta: number };

/** La llamada a la cuenta que abre o renueva el permiso, con sus argumentos exactos. */
export function llamadaDelPermiso(fila: FilaDelPermiso, cuenta: string, p: PedidoDePermisoLeido): xdr.InvokeContractArgs {
  if (!StrKey.isValidContract(cuenta)) throw new ErrorDeFirma("cuenta");
  if (!esLedger(p.hasta)) throw new ErrorDeFirma("vencimiento");
  const contractAddress = Address.fromString(cuenta).toScAddress();
  if (p.que === "renovar") {
    if (!esRegla(p.regla)) throw new ErrorDeFirma("reglas");
    return new xdr.InvokeContractArgs({ contractAddress, functionName: RENOVAR_PERMISO, args: [xdr.ScVal.scvU32(p.regla), xdr.ScVal.scvU32(p.hasta)] });
  }
  return new xdr.InvokeContractArgs({
    contractAddress,
    functionName: ABRIR_PERMISO,
    args: [
      xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("CallContract"), direccion(fila.contrato)]),
      xdr.ScVal.scvString(NOMBRE_DEL_PERMISO),
      xdr.ScVal.scvU32(p.hasta),
      xdr.ScVal.scvVec([firmanteDelPermiso(fila.verificadorPermiso, p.llave)]),
      xdr.ScVal.scvMap([]),
    ],
  });
}

export interface PermisoArmado {
  func: xdr.HostFunction;
  /** La entrada sin firmar: credenciales V2 de la cuenta, el nonce, vencimiento 0 y firma vacía. */
  entrada: xdr.SorobanAuthorizationEntry;
  nonce: bigint;
}

/** La llamada y su entrada de autorización, sin firmar y sin red. La firma la passkey, con la regla 0. */
export function armarPermiso(fila: FilaDelPermiso, cuenta: string, p: PedidoDePermisoLeido, nonce: bigint): PermisoArmado {
  if (BigInt.asIntN(64, nonce) !== nonce) throw new ErrorDeFirma("nonce");
  const llamada = llamadaDelPermiso(fila, cuenta, p);
  const credenciales = new xdr.SorobanAddressCredentials({ address: Address.fromString(cuenta).toScAddress(), nonce, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() });
  return {
    func: xdr.HostFunction.hostFunctionTypeInvokeContract(llamada),
    entrada: new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(credenciales),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(llamada), subInvocations: [] }),
    }),
    nonce,
  };
}

/** Lo que pide una llamada, o null si no es byte a byte una de las dos que arma `llamadaDelPermiso` para esta cuenta y esta red. */
export function leerLlamadaDePermiso(fila: FilaDelPermiso, cuenta: string, llamada: xdr.InvokeContractArgs): PedidoDePermisoLeido | null {
  const args = llamada.args;
  let p: PedidoDePermisoLeido | null = null;
  switch (String(llamada.functionName)) {
    case ABRIR_PERMISO: {
      const hasta = args[2];
      const firmantes = args[3];
      const firmante = firmantes?.type === "scvVec" ? firmantes.vec?.[0] : undefined;
      const llave = bytesDe(firmante?.type === "scvVec" ? firmante.vec?.[2] : undefined);
      if (hasta?.type === "scvU32" && llave) p = { que: "abrir", llave, hasta: hasta.u32 };
      break;
    }
    case RENOVAR_PERMISO: {
      const [regla, hasta] = args;
      if (regla?.type === "scvU32" && hasta?.type === "scvU32") p = { que: "renovar", regla: regla.u32, hasta: hasta.u32 };
      break;
    }
  }
  if (!p) return null;
  try {
    return iguales(llamadaDelPermiso(fila, cuenta, p).toXdr(), llamada.toXdr()) ? p : null;
  } catch {
    return null;
  }
}

// ---------- la regla que quedó en la cuenta ----------

/**
 * Lo que devolvió `get_context_rule(id)` para una regla que no es la 0: el permiso, o el motivo por el que no lo es. Se exige la
 * forma con que la abre Tinkazo: solo llamadas al contrato oficial, con vencimiento, sin políticas y un solo firmante Ed25519 del
 * verificador publicado. Cualquier otra regla es una cuenta alterada. `permiso-ilegible` si no se decodifica (es de ese nodo).
 *
 * El contrato o el verificador pueden ser otro de los oficiales de la red (`otrosContratos`): la cuenta guarda las reglas viejas para
 * siempre, y el día que cambia el contrato vigente no puede quedar alterada por haber sorteado antes. Esas vuelven con `deAntes`.
 *
 * `ledger` es el último que se leyó de la red, o null si no se supo: con él, un vencimiento más lejos de lo que Tinkazo abre
 * nunca (`VIDA_DEL_PERMISO_LEDGERS`) tampoco es un permiso. Uno vencido sí: la cuenta los guarda.
 */
export function leerReglaDePermiso(retornoXdr: string, regla: number, fila: FilaParaLeerPermisos, ledger: number | null = null): { permiso: PermisoEnLaCuenta } | { motivo: string } {
  let v: xdr.ScVal;
  try {
    v = xdr.ScVal.fromXdr(retornoXdr, "base64");
  } catch {
    return { motivo: "permiso-ilegible" };
  }
  if (v.type !== "scvMap" || !v.map) return { motivo: "permiso-otra-forma" };
  const campos = new Map<string, xdr.ScVal>();
  for (const e of v.map) {
    const nombre = simboloDe(e.key);
    if (nombre === null || campos.has(nombre)) return { motivo: "permiso-otra-forma" };
    campos.set(nombre, e.val);
  }
  const vacio = (x: xdr.ScVal | undefined): boolean => x?.type === "scvVec" && x.vec?.length === 0;
  const id = campos.get("id");
  if (id?.type !== "scvU32" || id.u32 !== regla) return { motivo: "permiso-otro-id" };
  const tipo = campos.get("context_type");
  if (tipo?.type !== "scvVec" || !tipo.vec || tipo.vec.length !== 2 || simboloDe(tipo.vec[0]) !== "CallContract") return { motivo: "permiso-otro-tipo" };
  const nombrado = (tipo.vec[1] as xdr.ScVal).toXdr();
  const contrato = [fila.contrato, ...fila.otrosContratos].find((c) => iguales(nombrado, direccion(c).toXdr()));
  if (contrato === undefined) return { motivo: "permiso-otro-contrato" };
  const vence = campos.get("valid_until");
  if (vence?.type !== "scvU32") return { motivo: "permiso-sin-vencimiento" };
  if (ledger !== null && vence.u32 > ledger + VIDA_DEL_PERMISO_LEDGERS + HOLGURA_DEL_PERMISO_LEDGERS + MARGEN_DE_UN_NODO_ATRASADO_LEDGERS) return { motivo: "permiso-vence-lejos" };
  const idsDePolitica = campos.get("policy_ids");
  if (!vacio(campos.get("policies")) || (idsDePolitica !== undefined && !vacio(idsDePolitica))) return { motivo: "permiso-politicas" };
  const firmantes = campos.get("signers");
  if (firmantes?.type !== "scvVec" || !firmantes.vec || firmantes.vec.length !== 1) return { motivo: "permiso-firmantes" };
  const unico = firmantes.vec[0] as xdr.ScVal;
  const llave = bytesDe(unico.type === "scvVec" ? unico.vec?.[2] : undefined);
  if (!llave || llave.length !== LARGO_LLAVE_DEL_PERMISO) return { motivo: "permiso-otro-firmante" };
  const verificador = [fila.verificadorPermiso, ...fila.otrosVerificadoresPermiso].find((v) => iguales(unico.toXdr(), firmanteDelPermiso(v, llave).toXdr()));
  if (verificador === undefined) return { motivo: "permiso-otro-firmante" };
  const deAntes = contrato !== fila.contrato || verificador !== fila.verificadorPermiso;
  return { permiso: { regla, llave, vence: vence.u32, ...(deAntes ? { deAntes } : {}) } };
}

/**
 * Cuántas reglas dice `get_context_rules_count()` si son la de siempre más algún permiso (de 2 a `MAX_REGLAS_DE_PERMISO` + 1), o
 * null: con otra cantidad decide `revisarCantidadDeReglas` como siempre.
 */
export function reglasConPermisos(retornoXdr: string): number | null {
  try {
    const v = xdr.ScVal.fromXdr(retornoXdr, "base64");
    return v.type === "scvU32" && v.u32 >= 2 && v.u32 <= MAX_REGLAS_DE_PERMISO + 1 ? v.u32 : null;
  } catch {
    return null;
  }
}

// ---------- firmar con el permiso ----------

/** Con qué regla dice una entrada que se firmó, si es una sola y no es la 0 (o sea, con un permiso). Si no, null. */
export function reglaDeLaFirma(entrada: xdr.SorobanAuthorizationEntry): number | null {
  const [reglas] = mapaCon(credencialesDe(entrada)?.credenciales.signature, ["context_rule_ids", "signers"]) ?? [];
  if (reglas?.type !== "scvVec" || reglas.vec?.length !== 1) return null;
  const unica = reglas.vec[0];
  return unica?.type === "scvU32" && unica.u32 > 0 ? unica.u32 : null;
}

/** Lo mismo, con la entrada en base64. null también si no se lee. */
export function reglaDeLaFirmaEnXdr(auth: string): number | null {
  try {
    return reglaDeLaFirma(xdr.SorobanAuthorizationEntry.fromXdr(auth, "base64"));
  } catch {
    return null;
  }
}

/** Los 32 bytes que firma la llave del navegador para esta entrada, con la regla del permiso. */
export const resumenConPermiso = (entrada: xdr.SorobanAuthorizationEntry, vence: number, passphrase: string, regla: number): Uint8Array => resumenDeEntrada(entrada, vence, passphrase, [regla]).resumen;

/** La entrada con la firma del permiso puesta: la regla, el firmante y los 64 bytes de la firma, tal cual. */
export function entradaConPermiso(entrada: xdr.SorobanAuthorizationEntry, vence: number, f: { verificador: string; regla: number; llave: Uint8Array; firma: Uint8Array }): xdr.SorobanAuthorizationEntry {
  if (!esRegla(f.regla)) throw new ErrorDeFirma("reglas");
  if (f.firma.length !== LARGO_FIRMA_DEL_PERMISO) throw new ErrorDeFirma("firma-64");
  return entradaFirmada(entrada, vence, firmaDeLaEntrada(firmanteDelPermiso(f.verificador, f.llave), Uint8Array.from(f.firma), [f.regla]));
}

/** Una firma hecha con el permiso, leída de su entrada. */
export interface FirmaDePermisoLeida {
  regla: number;
  llave: Uint8Array;
}

/**
 * La firma de una entrada hecha con un permiso, comprobada sin red: una sola regla que no es la 0, un solo firmante del
 * verificador Ed25519 de la red con 32 bytes de llave, y una firma de 64 bytes que verifica sobre el resumen de ESTA entrada. Si
 * algo no cierra, el motivo. Que esa llave tenga un permiso vivo en la cuenta lo dice la red (`leerReglaDePermiso`), no esto.
 */
export function comprobarFirmaDePermiso(entrada: xdr.SorobanAuthorizationEntry, o: { cuenta: string; passphrase: string; verificador: string }): { ok: true; firma: FirmaDePermisoLeida } | { ok: false; motivo: string } {
  const mal = (motivo: string) => ({ ok: false as const, motivo });
  const c = credencialesDe(entrada);
  const regla = reglaDeLaFirma(entrada);
  const [, firmantes] = mapaCon(c?.credenciales.signature, ["context_rule_ids", "signers"]) ?? [];
  if (!c || regla === null || firmantes?.type !== "scvMap" || firmantes.map?.length !== 1) return mal("forma");
  const unico = firmantes.map[0] as xdr.ScMapEntry;
  const llave = bytesDe(unico.key.type === "scvVec" ? unico.key.vec?.[2] : undefined);
  const firma = bytesDe(unico.val);
  if (!llave || llave.length !== LARGO_LLAVE_DEL_PERMISO || !firma || firma.length !== LARGO_FIRMA_DEL_PERMISO) return mal("forma");
  if (!iguales(unico.key.toXdr(), firmanteDelPermiso(o.verificador, llave).toXdr())) return mal("verificador");
  try {
    const r = resumenDeEntrada(entrada, c.credenciales.signatureExpirationLedger, o.passphrase, [regla]);
    if (r.cuenta !== o.cuenta) return mal("cuenta");
    const vale = Keypair.fromPublicKey(StrKey.encodeEd25519PublicKey(llave)).verify(r.resumen, firma);
    return vale ? { ok: true, firma: { regla, llave } } : mal("firma-no-verifica");
  } catch {
    return mal("firma-no-verifica");
  }
}
