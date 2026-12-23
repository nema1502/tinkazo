// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contraste, numero } from "../../../ayuda-de-pruebas-color";
import { ADENTRO, PINTURAS, u as en, VENTANILLA } from "./bus";
import { lugarDelNombre, montarViaje, premiosDe, SALIDA_MS, type DatosDelMicro, type Viaje } from "./index";
import { clavesDeLista } from "../../../personajes/lista";
import { figuraSvg } from "../../../personajes/svg";
import { LUGAR, paisaje, toborochi } from "./lugares";
import { FINAL_S, LUGARES, TRAMO_S } from "./ruta";

/** El viaje en micro, montado de verdad: qué hay en la página en cada momento y qué queda cuando se va. */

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

  it("la gente se separa del vidrio de su ventanilla: el pelo castaño no se pierde en lo oscuro", () => {
    const borde = /\.mi-gente \{[^}]*--fig-borde: (#[0-9a-f]{6})/.exec(readFileSync("src/ui/espera-viva/micro/micro.css", "utf8"))?.[1];
    expect(contraste(numero(borde), numero(ADENTRO))).toBeGreaterThanOrEqual(3);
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
      expect([...(uno(".mi-nombre") as HTMLElement).children].map((l) => l.textContent).join("")).toBe(LUGAR[id].nombre);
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

  it.each([1.2, 1.4])("el toborochi de %s es un árbol: panza de botella, copa redonda y llena, y todo adentro del cuadro", (e) => {
    const px = toborochi(100, e, 5), color = new Map<string, string>();
    for (const [x, y, w, h, c] of px) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) color.set(`${i},${j}`, c);
    const fila = (y: number): (string | undefined)[] => Array.from({ length: 200 }, (_, x) => color.get(`${x},${y}`));
    const verdes = ["#86a67c", "#aecb9c", "#5f8059", "#eaf3da"], rosas = ["#ffc4e2", "#ff8fc6", "#ff5cb3", "#d63f92"];
    const cuantos = (y: number, de: string[]): number => fila(y).filter((c) => c && de.includes(c)).length;
    const cuello = cuantos(Math.round(120 - 41 * e), verdes), panza = cuantos(Math.round(120 - 19 * e), verdes);
    expect(panza).toBeGreaterThan(cuello * 2.5);
    // La copa no tiene huecos en el medio: es una masa de flores y no ramas sueltas.
    const medio = Math.round(120 - 66 * e), copa = fila(medio).slice(Math.round(100 - 20 * e), Math.round(100 + 20 * e));
    expect(copa.filter((c) => c && rosas.includes(c)).length / copa.length).toBeGreaterThan(0.85);
    expect(cuantos(medio, rosas)).toBeGreaterThan(panza * 2);
    expect(new Set(px.map((p) => p[4]).filter((c) => rosas.includes(c))).size).toBe(4);
    for (const [, y, , h] of px) expect(y >= 0 && y + h <= 120).toBe(true);
  });

  it("se llaman por su lugar y nunca por un país", () => {
    const nombres = LUGARES.map((l) => LUGAR[l].nombre);
    expect(new Set(nombres).size).toBe(8);
    for (const pais of ["Bolivia", "Perú", "Colombia", "Uruguay", "México"]) expect(nombres.join(" ")).not.toContain(pais);
  });

  it("para mirarlo, ?lugar= se queda en uno", async () => {
    history.replaceState(null, "", "/?espera=micro&lugar=uyuni");
    montar(gente(8), 40);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(todos(".mi-lugar").map((l) => l.dataset.lugar)).toEqual(["uyuni"]);
    // El salar refleja al micro.
    expect(uno("[data-cerca] .mi-reflejo")).not.toBeNull();
  });
});
