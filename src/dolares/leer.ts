/**
 * Preguntarle a la red cuánto hay, sin confundir nunca "no hay" con "no contestó".
 *
 * Todo se pregunta a los dos servidores de la red a la vez, y la respuesta dice qué se sabe:
 *  - que no hay dólares, o que no hay cuenta, se dice solo si los dos contestaron y los dos dicen lo mismo;
 *  - si uno no contesta, vale lo que diga el otro mientras diga que sí hay. Un cero de uno solo es no saber;
 *  - si contestan distinto, uno está atrasado o miente, y acá no se decide cuál.
 *
 * Un servidor que miente puede confundir y no puede sacar nada: lo que se mueve lo firma la huella, y lo decide la red.
 *
 * El saldo se lee haciéndole calcular al contrato del dólar, y no mirando lo guardado: una cuenta que nadie tocó en meses queda dormida, y hay
 * servidores que no muestran lo que duerme. Calculando, aparece igual.
 */
import { Account, Address, Operation, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { type Llamada, PASO_DEL_PUENTE } from "./armar";
import { BASE_EN_EL_PUENTE, SEGUNDOS_POR_BLOQUE, STELLAR_EN_EL_PUENTE, UN_DOLAR, type RedDeDolares } from "./redes";

// ---------- hablar con un servidor ----------

/** No contestó, o contestó algo que no se entiende. No dice nada de la cuenta. `tarde`: se le acabó el tiempo. */
export class SinRespuesta extends Error {
  readonly tarde: boolean;
  constructor(detalle: string, tarde = false) {
    super(`sin-respuesta-${detalle}`);
    this.name = "SinRespuesta";
    this.tarde = tarde;
  }
}

export interface Fuentes {
  red: RedDeDolares;
  /** Dónde contesta Circle cuánto cobra por llevar los dólares a otra red, y si ya los entregó. Sin la barra del final. */
  circle: string;
  fetch?: typeof fetch;
  /** Cuánto se espera cada respuesta, en milisegundos. */
  topeMs?: number;
  /** Cuánto se espera antes de insistir con uno que cortó. */
  pausaMs?: number;
  /** Cuánto se espera antes de volver a preguntar cuando los dos no coinciden. */
  pacienciaMs?: number;
  /**
   * Los que se colgaron. Se los sigue llamando, una vez y con menos espera: si no, un servidor que no contesta nunca demora cada paso de alguien
   * que está preocupado por su plata. El que contesta sale de acá. Es de quien arma las fuentes, para que se acuerde de un paso al otro.
   */
  colgados?: Set<string>;
}

type Cosa = Record<string, unknown>;
const esCosa = (x: unknown): x is Cosa => typeof x === "object" && x !== null && !Array.isArray(x);
export const esperar = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const TOPE_MS = 9_000;
/** Cuánto menos se espera a uno que ya se colgó. */
const PARTE_PARA_UN_COLGADO = 1 / 3;

/** Un pedido con su plazo, que cubre también la lectura. `AbortSignal.timeout` no está en los navegadores más viejos que abren una huella. */
async function pedir(f: Fuentes, direccion: string, cuerpo: string | null): Promise<{ estado: number; dice: unknown }> {
  const quien = new URL(direccion).host;
  const corte = new AbortController();
  const tope = (f.topeMs ?? TOPE_MS) * (f.colgados?.has(quien) ? PARTE_PARA_UN_COLGADO : 1);
  const reloj = setTimeout(() => corte.abort(), tope);
  try {
    const conCuerpo = cuerpo === null ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: cuerpo };
    const r = await (f.fetch ?? fetch)(direccion, { ...conCuerpo, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: corte.signal });
    const dice: unknown = await r.json();
    f.colgados?.delete(quien);
    return { estado: r.status, dice };
  } catch {
    const tarde = corte.signal.aborted;
    if (tarde) f.colgados?.add(quien);
    throw new SinRespuesta("corte", tarde);
  } finally {
    clearTimeout(reloj);
  }
}

