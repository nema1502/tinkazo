import { describe, expect, it } from "vitest";
import { repartir } from "./avisos-de-produccion.mjs";

const aviso = (severity, module_name, ...paths) => ({ severity, module_name, title: "x", url: "https://example.org/1", findings: [{ version: "1.0.0", paths }] });
const nombres = (lista) => lista.map((x) => x.split(":")[0]);

describe("los avisos de seguridad de producción", () => {
  it("frena por lo que viaja al sitio, y lo que solo usan los paquetes se dice y no frena", () => {
    const { sitio, solo } = repartir({
      advisories: {
        1: aviso("high", "zod", "packages__mcp>zod"),
        2: aviso("critical", "axios", "packages__sdk>@stellar/stellar-sdk>axios", ".>@stellar/stellar-sdk>axios"),
        3: aviso("moderate", "pixi.js", ".>pixi.js"),
        4: aviso("high", "gsap", ".>gsap"),
      },
    });
    expect(nombres(sitio)).toEqual(["critical axios", "high gsap"]);
    expect(nombres(solo)).toEqual(["high zod"]);
  });

  it("ante la duda frena: sin un camino, con uno de otra forma o sin una respuesta", () => {
    expect(nombres(repartir({ advisories: { 1: aviso("high", "a"), 2: aviso("high", "b", "packages__mcp>b", "workers__sala>b") } }).sitio)).toEqual(["high a", "high b"]);
    expect(repartir({ advisories: {} })).toEqual({ sitio: [], solo: [] });
    for (const mala of [null, {}, { error: { code: "ERR_PNPM_AUDIT_BAD_RESPONSE" } }]) expect(() => repartir(mala)).toThrow();
  });
});
