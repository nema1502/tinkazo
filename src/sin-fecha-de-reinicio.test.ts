import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Stellar reinicia la red de prueba de vez en cuando y avisa con al menos dos semanas, pero ninguna fecha vale para
 * siempre: el reinicio que el sitio daba por hecho para diciembre de 2026 salió del calendario oficial. Esta prueba
 * recorre donde el proyecto habla de eso (las páginas, los README, los diccionarios, los documentos y los guiones que
 * muestran un mensaje) y falla si alguno vuelve a traer esa fecha, en cualquiera de sus escrituras.
 *
 * Quedan afuera `docs/epics.md`, que cuenta lo que se hizo en su momento, y las pruebas, que a veces llevan fechas de
 * datos de prueba o afirman justamente que la fecha no está.
 */
const FECHA = /16 de diciembre|December 16|16 December|2026-12-16/i;

const RAIZ = new URL("../", import.meta.url);

const leer = (ruta: string): string => readFileSync(new URL(ruta, RAIZ), "utf8");

/** Los documentos `.md` de `docs/` y de sus carpetas, con su ruta desde la raíz del repositorio. */
function documentos(carpeta: string): string[] {
  const rutas: string[] = [];
  for (const entrada of readdirSync(new URL(`${carpeta}/`, RAIZ), { withFileTypes: true })) {
    const ruta = `${carpeta}/${entrada.name}`;
    if (entrada.isDirectory()) rutas.push(...documentos(ruta));
    else if (entrada.name.endsWith(".md")) rutas.push(ruta);
  }
  return rutas;
}

const PAGINAS = readdirSync(RAIZ).filter((f) => f.endsWith(".html"));
const README = ["README.md", "README.es.md"];
const DICCIONARIOS = [
  "src/i18n.ts",
  "src/i18n-modo-oficial.ts",
  "src/alta-textos-sin-pago.ts",
  "src/alta-textos-con-cobro.ts",
  "src/campana/regla-de-hoy-textos.base.json",
];
const DOCUMENTOS = documentos("docs").filter((r) => r !== "docs/epics.md");
const GUIONES = ["scripts/check-verificacion.mjs", "scripts/verificar-archivo.mjs"];

const REVISADOS = [...PAGINAS, ...README, ...DICCIONARIOS, ...DOCUMENTOS, ...GUIONES];

describe("la fecha del reinicio de la red de prueba no vuelve", () => {
  it("recorre las páginas, los README, los diccionarios, los documentos y los guiones", () => {
    // Si el recorrido quedara vacío, la prueba de abajo pasaría sin mirar nada.
    expect(PAGINAS).toContain("index.html");
    expect(PAGINAS).toContain("terminos.html");
    expect(DOCUMENTOS).toContain("docs/amenazas.md");
    expect(DOCUMENTOS).toContain("docs/deployments.md");
    expect(DOCUMENTOS).not.toContain("docs/epics.md");
    expect(REVISADOS.length).toBeGreaterThan(40);
  });

  it("ningún archivo revisado trae la fecha", () => {
    const conFecha = REVISADOS.filter((ruta) => FECHA.test(leer(ruta)));
    expect(conFecha, `Traen la fecha del reinicio: ${conFecha.join(", ")}`).toEqual([]);
  });
});
