import { describe, expect, it } from "vitest";
import { OFICIALES, contratoOficial as seCuenta, validarRefConfianza } from "../../../workers/enlaces/src/conteo";
import { network } from "../config";
import deployments from "../deployments.json";
import { contratoOficial, contratosOficiales } from "../oficiales";

/** Tener el contrato v3 en la lista no cambia lo que mira nadie más: cada uno lo suma con su propio cambio. */
describe("la fila del contrato v3 no la ve nadie que mire la v2", () => {
  const V3 = deployments.testnet.v3.contractId;
  const VIGENTE = deployments.testnet.contractId;

  it("el sitio, Mis sorteos y el comprobante", () => {
    expect(network.contractId).toBe(VIGENTE);
    expect(contratosOficiales("testnet").map((c) => c.contractId)).toEqual([VIGENTE, ...deployments.testnet.anteriores.map((a) => a.contractId)]);
    expect(contratosOficiales().map((c) => c.contractId)).not.toContain(V3);
    expect(contratoOficial("testnet", V3)).toBeNull();
    expect(contratoOficial("mainnet", V3)).toBeNull();
  });

  it("los conteos", () => {
    expect(OFICIALES.testnet).toEqual([VIGENTE]);
    expect(seCuenta({ net: "testnet", contract: V3 })).toBe(false);
    expect(validarRefConfianza({ net: "testnet", contract: V3, id: "1" })).toBeNull();
  });
});
