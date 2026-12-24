/**
 * La forma exacta de cada papel de la cuenta de quien gana: qué operaciones lleva, en qué orden, quién las hace y con qué condiciones. Es el
 * único lugar que lo dice. `papeles.ts` arma con esto, y `leer.ts` vuelve a armar con esto lo que un sobre dice ser y compara los dos enteros.
 *
 * Todos nacen sin comisión de verdad: la persona no tiene con qué pagarla, y la paga Tinkazo por fuera, con un sobre que envuelve a este
 * (fee-bump). La que se declara adentro es la mínima y no se cobra.
 *
 * Hay papeles firmados hoy que se usan meses después. Un cambio en cualquiera de estas formas los deja sin valor: una prueba guarda el hash de
 * cada una.
 */
import { Account, Memo, Operation, TransactionBuilder, type Transaction, type xdr } from "@stellar/stellar-sdk/base";
import { esCuentaG, type CasaLeida } from "./casa";

/** Por qué no se puede armar un papel, en una palabra fija. `quitar`: antes hay que quitar a quien ayudaba. */
export type RazonDelPapel = "cuenta" | "destino" | "ayudante" | "monto" | "costo" | "nota" | "numero" | "hora" | "quitar";

export class ErrorDePapel extends Error {
  readonly razon: RazonDelPapel;
  constructor(razon: RazonDelPapel) {
    super(`dinero: no se puede armar el papel (${razon})`);
    this.razon = razon;
  }
}

/** La nota que pide el destino: un texto o un número (en decimal). Sin nota, null. */
export type Nota = { tipo: "texto"; valor: string } | { tipo: "id"; valor: string } | null;

export const INT64_MAX = 9_223_372_036_854_775_807n;
const UINT64_MAX = 18_446_744_073_709_551_615n;
const NOTA_MAX_BYTES = 28;
/** Lo que se declara adentro por operación, en stroops: lo mínimo de la red. Va escrito acá porque es parte de la forma. */
export const COMISION_DECLARADA = "100";
/**
 * Cuánto se adelanta el número del primer papel de la ayuda: los movimientos que la cuenta puede hacer sin gastarlo. Queda lejos de cualquier
 * uso de verdad, y adentro del rango que la red le dio a la cuenta al abrirla, así se puede cerrar y abrir de nuevo sin que vuelva a valer.
 * `formaDeQuitarAyuda` cuenta con este mismo salto: si cambia, deja de alcanzar a los papeles firmados con el de antes.
 */
export const SALTO_DE_LA_AYUDA = 1_048_576n;
/**
 * Lo que vale cada firma cuando la ayuda ya entró. Mover el dinero pide dos: la de quien ayuda y la de las reservas, juntas, o la de la dueña sola.
 * Ninguna de esas dos alcanza sin la otra, y las dos juntas no alcanzan para lo demás: empezar un sobre con la cuenta, mover su número, quitar,
 * sumar o cerrar piden la de la dueña.
 */
const PESO_DE_LA_DUENA = 3;
const PESO_DE_QUIEN_AYUDA = 1;
const PESO_DE_LAS_RESERVAS = 1;
const LO_QUE_PIDE_MANDAR = PESO_DE_QUIEN_AYUDA + PESO_DE_LAS_RESERVAS;

function exigir(bien: boolean, razon: RazonDelPapel): asserts bien {
  if (!bien) throw new ErrorDePapel(razon);
}

/** Un monto en diezmillonésimas, con los siete decimales que pide el SDK. */
export function conDecimales(monto: bigint): string {
  const s = monto.toString().padStart(8, "0");
  return `${s.slice(0, -7)}.${s.slice(-7)}`;
}

const exigirMonto = (monto: bigint): void => exigir(typeof monto === "bigint" && monto > 0n && monto <= INT64_MAX, "monto");

/** Una cuenta que es de una persona: ni de Tinkazo ni la del emisor. */
function exigirPersona(c: CasaLeida, cuenta: string, razon: RazonDelPapel): void {
  exigir(esCuentaG(cuenta) && !c.ajenas.has(cuenta), razon);
}

export function exigirDestino(c: CasaLeida, cuenta: string, destino: string): void {
  exigirPersona(c, cuenta, "cuenta");
  exigirPersona(c, destino, "destino");
  exigir(destino !== cuenta, "destino");
}

/**
 * La nota de un envío. Un texto que empieza con `tk:`, con espacios o guiones de por medio y en mayúsculas o minúsculas, es de los pagos de
 * Tinkazo (la orden de una compra o un premio) y no se acepta: es la misma regla de `workers/patrocinio/src/pagos-lista.ts`.
 */
