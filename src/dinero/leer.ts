/**
 * El lector: dice si un sobre es exactamente uno de los papeles de la cuenta de quien gana, y ninguna otra cosa. Es la lista cerrada de lo que
 * el servicio firma o paga.
 *
 * No confía en lo que reconoce. Saca del sobre los pocos datos que cambian (la cuenta, el destino, el monto, la nota, el número y el
 * vencimiento), arma de nuevo el papel con `formas.ts` y compara el hash. Lo que el sobre traiga de más, o distinto en un solo byte, da otro
 * hash y no pasa: no hay una lista de cosas prohibidas que se pueda quedar corta.
 *
 * Lo que NO dice, porque pide la red o la hora, y le toca a quien lo usa:
 *   - si las firmas alcanzan: dice de quiénes son las que valen, y cuántas sobran;
 *   - si la cuenta es de las que abrió Tinkazo: la red tiene que decir que la línea del dólar la paga la cuenta de reservas. Un papel de cualquier
 *     otra cuenta se lee igual, y Tinkazo le pagaría la comisión, o la reserva de una firma. Solo al abrir no se mira;
 *   - si hay saldo: el del dólar tiene que alcanzar para el monto y el costo, y al cerrar sin pagos tiene que ser cero. La comisión de afuera se
 *     cobra aunque el papel falle adentro;
 *   - si venció, o si vence demasiado lejos (`venceS`);
 *   - si el número es el que sigue en la cuenta;
 *   - si a una ayuda le toca el segundo papel: antes de firmarlo se busca en la red el primero, por su hash, y se compara con `esSegundoDe`. No
 *     alcanza con tenerlo guardado: tiene que ser el que entró.
 */
import { ed25519 } from "@noble/curves/ed25519.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { type OperationRecord, StrKey, Transaction, xdr } from "@stellar/stellar-sdk/base";
import { esCuentaG, leerCasa, type Casa, type CasaLeida } from "./casa";
import {
  ErrorDePapel,
  formaDeAbrir,
  formaDeAbrirLinea,
  formaDeCerrar,
  formaDeEmpezarAyuda,
  formaDeMandar,
  formaDeQuitarAyuda,
  formaDeSumarAyuda,
  type Nota,
  type RazonDelPapel,
} from "./formas";

interface Comun {
  /** El hash que firma cada uno, en hexadecimal. */
  hash: string;
  /** La cuenta de la persona. */
  cuenta: string;
  /** El número de orden del sobre en su cuenta de origen: la de reservas al abrir, y la de la persona en los demás. */
  numero: string;
  /** Hasta qué segundo vale. En cero no vence: solo `ayuda-empezar` y `ayuda-sumar`. */
  venceS: number;
  /** De las direcciones que nombra el papel, y al mandar también de los otros firmantes que se le pasan, las que ya lo firmaron bien. */
  firmas: string[];
  /** Cuántas firmas no son de ninguna de ellas, están mal o están repetidas. La red no acepta firmas de más. */
  firmasDeMas: number;
}

export type Papel = Comun &
  (
    /** `abrir-linea` es para una cuenta que ya existía: solo le pone la línea del dólar. */
    | { tipo: "abrir" | "abrir-linea" }
    /** `monto` es lo que llega a destino, en diezmillonésimas. Al cerrar una cuenta ya vacía es cero. */
    | { tipo: "mandar" | "cerrar"; destino: string; monto: bigint; nota: Nota }
    | { tipo: "ayuda-empezar" | "ayuda-sumar" | "ayuda-quitar"; ayudante: string }
  );

/**
 * Por qué un sobre no es un papel. `xdr`: no se entiende. `sobre`: es de otra clase (uno envuelto o de la versión vieja). `forma`: sus
 * operaciones no son las de ninguno. `distinto`: se parece a uno y no es igual. Las demás son del dato que está mal.
 */
export type RazonDeNoSer = "xdr" | "sobre" | "forma" | "distinto" | RazonDelPapel;
export type Lectura = { ok: true; papel: Papel } | { ok: false; razon: RazonDeNoSer };

/** El sobre más largo que se mira, en letras: el más grande de los papeles, con todas las firmas que caben, no llega a la mitad. */
const LARGO_MAXIMO = 8_192;

