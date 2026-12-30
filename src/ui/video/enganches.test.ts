// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Paquete } from "../pantalla-compartir";

/**
 * Por dónde entra el video: Compartir le pasa a la pantalla lo que se puede pedir, y el resultado dice qué videos tiene. Con la
 * bandera apagada nada de esto existe.
 */

const h = vi.hoisted(() => ({ paquetes: [] as Paquete[], puede: true }));
vi.mock("../../errores/aviso", () => ({ avisarError: () => undefined }));
vi.mock("../../enlace-corto", async (de) => ({ ...(await de<object>()), acortar: async () => null, alAcortar: () => undefined, cortoGuardado: () => null }));
vi.mock("../pantalla-compartir", async (de) => ({ ...(await de<object>()), abrirPantallaDeCompartir: (p: Paquete) => void h.paquetes.push(p) }));
vi.mock("../../video-camino", async (de) => ({ ...(await de<object>()), caminoDelVideo: async () => (h.puede ? "codificador" : null) }));
vi.mock("../wallet-ui", () => ({ currentSession: () => null }));

const GENTE = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina"];
const ENLACE = "https://tinkazo.app/verificar.html#rEJEMPLO";
const datos = { ganadores: ["Ana Paz"], total: 5, premio: "Termo", enlace: ENLACE, gente: GENTE };

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_VIDEO_DESCARGA", "1");
  h.paquetes.length = 0;
  h.puede = true;
  localStorage.clear();
  document.body.innerHTML = "";
});
afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.clear();
});

/** El resultado a la vista: un sorteo de Prueba con dos premios que ya se vieron. */
async function resultado(frozen: object = {}, drawn: object = {}): Promise<{ videos: () => Promise<string[][]> }> {
  const { app } = await import("../../state");
  app.frozen = { names: GENTE, listHash: "ab".repeat(32), ts: 1, at: "", prize: "1.er premio: Bici, 2.º premio: Termo", round: 7, raffleId: 4n, ...frozen } as unknown as typeof app.frozen;
  app.drawn = { winners: [2, 0], beacon: { round: 7, randomness: "ab".repeat(32), signature: "" }, revelados: 2, juego: "sapo", ...drawn } as unknown as typeof app.drawn;
  const [{ hayVideoDeAhora, videosDeAhora }, modulo] = await Promise.all([import("../draw"), import("./modulo")]);
  return {
    videos: async () => {
      const son = videosDeAhora(modulo).map((v) => v.quienes.map((q) => q.nombre));
      // El botón lo pregunta sin bajar nada, y dice lo mismo.
      expect(hayVideoDeAhora()).toBe(son.length > 0);
      return son;
    },
  };
}

describe("el resultado a la vista", () => {
  it("ofrece el de todos y el de cada persona, con el juego que se anotó en el show", async () => {
    const { anotarLoJugado } = await import("./lo-jugado");
    anotarLoJugado(7, 5, "sapo", 2);
    anotarLoJugado(7, 5, "race", 1);
    expect(await (await resultado()).videos()).toEqual([["Carla Soto", "Ana Paz"], ["Ana Paz"], ["Carla Soto"]]);
  });

  it("sin sello no hay video: nadie lo podría comprobar", async () => {
    expect(await (await resultado({ sinSello: true, raffleId: undefined })).videos()).toEqual([]);
  });

  it("una tanda de un evento espera su recibo: hasta entonces no se comparte, tampoco en video", async () => {
    expect(await (await resultado({ raffleId: undefined, v3: { evento: "ab".repeat(16), tanda: 0 } })).videos()).toEqual([]);
  });

  it("un orden de turnos no tiene ganadores que mostrar", async () => {
    expect(await (await resultado({ prize: "Turnos" }, { winners: [2, 0, 1, 4, 3], revelados: undefined })).videos()).toEqual([]);
  });
});

describe("compartir", () => {
  it("con la bandera apagada la pantalla es la de siempre", async () => {
    vi.stubEnv("VITE_VIDEO_DESCARGA", "0");
    const { abrirSorteo } = await import("../compartir"), pedir = vi.fn(() => []);
    abrirSorteo(datos, "es", { video: pedir });
    expect(h.paquetes[0]?.video).toBeNull();
    expect(pedir).not.toHaveBeenCalled();
  });

  it("le pasa a la pantalla cómo montar el video y el enlace que va en su QR", async () => {
    await resultado();
    const [{ abrirSorteo }, { videosDeAhora }] = await Promise.all([import("../compartir"), import("../draw")]);
    abrirSorteo(datos, "es", { video: videosDeAhora, alAbrir: "video" });
    const [p] = h.paquetes;
    expect(p?.alAbrir).toBe("video");
    expect(await p?.video).toBeTypeOf("function");
    expect((await p?.preparar())?.qr).toBe(ENLACE);
  });

  it("sin sello la foto no lleva QR, y el video tampoco va", async () => {
    const { abrirSorteo } = await import("../compartir");
    abrirSorteo({ ...datos, sinSello: true }, "es");
    expect(h.paquetes[0]?.video).toBeNull();
    expect((await h.paquetes[0]?.preparar())?.qr).toBe("");
  });

  it("si el video tarda demasiado en bajar se dice que queda la foto, y al llegar después no cambia la pantalla", async () => {
    let llega = (): void => undefined;
    const montar = vi.fn(), tarda = new Promise((r) => (llega = () => r({ paraLaPantalla: () => montar })));
    vi.doMock("./puerta", async (de) => ({ ...(await de<object>()), bajarElVideo: () => tarda }));
    // De a una: las dos a la vez pedirían la pantalla de verdad mientras se arma la de mentira.
    const { PLAZO_DEL_VIDEO } = await import("../pantalla-compartir"), { abrirSorteo } = await import("../compartir");
    vi.useFakeTimers();
    try {
      abrirSorteo(datos, "es", { video: () => [], alAbrir: "video" });
      await vi.advanceTimersByTimeAsync(PLAZO_DEL_VIDEO);
    } finally {
      vi.useRealTimers();
      vi.doUnmock("./puerta");
    }
    llega();
    await tarda;
    const decir = vi.fn(), sinVideo = vi.fn();
    (await h.paquetes[0]?.video)?.({ decir, sinVideo } as never);
    expect(decir).toHaveBeenCalledExactlyOnceWith("El video no salió. Acá está la foto");
    expect(sinVideo).toHaveBeenCalledOnce();
    expect(montar).not.toHaveBeenCalled();
  });

  it("si el aparato no puede armar un video no se ofrece ninguno", async () => {
    h.puede = false;
    await resultado();
    const [{ abrirSorteo }, { videosDeAhora }] = await Promise.all([import("../compartir"), import("../draw")]);
    abrirSorteo(datos, "es", { video: videosDeAhora });
    expect(await h.paquetes[0]?.video).toBeNull();
    // A quien tocó Ver el video se le dice: si no, mandaría la foto creyendo que es el video.
    abrirSorteo(datos, "es", { video: videosDeAhora, alAbrir: "video" });
    const decir = vi.fn(), sinVideo = vi.fn();
    (await h.paquetes[1]?.video)?.({ decir, sinVideo } as never);
    expect(decir).toHaveBeenCalledExactlyOnceWith("El video no salió. Acá está la foto");
    expect(sinVideo).toHaveBeenCalledOnce();
  });
});
