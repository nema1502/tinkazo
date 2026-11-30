import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LARGO_MAXIMO, NOMBRE_DE_PISTA, revisarNombres, SECCIONES } from "../nombres-de-pistas.mjs";
import { SECCIONES as SECCIONES_DEL_SITIO } from "../../../src/sonidos/pistas";

const pista = (juegoVersion: string): string[] => SECCIONES.map((s) => `${juegoVersion}-${s}.mp3`);

describe("los nombres que acepta la subida de la música", () => {
  it("acepta una pista con sus cinco secciones", () => {
    expect(revisarNombres(pista("race-d2"))).toEqual({ pistas: pista("race-d2"), malos: [], incompletas: [] });
  });

  it("rechaza las camas de antes y cualquier otro nombre", () => {
    const otros = ["race.mp3", "race-d2-coro.mp3", "Race-d2-cuerpo.mp3", "race-d2-cuerpo.wav", "race_d2_cuerpo.mp3", "notas.txt", "race-d2-cuerpo.mp3.bak"];
    expect(revisarNombres(otros)).toEqual({ pistas: [], malos: otros, incompletas: [] });
  });

  it("rechaza un nombre que no cabe en la ruta del Worker", () => {
    const largo = `${"a".repeat(LARGO_MAXIMO)}-v1-cuerpo.mp3`;
    expect(revisarNombres([largo]).malos).toEqual([largo]);
  });

  it("dice qué secciones le faltan a una pista incompleta", () => {
    const r = revisarNombres([...pista("race-d2"), "pinata-v1-entrada.mp3", "pinata-v1-cuerpo.mp3"]);
    expect(r.incompletas).toEqual(["pinata-v1 sin subida, golpe, festejo"]);
  });

  it("las secciones son las mismas que lee el sitio", () => {
    expect(SECCIONES).toEqual([...SECCIONES_DEL_SITIO]);
  });

  it("acepta todos los archivos que nombran las pistas armadas del sitio", () => {
    const carpeta = fileURLToPath(new URL("../../../src/sonidos/pistas/", import.meta.url));
    const archivos = readdirSync(carpeta)
      .filter((n) => n.endsWith(".json"))
      .flatMap((n) => Object.values((JSON.parse(readFileSync(join(carpeta, n), "utf8")) as { secciones: Record<string, { archivo: string }> }).secciones).map((s) => s.archivo));
    expect(archivos.length).toBeGreaterThan(0);
    for (const archivo of archivos) expect(NOMBRE_DE_PISTA.test(archivo), archivo).toBe(true);
    expect(revisarNombres(archivos).incompletas).toEqual([]);
  });

  it("la ruta del Worker entrega los nombres que acepta", () => {
    const logica = readFileSync(new URL("./logica.ts", import.meta.url), "utf8");
    expect(logica).toContain(`[a-z0-9-]{1,${LARGO_MAXIMO}}`);
  });
});

describe("el guion de subida de la música", () => {
  const guion = fileURLToPath(new URL("../subir.mjs", import.meta.url));
  const correr = (...args: string[]) => spawnSync(process.execPath, [guion, ...args], { encoding: "utf8" });
  /** Un mp3 de mentira: la etiqueta ID3 alcanza para que el guion lo dé por mp3. */
  const MP3 = "ID3 de prueba";
  const carpeta = (archivos: Record<string, string>): string => {
    const dir = mkdtempSync(join(tmpdir(), "musica-"));
    for (const [n, c] of Object.entries(archivos)) writeFileSync(join(dir, n), c);
    return dir;
  };

  it("en seco revisa la carpeta y muestra qué subiría, sin tocar nada", () => {
    const dir = carpeta(Object.fromEntries(pista("race-d2").map((n) => [n, MP3])));
    try {
      const r = correr("--desde", dir, "--seco");
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).toContain("tinkazo-musica/race-d2-golpe.mp3");
      expect(r.stdout).toContain("Subiría 5 pistas");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("frena antes de subir nada con una cama vieja, una pista incompleta o un archivo que no es mp3", () => {
    const vieja = carpeta({ ...Object.fromEntries(pista("race-d2").map((n) => [n, MP3])), "race.mp3": MP3 });
    const incompleta = carpeta({ "race-d2-cuerpo.mp3": MP3 });
    const noMp3 = carpeta(Object.fromEntries(pista("race-d2").map((n) => [n, "no es audio"])));
    try {
      const a = correr("--desde", vieja, "--seco");
      expect(a.status).toBe(1);
      expect(a.stderr).toContain("race.mp3");
      const b = correr("--desde", incompleta, "--seco");
      expect(b.status).toBe(1);
      expect(b.stderr).toContain("race-d2 sin entrada, subida, golpe, festejo");
      const c = correr("--desde", noMp3, "--seco");
      expect(c.status).toBe(1);
      expect(c.stderr).toContain("no parecen mp3");
      expect(correr("--seco").status).toBe(1);
    } finally {
      for (const d of [vieja, incompleta, noMp3]) rmSync(d, { recursive: true, force: true });
    }
  });
});