/** Insiste una vez: una conexión de celular se corta a cada rato, y eso no es que el servidor no esté. Con uno que se colgó, no. */
async function insistir<T>(f: Fuentes, pregunta: () => Promise<T>): Promise<T> {
  try {
    return await pregunta();
  } catch (e) {
    if (!(e instanceof SinRespuesta) || e.tarde) throw e;
    await esperar(f.pausaMs ?? 700);
    return pregunta();
  }
}

/** Le pregunta algo a un servidor de la red y devuelve su resultado. Lanza `SinRespuesta`. */
export function preguntar(f: Fuentes, servidor: string, metodo: string, params: unknown): Promise<Cosa> {
  return insistir(f, async () => {
    const { estado, dice } = await pedir(f, servidor, JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params }));
    if (estado !== 200 || !esCosa(dice) || !esCosa(dice.result)) throw new SinRespuesta(metodo);
    return dice.result;
  });
}

/** Lee una dirección de Horizon o de Circle. Null: dice que eso no está. Lanza `SinRespuesta`. */
export function traer(f: Fuentes, direccion: string): Promise<unknown> {
  return insistir(f, async () => {
    const { estado, dice } = await pedir(f, direccion, null);
    if (estado === 404) return null;
    if (estado !== 200) throw new SinRespuesta("http");
    return dice;
  });
}

/** Lo que dijo cada uno, o null si no se supo. En el orden de la lista. */
export type DeLosDos<T> = [T | null, T | null];

/** Lo mismo a los dos, a la vez. Un error que no es de respuesta es una falla nuestra, y sale. */
export async function enLosDos<T>(f: Fuentes, pregunta: (servidor: string) => Promise<T>): Promise<DeLosDos<T>> {
  const uno = async (servidor: string): Promise<T | null> => {
    try {
      return await pregunta(servidor);
    } catch (e) {
      if (e instanceof SinRespuesta) return null;
      throw e;
    }
  };
  const [a, b] = f.red.servidores;
  return Promise.all([uno(a), uno(b)]);
}

/** Los dos servidores, con el que se colgó al final: para lo que alcanza con que conteste uno. */
export const primeroElQueAnda = (f: Fuentes): string[] => [...f.red.servidores].sort((a, b) => Number(f.colgados?.has(new URL(a).host) ?? false) - Number(f.colgados?.has(new URL(b).host) ?? false));

const PACIENCIA_MS = 2_500;
/** Vuelve a preguntar mientras la respuesta no alcance: recién movida la plata, un servidor puede ir un bloque atrás del otro. */
export async function conPaciencia<T>(pregunta: () => Promise<T>, alcanza: (x: T) => boolean, veces = 3, pausaMs = PACIENCIA_MS): Promise<T> {
  for (let vez = 1; ; vez++) {
    const x = await pregunta();
    if (alcanza(x) || vez >= veces) return x;
    await esperar(pausaMs);
  }
}

const numero = (x: unknown): number | null => (typeof x === "number" && Number.isSafeInteger(x) && x > 0 ? x : null);
/** Cuánto pueden diferir dos servidores sanos, en bloques: cinco minutos. */
const DIFERENCIA_SANA = 60;

// ---------- hacerle calcular algo a la red ----------

/** Una cuenta cualquiera para preguntar: probar no firma ni gasta nada. */
const QUIEN_PREGUNTA = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

export type Prueba =
  /** `datos` y `costo` son lo que hace falta para armar el envío de verdad. */
  | { salio: true; retorno: xdr.ScVal; datos: xdr.SorobanTransactionData; costo: bigint; /** En qué bloque va ese servidor, si lo dice. */ bloque: number | null }
  | { salio: false; error: string };

const leerXdr = <T>(f: () => T, que: string): T => {
  try {
    return f();
  } catch {
    throw new SinRespuesta(que);
  }
};

