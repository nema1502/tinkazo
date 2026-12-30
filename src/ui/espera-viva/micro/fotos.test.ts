// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Viaje } from "./index";
import { DEMORA_S, FINAL_S, lugarDe, LUGARES, rutaDe, TRAMO_S } from "./ruta";

/** Las imágenes de los lugares, con una red de mentira: en qué orden se piden, qué se ve mientras no llegan y qué pasa si no llegan nunca. */

const RONDA = 25_000_000;
/** Lo que se pidió, en orden, y cómo contestarle a cada pedido. */
let pedidas: { src: string; prioridad: string; llega: () => void; falla: () => void }[] = [];
/** Las del micro, que contestan solas salvo que la red no quiera. */
let delMicro: string[] = [], microColgado = false, microFalla = false;
let viaje: Viaje | null = null, reducido = false;
const cuales = (): string[] => pedidas.map((p) => /\/lugares\/(\w+)-/.exec(p.src)?.[1] ?? "");
const actual = (): HTMLElement => [...document.querySelectorAll<HTMLElement>(".mi-lugar")].at(-1) as HTMLElement;

class ImagenDeMentira {
  fetchPriority = "auto";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private va = "";
  get src(): string {
    return this.va;
  }
  set src(src: string) {
    this.va = src;
    if (!src.includes("/micro/")) return;
    delMicro.push(src);
    if (!microColgado) queueMicrotask(() => (microFalla ? this.onerror : this.onload)?.());
  }
  decode(): Promise<void> {
    if (this.va.includes("/micro/")) return Promise.resolve();
    return new Promise((llega, falla) => pedidas.push({ src: this.src, prioridad: this.fetchPriority, llega, falla: () => falla(new Error("sin red")) }));
  }
}

const cuidaSusDatos = (si: boolean, effectiveType = "4g"): void => void Object.defineProperty(navigator, "connection", { value: { saveData: si, effectiveType }, configurable: true });

