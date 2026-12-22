import { describe, expect, it } from "vitest";
import { ERRORS } from "../../protocol/v3/constantes";
import { AUTORIZACION_REPETIDA, errorV3, fraseDeErrorV3 } from "./errores";

const delContrato = (n: number): Error => new Error(`HostError: Error(Contract, #${n})\n\nEvent log (newest first): ...`);
const REPETIDA = new Error("HostError: Error(Auth, ExistingValue)\n\nEvent log (newest first): nonce already exists for address");

describe("los errores del contrato v3", () => {
  it("cada número del protocolo sale con su nombre", () => {
    for (const [nombre, numero] of Object.entries(ERRORS)) expect(errorV3(delContrato(numero))).toBe(nombre);
    expect(errorV3(delContrato(999))).toBeNull();
    expect(errorV3(new TypeError("Failed to fetch"))).toBeNull();
    // También cuando llega como un objeto suelto o adentro de la causa.
    expect(errorV3({ code: -32000, message: "HostError: Error(Contract, #13)" })).toBe("WrongBatch");
    expect(errorV3(new Error("no salió", { cause: delContrato(10) }))).toBe("EventExists");
  });

  it("reconoce la autorización que ya se usó, y no la confunde con otra cosa que ya existe", () => {
    expect(errorV3(REPETIDA)).toBe(AUTORIZACION_REPETIDA);
    expect(errorV3(new Error("HostError: Error(Storage, ExistingValue)"))).toBeNull();
    expect(errorV3(new Error("HostError: Error(Auth, InvalidAction)"))).toBeNull();
  });

  it("los nuevos tienen su frase en los dos idiomas, y los de la v2 siguen con la suya", () => {
    const nuevos = Object.values(ERRORS).filter((n) => n >= 10);
    expect(nuevos.length).toBeGreaterThanOrEqual(13);
    const frases: string[] = [];
    for (const e of [...nuevos.map(delContrato), REPETIDA]) {
      const es = fraseDeErrorV3(e, "es") ?? "";
      const en = fraseDeErrorV3(e, "en") ?? "";
      frases.push(es, en);
      expect(en, en).toMatch(/^[\x20-\x7e]+$/);
      for (const texto of [es, en]) {
        expect(texto, e.message).toMatch(/^[A-Z].{20,110}\.$/);
        expect(texto).not.toMatch(/[\u003b\u00ab\u00bb\u00b7\u2013\u2014\u2192]|contrat|contract|\bred\b|network|firma|signature|\btanda|batch|transac|wallet|billetera/i);
      }
    }
    expect(new Set(frases).size).toBe(frases.length);
    for (let n = 1; n <= 9; n++) expect(fraseDeErrorV3(delContrato(n), "es")).toBeNull();
    expect(fraseDeErrorV3(new Error("otra cosa"), "en")).toBeNull();
  });
});
