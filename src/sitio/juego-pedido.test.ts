// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { marcarStand } from "../ensayo-modo";
import { elegirElPedido, iniciarJuegoPedido, juegoPedido } from "./juego-pedido";

const h = vi.hoisted(() => ({ elegir: vi.fn(), guardado: vi.fn<() => { juego: string; aMano: boolean } | null>(() => null), app: { frozen: null as unknown, drawn: null as unknown } }));
vi.mock("../ui/freeze", () => ({ GAME_BUTTONS: [["g-race", "race"], ["g-wheel", "wheel"]], elegirJuegoSinMas: h.elegir }));
vi.mock("../ui/juego-del-borrador", () => ({ juegoParaGuardar: h.guardado }));
vi.mock("../state", () => ({ app: h.app }));

const SELECTOR = [["g-race", "race"], ["g-wheel", "wheel"], ["g-oruro", "oruro"], ["g-no-esta", "pinata"]] as const;
const pagina = (): Document => new DOMParser().parseFromString('<button id="g-race"></button><button id="g-wheel"></button><button id="g-oruro" hidden></button>', "text/html");
const elegir = (juego: string, decidido = false): { hecho: boolean; elegidos: unknown[] } => {
  const elegirJuegoSinMas = vi.fn();
  return { hecho: elegirElPedido(juego, { GAME_BUTTONS: SELECTOR, elegirJuegoSinMas }, decidido, pagina()), elegidos: elegirJuegoSinMas.mock.calls.flat() };
};

describe("el juego que pide la dirección", () => {
  it("es el de ?juego=, y con una demostración o una escena fija manda ella", () => {
    expect(["?juego=wheel", "?lang=en&juego=wheel", "", "?juego=", "?demo=race&juego=wheel", "?pose=1&juego=wheel"].map(juegoPedido)).toEqual(["wheel", "wheel", null, null, null, null]);
  });

  it("se elige como si lo tocaran, solo si está en el selector y a la vista", () => {
    expect(elegir("wheel")).toEqual({ hecho: true, elegidos: ["wheel"] });
    for (const no of ["oruro", "pinata", "cualquiera", "__proto__", "<b>"]) expect(elegir(no), no).toEqual({ hecho: false, elegidos: [] });
  });

  it("con una lista ya cerrada o un juego ya elegido no se toca nada", () => expect(elegir("wheel", true)).toEqual({ hecho: false, elegidos: [] }));
});