/** Prueba una llamada en un servidor sin mandarla. Con `auth`, la red además mira si esa firma alcanza. */
export async function probarEn(f: Fuentes, servidor: string, func: xdr.HostFunction, auth: xdr.SorobanAuthorizationEntry[] = []): Promise<Prueba> {
  const t = new TransactionBuilder(new Account(QUIEN_PREGUNTA, "0"), { fee: "100", networkPassphrase: f.red.passphrase }).addOperation(Operation.invokeHostFunction({ func, auth })).setTimeout(0).build();
  const r = await preguntar(f, servidor, "simulateTransaction", { transaction: t.toXDR(), ...(auth.length > 0 ? { authMode: "enforce" } : {}) });
  if (typeof r.error === "string" && r.error !== "") return { salio: false, error: r.error };
  const primero: unknown = Array.isArray(r.results) ? r.results[0] : null;
  const { transactionData, minResourceFee } = r;
  if (!esCosa(primero) || typeof primero.xdr !== "string" || typeof transactionData !== "string" || !/^\d{1,18}$/.test(String(minResourceFee))) throw new SinRespuesta("prueba");
  const retorno = primero.xdr;
  return {
    salio: true,
    retorno: leerXdr(() => xdr.ScVal.fromXdr(retorno, "base64"), "prueba"),
    datos: leerXdr(() => xdr.SorobanTransactionData.fromXdr(transactionData, "base64"), "prueba"),
    costo: BigInt(String(minResourceFee)),
    bloque: numero(r.latestLedger),
  };
}

export const llamadaDeLectura = (contrato: string, funcion: string, args: xdr.ScVal[] = []): xdr.HostFunction =>
  xdr.HostFunction.hostFunctionTypeInvokeContract(new xdr.InvokeContractArgs({ contractAddress: Address.fromString(contrato).toScAddress(), functionName: funcion, args }));

// ---------- cuánto hay ----------

export type Saldo =
  /** `solo`: lo dice uno, y el otro no contestó. */
  | { estado: "hay"; monto: bigint; solo?: true }
  /** Los dos contestaron, y los dos dicen que no hay nada. */
  | { estado: "vacia" }
  /** Cada uno dice otra cosa: el menor primero. */
  | { estado: "no-coinciden"; montos: readonly [bigint, bigint] }
  | { estado: "no-se-sabe" };

async function saldoEn(f: Fuentes, servidor: string, cuenta: string): Promise<{ monto: bigint; bloque: number | null }> {
  const p = await probarEn(f, servidor, llamadaDeLectura(f.red.dolar, "balance", [Address.fromString(cuenta).toScVal()]));
  if (!p.salio || p.retorno.type !== "scvI128") throw new SinRespuesta("saldo");
  const monto = (BigInt(p.retorno.i128.hi) << 64n) | BigInt(p.retorno.i128.lo);
  if (monto < 0n) throw new SinRespuesta("saldo");
  return { monto, bloque: p.bloque };
}

/** Lo que se sabe del saldo con lo que dijo cada uno. */
export function queSaldoEs([a, b]: DeLosDos<bigint>): Saldo {
  if (a === null || b === null) {
    const dicho = a ?? b;
    return dicho !== null && dicho > 0n ? { estado: "hay", monto: dicho, solo: true } : { estado: "no-se-sabe" };
  }
  if (a !== b) return { estado: "no-coinciden", montos: a < b ? [a, b] : [b, a] };
  return a > 0n ? { estado: "hay", monto: a } : { estado: "vacia" };
}

/**
 * Los dólares de una cuenta. Si no coinciden, pregunta otra vez antes de decirlo. Un servidor que se quedó en otro día dice lo que había entonces:
 * si su bloque está lejos del de los demás, es como si no hubiera contestado.
 */
export const leerSaldo = (f: Fuentes, cuenta: string, veces = 3): Promise<Saldo> =>
  conPaciencia(
    async () => {
      const [a, b] = await enLosDos(f, (s) => saldoEn(f, s, cuenta));
      if (!a || !b || a.monto === b.monto || a.bloque === null || b.bloque === null || Math.abs(a.bloque - b.bloque) <= DIFERENCIA_SANA) return queSaldoEs([a?.monto ?? null, b?.monto ?? null]);
      const h = await bloqueDeHorizon(f);
      const alDia = (x: { bloque: number | null }): boolean => h === null || Math.abs((x.bloque ?? 0) - h) <= DIFERENCIA_SANA;
      return queSaldoEs([alDia(a) ? a.monto : null, alDia(b) ? b.monto : null]);
    },
    (x) => x.estado !== "no-coinciden",
    veces,
    f.pacienciaMs,
  );

