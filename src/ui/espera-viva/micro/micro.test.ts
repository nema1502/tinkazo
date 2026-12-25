// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { distancia } from "../../../ayuda-de-pruebas-color";
import { separaElPelo } from "../../../ayuda-de-pruebas-figura";
import { ADENTRO, ASIENTO, PINTURAS, PLACA, u as en, VENTANILLA } from "./bus";
import { letrasDe, lugarDelNombre, montarViaje, premiosDe, SALIDA_MS, type DatosDelMicro, type Viaje } from "./index";
import { clavesDeLista } from "../../../personajes/lista";
import { figuraSvg } from "../../../personajes/svg";
import { A_LA_VISTA, ALTO, ANCHO, CABLE, COPIAS, filaDe, hojaDe, LUGAR, paisaje, SALE, siluetaDe } from "./lugares";
import { LETRERO } from "./medidas";
import { MARGEN } from "./paso";
import { FINAL_S, LUGARES, TRAMO_S } from "./ruta";

/** El viaje en micro, montado de verdad: qué hay en la página en cada momento y qué queda cuando se va. Acá no hay 3D: cada quien va con su figura. */
vi.mock("../../../personajes/retrato", () => ({ copiaDelRetrato: () => null, hayRetratos: () => false, pedirRetratos: () => Promise.resolve([]) }));

let reducido = false;
let viaje: Viaje | null = null;
const uno = (s: string): HTMLElement | null => document.querySelector<HTMLElement>(s);
const todos = (s: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(s)];
const gente = (n: number): string[] => Array.from({ length: n }, (_, i) => `Persona${i} Apellido${i}`);

function montar(nombres: string[], falta = FINAL_S + TRAMO_S, mas: Partial<DatosDelMicro> = {}): HTMLElement {
  document.body.innerHTML = `<div class="espera"><div class="espera-top"></div><div class="espera-reloj">Falta un momento</div></div>`;
  const capa = uno(".espera") as HTMLElement;
  viaje = montarViaje(capa, { ronda: 25_000_000, nombres, premio: "Polera", ...mas });
  // Los segundos llegan enteros: con uno solo se toma el medio.
  viaje.faltan(falta + 0.5);
  return capa;
}

