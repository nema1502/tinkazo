// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El cupón y la compra en un aparato que sella con la llave (#552): lo que el portero atiende (se pregunta con un tope, se recuerda
 * y abrir no lo espera más de un segundo y medio), y la ventana del cupón con la llave. La llave, el portero y el canje son de
 * mentira.
 */

type Atiende = { cupon: boolean; venta: boolean } | "no-se-sabe";
const h = vi.hoisted(() => ({
  conoce: { cupon: true, venta: true } as unknown,
  preguntas: 0,
  sesiones: [] as unknown[],
  /** De quién es la sesión que hay en la pestaña, y a quién se le borró por leerla con otro nombre. */
  enLaPestana: null as string | null,
  borradas: 0,
  google: 0,
}));

vi.mock("../llave/carga", () => ({
  cargarLlave: async () => ({
    loCompradoConLaSesion: (_cliente: unknown, o: unknown) => {
      h.sesiones.push(o);
      return { canjear: vi.fn(), orden: vi.fn(), pago: async () => ({ ok: true, datos: { con: await (o as { sesion: () => Promise<string> }).sesion() } }) };
    },
    // Como la de verdad: leerla con el nombre de otra persona la borra.
    sesionGuardada: (_red: string, _ahora: number, _sujeto?: string, _pestana?: unknown, persona?: string) => {
      if (persona !== undefined && h.enLaPestana !== null && h.enLaPestana !== persona) {
        h.borradas++;
        h.enLaPestana = null;
      }
      return h.enLaPestana === null ? null : { sesion: "tk1.guardada.y" };
    },
    olvidarSesion: () => undefined,
  }),
}));
vi.mock("./llave-sello", () => ({
  laLlave: () => ({
    contexto: {
      fila: { nombre: "mainnet" },
      cliente: {
        conoceLoComprado: () => {
          h.preguntas++;
          return Promise.resolve(h.conoce);
        },
      },
    },
    sesionConGoogle: async () => {
      h.google++;
      return "tk1.x.y";
    },
  }),
  accionesSinLista: () => ({}),
}));

const m = await import("./llave-comprado");
const { guardarCupon } = await import("../stellar/cupon-guardado");

