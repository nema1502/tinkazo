// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { totalDe } from "./stellar/alta-oferta";
import { variablesDelPorteroEnElToml } from "./stellar/comision-config";
import { UNIDAD_DEMO } from "./ui/compra-demo";

/** El precio de un evento sale de la configuración del servicio que lo cobra. Acá se mira que el sitio no lleve otro escrito. */
const toml = readFileSync(resolve(process.cwd(), "workers/patrocinio/wrangler.toml"), "utf8");
const precio = /^sorteo:([\d.]+):1:\d+$/.exec(variablesDelPorteroEnElToml(toml, ["PRECIOS"]).PRECIOS ?? "")?.[1] ?? "";
const centavos = Math.round(Number(precio) * 100);

describe("el precio de un evento", () => {
  it("el total del botón es justo para 1, 5, 7 y 50 eventos", () => {
    expect(centavos).toBeGreaterThan(0);
    for (const n of [1, 5, 7, 50]) {
      const [entero, decimales = ""] = totalDe(precio, n).split(".");
      expect(Number(entero) * 100 + Number(decimales.padEnd(2, "0")), String(n)).toBe(centavos * n);
      expect(decimales.length, String(n)).toBeLessThanOrEqual(2);
    }
  });

  it("la demostración de la compra muestra el mismo precio", () => {
    expect(UNIDAD_DEMO.usdc).toBe(precio);
  });
});
