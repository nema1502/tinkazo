// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PorFirmar } from "../cuenta-para-pagar/contrato";
import { AVISO_MOMENTO } from "../ingreso/tecla";
import { aparatoDePrueba, porFirmarDePrueba } from "./huella-de-prueba";
import { CLAVE_DE_LA_CUENTA, TARDA_MS } from "./huella";
import { MIRAR_ENVIO_MS, abrirMandar, lineaDeLoQueQuedo } from "./lo-que-quedo";
import type { QuienCompra } from "./quien";
import type { LoQueQuedo } from "./contrato";
import type { DelServicio } from "./servicio";

/** Lo que le quedó a alguien en su cuenta: la línea de Tu cuenta, y mandarlo a otra billetera suya. */

const MIA = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const celu = aparatoDePrueba("celu");
const ses = { token: "t" as string | null, pedidos: [] as boolean[], olvidados: 0 };
const q: QuienCompra = { persona: "tk:ana", correo: "ana@example.org", propia: true, sigue: () => true, token: async (pedir = false) => (ses.pedidos.push(pedir), ses.token), olvidar: async () => void ses.olvidados++, huellas: async () => ({ rpId: "localhost", mias: [celu.credencial] }) };
const s = { copiado: "" as string | null, pedidas: [] as string[], firmadas: 0, mandados: 0, alPedir: null as DelServicio<PorFirmar> | null, alFirmar: null as DelServicio<LoQueQuedo> | null, va: "cobrando" as "cobrando" | "listo" | "caida", miradas: 0 };
const salida = (): LoQueQuedo => ({ hay: false, saldo: 0, usd: "0", alcanza: [], espera: null, salida: { id: "7KQ2M9XB", estado: s.va, destino: MIA, monto: 4_089_999 } });
const servicio = {
  sacar: async (_t: string, destino: string) => (s.pedidas.push(destino), s.alPedir ?? { ok: true as const, datos: porFirmarDePrueba([celu], { que: "salida", producto: "", destino, monto: 4_089_999 }) }),
  sacarFirmar: async () => (s.firmadas++, s.alFirmar ?? { ok: true as const, datos: salida() }),
  cuenta: async () => (s.miradas++, { ok: true as const, datos: salida() }),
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
  Object.assign(ses, { token: "t", pedidos: [], olvidados: 0 });
  Object.assign(s, { copiado: MIA, pedidas: [], firmadas: 0, mandados: 0, alPedir: null, alFirmar: null, va: "cobrando", miradas: 0 });
  celu.pedidas.length = 0;
  celu.cancela = celu.muda = false;
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { clipboard: { readText: async () => (s.copiado === null ? Promise.reject(new Error("no")) : s.copiado) } }));
  abrirMandar(q, servicio, () => void s.mandados++, null, celu);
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
    // Todavía no salió: no se dice que está listo.
    expect(dice()).toContain("Los estamos mandando a 0x5aAe...eAed.");
    expect(dice()).not.toContain("Listo.");
  });

  it.each([["listo", "Listo. Ya están en 0x5aAe...eAed."], ["caida", "No salieron. Siguen en tu cuenta, son tuyos."]] as const)("cuenta cómo terminó: %s", async (va, texto) => {
    await tocar();
    vi.useFakeTimers();
    principal()?.click();
    await vi.advanceTimersByTimeAsync(MIRAR_ENVIO_MS + 10);
    expect([s.miradas, dice().includes(texto)]).toEqual([1, false]);
    s.va = va;
    await vi.advanceTimersByTimeAsync(MIRAR_ENVIO_MS);
    expect(dice()).toContain(texto);
    const miradas = s.miradas;
    await vi.advanceTimersByTimeAsync(10 * MIRAR_ENVIO_MS);
    expect(s.miradas).toBe(miradas);
    vi.useRealTimers();
  });

  it("si es la plata de una compra sin confirmar, dice qué pierde antes de tocar Mandar", async () => {
    expect(dice()).not.toContain("Esta plata es de");
    s.alPedir = { ok: true, datos: porFirmarDePrueba([celu], { que: "salida", producto: "eventos10", destino: MIA }) };
    await tocar();
    expect([principal()?.dataset.accion, celu.pedidas.length]).toEqual(["mandar", 0]);
    expect(dice()).toContain("Esta plata es de tus 10 eventos. Si la mandás, no los recibís, y por una semana no podés pedir otro QR.");
    expect(hoja()?.querySelector(".dlg-cuerpo")?.firstElementChild?.textContent).toContain("Esta plata es de");
    hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    abrirMandar(q, servicio, () => undefined, "eventos1", celu);
    expect(dice()).toContain("Esta plata es de tu evento.");
  });

  it("si en el medio cambió lo que tiene, ve el monto de ahora y toca otra vez", async () => {
    await tocar();
    s.alFirmar = { ok: false, motivo: "otra-vez" };
    s.alPedir = { ok: true, datos: porFirmarDePrueba([celu], { que: "salida", producto: "", destino: MIA, monto: 9_000_000 }) };
    await tocar();
    expect([s.pedidas.length, s.mandados, principal()?.textContent?.replace(/\u00a0/g, " ")]).toEqual([2, 0, "Mandar US$ 9"]);
    expect(dice()).toContain("Cambió lo que tenés.");
  });

  it("con otra cuenta que la última que usó acá, primero dice que fue ella", async () => {
    localStorage.setItem(CLAVE_DE_LA_CUENTA, JSON.stringify({ "tk:ana": `0x${"34".repeat(20)}` }));
    await tocar();
    await tocar();
    expect([celu.pedidas.length, principal()?.dataset.accion]).toEqual([0, "seguir-cuenta"]);
    expect(dice()).toContain("Tu cuenta para pagar cambió.");
    await tocar();
    expect([celu.pedidas.length, principal()?.dataset.accion]).toEqual([0, "mandar"]);
    await tocar();
    expect(s.firmadas).toBe(1);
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

  it.each([["intentos", "Por hoy no se puede mandar más. Probá mañana"], ["en-curso", "Ya van en camino."], ["sin-red", "No hubo respuesta"]])("si no se puede por %s, dice por qué", async (motivo, texto) => {
    s.alPedir = { ok: false, motivo };
    await tocar();
    expect(dice()).toContain(texto);
  });

  it("con la sesión vencida, entra con el mismo botón y sigue con la dirección que ya pegó", async () => {
    s.alPedir = { ok: false, motivo: "sesion" };
    await tocar();
    expect([principal()?.dataset.accion, principal()?.textContent, ses.olvidados]).toEqual(["entrar", "Entrar", 1]);
    ses.pedidos = [];
    ses.token = null;
    await tocar();
    expect([principal()?.dataset.accion, ses.pedidos]).toEqual(["entrar", [true]]);
    ses.token = "otra";
    s.alPedir = null;
    await tocar();
    expect([principal()?.dataset.accion, s.pedidas]).toEqual(["mandar", [MIA, MIA]]);
  });

  it("si vence con la huella ya puesta, al entrar se manda lo mismo sin otra huella", async () => {
    await tocar();
    s.alFirmar = { ok: false, motivo: "sesion" };
    await tocar();
    expect(principal()?.dataset.accion).toBe("entrar");
    s.alFirmar = null;
    await tocar();
    expect([celu.pedidas.length, s.firmadas, s.mandados]).toEqual([1, 2, 1]);
  });

  it("si no queda nada, lo dice. Y si arranca un sorteo, se corre", async () => {
    s.alPedir = { ok: false, motivo: "nada" };
    await tocar();
    expect(dice()).toContain("Ya no queda nada para mandar.");
    document.dispatchEvent(new Event(AVISO_MOMENTO));
    expect(hoja()).toBeNull();
  });
});

