import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Con la noche a la vista, leer un enlace baja el código que limpia `noche` y `otras` (`./noche`). Si esa bajada falla
 * (la red se corta a medias, un celular lento, un archivo viejo después de una actualización), el enlace sigue siendo
 * un comprobante o un evento válido: se lee como sin la bandera, sin esos campos.
 */

const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";

beforeEach(() => {
  vi.resetModules();
  // El código de la noche no baja: pedirlo falla.
  vi.doMock("./noche", () => {
    throw new Error("Failed to fetch dynamically imported module");
  });
});

afterEach(() => {
  vi.doUnmock("./noche");
  vi.resetModules();
});

describe("un enlace válido con la noche prendida cuando el código de la noche no baja", () => {
  it("un comprobante con tandas hermanas se lee, sin ellas", async () => {
    const { decodeProof, encodeProof } = await import("./proof");
    const proof = { v: 2, names: ["Ana", "Beto"], round: 1000, noche: { t: [{ id: "1" }, { id: "2" }] } } as unknown as Parameters<typeof encodeProof>[0];
    const leido = await decodeProof(await encodeProof(proof), true);
    expect(leido.names).toEqual(["Ana", "Beto"]);
    expect(leido.noche).toBeUndefined();
  });

  it("un evento con tandas hermanas y sorteos de otras partes se lee, sin ellos", async () => {
    const { decodeEvento, encodeEvento } = await import("./evento");
    const sorteo = { v: 2, names: ["Ana", "Beto"], round: 1000, sealedAt: 100, ganadores: ["Ana"], net: "testnet", contract: CONTRATO, id: "1", noche: { t: [{ id: "1" }, { id: "2" }] } } as never;
    const hash = await encodeEvento("Meetup: Parte 1 de 2", [sorteo], [{ contract: CONTRATO, id: "9" }]);
    const ev = await decodeEvento(hash, true);
    expect(ev.titulo).toBe("Meetup: Parte 1 de 2");
    expect(ev.sorteos).toHaveLength(1);
    expect(ev.sorteos[0]?.noche).toBeUndefined();
    expect(ev.otras).toBeUndefined();
  });
});
