import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeFragment } from "../protocol/proof";
import { Noche } from "./ayuda-de-pruebas";
import { leerEnlace } from "./enlace";
import { TOPES, escribirRecibo } from "./recibo";

/** El recibo que viene en un enlace: se lee igual que se escribió, y uno armado con mala intención no llega a ocupar la memoria. */

const recibo = new Noche().empezar(["Ana Quispe", "Beto Salas", "Lía Condori"], { etiquetas: ["1. Taza"] }).terminar().recibo();
/** Un recibo bueno con un campo de más que se comprime a casi nada. */
const inflado = (letras: number): Promise<string> => encodeFragment({ ...escribirRecibo(recibo), relleno: " ".repeat(letras) });

afterEach(() => vi.unstubAllGlobals());

describe("el recibo de un enlace", () => {
  it("se lee comprimido y sin comprimir, con el # o sin él", async () => {
    const enlace = await encodeFragment(escribirRecibo(recibo));
    expect(enlace[0]).toBe("z");
    vi.stubGlobal("CompressionStream", undefined);
    const crudo = await encodeFragment(escribirRecibo(recibo));
    expect(crudo[0]).toBe("r");
    for (const texto of [enlace, `#${enlace}`, crudo, `#${crudo}`]) expect(await leerEnlace(texto)).toEqual({ ok: true, recibo });
  });

  it("lo que no es un recibo se dice, y nunca lanza", async () => {
    const enlace = await encodeFragment(escribirRecibo(recibo));
    const otros = ["", "#", "z", "x123", "z***", "r***", "rAAAA", "zAAAA", enlace.slice(0, -20), await encodeFragment({ v: 2, names: ["Ana"] })];
    for (const texto of otros) expect([texto, await leerEnlace(texto)]).toEqual([texto, { ok: false, porque: "no-es" }]);
  });

  it("en un navegador que no sabe descomprimir se dice que es por eso", async () => {
    const enlace = await encodeFragment(escribirRecibo(recibo));
    const sinEsaForma = class {
      constructor() {
        throw new TypeError("deflate-raw");
      }
    };
    for (const deflate of [undefined, sinEsaForma]) {
      vi.stubGlobal("DecompressionStream", deflate);
      expect(await leerEnlace(enlace)).toEqual({ ok: false, porque: "navegador-viejo" });
    }
  });

  it("uno que al abrirse pasa el tope no se lee, venga comprimido o no", async () => {
    const texto = await inflado(200_000);
    expect(texto.length).toBeLessThan(20_000);
    expect(await leerEnlace(texto, 100_000)).toEqual({ ok: false, porque: "muy-grande" });
    expect((await leerEnlace(texto)).ok).toBe(true);
    vi.stubGlobal("CompressionStream", undefined);
    expect(await leerEnlace(await inflado(200_000), 100_000)).toEqual({ ok: false, porque: "muy-grande" });
  });

  it("deja de descomprimir apenas se pasa: no lo abre entero para después medirlo", async () => {
    const entero = 20_000_000;
    const texto = await inflado(entero);
    let salieron = 0;
    const DeVerdad = DecompressionStream;
    vi.stubGlobal(
      "DecompressionStream",
      class {
        readonly writable: WritableStream<BufferSource>;
        readonly readable: ReadableStream<Uint8Array>;
        constructor(forma: CompressionFormat) {
          const real = new DeVerdad(forma);
          const contar = new TransformStream<Uint8Array, Uint8Array>({
            transform(trozo, salida) {
              salieron += trozo.length;
              salida.enqueue(trozo);
            },
          });
          this.writable = real.writable;
          this.readable = real.readable.pipeThrough(contar);
        }
      },
    );
    expect(await leerEnlace(texto, 1_000_000)).toEqual({ ok: false, porque: "muy-grande" });
    expect(salieron).toBeGreaterThan(1_000_000);
    expect(salieron).toBeLessThan(entero / 2);
  });

  it("el tope de siempre deja pasar todo lo que un recibo puede traer", () => {
    // Lo que se lee de un recibo suma hasta `total` letras, y cada una de un nombre puede ocupar más de un byte.
    expect(TOPES.enlace).toBeGreaterThanOrEqual(2 * TOPES.total);
  });
});
