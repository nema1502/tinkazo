/**
 * El control en vivo de la cuenta de sellar, desde el sitio y contra el RPC de la red, sin pasar por el portero: al preparar
 * el aparato y en cada revisión previa al sello (decisión 14 del diseño). Lo mismo que mira el portero antes de cada sello:
 *
 * - la instancia de la cuenta corre un ejecutable de tipo Wasm con el código c514d35e, byte a byte;
 * - `get_context_rules_count()` da 1: solo la regla con la que nació. Si da más, cada regla de más se lee y tiene que ser un
 *   permiso por horas de Tinkazo (`leerReglaDePermiso`): cualquier otra cosa es una cuenta alterada. Esto vale también con el
 *   permiso apagado, así una cuenta que abrió uno sigue sellando con la huella después de apagarlo;
 * - `get_context_rule(0)` es de tipo Default, sin vencimiento, sin políticas y con un solo firmante, igual byte a byte a
 *   `External(verificador, llave y credencial)` de este aparato.
 *
 * Tres desenlaces distintos (segunda opinión del 8-dic: archivada no es alterada):
 * - `alterada`: una prueba de contenido distinto. La cuenta no sella más.
 * - `archivada`: el contenido está bien pero la entrada venció o está archivada: el portero la restaura al sellar, dentro de
 *   su tope, y vuelve a correr el control entero.
 * - `sin-respuesta`: alguna lectura no contestó, o contestó algo que no se puede leer. No se marca nada: se vuelve a probar.
 *
 * Leer y juzgar van por separado. Lo que no se decodifica como XDR (los motivos `*-ilegible`) es de ese nodo, no de la
 * cuenta: el llamador del RPC lo descarta y le pregunta al siguiente, y si nadie contesta algo legible es `sin-respuesta`.
 * `alterada` queda solo para contenido legible y distinto del esperado.
 *
 * Archivada se sabe de dos maneras. Si la red devuelve la instancia, por su vida: `liveUntilLedgerSeq` menor que el último
 * ledger (el RPC la devuelve con 0 cuando ya no vive), y solo con los dos números legibles. Si no la devuelve (un nodo que no
 * trae las desalojadas), por la simulación: desde el protocolo 23 la huella de la transacción simulada lista las entradas
 * archivadas como índices de su parte de escritura (`archivedSorobanEntries`), y si la instancia de la cuenta está entre
 * ellas, está archivada. La simulación corre igual sobre lo archivado, así que la cantidad y la regla se revisan como siempre,
 * y el código que corrió se lee en la huella.
 */
import { Address, xdr } from "@stellar/stellar-sdk/base";
import { firmanteExterno } from "./firma";
import { leerReglaDePermiso, reglasConPermisos, type PermisoEnLaCuenta } from "./permiso";
import type { RedDeLlave } from "./red-base";
import { RespuestaDeLaRed, esErrorDelContrato, revisarSimulacion, simularConDatos, type JuicioDelNodo, type LecturaSimulada, type LlamadorRpc } from "./rpc-llave";

/** `permisos`: los permisos por horas que tiene la cuenta, vencidos o no. Sin ninguno no viene. */
export type ResultadoDelControl = { estado: "ok"; permisos?: PermisoEnLaCuenta[] } | { estado: "archivada"; permisos?: PermisoEnLaCuenta[] } | { estado: "alterada"; motivo: string } | { estado: "sin-respuesta"; detalle: string };

const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** La clave de la instancia de una cuenta de contrato. */
export function claveDeInstancia(cuenta: string): xdr.LedgerKey {
  return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: Address.fromString(cuenta).toScAddress(), key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent }));
}

/** Los bytes de un valor del XDR del SDK 17: el arreglo mismo o lo que da su `toBytes()`. */
function bytesDe(x: unknown): Uint8Array | null {
  if (x instanceof Uint8Array) return x;
  if (typeof x === "object" && x !== null && typeof (x as { toBytes?: unknown }).toBytes === "function") {
    const b = (x as { toBytes: () => unknown }).toBytes();
    return b instanceof Uint8Array ? b : null;
  }
  return null;
}

