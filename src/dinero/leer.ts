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
 *   - si la cuenta tiene los firmantes que ese papel necesita: `firmantesSirven`, con los que diga la red. Nadie entra a ayudar donde ya hay otra
 *     firma, y quien manda por ayuda tiene que estar adentro;
 *   - si la cuenta es de las que abrió Tinkazo: la red tiene que decir que la línea del dólar la paga la cuenta de reservas. Un papel de cualquier
 *     otra cuenta se lee igual, y Tinkazo le pagaría la comisión, o la reserva de una firma. Solo al abrir no se mira;
 *   - si hay saldo: `saldoSirve`, con el que diga la red. Al mandar tiene que alcanzar, y al cerrar tiene que ser justo. La comisión de afuera se
 *     cobra aunque el papel falle adentro;
 *   - si venció, o si vence demasiado lejos (`venceS`);
 *   - si el número sirve hoy en la cuenta que empieza el sobre: `numeroSirve`, con la secuencia que diga la red. En `ayuda-empezar` no es el que
 *     sigue;
 *   - si a una ayuda le toca el segundo papel: antes de firmarlo se busca en la red el primero, por su hash, y se compara con `esSegundoDe`. No
 *     alcanza con tenerlo guardado: tiene que ser el que entró.
 *
 * La llave de las reservas no firma nada que este lector no reconozca. Con la ayuda adentro es una de las dos firmas que mueven el dinero de una
 * persona (`formaDeSumarAyuda`): un sobre cualquiera, firmado con ella, puede ser la mitad que le falta a quien ayuda.
 */
import { ed25519 } from "@noble/curves/ed25519.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { type OperationRecord, StrKey, Transaction, xdr } from "@stellar/stellar-sdk/base";
import { esCuentaG, leerCasa, type Casa, type CasaLeida } from "./casa";
import {
  enSuRango,
  ErrorDePapel,
  formaDeAbrir,
  formaDeAbrirLinea,
  formaDeCerrar,
  formaDeEmpezarAyuda,
  formaDeMandar,
  formaDeMandarPorAyuda,
  formaDeQuitarAyuda,
  formaDeSumarAyuda,
  type Nota,
  type RazonDelPapel,
  SALTO_DE_LA_AYUDA,
} from "./formas";

