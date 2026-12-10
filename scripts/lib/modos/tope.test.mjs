import { describe, expect, it } from "vitest";
import { barraDiceElTope, esNotaDelTope, nombresDePrueba, topeDePrueba } from "./tope.mjs";

describe("el tope del orden de turnos en Prueba (issue #95)", () => {
  it("lee el tope del contrato de pruebas en deployments.json: hoy 32", () => {
    expect(topeDePrueba()).toBe(32);
  });

  it("sin maxWinners vale el del protocolo, 300", () => {
    expect(topeDePrueba({ testnet: { contractId: "C" } })).toBe(300);
    expect(topeDePrueba({ testnet: { maxWinners: 5 } })).toBe(5);
  });

  it("los nombres son inventados, distintos y en orden", () => {
    const n = nombresDePrueba(33);
    expect(n).toHaveLength(33);
    expect(new Set(n).size).toBe(33);
    expect(n[0]).toBe("Participante 01");
    expect(n[32]).toBe("Participante 33");
  });

  it("la nota del tope es la de src/i18n.ts, con la cifra de la red, en los dos idiomas", () => {
    expect(esNotaDelTope("El orden llega hasta 32 turnos en este modo. Achicá la lista para poder sellar.", 32)).toBe(true);
    expect(esNotaDelTope("The order goes up to 32 turns in this mode. Shorten the list to seal it.", 32)).toBe(true);
    // La nota de al elegir el modo (turnsCap) no es la del tope pasado, y otra cifra tampoco.
    expect(esNotaDelTope("El orden llega hasta 32 turnos.", 32)).toBe(false);
    expect(esNotaDelTope("El orden llega hasta 300 turnos en este modo.", 32)).toBe(false);
  });

  it("la barra dice el tope y no que se está sellando", () => {
    expect(barraDiceElTope("Paso 2 de 4: no se puede sellar, el orden llega hasta 32 turnos", 32)).toBe(true);
    expect(barraDiceElTope("Step 2 of 4: can't seal, the order goes up to 32 turns", 32)).toBe(true);
    expect(barraDiceElTope("Paso 2 de 4: Sellando la lista", 32)).toBe(false);
    expect(barraDiceElTope("Paso 2 de 4: lista de 33 personas", 32)).toBe(false);
  });
});
