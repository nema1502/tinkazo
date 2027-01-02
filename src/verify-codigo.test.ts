// @vitest-environment jsdom
// Cuando no se pudo terminar de comprobar, la página lo dice con su código y avisa (issue 525).
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { roundAt } from "./protocol/quicknet";
import { contratosOficiales } from "./stellar/oficiales";

const h = vi.hoisted(() => ({ revision: {} as Record<string, unknown>, avisarError: vi.fn() }));
// El show se da por visto: acá se mira lo que la página dice después (`siempre-el-show.test.ts` cuida lo de antes).
vi.mock("./ui/reproducir-show", () => ({ reproducir: async () => true, adelantar: () => undefined }));
vi.mock("./errores/aviso", () => ({ avisarError: h.avisarError }));
vi.mock("./protocol/verificacion", async (orig) => {
  const o = await orig<typeof import("./protocol/verificacion")>();
  // La revisión de verdad, sin red, con lo que cada prueba le cambia.
  const sinRed = { verificarFirma: async () => false, traerFirma: async () => Promise.reject(new Error("x")), leerRegistro: async () => Promise.reject(new Error("x")), leerHistorial: async () => Promise.reject(new Error("x")) };
  return { ...o, revisarComprobante: async (p: never) => ({ ...(await o.revisarComprobante(p, sinRed as never)), ...h.revision }) };
});

const pagina = readFileSync("verificar.html", "utf8");

beforeAll(() => {
  window.matchMedia = ((q: string) =>
    ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false })) as typeof window.matchMedia;
});
beforeEach(() => {
  vi.resetModules();
  h.avisarError.mockReset();
  h.revision = {};
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

async function abrir(round: number, revision: Record<string, unknown> = {}): Promise<string> {
  h.revision = revision;
  // Un enlace sin comprimir: jsdom no sabe descomprimir. Dice dónde quedó guardado, como todos.
  history.replaceState(null, "", `/verificar.html?lang=es#r${btoa(JSON.stringify({ v: 2, names: ["Ana", "Beto", "Nora"], round, net: "testnet", contract: contratosOficiales("testnet")[0]?.contractId, id: "7" }))}`);
  await import("./i18n");
  const { texto } = await import("./idioma");
  await import("./verify");
  const titulo = () => document.getElementById("verdict-title")?.textContent;
  await vi.waitFor(() => expect(["Revisando el sorteo", texto("vWorking"), texto("vYaEmpieza"), "", undefined]).not.toContain(titulo()), { timeout: 5000 });
  return titulo() ?? "";
}

describe("el código cuando no se pudo comprobar", () => {
  it("el número del sorteo ya salió y no llega", async () => {
    expect(await abrir(1000, { falta: "sin-ronda" })).toBe("No pude terminar de revisar");
    expect(h.avisarError.mock.calls).toEqual([["drandDown", "verificar", undefined, "#verdict-detail"]]);
  });

  it("el número todavía no salió: es una espera y no avisa", async () => {
    await abrir(roundAt(Math.floor(Date.now() / 1000)) + 5000, { falta: "sin-ronda" });
    expect(h.avisarError).not.toHaveBeenCalled();
  });

  it.each([["sin-cadena", "VER-01"], ["sin-historial", "vChainNotConfirmed"]])("falta el registro (%s): el código va junto al veredicto", async (falta, clave) => {
    const ancla = { tipo: "oficial", contrato: { red: "testnet", contractId: `C${"B".repeat(55)}` }, id: "7" };
    await abrir(1000, { ancla, falta, veredicto: "sin-red", motivos: [] });
    expect(h.avisarError.mock.calls).toEqual([[clave, "verificar", undefined, "#verdict-detail"]]);
  });

  it("si además algo no cuadra, avisa igual y el código no se cuelga de lo que encontró la comprobación", async () => {
    const ancla = { tipo: "oficial", contrato: { red: "testnet", contractId: `C${"B".repeat(55)}` }, id: "7" };
    await abrir(1000, { ancla, falta: "sin-cadena", veredicto: "mal", motivos: ["lista-cambiada"] });
    expect(h.avisarError.mock.calls).toEqual([["VER-01", "verificar", undefined, null]]);
  });
});