// ---------- qué cuentas existen ----------

/** `otra`: hay algo en esa dirección, y no es una cuenta de las nuestras. */
export type EstadoDeCuenta = "esta" | "otra" | "no-esta" | "no-se-sabe";

const claveDe = (contrato: string, clave: xdr.ScVal, dura: xdr.ContractDataDurability): xdr.LedgerKey =>
  xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: Address.fromString(contrato).toScAddress(), key: clave, durability: dura }));
const instanciaDe = (cuenta: string): xdr.LedgerKey => claveDe(cuenta, xdr.ScVal.scvLedgerKeyContractInstance(), xdr.ContractDataDurability.persistent);
const enHex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");

/** Lo que un servidor tiene guardado con estas claves. Una que no está, no viene. */
export async function guardadoEn(f: Fuentes, servidor: string, claves: readonly xdr.LedgerKey[]): Promise<{ entradas: xdr.LedgerEntryData[]; bloque: number }> {
  const r = await preguntar(f, servidor, "getLedgerEntries", { keys: claves.map((k) => k.toXdr("base64")) });
  const bloque = numero(r.latestLedger);
  const lista: unknown = r.entries ?? [];
  if (bloque === null || !Array.isArray(lista)) throw new SinRespuesta("guardado");
  const entradas = lista.map((e: unknown) => {
    if (!esCosa(e) || typeof e.xdr !== "string") throw new SinRespuesta("guardado");
    const dice = e.xdr;
    return leerXdr(() => xdr.LedgerEntryData.fromXdr(dice, "base64"), "guardado");
  });
  return { entradas, bloque };
}

/** Qué código corre una prueba, en hex: los que nombra en lo que leyó. */
const codigosDe = (d: xdr.SorobanTransactionData): string[] =>
  [...d.resources.footprint.readOnly, ...d.resources.footprint.readWrite].flatMap((k) => (k.type === "contractCode" ? [enHex(k.contractCode.hash.toBytes())] : []));

async function cuentasEn(f: Fuentes, servidor: string, cuentas: readonly string[], codigo: string): Promise<EstadoDeCuenta[]> {
  const { entradas } = await guardadoEn(f, servidor, cuentas.map(instanciaDe));
  const vistas = new Map<string, EstadoDeCuenta>();
  for (const e of entradas) {
    if (e.type !== "contractData" || e.contractData.val.type !== "scvContractInstance") continue;
    const ejecutable = e.contractData.val.instance.executable;
    const esNuestra = ejecutable.type === "contractExecutableWasm" && enHex(ejecutable.wasmHash.toBytes()) === codigo;
    vistas.set(Address.fromScAddress(e.contractData.contract).toString(), esNuestra ? "esta" : "otra");
  }
  return Promise.all(
    cuentas.map(async (cuenta) => {
      const vista = vistas.get(cuenta);
      if (vista) return vista;
      // No la muestra: puede no existir, o estar dormida en un servidor que no muestra lo que duerme. Probando una lectura se sabe.
      try {
        const p = await probarEn(f, servidor, llamadaDeLectura(cuenta, "get_context_rules_count"));
        if (p.salio) return codigosDe(p.datos).includes(codigo) ? "esta" : "otra";
        return /MissingValue/.test(p.error) ? "no-esta" : "no-se-sabe";
      } catch (e) {
        // De esta no se supo, y eso no borra lo que se supo de las demás.
        if (e instanceof SinRespuesta) return "no-se-sabe";
        throw e;
      }
    }),
  );
}

/** Lo que dice cada servidor de cada una de estas direcciones: si es una cuenta de las nuestras, con su código (`codigo`, en hex). */
export async function cuentasSegun(f: Fuentes, cuentas: readonly string[], codigo: string): Promise<[EstadoDeCuenta, EstadoDeCuenta][]> {
  const [a, b] = await enLosDos(f, (s) => cuentasEn(f, s, cuentas, codigo));
  return cuentas.map((_, i) => [a?.[i] ?? "no-se-sabe", b?.[i] ?? "no-se-sabe"]);
}

