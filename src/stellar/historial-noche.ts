import { HORIZON_URLS, type NetworkName } from "./config";
import { leerHistorial } from "./historial";
import { type ContratoOficial, contratosOficiales, passphraseDe } from "./oficiales";
import { cuentasDeLaNoche } from "./cuentas-que-sellan";
import type { SelloDeLaNoche } from "../noche";

/**
 * Los sellos de una noche, leídos del historial de transacciones de Stellar.
 *
 * El contrato guarda cada sorteo un tiempo (7 días en la red de prueba y 120 en la
 * principal). Después, la noche solo queda en el historial. Horizon no busca por
 * organizadora ni por contrato: lista las transacciones de una cuenta. Por eso se
 * leen las cuentas por donde pasa un sello (`cuentas-que-sellan.ts`): la que paga, las
 * selladoras de la llave, las sorteadoras y la propia organizadora si es una cuenta común.
 *
 * De cada transacción no se le cree el contenido a Horizon: cada `seal` pasa por
 * `leerHistorial`, que recalcula el hash del sobre, exige un contrato oficial y lee
 * los argumentos. Que entró, en qué ledger y a qué hora cerró, sí se le cree, como
 * en todo el historial (docs/amenazas.md).
 *
 * Si se sorteó no lo dice el sello. Lo dice un `draw` que salió bien con el número de
 * ese sello en el mismo contrato. El número no viaja en los argumentos del sello (lo
 * devuelve el contrato), pero sí en su sobre: la huella de lo que escribe lleva la
 * entrada `Raffle(número)` que el sello crea. Comparar solo la firma de la ronda no
 * alcanza: dos sellos de cualquier cuenta con la misma ronda tienen la misma firma, y
 * el sorteo de uno haría pasar por sorteado al otro. Un sorteo que mandó otra cuenta
 * no se ve, y un sello sin su número tampoco se ata, así que sin eso no se afirma
 * nada (`drawn: null`), y nunca que no se sorteó.
 */

type Fetch = typeof fetch;

export interface OpcionesDeLaNoche {
  red: NetworkName;
  /** La organizadora: solo sus sellos cuentan. */
  organizer: string;
  /** Las cuentas cuyas transacciones se listan. */
  cuentas: readonly string[];
  /** La noche, en segundos: lo sellado fuera de esto no cuenta. */
  desde: number;
  hasta: number;
  /** Un ledger conocido de la noche y la hora en que cerró: de ahí se calcula desde dónde listar. */
  cerca: { ledger: number; closedAt: number };
  /** Para las pruebas: otro `fetch`, otra dirección de Horizon u otros contratos oficiales. */
  fetch?: Fetch;
  horizon?: string;
  contratos?: readonly ContratoOficial[];
  /** Cuántas transacciones por pedido (200, lo más que da Horizon) y cuántos pedidos por cuenta como mucho (10). */
  porPagina?: number;
  maxPaginas?: number;
  /** Cuánto se espera cada pedido (8 s). */
  tiempoMs?: number;
  /** Cuánto se espera entre un intento y el siguiente (700 ms). */
  esperaMs?: number;
  /**
   * Cuánto puede durar toda la lectura (15 s). Lo que no alcanzó a leerse deja la noche incompleta: una página que
   * espera esto no puede quedar mirando sin fin.
   */
  plazoTotalMs?: number;
  /** Para las pruebas: el reloj, en milisegundos. */
  ahora?: () => number;
  /**
   * Falso si se sabe que `cuentas` no son todas las que pueden sellar por la organizadora (en la red de prueba, una
   * cuenta de contrato sella por selladoras que no están en la lista): lo leído puede estar bien, pero no se da por completo.
   */
  listaCompleta?: boolean;
  /** Cuántas cuentas se leen a la vez (3). */
  aLaVez?: number;
}

export type LecturaDeLaNoche = { ok: true; sellos: SelloDeLaNoche[]; completo: boolean } | { ok: false };

/**
 * Lo más rápido que cierra un ledger, en ledgers por segundo: uno cada 4 segundos. Cierran cada 5 o 6, así que contar
 * con 4 arranca antes de la noche y nunca después.
 */
export const LEDGERS_POR_SEGUNDO_MAX = 1 / 4;
/**
 * Después del final de la noche se siguen buscando sorteos un día: el sorteo de un sello lo puede mandar cualquiera y
 * cuando quiera. En la red de Prueba, el 20 de diciembre de 2026, el último sello de una noche se sorteó 13 horas después.
 */
const MARGEN_DEL_SORTEO_S = 24 * 3600;
const POR_PAGINA = 200;
const MAX_PAGINAS = 10;
const TIEMPO_MS = 8_000;
const INTENTOS = 2;
const ESPERA_MS = 700;
const PLAZO_TOTAL_MS = 15_000;
const A_LA_VEZ = 3;
const ES_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;

