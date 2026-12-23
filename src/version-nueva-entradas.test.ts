import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * El aviso de versión nueva vale en todas las páginas con entrada propia: la
 * herramienta, verificar y las de lectura. Cada entrada del build importa el
 * módulo (`src/version-nueva.ts`), que es lo único que esas páginas suman.
 */
/** El celular de quien sigue el sorteo baja lo primero sin nada más: lo importa lo que viene enseguida. */
const LO_IMPORTA_DESPUES: Readonly<Record<string, string>> = { "src/vivo.ts": "src/juntos/mundo/noche.ts" };

describe("el alcance del aviso en las entradas", () => {
  it("cada página del build importa el módulo", () => {
    const config = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
    const paginas = [...config.matchAll(/resolve\(__dirname, "([^"]+\.html)"\)/g)].map((m) => m[1] as string).filter((p) => p !== "404.html");
    expect(paginas.length).toBeGreaterThan(5);
    for (const pagina of paginas) {
      const fuente = readFileSync(new URL(`../${pagina}`, import.meta.url), "utf8");
      const entradas = [...fuente.matchAll(/<script[^>]*\bsrc="\/(src\/[^"]+\.ts)"/g)].map((m) => m[1] as string);
      expect(entradas, `${pagina} no tiene entrada`).not.toEqual([]);
      for (const entrada of entradas) {
        const codigo = readFileSync(new URL(`../${LO_IMPORTA_DESPUES[entrada] ?? entrada}`, import.meta.url), "utf8");
        expect(codigo, `${entrada} no importa el aviso de versión nueva`).toMatch(/version-nueva/);
      }
    }
  });

  it("la página que no existe no lo necesita: no baja nada por su cuenta después de abrirse", () => {
    // Lo único que llega tarde es la lista de los idiomas, y esa carga es opcional: si falla, no despierta el aviso.
    expect(readFileSync(new URL("./sitio/no-esta.ts", import.meta.url), "utf8")).not.toMatch(/\bimport\(/);
    expect(readFileSync(new URL("./idioma.ts", import.meta.url), "utf8")).toContain('cargaOpcional(import("./ui/idiomas"))');
  });
});

/**
 * Las cargas que el sitio hace por las dudas (el contador de visitas, la
 * precarga del SDK de Pollar) pueden fallar con un bloqueador o con el wifi
 * flojo sin que se haya publicado nada: van envueltas en `cargaOpcional`, que
 * atrapa el error y no despierta el aviso.
 */
describe("las cargas opcionales no despiertan el aviso", () => {
  const fuente = (archivo: string): string => readFileSync(new URL(`./${archivo}`, import.meta.url), "utf8");
  const casos: [string, string][] = [
    ["pagina.ts", 'import("./analytics")'],
    ["main.ts", 'import("./analytics")'],
    ["equipos-registro.ts", 'import("./stellar/wallet-pollar").then((m) => m.precargarSdk())'],
    ["stellar/wallet-pollar.ts", 'import("@pollar/core")'],
  ];
  for (const [archivo, carga] of casos) {
    it(`${archivo}: ${carga}`, () => {
      const codigo = fuente(archivo);
      expect(codigo, `${archivo} no envuelve la carga en cargaOpcional`).toContain(`cargaOpcional(${carga}`);
      expect(codigo).not.toContain(`void ${carga}`);
    });
  }
});