/**
 * Cuáles de estas direcciones son una cuenta de las nuestras. Alcanza con que uno la muestre: la dirección sale de la llave, y nadie más pudo
 * ocuparla. Que no está se dice solo si los dos lo dicen.
 */
export async function buscarCuentas(f: Fuentes, cuentas: readonly string[], codigo: string): Promise<EstadoDeCuenta[]> {
  return (await cuentasSegun(f, cuentas, codigo)).map((dicen) => {
    if (dicen.includes("esta")) return "esta";
    if (dicen.includes("otra")) return "otra";
    return dicen.every((d) => d === "no-esta") ? "no-esta" : "no-se-sabe";
  });
}

// ---------- en qué bloque va ----------

/** El último bloque, y lo que hace falta para calcular el de dentro de un rato sin volver a preguntar. */
export interface BloqueLeido {
  bloque: number;
  /** Cuándo se leyó, en milisegundos de este reloj. */
  leidoEn: number;
  /** Cada cuántos segundos cierra uno. La red lo puede cambiar, y una página que nadie volvió a armar en años tiene que seguir contando bien. */
  cadaS: number;
}

const claveDelRitmo = (): xdr.LedgerKey => xdr.LedgerKey.configSetting(new xdr.LedgerKeyConfigSetting({ configSettingId: xdr.ConfigSettingId.configSettingScpTiming }));

/** El ritmo que tiene guardado la propia red. Si no lo dice, o dice algo que no puede ser, vale el de siempre. */
function ritmoDe(e: xdr.LedgerEntryData | undefined): number {
  const ms = e?.type === "configSetting" && e.configSetting.type === "configSettingScpTiming" ? e.configSetting.contractScpTiming.ledgerTargetCloseTimeMilliseconds : 0;
  return ms >= 1_000 && ms <= 10_000 ? ms / 1_000 : SEGUNDOS_POR_BLOQUE;
}

/** En qué bloque va la red según Horizon, o null si no contesta. Es el tercero, para cuando los otros dos no coinciden. */
async function bloqueDeHorizon(f: Fuentes): Promise<number | null> {
  try {
    const raiz = await traer(f, `${f.red.horizon}/`);
    return esCosa(raiz) ? numero(raiz.history_latest_ledger) : null;
  } catch (e) {
    if (e instanceof SinRespuesta) return null;
    throw e;
  }
}

/**
 * El último bloque, o null si nadie contestó. De acá sale hasta cuándo vale lo que firma la huella, así que un servidor que miente con el bloque
 * no alcanza: si los dos no coinciden, decide el más parecido al de Horizon, y si contestó uno solo se lo compara con ese.
 */
export async function ultimoBloque(f: Fuentes, ahora: () => number = Date.now): Promise<BloqueLeido | null> {
  const [a, b] = await enLosDos(f, async (s) => {
    const { entradas, bloque } = await guardadoEn(f, s, [claveDelRitmo()]);
    return { bloque, cadaS: ritmoDe(entradas[0]) };
  });
  const leidoEn = ahora();
  const unico = a ?? b;
  if (!unico) return null;
  if (!a || !b) {
    const h = await bloqueDeHorizon(f);
    return h !== null && Math.abs(unico.bloque - h) > DIFERENCIA_SANA ? null : { ...unico, leidoEn };
  }
  // Con dos ritmos distintos vale el más lento: lo firmado vence antes, y no después.
  const cadaS = Math.max(a.cadaS, b.cadaS);
  if (Math.abs(a.bloque - b.bloque) <= DIFERENCIA_SANA) return { bloque: Math.max(a.bloque, b.bloque), leidoEn, cadaS };
  const h = await bloqueDeHorizon(f);
  return h === null ? null : { bloque: Math.abs(a.bloque - h) <= Math.abs(b.bloque - h) ? a.bloque : b.bloque, leidoEn, cadaS };
}

// ---------- qué pasó con lo que se mandó ----------

/** Lo que hace falta para seguirle el rastro a algo firmado: qué es, con qué número, desde qué bloque pudo entrar y hasta cuál vale. */
export interface Rastro {
  llamada: Llamada;
  numero: bigint;
  desde: number;
  vence: number;
}

