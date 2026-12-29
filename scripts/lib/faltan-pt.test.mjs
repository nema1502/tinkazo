import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { T } from "../../src/i18n";
import { textosPt } from "../../src/idiomas/pt";
import { TEXTOS_SITIO } from "../../src/sitio/textos";
import { TEXTOS_SITIO_PT } from "../../src/sitio/textos-pt";

const run = (...args) => execFileSync(process.execPath, ["scripts/faltan-pt.mjs", ...args], { encoding: "utf8", stdio: "pipe" });

describe("node scripts/faltan-pt.mjs", () => {
  it("explica el alcance parcial y la salida sin bloquear pedidos", () => {
    const help = run("--help");
    expect(help).toContain("node scripts/faltan-pt.mjs");
    expect(help).toContain("español");
    expect(help).toContain("No cubre todo el sitio");
    expect(help).toContain("código 0");
    expect(() => run("--otro")).toThrow(expect.objectContaining({ status: 1, stdout: "", stderr: help }));
  });

  it("avisa solo con cantidades y claves ordenadas, incluso si hay pendientes", () => {
    const output = run();
    expect(run()).toBe(output);
    const { portada, herramienta, sitio } = JSON.parse(output);
    const pt = textosPt(T.es);
    const missing = (es, translated) => Object.keys(es).filter((key) => typeof translated[key] !== "string").sort();
    const pending = missing(T.es, pt);
    expect([...portada.faltan, ...herramienta.faltan].sort()).toEqual(pending);
    expect(portada.total).toBeGreaterThan(90);
    expect(portada.total + herramienta.total).toBe(Object.keys(T.es).length);
    expect(pt.faq3a).toBeTypeOf("string");
    expect(portada.faltan).not.toContain("faq3a");
    expect(sitio).toEqual({
      total: Object.keys(TEXTOS_SITIO.es).length,
      faltan: missing(TEXTOS_SITIO.es, { ...pt, ...TEXTOS_SITIO_PT }),
    });
    for (const group of [portada, herramienta, sitio]) {
      expect(group.faltan).toEqual([...group.faltan].sort());
      expect(Object.keys(group).sort()).toEqual(["faltan", "total"]);
    }
    expect(JSON.parse(output)).toEqual({ portada, herramienta, sitio });
  });
});
