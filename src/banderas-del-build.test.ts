import { afterEach, describe, expect, it, vi } from "vitest";
import viteConfig from "../vite.config";

/** El plugin de `vite.config.ts` que deja `banderas.json`, con los dos ganchos tal como los llama el armado. */
interface PluginDeBanderas {
  name: string;
  apply: string;
  config(c: object, entorno: { mode: string; command: string }): void;
  generateBundle(this: { emitFile(a: { type: string; fileName: string; source: string }): void }): void;
}

const plugin = (viteConfig.plugins as unknown as PluginDeBanderas[]).find((p) => p?.name === "tinkazo:banderas") as PluginDeBanderas;

/** Corre el armado con ese entorno y devuelve lo que el plugin dejó en la carpeta publicada. */
function armar(entorno: Record<string, string>): { fileName: string; source: string }[] {
  for (const [k, v] of Object.entries(entorno)) vi.stubEnv(k, v);
  plugin.config({}, { mode: "production", command: "build" });
  const emitidos: { fileName: string; source: string }[] = [];
  plugin.generateBundle.call({ emitFile: (a) => emitidos.push({ fileName: a.fileName, source: a.source }) });
  return emitidos;
}

afterEach(() => vi.unstubAllEnvs());

describe("banderas.json en el armado del sitio", () => {
  it("está entre los plugins y corre solo al construir", () => {
    expect(plugin).toBeTruthy();
    expect(plugin.apply).toBe("build");
  });

  it("deja un solo archivo, banderas.json, con las banderas del entorno y ninguna variable del sistema de publicación", () => {
    // Los nombres se arman por partes: ningún archivo de src/ los escribe enteros.
    const delSistema = ["MESSAGE", "AUTHOR_NAME", "AUTHOR_LOGIN"].map((fin) => `VITE_VERCEL_GIT_COMMIT_${fin}`);
    const emitidos = armar({
      VITE_PAGOS: "1",
      VITE_STELLAR_NETWORK: "mainnet",
      ...Object.fromEntries(delSistema.map((nombre) => [nombre, "valor-de-prueba-341"])),
    });
    expect(emitidos).toHaveLength(1);
    expect(emitidos[0]?.fileName).toBe("banderas.json");
    const datos = JSON.parse(emitidos[0]?.source ?? "") as Record<string, string>;
    expect(datos.VITE_PAGOS).toBe("1");
    expect(datos.VITE_STELLAR_NETWORK).toBe("mainnet");
    expect(Object.keys(datos).some((k) => k.startsWith("VITE_VERCEL_"))).toBe(false);
    expect(emitidos[0]?.source).not.toContain("de-prueba-341");
    for (const nombre of delSistema) expect(emitidos[0]?.source).not.toContain(nombre);
  });

  it("un monto, una cuenta o una llave nunca se escriben: va solo definida", () => {
    const emitidos = armar({
      VITE_EVENTO_EMPRESA_PRECIO: "6.99",
      VITE_COMISION_CUENTA: "GCUENTADEPRUEBA1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      VITE_POLLAR_PUBLISHABLE_KEY: "pub_llavedeprueba",
      VITE_RETIRO_COSTO: "",
    });
    const datos = JSON.parse(emitidos[0]?.source ?? "") as Record<string, string>;
    expect(datos.VITE_EVENTO_EMPRESA_PRECIO).toBe("definida");
    expect(datos.VITE_COMISION_CUENTA).toBe("definida");
    expect(datos.VITE_POLLAR_PUBLISHABLE_KEY).toBe("definida");
    expect(datos.VITE_RETIRO_COSTO).toBe("");
    expect(emitidos[0]?.source).not.toMatch(/GCUENTADEPRUEBA|llavedeprueba/);
  });

  it("las claves salen ordenadas y el archivo termina en un salto de línea", () => {
    const emitidos = armar({ VITE_ZZ_PRUEBA: "1", VITE_AA_PRUEBA: "0" });
    const texto = emitidos[0]?.source ?? "";
    expect(texto.endsWith("}\n")).toBe(true);
    const claves = Object.keys(JSON.parse(texto) as Record<string, string>);
    expect(claves).toEqual([...claves].sort());
    expect(claves.indexOf("VITE_AA_PRUEBA")).toBeLessThan(claves.indexOf("VITE_ZZ_PRUEBA"));
  });
});
