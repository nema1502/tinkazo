// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** La cuenta de los dólares abierta aparte (#725): sin ventana si quedó abierta, solo si es la suya, y con otra no se sigue. */

const h = vi.hoisted(() => ({ soltadas: 0, enUso: false }));
vi.mock("../ui/cuenta-que-paga", () => ({
  soltarLaGuardada: () => void h.soltadas++,
  soltarLaGuardadaSiEstaLibre: () => {
    if (h.enUso) return false;
    h.soltadas++;
    return true;
  },
}));
/** Quedó una cuenta del proveedor abierta en este navegador. */
function quedo(via = "google"): void {
  localStorage.setItem("pollar:abc:session", "{}");
  localStorage.setItem("tinkazo.pollar.intent.mainnet", via);
}
vi.mock("../stellar/config", async (orig) => ({ ...(await orig<typeof import("../stellar/config")>()), network: { name: "mainnet" } }));

const { misDolaresAparte: aparte } = await import("./mis-dolares");
const misDolaresAparte = (q: Parameters<typeof aparte>[0], w: ReturnType<typeof billetera>, pausa: () => Promise<void>) => aparte(q, async () => w, pausa);
const SUYA = `G${"A".repeat(55)}`;
const AJENA = `G${"B".repeat(55)}`;

function billetera(o: { guardada?: string | null; entra?: string | Error; correo?: string } = {}) {
  return {
    restore: vi.fn(async (): Promise<string | null> => o.guardada ?? null),
    // Como el proveedor: el correo que no llegó no llega solo, hay que pedirlo otra vez.
    pedirElCorreoOtraVez: vi.fn(async (): Promise<string | null> => o.guardada ?? null),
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
  h.enUso = false;
  h.soltadas = 0;
  localStorage.clear();
});