async function montar(tramos: number, mas = -0.5): Promise<void> {
  document.body.innerHTML = `<div class="espera"><div class="espera-top"></div></div>`;
  const { montarViaje } = await import("./index");
  viaje = montarViaje(document.querySelector(".espera") as HTMLElement, { ronda: RONDA, nombres: ["Ana Paz", "Beto Ríos"], premio: "" });
  viaje.faltan(FINAL_S + TRAMO_S * tramos + mas);
  await vi.advanceTimersByTimeAsync(100);
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  pedidas = [];
  delMicro = [];
  microColgado = microFalla = reducido = false;
  vi.stubGlobal("Image", ImagenDeMentira);
  vi.stubGlobal("requestIdleCallback", undefined);
  window.matchMedia = ((q: string) => ({ matches: reducido && q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
  vi.stubGlobal("innerWidth", 1366);
  vi.stubGlobal("innerHeight", 768);
});
afterEach(() => {
  Object.defineProperty(navigator, "connection", { value: undefined, configurable: true });
  delete document.body.dataset.vista;
  viaje?.soltar();
  viaje = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("las imágenes de los lugares", () => {
  it("se piden de a una, en el orden del viaje, con prioridad baja, y ninguna que no se vaya a ver", async () => {
    await montar(3);
    const ruta = rutaDe(RONDA), van = [-3, -2, -1].map((t) => lugarDe(ruta, t));
    for (let i = 0; i < 3; i++) {
      expect(cuales()).toEqual(van.slice(0, i + 1));
      pedidas[i]?.llega();
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(cuales()).toEqual(van);
    expect(new Set(pedidas.map((p) => p.prioridad))).toEqual(new Set(["low"]));
  });

  it("mientras no llega se ven el cielo y las dos siluetas, y cuando llega entra ahí mismo", async () => {
    await montar(2);
    const lugar = actual();
    expect(lugar.hasAttribute("data-foto")).toBe(false);
    expect(lugar.querySelectorAll(".mi-plano > svg path")).toHaveLength(6);
    expect(lugar.querySelector<HTMLElement>(".mi-cielo")?.style.background).toContain("gradient");
    pedidas[0]?.llega();
    await vi.advanceTimersByTimeAsync(10);
    expect(actual()).toBe(lugar);
    expect(lugar.hasAttribute("data-foto")).toBe(true);
    expect(lugar.style.getPropertyValue("--foto")).toBe(`url("${pedidas[0]?.src}")`);
  });

  it("si una no llega, el viaje sigue con sus siluetas y se pide la que viene", async () => {
    await montar(2);
    pedidas[0]?.falla();
    await vi.advanceTimersByTimeAsync(100);
    expect(pedidas).toHaveLength(2);
    expect(actual().hasAttribute("data-foto")).toBe(false);
  });

  it("al pasar de una ventana chica a una tele, en pleno viaje, la chica se ve hasta que llegó la grande", async () => {
    vi.stubGlobal("innerWidth", 800);
    vi.stubGlobal("innerHeight", 500);
    await montar(2);
    pedidas[0]?.llega();
    await vi.advanceTimersByTimeAsync(100);
    const lugar = actual(), [este] = cuales(), foto = (): string => lugar.style.getPropertyValue("--foto");
    expect(foto()).toContain(`/${este}-celular.webp`);
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 1080);
    dispatchEvent(new Event("resize"));
    // Van de a una: la grande sale detrás de la que ya venía en camino.
    pedidas[1]?.llega();
    await vi.advanceTimersByTimeAsync(100);
    const grande = pedidas.find((p) => p.src.includes(`/${este}-tele.webp`));
    expect(grande).toBeDefined();
    expect(foto()).toContain(`/${este}-celular.webp`);
    grande?.llega();
    await vi.advanceTimersByTimeAsync(10);
    expect(foto()).toContain(`/${este}-tele.webp`);
  });

  it("si la grande no llega queda la chica, y con la pantalla de antes no se pide nada más", async () => {
    const { fotoLista, traerFoto } = await import("./fotos");
    void traerFoto("cusco", false);
    await vi.advanceTimersByTimeAsync(100);
    pedidas[0]?.llega();
    await vi.advanceTimersByTimeAsync(0);
    void traerFoto("cusco", true);
    await vi.advanceTimersByTimeAsync(100);
    pedidas[1]?.falla();
    await vi.advanceTimersByTimeAsync(0);
    expect(fotoLista("cusco")).toContain("/cusco-celular.webp");
    void traerFoto("cusco", false);
    await vi.advanceTimersByTimeAsync(100);
    expect(pedidas).toHaveLength(2);
    void traerFoto("cusco", true);
    await vi.advanceTimersByTimeAsync(100);
    expect(pedidas).toHaveLength(3);
  });

  it("en un navegador que no sabe avisar cuándo la imagen está lista, el viaje sigue con sus siluetas", async () => {
    vi.stubGlobal("Image", class { src = ""; });
    const { fotoLista, traerFoto } = await import("./fotos"), pedida = traerFoto("cusco");
    await vi.advanceTimersByTimeAsync(100);
    await expect(pedida).resolves.toBeUndefined();
    expect(fotoLista("cusco")).toBeNull();
  });

  it("si el número tarda, va siempre una adelante", async () => {
    await montar(1);
    for (let s = 0; s < 40; s++) {
      for (const p of pedidas) p.llega();
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(pedidas.length).toBeGreaterThan(3);
    expect(new Set(cuales()).size).toBe(pedidas.length);
  });

  it("quieto, una que llega muy tarde entra igual", async () => {
    reducido = true;
    await montar(4);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(actual().hasAttribute("data-foto")).toBe(false);
    pedidas[0]?.llega();
    await vi.advanceTimersByTimeAsync(1_100);
    expect(actual().hasAttribute("data-foto")).toBe(true);
  });

  it("quieto, lo del micro que no llegó se vuelve a pedir, sin insistir cada segundo, y cuando llega no se pide más", async () => {
    reducido = microFalla = true;
    await montar(4);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(delMicro).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(delMicro).toHaveLength(2);
    microFalla = false;
    await vi.advanceTimersByTimeAsync(4_000);
    expect(delMicro).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(delMicro).toHaveLength(4);
  });

  it("quieto, de los colores del micro bajan solo los que están a la vista, y el que falló se vuelve a pedir", async () => {
    reducido = microFalla = true;
    document.body.innerHTML = `<div class="espera"></div>`;
    const { montarViaje } = await import("./index"), color = (s: string): string => /micro\/(\w+)/.exec(s)?.[1] ?? "";
    viaje = montarViaje(document.querySelector(".espera") as HTMLElement, { ronda: RONDA, nombres: Array.from({ length: 60 }, (_, i) => `Persona${i} Ríos`), premio: "" });
    await vi.advanceTimersByTimeAsync(3_000);
    const aLaVista = new Set([...document.querySelectorAll<HTMLElement>(".mi-micro [data-hoja]")].map((e) => e.dataset.hoja));
    expect(new Set(delMicro.map(color))).toEqual(aLaVista);
    expect(aLaVista.size).toBeLessThan(6);
    const vecino = [...aLaVista].find((h) => h !== "0" && h !== "comun");
    expect(vecino).toBeDefined();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(delMicro.map(color).filter((h) => h === vecino)).toHaveLength(2);
  });

  it("quieto, se pide una sola", async () => {
    reducido = true;
    await montar(4);
    pedidas[0]?.llega();
    await vi.advanceTimersByTimeAsync(5000);
    expect(cuales()).toEqual([rutaDe(RONDA)[0]]);
    expect(actual().hasAttribute("data-foto")).toBe(true);
  });

  it.each([
    ["una tele", 1920, 1080, 1, false, "4g", "tele"],
    ["una compu con la pantalla al 150 %", 1280, 585, 1.5, false, "4g", "tele"],
    ["un celular de pantalla fina, donde la chica se vería borrosa", 390, 844, 3, false, "4g", "celular-g"],
    ["un celular acostado", 844, 390, 3, false, "4g", "celular-g"],
    ["una ventana chica", 800, 500, 1, false, "4g", "celular"],
    ["un celular con poca red", 390, 844, 3, false, "3g", "celular"],
    ["alguien que cuida sus datos", 1920, 1080, 1, true, "4g", "celular"],
  ])("a %s le toca la suya", async (_, ancho, alto, puntos, cuida, conQue, cual) => {
    vi.stubGlobal("devicePixelRatio", puntos);
    vi.stubGlobal("innerWidth", ancho);
    vi.stubGlobal("innerHeight", alto);
    cuidaSusDatos(cuida, conQue);
    await montar(1);
    expect(pedidas[0]?.src).toMatch(new RegExp(`^/lugares/\\w+-${cual}\\.webp\\?v=\\w+$`));
  });

  it("la que falló no se insiste en ese viaje, y el siguiente la vuelve a pedir", async () => {
    await montar(1);
    const [este] = cuales();
    pedidas[0]?.falla();
    await vi.advanceTimersByTimeAsync(5000);
    expect(cuales().filter((c) => c === este)).toHaveLength(1);
    viaje?.soltar();
    await montar(1);
    expect(cuales().filter((c) => c === este)).toHaveLength(2);
    pedidas.at(-1)?.llega();
    await vi.advanceTimersByTimeAsync(10);
    expect(actual().hasAttribute("data-foto")).toBe(true);
  });

  it("una que no contesta no frena a las que siguen, y si llega tarde entra igual", async () => {
    await montar(2);
    expect(pedidas).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5500);
    expect(cuales()).toEqual([-2, -1].map((t) => lugarDe(rutaDe(RONDA), t)));
    const lugar = document.querySelector<HTMLElement>(`.mi-lugar[data-lugar="${cuales()[0]}"]`);
    pedidas[0]?.llega();
    await vi.advanceTimersByTimeAsync(0);
    expect(lugar?.hasAttribute("data-foto")).toBe(true);
  });

  it("la que nunca contestó se da por perdida, y el viaje siguiente la vuelve a pedir", async () => {
    await montar(1);
    const [este] = cuales();
    viaje?.soltar();
    await vi.advanceTimersByTimeAsync(21_000);
    const colgada = vi.spyOn(ImagenDeMentira.prototype, "src", "set");
    await montar(1);
    expect(cuales()).toEqual([este, este]);
    // A la colgada se la corta: con la misma dirección, el navegador seguiría esperando la misma respuesta.
    expect(colgada.mock.calls.map(([src]) => src)).toContain("");
    colgada.mockRestore();
  });

  it("al lugar que ya se está yendo no se le pide la suya: va la que todavía se llega a ver", async () => {
    await montar(2, 1.5);
    expect(cuales()).toEqual([lugarDe(rutaDe(RONDA), -2)]);
  });

  it("la del lugar que solo se ve si el número tarda se pide recién cuando tarda", async () => {
    await montar(1);
    pedidas[0]?.llega();
    await vi.advanceTimersByTimeAsync((TRAMO_S - 2) * 1000);
    expect(pedidas).toHaveLength(1);
    await vi.advanceTimersByTimeAsync((FINAL_S + DEMORA_S - 1) * 1000);
    expect(cuales()).toEqual([-1, 0].map((t) => lugarDe(rutaDe(RONDA), t)));
  });
});

describe("en un equipo que apenas puede", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, "deviceMemory", { value: 2, configurable: true });
    vi.stubGlobal("innerWidth", 360);
    vi.stubGlobal("innerHeight", 740);
    vi.stubGlobal("devicePixelRatio", 2);
  });
  afterEach(() => void Reflect.deleteProperty(navigator, "deviceMemory"));

  async function llegan(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      for (const p of pedidas) p.llega();
      await vi.advanceTimersByTimeAsync(100);
    }
  }

  it("una compu floja con proyector no entra en el ahorro: adelanta los lugares y muestra la grande", async () => {
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 1080);
    vi.stubGlobal("devicePixelRatio", 1);
    const { adelantar, frenarElAdelanto } = await import("./index");
    adelantar();
    await vi.advanceTimersByTimeAsync(1000);
    frenarElAdelanto();
    expect(pedidas.map((p) => p.src)).toEqual([expect.stringContaining("-tele.webp")]);
    pedidas = [];
    vi.resetModules();
    await montar(4);
    await llegan();
    const ruta = rutaDe(RONDA);
    expect(cuales()).toEqual([lugarDe(ruta, -4), lugarDe(ruta, -3)]);
    expect(pedidas.every((p) => p.src.includes("-tele.webp"))).toBe(true);
  });

  it("adelanta el micro pero ningún lugar antes del sello", async () => {
    const { adelantar, frenarElAdelanto } = await import("./index");
    adelantar();
    await vi.advanceTimersByTimeAsync(1000);
    frenarElAdelanto();
    expect(delMicro).toHaveLength(2);
    expect(pedidas).toHaveLength(0);
  });

  it.each(["soltar", "llegar"] as const)("guarda solo la actual y la siguiente al girar y volver, y ninguna al %s", async (salir) => {
    const { fotoLista } = await import("./fotos"), ruta = rutaDe(RONDA);
    const quedan = (): string[] => LUGARES.filter(fotoLista).sort();
    await montar(4);
    await llegan();
    const dos = [lugarDe(ruta, -4), lugarDe(ruta, -3)];
    expect(cuales()).toEqual(dos);
    expect(quedan()).toEqual([...dos].sort());
    vi.stubGlobal("innerWidth", 740);
    vi.stubGlobal("innerHeight", 360);
    dispatchEvent(new Event("resize"));
    await llegan();
    expect(pedidas.map(p => p.src)).toEqual(dos.map(id => expect.stringContaining(`/${id}-celular.webp`)));
    viaje?.faltan(FINAL_S + TRAMO_S * 2);
    await llegan();
    expect(quedan()).toEqual([lugarDe(ruta, -2), lugarDe(ruta, -1)].sort());
    viaje?.faltan(FINAL_S + TRAMO_S * 4);
    await llegan();
    expect(quedan()).toEqual([...dos].sort());
    expect(actual().hasAttribute("data-foto")).toBe(true);
    viaje?.[salir]();
    expect(quedan()).toEqual([]);
  });

  it("al cerrar antes del rato libre no sale el pedido", async () => {
    vi.stubGlobal("requestIdleCallback", (f: () => void) => setTimeout(f, 500));
    await montar(1);
    viaje?.soltar();
    await vi.advanceTimersByTimeAsync(600);
    expect(pedidas).toHaveLength(0);
  });

  it("un cierre no corta la foto compartida y una respuesta vieja no vuelve ni pisa la nueva", async () => {
    const { montarViaje } = await import("./index"), { fotoLista } = await import("./fotos");
    await montar(1);
    const capa = document.createElement("div");
    document.body.append(capa);
    const otro = montarViaje(capa, { ronda: RONDA, nombres: ["Ana Paz"] });
    otro.faltan(6);
    viaje?.soltar();
    await llegan();
    expect(actual().hasAttribute("data-foto")).toBe(true);
    expect(pedidas).toHaveLength(1);
    otro.llegar();
    await montar(1);
    await vi.advanceTimersByTimeAsync(4000);
    viaje?.soltar();
    await montar(1);
    pedidas[1]?.llega();
    await vi.advanceTimersByTimeAsync(100);
    expect(fotoLista(lugarDe(rutaDe(RONDA), -1))).toBeNull();
    pedidas[2]?.falla();
    await vi.advanceTimersByTimeAsync(1000);
    expect(actual().querySelectorAll(".mi-plano > svg path")).toHaveLength(6);
    expect(actual().hasAttribute("data-foto")).toBe(false);
    expect(pedidas).toHaveLength(3);
  });
});

