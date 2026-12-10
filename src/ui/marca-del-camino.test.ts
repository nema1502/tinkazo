import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La marca de un sorteo que el camino de siempre pudo dejar en la red (`marca-del-camino.ts`): una ficha por intento, que solo
 * quita su propio intento y solo si terminó diciendo que no quedó nada. La lee el servicio en cualquier pestaña.
 */

function almacenDeMentira(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

const T = 1_800_000_000_000;
const entregado = (valor: boolean): Error => Object.defineProperty(new Error("x"), "entregado", { value: valor });

let almacen: Storage;
beforeEach(() => {
  vi.resetModules();
  almacen = almacenDeMentira();
  vi.stubGlobal("localStorage", almacen);
});
afterEach(() => vi.unstubAllGlobals());

/** Otra pestaña: los módulos de cero y el mismo navegador. */
async function pestana(): Promise<typeof import("./marca-del-camino")> {
  vi.resetModules();
  return import("./marca-del-camino");
}

describe("una ficha por intento", () => {
  it("cada intento deja la suya, y quitar una no toca las de otro intento ni las de otra pestaña", async () => {
    const m = await import("./marca-del-camino");
    const a = m.ponerFicha(7n, () => T);
    const b = m.ponerFicha(7n, () => T);
    // Las dos fichas y la clave vieja, que es una sola.
    expect(almacen.length).toBe(3);
    const otra = await pestana();
    const c = otra.ponerFicha(7n, () => T);
    expect(almacen.length).toBe(4);
    otra.quitarFicha(c, () => T + 1);
    expect(otra.estaMarcado(otra.claveDe(7n), T + 1)).toBe(true);
    m.quitarFicha(a, () => T + 1);
    expect(m.estaMarcado(m.claveDe(7n), T + 1)).toBe(true);
    m.quitarFicha(b, () => T + 1);
    expect(m.estaMarcado(m.claveDe(7n), T + 1)).toBe(false);
    expect(almacen.length).toBe(0);
  });

  it("escribe también la clave vieja, para el sitio anterior: quitar una de dos fichas la deja, quitar la última la saca", async () => {
    const m = await import("./marca-del-camino");
    const vieja = `tinkazo.sorteo.camino-de-siempre.${m.claveDe(7n)}`;
    const a = m.ponerFicha(7n, () => T);
    const b = m.ponerFicha(7n, () => T);
    expect(almacen.getItem(vieja)).toBe(String(T + m.MARCA_GUARDADA_MS));
    m.quitarFicha(a, () => T + 1);
    expect(almacen.getItem(vieja)).toBe(String(T + m.MARCA_GUARDADA_MS));
    m.quitarFicha(b, () => T + 1);
    expect(almacen.getItem(vieja)).toBeNull();
    expect(almacen.length).toBe(0);
  });

  it("si otra pestaña nueva tiene su ficha, la clave vieja se queda aunque esta quite las suyas", async () => {
    const m = await import("./marca-del-camino");
    const vieja = `tinkazo.sorteo.camino-de-siempre.${m.claveDe(7n)}`;
    const a = m.ponerFicha(7n, () => T);
    const otra = await pestana();
    otra.ponerFicha(7n, () => T + 1_000);
    m.quitarFicha(a, () => T + 1);
    expect(almacen.getItem(vieja)).not.toBeNull();
    expect(otra.estaMarcado(otra.claveDe(7n), T + 2)).toBe(true);
  });

  it("una ficha vence a los cinco minutos y se borra del navegador", async () => {
    const m = await import("./marca-del-camino");
    m.ponerFicha(7n, () => T);
    const otra = await pestana();
    expect(otra.estaMarcado(otra.claveDe(7n), T + m.MARCA_GUARDADA_MS - 1)).toBe(true);
    expect(otra.estaMarcado(otra.claveDe(7n), T + m.MARCA_GUARDADA_MS)).toBe(false);
    expect(almacen.length).toBe(0);
  });

  it("la forma vieja (una sola clave por sorteo, de un sitio anterior) vale como una ficha que nadie puede quitar hasta que vence", async () => {
    const m = await import("./marca-del-camino");
    const clave = m.claveDe(7n);
    almacen.setItem(`tinkazo.sorteo.camino-de-siempre.${clave}`, String(T + m.MARCA_GUARDADA_MS));
    // Otro sorteo con el mismo comienzo de número no se confunde con ese.
    expect(m.estaMarcado(m.claveDe(70n), T + 1)).toBe(false);
    expect(m.estaMarcado(clave, T + 1)).toBe(true);
    // Un intento que pone y quita su ficha no se lleva la vieja.
    const f = m.fichaDelIntento(7n, () => T);
    f.alPaso("sending");
    f.alFallar(entregado(false));
    expect(m.estaMarcado(clave, T + 1)).toBe(true);
    expect(m.estaMarcado(clave, T + m.MARCA_GUARDADA_MS)).toBe(false);
    expect(almacen.length).toBe(0);
  });

  it("sin almacenamiento queda la ficha de la pestaña, y se quita igual", async () => {
    vi.stubGlobal("localStorage", undefined);
    const m = await import("./marca-del-camino");
    const f = m.ponerFicha(7n, () => T);
    expect(m.estaMarcado(m.claveDe(7n), T + 1)).toBe(true);
    m.quitarFicha(f);
    expect(m.estaMarcado(m.claveDe(7n), T + 1)).toBe(false);
  });
});

describe("la ficha de un intento", () => {
  it("alMandar la pone antes de que Pollar firme y mande, y con el paso de mandar después sigue siendo una sola", async () => {
    const m = await import("./marca-del-camino");
    const f = m.fichaDelIntento(7n, () => T);
    f.alMandar();
    expect(f.tiene()).toBe(true);
    f.alPaso("sending");
    expect(almacen.length).toBe(2);
  });

  it("se pone en el paso de mandar, una sola vez, y los otros pasos no la ponen", async () => {
    const m = await import("./marca-del-camino");
    const f = m.fichaDelIntento(7n, () => T);
    for (const p of ["simulating", "signing"]) f.alPaso(p);
    expect(f.tiene()).toBe(false);
    f.alPaso("sending");
    f.alPaso("sending");
    expect(f.tiene()).toBe(true);
    // La ficha y la clave vieja.
    expect(almacen.length).toBe(2);
  });

  it("un no definitivo (nada quedó) quita solo la suya; cualquier otro final la deja", async () => {
    const m = await import("./marca-del-camino");
    const a = m.fichaDelIntento(7n, () => T);
    const b = m.fichaDelIntento(7n, () => T);
    a.alPaso("sending");
    b.alPaso("sending");
    expect(a.alFallar(entregado(false))).toBe(false);
    expect(a.tiene()).toBe(false);
    expect(b.tiene()).toBe(true);
    expect(m.estaMarcado(m.claveDe(7n), T + 1)).toBe(true);
    expect(b.alFallar(entregado(true))).toBe(true);
    expect(b.alFallar(new Error("sin el dato"))).toBe(true);
    expect(m.estaMarcado(m.claveDe(7n), T + 1)).toBe(true);
  });

  it("un intento que falla con algo quizás en la red sin haber pasado por mandar deja su ficha al fallar", async () => {
    const m = await import("./marca-del-camino");
    const f = m.fichaDelIntento(7n, () => T);
    expect(f.alFallar(new Error("sin el dato"))).toBe(true);
    expect(f.tiene()).toBe(true);
  });
});

describe("mandandoConFicha, para lo que manda un sorteo fuera de la grabación (la verificación)", () => {
  it("la ficha ya está mientras el envío vuela, y queda si termina sin saberse cómo", async () => {
    const m = await import("./marca-del-camino");
    let durante = false;
    await expect(
      m.mandandoConFicha(
        7n,
        async ({ alPaso }) => {
          alPaso("signing");
          expect(m.estaMarcado(m.claveDe(7n), Date.now())).toBe(false);
          alPaso("sending");
          durante = m.estaMarcado(m.claveDe(7n), Date.now());
          throw entregado(true);
        },
      ),
    ).rejects.toThrow("x");
    expect(durante).toBe(true);
    expect(m.estaMarcado(m.claveDe(7n), Date.now())).toBe(true);
  });

  it("un no que dice que no quedó nada quita la ficha, y lo que devuelve el envío pasa tal cual", async () => {
    const m = await import("./marca-del-camino");
    await expect(
      m.mandandoConFicha(7n, async ({ alPaso }) => {
        alPaso("sending");
        throw entregado(false);
      }),
    ).rejects.toThrow("x");
    expect(m.estaMarcado(m.claveDe(7n), Date.now())).toBe(false);
    expect(await m.mandandoConFicha(7n, async () => 42)).toBe(42);
  });
});
