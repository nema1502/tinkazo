/**
 * Quién manda lo que ya firmó la huella, y paga los centavos del envío. Ninguno es de Tinkazo, y ninguno puede cambiar lo firmado.
 *
 *  1. Un servicio gratis, abierto a cualquiera. Da una llave de uso en el momento, sin cuenta y sin datos de nadie.
 *  2. Otra billetera de la persona, si en este navegador hay una.
 *
 * Lo que contestan no se toma por cierto: si salió o no salió lo dice la red (`quePaso`).
 */
import { Account, Keypair, Operation, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { funcionDe } from "../../../src/dolares/armar";
import { enLosDos, esperar, type Fuentes, horaDeLaRed, numeroDeOrden, preguntar, primeroElQueAnda, probarEn, SinRespuesta } from "../../../src/dolares/leer";
import { revisarSobre, SOBRE_VALE_S } from "../../../src/dolares/revisar";
import type { Firmada } from "./firmar";

/** `mandado`: alguien lo tomó. `comprobante` es su transacción, si la dijo. */
export type Pagado = { estado: "mandado"; comprobante: string | null } | { estado: "no-pudo" };

const NO_PUDO: Pagado = { estado: "no-pudo" };
const esHash = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);

// ---------- si va a salir ----------

/** `no`: la red dice que así no sale, y con qué texto. `no-se-sabe`: nadie contestó, y se puede probar igual. */
export type VaASalir = { estado: "si"; datos: xdr.SorobanTransactionData; costo: bigint } | { estado: "no"; error: string } | { estado: "no-se-sabe" };

/** Le pregunta a la red si lo firmado sale, sin mandarlo. Alcanza con que uno diga que sí: el otro puede ir un bloque atrás. */
export async function vaASalir(f: Fuentes, firmada: Firmada): Promise<VaASalir> {
  let error: string | null = null;
  for (const servidor of primeroElQueAnda(f)) {
    try {
      const p = await probarEn(f, servidor, funcionDe(f.red, firmada.llamada), [firmada.entrada]);
      if (p.salio) return { estado: "si", datos: p.datos, costo: p.costo };
      error = p.error;
    } catch (e) {
      if (!(e instanceof SinRespuesta)) throw e;
    }
  }
  return error === null ? { estado: "no-se-sabe" } : { estado: "no", error };
}

/** Lo que contesta cada servidor que dice que así no sale. Para cuando uno dijo que sí y quien lo manda dijo que no. */
export async function porQueNoSale(f: Fuentes, firmada: Firmada): Promise<string[]> {
  const dicen = await enLosDos(f, (s) => probarEn(f, s, funcionDe(f.red, firmada.llamada), [firmada.entrada]));
  return dicen.flatMap((p) => (p && !p.salio ? [p.error] : []));
}

// ---------- el servicio gratis ----------

/** Cuánto se espera que lo mande: le pregunta a la red, lo manda y espera a que entre. La llave la da en el momento. */
const TOPE_DEL_GRATIS_MS = 60_000;
const TOPE_DE_LA_LLAVE_MS = 12_000;
const VECES = 3;

type DelGratis = { estado: number; dice: Record<string, unknown> } | "corte" | "tarde";

/** Un pedido al servicio gratis. Sigue aunque se cierre la página: cerrar en este momento no lo deja a medias. */
async function pedirle(f: Fuentes, direccion: string, llave: string | null, cuerpo: string | null): Promise<DelGratis> {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), cuerpo === null ? TOPE_DE_LA_LLAVE_MS : TOPE_DEL_GRATIS_MS);
  try {
    const r = await (f.fetch ?? fetch)(direccion, {
      method: cuerpo === null ? "GET" : "POST",
      headers: { ...(cuerpo === null ? {} : { "content-type": "application/json" }), ...(llave ? { authorization: `Bearer ${llave}` } : {}) },
      ...(cuerpo === null ? {} : { body: cuerpo, keepalive: true }),
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: corte.signal,
    });
    const dice: unknown = await r.json();
    return { estado: r.status, dice: typeof dice === "object" && dice !== null ? (dice as Record<string, unknown>) : {} };
  } catch {
    return corte.signal.aborted ? "tarde" : "corte";
  } finally {
    clearTimeout(reloj);
  }
}