describe("antes de la espera", () => {
  /** La herramienta baja el micro, y con él las imágenes. */
  async function abrir(): Promise<void> {
    history.replaceState(null, "", "/?espera=micro");
    const { precargarEsperaViva } = await import("../index");
    await precargarEsperaViva();
    await vi.advanceTimersByTimeAsync(200);
  }
  async function quePasen(cuantas: number): Promise<void> {
    for (let i = 0; i < cuantas; i++) {
      pedidas[i]?.llega();
      await vi.advanceTimersByTimeAsync(100);
    }
  }
  afterEach(() => {
    history.replaceState(null, "", "/");
    sessionStorage.clear();
  });

  it("con la herramienta abierta bajan todas, de a una, y la espera empieza con su imagen puesta", async () => {
    document.body.dataset.vista = "app";
    await abrir();
    expect(pedidas).toHaveLength(1);
    await quePasen(LUGARES.length);
    expect(cuales()).toEqual([...LUGARES]);
    await montar(3);
    expect(actual().hasAttribute("data-foto")).toBe(true);
    expect(pedidas).toHaveLength(LUGARES.length);
  });

  it("en un celular se adelantan las chicas, y el viaje trae la grande de los lugares por donde pasa", async () => {
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("innerHeight", 844);
    vi.stubGlobal("devicePixelRatio", 3);
    document.body.dataset.vista = "app";
    await abrir();
    await quePasen(LUGARES.length);
    expect(pedidas.map((p) => p.src).every((src) => src.includes("-celular.webp"))).toBe(true);
    await montar(2);
    // Empieza con su imagen puesta, y se afina sola.
    expect(actual().style.getPropertyValue("--foto")).toContain("-celular.webp");
    expect(pedidas.at(-1)?.src).toContain(`/${actual().dataset.lugar}-celular-g.webp`);
    pedidas.at(-1)?.llega();
    await vi.advanceTimersByTimeAsync(10);
    expect(actual().style.getPropertyValue("--foto")).toContain("-celular-g.webp");
  });

  it("una espera explícita no pierde el aviso aunque la vista todavía no haya cambiado", async () => {
    document.body.dataset.vista = "portada";
    history.replaceState(null, "", "/?espera=micro");
    const { alLlegarLaEspera, cargarEsperaViva } = await import("../index");
    const aviso = vi.fn();
    alLlegarLaEspera(aviso);
    await cargarEsperaViva();
    await vi.advanceTimersByTimeAsync(200);
    expect(aviso).toHaveBeenCalledTimes(1);
    expect([...pedidas, ...delMicro]).toHaveLength(0);
    document.body.dataset.vista = "app";
    await vi.advanceTimersByTimeAsync(200);
    expect(pedidas).toHaveLength(1);
  });

  it("la portada tampoco adelanta el módulo del viaje", async () => {
    document.body.dataset.vista = "portada";
    await abrir();
    const { esperaVivaLista, cargarEsperaViva } = await import("../index");
    expect(esperaVivaLista()).toBe(false);
    document.body.dataset.vista = "app";
    await cargarEsperaViva();
    expect(esperaVivaLista()).toBe(true);
  });

  it("quien lee la portada no baja ninguna hasta que abre la herramienta", async () => {
    document.body.dataset.vista = "portada";
    await abrir();
    expect([...pedidas, ...delMicro]).toHaveLength(0);
    document.body.dataset.vista = "app";
    await vi.advanceTimersByTimeAsync(200);
    expect(pedidas).toHaveLength(1);
  });

  it("primero baja el micro, que se ve en todos los lugares, y si se cuelga los lugares no se quedan sin bajar", async () => {
    microColgado = true;
    await abrir();
    expect(delMicro.map((s) => /micro\/(\w+)/.exec(s)?.[1])).toEqual(["0"]);
    expect(pedidas).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(pedidas).toHaveLength(1);
  });

  it("a quien cuida sus datos se le adelanta el micro y ningún lugar", async () => {
    cuidaSusDatos(true);
    await abrir();
    expect(delMicro).toHaveLength(2);
    expect(pedidas).toHaveLength(0);
  });

  it.each([
    ["con poca red", () => cuidaSusDatos(false, "3g")],
    ["con menos movimiento, donde se ve un solo lugar", () => void (reducido = true)],
  ])("%s tampoco: van solo las de su viaje", async (_, poner) => {
    poner();
    await abrir();
    expect(delMicro).toHaveLength(2);
    expect(pedidas).toHaveLength(0);
  });

  it("desde que se toca Sellar no se adelanta ninguna más: la red queda para el sello y el juego", async () => {
    document.body.dataset.vista = "app";
    await abrir();
    const { frenarElAdelanto } = await import("../index");
    frenarElAdelanto();
    pedidas[0]?.llega();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(pedidas).toHaveLength(1);
    expect(readFileSync("src/ui/freeze.ts", "utf8")).toMatch(/marcarTocoSellar\(true\);\n {2}frenarElAdelanto\(\);/);
  });

  it("también si el toque llegó antes que el micro", async () => {
    document.body.dataset.vista = "app";
    const { frenarElAdelanto } = await import("../index");
    frenarElAdelanto();
    await abrir();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(delMicro).toHaveLength(2);
    expect(pedidas).toHaveLength(0);
  });

  it("con el viaje en marcha manda su orden", async () => {
    await abrir();
    await montar(3);
    pedidas[0]?.llega();
    await quePasen(6);
    const delViaje = [-3, -2, -1].map((t) => lugarDe(rutaDe(RONDA), t));
    expect(new Set(cuales())).toEqual(new Set([LUGARES[0], ...delViaje]));
  });
});
