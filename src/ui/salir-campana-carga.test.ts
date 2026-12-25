// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Lo que pregunta Salir por la campaña (#845) baja antes de que haga falta, y solo si el navegador guarda algo de una campaña. */

const h = { bajadas: 0, falla: false, mirar: vi.fn() };

const ANA = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
let dicho: string[] = [];
const como = { cuandoSePueda: (f: () => void) => f(), ocupada: () => false, decir: (x: string) => void dicho.push(x) };
const conCampana = (cuenta = ANA): void => localStorage.setItem("tinkazo.campana.org", JSON.stringify({ mainnet: { cuenta } }));

beforeEach(() => {
  vi.resetModules();
  // De nuevo en cada prueba: una vez bajada, Vitest no vuelve a correr la misma.
  vi.doMock("./salir-campana", () => {
    h.bajadas++;
    if (h.falla) throw new Error("sin internet");
    return { mirarLaCampanaAlSalir: h.mirar };
  });
  localStorage.clear();
  h.bajadas = 0;
  h.falla = false;
  h.mirar.mockClear();
  dicho = [];
});
afterEach(() => vi.restoreAllMocks());

describe("lo que pregunta Salir por la campaña", () => {
  it("sin nada de una campaña no baja nada ni pregunta", async () => {
    const m = await import("./salir-campana-carga");
    m.prepararLaPreguntaDeLaCampana();
    await m.preguntarPorLaCampana([ANA], como);
    expect(h.bajadas).toBe(0);
    expect(h.mirar).not.toHaveBeenCalled();
  });

  it.each(["org", "eventos", "intentos"])("con algo en %s baja una sola vez, antes de salir", async (cual) => {
    localStorage.setItem(`tinkazo.campana.${cual}`, "[]");
    const m = await import("./salir-campana-carga");
    m.prepararLaPreguntaDeLaCampana();
    m.prepararLaPreguntaDeLaCampana();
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
