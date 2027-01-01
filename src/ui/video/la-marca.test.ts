// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Proof } from "../../protocol/proof";
import type { Paquete } from "../pantalla-compartir";
import type { VideoPosible } from "./datos";

/**
 * La marca de quien pone los premios llega al video por los tres caminos (#749): desde Mis sorteos, desde un evento y desde el show. Va el código
 * de verdad hasta la pantalla del video, que es la que pide armarlo. Si el logo se pierde en el camino, el video sale sin marca y nadie avisa.
 */

const h = vi.hoisted(() => ({ paquetes: [] as Paquete[], videos: [] as VideoPosible[] }));
vi.mock("../../errores/aviso", () => ({ avisarError: () => undefined }));
vi.mock("../../enlace-corto", async (de) => ({ ...(await de<object>()), acortar: async () => null, alAcortar: () => undefined, cortoGuardado: () => null }));
vi.mock("../pantalla-compartir", async (de) => ({ ...(await de<object>()), abrirPantallaDeCompartir: (p: Paquete) => void h.paquetes.push(p) }));
vi.mock("../../video-camino", async (de) => ({ ...(await de<object>()), caminoDelVideo: async () => "codificador" }));
vi.mock("../wallet-ui", () => ({ currentSession: () => null }));
vi.mock("./panel", () => ({ montarElVideo: (_p: unknown, posibles: VideoPosible[]) => void (h.videos = posibles) }));

const GENTE = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina"];
const COMPROBANTE = { v: 1, names: GENTE, round: 30_000_005, signature: "ab".repeat(48), prize: "1.er premio: Bici, 2.º premio: Termo", sealedAt: 1_000_000_000, net: "testnet", id: "5" } as unknown as Proof, GANAN = ["Carla Soto", "Ana Paz"];

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_VIDEO_DESCARGA", "1");
  h.paquetes.length = h.videos.length = 0;
  localStorage.clear();
  document.body.innerHTML = "";
});
afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.clear();
});

/** Los logos de los videos que la pantalla ofrece, uno por video. */
async function losLogos(): Promise<unknown[]> {
  h.videos = [];
  (await h.paquetes.at(-1)?.video)?.({} as never);
  expect(h.videos.length).toBeGreaterThan(0);
  return h.videos.map((v) => v.sorteo.logo);
}
const elLogo = async () => (await import("../../logo-guardado")).LOGO_DE_PRUEBA;

describe("la marca llega al video", () => {
  it("desde Mis sorteos, la de una comunidad y la de una empresa. Sin logo, ninguna", async () => {
    const { compartirSorteo } = await import("../compartir"), logo = await elLogo(), enlace = `https://tinkazo.app/verificar.html#r${Buffer.from(JSON.stringify(COMPROBANTE), "utf8").toString("base64url")}`;
    await compartirSorteo(enlace, GANAN, "es", logo);
    for (const suyo of await losLogos()) expect(suyo).toEqual(logo);
    const empresa = { nombre: "Alcancía Andina", color: "verde" as const, logo: { tipo: logo.t, datos: logo.b } };
    await compartirSorteo(enlace, GANAN, "es", null, { empresa });
    for (const suyo of await losLogos()) expect(suyo).toEqual(logo);
    await compartirSorteo(enlace, GANAN, "es", null);
    for (const suyo of await losLogos()) expect(suyo).toBeUndefined();
  });

  it("desde un evento, en el de la noche entera y en el de cada premio", async () => {
    const { compartirEvento } = await import("../compartir"), logo = await elLogo(), sorteos = [{ ...COMPROBANTE, ganadores: GANAN }, { ...COMPROBANTE, id: "6", round: 30_000_009, prize: "Un termo", ganadores: ["Beto Ríos"] }] as never;
    await compartirEvento("Fiesta", sorteos, "es", logo);
    const suyos = await losLogos();
    expect(suyos.length).toBeGreaterThan(2);
    for (const suyo of suyos) expect(suyo).toEqual(logo);
    await compartirEvento("Fiesta", sorteos, "es", null);
    for (const suyo of await losLogos()) expect(suyo).toBeUndefined();
  });

  it("desde el show, con el logo que había al sellar", async () => {
    const { app } = await import("../../state"), { guardarParaUnSorteo } = await import("../../logo-guardado"), { validarLogo } = await import("../../logo"), logo = await elLogo(), huella = guardarParaUnSorteo(validarLogo(logo)!);
    const [{ videosDeAhora }, modulo] = await Promise.all([import("../draw"), import("./modulo")]);
    app.drawn = { winners: [2, 0], beacon: { round: 7, randomness: "ab".repeat(32), signature: "" }, revelados: 2, juego: "sapo" } as unknown as typeof app.drawn;
    for (const suyo of [huella, undefined]) {
      app.frozen = { names: GENTE, listHash: "ab".repeat(32), ts: 1, at: "", prize: COMPROBANTE.prize, round: 7, raffleId: 4n, ...(suyo ? { logo: suyo } : {}) } as unknown as typeof app.frozen;
      const videos = videosDeAhora(modulo);
      expect(videos.length).toBeGreaterThan(1);
      for (const v of videos) expect(v.sorteo.logo).toEqual(suyo ? logo : undefined);
    }
  });
});
