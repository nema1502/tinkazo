// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ParaLaQuePaga } from "./cuenta-que-paga";

/**
 * El panel de ganadores en el resultado con la sesión del ingreso propio (#557): esa sesión no tiene una cuenta que pague, así que no
 * ofrece Pagar premio como si la tuviera (caería a firmar afuera, sin cuenta). Dice cómo seguir, con un botón que abre la cuenta del
 * proveedor, y reconoce como suyos los pagos de sus cuentas de antes. Sin la sesión propia, como siempre.
 */

const TK = `tk:${"a".repeat(64)}`;
const G_DE_ANTES = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const GANADORA = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";

const h = vi.hoisted(() => ({
  sesion: null as null | { address: string; label: string },
  montado: null as null | { pagadoras: Set<string>; pagar?: unknown },
  pagarPremioEn: vi.fn(() => () => undefined),
  entrar: vi.fn(async () => undefined),
}));

vi.mock("./wallet-ui", () => ({ currentSession: () => h.sesion, entrar: h.entrar }));
vi.mock("./pagar-premio", () => ({ pagarPremioEn: h.pagarPremioEn }));
vi.mock("./panel-ganadores", () => ({
  hayCuentas: () => true,
  montarGanadores: (caja: HTMLElement, o: { pagadoras: Set<string>; pagar?: unknown }) => {
    h.montado = o;
    caja.replaceChildren(document.createElement("ul"));
  },
}));

const rondaDeAhora = (): number => Math.floor((Date.now() / 1000 - 1_692_803_367) / 3) + 1;

/** El estado de la página del módulo de esta prueba (se reinician los módulos en cada una). */
let app: typeof import("../state").app;

beforeEach(async () => {
  vi.resetModules();
  app = (await import("../state")).app;
  (await import("../i18n")).setLang("es");
  document.body.innerHTML = '<div id="winner-box"><section class="pagos" id="pagos-box" style="display:none"></section></div>';
  vi.stubEnv("VITE_PAGOS", "1");
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  h.sesion = { address: TK, label: "Tinkazo" };
  h.montado = null;
  h.pagarPremioEn.mockReset();
  h.pagarPremioEn.mockImplementation(() => () => undefined);
  app.frozen = { names: [GANADORA], listHash: "ab".repeat(32), ts: 1_793_000_000, at: "", prize: "50 USDC", round: 100, raffleId: 777n } as NonNullable<typeof app.frozen>;
  app.drawn = { beacon: { round: rondaDeAhora(), randomness: "cd".repeat(32), signature: "ef".repeat(48) }, winners: [0] };
  (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G_DE_ANTES], marcas: [] });
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  app.frozen = null;
  app.drawn = null;
  (await import("../ingreso/las-de-antes")).olvidarLoDeAntes();
});

describe("pagar un premio con la sesión del ingreso propio", () => {
  it("no ofrece Pagar premio sin una cuenta que pague: dice cómo seguir, con un botón", async () => {
    const tecla = await import("../ingreso/tecla");
    const abrir = vi.fn();
    tecla.ponerAcciones({ "abrir-proveedor": abrir });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    expect(h.montado).not.toBeNull();
    expect(h.montado?.pagar).toBeUndefined();
    expect(h.pagarPremioEn).not.toHaveBeenCalled();
    const aviso = document.querySelector('[data-pagos="sesion-propia"]');
    expect(aviso?.textContent).toContain("El premio se paga desde tu cuenta de Google.");
    const boton = aviso?.querySelector("button");
    expect(boton?.textContent).toBe("Elegir mi cuenta de Google");
    boton?.click();
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("los pagos hechos con su cuenta de antes cuentan como suyos", async () => {
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    expect([...(h.montado?.pagadoras ?? [])]).toContain(G_DE_ANTES);
    expect([...(h.montado?.pagadoras ?? [])]).not.toContain(TK);
  });

  it("cuando entra la cuenta que paga, el panel se vuelve a pintar con Pagar premio, sin recargar", async () => {
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    expect(h.montado?.pagar).toBeUndefined();
    h.sesion = { address: G_DE_ANTES, label: "Google" };
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: G_DE_ANTES }));
    expect(h.montado?.pagar).toBeTypeOf("function");
    expect(document.querySelector('[data-pagos="sesion-propia"]')).toBeNull();
  });

  it("con la cuenta del proveedor, Pagar premio como siempre", async () => {
    h.sesion = { address: G_DE_ANTES, label: "Google" };
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    expect(h.montado?.pagar).toBeTypeOf("function");
    expect(document.querySelector('[data-pagos="sesion-propia"]')).toBeNull();
  });
});

