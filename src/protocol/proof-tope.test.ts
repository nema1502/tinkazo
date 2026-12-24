import { afterEach, describe, expect, it, vi } from "vitest";
import vectors from "../../docs/vectors.json";
import { TOPE_DEL_FRAGMENTO, decodeFragment, decodeProof, encodeFragment } from "./proof";

/**
 * El enlace de un comprobante v2 se abre por trozos y con tope (#840). Un fragmento `z` de pocas letras puede abrirse a cientos de
 * megas: `decodeFragment` corta al pasar `TOPE_DEL_FRAGMENTO`, sin armar el texto entero, y lanza como cualquier enlace que no se puede
 * leer. Lo de siempre se sigue leyendo igual: los vectores, un enlace de antes tal como se escribió y una lista grande de verdad.
 */

/** Un comprobante con la lista de `docs/vectors.json`, escrito con el `encodeFragment` de antes de este cambio. */
const DE_ANTES =
  "zLY49btwwEIWvQkzNYvVLSZ2wjo0EXsCxnW2MFCNyJNPhcjajZYoNcoqcwKWLFD6DLhZok_LDN--9-Qk_oMs1RDzQDN0T7FCWP6g-Jz8fCTR8YplI7fCA0YOG22RXfR1YaAYNW5TAs9o-8_e0nvcR1R5lwlVeeZpY3fPLhT4Eiqi2HB3LWnWHQ2B1k05-eROhM2h44HFt76fkAwpouGcnfmJ1R8s7goY9BhKP6pH_J3Z-ShRUL5Yu3xx8QPWQltd_uo9OlrdZ7X0IFi-jHFDtKDo-r3wtGC2rj8PyurxfIlcYPQVUW0krLr9ni6Ju_QHts4evGoRTdNAVeV6VrTEaZj9FPCUh6ACNwbppHSLVjbFmyGqqx7ZoGlfSMAxmKOrGbVpnsLZFgS5zozOVK3Iqs6y04-DsWFBubVWO5UhUVy0OY47W0NiiBQ1H8ed16ktEdeRAgsqRevTxG54ZNMyEgVx_gi4zTVvVTb7Z_PoL";

/** `bytes` ceros comprimidos como los escribe `encodeFragment`: unas pocas decenas de KB que se abren a `bytes`. */
async function ceros(bytes: number): Promise<string> {
  const comprimido = new Uint8Array(await new Response(new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
  return "z" + Buffer.from(comprimido).toString("base64url");
}

/** Cuenta los bytes que salen del descompresor de verdad. */
function contarLoQueSale(): { salieron: number } {
  const cuenta = { salieron: 0 };
  const DeVerdad = DecompressionStream;
  vi.stubGlobal(
    "DecompressionStream",
    class {
      readonly writable: WritableStream<BufferSource>;
      readonly readable: ReadableStream<Uint8Array>;
      constructor(forma: CompressionFormat) {
        const real = new DeVerdad(forma);
        this.writable = real.writable;
        this.readable = real.readable.pipeThrough(
          new TransformStream<Uint8Array, Uint8Array>({
            transform(trozo, salida) {
              cuenta.salieron += trozo.length;
              salida.enqueue(trozo);
            },
          }),
        );
      }
    },
  );
  return cuenta;
}

afterEach(() => vi.unstubAllGlobals());

/** Cómo terminó: el mensaje con que lanzó, o que se abrió. Sin el objeto abierto, que con megas de texto traba el informe de la prueba. */
const comoTermina = (p: Promise<unknown>): Promise<string> => p.then(() => "se abrió", (e: unknown) => (e instanceof Error ? e.message : String(e)));

describe("el enlace de un comprobante v2 se abre con tope", () => {
  it("unos ceros comprimidos que pasan el tope no se abren: lanza sin haber armado el texto entero", async () => {
    const entero = 4 * TOPE_DEL_FRAGMENTO;
    const fragmento = await ceros(entero);
    expect(fragmento.length).toBeLessThan(100_000);
    const cuenta = contarLoQueSale();
    expect(await comoTermina(decodeFragment(fragmento))).toBe("proof-too-big");
    expect(cuenta.salieron).toBeGreaterThan(TOPE_DEL_FRAGMENTO);
    expect(cuenta.salieron).toBeLessThan(entero / 2);
  });

  it("uno bien formado que pasa el tope tampoco se abre: se toma como un enlace que no se puede leer", async () => {
    const fragmento = await encodeFragment({ names: ["Ana"], relleno: " ".repeat(TOPE_DEL_FRAGMENTO + 1) });
    expect(await comoTermina(decodeFragment(fragmento))).toBe("proof-too-big");
    expect(await comoTermina(decodeProof(fragmento))).toBe("proof-too-big");
  });

  it("un enlace de antes se lee tal como se escribió, con la lista de los vectores", async () => {
    const leido = (await decodeFragment(`#${DE_ANTES}`)) as { names: string[]; round: number; signature: string };
    expect(leido.names).toEqual(vectors.list);
    expect(leido.round).toBe(vectors.quicknet.round);
    expect(leido.signature).toBe(vectors.quicknet.signature);
    const prueba = await decodeProof(DE_ANTES);
    expect(prueba.names).toEqual(vectors.list);
  });

  it("una lista grande de verdad entra de sobra: 100.000 nombres con apellido", async () => {
    const names = Array.from({ length: 100_000 }, (_, i) => `Persona Número ${i} Apellidoslargos Inventados`);
    const fragmento = await encodeFragment({ names });
    expect(JSON.stringify({ names }).length).toBeGreaterThan(4_000_000);
    expect(((await decodeFragment(fragmento)) as { names: string[] }).names).toEqual(names);
  });

  it("sin comprimir, y en un navegador que no sabe descomprimir, sigue como siempre", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    const crudo = await encodeFragment({ names: vectors.list });
    expect(crudo.startsWith("r")).toBe(true);
    expect(((await decodeFragment(crudo)) as { names: string[] }).names).toEqual(vectors.list);
    await expect(decodeFragment(DE_ANTES)).rejects.toThrow("proof-no-decompression");
  });

  it("con CompressionStream pero sin DecompressionStream, también se dice que el navegador no sabe descomprimir", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    expect(await comoTermina(decodeFragment(DE_ANTES))).toBe("proof-no-decompression");
  });
});
