import { describe, expect, it } from "vitest";
import { dondeQuedo, leerMarcas } from "./marcas";

const deHex = (h: string): Uint8Array => Uint8Array.from(Buffer.from(h, "hex"));
/** SHA-256 de "dinero.tinkazo.app" de mentira: acá alcanza con que sea siempre el mismo. */
const HASH = "11".repeat(32);
const lugar = deHex(HASH);
const CONTADOR = "00000000";
const GOOGLE = "ea9b8d664d011d213ce4b6b48cb575d4";
const APPLE = "fbfc3007154e4ecc8c0b6e020557d7bd";
const SAMSUNG = "53414d53554e47000000000000000000";
const WINDOWS = "08987058cadc4b81b6e130de50dcbe96";
/** Al crear: hash, marcas, contador, modelo, largo de la credencial (2) y la credencial. */
const alCrear = (marcas: string, modelo: string): Uint8Array => deHex(HASH + marcas + CONTADOR + modelo + "0002" + "0707");
const alUsar = (marcas: string): Uint8Array => deHex(HASH + marcas + CONTADOR);

describe("las marcas de copia, con vectores escritos a mano", () => {
  // 5d = presencia, verificada, puede copiarse, copiada y con credencial. 4d = lo mismo sin copiar. 45 = de un solo aparato.
  it.each([
    ["Google, copiada", "5d", GOOGLE, "google"],
    ["Apple, copiada", "5d", APPLE, "apple"],
    ["Samsung, copiada", "5d", SAMSUNG, "samsung"],
    ["un guardador que no conocemos, copiada", "5d", "ab".repeat(16), "otra"],
    ["un guardador que no dice quién es, copiada", "5d", "00".repeat(16), "sin-nombre"],
    ["Google, todavía sin copiar", "4d", GOOGLE, "todavia-no"],
    ["Windows, de un solo aparato", "45", WINDOWS, "solo-aca"],
    ["Google, pero de un solo aparato: mandan las marcas y no el modelo", "45", GOOGLE, "solo-aca"],
    ["copiada sin poder copiarse: no se entiende", "55", GOOGLE, "no-se-sabe"],
    ["sin la persona verificada", "59", GOOGLE, "no-se-sabe"],
    ["sin la persona presente", "5c", GOOGLE, "no-se-sabe"],
  ])("%s", (_que, marcas, modelo, donde) => {
    const m = leerMarcas(alCrear(marcas, modelo), lugar);
    expect(dondeQuedo(m, m?.modelo ?? null)).toBe(donde);
  });

  it("al usarla vienen las marcas sin el modelo", () => {
    expect(leerMarcas(alUsar("1d"), lugar)).toEqual({ puedeCopiarse: true, copiada: true, modelo: null });
    expect(leerMarcas(alUsar("0d"), lugar)).toEqual({ puedeCopiarse: true, copiada: false, modelo: null });
    expect(leerMarcas(alUsar("05"), lugar)).toEqual({ puedeCopiarse: false, copiada: false, modelo: null });
  });

  it("sin el modelo tampoco se sabe quién la guarda, y no se confunde con un guardador que no conocemos", () => {
    expect(dondeQuedo(leerMarcas(alUsar("1d"), lugar), null)).toBe("sin-nombre");
  });

  it("lee el modelo byte por byte", () => {
    expect(leerMarcas(alCrear("5d", GOOGLE), lugar)?.modelo).toBe(GOOGLE);
  });

  it("lo que no se entiende no se adivina: sin datos, cortos o de otra dirección", () => {
    expect(leerMarcas(null, lugar)).toBeNull();
    expect(leerMarcas(alUsar("1d").subarray(0, 36), lugar)).toBeNull();
    expect(leerMarcas(alUsar("1d"), deHex("22".repeat(32)))).toBeNull();
    expect(dondeQuedo(null, GOOGLE)).toBe("no-se-sabe");
  });
});
