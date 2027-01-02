/**
 * A dónde van los dólares: entender lo que pegó la persona, y mirar si esa cuenta los puede recibir antes de mover nada.
 *
 * Dos errores pierden la plata para siempre, y acá se frenan los dos:
 *  - mandarla a una dirección mal copiada o de nadie;
 *  - mandarla directo a una casa de cambio. Ahí todos comparten una dirección y a cada uno lo distingue una nota, que un envío desde una cuenta
 *    con huella no puede llevar. Casi ninguna casa lo avisa en la red, así que se mira si es una conocida y cómo son los últimos pagos que recibió.
 *    Que es de una persona se dice solo con pagos a la vista y ninguna nota: con pocos, o con alguna nota, no se sabe, y se dice. Lo que se saca de
 *    las notas es una sospecha: se avisa fuerte y no cierra el paso, porque a cualquiera le llega propaganda. A una casa se le manda por Base, que
 *    no pide nota.
 */
import { keccak_256 } from "@noble/hashes/sha3.js";
import { Asset, StrKey, xdr } from "@stellar/stellar-sdk/base";
import { conPaciencia, cuentasSegun, enLosDos, type EstadoDeCuenta, guardadoEn, SinRespuesta, traer, type Fuentes } from "./leer";
import type { RedDeDolares } from "./redes";

// ---------- lo que pegó la persona ----------

export type Pegado =
  | { tipo: "vacio" }
  /** Una cuenta de Stellar: la de una persona (G…), o una que se abre con la huella (C…). */
  | { tipo: "stellar"; cuenta: string }
  /** Una dirección de Base, escrita como la dio la casa de cambio. `control`: trae en sus mayúsculas la cuenta que dice si está bien copiada. */
  | { tipo: "base"; direccion: string; control: boolean }
  /** Trae adentro el número de alguien en una casa de cambio (M…). */
  | { tipo: "con-numero" }
  /** Es la clave secreta de alguien. No se usa, no se muestra y se borra. */
  | { tipo: "secreta" }
  /** Empieza bien y le falta, le sobra o tiene cambiada alguna letra. */
  | { tipo: "mal-copiada" }
  | { tipo: "no-es" };

/** Espacios, saltos y los caracteres que no se ven y a veces viajan con lo copiado. */
const LO_QUE_NO_SE_VE = /[\s\u00ad\u200b-\u200f\u2028-\u202f\u2060-\u2064\ufeff]+/g;

/** La dirección de Base escrita con sus mayúsculas de control (EIP-55): cada letra va en mayúscula según la huella de la dirección misma. */
export function conMayusculas(direccion: string): string {
  const letras = direccion.slice(2).toLowerCase();
  const huella = keccak_256(new TextEncoder().encode(letras));
  return `0x${Array.from(letras, (c, i) => ((((huella[i >> 1] ?? 0) >> (i % 2 === 0 ? 4 : 0)) & 0xf) >= 8 ? c.toUpperCase() : c)).join("")}`;
}

export function leerLoPegado(texto: string): Pegado {
  const palabras = texto.trim().split(/\s+/);
  // Doce palabras o más, todas de letras: es la frase con que se recupera una cuenta.
  if (palabras.length >= 12 && palabras.every((p) => /^[a-zá-úñ]+$/i.test(p))) return { tipo: "secreta" };
  const limpio = texto.replace(LO_QUE_NO_SE_VE, "");
  if (limpio === "") return { tipo: "vacio" };
  if (/^0x/i.test(limpio)) {
    const resto = limpio.slice(2);
    if (!/^[0-9a-f]{40}$/i.test(resto)) return { tipo: "mal-copiada" };
    if (/^0{40}$/.test(resto)) return { tipo: "no-es" };
    const direccion = `0x${resto}`;
    // Toda en minúsculas o toda en mayúsculas no trae su control: muchas casas la dan así. Queda como vino, que es como la persona la va a comparar.
    if (resto === resto.toLowerCase() || resto === resto.toUpperCase()) return { tipo: "base", direccion, control: false };
    return conMayusculas(direccion) === direccion ? { tipo: "base", direccion, control: true } : { tipo: "mal-copiada" };
  }
  const grande = limpio.toUpperCase();
  if (/^S[A-Z2-7]{55}$/.test(grande)) return { tipo: "secreta" };
  if (StrKey.isValidEd25519PublicKey(grande) || StrKey.isValidContract(grande)) return { tipo: "stellar", cuenta: grande };
  if (/^M[A-Z2-7]{68}$/.test(grande)) return { tipo: "con-numero" };
  // Con la forma de una de Stellar y sin su control, está mal copiada. Un texto cualquiera que empieza con G, no.
  return /^[GC][A-Z2-7]{20,}$/.test(grande) ? { tipo: "mal-copiada" } : { tipo: "no-es" };
}