export function memoDe(nota: Nota): Memo {
  if (nota === null) return Memo.none();
  if (nota.tipo === "id") {
    exigir(/^(0|[1-9]\d{0,19})$/.test(nota.valor) && BigInt(nota.valor) <= UINT64_MAX, "nota");
    return Memo.id(nota.valor);
  }
  exigir(nota.tipo === "texto" && typeof nota.valor === "string" && nota.valor.length > 0, "nota");
  exigir(new TextEncoder().encode(nota.valor).length <= NOTA_MAX_BYTES, "nota");
  exigir(!nota.valor.replace(/[\s\-\u2010-\u2015\u2212]/g, "").toLowerCase().startsWith("tk:"), "nota");
  return Memo.text(nota.valor);
}

interface Sobre {
  /** Quién es el origen de todo el sobre. */
  origen: string;
  /** El número de orden del sobre en esa cuenta. */
  numero: bigint;
  operaciones: xdr.Operation[];
  /** Hasta qué segundo vale. En cero no vence. */
  venceS: number;
  nota?: Nota;
  condiciones?: { minAccountSequence?: string; minAccountSequenceAge?: bigint; extraSigners: string[] };
}

function armar(c: CasaLeida, s: Sobre): Transaction {
  exigir(typeof s.numero === "bigint" && s.numero > 0n && s.numero < INT64_MAX, "numero");
  exigir(Number.isSafeInteger(s.venceS) && s.venceS >= 0, "hora");
  const b = new TransactionBuilder(new Account(s.origen, (s.numero - 1n).toString()), {
    fee: COMISION_DECLARADA,
    networkPassphrase: c.passphrase,
    timebounds: { minTime: 0, maxTime: s.venceS },
    memo: memoDe(s.nota ?? null),
    ...s.condiciones,
  });
  for (const op of s.operaciones) b.addOperation(op);
  return b.build();
}

/** Los papeles que se mandan en el momento vencen siempre: todos menos los dos primeros de la ayuda. */
const exigirVencimiento = (venceS: number): void => exigir(venceS > 0, "hora");

/**
 * ABRIR. Lo empieza la cuenta de reservas: paga lo que la red pide tener quieto, crea la cuenta de la persona con 0 y le pone la línea del dólar
 * digital. Lo firman las dos. Si la cuenta ya existe, la red lo rechaza entero, y va `formaDeAbrirLinea`.
 */
export function formaDeAbrir(c: CasaLeida, d: { cuenta: string; numero: bigint; venceS: number }): Transaction {
  exigirPersona(c, d.cuenta, "cuenta");
  exigirVencimiento(d.venceS);
  return armar(c, {
    origen: c.reservas,
    numero: d.numero,
    venceS: d.venceS,
    operaciones: [
      Operation.beginSponsoringFutureReserves({ sponsoredId: d.cuenta }),
      Operation.createAccount({ destination: d.cuenta, startingBalance: "0" }),
      Operation.changeTrust({ asset: c.dolar, source: d.cuenta }),
      Operation.endSponsoringFutureReserves({ source: d.cuenta }),
    ],
  });
}

/**
 * ABRIR UNA QUE YA EXISTE. Cualquiera puede crear la dirección de una persona con solo mandarle XLM, por ejemplo después de cerrarla. Le pone la
 * línea del dólar, y la reserva de esa línea la paga Tinkazo. Lo demás de la cuenta queda como estaba. Lo firman las dos.
 */
export function formaDeAbrirLinea(c: CasaLeida, d: { cuenta: string; numero: bigint; venceS: number }): Transaction {
  exigirPersona(c, d.cuenta, "cuenta");
  exigirVencimiento(d.venceS);
  return armar(c, {
    origen: c.reservas,
    numero: d.numero,
    venceS: d.venceS,
    operaciones: [
      Operation.beginSponsoringFutureReserves({ sponsoredId: d.cuenta }),
      Operation.changeTrust({ asset: c.dolar, source: d.cuenta }),
      Operation.endSponsoringFutureReserves({ source: d.cuenta }),
    ],
  });
}

export interface DatosDeEnvio {
  cuenta: string;
  numero: bigint;
  destino: string;
  /** Lo que llega a destino, en diezmillonésimas. El costo va aparte. */
  monto: bigint;
  nota: Nota;
  venceS: number;
}

/** Un pago en dólares. Sin `source`, sale de la cuenta que empieza el sobre. */
const pago = (c: CasaLeida, destination: string, monto: bigint, source?: string): xdr.Operation =>
  Operation.payment({ destination, asset: c.dolar, amount: conDecimales(monto), ...(source === undefined ? {} : { source }) });