describe("con la cuenta de quien ya salió en otra pestaña (#718)", () => {
  it("el panel muestra el estado, sin Pagar premio, y sus pagos siguen contando", async () => {
    const tapada = await import("./cuenta-tapada");
    tapada.mirarSiLaCuentaYaSalio(() => true);
    h.sesion = { address: G_DE_ANTES, label: "Google" };
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    expect(h.montado).not.toBeNull();
    expect(h.montado?.pagar).toBeUndefined();
    expect(h.pagarPremioEn).not.toHaveBeenCalled();
    expect([...(h.montado?.pagadoras ?? [])]).toContain(G_DE_ANTES);
  });

  it("dice cómo seguir con un botón, y al entrar de nuevo el panel vuelve con Pagar premio, sin recargar", async () => {
    const tapada = await import("./cuenta-tapada");
    const alTocar = vi.fn();
    let salio = true;
    tapada.mirarSiLaCuentaYaSalio(() => salio);
    tapada.alTocarLaCuentaQueSalio(alTocar);
    h.entrar.mockClear();
    h.sesion = { address: G_DE_ANTES, label: "Google" };
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const linea = (): HTMLElement | null => document.querySelector('[data-pagos="cuenta-cerrada"]');
    expect(linea()?.textContent).toContain("El premio se paga desde tu cuenta de Google.");
    const boton = linea()?.querySelector("button");
    expect(boton?.textContent).toBe("Elegir mi cuenta de Google");
    // La página todavía conserva la cuenta que salió: el toque contesta qué hacer, sin abrir nada con ella.
    boton?.click();
    expect(alTocar).toHaveBeenCalledTimes(1);
    expect(h.entrar).not.toHaveBeenCalled();
    // La página la suelta: la línea sigue, en el idioma de ahora, y el botón abre la entrada.
    salio = false;
    h.sesion = null;
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: null }));
    (await import("../i18n")).setLang("en");
    expect(linea()?.textContent).toContain("The prize is paid from your Google account.");
    linea()?.querySelector("button")?.click();
    expect(h.entrar).toHaveBeenCalledWith({ soloGoogle: true });
    expect(h.montado?.pagar).toBeUndefined();
    // Entra de nuevo, con el mismo resultado en la página.
    h.sesion = { address: G_DE_ANTES, label: "Google" };
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: G_DE_ANTES }));
    expect(h.montado?.pagar).toBeTypeOf("function");
    expect(linea()).toBeNull();
    expect(h.pagarPremioEn).toHaveBeenCalledTimes(1);
    // Y otro cambio de cuenta ya no lo vuelve a pintar: no quedó nada esperando.
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: G_DE_ANTES }));
    expect(h.pagarPremioEn).toHaveBeenCalledTimes(1);
  });

  it("si alguien entra con otro sorteo en la página, el panel de antes no vuelve", async () => {
    (await import("./cuenta-tapada")).mirarSiLaCuentaYaSalio(() => h.sesion?.label === "Google");
    h.sesion = { address: G_DE_ANTES, label: "Google" };
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    h.montado = null;
    app.drawn = null;
    h.sesion = { address: GANADORA, label: "Varial" };
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: GANADORA }));
    expect(h.montado).toBeNull();
  });
});

