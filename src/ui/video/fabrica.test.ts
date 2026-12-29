// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SorteoDelVideo } from "../../video/tipos";
import { crearFabrica, CUADROS_DE_LA_TIRA, PLAZO_DEL_ANTERIOR, SE_GUARDAN, SE_TRABO, type Pedido } from "./fabrica";
import { abrirEnElToque, seGrabaEnVivo, soltarElSonido } from "./sonido-del-toque";

type Opciones = Parameters<NonNullable<Parameters<typeof crearFabrica>[0]>>[1];
const pedido = (clave: string, mas: Partial<Pedido> = {}): Pedido => ({ clave, forma: "vertical", conJuego: true, sorteo: {} as SorteoDelVideo, ...mas });
/** Deja que corra lo que ya estaba resuelto. */
const calma = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** Un motor de mentira: cada pedido espera a que la prueba lo termine. */
function motor() {
  const pedidos: { o: Opciones; ok: (b: Blob) => void; mal: (e: unknown) => void }[] = [];
  const armar = vi.fn((_s: SorteoDelVideo, o: Opciones) => new Promise<{ archivo: Blob }>((ok, mal) => {
    pedidos.push({ o, ok: (archivo) => ok({ archivo }), mal });
    o.senal.addEventListener("abort", () => mal(o.senal.reason));
  }));
  return { armar, pedidos };
}

beforeEach(() => void vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null));
afterEach(() => void vi.restoreAllMocks());

const pregunta = (): boolean => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

describe("donde se arma el video", () => {
  it.each(["listo", "fallo", "cancelado"])("pregunta solo mientras se arma, hasta quedar %s", async (fin) => {
    const { armar, pedidos } = motor(), f = crearFabrica(armar);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(pregunta()).toBe(false);
    try {
      f.pedir(pedido("a"));
      expect(pregunta()).toBe(true);
      await calma();
      f.pedir(pedido("b"));
      await calma();
      expect(pregunta()).toBe(true);
      if (fin === "listo") pedidos[1]!.ok(new Blob(["x"]));
      else if (fin === "fallo") pedidos[1]!.mal(new Error("no salió"));
      else f.dejar();
      await calma();
      expect(pregunta()).toBe(false);
    } finally {
      f.dejar();
    }
  });

  it("cuenta cómo va, llena la tira de a un cuadro y entrega el archivo", async () => {
    const { armar, pedidos } = motor(), f = crearFabrica(armar), avisos: string[] = [];
    f.oir((q) => void avisos.push(q));
    f.pedir(pedido("a"));
    expect(f.estado()).toMatchObject({ como: "armando", avance: 0 });
    await calma();
    const { o, ok } = pedidos[0] as (typeof pedidos)[number], lienzo = document.createElement("canvas");
    for (let i = 0; i < 100; i++) {
      o.alAvanzar(0.12 + (0.88 * i) / 100);
      o.alDibujar(lienzo, i);
    }
    expect(f.van()).toBe(CUADROS_DE_LA_TIRA);
    expect(avisos.filter((a) => a === "cuadro").length).toBeGreaterThan(40);
    const archivo = new Blob(["x"]);
    ok(archivo);
    await calma();
    expect(f.estado()).toMatchObject({ como: "listo", archivo });
  });

  it("si se vuelve a pedir el mismo, lo da en el acto, y guarda solo los últimos", async () => {
    const { armar, pedidos } = motor(), f = crearFabrica(armar);
    for (let i = 0; i <= SE_GUARDAN; i++) {
      f.pedir(pedido(`v${i}`));
      await calma();
      pedidos[i]?.ok(new Blob([String(i)]));
      await calma();
    }
    f.pedir(pedido("v2"));
    expect(f.estado().como).toBe("listo");
    expect(armar).toHaveBeenCalledTimes(SE_GUARDAN + 1);
    f.pedir(pedido("v0"));
    expect(f.estado().como).toBe("armando");
    f.dejar();
  });

  it("pedir otro deja el anterior, y recién arranca cuando ese soltó lo suyo", async () => {
    const { armar, pedidos } = motor(), f = crearFabrica(armar);
    f.pedir(pedido("a"));
    await calma();
    f.pedir(pedido("b", { conJuego: false, forma: "horizontal" }));
    expect(pedidos[0]?.o.senal.aborted).toBe(true);
    await calma();
    expect(pedidos).toHaveLength(2);
    expect(pedidos[1]?.o).toMatchObject({ forma: "horizontal", juego: "nunca" });
    expect(f.estado()).toMatchObject({ como: "armando", pedido: { clave: "b" } });
    expect(f.vista.width).toBeGreaterThan(f.vista.height);
    f.dejar();
  });

  it("dejarlo no muestra ningún error, y uno que falla sí lo dice", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { armar, pedidos } = motor(), f = crearFabrica(armar);
    f.pedir(pedido("a"));
    await calma();
    f.dejar();
    await calma();
    expect(f.estado().como).toBe("nada");
    expect(aviso).not.toHaveBeenCalled();
    f.pedir(pedido("a"));
    await calma();
    pedidos[1]?.mal(new Error("sin placa"));
    await calma();
    expect(f.estado().como).toBe("fallo");
    expect(aviso).toHaveBeenCalledTimes(1);
  });
});

