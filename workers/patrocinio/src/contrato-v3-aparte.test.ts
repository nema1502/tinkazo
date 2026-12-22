import { describe, expect, it } from "vitest";
import deployments from "../../../src/stellar/deployments.json";
import { leerConfig } from "./config";

describe("la fila del contrato v3 en la lista oficial", () => {
  it("no cambia el contrato que atiende el portero, en ninguna de las dos redes", () => {
    expect(deployments.testnet.v3.contractId).not.toBe(deployments.testnet.contractId);
    expect(leerConfig({ RED: "testnet" }).contractId).toBe(deployments.testnet.contractId);
    expect(leerConfig({ RED: "mainnet" }).contractId).toBe(deployments.mainnet.contractId);
  });
});
