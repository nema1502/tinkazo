// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El QR de comprobar en el resultado en grande con los lugares de a uno (issue #641). El comprobante nombra a todos los
 * ganadores: mientras quedan lugares que la sala no vio, el QR no está, ni cuando llega el comprobante del sorteo guardado.
 * Con el último lugar a la vista, o sin la progresión de a uno, sale como siempre.
 */

const h = vi.hoisted(() => ({ pintados: [] as string[], acortados: [] as string[] }));

vi.mock("../enlace-corto", () => ({
  acortar: async (link: string) => {
    h.acortados.push(link);
    return null;
  },
  acortarEspectador: async () => null,
  enlaceParaElQr: async (link: string) => ({ ahora: link, despues: Promise.resolve(null) }),
}));
vi.mock("./qr", () => ({
  pintarQrDelComprobante: async (_img: unknown, link: string) => {
    h.pintados.push(link);
    return true;
  },
}));
vi.mock("./logo-sorteo", () => ({ piezaEnGrande: () => null }));

const NOMBRES = ["Ana", "Beto", "Carla", "Dani", "Eva", "Fede"];
const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro";
const ENLACE = "https://tinkazo.app/v#x";

/** Abre la pantalla grande con tres lugares sellados y los shows que la sala ya vio. */
async function abrir(revelados: number | undefined, op: { corto?: boolean; winners?: number[] } = {}): Promise<void> {
  vi.resetModules();
  document.body.innerHTML = "";
  const { app } = await import("../state");
  app.frozen = { names: [...NOMBRES], listHash: "00".repeat(32), ts: 1, at: "", prize: TRES, round: 1 } as never;
  app.drawn = {
    beacon: { round: 1, randomness: "00".repeat(32), signature: "" },
    winners: op.winners ?? [1, 3, 5],
    ...(revelados === undefined ? {} : { revelados }),
  } as never;
  const { mostrarResultado } = await import("./pantalla");
  await mostrarResultado(ENLACE, op);
}

const qr = (): Element | null => document.querySelector(".pantalla .pantalla-qr");

beforeEach(() => {
  h.pintados = [];
  h.acortados = [];
  document.body.innerHTML = "";
});

describe("el QR de comprobar en grande, con los lugares de a uno", () => {
  for (const revelados of [1, 2]) {
    it(`con ${revelados} de 3 lugares vistos no está, ni se dibuja`, async () => {
      await abrir(revelados);
      expect(document.querySelector(".pantalla")).not.toBeNull();
      expect(qr()).toBeNull();
      expect(h.pintados).toEqual([]);
    });
  }

  it("el comprobante del sorteo guardado que llega con lugares por mostrar tampoco lo trae", async () => {
    await abrir(1);
    document.dispatchEvent(new CustomEvent("tinkazo:comprobante", { detail: "https://tinkazo.app/v#guardado" }));
    await vi.waitFor(() => expect(document.querySelector(".pantalla")).not.toBeNull());
    await new Promise((r) => setTimeout(r, 0));
    expect(qr()).toBeNull();
    expect(h.pintados).toEqual([]);
  });

  // El corto del comprobante se prepara aunque no se dibuje: la pantalla del último lugar lo encuentra en memoria y el QR
  // del premio mayor sale enseguida y corto, también con el wifi lento.
  it("con lugares por mostrar el corto del comprobante se pide igual, sin dibujarlo", async () => {
    await abrir(1, { corto: true });
    expect(qr()).toBeNull();
    expect(h.pintados).toEqual([]);
    expect(h.acortados).toEqual([ENLACE]);
  });

  it("el comprobante del sorteo guardado que llega con lugares por mostrar también deja su corto pedido", async () => {
    await abrir(2, { corto: true });
    document.dispatchEvent(new CustomEvent("tinkazo:comprobante", { detail: "https://tinkazo.app/v#guardado" }));
    expect(h.acortados).toEqual([ENLACE, "https://tinkazo.app/v#guardado"]);
    expect(h.pintados).toEqual([]);
  });

  it("sin el corto (la demo) no se pide nada", async () => {
    await abrir(1);
    document.dispatchEvent(new CustomEvent("tinkazo:comprobante", { detail: "https://tinkazo.app/v#guardado" }));
    expect(h.acortados).toEqual([]);
  });

  it("con los tres lugares vistos sale, con el comprobante", async () => {
    await abrir(3);
    expect(qr()).not.toBeNull();
    expect(h.pintados).toEqual([ENLACE]);
  });

  it("sin la progresión de a uno sale como siempre", async () => {
    await abrir(undefined);
    expect(qr()).not.toBeNull();
    expect(h.pintados).toEqual([ENLACE]);
  });

  it("con un premio solo sale como siempre", async () => {
    await abrir(undefined, { winners: [1] });
    expect(qr()).not.toBeNull();
    expect(h.pintados).toEqual([ENLACE]);
  });
});