const hex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

interface Registro {
  hash: string;
  paging_token: string;
  created_at: string;
  successful: boolean;
  envelope_xdr: string;
}

/**
 * Un pedido a Horizon con su tiempo y sus reintentos, sin pasar de `resta()` ms. `"antes"` si Horizon contesta que
 * eso es anterior a lo que guarda (410). `null` si no contestó bien.
 */
async function pedir(url: string, op: OpcionesDeLaNoche, resta: () => number): Promise<unknown | "antes" | null> {
  const f = op.fetch ?? fetch;
  for (let i = 0; i < INTENTOS; i++) {
    if (i) await new Promise((r) => setTimeout(r, Math.min((op.esperaMs ?? ESPERA_MS) * i, Math.max(0, resta()))));
    const plazo = Math.min(op.tiempoMs ?? TIEMPO_MS, resta());
    if (plazo <= 0) return null;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), plazo);
    try {
      const r = await f(url, { signal: ctl.signal });
      if (r.status === 429 || r.status >= 500) continue;
      if (r.status === 410) return "antes";
      if (!r.ok) return null;
      return (await r.json()) as unknown;
    } catch {
      /* un corte o un tiempo agotado: se vuelve a preguntar */
    } finally {
      clearTimeout(t);
    }
  }
  return null;
}

/** El ledger más viejo que guarda este Horizon (`history_elder_ledger` de su raíz), o `null` si no lo dice. */
async function ledgerMasViejo(base: string, op: OpcionesDeLaNoche, resta: () => number): Promise<number | null> {
  const raiz = await pedir(new URL(`${base}/`).toString(), op, resta);
  const n = raiz && typeof raiz === "object" ? (raiz as { history_elder_ledger?: unknown }).history_elder_ledger : undefined;
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Lo que trae un registro de Horizon, si tiene la forma; si no, `null`. */
function registroDe(x: unknown): (Registro & { cierre: number }) | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Partial<Registro>;
  if (typeof r.hash !== "string" || typeof r.paging_token !== "string" || typeof r.envelope_xdr !== "string" || typeof r.successful !== "boolean") return null;
  if (typeof r.created_at !== "string" || !ES_HORA.test(r.created_at)) return null;
  const cierre = Math.floor(Date.parse(r.created_at) / 1000);
  if (!Number.isSafeInteger(cierre)) return null;
  return { ...(r as Registro), cierre };
}

type Sdk = Pick<typeof import("@stellar/stellar-sdk"), "TransactionBuilder" | "Address" | "scValToNative">;
type Tx = import("@stellar/stellar-sdk").Transaction;
type ScVal = import("@stellar/stellar-sdk").xdr.ScVal;

/** Un número de sorteo (u64), como texto, o `null` si no lo es. */
function numeroDe(x: unknown): string | null {
  return typeof x === "bigint" && x >= 0n ? x.toString() : null;
}

/**
 * El número del sorteo que crea un `seal`, leído de su sobre: la única entrada `Raffle(número)` de `contrato` en lo
 * que escribe. `null` si no está o si hay más de una. Nunca lanza.
 */
function numeroDelSello(sdk: Sdk, tx: Tx, contrato: string): string | null {
  try {
    const sobre = tx.toEnvelope();
    if (sobre.type !== "envelopeTypeTx") return null;
    const ext = sobre.v1.tx.ext;
    if (ext.type !== "sorobanData") return null;
    const numeros = new Set<string>();
    for (const k of ext.sorobanData.resources.footprint.readWrite) {
      if (k.type !== "contractData" || sdk.Address.fromScAddress(k.contractData.contract).toString() !== contrato) continue;
      const clave = sdk.scValToNative(k.contractData.key) as unknown;
      if (!Array.isArray(clave) || clave.length !== 2 || clave[0] !== "Raffle") continue;
      const n = numeroDe(clave[1]);
      if (n) numeros.add(n);
    }
    return numeros.size === 1 ? ([...numeros][0] as string) : null;
  } catch {
    return null;
  }
}