/**
 * Si un motivo de las revisiones es que el XDR no se pudo decodificar (`instancia-ilegible`, `cantidad-ilegible` o
 * `regla-ilegible`): eso no prueba nada de la cuenta.
 */
export const esIlegible = (motivo: string): boolean => motivo.endsWith("-ilegible");

/** Si el XDR de una `LedgerEntryData` se decodifica entero. */
function esEntradaLegible(datosXdr: string): boolean {
  try {
    xdr.LedgerEntryData.fromXdr(datosXdr, "base64");
    return true;
  } catch {
    return false;
  }
}

/**
 * La instancia leída (el XDR de su `LedgerEntryData`): null si corre el código, o el motivo por el que no. Es de esta cuenta,
 * es la instancia, y su ejecutable es de tipo Wasm con `codigo` (en hex). `instancia-ilegible` si no se decodifica.
 */
export function revisarInstancia(datosXdr: string, cuenta: string, codigo: string): string | null {
  let datos: xdr.LedgerEntryData;
  try {
    datos = xdr.LedgerEntryData.fromXdr(datosXdr, "base64");
  } catch {
    return "instancia-ilegible";
  }
  if (datos.type !== "contractData") return "instancia-otra-entrada";
  const d = datos.contractData;
  if (d.contract.type !== "scAddressTypeContract" || Address.fromScAddress(d.contract).toString() !== cuenta) return "instancia-de-otra-cuenta";
  if (d.key.type !== "scvLedgerKeyContractInstance" || d.val.type !== "scvContractInstance") return "instancia-otra-entrada";
  const ejecutable = d.val.instance.executable;
  if (ejecutable.type !== "contractExecutableWasm") return "otro-ejecutable";
  const hash = bytesDe(ejecutable.wasmHash);
  if (!hash || hex(hash) !== codigo) return "otro-codigo";
  return null;
}

/**
 * Lo que devolvió `get_context_rules_count()`: null si es 1, o el motivo. `cantidad-ilegible` si no se decodifica, y
 * `cantidad-otro-tipo` si se lee pero no es un u32.
 */
export function revisarCantidadDeReglas(retornoXdr: string): string | null {
  let v: xdr.ScVal;
  try {
    v = xdr.ScVal.fromXdr(retornoXdr, "base64");
  } catch {
    return "cantidad-ilegible";
  }
  if (v.type !== "scvU32") return "cantidad-otro-tipo";
  return v.u32 === 1 ? null : "otra-regla";
}

const simbolo = (v: xdr.ScVal | undefined): string | null => (v?.type === "scvSymbol" ? String(v.value) : null);

/**
 * Lo que devolvió `get_context_rule(0)`: null si es la regla con que nace la cuenta, o el motivo. Se lee por el nombre de cada
 * campo y se exigen los que deciden: tipo Default, sin vencimiento, sin políticas y un solo firmante igual a `firmante`. Los
 * campos que la versión del código agrega para ordenar (`id`, `name`, `signer_ids`, `policy_ids`) se miran si están: el id 0,
 * un solo identificador de firmante y ninguno de política. `regla-ilegible` si no se decodifica, y `regla-otra-forma` si se
 * lee pero no es un mapa con esos campos.
 */
