// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Lo que pregunta Salir por la campaña (#845) baja antes de que haga falta, y solo si el navegador guarda algo de una campaña. */

const h = { bajadas: 0, falla: false, mirar: vi.fn(), adelantar: vi.fn() };

const ANA = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
let dicho: string[] = [];
const como = { cuandoSePueda: (f: () => void) => f(), ocupada: () => false, decir: (x: string) => void dicho.push(x) };
const DIA = 86_400_000;
const memoria = (cuenta: string | null = ANA, vence = Date.now() + DIA): unknown => ({ cuenta, fase: "abierta", sala: { id: "AnaSa001", vence } });
const conCampana = (todo: unknown = { mainnet: memoria() }): void => localStorage.setItem("tinkazo.campana.org", JSON.stringify(todo));

beforeEach(() => {
  vi.resetModules();
  // De nuevo en cada prueba: una vez bajada, Vitest no vuelve a correr la misma.
  vi.doMock("./salir-campana", () => {
    h.bajadas++;
    if (h.falla) throw new Error("sin internet");
    return { mirarLaCampanaAlSalir: h.mirar, adelantarLaRespuesta: h.adelantar };
  });
  localStorage.clear();
  h.bajadas = 0;
  h.falla = false;
  h.mirar.mockClear();
  h.adelantar.mockClear();
  sessionStorage.clear();
  dicho = [];
});
afterEach(() => vi.restoreAllMocks());

describe("lo que pregunta Salir por la campaña", () => {
  it("sin nada de una campaña no baja nada ni pregunta", async () => {
    const m = await import("./salir-campana-carga");
    m.prepararLaPreguntaDeLaCampana([ANA]);
    await m.preguntarPorLaCampana([ANA], como);
    expect(h.bajadas).toBe(0);
    expect(h.mirar).not.toHaveBeenCalled();
  });

  it.each(["org", "eventos", "intentos"])("con algo en %s baja una sola vez, antes de salir", async (cual) => {
    localStorage.setItem(`tinkazo.campana.${cual}`, "[]");
    const m = await import("./salir-campana-carga");
    m.prepararLaPreguntaDeLaCampana([ANA]);
    m.prepararLaPreguntaDeLaCampana([ANA]);
    await vi.waitFor(() => expect(h.bajadas).toBe(1));
    await m.preguntarPorLaCampana([ANA], como);
    expect(h.bajadas).toBe(1);
    expect(h.mirar).toHaveBeenCalledWith([ANA], como);
  });

  it("si no baja, dice que la campaña de quien salió queda guardada, y a otra cuenta no le dice nada", async () => {
    h.falla = true;
    conCampana();
    const m = await import("./salir-campana-carga");
    await m.preguntarPorLaCampana([ANA], como);
    expect(dicho).toEqual(["Queda una campaña en este aparato. Quien venga después puede manejarla."]);
    await m.preguntarPorLaCampana(["GOTRA"], como);
    await m.preguntarPorLaCampana([ANA], { ...como, cuandoSePueda: () => undefined });
    expect(dicho).toHaveLength(1);
    await m.preguntarPorLaCampana([ANA], { ...como, ocupada: () => true });
    expect(dicho).toHaveLength(2);
  });

  it.each([
    ["en curso", { testnet: memoria() }, 1],
    ["de otra cuenta en el lugar principal, y la suya guardada aparte", { mainnet: memoria("GOTRA"), otras: { mainnet: [memoria()] } }, 1],
    ["a un costado", { esperan: { mainnet: [memoria()] } }, 1],
    ["que no dice de quién es", { mainnet: memoria(null) }, 1],
    ["vencida", { mainnet: memoria(ANA, Date.now() - 1), esperan: { mainnet: [memoria(ANA, Date.now() - DIA)] } }, 0],
    ["vencida, y otra viva de otra cuenta", { mainnet: memoria(ANA, Date.now() - 1), testnet: memoria("GOTRA") }, 0],
    ["rota", { mainnet: { cuenta: ANA } }, 0],
  ])("si no baja y la campaña está %s, avisa solo si alguien la puede manejar", async (_cual, todo, avisos) => {
    h.falla = true;
    conCampana(todo);
    const m = await import("./salir-campana-carga");
    await m.preguntarPorLaCampana([ANA], como);
    expect(dicho).toHaveLength(avisos as number);
  });

  it("si no baja, cuenta también la de una cuenta que se cambió antes, y con algo que no se entiende no dice nada", async () => {
    h.falla = true;
    conCampana();
    const m = await import("./salir-campana-carga");
    await m.preguntarPorLaCampana(["GOTRA"], { ...como, deAntes: [ANA] });
    expect(dicho).toHaveLength(1);
    localStorage.setItem("tinkazo.campana.org", `{"mainnet":{"cuenta":"${ANA}"`);
    await m.preguntarPorLaCampana([ANA], como);
    expect(dicho).toHaveLength(1);
  });

  it("al abrir Tu cuenta adelanta la respuesta de la sala, con las cuentas que cambiaron, y al salir no la vuelve a adelantar", async () => {
    conCampana();
    const m = await import("./salir-campana-carga");
    m.anotarLasQueCambian(["GOTRA"]);
    m.prepararLaPreguntaDeLaCampana([ANA]);
    await vi.waitFor(() => expect(h.adelantar).toHaveBeenCalledWith([ANA, "GOTRA"]));
    await m.preguntarPorLaCampana([ANA], como);
    expect(h.adelantar).toHaveBeenCalledOnce();
  });

  it("con el almacenamiento bloqueado no lanza", async () => {
    const m = await import("./salir-campana-carga");
    vi.spyOn(globalThis, "localStorage", "get").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    await expect(m.preguntarPorLaCampana([ANA], como)).resolves.toBeUndefined();
    expect(h.bajadas).toBe(0);
  });

  it("las cuentas que cambiaron se acuerdan una vez, sin repetir, y solo las que pueden tener una campaña", async () => {
    sessionStorage.clear();
    const m = await import("./salir-campana-carga");
    expect(m.tomarLasQueCambiaron()).toEqual([]);
    m.anotarLasQueCambian([ANA, "tk:persona"]);
    m.anotarLasQueCambian([ANA, "GOTRA"]);
    expect(m.tomarLasQueCambiaron()).toEqual([ANA, "GOTRA"]);
    expect(m.tomarLasQueCambiaron()).toEqual([]);
    sessionStorage.setItem("tinkazo.campana.cambiadas", "roto");
    expect(m.tomarLasQueCambiaron()).toEqual([]);
  });
});