beforeEach(() => {
  vi.useFakeTimers();
  reducido = false;
  window.matchMedia = ((q: string) => ({ matches: reducido && q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
  document.documentElement.lang = "es";
});
afterEach(() => {
  viaje?.soltar();
  viaje = null;
  vi.useRealTimers();
  document.body.innerHTML = "";
  history.replaceState(null, "", "/");
});

describe("el viaje en la página", () => {
  it("va detrás de la capa, escondido para el lector de pantalla, y no toca sus palabras", () => {
    const capa = montar(gente(25));
    const mi = uno(".mi") as HTMLElement;
    expect(mi.nextElementSibling).toBe(capa);
    expect(mi.getAttribute("aria-hidden")).toBe("true");
    expect(capa.textContent).toBe("Falta un momento");
    expect(capa.querySelector(".mi, .mi-globo")).toBeNull();
    expect(mi.querySelector("[aria-live], [role]")).toBeNull();
  });

  it("se asoman de a una, con su nombre corto, y después queda el micro entero sin nada encima", async () => {
    montar(gente(25));
    const vistos: string[] = [];
    for (let ms = 0; ms < TRAMO_S * 1000; ms += 100) {
      await vi.advanceTimersByTimeAsync(100);
      expect(todos(".mi-globo").length).toBeLessThanOrEqual(1);
      expect(todos("[data-hola]").length).toBe(todos(".mi-globo").length);
      const dice = uno(".mi-globo")?.textContent;
      if (dice && vistos.at(-1) !== dice) vistos.push(dice);
    }
    expect(vistos).toEqual([20, 21, 22, 23, 24].map((i) => `Hola, Persona${i} Apellido${i}`));
    expect(uno(".mi-globo")).toBeNull();
    expect(uno("[data-cerca]")).not.toBeNull();
  });

  it("el nombre entra entero donde se ve, y su pico queda siempre sobre el globo", () => {
    expect(lugarDelNombre(160, 100, 320)).toEqual({ corre: 0, pico: -0 });
    // Contra un borde se corre lo justo, y el pico sigue sobre quien saluda.
    expect(lugarDelNombre(45, 100, 320)).toEqual({ corre: 15, pico: -15 });
    expect(lugarDelNombre(300, 100, 320)).toEqual({ corre: -40, pico: 24 });
    for (let x = 0; x <= 320; x += 5) {
      const { corre, pico } = lugarDelNombre(x, 170, 198), medio = x + corre;
      expect(medio - 85).toBeGreaterThanOrEqual(0);
      expect(medio + 85).toBeLessThanOrEqual(198);
      expect(Math.abs(pico)).toBeLessThanOrEqual(85 - 16);
    }
  });

  it("la gente se separa de lo que tiene detrás: de la sombra de adentro por la luz, y del asiento violeta por el color", () => {
    expect(separaElPelo(ADENTRO)).toBeGreaterThanOrEqual(3);
    // Desde 10 se nota de un vistazo.
    expect(separaElPelo(ASIENTO, distancia)).toBeGreaterThan(30);
  });

  it("cada quien entra entero de costado a costado en su ventanilla, con su sombrero", () => {
    const regla = /:is\(\.mi-gente, \.mi-asoma\) > \.fig \{([^}]*)\}/.exec(readFileSync("src/ui/espera-viva/micro/micro.css", "utf8"))?.[1] ?? "";
    const izquierda = Number(/left: (-?[\d.]+)%/.exec(regla)?.[1]), ancho = Number(/width: ([\d.]+)%/.exec(regla)?.[1]);
    expect(izquierda).toBeGreaterThanOrEqual(0);
    expect(izquierda + ancho).toBeLessThanOrEqual(100);
    expect(izquierda * 2 + ancho).toBeCloseTo(100);
  });

  it("quien saluda se agacha adentro, y sale por la ventanilla una copia suya, cortada al ras: nunca salta de atrás del marco a adelante", async () => {
    montar(gente(25));
    await vi.advanceTimersByTimeAsync(500);
    const adentro = uno("[data-hola]") as HTMLElement, afuera = uno(".mi-asoma") as HTMLElement;
    expect(todos(".mi-asoma")).toHaveLength(1);
    expect(afuera.firstElementChild?.outerHTML).toBe(adentro.querySelector(".fig")?.outerHTML);
    expect(afuera.style.left).toBe(adentro.style.left);
    // Va delante de la chapa, y el de adentro queda detrás.
    const capas = [...(adentro.parentElement as HTMLElement).children], chapa = capas.findIndex((c) => c.matches(".mi-chapa"));
    expect(capas.indexOf(adentro)).toBeLessThan(chapa);
    expect(capas.indexOf(afuera)).toBeGreaterThan(chapa);
    const css = readFileSync("src/ui/espera-viva/micro/micro.css", "utf8");
    expect(css).toMatch(/\.mi-asoma \{[^}]*clip-path: inset\([^)]* 0\)/);
    expect(css).not.toMatch(/data-hola\] \{/);
    // Cuando sale, el de adentro ya está abajo. Y cuando vuelve a su lugar, la copia ya no se ve.
    const cuadros = (que: string): string => new RegExp(`@keyframes ${que} \\{((?:[^{}]*\\{[^{}]*\\})*)`).exec(css)?.[1] ?? "";
    expect(cuadros("mi-asoma")).toMatch(/0%, 7%, 95%, 100% \{ transform: translateY\(92%\)/);
    expect(cuadros("mi-agacha")).toMatch(/9%, 93% \{ transform: translateY\(92%\)/);
    await vi.advanceTimersByTimeAsync(TRAMO_S * 1000);
    expect(todos(".mi-asoma").length).toBe(todos("[data-hola]").length);
  });

  it("las imágenes del micro del medio se piden antes que las de los costados", async () => {
    vi.resetModules();
    const pedidas: unknown[] = [];
    vi.doMock("./imagenes", () => ({ vaLaGrande: () => false, pedirHoja: (h: unknown) => pedidas.push(h), pedirLosDe: () => pedidas.push("las demás"), pedirElPrimero: () => undefined }));
    const { montarViaje: armar } = await import("./index");
    vi.doUnmock("./imagenes");
    document.body.innerHTML = `<div class="espera"></div>`;
    viaje = armar(uno(".espera") as HTMLElement, { ronda: 25_000_000, nombres: gente(25) });
    viaje.faltan(FINAL_S + TRAMO_S + 0.5);
    const color = uno("[data-cerca] .mi-brinco > .mi-chapa")?.dataset.hoja;
    expect(pedidas.slice(0, 2)).toEqual([Number(color), "comun"]);
    expect(pedidas.at(-1)).toBe("las demás");
  });

  it("al abrir la herramienta baja el primer micro, también en un navegador que no sabe avisar cuándo está quieto", async () => {
    vi.resetModules();
    const pedir = vi.fn();
    vi.doMock("./imagenes", () => ({ vaLaGrande: () => false, pedirHoja: () => undefined, pedirLosDe: () => undefined, pedirElPrimero: pedir }));
    const { adelantar } = await import("./index");
    vi.doUnmock("./imagenes");
    vi.stubGlobal("requestIdleCallback", undefined);
    adelantar();
    expect(pedir).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(pedir).toHaveBeenCalledTimes(1);
    vi.stubGlobal("requestIdleCallback", (hacer: () => void) => hacer());
    adelantar();
    await vi.advanceTimersByTimeAsync(0);
    expect(pedir).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it("cada quien va con la figura que tiene en la lista, y quien juega dos veces es la misma persona", () => {
    const personas = ["Ana Ríos", "Beto Choque", "Carla Salas", "Diego Paz"];
    montar(["Ana Ríos (1/2)", "Ana Ríos (2/2)", ...personas.slice(1)]);
    const molde = document.createElement("div"), figuras = todos("[data-cerca] .mi-gente > .fig").map((f) => f.outerHTML);
    const [ana, ...otros] = clavesDeLista(personas).map((k) => {
      molde.innerHTML = figuraSvg(k, "chico");
      return molde.innerHTML;
    });
    expect(figuras).toEqual([ana, ana, ...otros]);
  });

  it("si el QR baja hasta la altura de los nombres, el nombre se corre y no queda abajo", async () => {
    const capa = montar(gente(25), FINAL_S + TRAMO_S * 4), qr = document.createElement("figure");
    qr.className = "espera-qr";
    capa.append(qr);
    qr.getBoundingClientRect = () => ({ left: 100, right: 300, top: 0, bottom: innerHeight, width: 200, height: innerHeight }) as DOMRect;
    await vi.advanceTimersByTimeAsync(1500);
    const corre = parseFloat(uno(".mi-globo")?.style.getPropertyValue("--corre") ?? "");
    expect(corre).toBeLessThan(-200);
  });

  it("el saludo no tapa el letrero del destino: donde lo pisaría va por encima, salvo que ahí esté el QR", async () => {
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 1080);
    const mide = [["offsetWidth", 400], ["offsetHeight", 60]] as const, antes = mide.map(([que]) => Object.getOwnPropertyDescriptor(HTMLElement.prototype, que) as PropertyDescriptor);
    for (const [que, n] of mide) Object.defineProperty(HTMLElement.prototype, que, { configurable: true, get(this: HTMLElement) { return this.className === "mi-globo" ? n : 0; } });
    /** Cuáles de los cinco saludos van por encima. */
    const suben = async (): Promise<boolean[]> => {
      const van = new Map<string, boolean>();
      for (let ms = 0; ms < TRAMO_S * 1000; ms += 100) {
        await vi.advanceTimersByTimeAsync(100);
        const g = uno(".mi-globo");
        if (g) van.set(g.textContent ?? "", g.hasAttribute("data-alto"));
      }
      return [...van.values()];
    };
    montar(gente(5));
    expect(await suben()).toEqual([false, false, true, true, true]);
    viaje?.soltar();
    const qr = document.createElement("figure"), capa = montar(gente(5));
    qr.className = "espera-qr";
    qr.getBoundingClientRect = () => ({ left: 700, right: 1900, top: 0, bottom: 420, width: 1200, height: 420 }) as DOMRect;
    capa.append(qr);
    expect(await suben()).toEqual([false, false, false, false, false]);
    antes.forEach((d, i) => Object.defineProperty(HTMLElement.prototype, mide[i]?.[0] ?? "", d));
    vi.unstubAllGlobals();
    // Por encima quiere decir por encima: el globo empieza donde el letrero ya terminó.
    const alto = Number(/\.mi-globo\[data-alto\] \{ bottom: calc\(var\(--u\) \* (\d+)\)/.exec(readFileSync("src/ui/espera-viva/micro/micro.css", "utf8"))?.[1]);
    expect(alto).toBeGreaterThan(77 - LETRERO.y);
  });

  it("en un celular chico el QR sube al lado del nombre del lugar, y no le tapa la cara a quien maneja", () => {
    vi.stubGlobal("innerWidth", 360);
    vi.stubGlobal("innerHeight", 640);
    const caja = (top: number, bottom: number) => (): DOMRect => ({ left: 0, right: 360, top, bottom, width: 360, height: bottom - top }) as DOMRect;
    const tope = (): number[] => [uno(".mi"), uno(".espera")].map((e, i) => parseFloat(e?.style.getPropertyValue(i ? "--tope-qr" : "--tope") ?? ""));
    const capa = montar(gente(5));
    expect(uno(".mi")?.hasAttribute("data-justo")).toBe(false);
    expect(tope()[1]).toBeGreaterThan(tope()[0] ?? NaN);
    // Con el logo arriba y todo lo de abajo queda poco cielo.
    (capa.querySelector(".espera-top") as HTMLElement).getBoundingClientRect = caja(0, 135);
    (capa.querySelector(".espera-reloj") as HTMLElement).getBoundingClientRect = caja(440, 630);
    dispatchEvent(new Event("resize"));
    expect(tope()[1]).toBe(tope()[0]);
    // En el celular de quien mira no hay QR: el nombre va en un solo renglón, que es el lugar que la lista de abajo le deja.
    expect(uno(".mi")?.hasAttribute("data-justo")).toBe(false);
    // Y el nombre se achica hasta donde empieza el cartel: no queda abajo.
    const qr = document.createElement("figure");
    qr.className = "espera-qr";
    qr.getBoundingClientRect = () => ({ left: 170, right: 346, top: 12, bottom: 190, width: 176, height: 178 }) as DOMRect;
    capa.append(qr);
    dispatchEvent(new Event("resize"));
    expect(uno(".mi")?.hasAttribute("data-justo")).toBe(true);
    const letras = parseFloat(uno(".mi-nombre")?.style.getPropertyValue("--letras") ?? ""), letra = parseFloat(uno(".mi")?.style.getPropertyValue("--cabe") ?? "") / letras;
    expect(letra).toBeGreaterThan(20);
    const dice = LUGAR[todos(".mi-lugar").at(-1)?.dataset.lugar as (typeof LUGARES)[number]].nombre;
    expect(letras).toBe(letrasDe(dice));
    expect(18 + letra * letras).toBeLessThan(170);
    expect(readFileSync("src/ui/espera-viva/micro/micro.css", "utf8")).toMatch(/\[data-justo\] \.mi-nombre \{ font-size: min\([^}]*calc\(var\(--cabe\) \/ var\(--letras\)\)/);
    vi.unstubAllGlobals();
  });

  it("en inglés saluda en inglés", async () => {
    document.documentElement.lang = "en";
    montar(gente(25));
    await vi.advanceTimersByTimeAsync(500);
    expect(uno(".mi-globo")?.textContent).toBe("Hi, Persona20 Apellido20");
  });

  it("a dos personas que se llaman igual las saluda por su nombre, sin el número que las distingue en la lista", async () => {
    montar(["Karen Rojas Paz", "Karen Rojas Lima", "Beto Choque"]);
    const vistos = new Set<string>();
    for (let ms = 0; ms < TRAMO_S * 1000; ms += 200) {
      await vi.advanceTimersByTimeAsync(200);
      const dice = uno(".mi-globo")?.textContent;
      if (dice) vistos.add(dice);
    }
    expect([...vistos].sort()).toEqual(["Hola, Beto Choque", "Hola, Karen Rojas"]);
  });

  it("un nombre es siempre texto, aunque parezca otra cosa", async () => {
    montar(["<img src=x onerror=alert(1)>", "Ana Paz"]);
    await vi.advanceTimersByTimeAsync(500);
    expect(uno(".mi-globo")?.textContent).toContain("<img");
    expect(document.querySelector("img:not(.mi-stellar)")).toBeNull();
  });

  it("Stellar va con su archivo oficial, a su proporción, sin efectos y sin darlo vuelta en el reflejo", () => {
    montar(gente(25));
    const logos = todos("img.mi-stellar");
    expect(logos.length).toBe(todos(".mi-micro").length);
    for (const l of logos) {
      expect(l.getAttribute("src")).toBe("/terceros/stellar/stellar-logo-blanco-511x128.webp");
      const medida = (que: string): number => Number(new RegExp(`${que}:calc\\(var\\(--u\\)\\*([\\d.]+)\\)`).exec(l.getAttribute("style") ?? "")?.[1]);
      expect(medida("width") / medida("height")).toBeCloseTo(511 / 128, 2);
    }
    // Sin la chapa que lleva su placa no se muestra.
    for (const l of logos) expect(l.getAttribute("style")).toContain(`visibility:var(--mi-ve-${l.parentElement?.querySelector<HTMLElement>(".mi-chapa")?.dataset.hoja},hidden)`);
    expect(uno(".mi-reflejo .mi-stellar")).toBeNull();
    const regla = /\.mi-stellar \{([^}]*)\}/.exec(readFileSync("src/ui/espera-viva/micro/micro.css", "utf8"))?.[1] ?? "";
    expect(regla).not.toMatch(/filter|opacity|transform|mask|blend/);
  });

  it("con dos personas va un micro solo, maneja la llama y los asientos libres quedan libres, sin nadie de relleno", () => {
    montar(["Ana Paz", "Beto Ríos"]);
    expect(todos(".mi-micro")).toHaveLength(1);
    expect(todos(".mi-gente > .fig")).toHaveLength(2);
    expect(todos(".mi-gente")).toHaveLength(3);
    expect(todos(".mi-llama")).toHaveLength(1);
    expect(uno(".mi-maneja > .mi-llama")).not.toBeNull();
  });

  it("la gente va adentro: delante del asiento y detrás de la chapa, cada quien en su ventanilla", () => {
    montar(gente(5));
    const capas = [...(uno("[data-cerca] .mi-brinco") as HTMLElement).children], donde = (s: string): number => capas.findIndex((c) => c.matches(s));
    const asientos = capas.filter((c) => c.matches(".mi-gente[data-de]"));
    expect(asientos.map((c) => (c as HTMLElement).style.left || /left:([^;]+)/.exec(c.getAttribute("style") ?? "")?.[1])).toEqual([0, 1, 2, 3, 4].map((i) => en(VENTANILLA.x + i * VENTANILLA.paso)));
    for (const a of asientos) {
      expect(capas.indexOf(a)).toBeGreaterThan(donde('[data-hoja="comun"]'));
      expect(capas.indexOf(a)).toBeLessThan(donde(".mi-chapa"));
    }
    // Y debajo de todo está la silueta del micro: si las imágenes no llegan, no queda un hueco.
    expect(donde(".mi-silueta")).toBeGreaterThanOrEqual(0);
    expect(donde(".mi-silueta")).toBeLessThan(donde('[data-hoja="comun"]'));
  });

  it("los micros van del color que les toca, y no aparece ninguno más", () => {
    montar(gente(200));
    const colores = todos(".mi-micro .mi-brinco > .mi-chapa").map((c) => Number(c.dataset.hoja));
    expect(colores.length).toBeGreaterThan(1);
    for (const c of colores) expect(PINTURAS[c]).toBeDefined();
  });

  it("con 2.000 en la página hay solo los micros que se ven", async () => {
    montar(gente(2_000), 60);
    for (let i = 0; i < 60; i++) {
      await vi.advanceTimersByTimeAsync(700);
      expect(todos(".mi-micro").length).toBeLessThanOrEqual(9);
      expect(todos(".mi-lugar").length).toBeLessThanOrEqual(2);
    }
  });

  it("con mucha gente los micros pasan más rápido", () => {
    montar(gente(25));
    expect(uno(".mi")?.dataset.rapida).toBeUndefined();
    viaje?.soltar();
    montar(gente(200));
    expect(uno(".mi")?.dataset.rapida).toBe("");
  });

  it("el letrero y el nombre dicen el lugar, y cambian con él", async () => {
    montar(gente(8), 40);
    const pasados = new Set<string>();
    for (let i = 0; i < 30; i++) {
      await vi.advanceTimersByTimeAsync(1_000);
      const id = todos(".mi-lugar").at(-1)?.dataset.lugar as (typeof LUGARES)[number];
      expect(uno(".mi-nombre")?.textContent).toBe(LUGAR[id].nombre);
      expect(uno("[data-cerca] .mi-dice")?.textContent).toBe(LUGAR[id].nombre);
      expect(uno("[data-cerca]")?.dataset.en).toBe(id);
      pasados.add(id);
    }
    expect(pasados.size).toBeGreaterThanOrEqual(5);
  });

  it("si el número tarda minutos, el viaje sigue por más lugares", async () => {
    montar(gente(8), 5);
    const pasados = new Set<string | undefined>();
    for (let i = 0; i < 70; i++) {
      await vi.advanceTimersByTimeAsync(1_000);
      // La capa sigue avisando que faltan cero, o ya no avisa.
      if (i > 5 && i < 12) viaje?.faltan(0);
      pasados.add(todos(".mi-lugar").at(-1)?.dataset.lugar);
    }
    expect(pasados.size).toBe(8);
  });
});

describe("los premios y el logo", () => {
  it("en el techo va lo que se sortea, uno de cada uno, y sin premio van solo bultos", () => {
    expect(premiosDe("Polera")).toHaveLength(1);
    expect(premiosDe("1.er premio: Bici, 2.º premio: Termo, 3.er premio: Bici")).toHaveLength(2);
    expect(premiosDe("  ")).toEqual([]);
    montar(gente(5), 30, { premio: "" });
    expect(todos(".mi-carga")).toHaveLength(4);
    expect(uno(".mi-carga .pv")).toBeNull();
  });

  it("con logo va en el costado de un solo micro de los que se ven, y con un micro solo comparte la chapa con Tinkazo", () => {
    const logo = vi.fn(() => document.createElement("canvas"));
    montar(gente(25), 30, { logo });
    expect(todos(".mi-placa canvas").length).toBeLessThanOrEqual(1);
    viaje?.soltar();
    montar(gente(3), 30, { logo });
    expect(todos(".mi-placa canvas")).toHaveLength(1);
  });

  it("en un micro solo el logo tiene al menos el mismo lugar que tuvo siempre, sea alto o apaisado", () => {
    const css = readFileSync("src/ui/espera-viva/micro/micro.css", "utf8"), aire = /\.mi-placa canvas \{[^}]*width: calc\(100% - var\(--u\) \* ([\d.]+)\); height: calc\(100% - var\(--u\) \* ([\d.]+)\)/.exec(css) ?? [];
    const [ancho, alto] = [PLACA.media.ancho - Number(aire[1]), PLACA.media.alto - Number(aire[2])];
    for (let r = 0.5; r <= 4; r += 0.25) expect(Math.min(alto, ancho / r), `de proporción ${r}`).toBeGreaterThanOrEqual(Math.min(11.18, 32.9 / r) - 1e-9);
  });
});

describe("la llegada", () => {
  it("no empieza ningún saludo más, se va encima de lo que ya está puesto y no queda nada", async () => {
    const capa = montar(gente(25), 20);
    await vi.advanceTimersByTimeAsync(1_000);
    viaje?.llegar();
    expect(capa.classList.contains("con-micro")).toBe(false);
    expect(uno(".mi")?.dataset.llega).toBe("");
    const saludo = uno(".mi-globo")?.textContent;
    await vi.advanceTimersByTimeAsync(SALIDA_MS - 50);
    expect(uno(".mi-globo")?.textContent).toBe(saludo);
    await vi.advanceTimersByTimeAsync(100);
    expect(uno(".mi")).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("si la espera se cierra, el viaje se va con ella", async () => {
    const capa = montar(gente(25), 20);
    capa.remove();
    await vi.advanceTimersByTimeAsync(0);
    expect(uno(".mi")).toBeNull();
    await vi.advanceTimersByTimeAsync(800);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("con movimiento reducido", () => {
  it("un lugar quieto, el micro entero y los nombres escritos, sin globos ni cambios", async () => {
    reducido = true;
    montar(gente(25), 40);
    const lugar = uno(".mi-lugar")?.dataset.lugar;
    expect(uno(".mi")?.dataset.quieto).toBe("");
    expect(todos(".mi-lista span").map((s) => s.textContent)).toEqual(gente(25));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(uno(".mi-lugar")?.dataset.lugar).toBe(lugar);
    expect(todos(".mi-lugar")).toHaveLength(1);
    expect(uno(".mi-globo")).toBeNull();
    viaje?.llegar();
    expect(uno(".mi")).toBeNull();
  });
});

describe("los ocho lugares", () => {
  it.each(LUGARES)("%s tiene algo suyo que se mueve, y no lleva el amarillo de quien gana", (id) => {
    expect(LUGAR[id].vivos().length).toBeGreaterThan(0);
    expect(paisaje(id)).toContain("mi-vivo");
    expect(paisaje(id).toLowerCase()).not.toContain("#ffd24d");
    expect(paisaje(id)).toBe(paisaje(id));
  });

  it.each(LUGARES)("%s tiene sus dos siluetas: tapan de lado a lado hasta el borde de abajo, y repetidas cierran", (id) => {
    for (const cual of ["lejos", "medio"] as const) {
      const { colores, trazo } = siluetaDe(id, cual);
      expect(colores.join(" ")).toMatch(/^(#[0-9a-f]{6} ?){4}$/);
      const x: number[] = [], abajo: number[] = [], alto = { [0]: ALTO, [ANCHO]: ALTO };
      for (const ronda of trazo.split("M").slice(1)) {
        const [cx = 0, cy = 0, ...pasos] = (ronda.match(/-?\d+/g) ?? []).map(Number);
        let [px, py] = [cx, cy];
        for (let i = -2; i < pasos.length; i += 2) {
          if (i >= 0) [px, py] = [px + (pasos[i] ?? 0), py + (pasos[i + 1] ?? 0)];
          x.push(px);
          if (py === ALTO) abajo.push(px);
          if (px === 0 || px === ANCHO) alto[px] = Math.min(alto[px] ?? ALTO, py);
        }
      }
      expect([Math.min(...x), Math.max(...x)]).toEqual([0, ANCHO]);
      expect([Math.min(...abajo), Math.max(...abajo)]).toEqual([0, ANCHO]);
      // Los dos costados bajan derechos hasta el piso: si uno llega en diagonal, en cada costura se ve una rendija de cielo.
      expect(Math.max(alto[0] ?? NaN, alto[ANCHO] ?? NaN)).toBeLessThan(ALTO - 10);
    }
  });

  it.each([[1920, 1080], [1366, 768], [390, 844], [844, 390], [2560, 1080], [3440, 1440]])("en %i por %i el plano corre una tira entera y nunca se ve dónde termina", (ancho, alto) => {
    vi.stubGlobal("innerWidth", ancho);
    vi.stubGlobal("innerHeight", alto);
    montar(gente(8));
    const seVen = ancho / parseFloat(uno(".mi")?.style.getPropertyValue("--e") ?? "");
    expect(seVen).toBeGreaterThan(50);
    expect(seVen).toBeLessThanOrEqual(ANCHO * (COPIAS - 1));
    // Y lo que se dibuja es eso: la silueta, tantas veces, y la imagen y su caja del mismo ancho.
    expect(document.querySelectorAll(".mi-medio > svg path")).toHaveLength(COPIAS);
    const css = readFileSync("src/ui/espera-viva/micro/micro.css", "utf8");
    for (const que of ["svg", "b"]) expect(new RegExp(`\\.mi-plano > ${que} \\{[^}]*width: ${COPIAS * 50}%`).test(css)).toBe(true);
    vi.unstubAllGlobals();
  });

  it("en una pantalla parada no se mueve lo de la tercera tira, que ahí no llega a verse nunca", () => {
    const [, ancho, alto, escondida] = /@media \(max-aspect-ratio: (\d+)\/(\d+)\) \{ (\.mi-plano > \.mi-vivo[^{]*) \{ display: none; \} \}/.exec(readFileSync("src/ui/espera-viva/micro/micro.css", "utf8")) ?? [];
    // Cuánto paisaje se ve, en la más ancha de cada alto y en las demás: una tableta parada, un celular, una ventana muy chica.
    let masSeVe = 0;
    for (let h = 260; h <= 1500; h += 62) for (const parte of [1, 0.75, 0.5]) {
      const w = Math.floor((h * Number(ancho) * parte) / Number(alto));
      vi.stubGlobal("innerWidth", w);
      vi.stubGlobal("innerHeight", h);
      montar(gente(8));
      masSeVe = Math.max(masSeVe, w / parseFloat(uno(".mi")?.style.getPropertyValue("--e") ?? ""));
      viaje?.soltar();
    }
    expect(masSeVe).toBeGreaterThan(90);
    // Lo que se lee abajo puede llegar a media pantalla (`medir`), y entonces el paisaje es más bajo y se ve más a lo ancho.
    masSeVe = Math.max(masSeVe, (Number(ancho) / Number(alto) / (0.5 - (17 * 0.95 * Number(ancho)) / 128 / Number(alto))) * A_LA_VISTA);
    // Lo más a la derecha que se llega a ver: la tira corre una vez entera, con su margen a los dos costados.
    const seVeHasta = ANCHO + masSeVe + 2 * MARGEN;
    let escondidas = 0;
    for (const id of LUGARES) {
      const caja = document.createElement("div");
      caja.innerHTML = paisaje(id);
      const dondeVa = (el: Element): number => Number(/left:calc\(var\(--e\)\*(-?[\d.]+)\)/.exec(el.getAttribute("style") ?? "")?.[1]);
      for (const el of caja.querySelectorAll(".mi-vivo")) {
        if (!el.matches(escondida as string)) continue;
        escondidas += 1;
        // Con lo que se hamaca de más, que no llega a diez.
        expect(dondeVa(el) - 10, id).toBeGreaterThan(seVeHasta);
      }
      expect(caja.querySelectorAll(`.mi-plano > .mi-vivo:not(${escondida})`).length, id).toBe((caja.querySelectorAll(".mi-plano > .mi-vivo").length / COPIAS) * 2);
    }
    expect(escondidas).toBeGreaterThan(10);
    vi.unstubAllGlobals();
  });

  it("en una compu de 1366 por 768 el paisaje llena la pantalla, y el micro no tapa lo que se cuenta", () => {
    vi.stubGlobal("innerWidth", 1366);
    vi.stubGlobal("innerHeight", 768);
    montar(gente(8));
    // La frase de abajo, donde queda en un navegador de verdad.
    (uno(".espera-reloj") as HTMLElement).getBoundingClientRect = () => ({ top: 637, bottom: 705, height: 68, width: 462 }) as DOMRect;
    window.dispatchEvent(new Event("resize"));
    const mide = (que: string): number => parseFloat(uno(".mi")?.style.getPropertyValue(que) ?? ""), e = mide("--e");
    // La tira mide píxeles justos, y de alto entra lo que tiene que entrar, sin que sobre una fila entera.
    expect(e * ANCHO).toBeCloseTo(Math.round(e * ANCHO), 6);
    const entran = (768 - mide("--suelo") - 17 * mide("--u")) / e;
    expect(entran).toBeGreaterThanOrEqual(A_LA_VISTA);
    expect(entran).toBeLessThan(A_LA_VISTA + 1);
    // La chapa empieza 14 abajo de lo más alto del micro.
    expect(ALTO - ((77 - 14 - 17) * mide("--u")) / e).toBeGreaterThan(68);
    vi.unstubAllGlobals();
  });

  it.each(LUGARES)("%s: lo que vuela, cruza o cuelga queda en la parte que se ve, y nadie pasa por encima de nadie", (id) => {
    const vivos = LUGAR[id].vivos(), corte = ALTO - A_LA_VISTA, mide = (cosa = ""): readonly number[] => hojaDe(id).cosas[cosa] ?? [];
    for (const v of vivos) if (v.clase.includes("cable")) expect(v.y + CABLE).toBeGreaterThan(corte + 1);
    const cruzan = vivos.filter((v) => v.capa === "aire");
    for (const v of cruzan) {
      const [, , ancho = 0, alto = 0] = mide(v.cosa);
      expect(v.y).toBeGreaterThanOrEqual(corte);
      expect(v.y + alto).toBeLessThanOrEqual(68);
      // Sale y entra entera, desde afuera de la pantalla.
      expect(ancho).toBeLessThan(-SALE);
      expect(v.x).toBeLessThanOrEqual(0);
      for (const w of cruzan) if (w !== v && w.dura === v.dura && w.va === v.va) expect(Math.abs(v.x - w.x) >= ancho || Math.abs(v.y - w.y) >= alto).toBe(true);
    }
    // Las que aletean van a la par: con distinto ritmo se alcanzarían.
    expect(new Set(cruzan.filter((v) => v.clase.includes("aletea")).map((v) => `${v.dura} ${v.va}`)).size).toBeLessThanOrEqual(1);
    if (filaDe(vivos)) expect(paisaje(id)).toContain(`--fila:${filaDe(vivos)}`);
  });

  it("en Sucre las siete huellas que se prenden suben por encima del micro, a la vista en una pantalla ancha, y ninguna pisa a otra", () => {
    const van = LUGAR.sucre.vivos();
    expect(van).toHaveLength(7);
    for (const v of van) {
      expect(v.y).toBeGreaterThan(ALTO - A_LA_VISTA);
      // La pisada va al medio de su caja de 16, y mide unas 11.
      expect(v.y + 8 + 5.5).toBeLessThanOrEqual(68.5);
      for (const w of van) if (w !== v) expect(Math.hypot(v.x - w.x, v.y - w.y)).toBeGreaterThan(10);
    }
    const enOrden = [...van].sort((a, b) => (b.va ?? 0) - (a.va ?? 0)).map((v) => v.y);
    expect(enOrden[0]).toBeGreaterThan((enOrden[6] ?? 0) + 25);
  });

  it("lo que cruza sale de más atrás que lo más largo, en la espera y en el video", () => {
    const css = readFileSync("src/ui/espera-viva/micro/micro.css", "utf8");
    expect(/@keyframes mi-cruza \{ from \{ transform: translate3d\(calc\(var\(--e\) \* (-\d+)\)/.exec(css)?.[1]).toBe(String(SALE));
    expect(css).toContain("translate3d(calc(100vw + var(--e) * (12 + var(--fila, 0))), 0, 0)");
  });

  it("se llaman por su lugar y nunca por un país", () => {
    const nombres = LUGARES.map((l) => LUGAR[l].nombre);
    expect(new Set(nombres).size).toBe(8);
    for (const pais of ["Bolivia", "Perú", "Colombia", "Uruguay", "México"]) expect(nombres.join(" ")).not.toContain(pais);
  });

  it("el micro toma el color de la calle de cada lugar", async () => {
    montar(gente(8), 40);
    const vistos = new Set<string>();
    for (let i = 0; i < 20; i++) {
      await vi.advanceTimersByTimeAsync(1_000);
      const m = uno("[data-cerca]") as HTMLElement, calle = LUGAR[m.dataset.en as (typeof LUGARES)[number]].calle[0];
      expect(m.style.getPropertyValue("--aire")).toBe(calle);
      vistos.add(calle);
    }
    expect(vistos.size).toBeGreaterThan(2);
  });

  it("para mirarlo, ?lugar= se queda en uno", async () => {
    history.replaceState(null, "", "/?espera=micro&lugar=uyuni");
    montar(gente(8), 40);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(todos(".mi-lugar").map((l) => l.dataset.lugar)).toEqual(["uyuni"]);
    // El salar refleja al micro y a su gente, cada quien en su ventanilla. Ningún logo aparece dado vuelta.
    const agua = uno("[data-cerca] .mi-reflejo") as HTMLElement, sentados = (en: Element | null): string[] => [...(en?.querySelectorAll<HTMLElement>(".mi-gente[data-de]") ?? [])].map((g) => `${g.dataset.de} ${g.style.left}`);
    expect(sentados(agua).length).toBeGreaterThan(0);
    // De día los faros no alumbran, y la orilla del agua se funde con la imagen.
    expect(uno("[data-cerca]")?.style.getPropertyValue("--faros")).toBe("0");
    expect(paisaje("uyuni")).toContain(`--orilla:${LUGAR.uyuni.calle[0]}`);
    expect(readFileSync("src/ui/espera-viva/micro/micro.css", "utf8")).toMatch(/\[data-espejo\] \.mi-cerca::after \{[^}]*linear-gradient\(transparent, var\(--orilla\)\)/);
    expect(sentados(agua)).toEqual(sentados(uno("[data-cerca] .mi-brinco")));
    expect(agua.querySelector(".mi-stellar, .mi-placa, .mi-destino")).toBeNull();
    expect(agua.lastElementChild?.closest(".mi-reflejo")?.querySelector(".mi-chapa + .mi-sin-letras")).not.toBeNull();
  });
});