describe("la que quedó abierta en este navegador", () => {
  it("se retoma sin ventana, y la segunda vez no se vuelve a pedir", async () => {
    quedo();
    const w = billetera({ guardada: SUYA });
    const c = misDolaresAparte(quien(), w, ya);
    expect(c.conVentana()).toBe(false);
    expect(await c.abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
    expect(await c.abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
    expect(w.restore).toHaveBeenCalledTimes(1);
    // Ya se sabe que es suya: su correo no hace falta.
    expect(w.pedirElCorreoOtraVez).not.toHaveBeenCalled();
    expect(w.connect).not.toHaveBeenCalled();
  });

  it("si es de otra persona no se usa: hace falta otro toque, que la cierra y abre Google", async () => {
    quedo();
    const w = billetera({ guardada: AJENA, correo: "otra@example.org" });
    const c = misDolaresAparte(quien(), w, ya);
    expect(await c.abrir()).toEqual({ que: "elegir" });
    expect(h.soltadas).toBe(0);
    expect(w.connect).not.toHaveBeenCalled();
    expect(c.conVentana()).toBe(true);
    expect(await c.abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
    expect(h.soltadas).toBe(1);
  });

  it.each(["google", "email"])("si no contesta (%s) no se la cierra ni se abre Google: el toque siguiente la vuelve a pedir", async (via) => {
    quedo(via);
    const w = billetera();
    w.restore.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("sin red")).mockResolvedValueOnce(SUYA);
    const c = misDolaresAparte(quien(), w, ya);
    expect(await c.abrir()).toEqual({ que: "sin-red" });
    expect(await c.abrir()).toEqual({ que: "sin-red" });
    expect(c.conVentana()).toBe(false);
    expect(await c.abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
    expect(h.soltadas).toBe(0);
    expect(w.connect).not.toHaveBeenCalled();
  });

  it.each(["google", "email"])("si contesta pero su correo no llega (%s), no se sabe de quién es: no se la cierra ni se abre Google", async (via) => {
    quedo(via);
    const w = billetera({ guardada: SUYA });
    const alConfirmar = vi.fn();
    const c = misDolaresAparte({ ...quien([]), alConfirmar }, w, ya);
    expect(await c.abrir()).toEqual({ que: "sin-red" });
    expect(c.conVentana()).toBe(false);
    expect(await c.abrir()).toEqual({ que: "sin-red" });
    expect(h.soltadas).toBe(0);
    expect(w.connect).not.toHaveBeenCalled();
    expect(alConfirmar).not.toHaveBeenCalled();
    // Cada toque lo vuelve a pedir de verdad, y cuando llega, sigue.
    expect(w.pedirElCorreoOtraVez).toHaveBeenCalledTimes(2);
    w.pedirElCorreoOtraVez.mockImplementation(async () => (w.profile.mockReturnValue({ mail: "ana@example.org" }), SUYA));
    expect(await c.abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
  });

  it("si al volver a pedir su correo no contesta, tampoco se la cierra", async () => {
    quedo("email");
    const w = billetera({ guardada: SUYA });
    w.pedirElCorreoOtraVez.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("sin red"));
    const c = misDolaresAparte(quien([]), w, ya);
    expect(await c.abrir()).toEqual({ que: "sin-red" });
    expect(await c.abrir()).toEqual({ que: "sin-red" });
    expect(c.conVentana()).toBe(false);
    expect(h.soltadas).toBe(0);
  });

  it("si mientras se espera el correo el servicio dice que es suya, alcanza", async () => {
    quedo();
    const cuentas: string[] = [];
    const c = misDolaresAparte(quien(cuentas), billetera({ guardada: SUYA }), async () => void cuentas.push(SUYA));
    expect(await c.abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
  });

  it("si ya no vale, el proveedor la olvida, y sigue la ventana de Google", async () => {
    quedo();
    const w = billetera();
    w.restore.mockImplementation(async () => (localStorage.removeItem("tinkazo.pollar.intent.mainnet"), null));
    const c = misDolaresAparte(quien(), w, ya);
    expect(await c.abrir()).toEqual({ que: "elegir" });
    expect(c.conVentana()).toBe(true);
  });
});

describe("la que quedó abierta, de correo o sin que el servicio la conozca", () => {
  it("una de correo se retoma igual: no se cierra ni se abre Google", async () => {
    quedo("email");
    const w = billetera({ guardada: SUYA });
    const c = misDolaresAparte(quien(), w, ya);
    expect(c.conVentana()).toBe(false);
    expect(await c.abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
    expect(h.soltadas).toBe(0);
    expect(w.connect).not.toHaveBeenCalled();
  });

  it("si el servicio no lista ninguna, vale la del mismo correo, y se recuerda como suya", async () => {
    quedo();
    const alConfirmar = vi.fn();
    const w = billetera({ guardada: SUYA, correo: "ana@example.org" });
    expect(await misDolaresAparte({ ...quien([]), alConfirmar }, w, ya).abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
    expect(alConfirmar).toHaveBeenCalledWith(SUYA);
    expect(w.connect).not.toHaveBeenCalled();
  });
});

describe("con otra pestaña usando esa cuenta", () => {
  it("no la cierra ni abre Google, y lo dice. Cuando termina, se puede", async () => {
    h.enUso = true;
    const w = billetera();
    const c = misDolaresAparte(quien(), w, ya);
    expect(await c.abrir()).toEqual({ que: "ocupada" });
    expect(w.connect).not.toHaveBeenCalled();
    h.enUso = false;
    expect(await c.abrir()).toEqual({ que: "cuenta", cuenta: SUYA });
  });

  it("un Salir que espera a la otra pestaña no es falta de internet", async () => {
    expect(await misDolaresAparte(quien(), billetera({ entra: new Error("salir-pendiente") }), ya).abrir()).toEqual({ que: "ocupada" });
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

  it("una cuenta nueva vale si es del mismo correo. Si el correo no llega no se dice que es otra ni se la cierra", async () => {
    expect(await misDolaresAparte(quien([]), billetera({ entra: AJENA, correo: "Ana@Example.org" }), ya).abrir()).toEqual({ que: "cuenta", cuenta: AJENA });
    h.soltadas = 0;
    quedo();
    // La de otra persona que había se cierra al abrir Google. La nueva, no.
    const w = billetera({ guardada: AJENA, correo: "otra@example.org" });
    const c = misDolaresAparte(quien([]), w, ya);
    expect(await c.abrir()).toEqual({ que: "elegir" });
    w.profile.mockReturnValue(null);
    expect(await c.abrir()).toEqual({ que: "sin-red" });
    expect(h.soltadas).toBe(1);
    expect(c.conVentana()).toBe(false);
  });

  it("dice si se cerró, si no se abrió o si no hubo respuesta", async () => {
    const con = (m: string) => misDolaresAparte(quien(), billetera({ entra: new Error(m) }), ya).abrir();
    expect(await con("popup-closed")).toEqual({ que: "cerrada" });
    expect(await con("login-cancelled")).toEqual({ que: "cerrada" });
    expect(await con("popup-blocked")).toEqual({ que: "bloqueada" });
    expect(await con("pollar-timeout")).toEqual({ que: "sin-red" });
  });
});