describe("al abrir la página", () => {
  /** Abre esa dirección como el navegador: el código de la portada corre primero, y cuando ya corrió todo el de la página, avisa. */
  const abrir = (direccion: string): (() => void) => {
    history.replaceState({ de: "antes" }, "", direccion);
    Object.defineProperty(document, "readyState", { configurable: true, value: "interactive" });
    iniciarJuegoPedido();
    return () => void document.dispatchEvent(new Event("DOMContentLoaded"));
  };
  const aca = (): string => `${location.pathname}${location.search}${location.hash}`;
  /** Ya miró qué había elegido: lo que iba a hacer lo hizo en el mismo paso. */
  const miro = (): Promise<unknown> => vi.waitFor(() => expect(h.guardado).toHaveBeenCalled());

  beforeEach(() => {
    vi.clearAllMocks();
    h.guardado.mockReturnValue(null);
    h.app.frozen = h.app.drawn = null;
    marcarStand(false);
    document.body.innerHTML = '<button id="g-race"></button><button id="g-wheel"></button>';
  });

  it("se elige apenas la herramienta está armada, sin esperar a que bajen las fotos", async () => {
    const armada = abrir("/?juego=wheel#sortear");
    expect(h.elegir).not.toHaveBeenCalled();
    armada();
    await vi.waitFor(() => expect(h.elegir.mock.calls).toEqual([["wheel"]]));
  });

  it("con la herramienta diferida espera al selector aunque el documento ya esté completo", async () => {
    history.replaceState(null, "", "/?juego=wheel#sortear");
    Object.defineProperty(document, "readyState", { configurable: true, value: "complete" });
    let terminar!: () => void;
    iniciarJuegoPedido(new Promise<void>((listo) => { terminar = listo; }));
    await new Promise((listo) => setTimeout(listo, 30));
    expect(h.elegir).not.toHaveBeenCalled();
    terminar();
    await vi.waitFor(() => expect(h.elegir.mock.calls).toEqual([["wheel"]]));
  });

  it("si la herramienta no llega, el juego vuelve a la dirección y Recargar lo conserva", async () => {
    history.replaceState({ de: "antes" }, "", "/?lang=en&juego=wheel");
    let fallar!: (e: Error) => void;
    const armada = new Promise<void>((_, no) => { fallar = no; });
    iniciarJuegoPedido(armada);
    expect(aca()).toBe("/?lang=en");
    // Mientras tanto tocó Sortear.
    history.replaceState(history.state, "", "/?lang=en#sortear");
    fallar(new Error("sin red"));
    await vi.waitFor(() => expect(juegoPedido(location.search)).toBe("wheel"));
    expect(aca()).toBe("/?lang=en&juego=wheel#sortear");
    expect(history.state).toEqual({ de: "antes" });
    expect(h.elegir).not.toHaveBeenCalled();
  });

  it("vale una sola vez: sale de la dirección, que conserva lo demás, y recargar no lo vuelve a elegir", async () => {
    abrir("/?lang=en&juego=wheel&theme=dark#sortear")();
    expect(aca()).toBe("/?lang=en&theme=dark#sortear");
    expect(history.state).toEqual({ de: "antes" });
    await vi.waitFor(() => expect(h.elegir).toHaveBeenCalledTimes(1));
    abrir(aca())();
    expect(juegoPedido(location.search)).toBeNull();
    // Una demostración lleva su propia dirección, y no se toca.
    abrir("/?demo=race&juego=wheel")();
    expect(aca()).toBe("/?demo=race&juego=wheel");
    expect(h.elegir).toHaveBeenCalledTimes(1);
  });

  it("no pisa el que la persona ya había elegido, tampoco si volvió con su lista", async () => {
    h.guardado.mockReturnValue({ juego: "race", aMano: true });
    abrir("/?juego=wheel#sortear")();
    await miro();
    expect(h.elegir).not.toHaveBeenCalled();
    expect(aca()).toBe("/#sortear");
  });

  it("el enlace al stand con un juego abre ese juego, aunque antes se hubiera elegido otro a mano", async () => {
    h.guardado.mockReturnValue({ juego: "wheel", aMano: true });
    const armada = abrir("/?stand&juego=race");
    // La herramienta entra al stand, y saca `stand` de la dirección, antes de que se elija el juego.
    marcarStand(true);
    history.replaceState(null, "", "/#sortear");
    armada();
    await vi.waitFor(() => expect(h.elegir.mock.calls).toEqual([["race"]]));
  });

  it("si no se pudo entrar al stand, el sorteo que se estaba armando conserva su juego", async () => {
    h.guardado.mockReturnValue({ juego: "wheel", aMano: true });
    abrir("/?stand&juego=race")();
    await miro();
    expect(h.elegir).not.toHaveBeenCalled();
  });

  it("adentro del stand, un enlace que no lo pide no cambia el juego elegido a mano", async () => {
    h.guardado.mockReturnValue({ juego: "wheel", aMano: true });
    marcarStand(true);
    abrir("/?juego=race#sortear")();
    await miro();
    expect(h.elegir).not.toHaveBeenCalled();
  });

  it("uno que puso la herramienta sola no cuenta como elegido", async () => {
    h.guardado.mockReturnValue({ juego: "race", aMano: false });
    abrir("/?juego=wheel#sortear")();
    await vi.waitFor(() => expect(h.elegir.mock.calls).toEqual([["wheel"]]));
  });

  it.each([["frozen", ""], ["drawn", ""], ["frozen", "stand&"], ["drawn", "stand&"]] as const)("con el sorteo ya cerrado (%s) no se toca nada, con /?%sjuego=wheel", async (que, stand) => {
    h.app[que] = {};
    marcarStand(stand !== "");
    abrir(`/?${stand}juego=wheel#sortear`)();
    await miro();
    expect(h.elegir).not.toHaveBeenCalled();
  });
});
