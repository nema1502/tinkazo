// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EscenaDelVestidor } from "./escena";
import { setLang } from "../idioma";
import type { Llego } from "../sala/personaje";

vi.mock("./escena", () => ({
  DE_FRENTE: 0.2,
  abrirEscena: async (): Promise<EscenaDelVestidor> => ({ poner: () => undefined, mirar: () => undefined, girar: () => undefined, foto: () => undefined, soltar: () => undefined, giro: 0, medir: () => undefined }) as unknown as EscenaDelVestidor,
}));
const { enEstaSala, OTRA_VEZ_MS, ropero } = await import("./en-el-celular");
const { codigoDeLaCuenta, poner } = await import("./registro");

/** El botón del vestidor en el celular de quien se anotó. */
const ANA = { address: enEstaSala("AbCdEf12", "llave-de-ana"), name: "Ana Quispe" };
const vestidor = (): HTMLElement | null => document.querySelector(".vst");
/** Sale del vestidor aunque haya algo sin guardar: el segundo toque vale un rato después del aviso. */
const salir = (): void => {
  vestidor()?.querySelector<HTMLElement>(".vst-x")?.click();
  const reloj = vi.spyOn(performance, "now").mockReturnValue(Infinity);
  vestidor()?.querySelector<HTMLElement>(".vst-x")?.click();
  reloj.mockRestore();
};
const mandar = vi.fn<(codigo: string) => Promise<Llego>>(), alCambiar = vi.fn();
let sabe = true;
const armar = (): ReturnType<typeof ropero> => {
  const r = ropero({ quien: () => (sabe ? ANA : null), mandar, alCambiar });
  document.body.append(r.boton);
  return r;
};
const abrir = async (r: ReturnType<typeof ropero>): Promise<void> => {
  r.boton.click();
  await vi.waitFor(() => expect(vestidor()).not.toBeNull());
};

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = "";
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Element.prototype.scrollIntoView = () => undefined;
  mandar.mockReset().mockResolvedValue("listo");
  alCambiar.mockReset();
  sabe = true;
  setLang("es");
  poner(null);
});
afterEach(() => {
  vi.useRealTimers();
  salir();
  vi.unstubAllGlobals();
});

