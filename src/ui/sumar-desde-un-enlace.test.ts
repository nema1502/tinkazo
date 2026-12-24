// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./wallet-ui", () => ({ currentSession: () => null, estadoDeLaCuenta: () => ({ estado: "fuera" }), pedirEntrar: vi.fn(), trasLaRetoma: async () => undefined }));

import { ETIQUETA_PROPIA, esSesionPropia } from "../ingreso/tecla";
import { CAMBIO_DE_IDEA_MS, ESPERA_MS, ESPERA_SIN_VENTANA_MS, type LoQueAbre, QUIETA_MS, sumarDesdeUnEnlace, TOPE_DE_LO_QUE_SE_OFRECE_MS } from "./sumar-desde-un-enlace";

const DEL_PROVEEDOR = { label: "Google", address: "GAAA" };
const PROPIA = { label: ETIQUETA_PROPIA, address: `tk:${"ab".repeat(32)}` };

let sesion: { label: string; address: string } | null, momento: boolean, ofrecio: boolean, abre: { [K in keyof LoQueAbre]: ReturnType<typeof vi.fn> & LoQueAbre[K] };
const ir = (direccion: string): void => history.replaceState({ de: "antes" }, "", direccion);
const pedir = (): Promise<boolean> => sumarDesdeUnEnlace(() => momento, abre);
const ventana = (): HTMLElement => {
  const v = document.createElement("div");
  v.className = "modal-back";
  document.body.append(v);
  return v;
};
const entra = (quien: typeof DEL_PROVEEDOR): void => {
  sesion = quien;
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: quien.address }));
};
/** Pide y deja pasar el rato que la página tiene que estar sin ventanas. */
const pedirYEsperar = async (): Promise<boolean> => {
  const listo = pedir();
  await vi.advanceTimersByTimeAsync(QUIETA_MS + 1_000);
  return listo;
};
const abiertas = (): number => abre.sumar.mock.calls.length + abre.sumarConLaPropia.mock.calls.length;

