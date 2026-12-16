/**
 * Un lector de CBOR mínimo y estricto, para lo único que hace falta leer del registro de una passkey: el objeto de atestación
 * (`{fmt, attStmt, authData}`) y la llave COSE que viene dentro de los datos del autenticador. Enteros, bytes, textos,
 * arreglos, mapas y los valores simples falso, verdadero y nulo. Sin largos indefinidos, sin etiquetas y sin números de punto
 * flotante: lo que no se espera, lanza.
 */

export type ValorCbor = number | Uint8Array | string | ValorCbor[] | Map<number | string, ValorCbor> | boolean | null;

export class ErrorDeCbor extends Error {
  constructor(codigo: string) {
    super(`cbor-${codigo}`);
    this.name = "ErrorDeCbor";
  }
}

/** Lo más hondo que se anida: un registro de passkey no pasa de tres niveles. */
const MAX_HONDO = 8;

/** Lee un valor desde `desde` y devuelve el valor y dónde termina. */
export function leerCbor(bytes: Uint8Array, desde = 0, hondo = 0): { valor: ValorCbor; fin: number } {
  if (hondo > MAX_HONDO) throw new ErrorDeCbor("hondo");
  const inicial = bytes[desde];
  if (inicial === undefined) throw new ErrorDeCbor("corto");
  const mayor = inicial >> 5;
  const info = inicial & 0x1f;
  let i = desde + 1;
  let largo: number;
  if (info < 24) largo = info;
  else if (info === 24 || info === 25 || info === 26 || info === 27) {
    const cuantos = info === 24 ? 1 : info === 25 ? 2 : info === 26 ? 4 : 8;
    if (i + cuantos > bytes.length) throw new ErrorDeCbor("corto");
    let n = 0;
    for (let k = 0; k < cuantos; k++) n = n * 256 + (bytes[i + k] ?? 0);
    if (!Number.isSafeInteger(n)) throw new ErrorDeCbor("grande");
    largo = n;
    i += cuantos;
  } else throw new ErrorDeCbor("indefinido");
  switch (mayor) {
    case 0:
      return { valor: largo, fin: i };
    case 1:
      return { valor: -1 - largo, fin: i };
    case 2:
    case 3: {
      if (i + largo > bytes.length) throw new ErrorDeCbor("corto");
      const tramo = bytes.slice(i, i + largo);
      if (mayor === 2) return { valor: tramo, fin: i + largo };
      let texto: string;
      try {
        texto = new TextDecoder("utf-8", { fatal: true }).decode(tramo);
      } catch {
        throw new ErrorDeCbor("texto");
      }
      return { valor: texto, fin: i + largo };
    }
    case 4: {
      const lista: ValorCbor[] = [];
      for (let k = 0; k < largo; k++) {
        const r = leerCbor(bytes, i, hondo + 1);
        lista.push(r.valor);
        i = r.fin;
      }
      return { valor: lista, fin: i };
    }
    case 5: {
      const mapa = new Map<number | string, ValorCbor>();
      for (let k = 0; k < largo; k++) {
        const clave = leerCbor(bytes, i, hondo + 1);
        if (typeof clave.valor !== "number" && typeof clave.valor !== "string") throw new ErrorDeCbor("clave");
        if (mapa.has(clave.valor)) throw new ErrorDeCbor("clave-repetida");
        const valor = leerCbor(bytes, clave.fin, hondo + 1);
        mapa.set(clave.valor, valor.valor);
        i = valor.fin;
      }
      return { valor: mapa, fin: i };
    }
    case 7:
      if (info === 20) return { valor: false, fin: i };
      if (info === 21) return { valor: true, fin: i };
      if (info === 22) return { valor: null, fin: i };
      throw new ErrorDeCbor("simple");
    default:
      throw new ErrorDeCbor("etiqueta");
  }
}

/** Lee un valor que ocupa los bytes enteros. */
export function leerCborEntero(bytes: Uint8Array): ValorCbor {
  const r = leerCbor(bytes, 0);
  if (r.fin !== bytes.length) throw new ErrorDeCbor("sobra");
  return r.valor;
}