describe("vestir a tu personaje mientras esperás", () => {
  it("nunca aparece solo: es un botón, y se abre con su toque", async () => {
    const r = armar();
    expect(r.boton.textContent).toBe("Vestí a tu personaje");
    await new Promise((listo) => setTimeout(listo));
    expect(vestidor()).toBeNull();
    await abrir(r);
    expect(vestidor()?.classList.contains("vst-suelto")).toBe(true);
  });

  it("Listo lo guarda en este celular, lo manda y avisa para dibujarlo de nuevo", async () => {
    const r = armar();
    await abrir(r);
    vestidor()!.querySelector<HTMLElement>(".vst-azar")!.click();
    vestidor()!.querySelector<HTMLElement>(".vst-listo")!.click();
    await vi.waitFor(() => expect(mandar).toHaveBeenCalledTimes(1));
    const codigo = codigoDeLaCuenta(ANA.address);
    expect(codigo).not.toBe("");
    expect(mandar).toHaveBeenCalledWith(codigo);
    expect(alCambiar).toHaveBeenCalledWith(codigo);
    expect(document.activeElement).toBe(r.boton);
  });

  it("si la lista ya cerró se cierra sin guardar ni mandar: la sala no lo toma", async () => {
    const r = armar();
    await abrir(r);
    vestidor()!.querySelector<HTMLElement>(".vst-azar")!.click();
    expect(r.cerrar()).toBe(true);
    expect(vestidor()).toBeNull();
    // Ya no hay nada que cerrar, y tampoco nada que explicar.
    expect(r.cerrar()).toBe(false);
    await vi.waitFor(() => expect(r.boton.hasAttribute("aria-busy")).toBe(false));
    expect(codigoDeLaCuenta(ANA.address)).toBe("");
    expect([mandar.mock.calls.length, alCambiar.mock.calls.length]).toEqual([0, 0]);
  });

  it("si no cambió nada, no se dibuja de nuevo: puede estar por empezar la cuenta regresiva", async () => {
    const r = armar();
    await abrir(r);
    vestidor()!.querySelector<HTMLElement>(".vst-azar")!.click();
    vestidor()!.querySelector<HTMLElement>(".vst-listo")!.click();
    await vi.waitFor(() => expect(mandar).toHaveBeenCalledTimes(1));
    expect(alCambiar).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(r.boton.hasAttribute("aria-busy")).toBe(false));
    await abrir(r);
    vestidor()!.querySelector<HTMLElement>(".vst-listo")!.click();
    await vi.waitFor(() => expect(mandar).toHaveBeenCalledTimes(2));
    expect(alCambiar).toHaveBeenCalledTimes(1);
  });

  it("si empieza mientras el vestidor baja, no se abre", async () => {
    const r = armar();
    r.boton.click();
    r.cerrar();
    await vi.waitFor(() => expect(r.boton.hasAttribute("aria-busy")).toBe(false));
    expect(vestidor()).toBeNull();
    expect(mandar).not.toHaveBeenCalled();
  });

  it("salir con la equis no guarda ni manda nada", async () => {
    const r = armar();
    await abrir(r);
    vestidor()!.querySelector<HTMLElement>(".vst-azar")!.click();
    salir();
    await vi.waitFor(() => expect(r.boton.hasAttribute("aria-busy")).toBe(false));
    expect(codigoDeLaCuenta(ANA.address)).toBe("");
    expect(mandar).not.toHaveBeenCalled();
  });

  it("sin señal lo manda de nuevo hasta que llega, y si la sala no lo toma no insiste", async () => {
    vi.useFakeTimers();
    mandar.mockResolvedValueOnce("otra-vez").mockResolvedValueOnce("otra-vez").mockResolvedValue("listo");
    const r = armar();
    r.mandar("15");
    await vi.advanceTimersByTimeAsync(OTRA_VEZ_MS.reduce((a, b) => a + b));
    expect(mandar).toHaveBeenCalledTimes(3);
    mandar.mockClear().mockResolvedValue("no");
    r.mandar("16");
    await vi.advanceTimersByTimeAsync(200_000);
    expect(mandar).toHaveBeenCalledTimes(1);
    // Sin sala que conteste nunca, también deja de insistir.
    mandar.mockClear().mockResolvedValue("otra-vez");
    r.mandar("17");
    await vi.advanceTimersByTimeAsync(900_000);
    expect(mandar).toHaveBeenCalledTimes(OTRA_VEZ_MS.length + 1);
  });

  it("lo que no llegó se manda apenas vuelve la señal, o la persona a la página, y después no se repite", async () => {
    vi.useFakeTimers();
    mandar.mockResolvedValue("otra-vez");
    const r = armar(), van = (): number => mandar.mock.calls.filter(([c]) => c === "18").length;
    r.mandar("18");
    await vi.advanceTimersByTimeAsync(900_000);
    const antes = van();
    dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(van()).toBe(antes + 1);
    mandar.mockResolvedValue("listo");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(van()).toBe(antes + 2);
    dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(900_000);
    expect(van()).toBe(antes + 2);
  });

  it("quien usa después el mismo celular no hereda el de antes, y la llave no queda escrita", () => {
    const otra = enEstaSala("AbCdEf12", "llave-de-nora");
    expect(otra).not.toBe(ANA.address);
    expect(ANA.address).not.toContain("llave");
  });

  it("dice lo mismo en inglés, y cambia con el idioma", () => {
    const r = armar();
    setLang("en");
    r.decir();
    expect(r.boton.textContent).toBe("Dress your character");
  });
});