/** MANDAR. A quien recibe, y después el costo exacto a la cuenta de cobros. Lo firma la dueña. */
export function formaDeMandar(c: CasaLeida, d: DatosDeEnvio): Transaction {
  exigirDestino(c, d.cuenta, d.destino);
  exigirMonto(d.monto);
  exigir(c.costo > 0n, "costo");
  exigirVencimiento(d.venceS);
  return armar(c, {
    origen: d.cuenta,
    numero: d.numero,
    venceS: d.venceS,
    nota: d.nota,
    operaciones: [pago(c, d.destino, d.monto), pago(c, c.cobros, c.costo)],
  });
}

/**
 * MANDAR CON LA FIRMA DE QUIEN AYUDA, cuando ya entró a la cuenta. Los dos pagos de siempre, que salen de la cuenta de la dueña. Lo empieza la
 * cuenta de reservas, porque quien ayuda no puede empezar nada con la de ella (`formaDeSumarAyuda`): el número que gasta es el de las reservas.
 * Lo firman quien ayuda y las reservas, y hacen falta las dos para que la red mueva el dinero.
 */
export function formaDeMandarPorAyuda(c: CasaLeida, d: DatosDeEnvio & { ayudante: string }): Transaction {
  exigirAyuda(c, d);
  exigirDestino(c, d.cuenta, d.destino);
  exigirMonto(d.monto);
  exigir(c.costo > 0n, "costo");
  exigirVencimiento(d.venceS);
  return armar(c, {
    origen: c.reservas,
    numero: d.numero,
    venceS: d.venceS,
    nota: d.nota,
    condiciones: { extraSigners: [d.ayudante] },
    operaciones: [pago(c, d.destino, d.monto, d.cuenta), pago(c, c.cobros, c.costo, d.cuenta)],
  });
}

/**
 * SACAR TODO Y CERRAR. Los dos pagos de siempre, saca la línea del dólar y cierra la cuenta. O entra todo o no entra nada: si quedó un solo
 * centavo, la red no deja sacar la línea.
 *
 * Con `monto` en cero no lleva pagos: es la cuenta que ya está vacía. No sirve para irse sin pagar el costo, por lo mismo del centavo.
 *
 * La cuenta se cierra hacia el destino de la persona, y no hacia Tinkazo. Lo que Tinkazo tenía guardado vuelve igual a la cuenta de reservas,
 * porque la red se lo suelta a quien lo pagaba. Lo que se manda al cerrar son los XLM de la propia cuenta: si alguien le mandó algo un segundo
 * antes, le llega a la persona.
 */
export function formaDeCerrar(c: CasaLeida, d: DatosDeEnvio): Transaction {
  exigirDestino(c, d.cuenta, d.destino);
  exigirVencimiento(d.venceS);
  const pagos: xdr.Operation[] = [];
  if (d.monto !== 0n) {
    exigirMonto(d.monto);
    pagos.push(pago(c, d.destino, d.monto));
    if (c.costo > 0n) pagos.push(pago(c, c.cobros, c.costo));
  }
  return armar(c, {
    origen: d.cuenta,
    numero: d.numero,
    venceS: d.venceS,
    nota: d.nota,
    operaciones: [...pagos, Operation.changeTrust({ asset: c.dolar, limit: "0" }), Operation.accountMerge({ destination: d.destino })],
  });
}

export interface DatosDeAyuda {
  cuenta: string;
  ayudante: string;
  numero: bigint;
}

/** Los 32 bits de arriba del número son el ledger en que nació la cuenta. Con un número de otro rango, la cuenta no se podría cerrar. */
export const enSuRango = (hoy: bigint, otro: bigint): boolean => hoy >> 32n === otro >> 32n;

function exigirAyuda(c: CasaLeida, d: { cuenta: string; ayudante: string }): void {
  exigirPersona(c, d.cuenta, "cuenta");
  exigirPersona(c, d.ayudante, "ayudante");
  exigir(d.ayudante !== d.cuenta, "ayudante");
}

/**
 * LA AYUDA, primer papel: empieza a contar. No mueve nada. Deja la cuenta en su número, y desde ahí corre el plazo. Vale con cualquier número
 * anterior de la cuenta, así que recibir y mandar no lo gastan. Pide la firma de la dueña y la de quien ayuda. No vence.
 */
export function formaDeEmpezarAyuda(c: CasaLeida, d: DatosDeAyuda): Transaction {
  exigirAyuda(c, d);
  return armar(c, {
    origen: d.cuenta,
    numero: d.numero,
    venceS: 0,
    condiciones: { minAccountSequence: "0", extraSigners: [d.ayudante] },
    operaciones: [Operation.bumpSequence({ bumpTo: "0" })],
  });
}