export function revisarRegla(retornoXdr: string, firmante: xdr.ScVal): string | null {
  let v: xdr.ScVal;
  try {
    v = xdr.ScVal.fromXdr(retornoXdr, "base64");
  } catch {
    return "regla-ilegible";
  }
  if (v.type !== "scvMap" || !v.map) return "regla-otra-forma";
  const campos = new Map<string, xdr.ScVal>();
  for (const e of v.map) {
    const nombre = simbolo(e.key);
    if (nombre === null || campos.has(nombre)) return "regla-otra-forma";
    campos.set(nombre, e.val);
  }
  const tipo = campos.get("context_type");
  if (tipo?.type !== "scvVec" || !tipo.vec || tipo.vec.length !== 1 || simbolo(tipo.vec[0]) !== "Default") return "regla-otro-tipo";
  if (campos.get("valid_until")?.type !== "scvVoid") return "regla-vence";
  const politicas = campos.get("policies");
  if (politicas?.type !== "scvVec" || !politicas.vec) return "regla-otra-forma";
  if (politicas.vec.length !== 0) return "politicas";
  const firmantes = campos.get("signers");
  if (firmantes?.type !== "scvVec" || !firmantes.vec) return "regla-otra-forma";
  if (firmantes.vec.length === 0) return "sin-firmante";
  if (firmantes.vec.length > 1) return "firmante-de-mas";
  const unico = firmantes.vec[0];
  if (!unico || !iguales(unico.toXdr(), firmante.toXdr())) return "otro-firmante";
  const id = campos.get("id");
  if (id !== undefined && (id.type !== "scvU32" || id.u32 !== 0)) return "regla-otro-id";
  const idsDePolitica = campos.get("policy_ids");
  if (idsDePolitica !== undefined && (idsDePolitica.type !== "scvVec" || !idsDePolitica.vec || idsDePolitica.vec.length !== 0)) return "politicas";
  const idsDeFirmante = campos.get("signer_ids");
  if (idsDeFirmante !== undefined && (idsDeFirmante.type !== "scvVec" || !idsDeFirmante.vec || idsDeFirmante.vec.length !== 1)) return "firmante-de-mas";
  return null;
}

/** Lo que se espera de la cuenta de este aparato. */
export interface CuentaEsperada {
  cuenta: string;
  fila: Pick<RedDeLlave, "passphrase" | "codigoCuenta" | "verificador" | "contrato" | "verificadorPermiso" | "otrosContratos" | "otrosVerificadoresPermiso">;
  llave: Uint8Array;
  credencial: Uint8Array;
}

/** Una lectura que falló: o la red dijo algo (un error del contrato prueba que la regla no está) o nadie contestó. */
function deLaFalla(e: unknown, que: string): ResultadoDelControl {
  if (e instanceof RespuestaDeLaRed && esErrorDelContrato(e.texto)) return { estado: "alterada", motivo: `${que}-error-del-contrato` };
  return { estado: "sin-respuesta", detalle: que };
}

/** Lo que dice la huella de una simulación: si la instancia de la cuenta está entre las archivadas, y qué código corrió. */
export interface HuellaDeLaSimulacion {
  instanciaArchivada: boolean;
  /** Los hashes (en hex) de cada código que leyó la corrida. */
  codigos: string[];
}

/**
 * Lee los datos de la transacción que armó una simulación (XDR en base64 de `SorobanTransactionData`): null si no se pueden
 * leer. Las archivadas son índices de la parte de escritura de la huella, en la extensión `resourceExt` (protocolo 23).
 */
export function leerHuellaDeLaSimulacion(datosXdr: string, instancia: xdr.LedgerKey): HuellaDeLaSimulacion | null {
  let datos: xdr.SorobanTransactionData;
  try {
    datos = xdr.SorobanTransactionData.fromXdr(datosXdr, "base64");
  } catch {
    return null;
  }
  const { readOnly, readWrite } = datos.resources.footprint;
  const clave = hex(instancia.toXdr());
  const indices = datos.ext.type === "resourceExt" ? datos.ext.resourceExt.archivedSorobanEntries : [];
  const instanciaArchivada = indices.some((i) => {
    const archivada = readWrite[i];
    return archivada !== undefined && hex(archivada.toXdr()) === clave;
  });
  const codigos: string[] = [];
  for (const k of [...readOnly, ...readWrite]) {
    if (k.type !== "contractCode") continue;
    const h = bytesDe(k.contractCode.hash);
    codigos.push(h ? hex(h) : "");
  }
  return { instanciaArchivada, codigos };
}

/** Un número de ledger de la respuesta del RPC (número o texto decimal), o null si falta o no se puede leer. */
function ledgerLeido(x: unknown, minimo: number): number | null {
  const n = typeof x === "number" ? x : typeof x === "string" && /^\d{1,10}$/.test(x) ? Number(x) : Number.NaN;
  return Number.isSafeInteger(n) && n >= minimo && n <= 0xffffffff ? n : null;
}