export type QuePaso =
  /** La red ya usó esa firma: el envío entró y salió bien. `segun`: cuántos servidores lo muestran. Con uno, el otro no contestó. */
  | { estado: "salio"; segun: 1 | 2 }
  /** Los dos dicen que todavía no, y lo firmado sigue valiendo. */
  | { estado: "todavia-puede" }
  /** Ya no vale, y los dos dicen que nunca entró. */
  | { estado: "no-salio" }
  | { estado: "no-se-sabe" };

/** Con qué aviso deja la red cada llamada que sale: cómo se llama, y a quién nombra. */
function avisoDe(red: RedDeDolares, l: Llamada): { tema: string; a: string; monto: bigint } {
  if (l.que === "probar") return { tema: "transfer", a: l.cuenta, monto: 0n };
  return { tema: l.que === "permitir" ? "approve" : "transfer", a: l.que === "mandar" ? l.a : red.puente, monto: l.monto };
}

/** El monto de un aviso: solo, con más cosas en un mapa, o primero en una lista. */
function montoDe(valor: string): bigint | null {
  const v = leerXdr(() => xdr.ScVal.fromXdr(valor, "base64"), "aviso");
  const m = v.type === "scvVec" ? v.vec?.[0] : v.type === "scvMap" ? v.map?.find((e) => e.key.type === "scvSymbol" && e.key.value === "amount")?.val : v;
  return m?.type === "scvI128" ? (BigInt(m.i128.hi) << 64n) | BigInt(m.i128.lo) : null;
}

/** Un servidor mira diez mil bloques por vez. Con esto alcanza para más de cuatro días, o dos si la red va al doble. */
const VUELTAS_DE_AVISOS = 8;

/** La transacción (en hex) con que salió una llamada, según los avisos que guarda un servidor desde un bloque. Vacío si no está. */
async function avisoEn(f: Fuentes, servidor: string, l: Llamada, desde: number): Promise<string> {
  const { tema, a, monto } = avisoDe(f.red, l);
  const temas = [xdr.ScVal.scvSymbol(tema), Address.fromString(l.cuenta).toScVal(), Address.fromString(a).toScVal()].map((v) => v.toXdr("base64"));
  const filters = [{ type: "contract", contractIds: [f.red.dolar], topics: [[...temas, "*"]] }];
  let cursor = "", ultimo = "";
  for (let vuelta = 0; vuelta < VUELTAS_DE_AVISOS; vuelta++) {
    const r = await preguntar(f, servidor, "getEvents", { ...(cursor ? {} : { startLedger: desde }), filters, pagination: { limit: 100, ...(cursor ? { cursor } : {}) } });
    if (!Array.isArray(r.events)) throw new SinRespuesta("avisos");
    for (const e of r.events) {
      if (esCosa(e) && typeof e.value === "string" && typeof e.txHash === "string" && /^[0-9a-f]{64}$/.test(e.txHash) && montoDe(e.value) === monto) ultimo = e.txHash;
    }
    const sigue = typeof r.cursor === "string" ? r.cursor : "", bloque = /^\d+/.exec(sigue)?.[0];
    if (!bloque || sigue === cursor || Number(BigInt(bloque) >> 32n) >= (numero(r.latestLedger) ?? 0)) break;
    cursor = sigue;
  }
  return ultimo;
}

/**
 * Qué pasó con algo que firmó la huella, lo haya mandado quien lo haya mandado, también si nadie contestó con qué transacción.
 *
 * La red guarda el número de cada firma usada, y solo si entró bien. Pero lo guarda hasta que la firma vence: después, que no esté no prueba nada.
 * Ahí se buscan los avisos que deja cada envío, que duran días. Con cualquier duda no se sabe, y no se dice que no salió. Tampoco que salió, si los
 * dos contestaron y lo muestra uno solo.
 */
