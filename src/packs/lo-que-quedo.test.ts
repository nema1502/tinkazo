// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PorFirmar } from "../cuenta-para-pagar/contrato";
import { AVISO_MOMENTO } from "../ingreso/tecla";
import { cuentaDe } from "../cuenta-para-pagar/direccion";
import { aparatoDePrueba, porFirmarDePrueba } from "./huella-de-prueba";
import { TARDA_MS } from "./huella";
import { abrirMandar, lineaDeLoQueQuedo } from "./lo-que-quedo";
import type { QuienCompra } from "./quien";
import type { DelServicio } from "./servicio";

/** Lo que le quedó a alguien en su cuenta: la línea de Tu cuenta, y mandarlo a otra billetera suya. */

const MIA = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const celu = aparatoDePrueba("celu");
const q: QuienCompra = { persona: "tk:ana", correo: "ana@example.org", propia: true, sigue: () => true, token: async () => "t", olvidar: async () => undefined, huellas: async () => ({ rpId: "localhost", mias: [celu.credencial] }) };
const s = { copiado: "" as string | null, pedidas: [] as string[], firmadas: 0, mandados: 0, alPedir: null as DelServicio<PorFirmar> | null };
const servicio = {
  sacar: async (_t: string, destino: string) => (s.pedidas.push(destino), s.alPedir ?? { ok: true as const, datos: porFirmarDePrueba([celu], { que: "salida", destino, monto: 4_089_999 }) }),
  sacarFirmar: async () => (s.firmadas++, { ok: true as const, datos: { hay: false, saldo: 0, usd: "0", alcanza: [], lugares: [], salida: null } }),
};
const quieta = async () => {
  for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0));
};
const hoja = () => document.querySelector<HTMLElement>('[data-hoja="mandar"]');
const dice = () => hoja()?.textContent?.replace(/\u00a0/g, " ") ?? "";
const principal = () => hoja()?.querySelector<HTMLButtonElement>(".tecla");
const tocar = async () => {
  principal()?.click();
  await quieta();
};

beforeEach(async () => {
  localStorage.clear();
  Object.assign(s, { copiado: MIA, pedidas: [], firmadas: 0, mandados: 0, alPedir: null });
  celu.pedidas.length = 0;
  celu.cancela = celu.muda = false;
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { clipboard: { readText: async () => (s.copiado === null ? Promise.reject(new Error("no")) : s.copiado) } }));
  abrirMandar(q, servicio, () => void s.mandados++, celu);
  await quieta();
});
afterEach(() => {
  hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("mandarlos", () => {
  it("pegar, y después mandar: la huella es lo primero del segundo toque", async () => {
    expect(principal()?.textContent).toBe("Pegar");
    for (const t of ["¿A qué cuenta los mandamos?", "de la red Polygon", "Lo que se manda no vuelve."]) expect(dice()).toContain(t);
    await tocar();
    // Para abajo: nunca promete un centavo que no está.
    expect(principal()?.textContent?.replace(/\u00a0/g, " ")).toBe("Mandar US$ 4,08");
    principal()?.click();
    expect(celu.pedidas).toHaveLength(1);
    await quieta();
    expect([s.firmadas, s.mandados]).toEqual([1, 1]);
    expect(dice()).toContain("Listo. Llegan en menos de un minuto a 0x5aAe...eAed.");
  });

  it.each([["toda en minúsculas", MIA.toLowerCase()], ["con una letra cambiada", MIA.replace("5aA", "5aB")], ["otra cosa", "hola"], ["de otra red", "GDMIGGM2J7GL24JL3UB5DLSTMMWFP5XTE3SDTTDZSPUFH7VMKFINKAO6"]])("una dirección %s no sigue", async (_que, copiado) => {
    s.copiado = copiado;
    await tocar();
    expect([principal()?.textContent, s.pedidas]).toEqual(["Pegar", []]);
    expect(dice()).toContain("Esa dirección no está bien. Copiala de nuevo.");
  });

  it("si el navegador no deja leer lo copiado, se pega en el campo", async () => {
    s.copiado = null;
    await tocar();
    const campo = hoja()?.querySelector("input");
    expect(document.activeElement).toBe(campo);
    if (campo) campo.value = MIA;
    campo?.dispatchEvent(new Event("input"));
    await quieta();
    expect([s.pedidas, principal()?.dataset.accion]).toEqual([[MIA], "mandar"]);
  });

  it("si el servicio manda firmar otro destino, no se firma", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    s.alPedir = { ok: true, datos: porFirmarDePrueba([celu], { que: "salida", destino: `0x${"12".repeat(20)}` }) };
    await tocar();
    await tocar();
    expect([celu.pedidas.length, s.firmadas]).toEqual([0, 0]);
  });

  it("si no la pone, puede otra vez", async () => {
    celu.cancela = true;
    await tocar();
    await tocar();
    expect(dice()).toContain("No pudimos confirmar que sos vos. Probá de nuevo.");
    celu.cancela = false;
    await tocar();
    expect(s.firmadas).toBe(1);
  });

  it("si el aparato no abre nada, se puede tocar otra vez y sale una sola", async () => {
    await tocar();
    vi.useFakeTimers();
    celu.muda = true;
    principal()?.click();
    await vi.advanceTimersByTimeAsync(TARDA_MS);
    expect([principal()?.disabled, dice().includes("¿No apareció nada? Tocá otra vez.")]).toEqual([false, true]);
    vi.useRealTimers();
    celu.muda = false;
    await tocar();
    expect([celu.pedidas.length, s.firmadas]).toEqual([2, 1]);
  });

  it("si no queda nada, lo dice. Y si arranca un sorteo, se corre", async () => {
    s.alPedir = { ok: false, motivo: "nada" };
    await tocar();
    expect(dice()).toContain("Ya no queda nada para mandar.");
    document.dispatchEvent(new Event(AVISO_MOMENTO));
    expect(hoja()).toBeNull();
  });
});

describe("de qué cuenta y de qué red", () => {
  it("lo dice, lo pide, y no firma si el servicio manda otra", async () => {
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    const pedido: unknown[] = [];
    const otro = { sacar: async (_t: string, destino: string, de?: unknown) => (pedido.push(de), { ok: true as const, datos: porFirmarDePrueba([celu], { que: "salida", destino, monto: 1_000_000, cual: 1, red: "polygon", cuenta: cuentaDe([celu.dueno.pub], 1) }) }), sacarFirmar: servicio.sacarFirmar };
    abrirMandar(q, otro, () => void s.mandados++, celu, { cual: 1, red: "base" });
    expect(dice()).toContain("de la red Base");
    await tocar();
    await tocar();
    expect([pedido, s.firmadas, celu.pedidas.length]).toEqual([[{ cual: 1, red: "base" }], 0, 0]);
  });
});

describe("su línea en Tu cuenta", () => {
  it("dice cuánto, y Usarlos va solo si alcanza para algo", () => {
    const l = { hay: true, saldo: 4_080_000, usd: "4.08", lugares: [], salida: null };
    const botones = (alcanza: string[]) => [...lineaDeLoQueQuedo({ ...l, alcanza }, "es", { usarlos: () => undefined, mandarlos: () => undefined }).querySelectorAll("button")].map((b) => b.textContent);
    expect([botones(["eventos10"]), botones([])]).toEqual([["Usarlos", "Mandarlos"], ["Mandarlos"]]);
    expect(lineaDeLoQueQuedo({ ...l, alcanza: [] }, "en", { usarlos: () => undefined, mandarlos: () => undefined }).textContent?.replace(/\u00a0/g, " ")).toContain("You have US$ 4.08 left from a payment");
  });
});
