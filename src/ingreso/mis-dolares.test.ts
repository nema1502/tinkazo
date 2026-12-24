// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** La cuenta de los dólares abierta aparte (#725): sin ventana si quedó abierta, solo si es la suya, y con otra no se sigue. */

const h = vi.hoisted(() => ({ hay: false, soltadas: 0 }));
vi.mock("../ui/cuenta-que-paga", () => ({ hayLaQuePaga: () => h.hay, soltarLaGuardada: () => void h.soltadas++ }));
vi.mock("../stellar/config", async (orig) => ({ ...(await orig<typeof import("../stellar/config")>()), network: { name: "mainnet" } }));

const { misDolaresAparte } = await import("./mis-dolares");
const SUYA = `G${"A".repeat(55)}`;
const AJENA = `G${"B".repeat(55)}`;

function billetera(o: { guardada?: string | null; entra?: string | Error; correo?: string } = {}) {
  return {
    restore: vi.fn(async () => o.guardada ?? null),
    connect: vi.fn(async () => {
      if (o.entra instanceof Error) throw o.entra;
      return o.entra ?? SUYA;
    }),
    profile: vi.fn(() => (o.correo === undefined ? null : { mail: o.correo })),
  };
}
const quien = (cuentas: string[] = [SUYA]) => ({ cuentas: () => cuentas, correo: "ana@example.org" });
const ya = async (): Promise<void> => undefined;

beforeEach(() => {
  h.hay = false;
  h.soltadas = 0;
  localStorage.clear();
});

describe("la que quedó abierta en este navegador", () => {
  it("se retoma sin ventana, y la segunda vez no se vuelve a pedir", async () => {
    h.hay = true;
    const w = billetera({ guardada: SUYA });
    const c = misDolaresAparte(quien(), w, ya);
    expect(c.conVentana()).toBe(false);
    expect(await c.abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
    expect(await c.abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
    expect(w.restore).toHaveBeenCalledTimes(1);
    expect(w.connect).not.toHaveBeenCalled();
  });

  it("si es de otra persona o no contesta, no se usa: hace falta otro toque, que abre Google", async () => {
    for (const guardada of [AJENA, null]) {
      h.hay = true;
      const w = billetera({ guardada });
      const c = misDolaresAparte(quien(), w, ya);
      expect(await c.abrir()).toEqual({ que: "elegir" });
      expect(w.connect).not.toHaveBeenCalled();
      expect(c.conVentana()).toBe(true);
      expect(await c.abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
    }
  });
});

describe("con la ventana de Google", () => {
  it("cierra antes la guardada, así Google pregunta, y queda anotado para que Salir la cierre", async () => {
    const c = misDolaresAparte(quien(), billetera(), ya);
    expect(await c.abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
    expect(h.soltadas).toBe(1);
    expect(localStorage.getItem("tinkazo.session.kind.mainnet")).toBe("google");
  });

  it("con otra cuenta no sigue, y la cierra", async () => {
    const c = misDolaresAparte(quien(), billetera({ entra: AJENA, correo: "otra@example.org" }), ya);
    expect(await c.abrir()).toEqual({ que: "otra" });
    expect(h.soltadas).toBe(2);
    expect(c.conVentana()).toBe(true);
  });

  it("una cuenta nueva vale si es del mismo correo, y sin el correo no", async () => {
    expect(await misDolaresAparte(quien([]), billetera({ entra: AJENA, correo: "Ana@Example.org" }), ya).abrir()).toEqual({ que: "cuenta", cuenta: AJENA });
    expect(await misDolaresAparte(quien([]), billetera({ entra: AJENA }), ya).abrir()).toEqual({ que: "otra" });
  });

  it("dice si se cerró, si no se abrió o si no hubo respuesta", async () => {
    const con = (m: string) => misDolaresAparte(quien(), billetera({ entra: new Error(m) }), ya).abrir();
    expect(await con("popup-closed")).toEqual({ que: "cerrada" });
    expect(await con("login-cancelled")).toEqual({ que: "cerrada" });
    expect(await con("popup-blocked")).toEqual({ que: "bloqueada" });
    expect(await con("pollar-timeout")).toEqual({ que: "sin-red" });
  });
});
