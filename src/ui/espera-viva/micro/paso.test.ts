// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LETRERO } from "./bus";
import type { Compas } from "./pulso";
import { FINAL_S, lugarDe, LUGARES, rutaDe, TRAMO_S } from "./ruta";

/**
 * El paso de un lugar a otro (#853), montado de verdad: que sea un solo viaje, que se mueva solo lo que el navegador mueve sin trabarse, que
 * caiga al compás si hay música, y que después no quede nada.
 */
vi.mock("../../../personajes/retrato", () => ({ copiaDelRetrato: () => null, hayRetratos: () => false, pedirRetratos: () => Promise.resolve([]) }));

const RONDA = 25_000_000, RUTA = rutaDe(RONDA), PASO = 3_200;
interface Va {
  readonly el: Element;
  readonly cuadros: Keyframe[];
  readonly opciones: KeyframeAnimationOptions;
  cancelada: boolean;
}
let van: Va[] = [], pedidas: string[] = [], llegaElCerro = true, enteroElCerro = true, avisan = true, quieto = false, viaje: ReturnType<typeof import("./index").montarViaje> | null = null;
let modulo: typeof import("./index"), lugares: typeof import("./lugares"), bus: typeof import("./bus");

const uno = (s: string): HTMLElement | null => document.querySelector<HTMLElement>(s);
const todos = (s: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(s)];
const puestos = (): (string | undefined)[] => todos(".mi-lugar").map((l) => l.dataset.lugar);
const sigue = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
/** Las que mueven algo que cumple con ese selector. */
const de = (s: string): Va[] => van.filter((v) => v.el.matches(s));
const lados = (v: Va): number[] => v.cuadros.map((c) => parseFloat(String(c.translate)));
/** Qué cambia, y desde y hasta cuándo, en milésimos del paso: la demora va adentro de los cuadros. */
const cambio = (v: Va | undefined): { opacidad: unknown[]; desde: number; hasta: number } => {
  const [de, sale, llega, a] = v?.cuadros ?? [], en = (c: Keyframe | undefined): number => Number(v?.opciones.delay ?? 0) + Number(c?.offset) * Number(v?.opciones.duration);
  expect([sale?.opacity, llega?.opacity]).toEqual([de?.opacity, a?.opacity]);
  return { opacidad: [de?.opacity, a?.opacity], desde: en(sale), hasta: en(llega) };
};

/** Monta el viaje con `tramos` lugares por delante. */
function montar(tramos = 2, compas?: () => Compas | null, ronda = RONDA): void {
  document.body.innerHTML = `<div class="espera"><div class="espera-top"></div></div>`;
  viaje = modulo.montarViaje(uno(".espera") as HTMLElement, { ronda, nombres: Array.from({ length: 12 }, (_, i) => `Persona${i} Apellido${i}`), premio: "", compas });
  viaje.faltan(FINAL_S + TRAMO_S * tramos + 0.5);
}
/** Lo monta y lo deja en pleno paso del primer lugar al segundo. */
async function enPlenoPaso(ronda = RONDA): Promise<void> {
  montar(2, undefined, ronda);
  await sigue(TRAMO_S * 1_000 - 200);
  expect(puestos()).toHaveLength(1);
  van = [];
  await sigue(300);
}

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  [van, pedidas, llegaElCerro, enteroElCerro, avisan, quieto] = [[], [], true, true, true, false];
  vi.stubGlobal("innerWidth", 1366);
  vi.stubGlobal("innerHeight", 768);
  window.matchMedia = ((q: string) => ({ matches: quieto && q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
  Element.prototype.animate = function (this: Element, cuadros: Keyframe[], opciones: KeyframeAnimationOptions) {
    const va: Va = { el: this, cuadros, opciones, cancelada: false }, suya = { onfinish: null as (() => void) | null, cancel: () => void (va.cancelada = true) };
    van.push(va);
    if (avisan) setTimeout(() => va.cancelada || suya.onfinish?.(), Number(opciones.duration) + Number(opciones.delay ?? 0));
    return suya as unknown as Animation;
  } as unknown as typeof Element.prototype.animate;
  vi.spyOn(HTMLImageElement.prototype, "src", "set").mockImplementation(function (this: HTMLImageElement, src) {
    pedidas.push(src);
    if (src.includes("camino") && !llegaElCerro) queueMicrotask(() => this.onerror?.(new Event("error")));
  });
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockImplementation(() => (llegaElCerro ? 720 : 0));
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockImplementation(() => enteroElCerro);
  [modulo, lugares, bus] = await Promise.all([import("./index"), import("./lugares"), import("./bus")]);
});
afterEach(() => {
  viaje?.soltar();
  viaje = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, "animate");
  Reflect.deleteProperty(navigator, "deviceMemory");
  document.body.innerHTML = "";
});

