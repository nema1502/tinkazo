// @vitest-environment jsdom
/** La línea del comprobante que dice qué empresa cerró la lista desde su cuenta de Tinkazo (#557). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Revision } from "../protocol/verificacion";
import { LINEA_DE_LA_EMPRESA, empresaDelSorteo } from "./empresa-que-cerro";

const HUELLA = `C${"A".repeat(55)}`;
const revision = (cambios: { veredicto?: string; ancla?: string; quien?: string; id?: bigint } = {}): Revision =>
  ({ veredicto: cambios.veredicto ?? "verde", ancla: { tipo: cambios.ancla ?? "oficial", contrato: { red: "mainnet" } }, registro: { sello: { id: cambios.id ?? 42n, organizer: cambios.quien ?? HUELLA } } }) as unknown as Revision;
const contesta = (x: unknown, estado = 200): typeof fetch => vi.fn(async () => new Response(JSON.stringify(x), { status: estado })) as unknown as typeof fetch;
const linea = (): HTMLElement | null => document.getElementById("v-empresa");

beforeEach(() => {
  vi.resetModules();
  document.body.replaceChildren(Object.assign(document.createElement("p"), { id: "v-hash" }));
});
async function decir(r: Revision, f: typeof fetch): Promise<void> {
  const m = await import("./empresa-que-cerro");
  await m.decirQueEmpresaCerro(r, document.getElementById("v-hash") as HTMLElement, f);
}

describe("quién cerró la lista, en el comprobante", () => {
  it("lo dice debajo de la lista, una sola vez, y nunca que esté verificada", async () => {
    const f = contesta({ empresa: "Café <b>Nora</b>" });
    await decir(revision(), f);
    await decir(revision(), f);
    expect(document.querySelectorAll("#v-empresa")).toHaveLength(1);
    expect(linea()?.textContent).toBe("Café <b>Nora</b> cerró esta lista desde su cuenta de Tinkazo.");
    expect(linea()?.querySelector("b")).toBeNull();
    expect(document.getElementById("v-hash")?.nextElementSibling).toBe(linea());
    for (const frase of Object.values(LINEA_DE_LA_EMPRESA)) expect(frase).not.toMatch(/verific|verified/iu);
  });

  it("de un sorteo que no cuadra, de otro contrato o sellado de otra forma no pregunta nada", async () => {
    const f = contesta({ empresa: "Café Nora" });
    for (const r of [revision({ veredicto: "rojo" }), revision({ ancla: "ajena" }), revision({ quien: `G${"A".repeat(55)}` })]) await decir(r, f);
    expect(f).not.toHaveBeenCalled();
    expect(linea()).toBeNull();
  });

  it("si la sala no lo sabe o no contesta, no aparece nada", async () => {
    for (const f of [contesta({ error: "no-existe" }, 404), contesta({ empresa: 3 }), contesta({ empresa: "x".repeat(200) }), vi.fn(async () => Promise.reject(new Error("sin red"))) as unknown as typeof fetch]) expect(await empresaDelSorteo("mainnet", "42", f)).toBeNull();
  });
});
