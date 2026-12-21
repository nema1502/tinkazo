import { describe, expect, it } from "vitest";
import { BASE, mundoFalso } from "./mundo-falso";

/**
 * El servicio de mentira atiende solo su dirección, comparada por su origen entero: una que empieza igual pero es de
 * otro lugar (`https://cuenta.tinkazo.app.otro.example`) no llega al Worker y va a lo demás de la red de mentira.
 */
describe("el mundo de mentira de la cuenta", () => {
  it("lo de su dirección lo contesta el Worker", async () => {
    const mundo = await mundoFalso();
    await mundo.fetch(`${BASE}/v1/no-existe`);
    expect(mundo.horizon.pedidos).toEqual([]);
  });

  it("una dirección que solo empieza igual no llega al Worker", async () => {
    const mundo = await mundoFalso();
    for (const otra of ["https://cuenta.tinkazo.app.otro.example/v1/no-existe", "https://cuenta.tinkazo.app@otro.example/v1/no-existe"]) {
      await mundo.fetch(otra);
      expect(mundo.horizon.pedidos).toContain(otra);
    }
  });
});
