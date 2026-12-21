import { describe, expect, it } from "vitest";
import { PORTERO, mundoFalso } from "./mundo-falso";

/**
 * El portero de mentira contesta solo en su dirección, comparada por su origen entero: una que empieza igual pero es de
 * otro lugar (`https://pm.tinkazo.app.otro.example`) es una red de verdad, y la prueba lo dice.
 */
describe("el mundo de mentira del vigilante", () => {
  it("el portero contesta en su dirección", async () => {
    const mundo = await mundoFalso();
    expect((await mundo.dep.fetch(`${PORTERO}/estado`)).status).toBe(200);
    expect(mundo.portero.llamadas).toHaveLength(1);
  });

  it("una dirección que solo empieza igual no es el portero", async () => {
    const mundo = await mundoFalso();
    await expect(mundo.dep.fetch("https://pm.tinkazo.app.otro.example/estado")).rejects.toThrow(/red de verdad/);
    await expect(mundo.dep.fetch("https://pm.tinkazo.app@otro.example/estado")).rejects.toThrow(/red de verdad/);
    expect(mundo.portero.llamadas).toHaveLength(0);
  });
});