describe("con la cuenta de Google del proveedor guardada en el navegador, Pagar premio sin otra vuelta", () => {
  /** La fila de la ganadora, como la arma el panel. */
  const fila = { puesto: 0, cuenta: GANADORA, nombre: "GAAZ…CWN7", nota: "tinkazo 777" };
  type Manejador = (f: typeof fila, caja: HTMLElement, alTerminar: () => void, alCambiar: () => void) => void;
  /** El pago de verdad, de mentira: abre su formulario en la caja de la fila. */
  const abreElPago = () => {
    const real = vi.fn();
    real.mockImplementation((_f: unknown, caja: HTMLElement) => caja.replaceChildren(document.createElement("form")));
    return real;
  };

  it("cada fila trae Pagar premio: el toque retoma la cuenta sin ventana y abre el pago ahí mismo", async () => {
    const real = vi.fn();
    h.pagarPremioEn.mockImplementation(() => real);
    const retomar = vi.fn(async (esSuya: (g: string) => boolean) => {
      // Al retomarla, la página avisa que cambió la sesión: el panel no se vuelve a armar encima del pago que se abre.
      h.sesion = { address: G_DE_ANTES, label: "Google" };
      document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: G_DE_ANTES }));
      return esSuya(G_DE_ANTES) ? G_DE_ANTES : null;
    });
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const montado = h.montado;
    expect(montado?.pagar).toBeTypeOf("function");
    expect(document.querySelector('[data-pagos="sesion-propia"]')).toBeNull();
    const caja = document.createElement("div");
    (montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
    await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(1));
    expect(retomar).toHaveBeenCalledTimes(1);
    expect(real.mock.calls[0]?.[0]).toBe(fila);
    expect(real.mock.calls[0]?.[1]).toBe(caja);
    expect(h.montado).toBe(montado);
    expect([...(montado?.pagadoras ?? [])]).toContain(G_DE_ANTES);
    // El toque siguiente ya va directo al pago, sin retomar otra vez.
    (montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
    expect(real).toHaveBeenCalledTimes(2);
    expect(retomar).toHaveBeenCalledTimes(1);
  });

  it("solo se retoma una cuenta de antes de quien está adentro: con otra, la fila dice cómo seguir, con su botón", async () => {
    const otra = "GCFXHS4GXL6BVUCXBWXGTITROWLVYXQKQLF4YH5O5JT3YZXCYPAFBJZB";
    const retomar = vi.fn(async (esSuya: (g: string) => boolean) => (esSuya(otra) ? otra : null));
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
    const tecla = await import("../ingreso/tecla");
    const abrir = vi.fn();
    tecla.ponerAcciones({ "abrir-proveedor": abrir });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const caja = document.createElement("div");
    (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
    await vi.waitFor(() => expect(caja.querySelector("button")).not.toBeNull());
    expect(h.pagarPremioEn).not.toHaveBeenCalled();
    expect(caja.textContent).toContain("El premio se paga desde tu cuenta de Google.");
    caja.querySelector("button")?.click();
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("mientras se retoma, la fila lo dice y otro toque no retoma dos veces", async () => {
    let soltar: (g: string | null) => void = () => undefined;
    const retomar = vi.fn(() => new Promise<string | null>((r) => (soltar = r)));
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const caja = document.createElement("div");
    (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
    expect(caja.textContent).toContain("Un momento");
    expect(caja.querySelector('[role="status"]')).not.toBeNull();
    (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
    expect(retomar).toHaveBeenCalledTimes(1);
    soltar(null);
    await vi.waitFor(() => expect(caja.querySelector("button")).not.toBeNull());
  });

  it("pagado el premio, la página vuelve sola a la sesión propia, con el panel y el pago a la vista (#647)", async () => {
    let terminar: (() => void) | null = null;
    const real = vi.fn();
    real.mockImplementation((_f: unknown, caja: HTMLElement, alTerminar: () => void) => {
      const form = document.createElement("form");
      form.textContent = "Pagado";
      caja.replaceChildren(form);
      terminar = alTerminar;
    });
    h.pagarPremioEn.mockImplementation(() => real);
    const volver = vi.fn();
    const retomar = vi.fn(async () => {
      h.sesion = { address: G_DE_ANTES, label: "Google" };
      return G_DE_ANTES;
    });
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar, volver });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const montado = h.montado;
    const caja = document.createElement("div");
    const alTerminar = vi.fn();
    (montado?.pagar as Manejador)(fila, caja, alTerminar, () => undefined);
    await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(1));
    // Con el pago abierto sigue la cuenta que paga.
    expect(volver).not.toHaveBeenCalled();
    (terminar as unknown as () => void)();
    expect(alTerminar).toHaveBeenCalledTimes(1);
    expect(volver).toHaveBeenCalledTimes(1);
    // Lo que estaba viendo sigue ahí: el mismo panel, y el pago hecho en su fila.
    expect(h.montado).toBe(montado);
    expect(caja.textContent).toBe("Pagado");
  });

  it("cerrado el pago sin pagar, la página también vuelve sola a la sesión propia (#647)", async () => {
    const real = abreElPago();
    h.pagarPremioEn.mockImplementation(() => real);
    const volver = vi.fn();
    const retomar = vi.fn(async () => {
      h.sesion = { address: G_DE_ANTES, label: "Google" };
      return G_DE_ANTES;
    });
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar, volver });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const caja = document.createElement("div");
    (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
    await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(1));
    expect(volver).not.toHaveBeenCalled();
    // Cancelar deja la fila vacía.
    caja.replaceChildren();
    await vi.waitFor(() => expect(volver).toHaveBeenCalledTimes(1));
  });

  /** La cuenta que paga, retomada al primer toque: la sesión de la página pasa a ser la del proveedor. */
  const retomaQueLlega = () =>
    vi.fn(async () => {
      h.sesion = { address: G_DE_ANTES, label: "Google" };
      return G_DE_ANTES;
    });

  it("un pago en duda no suelta la cuenta que paga: con el formulario abierto, ni cuando la red dice que no está (#647)", async () => {
    let uso = false;
    let terminar: () => void = () => undefined;
    let cambiar: () => void = () => undefined;
    const real = Object.assign(vi.fn(), { enUso: () => uso });
    real.mockImplementation((_f: unknown, caja: HTMLElement, alTerminar: () => void, alCambiar: () => void) => {
      caja.replaceChildren(document.createElement("form"));
      terminar = alTerminar;
      cambiar = alCambiar;
    });
    h.pagarPremioEn.mockImplementation(() => real);
    const volver = vi.fn();
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar: retomaQueLlega(), volver });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const caja = document.createElement("div");
    const alTerminar = vi.fn();
    const alCambiar = vi.fn();
    (h.montado?.pagar as Manejador)(fila, caja, alTerminar, alCambiar);
    await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(1));
    // Sin respuesta de la red: el pago queda en duda, y el formulario puede volver a ofrecer Pagar con esa misma cuenta.
    uso = true;
    terminar();
    expect(alTerminar).toHaveBeenCalledTimes(1);
    expect(volver).not.toHaveBeenCalled();
    // La red dice que no está: Pagar vuelve en el mismo formulario, que sigue abierto.
    uso = false;
    cambiar();
    expect(alCambiar).toHaveBeenCalledTimes(1);
    expect(volver).not.toHaveBeenCalled();
    // Cerrado el formulario, ahora sí.
    caja.replaceChildren();
    await vi.waitFor(() => expect(volver).toHaveBeenCalledTimes(1));
  });

  it("cerrar el formulario con el pago en camino no suelta la cuenta: la suelta cuando el pago termina (#647)", async () => {
    let uso = false;
    let cambiar: () => void = () => undefined;
    const real = Object.assign(vi.fn(), { enUso: () => uso });
    real.mockImplementation((_f: unknown, caja: HTMLElement, _t: () => void, alCambiar: () => void) => {
      caja.replaceChildren(document.createElement("form"));
      cambiar = alCambiar;
    });
    h.pagarPremioEn.mockImplementation(() => real);
    const volver = vi.fn();
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar: retomaQueLlega(), volver });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const caja = document.createElement("div");
    (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
    await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(1));
    uso = true;
    // Cancelar o Escape mientras se manda.
    caja.replaceChildren();
    await new Promise((r) => setTimeout(r, 0));
    expect(volver).not.toHaveBeenCalled();
    // El pago termina, con el formulario cerrado: el formulario lo avisa.
    uso = false;
    cambiar();
    expect(volver).toHaveBeenCalledTimes(1);
  });

  it("al pasar al premio siguiente, con el pago abierto, la página vuelve a la sesión propia (#647)", async () => {
    const real = abreElPago();
    h.pagarPremioEn.mockImplementation(() => real);
    const volver = vi.fn();
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar: retomaQueLlega(), volver });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const fila0 = document.createElement("div");
    document.querySelector("#pagos-box ul")?.append(fila0);
    (h.montado?.pagar as Manejador)(fila, fila0, () => undefined, () => undefined);
    await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(1));
    expect(volver).not.toHaveBeenCalled();
    // Lo que hace el premio siguiente (`newDraw` en draw.ts): vacía la caja del panel. Las filas salen sin cambiar por dentro.
    (document.getElementById("pagos-box") as HTMLElement).replaceChildren();
    await vi.waitFor(() => expect(volver).toHaveBeenCalledTimes(1));
    // Lo que llegue después de ese panel ya no toca nada.
    fila0.replaceChildren();
    await new Promise((r) => setTimeout(r, 0));
    expect(volver).toHaveBeenCalledTimes(1);
  });

  it("si en la página entra la sesión propia de otra persona, el panel se vuelve a pintar para ella (#647)", async () => {
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar: retomaQueLlega() });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const antes = h.montado;
    expect([...(antes?.pagadoras ?? [])]).toContain(G_DE_ANTES);
    h.sesion = { address: `tk:${"b".repeat(64)}`, label: "Tinkazo" };
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: h.sesion.address }));
    expect(h.montado).not.toBe(antes);
    // Las cuentas de antes de quien estaba no son de ella: ni cuentan como suyas ni se ofrece pagar con ellas.
    expect([...(h.montado?.pagadoras ?? [])]).not.toContain(G_DE_ANTES);
    expect(h.montado?.pagar).toBeUndefined();
  });

  it("Pagar premio en otra fila mientras se retoma dice Un momento y, cuando vuelve la cuenta, abre su pago (#647)", async () => {
    const real = abreElPago();
    h.pagarPremioEn.mockImplementation(() => real);
    let soltar: (g: string | null) => void = () => undefined;
    const retomar = vi.fn(
      () =>
        new Promise<string | null>((r) => {
          soltar = (g) => {
            h.sesion = { address: G_DE_ANTES, label: "Google" };
            r(g);
          };
        }),
    );
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const primera = document.createElement("div");
    const segunda = document.createElement("div");
    const otra = { ...fila, puesto: 1 };
    (h.montado?.pagar as Manejador)(fila, primera, () => undefined, () => undefined);
    (h.montado?.pagar as Manejador)(otra, segunda, () => undefined, () => undefined);
    // La otra fila no queda muda: dice que espera.
    expect(segunda.textContent).toContain("Un momento");
    expect(segunda.querySelector('[role="status"]')).not.toBeNull();
    expect(retomar).toHaveBeenCalledTimes(1);
    soltar(G_DE_ANTES);
    await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(2));
    expect(retomar).toHaveBeenCalledTimes(1);
    expect(real.mock.calls.map((c) => c[1])).toEqual([primera, segunda]);
    expect(real.mock.calls[1]?.[0]).toBe(otra);
  });

  describe("si la cuenta que paga tarda", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("la fila no se queda en Un momento: pasado el tope dice qué pasó, con Probar de nuevo y Elegir mi cuenta de Google (#647)", async () => {
      const real = abreElPago();
      h.pagarPremioEn.mockImplementation(() => real);
      let soltar: (g: string | null) => void = () => undefined;
      const retomar = vi.fn(
        () =>
          new Promise<string | null>((r) => {
            soltar = (g) => {
              h.sesion = { address: G_DE_ANTES, label: "Google" };
              r(g);
            };
          }),
      );
      (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
      const tecla = await import("../ingreso/tecla");
      const abrir = vi.fn();
      tecla.ponerAcciones({ "abrir-proveedor": abrir });
      const { mostrarPagosDelResultado, TOPE_DE_LA_QUE_PAGA_MS } = await import("./pagos-resultado");
      mostrarPagosDelResultado();
      const caja = document.createElement("div");
      (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
      expect(caja.textContent).toContain("Un momento");
      await vi.advanceTimersByTimeAsync(TOPE_DE_LA_QUE_PAGA_MS - 1);
      expect(caja.textContent).toContain("Un momento");
      await vi.advanceTimersByTimeAsync(1);
      await vi.waitFor(() => expect(caja.textContent).toContain("Tu cuenta de Google tarda en abrir."));
      expect(caja.querySelector('[role="status"]')).not.toBeNull();
      const botones = [...caja.querySelectorAll("button")];
      expect(botones.map((b) => b.textContent)).toEqual(["Probar de nuevo", "Elegir mi cuenta de Google"]);
      botones[1]?.click();
      expect(abrir).toHaveBeenCalledTimes(1);
      // Probar de nuevo espera la misma retoma, sin empezar otra, y abre el pago cuando vuelve la cuenta.
      botones[0]?.click();
      expect(caja.textContent).toContain("Un momento");
      expect(retomar).toHaveBeenCalledTimes(1);
      soltar(G_DE_ANTES);
      await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(1));
      expect(real.mock.calls[0]?.[1]).toBe(caja);
    });

    it("si la cuenta vuelve pasado el tope con el aviso a la vista, la fila abre su pago sin otro toque y el panel queda como está (#647)", async () => {
      const real = abreElPago();
      h.pagarPremioEn.mockImplementation(() => real);
      let soltar: (g: string | null) => void = () => undefined;
      const retomar = vi.fn(
        () =>
          new Promise<string | null>((r) => {
            soltar = (g) => {
              // La página pone la cuenta retomada y lo avisa, antes de devolverla.
              h.sesion = { address: G_DE_ANTES, label: "Google" };
              document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: G_DE_ANTES }));
              r(g);
            };
          }),
      );
      const volver = vi.fn();
      (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar, volver, esLaRetomada: (g) => g === G_DE_ANTES && h.sesion?.address === g });
      const { mostrarPagosDelResultado, TOPE_DE_LA_QUE_PAGA_MS } = await import("./pagos-resultado");
      mostrarPagosDelResultado();
      const montado = h.montado;
      const caja = document.createElement("div");
      (montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
      await vi.advanceTimersByTimeAsync(TOPE_DE_LA_QUE_PAGA_MS);
      await vi.waitFor(() => expect(caja.textContent).toContain("Tu cuenta de Google tarda en abrir."));
      // Con la red lenta, la cuenta llega después del tope.
      soltar(G_DE_ANTES);
      await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(1));
      expect(real.mock.calls[0]?.[0]).toBe(fila);
      expect(real.mock.calls[0]?.[1]).toBe(caja);
      expect(h.montado).toBe(montado);
      expect(volver).not.toHaveBeenCalled();
      expect(retomar).toHaveBeenCalledTimes(1);
    });

    it("si la cuenta vuelve cuando ninguna fila la espera, nadie paga con ella y la página vuelve sola a la sesión propia (#647)", async () => {
      let soltar: (g: string | null) => void = () => undefined;
      const retomar = vi.fn(
        () =>
          new Promise<string | null>((r) => {
            soltar = (g) => {
              h.sesion = { address: G_DE_ANTES, label: "Google" };
              r(g);
            };
          }),
      );
      const volver = vi.fn();
      (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar, volver });
      const { mostrarPagosDelResultado, TOPE_DE_LA_QUE_PAGA_MS } = await import("./pagos-resultado");
      mostrarPagosDelResultado();
      const caja = document.createElement("div");
      (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
      await vi.advanceTimersByTimeAsync(TOPE_DE_LA_QUE_PAGA_MS);
      await vi.waitFor(() => expect(caja.textContent).toContain("Tu cuenta de Google tarda en abrir."));
      // La persona cerró la fila con otro toque en Pagar premio.
      (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
      expect(caja.firstElementChild).toBeNull();
      soltar(G_DE_ANTES);
      await vi.waitFor(() => expect(volver).toHaveBeenCalledTimes(1));
      expect(h.pagarPremioEn).not.toHaveBeenCalled();
      expect(caja.firstElementChild).toBeNull();
    });

    it("la retoma sabe si alguna fila todavía la espera: pasado el tope, con la fila cerrada, la cuenta que llega no se pone (#647)", async () => {
      const visto: { para?: ParaLaQuePaga } = {};
      const retomar = vi.fn((_e: (g: string) => boolean, p?: ParaLaQuePaga) => {
        if (p) visto.para = p;
        return new Promise<string | null>(() => undefined);
      });
      (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
      const { mostrarPagosDelResultado, TOPE_DE_LA_QUE_PAGA_MS } = await import("./pagos-resultado");
      mostrarPagosDelResultado();
      const caja = document.createElement("div");
      (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
      expect(visto.para?.sigue()).toBe(true);
      expect(visto.para?.esElResultado()).toBe(true);
      await vi.advanceTimersByTimeAsync(TOPE_DE_LA_QUE_PAGA_MS);
      await vi.waitFor(() => expect(caja.textContent).toContain("Tu cuenta de Google tarda en abrir."));
      // Con el aviso a la vista, la fila todavía la espera.
      expect(visto.para?.sigue()).toBe(true);
      // Elegir mi cuenta de Google: la persona sigue por otro lado, y la fila ya no la espera.
      [...caja.querySelectorAll("button")].find((b) => b.textContent === "Elegir mi cuenta de Google")?.click();
      expect(visto.para?.sigue()).toBe(false);
      // Probar de nuevo la vuelve a esperar.
      caja.querySelector("button")?.click();
      expect(visto.para?.sigue()).toBe(true);
      // Con otro sorteo en la página, ya no es el resultado del panel.
      app.drawn = { ...(app.drawn as NonNullable<typeof app.drawn>) };
      expect(visto.para?.sigue()).toBe(false);
      expect(visto.para?.esElResultado()).toBe(false);
    });

    it("pasado el tope, Elegir mi cuenta de Google pinta el panel con Pagar premio cuando entra esa cuenta (#647)", async () => {
      const retomar = vi.fn(() => new Promise<string | null>(() => undefined));
      (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
      const { mostrarPagosDelResultado, TOPE_DE_LA_QUE_PAGA_MS } = await import("./pagos-resultado");
      mostrarPagosDelResultado();
      const montado = h.montado;
      const caja = document.createElement("div");
      (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
      await vi.advanceTimersByTimeAsync(TOPE_DE_LA_QUE_PAGA_MS);
      await vi.waitFor(() => expect(caja.textContent).toContain("Tu cuenta de Google tarda en abrir."));
      // La persona eligió su cuenta de Google y entró.
      h.sesion = { address: G_DE_ANTES, label: "Google" };
      document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: G_DE_ANTES }));
      expect(h.montado).not.toBe(montado);
      expect(h.montado?.pagar).toBeTypeOf("function");
    });

    it("al cambiar de idioma, Un momento y el aviso de la cuenta que tarda, con sus botones, se vuelven a escribir (#647)", async () => {
      const retomar = vi.fn(() => new Promise<string | null>(() => undefined));
      (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
      const { mostrarPagosDelResultado, TOPE_DE_LA_QUE_PAGA_MS } = await import("./pagos-resultado");
      mostrarPagosDelResultado();
      const i18n = await import("../i18n");
      const caja = document.createElement("div");
      document.body.append(caja);
      (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
      i18n.setLang("en");
      expect(caja.textContent).toBe("One moment...");
      i18n.setLang("es");
      await vi.advanceTimersByTimeAsync(TOPE_DE_LA_QUE_PAGA_MS);
      await vi.waitFor(() => expect(caja.textContent).toContain("Tu cuenta de Google tarda en abrir."));
      i18n.setLang("en");
      expect(caja.textContent).toContain("Your Google account is taking a while to open.");
      expect([...caja.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Try again", "Choose my Google account"]);
      caja.remove();
    });

    it("con otra fila esperando, la fila que tardó también abre su pago cuando llega la cuenta, con una sola retoma (#647)", async () => {
      const real = abreElPago();
      h.pagarPremioEn.mockImplementation(() => real);
      let soltar: (g: string | null) => void = () => undefined;
      const retomar = vi.fn(
        () =>
          new Promise<string | null>((r) => {
            soltar = (g) => {
              h.sesion = { address: G_DE_ANTES, label: "Google" };
              r(g);
            };
          }),
      );
      (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
      const { mostrarPagosDelResultado, TOPE_DE_LA_QUE_PAGA_MS } = await import("./pagos-resultado");
      mostrarPagosDelResultado();
      const primera = document.createElement("div");
      const segunda = document.createElement("div");
      const otra = { ...fila, puesto: 1 };
      (h.montado?.pagar as Manejador)(fila, primera, () => undefined, () => undefined);
      await vi.advanceTimersByTimeAsync(TOPE_DE_LA_QUE_PAGA_MS / 2);
      (h.montado?.pagar as Manejador)(otra, segunda, () => undefined, () => undefined);
      // La primera pasa el tope mientras la segunda todavía espera.
      await vi.advanceTimersByTimeAsync(TOPE_DE_LA_QUE_PAGA_MS / 2);
      await vi.waitFor(() => expect(primera.textContent).toContain("Tu cuenta de Google tarda en abrir."));
      soltar(G_DE_ANTES);
      await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(2));
      expect(real.mock.calls.map((c) => c[1])).toEqual([primera, segunda]);
      expect(real.mock.calls.map((c) => c[0])).toEqual([fila, otra]);
      expect(retomar).toHaveBeenCalledTimes(1);
    });

    it("con la cuenta que paga ya en la página por otra fila, Elegir mi cuenta de Google de la fila que tardó abre su pago (#647)", async () => {
      const real = abreElPago();
      h.pagarPremioEn.mockImplementation(() => real);
      const soltares: ((g: string | null) => void)[] = [];
      const retomar = vi.fn(
        () =>
          new Promise<string | null>((r) => {
            soltares.push((g) => {
              if (g) h.sesion = { address: G_DE_ANTES, label: "Google" };
              r(g);
            });
          }),
      );
      (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
      const tecla = await import("../ingreso/tecla");
      const abrir = vi.fn();
      tecla.ponerAcciones({ "abrir-proveedor": abrir });
      const { mostrarPagosDelResultado, TOPE_DE_LA_QUE_PAGA_MS } = await import("./pagos-resultado");
      mostrarPagosDelResultado();
      const primera = document.createElement("div");
      const segunda = document.createElement("div");
      const otra = { ...fila, puesto: 1 };
      (h.montado?.pagar as Manejador)(fila, primera, () => undefined, () => undefined);
      await vi.advanceTimersByTimeAsync(TOPE_DE_LA_QUE_PAGA_MS);
      await vi.waitFor(() => expect(primera.textContent).toContain("Tu cuenta de Google tarda en abrir."));
      // Esa retoma termina sin cuenta: la primera sigue con su aviso.
      soltares[0]?.(null);
      await vi.advanceTimersByTimeAsync(0);
      expect(primera.textContent).toContain("Tu cuenta de Google tarda en abrir.");
      // La segunda fila la retoma y abre su pago: la cuenta que paga queda en la página.
      (h.montado?.pagar as Manejador)(otra, segunda, () => undefined, () => undefined);
      soltares[1]?.(G_DE_ANTES);
      await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(1));
      expect(real.mock.calls[0]?.[1]).toBe(segunda);
      // En la primera, Elegir mi cuenta de Google no deja el toque mudo: esa cuenta ya está, y abre el pago de la fila.
      const elegir = [...primera.querySelectorAll("button")].find((b) => b.textContent === "Elegir mi cuenta de Google");
      elegir?.click();
      expect(abrir).not.toHaveBeenCalled();
      expect(real).toHaveBeenCalledTimes(2);
      expect(real.mock.calls[1]?.[0]).toBe(fila);
      expect(real.mock.calls[1]?.[1]).toBe(primera);
      expect(retomar).toHaveBeenCalledTimes(2);
    });

    it("después de un premio pagado, en otra fila que tardó, Elegir mi cuenta de Google también pinta el panel con Pagar premio (#647)", async () => {
      let terminar: () => void = () => undefined;
      const real = vi.fn();
      real.mockImplementation((_f: unknown, caja: HTMLElement, alTerminar: () => void) => {
        caja.replaceChildren(document.createElement("form"));
        terminar = alTerminar;
      });
      h.pagarPremioEn.mockImplementation(() => real);
      // La primera retoma llega enseguida. La segunda, después del primer pago, no llega a tiempo.
      const retomar = vi
        .fn<(e: (g: string) => boolean, p?: ParaLaQuePaga) => Promise<string | null>>()
        .mockImplementationOnce(async () => {
          h.sesion = { address: G_DE_ANTES, label: "Google" };
          return G_DE_ANTES;
        })
        .mockImplementation(() => new Promise<string | null>(() => undefined));
      // Pagado, la página vuelve a la sesión propia y lo avisa.
      const volver = vi.fn(() => {
        h.sesion = { address: TK, label: "Tinkazo" };
        document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: TK }));
      });
      (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar, volver });
      const { mostrarPagosDelResultado, TOPE_DE_LA_QUE_PAGA_MS } = await import("./pagos-resultado");
      mostrarPagosDelResultado();
      const montado = h.montado;
      const primera = document.createElement("div");
      const segunda = document.createElement("div");
      (montado?.pagar as Manejador)(fila, primera, () => undefined, () => undefined);
      await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(1));
      terminar();
      expect(volver).toHaveBeenCalledTimes(1);
      expect(h.montado).toBe(montado);
      // La segunda fila: la cuenta tarda.
      (montado?.pagar as Manejador)({ ...fila, puesto: 1 }, segunda, () => undefined, () => undefined);
      await vi.advanceTimersByTimeAsync(TOPE_DE_LA_QUE_PAGA_MS);
      await vi.waitFor(() => expect(segunda.textContent).toContain("Tu cuenta de Google tarda en abrir."));
      // La persona eligió su cuenta de Google y entró: el panel se vuelve a pintar con Pagar premio.
      h.sesion = { address: G_DE_ANTES, label: "Google" };
      document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: G_DE_ANTES }));
      expect(h.montado).not.toBe(montado);
      expect(h.montado?.pagar).toBeTypeOf("function");
    });
  });

  it("sin cuentas de antes no hay cuenta guardada que sea suya: el panel sin Pagar premio, con su línea", async () => {
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [], marcas: [] });
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar: async () => G_DE_ANTES });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    expect(h.montado?.pagar).toBeUndefined();
    expect(document.querySelector('[data-pagos="sesion-propia"]')).not.toBeNull();
  });
});