type Dicho = { forma: Transaction; quienes: string[]; datos: DatosDelTipo };
type DatosDelTipo =
  | { tipo: "abrir" | "abrir-linea"; cuenta: string }
  | { tipo: "mandar" | "cerrar"; cuenta: string; destino: string; monto: bigint; nota: Nota }
  | { tipo: "ayuda-empezar" | "ayuda-sumar" | "ayuda-quitar"; cuenta: string; ayudante: string };

type Op<T extends OperationRecord["type"]> = Extract<OperationRecord, { type: T }>;

/** El monto de una operación ("12.5000000") en diezmillonésimas. */
const enteros = (monto: string): bigint => BigInt(monto.replace(".", ""));

function notaDe(memo: xdr.Memo): Nota {
  if (memo.type === "memoNone") return null;
  if (memo.type === "memoId") return { tipo: "id", valor: memo.id.toString() };
  if (memo.type !== "memoText") throw new ErrorDePapel("nota");
  try {
    return { tipo: "texto", valor: memo.text.toStringStrict() };
  } catch {
    throw new ErrorDePapel("nota");
  }
}

/** Qué papel dice ser, y ese papel armado de nuevo con sus datos. Null si las operaciones no son las de ninguno. */
function reconocer(c: CasaLeida, t: Transaction, memo: xdr.Memo, otros: readonly string[]): Dicho | null {
  const ops = t.operations;
  const numero = BigInt(t.sequence);
  const venceS = Number(t.timeBounds?.maxTime ?? 0);
  switch (ops.map((op) => op.type).join(" ")) {
    case "beginSponsoringFutureReserves createAccount changeTrust endSponsoringFutureReserves": {
      const cuenta = (ops[1] as Op<"createAccount">).destination;
      return { forma: formaDeAbrir(c, { cuenta, numero, venceS }), quienes: [cuenta, c.reservas], datos: { tipo: "abrir", cuenta } };
    }
    case "beginSponsoringFutureReserves changeTrust endSponsoringFutureReserves": {
      const cuenta = (ops[0] as Op<"beginSponsoringFutureReserves">).sponsoredId;
      return { forma: formaDeAbrirLinea(c, { cuenta, numero, venceS }), quienes: [cuenta, c.reservas], datos: { tipo: "abrir-linea", cuenta } };
    }
    case "payment payment": {
      const { destination: destino, amount } = ops[0] as Op<"payment">;
      const d = { cuenta: t.source, destino, monto: enteros(amount), nota: notaDe(memo) };
      const quienes = [t.source, ...otros.filter((o) => o !== t.source && esCuentaG(o))];
      return { forma: formaDeMandar(c, { ...d, numero, venceS }), quienes, datos: { tipo: "mandar", ...d } };
    }
    case "payment payment changeTrust accountMerge":
    case "payment changeTrust accountMerge":
    case "changeTrust accountMerge": {
      const primera = ops[0] as OperationRecord;
      const destino = (ops.at(-1) as Op<"accountMerge">).destination;
      const monto = primera.type === "payment" ? enteros(primera.amount) : 0n;
      const d = { cuenta: t.source, destino, monto, nota: notaDe(memo) };
      return { forma: formaDeCerrar(c, { ...d, numero, venceS }), quienes: [t.source], datos: { tipo: "cerrar", ...d } };
    }
    case "bumpSequence":
    case "beginSponsoringFutureReserves setOptions endSponsoringFutureReserves": {
      const firma = t.extraSigners?.[0];
      if (firma?.type !== "signerKeyTypeEd25519") throw new ErrorDePapel("ayudante");
      const d = { cuenta: t.source, ayudante: StrKey.encodeEd25519PublicKey(firma.ed25519.value) };
      if (ops.length === 1) {
        return { forma: formaDeEmpezarAyuda(c, { ...d, numero }), quienes: [d.cuenta, d.ayudante], datos: { tipo: "ayuda-empezar", ...d } };
      }
      const quienes = [d.cuenta, d.ayudante, c.reservas];
      return { forma: formaDeSumarAyuda(c, { ...d, numero }), quienes, datos: { tipo: "ayuda-sumar", ...d } };
    }
    case "setOptions bumpSequence": {
      const { signer } = ops[0] as Op<"setOptions">;
      if (!signer || !("ed25519PublicKey" in signer) || !esCuentaG(signer.ed25519PublicKey)) throw new ErrorDePapel("ayudante");
      const d = { cuenta: t.source, ayudante: signer.ed25519PublicKey };
      return { forma: formaDeQuitarAyuda(c, { ...d, numero, venceS }), quienes: [d.cuenta], datos: { tipo: "ayuda-quitar", ...d } };
    }
    default:
      return null;
  }
}