type EntradasLeidas = { entries?: Array<{ xdr?: unknown; liveUntilLedgerSeq?: unknown }> | null; latestLedger?: unknown };

/** Lo que dice `getLedgerEntries` de su nodo: si trae la instancia y su XDR no se decodifica, se prueba el nodo siguiente. */
function revisarEntradas(r: EntradasLeidas): JuicioDelNodo {
  const entrada = Array.isArray(r.entries) ? r.entries[0] : undefined;
  if (entrada === undefined || entrada === null || typeof entrada.xdr !== "string") return null;
  return esEntradaLegible(entrada.xdr) ? null : { ilegible: "instancia-ilegible" };
}

/** El error de la cuenta cuando se le pide una regla que no tiene (`ContextRuleNotFound`). */
export const CODIGO_REGLA_AUSENTE = 3000;
const REGLA_AUSENTE = `Error(Contract, #${CODIGO_REGLA_AUSENTE})`;

/**
 * Lo que dice un nodo de una regla de más. Que no la tenga no prueba nada: recién abierto un permiso, un nodo atrasado ya no coincide con
 * el que contó las reglas, y una cuenta no se da por alterada por eso. Se le pregunta al siguiente.
 */
const revisarPermiso: typeof revisarSimulacion = (s) => (typeof s.error === "string" && s.error.includes(REGLA_AUSENTE) ? { ilegible: "permiso-ausente" } : revisarSimulacion(s));

/** Las reglas de más, leídas en paralelo: los permisos, o el veredicto si alguna no lo es o no se pudo leer. */
async function leerPermisos(e: CuentaEsperada, rpc: LlamadorRpc, reglas: number, ledger: number | null): Promise<PermisoEnLaCuenta[] | ResultadoDelControl> {
  const lecturas = await Promise.allSettled(Array.from({ length: reglas - 1 }, (_, i) => simularConDatos(rpc, e.fila.passphrase, e.cuenta, "get_context_rule", [xdr.ScVal.scvU32(i + 1)], revisarPermiso)));
  const permisos: PermisoEnLaCuenta[] = [];
  let sinRespuesta: ResultadoDelControl | null = null;
  for (const [i, l] of lecturas.entries()) {
    if (l.status === "rejected") {
      const ausente = l.reason instanceof RespuestaDeLaRed && l.reason.texto.includes(REGLA_AUSENTE);
      const r: ResultadoDelControl = ausente ? { estado: "sin-respuesta", detalle: "permiso" } : deLaFalla(l.reason, "permiso");
      if (r.estado === "alterada") return { estado: "alterada", motivo: "otra-regla" };
      sinRespuesta = r;
      continue;
    }
    const leida = leerReglaDePermiso(l.value.retorno, i + 1, e.fila, ledger);
    if ("permiso" in leida) permisos.push(leida.permiso);
    else if (esIlegible(leida.motivo)) sinRespuesta = { estado: "sin-respuesta", detalle: leida.motivo };
    else return { estado: "alterada", motivo: "otra-regla" };
  }
  return sinRespuesta ?? permisos;
}