export interface Gratis {
  mandar(firmada: Firmada): Promise<Pagado>;
}

/** Pudo haber salido y nadie lo dijo. */
const SIN_COMPROBANTE: Pagado = { estado: "mandado", comprobante: null };

/**
 * El servicio gratis de `direccion`. La llave de uso vive en la memoria de la página y cada una tiene su tope por día: si se acaba, o si ya no
 * vale, se pide otra una sola vez. Mandar dos veces lo mismo no lo saca dos veces: cada firma sirve una sola.
 */
export function crearGratis(f: Fuentes, direccion: string, pausaMs = 2_000): Gratis {
  let llave: string | null = null;
  const pedirLlave = async (): Promise<string | null> => {
    const r = await pedirle(f, `${direccion}/gen`, null, null);
    const dada = typeof r === "string" ? null : r.dice.apiKey;
    return typeof dada === "string" && /^[\w-]{8,200}$/.test(dada) ? dada : null;
  };
  return {
    async mandar(firmada) {
      const cuerpo = JSON.stringify({ params: { func: funcionDe(f.red, firmada.llamada).toXdr("base64"), auth: [firmada.entrada.toXdr("base64")] } });
      let conOtraLlave = false;
      for (let vez = 1; vez <= VECES; vez++) {
        llave ??= await pedirLlave();
        if (!llave) return NO_PUDO;
        const r = await pedirle(f, direccion, llave, cuerpo);
        if (r === "tarde") return SIN_COMPROBANTE;
        const datos = r === "corte" ? null : (r.dice.data as { hash?: unknown; code?: unknown } | null | undefined);
        if (r !== "corte" && r.dice.success === true) return { estado: "mandado", comprobante: esHash(datos?.hash) ? datos.hash : null };
        if (datos?.code === "WAIT_TIMEOUT") return SIN_COMPROBANTE;
        if (datos?.code === "POOL_CAPACITY") {
          await esperar(pausaMs);
          continue;
        }
        // Una llave que ya no vale contesta sin permiso para navegadores, y acá se ve como un corte.
        if (conOtraLlave || !(r === "corte" || r.estado === 401 || r.estado === 403 || datos?.code === "FEE_LIMIT_EXCEEDED")) return r === "corte" ? SIN_COMPROBANTE : NO_PUDO;
        conOtraLlave = true;
        llave = null;
      }
      return NO_PUDO;
    },
  };
}

// ---------- otra billetera de la persona ----------

/** Lo que se usa de la billetera del navegador. Es la forma de `@stellar/freighter-api`, que es como habla Varial. */
export interface BilleteraDelNavegador {
  isConnected(): Promise<{ isConnected: boolean; error?: unknown }>;
  requestAccess(): Promise<{ address: string; error?: unknown }>;
  getNetwork(): Promise<{ networkPassphrase: string; error?: unknown }>;
  signTransaction(sobre: string, o: { networkPassphrase: string; address: string }): Promise<{ signedTxXdr: string; error?: unknown }>;
}

/** Por qué no pagó la otra billetera. `no-quiso`: la persona dijo que no, o la billetera no firmó. */
export type RazonDeBilletera = "no-quiso" | "otra-red" | "sin-fondos" | "no-se-sabe" | "no-sale";
export type PagadoConOtra = { estado: "mandado"; comprobante: string } | { estado: "no-pudo"; porque: RazonDeBilletera };

/** Lo más que puede costar un envío, en stroops: lo que vale despertar una cuenta dormida, con margen. */
export const TOPE_DEL_ENVIO = 15_000_000n;
/** Lo que se ofrece para entrar en el bloque, además de lo que cuesta. */
const PARA_ENTRAR = 10_000n;

export const hayBilletera = async (b: BilleteraDelNavegador): Promise<boolean> => {
  try {
    const r = await b.isConnected();
    return !r.error && r.isConnected;
  } catch {
    return false;
  }
};