/** Qué función de un contrato oficial llama la transacción, con el contrato y el número del sorteo. Nunca lanza. */
function queLlama(
  sdk: Sdk,
  red: NetworkName,
  r: Registro,
  oficiales: readonly ContratoOficial[],
): { funcion: "seal"; contrato: string; id: string | null } | { funcion: "draw"; contrato: string; id: string } | null {
  try {
    const tx = sdk.TransactionBuilder.fromXDR(r.envelope_xdr, passphraseDe(red));
    const interior = "innerTransaction" in tx ? tx.innerTransaction : tx;
    // El sobre tiene que ser el del hash que dice Horizon, el de afuera o el de adentro.
    if (![hex(tx.hash()), hex(interior.hash())].includes(r.hash)) return null;
    const o = interior.operations[0];
    if (interior.operations.length !== 1 || !o || o.type !== "invokeHostFunction" || o.func.type !== "hostFunctionTypeInvokeContract") return null;
    const llamada = o.func.invokeContract;
    const contrato = sdk.Address.fromScAddress(llamada.contractAddress).toString();
    if (!oficiales.some((c) => c.red === red && c.contractId === contrato)) return null;
    const funcion = llamada.functionName.toString();
    if (funcion === "seal") return { funcion, contrato, id: numeroDelSello(sdk, interior, contrato) };
    if (funcion !== "draw" || llamada.args.length !== 2) return null;
    const id = numeroDe(sdk.scValToNative(llamada.args[0] as ScVal) as unknown);
    return id ? { funcion, contrato, id } : null;
  } catch {
    return null;
  }
}

/**
 * Los sellos de `organizer` entre `desde` y `hasta`, leídos de las transacciones de `cuentas`, varias a la vez.
 * `{ ok: false }` si no se pudo leer ninguna cuenta. `completo` es falso si alguna se cortó por el tope de pedidos
 * antes del final de la noche, si alguna no contestó, si Horizon ya no guarda el principio de la noche o si se sabe
 * que la lista de cuentas no alcanza (`listaCompleta`): puede haber más.
 */
