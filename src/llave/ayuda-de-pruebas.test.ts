import { describe, expect, it } from "vitest";
import { HORIZON_DE_MENTIRA, RPC_DE_MENTIRA, redDeMentira } from "./ayuda-de-pruebas";

/**
 * La red de mentira contesta solo a sus dos direcciones, comparadas por su origen entero: una dirección que empieza igual
 * pero es de otro lugar (`https://horizon.prueba.invalid.otro.example`) no la contesta, como cualquier otra.
 */
describe("la red de mentira de la llave", () => {
  const rpc = (url: string) => redDeMentira().fetch(url, { method: "POST", body: JSON.stringify({ method: "getLatestLedger", params: {} }) });

  it("contesta a su Horizon y a su RPC", async () => {
    expect((await redDeMentira().fetch(`${HORIZON_DE_MENTIRA}/transactions/abc`)).status).toBe(404);
    expect((await rpc(RPC_DE_MENTIRA)).status).toBe(200);
  });

  it("una dirección que solo empieza igual es de otro lugar, y no la contesta", async () => {
    await expect(redDeMentira().fetch("https://horizon.prueba.invalid.otro.example/transactions/abc")).rejects.toThrow(/otra parte/);
    await expect(rpc("https://rpc.prueba.invalid.otro.example")).rejects.toThrow(/otra parte/);
    await expect(rpc("https://rpc.prueba.invalid@otro.example")).rejects.toThrow(/otra parte/);
  });
});