describe("el paso de un lugar a otro", () => {
  it("es un solo viaje: los dos lugares están a la vez, con el cerro entre ellos, y al terminar queda uno", async () => {
    await enPlenoPaso();
    expect(puestos()).toEqual([lugarDe(RUTA, -2), lugarDe(RUTA, -1)]);
    expect(uno(".mi-lugares")?.firstElementChild).toBe(uno(".mi-camino"));
    // El que se va sale por la izquierda, y el que llega ocupa su lugar: van siempre a la misma distancia.
    const [seVa, llega] = de(".mi-cerca"), [cerro] = de(".mi-camino");
    expect(lados(seVa as Va)[0]).toBe(0);
    expect(lados(llega as Va)[1]).toBe(0);
    expect(lados(llega as Va)[0]).toBe(-(lados(seVa as Va)[1] ?? NaN));
    expect(lados(cerro as Va)).toEqual(lados(seVa as Va));
    // El cielo cambia de a poco, durante todo el paso.
    const [cielo] = de(".mi-cielo");
    expect(cielo?.cuadros.map((c) => c.opacity)).toEqual([0, 0, 1, 1]);
    expect(Number(cielo?.cuadros[2]?.offset) - Number(cielo?.cuadros[1]?.offset)).toBeGreaterThan(0.75);
    await sigue(PASO);
    expect(puestos()).toEqual([lugarDe(RUTA, -1)]);
    expect(uno(".mi-camino")).toBeNull();
    expect(van.filter((v) => v.el.closest(".mi-lugares")).every((v) => v.cancelada)).toBe(true);
  });

  it("se mueve solo lo que el navegador mueve sin trabarse", async () => {
    await enPlenoPaso();
    const mueven = new Set(van.flatMap((v) => v.cuadros.flatMap((c) => Object.keys(c))));
    // Cuándo y con qué curva no es algo que se mueva.
    for (const como of ["offset", "easing"]) mueven.delete(como);
    expect([...mueven].sort()).toEqual(["opacity", "rotate", "translate"]);
  });

  it("el micro no frena ni salta: su fila no se toca, y la calle y las ruedas terminan donde estaban", async () => {
    await enPlenoPaso();
    expect(de(".mi-fila, .mi-micro, .mi-brinco")).toEqual([]);
    const u = parseFloat(uno(".mi")?.style.getPropertyValue("--u") ?? ""), rayas = de(".mi-rayas").filter((v) => "translate" in (v.cuadros[0] ?? {})), ruedas = de(".mi-gira");
    // Las rayas se repiten cada 28 unidades del micro, y una rueda cada vuelta entera.
    expect(rayas).toHaveLength(2);
    for (const r of rayas) expect((-(lados(r)[1] ?? NaN) / (28 * u)) % 1).toBeCloseTo(0);
    expect(ruedas.length).toBeGreaterThanOrEqual(2);
    for (const r of ruedas) expect(parseFloat(String(r.cuadros[1]?.rotate)) % 360).toBe(0);
    // La calle avanza lo mismo que la goma: dos rayas por vuelta.
    expect(-(lados(rayas[0] as Va)[1] ?? NaN) / (28 * u) / (parseFloat(String(ruedas[0]?.cuadros[1]?.rotate)) / 360)).toBe(2);
  });

  it("nada que se mueva solo va adentro de algo que se funde: la página lo haría a mano, sesenta veces por segundo", async () => {
    await enPlenoPaso();
    const css = readFileSync("src/ui/espera-viva/micro/micro.css", "utf8");
    // La calle se funde lisa. Sus rayas van al lado, y se funden aparte hasta lo mismo que dice la hoja.
    expect(css).not.toMatch(/\.mi-calle::(before|after)/);
    expect(todos(".mi-calle").map((c) => c.childElementCount)).toEqual([0, 0]);
    expect(todos(".mi-calle + .mi-rayas")).toHaveLength(2);
    const enLaHoja = [...css.matchAll(/\.mi-rayas \{[^}]*[; ]opacity: ([.\d]+)/g)].map((m) => Number(m[1]));
    expect(enLaHoja).toEqual([0.75]);
    const seFunden = de(".mi-rayas").filter((v) => "opacity" in (v.cuadros[0] ?? {}));
    expect(seFunden.map((v) => v.cuadros.at(-1)?.opacity)).toEqual(enLaHoja);
  });

  it("lo que se corre dice sus dos puntas en píxeles, también los nombres de los lugares", async () => {
    await enPlenoPaso();
    const corren = van.filter((v) => v.cuadros.some((c) => "translate" in c));
    expect(corren.some((v) => v.el.matches(".mi-nombre"))).toBe(true);
    for (const v of corren) for (const c of v.cuadros) expect(String(c.translate), v.el.className).toMatch(/^-?[\d.]+px -?[\d.]+px$/);
  });

  it("todo lo del paso arranca y termina con él: lo que va por su cuenta le cuesta varios cuadros más a un celular", async () => {
    for (const tramo of [-1, -2]) for (const lugar of ["uyuni", "acolman"]) {
      // Con agua y sin ella, y de noche a día: ahí se mueven también el reflejo y los faros.
      await enPlenoPaso(Array.from({ length: 199 }, (_, i) => RONDA + i).find((r) => lugarDe(rutaDe(r), tramo) === lugar) as number);
      expect(van.length).toBeGreaterThan(15);
      for (const v of van) expect([v.el.className, v.opciones.delay ?? 0, v.opciones.duration]).toEqual([v.el.className, 0, PASO]);
      viaje?.soltar();
    }
    // Y lo que cambia con el lugar no se anima por la hoja, que lo haría con su propio reloj.
    const css = readFileSync("src/ui/espera-viva/micro/micro.css", "utf8");
    for (const que of ["luz", "aire", "reflejo", "nombre"]) for (const [, regla] of css.matchAll(new RegExp(`(?:^|\\n)\\.mi-${que} \\{([^}]*)\\}`, "g"))) expect(regla, que).not.toContain("transition");
  });

  it("los faros se apagan de a poco al llegar a un lugar de día, y donde sigue siendo de noche no se tocan", async () => {
    const dia = (r: number, tramo: number): boolean => !!lugares.LUGAR[lugarDe(rutaDe(r), tramo)].dia, busca = (antes: boolean, despues: boolean): number =>
      Array.from({ length: 199 }, (_, i) => RONDA + i).find((r) => dia(r, -2) === antes && dia(r, -1) === despues) as number;
    for (const [antes, despues, opacidad] of [[false, true, [1, 0]], [true, false, [0, 1]]] as const) {
      await enPlenoPaso(busca(antes, despues));
      const luces = de(".mi-luz");
      expect(luces.length).toBeGreaterThan(0);
      for (const l of luces) expect(cambio(l)).toEqual({ opacidad, desde: 500, hasta: 2_300 });
      expect(uno("[data-cerca]")?.style.getPropertyValue("--faros")).toBe(despues ? "0" : "1");
      viaje?.soltar();
    }
    await enPlenoPaso(busca(false, false));
    expect(de(".mi-luz")).toEqual([]);
  });

  it("la luz del lugar acompaña al micro: la de antes se va mientras llega la nueva", async () => {
    await enPlenoPaso();
    const suyas = todos("[data-cerca] .mi-aire");
    expect(suyas.map((a) => a.style.getPropertyValue("--aire"))).toEqual(["", lugares.LUGAR[lugarDe(RUTA, -2)].calle[0]]);
    await sigue(PASO);
    expect(todos("[data-cerca] .mi-aire")).toHaveLength(1);
  });

  it("el reflejo del micro llega con el agua y se va con ella", async () => {
    const conAgua = (tramo: number): number => Array.from({ length: 99 }, (_, i) => RONDA + i).find((r) => lugarDe(rutaDe(r), tramo) === "uyuni") as number;
    await enPlenoPaso(conAgua(-1));
    const [llega] = de("[data-cerca] > .mi-reflejo");
    expect(cambio(llega).opacidad).toEqual([0, 0.34]);
    expect(cambio(llega).desde).toBeGreaterThan(PASO * 0.4);
    viaje?.soltar();
    await enPlenoPaso(conAgua(-2));
    expect(todos("[data-cerca] > .mi-reflejo")).toHaveLength(1);
    expect(cambio(de("[data-cerca] > .mi-reflejo")[0]).opacidad).toEqual([0.34, 0]);
    await sigue(PASO);
    expect(todos(".mi-reflejo")).toHaveLength(0);
  });

  it.each([
    ["en un equipo que apenas puede", () => void Object.defineProperty(navigator, "deviceMemory", { value: 2, configurable: true }), 0],
    ["si el cerro no llegó", () => void (llegaElCerro = false), 2],
    ["si el cerro está a medio bajar, aunque ya se sepa cuánto mide", () => void (enteroElCerro = false), 1],
  ])("%s, es un fundido igual de suave: nada cruza la pantalla", async (_, pasa, veces) => {
    pasa();
    await enPlenoPaso();
    expect(puestos()).toHaveLength(2);
    expect(uno(".mi-camino")).toBeNull();
    expect(van.filter((v) => v.el.closest(".mi-lugares")).flatMap((v) => v.cuadros).every((c) => !("translate" in c))).toBe(true);
    expect(de(".mi-cerca").map((v) => [v.cuadros[0]?.opacity, v.cuadros.at(-1)?.opacity])).toEqual([[0, 1], [1, 0]]);
    // El cerro que falló se vuelve a pedir recién en el lugar que sigue, y donde no se usa no se pide.
    expect(pedidas.filter((s) => s.includes("camino"))).toHaveLength(veces);
    await sigue(PASO);
    expect(puestos()).toHaveLength(1);
  });

  it("si cambia el tamaño de la pantalla en pleno paso, termina ya y nada queda corrido", async () => {
    await enPlenoPaso();
    vi.stubGlobal("innerWidth", 390);
    window.dispatchEvent(new Event("resize"));
    expect(puestos()).toEqual([lugarDe(RUTA, -1)]);
    expect(uno(".mi-camino")).toBeNull();
    expect(van.filter((v) => v.el.matches(".mi-cerca, .mi-camino, .mi-gira")).every((v) => v.cancelada)).toBe(true);
    // El nombre nuevo ya se lee: su entrada esperaba casi hasta la mitad del paso, y al girar el celular el cielo quedaba sin nombre.
    expect(van.filter((v) => v.el === uno(".mi-nombre")).map((v) => v.cancelada)).toEqual([true]);
  });

  it("al volver a la pestaña no hay nombres ni luces encimados, aunque ningún fundido haya avisado que terminó", async () => {
    avisan = false;
    montar(6);
    for (let t = 0; t < TRAMO_S * 5_000; t += 100) {
      await sigue(100);
      expect(todos(".mi-nombre").length).toBeLessThanOrEqual(2);
      expect(todos("[data-cerca] .mi-aire").length).toBeLessThanOrEqual(2);
    }
    expect(van.filter((v) => v.el.matches(".mi-nombre")).length).toBeGreaterThan(6);
    // Con la pestaña escondida nadie mira: el lugar cambia sin el paso.
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const antes = puestos().at(-1);
    await sigue(PASO);
    for (let t = 0; t < TRAMO_S * 1_000; t += 100) {
      await sigue(100);
      expect(puestos()).toHaveLength(1);
      expect(todos(".mi-nombre")).toHaveLength(1);
    }
    expect(puestos().at(-1)).not.toBe(antes);
  });

  it("nada del lugar que se va queda por delante del que llega: la bruma de la orilla es del paisaje, y la calle no sobresale", () => {
    const css = readFileSync("src/ui/espera-viva/micro/micro.css", "utf8");
    // El paisaje va por detrás del cerro y se mueve entero. La calle del que se va queda debajo de la nueva, que la tapa solo donde es calle.
    expect(css).toMatch(/\[data-espejo\] \.mi-cerca::after \{[^}]*var\(--orilla\)/);
    expect(css).not.toContain(".mi-calle::before");
    expect(css).not.toMatch(/\.mi-calle[^{]*\{[^}]*bottom: calc\(100%/);
    document.body.innerHTML = `<div>${lugares.paisaje("uyuni")}</div>`;
    expect(uno(".mi-cerca")?.closest<HTMLElement>("[style*='--orilla']")?.style.getPropertyValue("--orilla")).toBe(lugares.LUGAR.uyuni.calle[0]);
  });

  it("si sale el juego en pleno paso, se va con lo que hay y no queda ningún reloj", async () => {
    await enPlenoPaso();
    viaje?.llegar();
    // Lo que venía cruzando sigue: no hay un salto justo cuando se entra.
    expect(puestos()).toHaveLength(2);
    await sigue(modulo.SALIDA_MS);
    expect(uno(".mi")).toBeNull();
    // Lo que ya estaba en la red se da por perdido, de a una, en menos de un minuto.
    await sigue(60_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("si se cierra en pleno paso, tampoco", async () => {
    await enPlenoPaso();
    viaje?.soltar();
    expect(uno(".mi")).toBeNull();
    await sigue(60_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("con menos movimiento se queda en un solo lugar y nada se anima", async () => {
    quieto = true;
    montar(3);
    await sigue(TRAMO_S * 2_500);
    expect(puestos()).toEqual([RUTA[0]]);
    expect(van).toEqual([]);
    expect(pedidas.some((s) => s.includes("camino"))).toBe(false);
  });
});

describe("el nombre del lugar", () => {
  it("entra entero, como una palabra: ninguna letra va por su cuenta", async () => {
    const vistos = new Set<string>();
    montar(8);
    for (let i = 0; i < 8; i++) {
      await sigue(PASO + 400);
      const nombre = uno(".mi-nombre") as HTMLElement, dice = nombre.textContent ?? "";
      vistos.add(dice);
      expect([...nombre.children].map((b) => b.textContent)).toEqual(dice.split(" "));
      expect([...nombre.children].map((b) => (b as HTMLElement).dataset.l)).toEqual(dice.split(" "));
      expect(nombre.querySelectorAll("b *")).toHaveLength(0);
      expect(todos(".mi-nombre")).toHaveLength(1);
      await sigue(TRAMO_S * 1_000 - PASO - 400);
    }
    expect([...vistos].sort()).toEqual(LUGARES.map((l) => lugares.LUGAR[l].nombre).sort());
  });

  it("el de antes se va primero, y recién después entra el nuevo", async () => {
    await enPlenoPaso();
    const [antes, nuevo] = todos(".mi-nombre").reverse().map((el) => van.filter((v) => v.el === el).at(-1) as Va);
    expect(cambio(antes).hasta).toBeLessThan(cambio(nuevo).desde);
    expect(cambio(nuevo).opacidad).toEqual([0, 1]);
  });
});

describe("el letrero del micro", () => {
  it.each(LUGARES)("dice %s con letras de verdad, y entra entero", (id) => {
    const nombre = lugares.LUGAR[id].nombre, caja = document.createElement("div");
    caja.innerHTML = bus.letreroSvg(nombre);
    expect(caja.querySelector("text.mi-dice")?.textContent).toBe(nombre);
    const letra = bus.letraDelLetrero(nombre), [x, y] = bus.enElLetrero(letra);
    expect(letra * [...nombre].length * 0.6).toBeLessThanOrEqual(LETRERO.ancho - 2 + 0.05);
    expect(x).toBe(LETRERO.x + LETRERO.ancho / 2);
    // Ni las mayúsculas ni la cola de una y se salen del cartel.
    expect(y - letra * 0.72).toBeGreaterThan(LETRERO.y);
    expect(y + letra * 0.22).toBeLessThan(LETRERO.y + LETRERO.alto);
    // Y se lee: nueve píxeles y medio donde el micro es más chico.
    expect(letra * modulo.SE_LEE).toBeGreaterThanOrEqual(9.5);
  });

  it("donde el micro es tan chico que no se leería van luces, y donde se lee va el nombre", () => {
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("innerHeight", 844);
    montar();
    expect(uno(".mi")?.hasAttribute("data-sin-letrero")).toBe(false);
    viaje?.soltar();
    vi.stubGlobal("innerWidth", 200);
    vi.stubGlobal("innerHeight", 400);
    montar();
    expect(uno(".mi")?.hasAttribute("data-sin-letrero")).toBe(true);
    expect(uno(".mi-destino .mi-guirnalda")).not.toBeNull();
  });

  it("nunca se ven el nombre y las luces a la vez, tampoco en la parada, que no es parte del viaje", async () => {
    const hoja = document.createElement("style"), seVe = (s: string): boolean => getComputedStyle(uno(s) as Element).display !== "none";
    hoja.textContent = [...readFileSync("src/ui/espera-viva/micro/micro.css", "utf8").matchAll(/^[^\n{]*\.mi-guirnalda[^\n{]*\{[^}]*\}$/gm)].map((m) => m[0]).join("\n");
    expect(hoja.textContent).not.toBe("");
    document.head.append(hoja);
    const { montarParada } = await import("../../mundo/parada");
    document.body.innerHTML = `<div class="lugar"></div>`;
    const parada = montarParada(uno(".lugar") as HTMLElement, { seVe: () => false });
    parada.pintar([]);
    expect(uno(".mi-destino")?.textContent).toBe("Vamos");
    expect([seVe(".mi-dice"), seVe(".mi-guirnalda")]).toEqual([true, false]);
    parada.soltar();
    montar();
    for (const chico of [false, true]) {
      uno(".mi")?.toggleAttribute("data-sin-letrero", chico);
      expect([seVe(".mi-dice"), seVe(".mi-guirnalda")]).toEqual([!chico, chico]);
    }
    hoja.remove();
  });
});

describe("al compás de la música", () => {
  const PULSO = 480, FRASE = PULSO * 8;
  /** Cuándo cambió algo, mirándolo cada 10 ms. */
  async function cuandoCambia(que: () => unknown, ms: number): Promise<number[]> {
    const cambios: number[] = [];
    for (let antes = que(), t = 0; t < ms; t += 10) {
      await sigue(10);
      const ahora = que();
      if (ahora !== antes) cambios.push(performance.now());
      antes = ahora;
    }
    return cambios;
  }
  /** Lo que pasó desde el último compás de `cada` milisegundos. */
  const tarde = (cuando: number, desde: number, cada: number): number => (((cuando - desde) % cada) + cada) % cada;

  it("el lugar cambia al empezar una frase, cada saludo cae en un pulso, y el micro se hamaca con ella", async () => {
    const desde = performance.now() - 1_234;
    montar(4, () => ({ desde, pulsoMs: PULSO, pulsosPorFrase: 8 }));
    expect(uno(".mi")?.style.getPropertyValue("--pulso")).toBe(`${PULSO}ms`);
    const ids: number[] = [], saludos: number[] = [];
    let lugar = puestos().at(-1), globo = uno(".mi-globo");
    for (let t = 0; t < TRAMO_S * 3_500; t += 10) {
      await sigue(10);
      if (puestos().at(-1) !== lugar) ids.push(performance.now());
      lugar = puestos().at(-1);
      const este = uno(".mi-globo");
      if (este && este !== globo) saludos.push(performance.now());
      globo = este;
    }
    expect(ids.length).toBeGreaterThanOrEqual(3);
    for (const c of ids) expect(tarde(c, desde, FRASE)).toBeLessThanOrEqual(50);
    expect(saludos.length).toBeGreaterThanOrEqual(12);
    for (const c of saludos) expect(tarde(c, desde, PULSO)).toBeLessThanOrEqual(50);
  });

  it("si la música cambia de lugar, el micro y su gente se acomodan ya, y por unos milésimos no se toca nada", async () => {
    // Con un saludo se acomoda siempre: acá se mira el rato entre uno y otro.
    const brinca = { animationName: "mi-brinco", startTime: 0 }, respira = { animationName: "mi-respira", startTime: 0 }, nube = { animationName: "mi-anda", startTime: 0 };
    Object.assign(Element.prototype, { getAnimations: () => [brinca, respira, nube] });
    try {
      for (const [salto, seAcomoda] of [[PULSO * 16 + 9, false], [PULSO * 16 + 200, true]] as const) {
        let desde = performance.now();
        montar(2, () => ({ desde, pulsoMs: PULSO, pulsosPorFrase: 8 }));
        // Recién saludó alguien: el que sigue está a dos pulsos.
        for (const antes = uno(".mi-globo"); uno(".mi-globo") === antes || !uno(".mi-globo");) await sigue(10);
        const estaba = desde, saluda = uno(".mi-globo");
        expect([brinca.startTime, respira.startTime, nube.startTime]).toEqual([estaba, estaba, 0]);
        desde += salto;
        await sigue(PULSO + 20);
        expect(uno(".mi-globo")).toBe(saluda);
        expect([brinca.startTime, respira.startTime]).toEqual(seAcomoda ? [desde, desde] : [estaba, estaba]);
        viaje?.soltar();
      }
    } finally {
      Reflect.deleteProperty(Element.prototype, "getAnimations");
    }
  });

  it("ningún paso queda a medias cuando sale el juego", async () => {
    for (let corrida = 0; corrida < FRASE; corrida += 640) {
      const desde = performance.now() - corrida;
      montar(2, () => ({ desde, pulsoMs: PULSO, pulsosPorFrase: 8 }));
      const sale = performance.now() + (FINAL_S + TRAMO_S * 2) * 1_000, cambios = await cuandoCambia(() => puestos().at(-1), (FINAL_S + TRAMO_S * 2) * 1_000 - 50);
      for (const c of cambios) expect(sale - c).toBeGreaterThan(3_600);
      viaje?.soltar();
    }
  });

  it("si la música empieza, cambia o se corta en pleno viaje, el viaje sigue y nunca vuelve atrás", async () => {
    let suena: Compas | null = null;
    montar(5, () => suena);
    const vistos = [puestos().at(-1)], mira = async (ms: number): Promise<void> => {
      for (let t = 0; t < ms; t += 50) {
        await sigue(50);
        if (puestos().at(-1) !== vistos.at(-1)) vistos.push(puestos().at(-1));
      }
    };
    expect(uno(".mi")?.style.getPropertyValue("--pulso")).toBe("");
    await mira(4_000);
    suena = { desde: performance.now() - 200, pulsoMs: 300, pulsosPorFrase: 16 };
    await mira(9_000);
    expect(uno(".mi")?.style.getPropertyValue("--pulso")).toBe("600ms");
    suena = { desde: performance.now() - 100, pulsoMs: 700, pulsosPorFrase: 4 };
    await mira(9_000);
    suena = null;
    await mira(9_000);
    expect(uno(".mi")?.style.getPropertyValue("--pulso")).toBe("");
    expect(vistos).toEqual([-5, -4, -3, -2, -1].map((t) => lugarDe(RUTA, t)));
  });

  it("sin música va con su propio reloj, igual con la pregunta que sin ella", async () => {
    const veces: number[][] = [];
    for (const compas of [undefined, () => null]) {
      montar(3, compas);
      const empieza = performance.now();
      veces.push((await cuandoCambia(() => puestos().at(-1), TRAMO_S * 2_500)).map((c) => c - empieza));
      viaje?.soltar();
    }
    expect(veces[0]).toHaveLength(2);
    expect(veces[1]).toEqual(veces[0]);
    expect((veces[0]?.[1] ?? 0) - (veces[0]?.[0] ?? 0)).toBe(TRAMO_S * 1_000);
  });
});