/** De quiénes son las firmas que valen, cada uno una vez, y cuántas sobran. */
function mirarFirmas(firmas: readonly xdr.DecoratedSignature[], hash: Uint8Array, quienes: readonly string[]): { firmas: string[]; firmasDeMas: number } {
  const valen = new Set<string>();
  for (const { hint, signature } of firmas) {
    const de = quienes.find((q) => !valen.has(q) && valeLaFirma(hint.toBytes(), signature.toBytes(), hash, StrKey.decodeEd25519PublicKey(q)));
    if (de !== undefined) valen.add(de);
  }
  return { firmas: quienes.filter((q) => valen.has(q)), firmasDeMas: firmas.length - valen.size };
}

/** Si una firma es de una llave. La red la busca por su pista (los últimos cuatro bytes de la llave), así que con otra pista no vale. */
function valeLaFirma(pista: Uint8Array, firma: Uint8Array, hash: Uint8Array, publica: Uint8Array): boolean {
  if (firma.length !== 64 || pista.length !== 4 || !pista.every((b, i) => b === publica[28 + i])) return false;
  try {
    return ed25519.verify(firma, hash, publica, { zip215: false });
  } catch {
    return false;
  }
}

/**
 * Si un papel de `ayuda-sumar` es el que sigue a este de `ayuda-empezar`: la misma cuenta, la misma persona que ayuda y el número siguiente.
 * `primero` tiene que ser el que la red dice que entró.
 */
export function esSegundoDe(segundo: Papel, primero: Papel): boolean {
  return (
    segundo.tipo === "ayuda-sumar" &&
    primero.tipo === "ayuda-empezar" &&
    segundo.cuenta === primero.cuenta &&
    segundo.ayudante === primero.ayudante &&
    BigInt(segundo.numero) === BigInt(primero.numero) + 1n
  );
}

/**
 * Lee un sobre en base 64. Nunca lanza por lo que trae el sobre, solo por una configuración mal cargada.
 *
 * `otros` son los demás firmantes que la red dice que tiene la cuenta. Hacen falta para mandar: cuando la ayuda ya entró, el envío lo firma quien
 * ayuda y no la dueña, y sin este dato su firma se cuenta como una de más. Los otros papeles no los firma nadie más que los que nombran.
 */
export function leerPapel(sobre: string, casa: Casa, otros: readonly string[] = []): Lectura {
  const c = leerCasa(casa);
  const no = (razon: RazonDeNoSer): Lectura => ({ ok: false, razon });
  if (typeof sobre !== "string" || sobre.length > LARGO_MAXIMO) return no("xdr");
  let env: xdr.TransactionEnvelope;
  try {
    env = xdr.TransactionEnvelope.fromXDR(sobre, "base64");
    // Un solo texto por sobre: ni espacios, ni bytes de más al final, ni otra forma de escribir lo mismo.
    if (env.toXDR("base64") !== sobre) return no("xdr");
  } catch {
    return no("xdr");
  }
  if (env.type !== "envelopeTypeTx") return no("sobre");
  const { tx, signatures } = env.value;
  try {
    const t = new Transaction(env, c.passphrase);
    const dicho = reconocer(c, t, tx.memo, otros);
    if (dicho === null) return no("forma");
    const bytes = t.hash();
    const hash = bytesToHex(bytes);
    if (bytesToHex(dicho.forma.hash()) !== hash) return no("distinto");
    const comun = { hash, numero: t.sequence, venceS: Number(t.timeBounds?.maxTime ?? 0), ...mirarFirmas(signatures, bytes, dicho.quienes) };
    return { ok: true, papel: { ...comun, ...dicho.datos } };
  } catch (e) {
    return no(e instanceof ErrorDePapel ? e.razon : "forma");
  }
}