// ---------- si los puede recibir ----------

export type Destino =
  | { estado: "sirve" }
  /** Los puede recibir, y no se pudo mirar si es de una casa de cambio: lo tiene que decir la persona. */
  | { estado: "sirve-sin-saber-de-quien" }
  /** Es de una casa de cambio: es una conocida, o la cuenta avisa que pide nota. Directo, la plata se pierde. */
  | { estado: "de-una-casa" }
  /** Los puede recibir, y recibe como si fuera de una casa de cambio. No es seguro. */
  | { estado: "parece-de-una-casa" }
  /** Nadie la abrió todavía, o no es una cuenta que pueda tener dólares. */
  | { estado: "no-existe" }
  /** Existe y no acepta dólares, no los puede recibir o no le entran más. */
  | { estado: "no-los-recibe" }
  /** La misma cuenta de donde salen, o un lugar donde se pierden: quien emite el dólar, o un contrato que no es una cuenta de las nuestras. */
  | { estado: "no-vale" }
  | { estado: "no-se-sabe" };

type Estado = Destino["estado"];
const clavePublica = (cuenta: string): xdr.PublicKey => xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(cuenta));
/** El aviso de una cuenta que pide nota (SEP-29). */
const AVISO_DE_NOTA = "config.memo_required";
/** La línea puede recibir: autorizada del todo. */
const LINEA_AUTORIZADA = 1;

async function cuentaComunEn(f: Fuentes, servidor: string, cuenta: string, monto: bigint): Promise<Estado> {
  const accountId = clavePublica(cuenta);
  const { entradas } = await guardadoEn(f, servidor, [
    xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })),
    xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({ accountId, asset: new Asset("USDC", f.red.emisor).toTrustLineXdrObject() })),
    xdr.LedgerKey.data(new xdr.LedgerKeyData({ accountId, dataName: AVISO_DE_NOTA })),
  ]);
  if (!entradas.some((e) => e.type === "account")) return "no-existe";
  if (entradas.some((e) => e.type === "data")) return "de-una-casa";
  const linea = entradas.find((e) => e.type === "trustline");
  if (linea?.type !== "trustline") return "no-los-recibe";
  const { balance, limit, flags, ext } = linea.trustLine;
  const prometido = ext.type === "v1" ? BigInt(ext.v1.liabilities.buying) : 0n;
  const entra = BigInt(balance) + prometido + monto <= BigInt(limit);
  return (flags & LINEA_AUTORIZADA) !== 0 && entra ? "sirve" : "no-los-recibe";
}

/** Lo que dicen los últimos pagos que recibió una cuenta. */
export interface PagosQueRecibio {
  /** Los pagos de verdad: de un centavo de dólar o de XLM para arriba. */
  recibio: number;
  conNota: number;
  /** Las notas que vinieron con polvo o con otra moneda. Casi siempre son propaganda: no hacen sospechar, y tampoco dejan decir que es de una persona. */
  otrasNotas: number;
}

/** Con cuántos pagos recibidos a la vista, y todos sin nota, se puede decir que es de una persona. */
const PAGOS_PARA_SABER = 5;
/** Con cuántas notas ya son varias. Se cuentan aunque se repitan: a una casa le llegan muchos pagos con la misma. */
const VARIAS_NOTAS = 3;

/** Desde cuánto cuenta un pago, en dólares o en XLM. */
const DESDE_CUANTO = 0.01;

/** De quién parece una cuenta por lo que recibió. Con varias notas, y uno de cada cuatro pagos con la suya, detrás puede haber una casa. */
export function deQuienParece({ recibio, conNota, otrasNotas }: PagosQueRecibio): "casa" | "persona" | "no-se-sabe" {
  if (conNota >= VARIAS_NOTAS && conNota * 4 >= recibio) return "casa";
  return conNota + otrasNotas === 0 && recibio >= PAGOS_PARA_SABER ? "persona" : "no-se-sabe";
}

const esCosa = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Un pago que no es polvo, en el dólar de `emisor` o en XLM. */
const esDeVerdad = (p: Record<string, unknown>, emisor: string): boolean =>
  (p.asset_type === "native" || (p.asset_code === "USDC" && p.asset_issuer === emisor)) && Number(p.amount) >= DESDE_CUANTO;