/**
 * LA AYUDA, segundo papel: suma la firma de quien ayuda a la cuenta. Su número es el que sigue al del primero, y no acepta otro anterior: solo
 * entra si la cuenta está en el número del primer papel. Cualquier movimiento de la dueña usa ese número y lo deja sin valor. La red mira el
 * número y no de quién era ese primer papel: por eso dos personas nunca llevan los mismos números (`armarAyuda`).
 *
 * Suma dos firmas: la de quien ayuda y la de la cuenta de reservas. La red pide lo mismo para mandar que para dejarle a otro un permiso sobre el
 * dólar, trabar el saldo con una oferta, sumar otras líneas o poner la marca de no cerrarse nunca, y no deja separarlo. Si la de quien ayuda
 * alcanzara sola, podría dejar hecha cualquiera de esas cosas y sacar el dinero después de que la quiten. Con las dos, lo único que sale es lo que
 * las reservas también firman: `formaDeMandarPorAyuda`. Las reservas solas tampoco mueven nada.
 *
 * Todo depende de eso: la llave de las reservas firma solo los papeles que `leerPapel` reconoce. Nunca otro sobre, ni un permiso de contrato.
 *
 * Las dos juntas no pueden sacar a la dueña, sumar a otro ni cerrar la cuenta. Tampoco empezar un sobre con ella ni mover su número: si pudieran, lo
 * subirían hasta el último que existe y ningún papel de la dueña valdría más, tampoco el de quitar. Por eso el umbral bajo es más alto que el medio,
 * que no es lo común y la red lo acepta.
 *
 * Lleva tres firmas: la de la dueña (de antemano), la de quien ayuda y la de la cuenta de reservas, que paga en el momento lo que la red pide
 * por las dos firmas nuevas. Si entra a la red y falla (por ejemplo, porque las reservas no alcanzan), el número se gasta igual y el papel se pierde:
 * hay que mirar ese saldo antes de firmarlo.
 */
export function formaDeSumarAyuda(c: CasaLeida, d: DatosDeAyuda): Transaction {
  exigirAyuda(c, d);
  return armar(c, {
    origen: d.cuenta,
    numero: d.numero,
    venceS: 0,
    condiciones: { minAccountSequenceAge: BigInt(c.esperaS), extraSigners: [d.ayudante] },
    operaciones: [
      Operation.beginSponsoringFutureReserves({ sponsoredId: d.cuenta, source: c.reservas }),
      Operation.setOptions({
        masterWeight: PESO_DE_LA_DUENA,
        lowThreshold: PESO_DE_LA_DUENA,
        medThreshold: LO_QUE_PIDE_MANDAR,
        highThreshold: PESO_DE_LA_DUENA,
        signer: { ed25519PublicKey: d.ayudante, weight: PESO_DE_QUIEN_AYUDA },
      }),
      Operation.setOptions({ signer: { ed25519PublicKey: c.reservas, weight: PESO_DE_LAS_RESERVAS } }),
      Operation.endSponsoringFutureReserves({}),
    ],
  });
}

/**
 * QUITAR LA AYUDA. Lo firma solo la dueña, y sirve en cualquier momento: antes de que quien ayuda empiece, mientras corre el plazo o cuando ya
 * tiene su firma, que no alcanza para trabarlo. Hace todo siempre: saca esa firma y la de las reservas (si no están, la red lo da por hecho) y
 * adelanta el número de la cuenta hasta pasar el de todos los papeles de ayuda firmados hasta hoy, que dejan de valer para siempre. Lo guardado por
 * las dos firmas vuelve a la cuenta de reservas. No queda nada de quien ayudaba: sola nunca pudo dejar hecho nada.
 *
 * Si Tinkazo cambió la cuenta de reservas después de que la ayuda entró, este papel se arma con la de antes: si no, esa firma queda en la cuenta. Sola no
 * mueve nada, pero `armarCerrar` no la cierra mientras esté.
 */
export function formaDeQuitarAyuda(c: CasaLeida, d: DatosDeAyuda & { venceS: number }): Transaction {
  exigirAyuda(c, d);
  exigirVencimiento(d.venceS);
  exigir(typeof d.numero === "bigint" && d.numero > 0n && d.numero < INT64_MAX && enSuRango(d.numero, d.numero + SALTO_DE_LA_AYUDA), "numero");
  return armar(c, {
    origen: d.cuenta,
    numero: d.numero,
    venceS: d.venceS,
    operaciones: [
      Operation.setOptions({ signer: { ed25519PublicKey: d.ayudante, weight: 0 } }),
      Operation.setOptions({ signer: { ed25519PublicKey: c.reservas, weight: 0 } }),
      Operation.bumpSequence({ bumpTo: (d.numero + SALTO_DE_LA_AYUDA).toString() }),
    ],
  });
}