beforeEach(() => {
  vi.useFakeTimers();
  sesion = DEL_PROVEEDOR;
  momento = false;
  ofrecio = true;
  abre = {
    enElMomento: vi.fn(() => momento), sinGrabar: vi.fn(() => false), oficial: vi.fn(() => true), sesion: vi.fn(() => sesion), esPropia: vi.fn(() => esSesionPropia(sesion)), trasLaRetoma: vi.fn(async () => undefined), entrar: vi.fn(), entrando: vi.fn(() => false), seOfrecio: vi.fn(() => ofrecio),
    sumar: vi.fn(async () => undefined), sumarConLaPropia: vi.fn(async () => undefined), elegirElModo: vi.fn(async () => undefined), noCargo: vi.fn(),
  } as unknown as typeof abre;
  ir("/?sumar=1&lang=en#sortear");
});
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("Sumar eventos desde la página de precios", () => {
  it("con cuenta abre la ventana de sumar una sola vez, y el pedido sale de la dirección antes de abrirla", async () => {
    abre.sumar.mockImplementation(async () => expect(location.search).toBe("?lang=en"));
    await expect(pedirYEsperar()).resolves.toBe(true);
    expect(location.pathname + location.search + location.hash).toBe("/?lang=en#sortear");
    expect(history.state).toEqual({ de: "antes" });
    await expect(pedir()).resolves.toBe(false);
    expect(abiertas()).toBe(1);
    expect(abre.entrar).not.toHaveBeenCalled();
  });

  it("con la cuenta de Tinkazo abre la suya", async () => {
    sesion = PROPIA;
    await pedirYEsperar();
    expect([abre.sumar.mock.calls.length, abre.sumarConLaPropia.mock.calls.length]).toEqual([0, 1]);
  });

  it("sin el parámetro, o con otro valor, no hace nada", async () => {
    for (const d of ["/#sortear", "/?sumar=0#sortear", "/?sumar=#sortear"]) {
      ir(d);
      await expect(pedir()).resolves.toBe(false);
    }
    expect(abiertas() + abre.entrar.mock.calls.length).toBe(0);
  });

  it("sin cuenta pide entrar, y al entrar la abre sola cuando cerró la ventana de entrar", async () => {
    sesion = null;
    const listo = pedir();
    await vi.advanceTimersByTimeAsync(0);
    expect(abre.entrar).toHaveBeenCalledTimes(1);
    const v = ventana();
    await vi.advanceTimersByTimeAsync(5_000);
    entra(DEL_PROVEEDOR);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(abiertas()).toBe(0);
    v.remove();
    await vi.advanceTimersByTimeAsync(QUIETA_MS + 1_000);
    await expect(listo).resolves.toBe(true);
    expect(abiertas()).toBe(1);
  });

  it("a quien entró por este enlace se le ofrece antes lo que va al entrar: la de sumar no le gana el lugar", async () => {
    sesion = null;
    const listo = pedir();
    await vi.advanceTimersByTimeAsync(0);
    const v = ventana();
    await vi.advanceTimersByTimeAsync(1_000);
    v.remove();
    ofrecio = false;
    entra(PROPIA);
    // El ingreso todavía está leyendo la cuenta: la página está sin ventanas, pero falta ofrecer.
    await vi.advanceTimersByTimeAsync(QUIETA_MS * 4);
    expect(abiertas()).toBe(0);
    const preparar = ventana();
    ofrecio = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(abiertas()).toBe(0);
    preparar.remove();
    // Lo que sigue enseguida a esa ventana también va antes.
    await vi.advanceTimersByTimeAsync(600);
    const otra = ventana();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(abiertas()).toBe(0);
    otra.remove();
    await vi.advanceTimersByTimeAsync(QUIETA_MS + 1_000);
    await expect(listo).resolves.toBe(true);
    expect(abre.sumarConLaPropia).toHaveBeenCalledTimes(1);
  });

  it("si el ingreso no avisa nunca que terminó de ofrecer, la ventana sale igual", async () => {
    sesion = null;
    ofrecio = false;
    const listo = pedir();
    await vi.advanceTimersByTimeAsync(0);
    entra(PROPIA);
    await vi.advanceTimersByTimeAsync(TOPE_DE_LO_QUE_SE_OFRECE_MS - 1_000);
    expect(abiertas()).toBe(0);
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(listo).resolves.toBe(true);
  });

  it("si la página ya abrió la de entrar, no la pide otra vez, y cerrarla sin entrar olvida el pedido", async () => {
    sesion = null;
    const v = ventana();
    v.innerHTML = '<div class="in-ventana"></div>';
    const listo = pedir();
    await vi.advanceTimersByTimeAsync(2_000);
    v.remove();
    await vi.advanceTimersByTimeAsync(CAMBIO_DE_IDEA_MS + 1_000);
    await expect(listo).resolves.toBe(false);
    expect(abre.entrar).not.toHaveBeenCalled();
    expect(abiertas()).toBe(0);
  });

  it("una sesión guardada que está volviendo se espera, sin pedir que entre", async () => {
    sesion = null;
    let volvio = (): void => undefined;
    abre.trasLaRetoma.mockImplementation(() => new Promise<void>((r) => (volvio = r)));
    const listo = pedir();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(abre.entrar).not.toHaveBeenCalled();
    sesion = DEL_PROVEEDOR;
    volvio();
    await vi.advanceTimersByTimeAsync(QUIETA_MS + 1_000);
    await expect(listo).resolves.toBe(true);
    expect(abre.entrar).not.toHaveBeenCalled();
  });

  it("quien cierra la ventana de entrar sin entrar no la ve más tarde, cuando entra para otra cosa", async () => {
    sesion = null;
    const listo = pedir();
    await vi.advanceTimersByTimeAsync(0);
    const v = ventana();
    await vi.advanceTimersByTimeAsync(1_000);
    v.remove();
    await vi.advanceTimersByTimeAsync(CAMBIO_DE_IDEA_MS + 1_000);
    entra(DEL_PROVEEDOR);
    await expect(listo).resolves.toBe(false);
    expect(abiertas()).toBe(0);
  });

  it("si la ventana de entrar cerró porque la cuenta se está abriendo, espera", async () => {
    sesion = null;
    const listo = pedir();
    await vi.advanceTimersByTimeAsync(0);
    const v = ventana();
    await vi.advanceTimersByTimeAsync(1_000);
    abre.entrando.mockReturnValue(true);
    v.remove();
    await vi.advanceTimersByTimeAsync(20_000);
    entra(DEL_PROVEEDOR);
    await vi.advanceTimersByTimeAsync(QUIETA_MS + 1_000);
    await expect(listo).resolves.toBe(true);
  });

  it("con un sorteo en marcha no se abre, ni después", async () => {
    momento = true;
    await expect(pedir()).resolves.toBe(false);
    momento = false;
    await vi.advanceTimersByTimeAsync(ESPERA_MS);
    expect(abiertas() + abre.entrar.mock.calls.length + abre.elegirElModo.mock.calls.length).toBe(0);
    // Y tampoco encima de la espera o del resultado en grande.
    ir("/?sumar=1#sortear");
    document.body.innerHTML = '<div class="espera"></div>';
    await expect(pedir()).resolves.toBe(false);
    expect(abiertas()).toBe(0);
  });

  it("en la demo, el ensayo o el stand no se abre", async () => {
    abre.sinGrabar.mockReturnValue(true);
    await expect(pedir()).resolves.toBe(false);
    expect(location.search).toBe("?lang=en");
    expect(abiertas() + abre.entrar.mock.calls.length).toBe(0);
  });

  it("si el sorteo empieza mientras espera, el pedido se olvida", async () => {
    const v = ventana(), listo = pedir();
    await vi.advanceTimersByTimeAsync(1_000);
    momento = true;
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(listo).resolves.toBe(false);
    momento = false;
    v.remove();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(abiertas()).toBe(0);
  });

  it("si el sorteo empieza o se abre otra ventana mientras baja, lo que se abre lo sabe", async () => {
    let sigue = (): boolean => true;
    abre.sumar.mockImplementation(async (s: () => boolean) => void (sigue = s));
    await pedirYEsperar();
    expect(sigue()).toBe(true);
    momento = true;
    expect(sigue()).toBe(false);
    momento = false;
    ventana();
    expect(sigue()).toBe(false);
  });

  it("con la sesión guardada también espera a que se ofrezca lo que va al abrir la herramienta", async () => {
    sesion = PROPIA;
    ofrecio = false;
    const listo = pedir();
    await vi.advanceTimersByTimeAsync(QUIETA_MS * 3);
    expect(abiertas()).toBe(0);
    const preparar = ventana();
    ofrecio = true;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(abiertas()).toBe(0);
    preparar.remove();
    await vi.advanceTimersByTimeAsync(QUIETA_MS + 1_000);
    await expect(listo).resolves.toBe(true);
    expect(abre.sumarConLaPropia).toHaveBeenCalledTimes(1);
  });

  it("si se abrió otra ventana mientras bajaba, prueba de nuevo cuando esa cierra", async () => {
    let otra: HTMLElement | null = null;
    abre.sumar.mockImplementationOnce(async (sigue: () => boolean) => {
      otra = ventana();
      expect(sigue()).toBe(false);
    });
    const listo = pedir();
    await vi.advanceTimersByTimeAsync(QUIETA_MS + 5_000);
    expect(abre.sumar).toHaveBeenCalledTimes(1);
    (otra as HTMLElement | null)?.remove();
    await vi.advanceTimersByTimeAsync(QUIETA_MS + 1_000);
    await expect(listo).resolves.toBe(true);
    expect(abre.sumar).toHaveBeenCalledTimes(2);
  });

  it("quien cambia la lista ya está armando su sorteo: la ventana no se le abre encima, tampoco al entrar para sellar", async () => {
    document.body.innerHTML = '<textarea id="ta">Ana</textarea>';
    const cuadro = document.getElementById("ta") as HTMLTextAreaElement;
    sesion = null;
    const listo = pedir();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(abre.entrar).toHaveBeenCalledTimes(1);
    cuadro.value = "Ana\nBeto";
    await vi.advanceTimersByTimeAsync(1_000);
    entra(DEL_PROVEEDOR);
    await vi.advanceTimersByTimeAsync(QUIETA_MS + 1_000);
    await expect(listo).resolves.toBe(false);
    expect(abiertas()).toBe(0);
    // Con la cuenta ya adentro es igual, también mientras baja.
    ir("/?sumar=1#sortear");
    abre.sumar.mockImplementation(async (sigue: () => boolean) => {
      cuadro.value = "Ana\nBeto\nNora";
      expect(sigue()).toBe(false);
    });
    await expect(pedirYEsperar()).resolves.toBe(false);
  });

  it("donde entrar es un botón de la página, el pedido vale un par de minutos: enseguida se abre y más tarde no", async () => {
    sesion = null;
    const enseguida = pedir();
    await vi.advanceTimersByTimeAsync(ESPERA_SIN_VENTANA_MS - 10_000);
    entra(DEL_PROVEEDOR);
    await vi.advanceTimersByTimeAsync(QUIETA_MS + 1_000);
    await expect(enseguida).resolves.toBe(true);
    sesion = null;
    ir("/?sumar=1#sortear");
    const tarde = pedir();
    await vi.advanceTimersByTimeAsync(ESPERA_SIN_VENTANA_MS + 1_000);
    entra(DEL_PROVEEDOR);
    await vi.advanceTimersByTimeAsync(QUIETA_MS + 1_000);
    await expect(tarde).resolves.toBe(false);
    expect(abiertas()).toBe(1);
  });

  it("en Prueba abre Oficial o Prueba", async () => {
    abre.oficial.mockReturnValue(false);
    await pedir();
    expect([abre.elegirElModo.mock.calls.length, abiertas()]).toEqual([1, 0]);
  });

  it("si no se pudo bajar lo dice, y nunca en el momento del sorteo", async () => {
    abre.sumar.mockRejectedValue(new Error("sin red"));
    await expect(pedirYEsperar()).resolves.toBe(false);
    expect(abre.noCargo).toHaveBeenCalledTimes(1);
    ir("/?sumar=1#sortear");
    abre.sumar.mockImplementation(async () => {
      momento = true;
      throw new Error("sin red");
    });
    await pedirYEsperar();
    expect(abre.noCargo).toHaveBeenCalledTimes(1);
    // Tampoco a quien ya se puso a armar la lista: el pedido se olvidó.
    momento = false;
    ir("/?sumar=1#sortear");
    document.body.innerHTML = '<textarea id="ta"></textarea>';
    abre.sumar.mockImplementation(async () => {
      (document.getElementById("ta") as HTMLTextAreaElement).value = "Ana";
      throw new Error("sin red");
    });
    await pedirYEsperar();
    expect(abre.noCargo).toHaveBeenCalledTimes(1);
  });
});