export async function quePaso(f: Fuentes, r: Rastro): Promise<QuePaso> {
  const clave = claveDe(r.llamada.cuenta, xdr.ScVal.scvLedgerKeyNonce(new xdr.ScNonceKey({ nonce: r.numero })), xdr.ContractDataDurability.temporary);
  const [a, b] = await enLosDos(f, (s) => guardadoEn(f, s, [clave]));
  const usada = [a, b].filter((x) => x !== null && x.entradas.length > 0).length;
  if (usada === 2) return { estado: "salio", segun: 2 };
  if (!a || !b) return usada === 1 ? { estado: "salio", segun: 1 } : { estado: "no-se-sabe" };
  if (Math.min(a.bloque, b.bloque) <= r.vence) return { estado: usada === 1 ? "no-se-sabe" : "todavia-puede" };
  const avisos = await enLosDos(f, (s) => avisoEn(f, s, r.llamada, r.desde));
  const dicen = avisos.filter((h) => h).length;
  if (dicen > 0) return dicen === 1 && avisos.includes("") ? { estado: "no-se-sabe" } : { estado: "salio", segun: dicen === 2 ? 2 : 1 };
  return { estado: usada === 0 && avisos.every((h) => h === "") ? "no-salio" : "no-se-sabe" };
}

/**
 * Si los dólares de esa llamada se movieron, según los avisos. Hace falta cuando un número ya se usó y no se sabe en qué: el de un pedido anulado se
 * gastó en otra llamada. Null si no se pudo saber.
 */
export async function seMovio(f: Fuentes, r: Pick<Rastro, "llamada" | "desde">): Promise<boolean | null> {
  const avisos = await enLosDos(f, (s) => avisoEn(f, s, r.llamada, r.desde));
  return avisos.some((h) => h) ? true : avisos.every((h) => h === "") ? false : null;
}

/** La transacción (en hex) con que salió algo firmado, o null si ninguno la muestra. Es el comprobante. */
export async function buscarElComprobante(f: Fuentes, r: Pick<Rastro, "llamada" | "desde">): Promise<string | null> {
  return (await enLosDos(f, (s) => avisoEn(f, s, r.llamada, r.desde))).find((h) => h) ?? null;
}

/** La hora de la red en segundos, o la de este aparato si nadie la dice: con un reloj corrido, el sobre de quien paga ya nacería vencido. */
export async function horaDeLaRed(f: Fuentes, ahora: () => number = Date.now): Promise<number> {
  const dicen = await enLosDos(f, async (s) => numero(Number((await preguntar(f, s, "getLatestLedger", {})).closeTime)));
  return dicen.find((h) => h !== null) ?? Math.floor(ahora() / 1000);
}

/** El número de orden de una cuenta común: con él arma su sobre quien paga el envío. */
export async function numeroDeOrden(f: Fuentes, cuenta: string): Promise<{ estado: "esta"; numero: bigint } | { estado: "no-esta" | "no-se-sabe" }> {
  const clave = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(cuenta)) }));
  const dicen = await enLosDos(f, async (s) => {
    const [e] = (await guardadoEn(f, s, [clave])).entradas;
    return e?.type === "account" ? BigInt(e.account.seqNum) : -1n;
  });
  const vistos = dicen.filter((n): n is bigint => n !== null && n >= 0n);
  // Uno atrasado da uno más viejo, y con ese el sobre no entra.
  if (vistos.length > 0) return { estado: "esta", numero: vistos.reduce((x, y) => (x > y ? x : y)) };
  return { estado: dicen.every((n) => n === -1n) ? "no-esta" : "no-se-sabe" };
}

// ---------- el puente de Circle ----------

/** Lo más que se acepta que cobre Circle por entregar: un dólar. Si pide más, algo anda mal y se dice. */
export const COSTO_MAXIMO_DEL_PUENTE = UN_DOLAR;

export type CostoDelPuente = { estado: "sabe"; costo: bigint } | { estado: "caro" } | { estado: "no-se-sabe" };

const monedas = (x: unknown): bigint | null => (typeof x === "number" && Number.isSafeInteger(x) && x >= 0 ? BigInt(x) : null);

/** Un décimo más de lo que cotiza la entrega: es una parte fija más lo que cuesta ese día la otra red, que sube y baja a cada rato. */
const MARGEN_DE_LA_ENTREGA = 10n;