describe("un video que se queda esperando algo que no contesta", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  /** Un motor que no contesta ni cuando lo dejan. */
  const colgado = () => {
    const pedidos: Opciones[] = [];
    return { pedidos, f: crearFabrica((_s, o) => new Promise(() => void pedidos.push(o))) };
  };

  it("dejado, no frena para siempre al que sigue", async () => {
    const { f, pedidos } = colgado();
    f.pedir(pedido("a"));
    await vi.advanceTimersByTimeAsync(0);
    f.dejar();
    f.pedir(pedido("b"));
    await vi.advanceTimersByTimeAsync(PLAZO_DEL_ANTERIOR - 1);
    expect(pedidos).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(pedidos).toHaveLength(2);
    f.dejar();
  });

  it("si deja de avanzar lo dice, y ofrece la foto en vez de esperar", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { f, pedidos } = colgado();
    f.pedir(pedido("a"));
    await vi.advanceTimersByTimeAsync(SE_TRABO - 1000);
    // Un aparato lento que avanza no se corta.
    pedidos[0]?.alAvanzar(0.3);
    await vi.advanceTimersByTimeAsync(SE_TRABO - 10_000);
    expect(f.estado().como).toBe("armando");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(f.estado().como).toBe("fallo");
    expect(pedidos[0]?.senal.aborted).toBe(true);
  });

  it("con la página escondida no cuenta: el video espera a que vuelva", async () => {
    const { f } = colgado(), oculta = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    f.pedir(pedido("a"));
    await vi.advanceTimersByTimeAsync(SE_TRABO * 3);
    expect(f.estado().como).toBe("armando");
    oculta.mockReturnValue(false);
    f.dejar();
    await vi.advanceTimersByTimeAsync(SE_TRABO * 3);
    expect(f.estado().como).toBe("nada");
  });
});

