import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { conParametros, pedirFicha } from "../scripts/lib/ficha.mjs";

/** Los auditores con `--ficha momentos` (`scripts/lib/ficha.mjs`): miran la mesa por momentos, y sin él lo de siempre. */
describe("los auditores con --ficha momentos", () => {
  it("el parámetro va antes del ancla, que si no lo pierde la página", () => {
    expect(conParametros("http://x/?red=prueba#sortear", "ficha=momentos")).toBe("http://x/?red=prueba&ficha=momentos#sortear");
    expect(conParametros("http://x/?red=prueba", "ficha=momentos")).toBe("http://x/?red=prueba&ficha=momentos");
    expect(conParametros("http://x/juegos.html", "ficha=momentos")).toBe("http://x/juegos.html");
    expect(conParametros("http://x/?red=prueba#sortear", "")).toBe("http://x/?red=prueba#sortear");
    // Un `?` después del ancla es del ancla: la ruta no se toca.
    expect(conParametros("http://x/#ruta?x=1", "ficha=momentos")).toBe("http://x/#ruta?x=1");
    expect(conParametros("http://x/?a=1#ruta?x=1", "ficha=momentos")).toBe("http://x/?a=1&ficha=momentos#ruta?x=1");
  });

  it("sin --ficha no cambia nada, se suma a lo que ya había y con otro valor corta", () => {
    const entorno: Record<string, string | undefined> = {};
    expect(pedirFicha(["--base", "x"], entorno)).toBe(false);
    expect(entorno).toEqual({});
    expect(pedirFicha(["--ficha", "momentos"], entorno)).toBe(true);
    expect(entorno.TINKAZO_EXTRA).toBe("ficha=momentos");
    entorno.TINKAZO_EXTRA = "a=1";
    pedirFicha(["--ficha", "momentos"], entorno);
    expect(entorno.TINKAZO_EXTRA).toBe("a=1&ficha=momentos");
    expect(() => pedirFicha(["--ficha", "mesa"], entorno)).toThrow(/No existe la ficha/);
  });

  it("los tres la entienden, y el medidor de palabras no cuenta los nombres de la hoja plegada", () => {
    for (const a of ["audit-palabras-a-la-vista", "audit-flujo", "audit-ui"]) expect(readFileSync(`scripts/${a}.mjs`, "utf8"), a).toContain("pedirFicha(");
    const medidor = readFileSync("scripts/lib/palabras-a-la-vista.mjs", "utf8");
    expect(/export const NO_CUENTA = \[[\s\S]*?\n\];/.exec(medidor)?.[0]).toContain('".mesa-plegada-nombres"');
  });
});
