import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { MAXIMO_DEL_NOMBRE } from "./campana/crear/estado";

/** Los documentos y el auditor del primer sorteo citan textos y topes del sitio: si el sitio cambia, esto avisa. */
const leer = (f: string): string => readFileSync(f, "utf8");

describe("los documentos dicen lo que hace el sitio", () => {
  it("el rótulo del estadio en el ejemplo es el de la pantalla, y el auditor lo reconoce en los dos idiomas", () => {
    expect(leer("scripts/audit-primer-sorteo.mjs")).toContain("/EJEMPLO|EXAMPLE/.test(rotulo)");
    expect(T.es.ensEstadio).toContain("EJEMPLO");
    expect(T.en.ensEstadio).toContain("EXAMPLE");
    for (const f of ["docs/ux.md", "docs/epics.md", "src/ui/ensayo.ts", "src/styles.css"]) {
      expect(leer(f), f).toContain(T.es.ensEstadio);
      expect(leer(f), f).not.toContain("ENSAYO: no se graba");
    }
    for (const k of ["ensGuia1", "ensGuia2", "ensFinT"] as const) expect(leer("docs/ux.md"), k).toContain(T.es[k]);
  });

  it("ninguno manda a pegar una cuenta para anotar un equipo", () => {
    expect(leer("docs/ux.md")).not.toContain("lleva a pegar una cuenta");
    expect(leer("workers/sala/README.md")).not.toContain("eso es pegar una dirección");
  });

  it("el manual dice el tope del nombre de la empresa que tiene el lector", () => {
    expect(leer("docs/operacion.md")).toContain(`nombre de hasta ${MAXIMO_DEL_NOMBRE} letras`);
  });
});