describe("su línea en Tu cuenta", () => {
  it("dice cuánto, y Usarlos va solo si alcanza para algo", () => {
    const l = { hay: true, saldo: 4_080_000, usd: "4.08", espera: null, salida: null };
    const botones = (alcanza: string[]) => [...lineaDeLoQueQuedo({ ...l, alcanza }, "es", { usarlos: () => undefined, mandarlos: () => undefined }).querySelectorAll("button")].map((b) => b.textContent);
    expect([botones(["eventos10"]), botones([])]).toEqual([["Usarlos", "Mandarlos"], ["Mandarlos"]]);
    expect(lineaDeLoQueQuedo({ ...l, alcanza: [] }, "en", { usarlos: () => undefined, mandarlos: () => undefined }).textContent?.replace(/\u00a0/g, " ")).toContain("You have US$ 4.08 left from a payment");
  });

  it("si es de una compra sin confirmar, lo que va es terminarla. Y si lo que mandó no salió, lo dice", () => {
    const l: LoQueQuedo = { hay: true, saldo: 4_080_000, usd: "4.08", alcanza: ["eventos4"], espera: "eventos10", salida: null };
    const linea = (x: Partial<LoQueQuedo>) => lineaDeLoQueQuedo({ ...l, ...x }, "es", { usarlos: () => undefined, mandarlos: () => undefined });
    expect(linea({}).textContent).toBe("Tu pago llegó. Falta un toque.Terminar mi compraMandarlos");
    const caida = linea({ espera: null, salida: { id: "7KQ2M9XB", estado: "caida", destino: MIA, monto: 4_080_000 } });
    expect(caida.textContent?.replace(/\u00a0/g, " ")).toBe("No pudimos mandar tus US$ 4,08. Siguen en tu cuenta.UsarlosMandarlos");
  });
});
