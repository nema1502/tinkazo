import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { argumentos, cuentasDelPortero, diaASegundos, idsDe } from "./margen-sellos.mjs";

describe("el guion de los márgenes", () => {
  it("lee los días en UTC y rechaza lo que no es AAAA-MM-DD", () => {
    expect(diaASegundos("2026-11-27")).toBe(Date.parse("2026-11-27T00:00:00Z") / 1000);
    expect(() => diaASegundos("27/11/2026")).toThrow("AAAA-MM-DD");
    expect(() => diaASegundos(undefined)).toThrow();
  });

  it("toma la red, el tramo con el día final entero y la concurrencia", () => {
    const a = argumentos(["--red", "testnet", "--desde", "2026-11-27", "--hasta", "2026-11-28", "--concurrencia", "2"]);
    expect(a).toMatchObject({ red: "testnet", desde: diaASegundos("2026-11-27"), hasta: diaASegundos("2026-11-29") - 1, concurrencia: 2 });
    expect(argumentos([])).toMatchObject({ red: "mainnet", desde: -Infinity, hasta: Infinity });
  });

  it("rechaza una red, un argumento o una concurrencia que no entiende", () => {
    expect(() => argumentos(["--red", "futurenet"])).toThrow("red desconocida");
    expect(() => argumentos(["--otro"])).toThrow("argumento desconocido");
    expect(() => argumentos(["--concurrencia", "0"])).toThrow("--concurrencia");
  });

  it("los ids del vigente van hasta el anterior a next_id, y los de un anterior hasta su último oficial", () => {
    expect(idsDe({ vigente: true }, 4)).toEqual([1, 2, 3]);
    expect(idsDe({ vigente: true }, 1)).toEqual([]);
    expect(idsDe({ vigente: true }, null)).toEqual([]);
    expect(idsDe({ vigente: false, ultimoId: 2 }, null)).toEqual([1, 2]);
  });

  it("nombra como portero las cuentas que pagan en su configuración, la de la red principal incluida", () => {
    const toml = readFileSync(new URL("../workers/patrocinio/wrangler.toml", import.meta.url), "utf8");
    const nombres = cuentasDelPortero(toml);
    expect(nombres.get("GAFEWZYBN2UNAEL7CSGEH24NCWUQLFTYM4YFWHNV5GISN7DJW36QLRYK")).toBe("portero");
    expect([...nombres.values()].every((n) => n === "portero")).toBe(true);
    expect(cuentasDelPortero('# CUENTA_PATROCINADORA = "G..."\nOTRA = "GAFE"')).toEqual(new Map());
  });
});