/** Cuenta las notas de una página de pagos de Horizon. Solo pagos comunes que entraron a esa cuenta. Las notas de los premios de Tinkazo no cuentan. */
export function contarNotas(pagina: unknown, cuenta: string, emisor: string): PagosQueRecibio | null {
  const registros = esCosa(pagina) && esCosa(pagina._embedded) ? pagina._embedded.records : null;
  if (!Array.isArray(registros)) return null;
  let recibio = 0, conNota = 0, otrasNotas = 0;
  for (const p of registros) {
    if (!esCosa(p) || p.type !== "payment" || p.to !== cuenta || p.from === cuenta || !esCosa(p.transaction)) continue;
    const { memo, memo_type: clase } = p.transaction;
    const nota = typeof memo === "string" && memo !== "" && clase !== "none" && !memo.startsWith("tk:") ? 1 : 0;
    if (esDeVerdad(p, emisor)) {
      recibio++;
      conNota += nota;
    } else otrasNotas += nota;
  }
  return { recibio, conNota, otrasNotas };
}

const POR_PAGINA = 100;
/** Una casa puede pasar cientos de pagos sin recibir ninguno, porque manda más de lo que le entra: se mira más atrás antes de rendirse. */
const PAGINAS = 4;

async function deQuienEs(f: Fuentes, cuenta: string): Promise<"casa" | "persona" | "no-se-sabe"> {
  const van: PagosQueRecibio = { recibio: 0, conNota: 0, otrasNotas: 0 };
  let desde = "";
  try {
    for (let n = 0; n < PAGINAS; n++) {
      const pagina = await traer(f, `${f.red.horizon}/accounts/${cuenta}/payments?order=desc&limit=${POR_PAGINA}&join=transactions${desde && `&cursor=${desde}`}`);
      const pagos = contarNotas(pagina, cuenta, f.red.emisor);
      if (!pagos) break;
      van.recibio += pagos.recibio;
      van.conNota += pagos.conNota;
      van.otrasNotas += pagos.otrasNotas;
      const parece = deQuienParece(van), registros = (pagina as { _embedded: { records: unknown[] } })._embedded.records, ultimo = registros[registros.length - 1];
      if (parece !== "no-se-sabe") return parece;
      if (registros.length < POR_PAGINA || !esCosa(ultimo) || !/^\d+$/.test(String(ultimo.paging_token))) break;
      desde = String(ultimo.paging_token);
    }
  } catch (e) {
    if (!(e instanceof SinRespuesta)) throw e;
  }
  return "no-se-sabe";
}

const noVale = (red: RedDeDolares, desde: string, a: string): boolean => [desde, red.emisor, red.dolar, red.puente].includes(a);

/**
 * Si esa cuenta de Stellar puede recibir `monto`, antes de mover nada. `codigo` es el de las cuentas que se abren con la huella: de las que son
 * un contrato se acepta solo esa clase, porque mandar a un contrato cualquiera los pierde.
 */
export async function mirarDestino(f: Fuentes, o: { desde: string; a: string; monto: bigint; codigo: string }): Promise<Destino> {
  if (noVale(f.red, o.desde, o.a)) return { estado: "no-vale" };
  if (f.red.casas.includes(o.a)) return { estado: "de-una-casa" };
  if (StrKey.isValidContract(o.a)) {
    // La pegó la persona, y no salió de su llave: que uno la dé por buena no alcanza si el otro dice que ahí hay otra cosa.
    const [dicen = [] as EstadoDeCuenta[]] = await cuentasSegun(f, [o.a], o.codigo);
    if (dicen.includes("esta")) return { estado: dicen.includes("otra") ? "no-se-sabe" : "sirve" };
    return { estado: dicen.every((d) => d === "otra") ? "no-vale" : dicen.every((d) => d === "no-esta") ? "no-existe" : "no-se-sabe" };
  }
  const deLaRed = async (): Promise<Estado> => {
    const [x, y] = await enLosDos(f, (s) => cuentaComunEn(f, s, o.a, o.monto));
    const dicen = [x, y].filter((e): e is Estado => e !== null);
    if (dicen.includes("de-una-casa")) return "de-una-casa";
    // Distinto: la cuenta recién se preparó y uno todavía no se enteró, o uno miente. Se pregunta otra vez. Un no de uno solo tampoco alcanza.
    return dicen.every((e) => e === dicen[0]) && (dicen.length === 2 || dicen[0] === "sirve") ? (dicen[0] as Estado) : "no-se-sabe";
  };
  const estado = await conPaciencia(deLaRed, (e) => e !== "no-se-sabe", 2, f.pacienciaMs);
  if (estado !== "sirve") return { estado };
  return { estado: { casa: "parece-de-una-casa", persona: "sirve", "no-se-sabe": "sirve-sin-saber-de-quien" }[await deQuienEs(f, o.a)] as Estado };
}