describe("el sonido que se abrió en el toque", () => {
  const abiertos: { state: string; resume: () => Promise<void>; close: () => Promise<void> }[] = [];
  beforeEach(() => {
    abiertos.length = 0;
    vi.stubGlobal("AudioContext", class {
      state = "suspended";
      resume = vi.fn(async () => void (this.state = "running"));
      close = vi.fn(async () => void (this.state = "closed"));
      constructor() { abiertos.push(this); }
    });
    seGrabaEnVivo(true);
  });
  afterEach(() => {
    soltarElSonido();
    seGrabaEnVivo(false);
    vi.unstubAllGlobals();
  });

  it("se abre y se prende en el mismo toque, lo recibe el video y se cierra cuando termina", async () => {
    const { armar, pedidos } = motor(), f = crearFabrica(armar);
    abrirEnElToque();
    expect(abiertos[0]?.resume).toHaveBeenCalledTimes(1);
    f.pedir(pedido("a"));
    await calma();
    expect(pedidos[0]?.o.contexto).toBe(abiertos[0]);
    expect(abiertos[0]?.close).not.toHaveBeenCalled();
    pedidos[0]?.ok(new Blob(["x"]));
    await calma();
    expect(abiertos[0]?.close).toHaveBeenCalledTimes(1);
  });

  it("si el video se deja, se cierra en el acto, también el que nadie llegó a usar", async () => {
    const { armar } = motor(), f = crearFabrica(armar);
    abrirEnElToque();
    f.pedir(pedido("a"));
    abrirEnElToque();
    f.dejar();
    expect(abiertos.map((c) => c.state)).toEqual(["closed", "closed"]);
  });

  it("donde el video no se graba en vivo no se abre ninguno", () => {
    seGrabaEnVivo(false);
    abrirEnElToque();
    expect(abiertos).toHaveLength(0);
  });
});

describe("la pantalla del celular", () => {
  it("no se apaga sola mientras se arma, y después sí", async () => {
    const { despiertaPedida } = await import("../despierta"), { armar, pedidos } = motor(), f = crearFabrica(armar);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    f.pedir(pedido("a"));
    expect(despiertaPedida()).toBe(true);
    await calma();
    pedidos[0]?.ok(new Blob(["x"]));
    await calma();
    expect(despiertaPedida()).toBe(false);
    f.pedir(pedido("b"));
    expect(despiertaPedida()).toBe(true);
    f.dejar();
    expect(despiertaPedida()).toBe(false);
    f.pedir(pedido("c"));
    await calma();
    pedidos.at(-1)?.mal(new Error("no salió"));
    await calma();
    expect(despiertaPedida()).toBe(false);
  });
});

describe("el momento del sorteo", () => {
  it("cuando arranca otro sorteo se deja de armar, y lo que ya estaba queda guardado", async () => {
    vi.resetModules();
    vi.doMock("../../video", () => ({ armarVideo: (_s: unknown, o: Opciones) => new Promise((_ok, mal) => o.senal.addEventListener("abort", () => mal(o.senal.reason))) }));
    await import("./arranque");
    const { fabrica } = await import("./fabrica"), { marcarTocoSellar } = await import("../logo-a-tiempo"), { marcarToqueQueEspera } = await import("../toque-que-espera"), f = fabrica();
    // En el toque de Sellar, antes de la llave y de la red, y también si el toque espera para seguir solo.
    for (const [tocar, soltar] of [[() => marcarTocoSellar(true), () => marcarTocoSellar(false)], [() => marcarToqueQueEspera(Date.now() + 60_000), () => marcarToqueQueEspera(null)]] as const) {
      f.pedir(pedido("a"));
      tocar();
      expect(f.estado().como).toBe("nada");
      // Que el toque termine no corta nada.
      f.pedir(pedido("a"));
      soltar();
      expect(f.estado().como).toBe("armando");
    }
    for (const suceso of [new Event("tinkazo:en-marcha"), new CustomEvent("tinkazo:sellado"), new CustomEvent("tinkazo:show", { detail: { momento: "entra" } })]) {
      f.pedir(pedido("a"));
      expect(f.estado().como).toBe("armando");
      expect(pregunta()).toBe(true);
      document.dispatchEvent(suceso);
      expect(pregunta()).toBe(false);
      expect(f.estado().como, suceso.type).toBe("nada");
    }
    f.pedir(pedido("a"));
    document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "fuera" } }));
    expect(f.estado().como).toBe("armando");
    f.dejar();
    vi.doUnmock("../../video");
  });
});
