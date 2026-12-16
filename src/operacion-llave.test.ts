import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CODIGOS } from "../workers/enlaces/src/errores";

/**
 * Lo que la hoja de operación dice para prender y apagar la llave de quien organiza, contra lo que hace el repositorio: los códigos
 * que el servicio de enlaces tiene que conocer antes que el sitio, la fila de la tabla de banderas y la política de la portada.
 */

const leer = (ruta: string): string => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");
const operacion = leer("docs/operacion.md");
const readme = leer("workers/patrocinio/README.md");

/** El párrafo que empieza con `inicio`, hasta la línea en blanco siguiente. */
function parrafo(texto: string, inicio: string): string {
  const desde = texto.indexOf(inicio);
  expect(desde, inicio).toBeGreaterThan(-1);
  const hasta = texto.indexOf("\n\n", desde);
  return texto.slice(desde, hasta === -1 ? undefined : hasta);
}

describe("docs/operacion.md: el orden para prender la llave", () => {
  const codigosDeLaLlave = Object.keys(CODIGOS).filter((c) => c.startsWith("LLAVE-"));

  it("el servicio de enlaces sale antes que el sitio y con todos los códigos de la llave, hasta el último", () => {
    const paso = operacion.split("\n").find((l) => /^7\. El servicio de enlaces/.test(l)) ?? "";
    expect(paso).not.toBe("");
    const ultimo = codigosDeLaLlave.sort().at(-1) as string;
    expect(ultimo).toBe("LLAVE-08");
    expect(paso).toContain(ultimo);
    expect(paso).toMatch(/antes que el sitio/);
  });

  it("no dice que el archivo del portero alcanza para que un despliegue no la apague: le faltan la sorteadora, las selladoras y la renta", () => {
    for (const [nombre, texto] of [["operacion", operacion], ["README", readme]] as const) {
      expect(texto, nombre).not.toMatch(/un despliegue desde el repositorio no la apag/);
      expect(texto, nombre).toMatch(/con el archivo tal cual la deja apagada/);
    }
  });
});

describe("docs/operacion.md: para apagarla", () => {
  const apagar = parrafo(operacion, "**Para apagarla**");

  it("dice que la fila VITE_LLAVE de la tabla de banderas cambia en el mismo cambio que la publicación", () => {
    expect(apagar).toMatch(/fila `VITE_LLAVE`/);
    expect(apagar).toMatch(/`sin definir`/);
    expect(apagar).toMatch(/mismo cambio/);
  });

  it("dice que la política de la portada sigue abriendo el botón de Google: la bandera apaga el código, no la política", () => {
    const vercel = leer("vercel.json");
    expect(vercel).toContain("https://accounts.google.com/gsi/client");
    expect(apagar).toMatch(/`vercel\.json`/);
    expect(apagar).toMatch(/accounts\.google\.com/);
  });
});
