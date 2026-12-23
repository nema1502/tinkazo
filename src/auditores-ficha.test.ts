import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { conParametros, fichaPedida, pedirFicha } from "../scripts/lib/ficha.mjs";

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

  it("--ficha mundo abre la pantalla del mundo, y corta en un auditor que no la sabe mirar", () => {
    const entorno: Record<string, string | undefined> = {};
    // No son los momentos: quien pregunta por ellos sigue de largo.
    expect(pedirFicha(["--ficha", "mundo"], entorno, ["momentos", "mundo"])).toBe(false);
    expect(entorno.TINKAZO_EXTRA).toBe("mundo=1");
    expect(fichaPedida(["--ficha", "mundo"])).toBe("mundo");
    expect(fichaPedida([])).toBe("");
    expect(() => pedirFicha(["--ficha", "mundo"], {})).toThrow(/no mira la ficha mundo/);
  });

  it("el medidor de palabras dice lo que no midió con la mesa, y solo la compu tiene un tope propio, escrito en docs/ux.md", () => {
    const auditor = readFileSync("scripts/audit-palabras-a-la-vista.mjs", "utf8");
    expect(auditor).toContain("Tampoco mide, con --ficha momentos: la lista cerrada, la espera, el resultado ni el premio que sigue.");
    expect(auditor).toContain("else omitidas.push(");
    expect(auditor).toContain("junta: w >= 900");
    const topes = /export const TOPES = \{ fichaLista: 22, fichaVacia: 22, demas: 25, mesaJunta: (\d+), mesaJuntaPremios: (\d+) \};/.exec(readFileSync("scripts/lib/palabras-a-la-vista.mjs", "utf8"));
    const ux = readFileSync("docs/ux.md", "utf8");
    expect(ux).toContain(`con la hoja y la mesa juntas a la vista | ${topes?.[1]} |`);
    expect(ux).toContain(`La misma, con dos renglones de premios | ${topes?.[2]} |`);
  });

  it("los tres la entienden, y el medidor de palabras no cuenta los nombres de la hoja plegada", () => {
    for (const a of ["audit-palabras-a-la-vista", "audit-flujo", "audit-ui"]) expect(readFileSync(`scripts/${a}.mjs`, "utf8"), a).toContain("pedirFicha(");
    const medidor = readFileSync("scripts/lib/palabras-a-la-vista.mjs", "utf8");
    expect(/export const NO_CUENTA = \[[\s\S]*?\n\];/.exec(medidor)?.[0]).toContain('".mesa-plegada-nombres"');
  });
});
