// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const acompanar = vi.hoisted(() => vi.fn());
vi.mock("./acompanar", () => ({ acompanar }));

/** La música de cada página: quien no tiene dónde apagarla, no la oye. */
describe("la música según el enlace", () => {
  let sound: typeof import("../sound"), m: typeof import("./al-tocar");
  const tocar = (): void => void document.dispatchEvent(new Event("pointerup", { bubbles: true }));
  const quieto = (): Promise<void> => new Promise((r) => void setTimeout(r, 20));
  beforeEach(async () => {
    vi.resetModules();
    acompanar.mockClear();
    localStorage.clear();
    document.body.innerHTML = "";
    delete document.body.dataset.vista;
    sound = await import("../sound");
    m = await import("./al-tocar");
  });

  it("a quien se anota desde su celular no le suena nada", async () => {
    m.laMusicaDeLaPagina("#participante=abc", true);
    tocar();
    await quieto();
    expect(acompanar).not.toHaveBeenCalled();
    expect(sound.isMuted()).toBe(false);
  });

  /** Lo que se abre con el enlace: la vista, o el aviso de que llegó roto. */
  const abre = (clase = ""): void => document.body.insertAdjacentHTML("beforeend", `<div class="espera espectador ${clase}"></div>`);

  it("quien mira lo oye desde su primer toque, con su botón, y si lo apagó antes sigue apagado", async () => {
    const sonidoAMano = vi.fn();
    m.laMusicaDeLaPagina("#espectador=abc", true, () => Promise.resolve({ sonidoAMano }));
    abre();
    // El juego, la cuenta y el golpe de quien gana se oyen aunque nadie busque el botón.
    expect(sound.isMuted()).toBe(false);
    await vi.waitFor(() => expect(sonidoAMano).toHaveBeenCalledTimes(1));
    await quieto();
    expect(acompanar).not.toHaveBeenCalled();
    tocar();
    await vi.waitFor(() => expect(acompanar).toHaveBeenCalledWith({ mira: true }));
  });

  it("quien mira con el sonido apagado no oye nada hasta que lo prende", async () => {
    sound.toggleSound();
    const sonidoAMano = vi.fn();
    m.laMusicaDeLaPagina("#espectador=abc", true, () => Promise.resolve({ sonidoAMano }));
    abre();
    await vi.waitFor(() => expect(sonidoAMano).toHaveBeenCalledTimes(1));
    tocar();
    await quieto();
    expect([sound.isMuted(), acompanar.mock.calls.length]).toEqual([true, 0]);
    sound.toggleSound();
    await vi.waitFor(() => expect(acompanar).toHaveBeenCalledWith({ mira: true }));
  });

  it("con un enlace roto no hay vista ni botón, y un toque no prende ninguna música", async () => {
    for (const enlace of ["#espectador=abc", "#juntos=abc"]) {
      m.laMusicaDeLaPagina(enlace, true, () => Promise.resolve({ sonidoAMano: () => undefined }));
      await quieto();
      abre("espectador-roto");
      tocar();
      await quieto();
      expect(acompanar, enlace).not.toHaveBeenCalled();
    }
  });

  it("el aviso de un Amigo secreto no se ve en vivo y no tiene botón: tampoco suena", async () => {
    m.laMusicaDeLaPagina("#espectador=abc", true, () => Promise.resolve({ sonidoAMano: () => undefined }));
    await quieto();
    abre("espectador-amigo");
    tocar();
    await quieto();
    expect(acompanar).not.toHaveBeenCalled();
  });

  it("si el botón no baja, o sin la pantalla del mundo, queda como siempre y sin música de fondo", async () => {
    m.laMusicaDeLaPagina("#espectador=abc", true, () => Promise.reject(new Error("sin red")));
    await vi.waitFor(() => expect(sound.isMuted()).toBe(false));
    m.laMusicaDeLaPagina("#espectador=abc", false);
    tocar();
    await quieto();
    expect(sound.isMuted()).toBe(false);
    expect(acompanar).not.toHaveBeenCalled();
  });

  it("al abrirse la herramienta el módulo baja con la página quieta, sin sonar: el primer toque puede ser el de Sortear", async () => {
    const quieta: (() => void)[] = [], bajo = vi.fn();
    vi.doMock("./acompanar", () => {
      bajo();
      return { acompanar };
    });
    vi.stubGlobal("requestIdleCallback", (f: () => void) => quieta.push(f));
    try {
      m.laMusicaDeLaPagina("", true);
      await quieto();
      // En la portada no pesa.
      expect(quieta).toHaveLength(0);
      document.body.dataset.vista = "app";
      await vi.waitFor(() => expect(quieta).toHaveLength(1));
      expect(bajo).not.toHaveBeenCalled();
      quieta[0]?.();
      await vi.waitFor(() => expect(bajo).toHaveBeenCalledTimes(1));
      expect(acompanar).not.toHaveBeenCalled();
      tocar();
      await vi.waitFor(() => expect(acompanar).toHaveBeenCalledTimes(1));
      // Con el sonido apagado no baja nada.
      quieta.length = 0;
      sound.toggleSound();
      m.laMusicaDeLaPagina("", true);
      await quieto();
      expect(quieta).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("quien ya tocó para entrar no la espera en el toque de Sortear: se graba al abrirse la herramienta, con la página quieta", async () => {
    const quieta: (() => void)[] = [];
    vi.stubGlobal("requestIdleCallback", (f: () => void) => quieta.push(f));
    vi.stubGlobal("navigator", Object.create(navigator, { userActivation: { value: { hasBeenActive: true } } }));
    try {
      m.laMusicaDeLaPagina("", true);
      document.body.dataset.vista = "app";
      await vi.waitFor(() => expect(quieta).toHaveLength(1));
      expect(acompanar).not.toHaveBeenCalled();
      quieta[0]?.();
      await vi.waitFor(() => expect(acompanar).toHaveBeenCalledTimes(1));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("en la herramienta, con el primer toque", async () => {
    m.laMusicaDeLaPagina("", true);
    tocar();
    await quieto();
    expect(acompanar).not.toHaveBeenCalled();
    document.body.dataset.vista = "app";
    tocar();
    await vi.waitFor(() => expect(acompanar).toHaveBeenCalledTimes(1));
  });
});