/** Las tres lecturas, en paralelo, y el veredicto. Con reglas de más, una vuelta más para leerlas (`leerPermisos`). */
export async function controlEnVivo(e: CuentaEsperada, rpc: LlamadorRpc): Promise<ResultadoDelControl> {
  const firmante = firmanteExterno(e.fila.verificador, e.llave, e.credencial);
  const clave = claveDeInstancia(e.cuenta);
  const [instancia, cantidad, regla] = await Promise.allSettled([
    rpc.llamar<EntradasLeidas>("getLedgerEntries", { keys: [clave.toXdr("base64")] }, revisarEntradas),
    simularConDatos(rpc, e.fila.passphrase, e.cuenta, "get_context_rules_count"),
    simularConDatos(rpc, e.fila.passphrase, e.cuenta, "get_context_rule", [xdr.ScVal.scvU32(0)]),
  ]);
  const simuladas: LecturaSimulada[] = [cantidad, regla].flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  const huellas = simuladas.flatMap((s) => {
    const h = s.datos === null ? null : leerHuellaDeLaSimulacion(s.datos, clave);
    return h ? [h] : [];
  });
  const lista = instancia.status === "fulfilled" ? instancia.value.entries : null;
  const entrada = Array.isArray(lista) ? lista[0] : undefined;
  const conInstancia = entrada !== undefined && entrada !== null && typeof entrada.xdr === "string";
  // Cada lectura se juzga una vez. Un motivo `*-ilegible` (un llamador que no descartó lo que no se decodifica) no prueba
  // nada: se guarda para el final, como una lectura que no contestó.
  const motivoInstancia = conInstancia ? revisarInstancia(entrada.xdr as string, e.cuenta, e.fila.codigoCuenta) : null;
  const reglas = cantidad.status === "fulfilled" ? reglasConPermisos(cantidad.value.retorno) : null;
  const motivoCantidad = cantidad.status === "fulfilled" && reglas === null ? revisarCantidadDeReglas(cantidad.value.retorno) : null;
  const motivoRegla = regla.status === "fulfilled" ? revisarRegla(regla.value.retorno, firmante) : null;
  const prueba = (m: string | null): m is string => m !== null && !esIlegible(m);
  // Primero lo que prueba una alteración: contenido legible y distinto, en cualquiera de las lecturas.
  if (prueba(motivoInstancia)) return { estado: "alterada", motivo: motivoInstancia };
  // El código que corrió la simulación es el de la instancia: otro prueba la alteración aunque la instancia no se haya leído.
  if (huellas.some((h) => h.codigos.some((c) => c !== e.fila.codigoCuenta))) return { estado: "alterada", motivo: "otro-codigo" };
  if (prueba(motivoCantidad)) return { estado: "alterada", motivo: motivoCantidad };
  if (prueba(motivoRegla)) return { estado: "alterada", motivo: motivoRegla };
  if (cantidad.status === "rejected") {
    const r = deLaFalla(cantidad.reason, "cantidad");
    if (r.estado === "alterada") return r;
  }
  if (regla.status === "rejected") {
    const r = deLaFalla(regla.reason, "regla");
    if (r.estado === "alterada") return r;
  }
  // Las reglas de más: una que no es un permiso también prueba la alteración.
  const permisos = reglas === null ? [] : await leerPermisos(e, rpc, reglas, instancia.status === "fulfilled" ? ledgerLeido(instancia.value.latestLedger, 1) : null);
  if (!Array.isArray(permisos) && permisos.estado === "alterada") return permisos;
  // Después, lo que no contestó o no se puede leer: no se decide nada.
  if (instancia.status === "rejected") return { estado: "sin-respuesta", detalle: "instancia" };
  if (motivoInstancia !== null) return { estado: "sin-respuesta", detalle: motivoInstancia };
  if (cantidad.status === "rejected") return { estado: "sin-respuesta", detalle: "cantidad" };
  if (motivoCantidad !== null) return { estado: "sin-respuesta", detalle: motivoCantidad };
  if (regla.status === "rejected") return { estado: "sin-respuesta", detalle: "regla" };
  if (motivoRegla !== null) return { estado: "sin-respuesta", detalle: motivoRegla };
  if (!Array.isArray(permisos)) return permisos;
  const conPermisos = permisos.length > 0 ? { permisos } : {};
  if (!conInstancia) {
    // La red no devolvió la instancia: archivada solo si la simulación la lista entre las archivadas y corrió el código propio.
    const archivada = huellas.some((h) => h.instanciaArchivada && h.codigos.length > 0);
    return archivada ? { estado: "archivada", ...conPermisos } : { estado: "sin-respuesta", detalle: "sin-instancia" };
  }
  const vive = ledgerLeido(entrada.liveUntilLedgerSeq, 0);
  const ultimo = ledgerLeido(instancia.value.latestLedger, 1);
  if (vive === null || ultimo === null) return { estado: "sin-respuesta", detalle: "ttl-ilegible" };
  return { estado: vive < ultimo ? "archivada" : "ok", ...conPermisos };
}