export async function sellosDeLaNocheEnElHistorial(op: OpcionesDeLaNoche): Promise<LecturaDeLaNoche> {
  const base = op.horizon ?? (HORIZON_URLS as Record<string, string | undefined>)[op.red];
  if (!base || op.cuentas.length === 0) return { ok: false };
  let sdk: Sdk;
  try {
    const { TransactionBuilder, Address, scValToNative } = await import("@stellar/stellar-sdk");
    sdk = { TransactionBuilder, Address, scValToNative };
  } catch {
    return { ok: false };
  }
  const oficiales = op.contratos ?? contratosOficiales(op.red);
  const porPagina = Math.max(1, Math.min(POR_PAGINA, op.porPagina ?? POR_PAGINA));
  const maxPaginas = Math.max(1, op.maxPaginas ?? MAX_PAGINAS);
  // Desde un ledger que seguro es de antes de la noche: el TOID de Horizon pone el ledger en los 32 bits de arriba.
  const desdeLedger = Math.max(1, op.cerca.ledger - Math.ceil(Math.max(0, op.cerca.closedAt - op.desde) * LEDGERS_POR_SEGUNDO_MAX) - 1);
  const finDeLosSorteos = op.hasta + MARGEN_DEL_SORTEO_S;

  const ahora = op.ahora ?? Date.now;
  const limite = ahora() + Math.max(0, op.plazoTotalMs ?? PLAZO_TOTAL_MS);
  const resta = (): number => limite - ahora();

  const sellos = new Map<string, SelloDeLaNoche>();
  /** El número de cada sello en su contrato, si su sobre lo trae. */
  const numeros = new Map<string, string>();
  /** Los sorteos que salieron bien, por contrato y número. */
  const sorteados = new Set<string>();
  let leidas = 0;
  let completo = op.listaCompleta ?? true;

  /** Una cuenta, página por página, hasta el final de los sorteos, el tope de pedidos o el plazo. */
  const leerCuenta = async (cuenta: string): Promise<void> => {
    let cursor = String(BigInt(desdeLedger) << 32n);
    let terminada = false;
    let paginas = 0;
    let contesto = false;
    let reubicada = false;
    while (!terminada && paginas < maxPaginas && resta() > 0) {
      const url = new URL(`${base}/accounts/${encodeURIComponent(cuenta)}/transactions`);
      url.searchParams.set("order", "asc");
      url.searchParams.set("limit", String(porPagina));
      url.searchParams.set("cursor", cursor);
      const respuesta = await pedir(url.toString(), op, resta);
      paginas++;
      if (respuesta === "antes") {
        // El principio de la noche es anterior a lo que guarda Horizon: se sigue desde lo más viejo que tiene, una
        // vez, y lo que había antes no se vio. El Horizon de hoy contesta 410 solo en orden descendente, y esta lectura
        // va en ascendente: queda por si otro lo hace. Lo que vale para todos es mirar su raíz al final (abajo).
        const viejo = reubicada ? null : await ledgerMasViejo(base, op, resta);
        if (viejo === null) break;
        reubicada = true;
        completo = false;
        cursor = String(BigInt(viejo) << 32n);
        continue;
      }
      const crudos = (respuesta as { _embedded?: { records?: unknown[] } } | null)?._embedded?.records;
      if (!Array.isArray(crudos)) break;
      contesto = true;
      const antes = cursor;
      for (const crudo of crudos) {
        // El cursor avanza con cada registro, aunque no sirva: una página entera de registros rotos no se pide otra vez.
        const token = crudo && typeof crudo === "object" ? (crudo as { paging_token?: unknown }).paging_token : undefined;
        if (typeof token === "string" && token !== "") cursor = token;
        const r = registroDe(crudo);
        if (!r) continue;
        if (r.cierre > finDeLosSorteos) {
          terminada = true;
          break;
        }
        if (!r.successful || r.cierre < op.desde) continue;
        const llama = queLlama(sdk, op.red, r, oficiales);
        if (!llama) continue;
        if (llama.funcion === "draw") {
          sorteados.add(`${llama.contrato}:${llama.id}`);
          continue;
        }
        if (r.cierre > op.hasta) continue;
        // El sello, leído y comprobado igual que el de un comprobante: el registro ya está, no se pide de nuevo.
        const lectura = await leerHistorial(op.red, r.hash, {
          fetch: (async () => new Response(JSON.stringify(crudo), { status: 200 })) as Fetch,
          horizon: base,
          contratos: oficiales,
          intentos: 1,
          esperaMs: 0,
        });
        if (!lectura.ok || lectura.sello.organizer !== op.organizer) continue;
        const s = lectura.sello;
        if (sellos.has(s.hashInterior)) continue;
        // El número va si el sobre lo trae: es único y lo ata el hash de la transacción. Así el sello coincide con las
        // tandas hermanas y las otras partes que lo nombran solo por su número.
        sellos.set(s.hashInterior, {
          ...(llama.id ? { id: llama.id } : {}),
          stx: s.hashInterior,
          contract: s.contractId,
          organizer: s.organizer,
          listHash: s.listHash,
          round: s.round,
          count: s.count,
          sealedAt: s.closedAt,
          drawn: null,
        });
        if (llama.id) numeros.set(s.hashInterior, `${s.contractId}:${llama.id}`);
      }
      if (crudos.length < porPagina) terminada = true;
      // Una página que no movió el cursor se repetiría igual: se deja, y la noche queda incompleta.
      else if (cursor === antes) break;
    }
    if (contesto) leidas++;
    if (!terminada) completo = false;
  };

  // Varias cuentas a la vez, con el mismo plazo: una lenta o con muchas páginas no deja sin leer a las demás.
  const fila = [...op.cuentas];
  const aLaVez = Math.max(1, Math.min(fila.length, op.aLaVez ?? A_LA_VEZ));
  await Promise.all(
    Array.from({ length: aLaVez }, async () => {
      for (let c = fila.shift(); c !== undefined; c = fila.shift()) await leerCuenta(c);
    }),
  );
  if (leidas === 0) return { ok: false };
  // En orden ascendente, Horizon no avisa si el principio de la noche es anterior a lo que guarda: contesta desde su
  // ledger más viejo, sin error. Antes de dar la noche por completa se pregunta por ese ledger, una vez. Si es posterior
  // al de arranque, o si no lo dice, lo de antes pudo no verse.
  if (completo) {
    const viejo = await ledgerMasViejo(base, op, resta);
    if (viejo === null || viejo > desdeLedger) completo = false;
  }

  // Si se sorteó: un `draw` que salió bien, de las cuentas leídas, con el número de ese sello en su contrato.
  const lista = [...sellos.values()].sort((a, b) => a.sealedAt - b.sealedAt);
  for (const s of lista) {
    const n = s.stx ? numeros.get(s.stx) : undefined;
    if (n && sorteados.has(n)) s.drawn = true;
  }
  return { ok: true, sellos: lista, completo };
}

/**
 * La noche de una organizadora en el historial, por las cuentas que pagan y sellan por ella (`cuentas-que-sellan.ts`).
 * Lo usan la página del evento y Comprobar.
 *
 * Nunca se da por completa. Horizon lista solo las transacciones en las que una cuenta participa, y un `seal` lo puede
 * mandar cualquier cuenta con la autorización de la organizadora adentro: ni la organizadora ni la que paga aparecen
 * en esa transacción. Lo leído vale (un sorteo que falta sigue siendo amarillo), pero nunca se dice que están todos.
 */
export function nocheDeLaCuentaEnElHistorial(
  op: Pick<OpcionesDeLaNoche, "red" | "organizer" | "desde" | "hasta" | "cerca"> & Partial<Pick<OpcionesDeLaNoche, "fetch" | "horizon" | "contratos">>,
): Promise<LecturaDeLaNoche> {
  return sellosDeLaNocheEnElHistorial({
    ...op,
    cuentas: cuentasDeLaNoche(op.red, op.organizer),
    listaCompleta: false,
  });
}
