import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * El orden de lo que mira el toque de Sellar la lista (`src/main.ts`, issue 644). Quien ya ganó y volvió a la lista se dice antes
 * del sello: si la línea no se veía, el primer toque solo la muestra (`faltaDecirQuienesYaGanaron`). Eso sirve si se mira antes
 * que la ventana para entrar y antes que lo que sella: con la herramienta por momentos, si se mirara después, el sello saldría sin
 * que la persona viera la línea. El manejador vive en `main.ts`, que arma toda la página al importarse, así que se lee su código.
 */
const main = readFileSync(join(process.cwd(), "src/main.ts"), "utf8");

/** El cuerpo del manejador del clic de Sellar la lista: desde su `addEventListener` hasta el siguiente. */
function manejadorDeSellar(): string {
  const marca = '$("btn-freeze").addEventListener("click"';
  const inicio = main.indexOf(marca);
  expect(inicio).toBeGreaterThanOrEqual(0);
  const fin = main.indexOf("addEventListener(", inicio + marca.length);
  return main.slice(inicio, fin === -1 ? undefined : fin);
}

describe("el toque de Sellar la lista mira primero a quienes ya ganaron (#644)", () => {
  it("la línea de quienes ya ganaron se mira después de la pregunta de la coma y antes de la ventana para entrar y del sello", () => {
    const cuerpo = manejadorDeSellar();
    const pos = (s: string): number => {
      const i = cuerpo.indexOf(s);
      expect(i, s).toBeGreaterThanOrEqual(0);
      return i;
    };
    const yaGanaron = pos("if (faltaDecirQuienesYaGanaron()) return;");
    expect(pos("if (faltaResponderLasComas()) return;")).toBeLessThan(yaGanaron);
    expect(yaGanaron).toBeLessThan(pos("openPicker("));
    expect(yaGanaron).toBeLessThan(pos("alApretarSellar()"));
    expect(yaGanaron).toBeLessThan(pos("freeze()"));
  });
});
