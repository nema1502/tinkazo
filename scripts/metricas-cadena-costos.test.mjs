import { describe, expect, it } from "vitest";
import { argumentos } from "./metricas-cadena.mjs";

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