/**
 * Lo que se le paga a Circle por llevar `monto` a Base y entregarlo: lo que cotiza y un margen chico, porque entre que se cotiza y que se manda puede
 * subir, y si no alcanza no lo entrega. Lo cobra entero aunque le salga menos, así que lo que se muestra como costo ya lleva el margen. Va redondeado
 * para arriba a lo que el puente sabe contar.
 */
export async function costoDelPuente(f: Fuentes, monto: bigint): Promise<CostoDelPuente> {
  let dice: unknown;
  try {
    dice = await traer(f, `${f.circle}/burn/USDC/fees/${STELLAR_EN_EL_PUENTE}/${BASE_EN_EL_PUENTE}?forward=true`);
  } catch (e) {
    if (e instanceof SinRespuesta) return { estado: "no-se-sabe" };
    throw e;
  }
  const comun = Array.isArray(dice) ? dice.filter(esCosa).find((x) => x.finalityThreshold === 2000) : undefined;
  const entrega = esCosa(comun?.forwardFee) ? monedas(comun.forwardFee.high ?? comun.forwardFee.med ?? comun.forwardFee.medium) : null;
  const parte = comun?.minimumFee;
  if (entrega === null || typeof parte !== "number" || !(parte >= 0 && parte < 10_000)) return { estado: "no-se-sabe" };
  // `parte` viene en diezmilésimas del monto, y puede traer decimales.
  const conMargen = entrega + (entrega + MARGEN_DE_LA_ENTREGA - 1n) / MARGEN_DE_LA_ENTREGA;
  const costo = conMargen * PASO_DEL_PUENTE + (monto * BigInt(Math.ceil(parte * 100)) + 999_999n) / 1_000_000n;
  const justo = ((costo + PASO_DEL_PUENTE - 1n) / PASO_DEL_PUENTE) * PASO_DEL_PUENTE;
  return justo > COSTO_MAXIMO_DEL_PUENTE ? { estado: "caro" } : { estado: "sabe", costo: justo };
}

export type EntregaEnBase =
  /** `comprobante`: la transacción de Base (0x…), que es la que le sirve a una casa de cambio para buscarlo. */
  | { estado: "entregada"; comprobante: string }
  /**
   * Todavía no. `fallo`: Circle lo intentó y no pudo. `datos`: lo que hace falta para que la termine cualquiera en Base, que llega siempre a la misma
   * dirección. Null si Circle todavía no dio el visto bueno.
   */
  | { estado: "falta"; fallo: boolean; datos: string | null }
  | { estado: "no-se-sabe" };

const esHex = (x: unknown): x is string => typeof x === "string" && /^0x(?:[0-9a-f]{2})+$/i.test(x);

/** Si Circle ya entregó en Base lo que salió con `comprobante`. Mientras tanto no se pierde: con lo que salió de Stellar, lo puede entregar cualquiera. */
export async function entregaEnBase(f: Fuentes, comprobante: string): Promise<EntregaEnBase> {
  try {
    const dice = await traer(f, `${f.circle}/messages/${STELLAR_EN_EL_PUENTE}?transactionHash=${encodeURIComponent(comprobante)}`);
    const mensajes: unknown[] = esCosa(dice) && Array.isArray(dice.messages) ? dice.messages : [];
    const [m] = mensajes.filter(esCosa), fallo = /fail|error|reject/i.test(String(m?.forwardState ?? ""));
    // La pudo terminar Circle o, si no pudo, cualquier otro.
    const lista = m?.status === "complete", entrego = m?.destinationMintTxHash ?? (fallo ? null : m?.forwardTxHash);
    if (lista && esHex(entrego) && entrego.length === 66) return { estado: "entregada", comprobante: entrego };
    const datos = lista && esHex(m.message) && esHex(m.attestation) ? `to: ${f.red.terminaEnBase}\nreceiveMessage(bytes,bytes)\n1: ${m.message}\n2: ${m.attestation}` : null;
    return { estado: "falta", fallo, datos };
  } catch (e) {
    if (e instanceof SinRespuesta) return { estado: "no-se-sabe" };
    throw e;
  }
}
