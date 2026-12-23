import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config from "../../vite.config";
import { ES_LA_LISTA, sinElSobreDeLaCreacion } from "./lista-en-el-build";

/** Lo que la lista de contratos guarda para el archivo y no viaja a quien abre la página. */

const lista = readFileSync("src/stellar/deployments.json", "utf8");

describe("la lista de contratos que baja con el sitio", () => {
  it("va sin el sobre de la transacción que creó cada contrato, y con todo lo demás igual", () => {
    const entera = JSON.parse(lista) as { testnet: { v3: { creation: { envelope?: string } } } };
    const sobre = entera.testnet.v3.creation.envelope;
    expect(sobre).toMatch(/^AAAA/);
    const liviana = sinElSobreDeLaCreacion(lista);
    expect(liviana).not.toContain(sobre);
    delete entera.testnet.v3.creation.envelope;
    expect(JSON.parse(liviana)).toEqual(entera);
  });

  it("una red sin contrato, sin v3 o sin esa transacción queda como está", () => {
    const otra = { a: null, b: { contractId: "C" }, c: { v3: { contractId: "C" } } };
    expect(JSON.parse(sinElSobreDeLaCreacion(JSON.stringify(otra)))).toEqual(otra);
  });

  it("el armado lo hace, y solo con ese archivo", () => {
    const plugins = (config.plugins as unknown[]).flat() as { name: string; apply?: string }[];
    expect(plugins.find((p) => p.name === "tinkazo:lista-de-contratos")?.apply).toBe("build");
    expect(["/x/src/stellar/deployments.json", "C:\\x\\src\\stellar\\deployments.json", "/x/src/otro/deployments.json"].map((r) => ES_LA_LISTA.test(r))).toEqual([true, true, false]);
  });
});