beforeEach(() => {
  m.olvidarLoSabido();
  h.conoce = { cupon: true, venta: true } satisfies Atiende;
  h.preguntas = 0;
  h.sesiones = [];
  Object.assign(h, { enLaPestana: null, borradas: 0, google: 0 });
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("preguntar por un pago ya hecho", () => {
  it("usa la sesión de la pestaña, y no mira si la venta o el cupón se ofrecen ahora", async () => {
    h.enLaPestana = "ana";
    h.conoce = { cupon: false, venta: false } satisfies Atiende;
    expect(await m.pagoConLaLlave("7KQ2M9XA", "ana", () => true)).toEqual({ ok: true, datos: { con: "tk1.guardada.y" } });
    expect(h.preguntas).toBe(0);
  });

  it("sin la sesión no pide confirmar con Google, y con otra cuenta en la página no la lee ni la borra", async () => {
    expect(await m.pagoConLaLlave("7KQ2M9XA", "ana", () => true)).toMatchObject({ ok: false, motivo: "sin-token" });
    h.enLaPestana = "ana";
    expect(await m.pagoConLaLlave("7KQ2M9XA", "ana", () => false)).toMatchObject({ ok: false, motivo: "sin-token" });
    h.enLaPestana = "nora";
    expect(await m.pagoConLaLlave("7KQ2M9XA", "ana", () => false)).toMatchObject({ ok: false });
    expect([h.google, h.borradas]).toEqual([0, 0]);
  });
});

describe("lo que el portero atiende con la llave", () => {
  it("lo que contestó se recuerda en la pestaña 10 minutos, también después de recargar, y no se vuelve a preguntar", async () => {
    const t0 = 1_800_000_000_000;
    const reloj = vi.spyOn(Date, "now").mockReturnValue(t0);
    h.conoce = { cupon: true, venta: false };
    await expect(m.conoceLoComprado()).resolves.toEqual({ cupon: true, venta: false });
    await expect(m.conoceLoComprado()).resolves.toEqual({ cupon: true, venta: false });
    // Una página nueva (lo de la página se olvida) lo sigue sabiendo por la pestaña.
    m.olvidarLoSabido();
    await expect(m.conoceLoComprado()).resolves.toEqual({ cupon: true, venta: false });
    expect(h.preguntas).toBe(1);
    reloj.mockReturnValue(t0 + 10 * 60_000);
    h.conoce = { cupon: false, venta: false };
    await expect(m.conoceLoComprado()).resolves.toEqual({ cupon: false, venta: false });
    expect(h.preguntas).toBe(2);
  });

  it("si no contestó, no se vuelve a preguntar en 2 minutos: abrir otra vez o pintar Tu cuenta no paga la espera de nuevo", async () => {
    const t0 = 1_800_000_000_000;
    const reloj = vi.spyOn(Date, "now").mockReturnValue(t0);
    h.conoce = "no-se-sabe";
    await expect(m.conoceLoComprado()).resolves.toBeNull();
    for (let i = 0; i < 5; i++) await expect(m.conoceLoComprado()).resolves.toBeNull();
    await expect(m.loCompradoConLaLlave()).resolves.toBeNull();
    expect(h.preguntas).toBe(1);
    reloj.mockReturnValue(t0 + m.SIN_SABER_MS);
    h.conoce = { cupon: true, venta: true };
    await expect(m.conoceLoComprado()).resolves.toEqual({ cupon: true, venta: true });
    expect(h.preguntas).toBe(2);
  });

  it("si la persona pide probar de nuevo, se pregunta en el acto aunque no hayan pasado los 2 minutos", async () => {
    h.conoce = "no-se-sabe";
    await expect(m.loCompradoConLaLlave()).resolves.toBeNull();
    h.conoce = { cupon: true, venta: true };
    m.volverAPreguntar();
    expect((await m.loCompradoConLaLlave())?.ofrece).toEqual({ cupon: true, venta: true });
    expect(h.preguntas).toBe(2);
  });

  it("abrir espera al portero como mucho un segundo y medio: después abre como antes, y lo que llega queda para la próxima vez", async () => {
    vi.useFakeTimers();
    let contestar: (v: Atiende) => void = () => undefined;
    h.conoce = new Promise<Atiende>((r) => (contestar = r));
    let abierta: unknown = "esperando";
    void m.loCompradoConLaLlave().then((r) => (abierta = r));
    await vi.advanceTimersByTimeAsync(m.ESPERA_AL_ABRIR_MS - 1);
    expect(abierta).toBe("esperando");
    await vi.advanceTimersByTimeAsync(1);
    expect(abierta).toBeNull();
    expect(m.ESPERA_AL_ABRIR_MS).toBeLessThanOrEqual(1_500);
    // Contesta tarde: la próxima apertura ya lo sabe sin preguntar otra vez.
    contestar({ cupon: true, venta: false });
    await vi.advanceTimersByTimeAsync(0);
    const llave = await m.loCompradoConLaLlave();
    expect(llave?.ofrece).toEqual({ cupon: true, venta: false });
    expect(h.preguntas).toBe(1);
  });

  it("que no atiende nada no queda en la pestaña: se recuerda solo 2 minutos en la página, y una página nueva vuelve a preguntar", async () => {
    const t0 = 1_800_000_000_000;
    const reloj = vi.spyOn(Date, "now").mockReturnValue(t0);
    h.conoce = { cupon: false, venta: false };
    await expect(m.conoceLoComprado()).resolves.toEqual({ cupon: false, venta: false });
    await expect(m.conoceLoComprado()).resolves.toEqual({ cupon: false, venta: false });
    expect(h.preguntas).toBe(1);
    expect(sessionStorage.length).toBe(0);
    // El portero se desplegó o salió de la pausa: pasados los 2 minutos ya se nota.
    h.conoce = { cupon: true, venta: true };
    reloj.mockReturnValue(t0 + m.SIN_SABER_MS);
    await expect(m.conoceLoComprado()).resolves.toEqual({ cupon: true, venta: true });
    expect(h.preguntas).toBe(2);
    // Y una página nueva de la misma pestaña, recién recargada después de un no, pregunta otra vez.
    sessionStorage.clear();
    m.olvidarLoSabido();
    h.conoce = { cupon: false, venta: false };
    await m.conoceLoComprado();
    m.olvidarLoSabido();
    h.conoce = { cupon: true, venta: false };
    await expect(m.conoceLoComprado()).resolves.toEqual({ cupon: true, venta: false });
    expect(h.preguntas).toBe(4);
  });

  it("con lo que se supo en la página hace menos de 2 minutos, abrir no espera al portero: lo usa y pregunta de fondo", async () => {
    vi.useFakeTimers();
    const t0 = 1_800_000_000_000;
    vi.setSystemTime(t0);
    h.conoce = { cupon: true, venta: false };
    await m.conoceLoComprado();
    // Sin lo recordado en la pestaña (el navegador no la deja usar, por ejemplo).
    sessionStorage.clear();
    vi.setSystemTime(t0 + m.SIN_SABER_MS - 1);
    h.conoce = new Promise<Atiende>(() => undefined);
    let abierta: unknown = "esperando";
    void m.loCompradoConLaLlave().then((r) => (abierta = r));
    await vi.advanceTimersByTimeAsync(0);
    expect((abierta as { ofrece?: unknown } | null)?.ofrece).toEqual({ cupon: true, venta: false });
    expect(h.preguntas).toBe(2);
  });

  it("con lo que se supo hace más de 2 minutos, abrir espera la pregunta nueva como la primera vez: la primera pulsación ya ve el cambio", async () => {
    vi.useFakeTimers();
    const t0 = 1_800_000_000_000;
    vi.setSystemTime(t0);
    // El portero estaba en pausa: no atendía nada.
    h.conoce = { cupon: false, venta: false };
    await m.conoceLoComprado();
    vi.setSystemTime(t0 + m.SIN_SABER_MS + 1);
    // Salió de la pausa, y contesta en un rato.
    h.conoce = new Promise<Atiende>((r) => setTimeout(() => r({ cupon: true, venta: true }), 200));
    let abierta: unknown = "esperando";
    void m.loCompradoConLaLlave().then((r) => (abierta = r));
    await vi.advanceTimersByTimeAsync(0);
    expect(abierta).toBe("esperando");
    await vi.advanceTimersByTimeAsync(200);
    expect((abierta as { ofrece?: unknown } | null)?.ofrece).toEqual({ cupon: true, venta: true });
    // Lo que atendía hace 11 minutos tampoco se usa si el portero no contesta: abre como antes.
    sessionStorage.clear();
    vi.setSystemTime(t0 + 11 * 60_000);
    h.conoce = new Promise<Atiende>(() => undefined);
    abierta = "esperando";
    void m.loCompradoConLaLlave().then((r) => (abierta = r));
    await vi.advanceTimersByTimeAsync(m.ESPERA_AL_ABRIR_MS - 1);
    expect(abierta).toBe("esperando");
    await vi.advanceTimersByTimeAsync(1);
    expect(abierta).toBeNull();
  });

  it("después de una pregunta sin respuesta, lo que se supo hace rato no vale como respuesta", async () => {
    const t0 = 1_800_000_000_000;
    const reloj = vi.spyOn(Date, "now").mockReturnValue(t0);
    h.conoce = { cupon: true, venta: true };
    await m.conoceLoComprado();
    sessionStorage.clear();
    reloj.mockReturnValue(t0 + 11 * 60_000);
    h.conoce = "no-se-sabe";
    await expect(m.loQueAtiendeYa()).resolves.toBeNull();
    await expect(m.loQueAtiendeYa()).resolves.toBeNull();
  });

  it("adelantar la pregunta es solo de la red principal: en la de prueba no pregunta nada", async () => {
    m.adelantarLoComprado();
    await new Promise((r) => setTimeout(r, 0));
    expect(h.preguntas).toBe(0);
  });

  it("sin nada atendido no hay cupón ni compra con la llave; con algo, van con la sesión de quien está adentro y dicen qué se atiende", async () => {
    h.conoce = { cupon: false, venta: false };
    await expect(m.loCompradoConLaLlave()).resolves.toBeNull();
    sessionStorage.clear();
    m.olvidarLoSabido();
    h.conoce = { cupon: true, venta: false };
    const llave = await m.loCompradoConLaLlave();
    expect(llave?.ofrece).toEqual({ cupon: true, venta: false });
    const o = h.sesiones[0] as { sesion: () => Promise<string | null> };
    await expect(o.sesion()).resolves.toBe("tk1.x.y");
  });
});

describe("la ventana del cupón con la llave", () => {
  const ventana = () => document.querySelector<HTMLElement>(".cupon-llave");
  const campo = () => document.querySelector<HTMLInputElement>("#cupon-llave") as HTMLInputElement;
  const boton = () => document.querySelector<HTMLButtonElement>(".cupon-llave .dlg-main") as HTMLButtonElement;
  const estado = () => document.querySelector<HTMLElement>(".cupon-llave .dlg-estado")?.textContent ?? "";
  const escribir = (v: string) => {
    campo().value = v;
    campo().dispatchEvent(new Event("input"));
  };

  it("un campo, Usar un cupón, y al sumar dice cuántos y Seguir cierra con sí", async () => {
    const canjear = vi.fn(async () => ({ ok: true as const, datos: { ok: true as const, repetido: false, sorteosSumados: 3, sorteos: { quedan: 3, proximoVence: null }, sigue: "lista" as const } }));
    const abierta = m.abrirCuponConLaLlave({ canjear });
    expect(ventana()?.querySelector(".dlg-h")?.textContent).toBe("Tengo un cupón");
    expect(boton().textContent).toBe("Usar un cupón");
    expect(boton().disabled).toBe(true);
    escribir("abcd-efgh-jk");
    expect(boton().disabled).toBe(true);
    escribir("abcd-efgh-jkmn");
    expect(boton().disabled).toBe(false);
    boton().click();
    await vi.waitFor(() => expect(estado()).toBe("Tu cupón trae 3 sorteos oficiales."));
    expect(canjear).toHaveBeenCalledWith("ABCDEFGHJKMN");
    expect(boton().textContent).toBe("Seguir");
    expect(campo().disabled).toBe(true);
    boton().click();
    await expect(abierta).resolves.toBe(true);
    expect(ventana()).toBeNull();
  });

  it("si el cupón no sirve lo dice con el texto de siempre, se puede corregir, y cerrar sin sumar es no", async () => {
    const canjear = vi.fn(async () => ({ ok: false as const, clave: "altaErrNoExiste", vars: {}, motivo: "cupon-no-existe", estado: 404 }));
    const abierta = m.abrirCuponConLaLlave({ canjear });
    escribir("ABCDEFGHJKMN");
    boton().click();
    await vi.waitFor(() => expect(estado()).toBe("Ese cupón no existe, revisá las letras y probá de nuevo."));
    expect(campo().getAttribute("aria-invalid")).toBe("true");
    expect(boton().disabled).toBe(false);
    escribir("ABCDEFGHJKMP");
    expect(estado()).toBe("");
    document.querySelector<HTMLButtonElement>('.cupon-llave [data-dlg="x"]')?.click();
    await expect(abierta).resolves.toBe(false);
  });

  it("si se cierra con el canje en camino, espera el canje: si sumó dice sí, y el cupón del enlace se olvida igual", async () => {
    guardarCupon("ABCD-EFGH-JKMN");
    type Canje = Awaited<ReturnType<Parameters<typeof m.abrirCuponConLaLlave>[0]["canjear"]>>;
    let terminar: (r: Canje) => void = () => undefined;
    const canjear = vi.fn(() => new Promise<Canje>((r) => (terminar = r)));
    let dijo: boolean | "esperando" = "esperando";
    void m.abrirCuponConLaLlave({ canjear }).then((r) => (dijo = r));
    boton().click();
    await vi.waitFor(() => expect(canjear).toHaveBeenCalled());
    document.querySelector<HTMLButtonElement>('.cupon-llave [data-dlg="x"]')?.click();
    expect(ventana()).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    expect(dijo).toBe("esperando");
    terminar({ ok: true, datos: { ok: true, repetido: false, sorteosSumados: 3, sorteos: { quedan: 3, proximoVence: null }, sigue: "lista" } });
    await vi.waitFor(() => expect(dijo).toBe(true));
    const { cuponGuardado } = await import("../stellar/cupon-guardado");
    expect(cuponGuardado()).toBeNull();
  });

  it("si se cierra con el canje en camino y el canje no sirve, dice no", async () => {
    type Canje = Awaited<ReturnType<Parameters<typeof m.abrirCuponConLaLlave>[0]["canjear"]>>;
    let terminar: (r: Canje) => void = () => undefined;
    const canjear = vi.fn(() => new Promise<Canje>((r) => (terminar = r)));
    let dijo: boolean | "esperando" = "esperando";
    void m.abrirCuponConLaLlave({ canjear }).then((r) => (dijo = r));
    escribir("ABCDEFGHJKMN");
    boton().click();
    await vi.waitFor(() => expect(canjear).toHaveBeenCalled());
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    document.querySelector<HTMLButtonElement>('.cupon-llave [data-dlg="x"]')?.click();
    expect(ventana()).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    expect(dijo).toBe("esperando");
    terminar({ ok: false, clave: "altaErrNoExiste", vars: {}, motivo: "cupon-no-existe", estado: 404 });
    await vi.waitFor(() => expect(dijo).toBe(false));
  });

  it("el cupón que trajo el enlace ya está escrito, y al usarlo se olvida", async () => {
    guardarCupon("ABCD-EFGH-JKMN");
    const canjear = vi.fn(async () => ({ ok: true as const, datos: { ok: true as const, repetido: true, sorteosSumados: 0, sorteos: { quedan: 3, proximoVence: null }, sigue: "lista" as const } }));
    const abierta = m.abrirCuponConLaLlave({ canjear });
    expect(campo().value).toBe("ABCDEFGHJKMN");
    boton().click();
    // El mismo cupón otra vez: sus sorteos ya están en la cuenta.
    await vi.waitFor(() => expect(estado()).toBe("Ya usaste un cupón de este evento, y sus sorteos están en esta cuenta."));
    const { cuponGuardado } = await import("../stellar/cupon-guardado");
    expect(cuponGuardado()).toBeNull();
    boton().click();
    await expect(abierta).resolves.toBe(true);
  });
});
