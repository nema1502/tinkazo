import { bytesToHex } from "@noble/hashes/utils.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { canonicalList, listHash } from "../protocol/canonical";
import { datosDeLaLista, GANADORES, LISTA_DE_EJEMPLO } from "./lista";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("la lista de ejemplo", () => {
  it("es la lista de ejemplo del sitio, la que el verificador reconoce, y gana una persona", async () => {
    // `state.ts` lee la dirección de la página al cargarse.
    vi.stubGlobal("location", { search: "" });
    const { SAMPLE } = await import("../state");
    expect([...LISTA_DE_EJEMPLO]).toEqual([...SAMPLE]);
    expect(LISTA_DE_EJEMPLO).toHaveLength(18);
    expect(GANADORES).toBe(1);
  });

  it("la huella es la de la lista canónica, de 32 bytes", () => {
    const d = datosDeLaLista();
    expect(d.nombres).toEqual([...LISTA_DE_EJEMPLO]);
    expect(d.cantidad).toBe(18);
    expect(d.huella).toHaveLength(32);
    expect(bytesToHex(d.huella)).toBe(bytesToHex(listHash(canonicalList(LISTA_DE_EJEMPLO.join("\n")))));
  });
});