interface Comun {
  /** El hash que firma cada uno, en hexadecimal. */
  hash: string;
  /** La cuenta de la persona. */
  cuenta: string;
  /** El número de orden del sobre en su cuenta de origen: la de reservas al abrir y en `mandar-ayuda`, y la de la persona en los demás. */
  numero: string;
  /** Hasta qué segundo vale. En cero no vence: solo `ayuda-empezar` y `ayuda-sumar`. */
  venceS: number;
  /** De las direcciones que tienen que firmar ese papel, las que ya lo firmaron bien. */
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
    /** El envío que firma quien ayuda, en vez de la dueña. */
    | { tipo: "mandar-ayuda"; ayudante: string; destino: string; monto: bigint; nota: Nota }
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
  | { tipo: "mandar-ayuda"; cuenta: string; ayudante: string; destino: string; monto: bigint; nota: Nota }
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

/** De quién es la firma que el sobre pide además de la de su cuenta. */
function firmaPedida(t: Transaction): string {
  const firma = t.extraSigners?.[0];
  if (firma?.type !== "signerKeyTypeEd25519") throw new ErrorDePapel("ayudante");
  return StrKey.encodeEd25519PublicKey(firma.ed25519.value);
}

/** Qué papel dice ser, y ese papel armado de nuevo con sus datos. Null si las operaciones no son las de ninguno. */
function reconocer(c: CasaLeida, t: Transaction, memo: xdr.Memo): Dicho | null {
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
      const { destination: destino, amount, source } = ops[0] as Op<"payment">;
      const envio = { destino, monto: enteros(amount), nota: notaDe(memo) };
      if (t.source === c.reservas) {
        const d = { cuenta: source ?? "", ayudante: firmaPedida(t), ...envio };
        return { forma: formaDeMandarPorAyuda(c, { ...d, numero, venceS }), quienes: [d.ayudante, c.reservas], datos: { tipo: "mandar-ayuda", ...d } };
      }
      const d = { cuenta: t.source, ...envio };
      return { forma: formaDeMandar(c, { ...d, numero, venceS }), quienes: [t.source], datos: { tipo: "mandar", ...d } };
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
    case "beginSponsoringFutureReserves setOptions setOptions endSponsoringFutureReserves": {
      const d = { cuenta: t.source, ayudante: firmaPedida(t) };
      if (ops.length === 1) {
        return { forma: formaDeEmpezarAyuda(c, { ...d, numero }), quienes: [d.cuenta, d.ayudante], datos: { tipo: "ayuda-empezar", ...d } };
      }
      const quienes = [d.cuenta, d.ayudante, c.reservas];
      return { forma: formaDeSumarAyuda(c, { ...d, numero }), quienes, datos: { tipo: "ayuda-sumar", ...d } };
    }
    case "setOptions setOptions bumpSequence": {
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
 * Si el número de un papel sirve hoy en la cuenta que lo empieza. `secuencia` es la que dice la red de esa cuenta: la de reservas al abrir y en
 * `mandar-ayuda`, y la de la persona en los demás. Todos llevan el número que sigue, menos `ayuda-empezar`: ese se firma adelantado, y sirve hasta
 * que la cuenta llega a su número. Uno más adelantado que eso no salió de `armarAyuda`, y uno de otro rango dejaría la cuenta sin poder cerrarse.
 */
export function numeroSirve(papel: Papel, secuencia: string): boolean {
  if (typeof secuencia !== "string" || !/^\d{1,19}$/.test(secuencia)) return false;
  const hoy = BigInt(secuencia);
  const numero = BigInt(papel.numero);
  if (papel.tipo !== "ayuda-empezar") return numero === hoy + 1n;
  return numero > hoy && numero <= hoy + SALTO_DE_LA_AYUDA && enSuRango(hoy, numero + 1n);
}

/**
 * Si el saldo en dólares deja que un papel entre. `tiene` es lo que dice la red de la cuenta de la persona, y `trabado` lo que tiene comprometido en
 * ofertas (`selling_liabilities`), las dos cosas en diezmillonésimas. Al mandar tiene que alcanzar para el monto y el costo. Al cerrar tiene que ser
 * justo eso, o cero si no lleva pagos: con un centavo de más, la red no deja sacar la línea y el papel falla entero. Los demás no mueven dinero.
 */
export function saldoSirve(papel: Papel, casa: Casa, { tiene, trabado }: { tiene: bigint; trabado: bigint }): boolean {
  const { costo } = leerCasa(casa);
  if (papel.tipo === "mandar" || papel.tipo === "mandar-ayuda") return tiene - trabado >= papel.monto + costo;
  if (papel.tipo === "cerrar") return trabado === 0n && tiene === (papel.monto === 0n ? 0n : papel.monto + costo);
  return true;
}

/**
 * Si la cuenta de la persona tiene los firmantes que un papel necesita. `firmantes` son las direcciones que dice la red, con la suya. Para empezar o
 * sumar una ayuda no puede haber ninguna otra firma: las reservas pagarían una de más, y quedarían dos personas ayudando. Para mandar por ayuda tienen
 * que estar esa persona y las reservas. Los demás sirven igual con cualquiera.
 */
export function firmantesSirven(papel: Papel, casa: Casa, firmantes: readonly string[]): boolean {
  const { reservas } = leerCasa(casa);
  const otros = new Set(firmantes.filter((f) => f !== papel.cuenta));
  if (papel.tipo === "mandar-ayuda") return otros.has(papel.ayudante) && otros.has(reservas);
  if (papel.tipo === "ayuda-empezar" || papel.tipo === "ayuda-sumar") return otros.size === 0;
  return true;
}

/** Lee un sobre en base 64. Nunca lanza por lo que trae el sobre, solo por una configuración mal cargada. */
export function leerPapel(sobre: string, casa: Casa): Lectura {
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
    const dicho = reconocer(c, t, tx.memo);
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
