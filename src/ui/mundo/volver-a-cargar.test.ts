// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Una parte que no bajó con ningún intento (#854): se ofrece volver a cargar, sin meterse nunca en un sorteo. */
const que = vi.hoisted(() => ({ contesta: true, sinGrabar: false }));
vi.mock("../../ensayo-modo", async (de) => ({ ...(await de<object>()), sinGrabar: () => que.sinGrabar }));

const aviso = (): HTMLElement | null => document.querySelector(".wallet-notice");
const nada = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
async function abrir() {
  vi.resetModules();
  (await import("../../i18n")).setLang("es");
  return { ...(await import("./volver-a-cargar")), app: (await import("../../state")).app, toque: await import("../logo-a-tiempo"), i18n: await import("../../i18n") };
}
const sellada = { names: ["Ana", "Beto"] } as unknown as import("../../state").Frozen;

beforeEach(() => {
  Object.assign(que, { contesta: true, sinGrabar: false });
  document.body.innerHTML = "";
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("fetch", vi.fn(async () => {
    if (!que.contesta) throw new TypeError("sin red");
    return { ok: true };
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ofrecer volver a cargar", () => {
  it("armando la lista lo dice con su botón, una sola vez aunque se cierre", async () => {
    const { ofrecerVolverACargar } = await abrir();
    await ofrecerVolverACargar(() => true);
    expect(aviso()?.querySelector("p")?.textContent).toBe("Una parte de la pantalla no bajó. Si volvés a cargar, tu lista sigue acá.");
    // No es una alarma: no corta a quien está escribiendo.
    expect(aviso()?.getAttribute("role")).toBe("status");
    const botones = [...(aviso()?.querySelectorAll("button") ?? [])];
    expect(botones.map((b) => b.textContent)).toEqual(["Volver a cargar", "Cerrar"]);
    botones[1]?.click();
    await ofrecerVolverACargar(() => true);
    expect(aviso()).toBeNull();
  });

  it("si el aviso de que falta algo del sorteo ya está, no sale otro que ofrece lo mismo", async () => {
    const { ofrecerVolverACargar } = await abrir();
    document.body.innerHTML = '<div class="wallet-notice bad falta-una-parte"></div>';
    await ofrecerVolverACargar(() => true);
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(1);
  });

  it("en inglés también", async () => {
    const { ofrecerVolverACargar, i18n } = await abrir();
    i18n.setLang("en");
    await ofrecerVolverACargar(() => true);
    expect(aviso()?.querySelector("p")?.textContent).toBe("Part of the screen did not load. If you reload, your list stays here.");
  });

  it("si la página no contesta no se ofrece: recargar la perdería. Con el próximo fallo se mira de nuevo", async () => {
    que.contesta = false;
    const { ofrecerVolverACargar } = await abrir();
    await ofrecerVolverACargar(() => true);
    expect(aviso()).toBeNull();
    que.contesta = true;
    await ofrecerVolverACargar(() => true);
    expect(aviso()).not.toBeNull();
  });

  it("con la lista sellada espera a que se arme otra, y si mientras tanto llegó no dice nada", async () => {
    for (const llega of [false, true]) {
      const { ofrecerVolverACargar, app } = await abrir();
      document.body.innerHTML = "";
      let falta = true;
      app.frozen = sellada;
      const viene = ofrecerVolverACargar(() => falta);
      vi.advanceTimersByTime(60_000);
      await nada();
      expect([aviso(), vi.mocked(fetch).mock.calls.length]).toEqual([null, 0]);
      falta = !llega;
      app.frozen = null;
      vi.advanceTimersByTime(5_000);
      await viene;
      expect(aviso() === null).toBe(llega);
      vi.mocked(fetch).mockClear();
    }
  });

  it("si se toca Sellar mientras la página contesta no aparece, y si ya estaba se va con el toque", async () => {
    const { ofrecerVolverACargar, toque } = await abrir();
    const viene = ofrecerVolverACargar(() => true);
    toque.marcarTocoSellar(true);
    await viene;
    expect(aviso()).toBeNull();
    toque.marcarTocoSellar(false);
    await ofrecerVolverACargar(() => true);
    expect(aviso()).not.toBeNull();
    toque.marcarTocoSellar(true);
    expect(aviso()).toBeNull();
  });

  it("se va solo si la parte al final llegó", async () => {
    const { ofrecerVolverACargar } = await abrir();
    let falta = true;
    await ofrecerVolverACargar(() => falta);
    vi.advanceTimersByTime(5_000);
    expect(aviso()).not.toBeNull();
    falta = false;
    vi.advanceTimersByTime(1_000);
    expect(aviso()).toBeNull();
  });

  it("en un ejemplo o un ensayo no se ofrece: su lista no queda guardada", async () => {
    que.sinGrabar = true;
    const { ofrecerVolverACargar } = await abrir();
    void ofrecerVolverACargar(() => true);
    vi.advanceTimersByTime(60_000);
    await nada();
    expect(aviso()).toBeNull();
  });

  it("con un aviso de no cargó a la vista queda ese, que ofrece lo mismo", async () => {
    const { ofrecerVolverACargar } = await abrir();
    (await import("../aviso-no-cargo")).avisarQueNoCargo();
    await ofrecerVolverACargar(() => true);
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(1);
    expect(aviso()?.getAttribute("role")).toBe("alert");
  });
});
