import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { argumentos, contratosDe, contratosSinLeer, frenarSiFaltaLeer } from "./metricas-cadena.mjs";

/** Los argumentos de `--costos` del guion de la cadena: lo que pide, lo que rechaza y lo que deja como estaba. */
describe("metricas-cadena.mjs --costos", () => {
  it("con la red explícita y sin banderas de más, queda armado para costos", () => {
    expect(argumentos(["--costos", "--red", "mainnet"])).toMatchObject({ costos: true, red: "mainnet", escribir: true });
    expect(argumentos(["--costos", "--red", "testnet", "--hasta-ledger", "123", "--sin-escribir", "--archivo-costos", "x.json"])).toMatchObject({
      red: "testnet",
      hastaLedger: 123,
      escribir: false,
      archivoCostos: "x.json",
    });
  });

  it("pide la red de forma explícita: sin --red no asume testnet", () => {
    expect(() => argumentos(["--costos"])).toThrow(/pide la red de forma explícita/);
    expect(() => argumentos(["--costos", "--sin-escribir"])).toThrow(/pide la red/);
  });

  it.each(["--desde-crudos", "--crudos", "--totales", "--concurrencia"])("rechaza %s, que no usa, en vez de ignorarlo", (bandera) => {
    expect(() => argumentos(["--costos", "--red", "mainnet", bandera, "algo"])).toThrow(new RegExp(`no usa .*${bandera}`));
  });

  it("nombra todas las que sobran juntas", () => {
    expect(() => argumentos(["--costos", "--red", "mainnet", "--crudos", "a", "--totales", "b"])).toThrow("--costos no usa --crudos, --totales: se quita");
  });

  it("--archivo-costos solo va con --costos", () => {
    expect(() => argumentos(["--red", "mainnet", "--archivo-costos", "x.json"])).toThrow(/solo va con --costos/);
  });

  it("sin --costos, los totales de siempre siguen igual: testnet por defecto y las banderas de antes valen", () => {
    expect(argumentos([])).toMatchObject({ red: "testnet", concurrencia: 4, escribir: true });
    expect(argumentos(["--red", "mainnet", "--crudos", "c", "--concurrencia", "2"])).toMatchObject({ red: "mainnet", crudos: "c", concurrencia: 2 });
    expect(() => argumentos(["--otra"])).toThrow(/argumento desconocido/);
    expect(() => argumentos(["--costos", "--red", "luna"])).toThrow(/red desconocida/);
  });
});

/** Un contrato que el guion no sabe leer: sus sorteos se perderían y el archivo parecería completo. */
describe("un contrato de la red principal que el guion no sabe leer", () => {
  const V3 = "CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW";
  const con = (v3) => ({ mainnet: { contractId: "CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K", anteriores: [], v3 } });

  it("con un v3 que no es de ensayo, frena y dice cuál es", () => {
    expect(contratosSinLeer(con({ contractId: V3 }), "mainnet")).toEqual([V3]);
    expect(contratosSinLeer(con({ contractId: V3, ensayo: false }), "mainnet")).toEqual([V3]);
    expect(() => frenarSiFaltaLeer(con({ contractId: V3 }), "mainnet")).toThrow(new RegExp(`${V3}.*no sabe leer`));
  });

  it("con uno de ensayo, o sin ninguno, sigue", () => {
    for (const v3 of [{ contractId: V3, ensayo: true }, undefined]) {
      expect(contratosSinLeer(con(v3), "mainnet")).toEqual([]);
      expect(() => frenarSiFaltaLeer(con(v3), "mainnet")).not.toThrow();
    }
    expect(contratosSinLeer({}, "mainnet")).toEqual([]);
  });

  it("en la red de prueba no frena: ahí ya hay uno y los totales de siempre se siguen sacando", () => {
    const despliegues = { testnet: con({ contractId: V3 }).mainnet };
    expect(contratosSinLeer(despliegues, "testnet")).toEqual([V3]);
    expect(() => frenarSiFaltaLeer(despliegues, "testnet")).not.toThrow();
  });

  it("si un día el guion lo sabe leer y lo suma a su lista, deja de frenar", () => {
    const d = con({ contractId: V3 });
    expect(contratosDe(d, "mainnet").map((c) => c.contractId)).not.toContain(V3);
    expect(contratosSinLeer(d, "mainnet", [...contratosDe(d, "mainnet"), { contractId: V3 }])).toEqual([]);
  });

  it("en el archivo de verdad, lo único de la red principal que puede quedar sin leer es el v3", () => {
    // El v3 se registra ahí el día que se despliega, y ese commit no puede depender de que el guion ya lo sepa leer: lo que frena
    // es el guion, al correrlo (docs/deployments.md).
    const { v3: _v3, ...mainnet } = JSON.parse(readFileSync(new URL("../src/stellar/deployments.json", import.meta.url), "utf8")).mainnet;
    expect(mainnet.contractId).toMatch(/^C[A-Z2-7]{55}$/);
    expect(contratosSinLeer({ mainnet }, "mainnet")).toEqual([]);
    expect(contratosSinLeer({ mainnet: { ...mainnet, v3: { contractId: V3 } } }, "mainnet")).toEqual([V3]);
    expect(readFileSync(new URL("../docs/deployments.md", import.meta.url), "utf8")).toMatch(/`pnpm metricas:costos` sale con error en la red principal hasta que ese guion sepa leer el v3/);
  });

  it("si el guion frena, la corrida a mano de Actions también sale en rojo, y deja el resumen", () => {
    const flujo = readFileSync(new URL("../.github/workflows/metricas-cadena.yml", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const contar = flujo.slice(flujo.indexOf("- name: Contar\n"), flujo.indexOf("- name: Comparar"));
    // `shell: bash` pone pipefail: sin él, el `tee` se come el error.
    expect(contar).toContain("shell: bash\n");
    expect(contar).toMatch(/\| tee "\$RUNNER_TEMP\/resumen\.txt" \|\| codigo=\$\?/);
    expect(contar.indexOf('exit "$codigo"')).toBeGreaterThan(contar.indexOf("GITHUB_STEP_SUMMARY"));
  });

  it("el guion frena antes de leer la red y sin escribir ningún archivo", () => {
    const codigo = readFileSync(new URL("./metricas-cadena.mjs", import.meta.url), "utf8");
    const principal = codigo.slice(codigo.indexOf("async function principal()"));
    expect(principal.indexOf("frenarSiFaltaLeer(")).toBeGreaterThan(0);
    expect(principal.indexOf("frenarSiFaltaLeer(")).toBeLessThan(principal.indexOf("generarCostos("));
    expect(principal.indexOf("frenarSiFaltaLeer(")).toBeLessThan(principal.indexOf("escribirJson("));
  });
});