/** Lo paga la cuenta que la persona tiene en su billetera. De ahí sale solo el costo: el sobre se lee entero antes y después de que lo firme. */
export async function pagarConOtra(f: Fuentes, b: BilleteraDelNavegador, firmada: Firmada, ahora: () => number = Date.now): Promise<PagadoConOtra> {
  const no = (porque: RazonDeBilletera): PagadoConOtra => ({ estado: "no-pudo", porque });
  try {
    const { address, error } = await b.requestAccess();
    if (error || !address) return no("no-quiso");
    const enRed = await b.getNetwork();
    if (!enRed.error && enRed.networkPassphrase !== f.red.passphrase) return no("otra-red");
    const [orden, sale, ahoraS] = await Promise.all([numeroDeOrden(f, address), vaASalir(f, firmada), horaDeLaRed(f, ahora)]);
    if (orden.estado !== "esta") return no(orden.estado === "no-esta" ? "sin-fondos" : "no-se-sabe");
    if (sale.estado !== "si") return no(sale.estado === "no" ? "no-sale" : "no-se-sabe");
    const t = new TransactionBuilder(new Account(address, orden.numero.toString()), { fee: PARA_ENTRAR.toString(), networkPassphrase: f.red.passphrase, timebounds: { minTime: 0, maxTime: ahoraS + SOBRE_VALE_S } })
      .addOperation(Operation.invokeHostFunction({ func: funcionDe(f.red, firmada.llamada), auth: [firmada.entrada] }))
      .setSorobanData(sale.datos)
      .build();
    const sobre = t.toXDR();
    if (revisarSobre(f.red, sobre, { paga: address, autorizacion: firmada.entrada, tope: TOPE_DEL_ENVIO, ahoraS })) return no("no-sale");
    const firmado = await b.signTransaction(sobre, { networkPassphrase: f.red.passphrase, address });
    if (firmado.error || !firmado.signedTxXdr) return no("no-quiso");
    // Lo que volvió tiene que ser lo mismo, con la firma de esa cuenta: hay billeteras que firman con la que tengan abierta.
    const suHash = t.hash(), vuelta = TransactionBuilder.fromXDR(firmado.signedTxXdr, f.red.passphrase), quien = Keypair.fromPublicKey(address);
    const igual = vuelta.hash().every((x, i) => x === suHash[i]) && vuelta.signatures.some((s) => quien.verify(suHash, s.signature.toBytes()));
    if (!igual) return no("no-quiso");
    return await mandarSobre(f, firmado.signedTxXdr, Array.from(suHash, (n) => n.toString(16).padStart(2, "0")).join(""));
  } catch (e) {
    return no(e instanceof SinRespuesta ? "no-se-sabe" : "no-quiso");
  }
}

/** Por qué un servidor no tomó el sobre. Sin fondos es lo único que arregla la persona. */
function porQueNoEntro(r: Record<string, unknown>): RazonDeBilletera {
  try {
    const { type } = xdr.TransactionResult.fromXdr(String(r.errorResultXdr), "base64").result;
    return type === "txInsufficientBalance" || type === "txNoAccount" ? "sin-fondos" : "no-sale";
  } catch {
    return "no-sale";
  }
}

/** Se lo manda a los dos servidores: la red lo toma una sola vez, aunque le llegue repetido. */
async function mandarSobre(f: Fuentes, sobre: string, comprobante: string): Promise<PagadoConOtra> {
  const dicen = await Promise.all(
    f.red.servidores.map(async (s): Promise<"si" | RazonDeBilletera> => {
      try {
        const r = await preguntar(f, s, "sendTransaction", { transaction: sobre });
        return r.status === "PENDING" || r.status === "DUPLICATE" ? "si" : r.status === "ERROR" ? porQueNoEntro(r) : "no-se-sabe";
      } catch (e) {
        if (e instanceof SinRespuesta) return "no-se-sabe";
        throw e;
      }
    }),
  );
  if (dicen.includes("si")) return { estado: "mandado", comprobante };
  return { estado: "no-pudo", porque: (["sin-fondos", "no-sale", "no-se-sabe"] as const).find((x) => dicen.includes(x)) ?? "no-se-sabe" };
}
