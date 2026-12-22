// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../../i18n";
import {
  filaSinEscribir,
  filasDeLoEscrito,
  filasQueNoEntran,
  frenoDeLasFilas,
  frenoDeLosRenglones,
  lugaresDe,
  moverFila,
  planDeLasFilas,
  renglonDelLugar,
  renglonesDeLosLugares,
  PAUSA_DEL_TACHO_MS,
  textoDelContador,
  topeDeFilas,
  totalDe,
} from "./premios-filas";

/**
 * Los premios de la mesa (#626, parte 1a): un renglón por premio, cada uno con su contador. Tres termos y una bici son dos
 * renglones, y dan los lugares 1 a 4, en orden: el de arriba es el primer lugar, y la sala ve los lugares del último al primero.
 * Los renglones escriben en lo de siempre (`#prize`, `#prize-lugares` y `#nw`), así que el texto sellado es el mismo que da hoy
 * Premios distintos. Con la página de verdad (`index.html`), la lista, el premio y el contador de siempre, y sin red.
 */
const h = vi.hoisted(() => ({ tope: 300 }));
vi.mock("../../stellar/config", async (orig) => ({ ...(await orig<typeof import("../../stellar/config")>()), topeDeGanadores: () => h.tope }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;

const DIEZ = ["Ana Rojas", "Beto Mamani", "Carla Suarez", "Diego Flores", "Elena Condori", "Franco Ibanez", "Gina Vargas", "Hugo Apaza", "Ines Tapia", "Juan Choque"];

let momentos: typeof import("./momentos") | null = null;

function escribirLista(nombres: readonly string[]): void {
  const ta = $<HTMLTextAreaElement>("ta");
  ta.value = nombres.join("\n");
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  momentos?.refrescarMomentos();
}

/** La herramienta como la arma `main.ts`: la lista, el premio, el contador y, con la bandera, la mesa por momentos. */
async function montar(o: { bandera?: boolean; nombres?: readonly string[]; turnos?: boolean } = {}) {
  const bandera = o.bandera ?? true;
  vi.resetModules();
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", "/#sortear");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  if (bandera) document.body.dataset.ficha = "momentos";
  (await import("../../i18n")).setLang("es");
  const p = await import("../participants");
  const pr = await import("../premios");
  const g = await import("../ganadores");
  p.bindParticipants();
  pr.montarPremios();
  g.montarGanadores();
  p.renderNames();
  // Turnos y Amigo secreto, como en `main.ts`: después del contador y antes de la mesa.
  const tu = o.turnos ? await import("../turnos") : null;
  tu?.montarTurnos();
  escribirLista(o.nombres ?? DIEZ);
  if (bandera) {
    momentos = await import("./momentos");
    momentos.montarMomentos();
    momentos.irAlMomento("mesa");
  }
  return { pr, g, tu };
}

const filas = (): HTMLInputElement[] => [...document.querySelectorAll<HTMLInputElement>("#momento-premios-filas input")];
const dice = (n: number): string => $(`momento-premio-${n}`).closest("li")?.querySelector(".momento-contador-n")?.textContent ?? "";
const mas = (n: number): HTMLButtonElement => $<HTMLButtonElement>(`momento-premio-${n}-mas`);
const menos = (n: number): HTMLButtonElement => $<HTMLButtonElement>(`momento-premio-${n}-menos`);
const freno = (): string => $("momento-premios-freno").textContent ?? "";

function escribirFila(i: number, texto: string): void {
  const f = filas()[i] as HTMLInputElement;
  f.value = texto;
  f.dispatchEvent(new Event("input", { bubbles: true }));
}

const otroPremio = (): void => $("momento-otro-premio").click();

/** Tres termos y una bici: Termo con Ganan 3 y Bici con Gana 1. */
function tresTermosYUnaBici(): void {
  escribirFila(0, "Termo");
  mas(1).click();
  mas(1).click();
  otroPremio();
  escribirFila(1, "Bici");
}

const tecla = (el: HTMLElement, key: string, altKey = false): boolean => el.dispatchEvent(new KeyboardEvent("keydown", { key, altKey, bubbles: true, cancelable: true }));

beforeEach(() => {
  h.tope = 300;
  document.body.innerHTML = "";
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  momentos?.desmontarMomentos();
  momentos = null;
  delete document.body.dataset.ficha;
  document.body.innerHTML = "";
});

describe("lo que los renglones escriben, sin página", () => {
  it("cada lugar es un ganador, y el primero va al cuadro de siempre", () => {
    expect(planDeLasFilas(["Termo", "Gorra", "Bici"])).toEqual({ ganadores: 3, primero: "Termo", lugares: ["Gorra", "Bici"], iguales: false });
  });

  it("todos iguales son el premio único de siempre, con tantos ganadores como lugares", () => {
    expect(planDeLasFilas(["Vale", " Vale ", "Vale"])).toEqual({ ganadores: 3, primero: "Vale", lugares: ["", ""], iguales: true });
    expect(planDeLasFilas([])).toEqual({ ganadores: 1, primero: "", lugares: [], iguales: true });
  });

  it("un renglón con Ganan 3 son tres lugares: tres termos y una bici dan los lugares 1 a 4, en orden", () => {
    const renglones = [
      { premio: "Termo", cuantos: 3 },
      { premio: "Bici", cuantos: 1 },
    ];
    expect(lugaresDe(renglones)).toEqual(["Termo", "Termo", "Termo", "Bici"]);
    expect(totalDe(renglones)).toBe(4);
    expect(planDeLasFilas(lugaresDe(renglones))).toEqual({ ganadores: 4, primero: "Termo", lugares: ["Termo", "Termo", "Bici"], iguales: false });
    expect(renglonDelLugar(renglones, 0)).toBe(0);
    expect(renglonDelLugar(renglones, 2)).toBe(0);
    expect(renglonDelLugar(renglones, 3)).toBe(1);
  });

  it("lo escrito en la página vuelve a ser renglones: los lugares seguidos iguales van juntos", () => {
    expect(renglonesDeLosLugares(["Termo", "Termo", "Termo", "Bici"])).toEqual([
      { premio: "Termo", cuantos: 3 },
      { premio: "Bici", cuantos: 1 },
    ]);
    expect(renglonesDeLosLugares(["Vale", "Vale"])).toEqual([{ premio: "Vale", cuantos: 2 }]);
    expect(renglonesDeLosLugares([])).toEqual([{ premio: "", cuantos: 1 }]);
    expect(renglonesDeLosLugares(["Termo", "", "Termo"])).toEqual([
      { premio: "Termo", cuantos: 1 },
      { premio: "", cuantos: 1 },
      { premio: "Termo", cuantos: 1 },
    ]);
    expect(filasDeLoEscrito("Vale", [], 3)).toEqual(["Vale", "Vale", "Vale"]);
    expect(filasDeLoEscrito("Termo", ["Gorra", "Bici", "sobra"], 3)).toEqual(["Termo", "Gorra", "Bici"]);
  });

  it("uno por persona y nunca más que la red", () => {
    expect(topeDeFilas(10, 32)).toBe(10);
    expect(topeDeFilas(500, 32)).toBe(32);
    expect(topeDeFilas(0, 32)).toBe(1);
  });

  it("mover cambia el orden, y fuera de la lista no hace nada", () => {
    expect(moverFila(["a", "b", "c"], 1, 0)).toEqual(["b", "a", "c"]);
    expect(moverFila(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
  });

  it("el lugar que no entra en lo que se sella es el primero que queda fuera, y con todos iguales son todos", () => {
    const largo = "🎁".repeat(41);
    expect(filasQueNoEntran(["Termo", largo, "Bici"], "es")).toEqual([1]);
    expect(filasQueNoEntran([largo, largo], "es")).toEqual([0, 1]);
  });

  it("un renglón vacío entre premios escritos frena, y todos vacíos es el sorteo sin premio de siempre", () => {
    expect(filaSinEscribir(["Bici", ""])).toBe(1);
    expect(filaSinEscribir(["", "", ""])).toBeNull();
  });

  it("lo que frena, de lo más grave a lo menos, con los números de los renglones como se ven", () => {
    const largo = "🎁".repeat(41);
    // Con un solo renglón no hay premio para sacar: lo que destraba es bajar cuántos ganan.
    expect(frenoDeLosRenglones([{ premio: "Termo", cuantos: 3 }], 2, 300, "es")).toEqual({ clave: "momFrenoPersonasBajar", n: 2 });
    expect(frenoDeLosRenglones([{ premio: "Termo", cuantos: 3 }], 10, 2, "es")).toEqual({ clave: "momFrenoRedBajar", n: 2 });
    expect(frenoDeLosRenglones([{ premio: "Termo", cuantos: 2 }, { premio: "Bici", cuantos: 1 }], 2, 300, "es")).toEqual({ clave: "momFrenoPersonasBajar", n: 2 });
    // Con más renglones que lo que entra, sí hay que sacar un premio.
    expect(frenoDeLosRenglones([{ premio: "a", cuantos: 1 }, { premio: "b", cuantos: 1 }, { premio: "c", cuantos: 1 }], 10, 2, "es")).toEqual({ clave: "momFrenoRed", n: 2 });
    expect(frenoDeLosRenglones([{ premio: "Termo", cuantos: 3 }, { premio: largo, cuantos: 1 }], 10, 300, "es")).toEqual({ clave: "momFrenoLargo", n: 2 });
    expect(frenoDeLosRenglones([{ premio: "Termo", cuantos: 2 }, { premio: "", cuantos: 1 }], 10, 300, "es")).toEqual({ clave: "momFrenoVacio", n: 2 });
    expect(frenoDeLosRenglones([{ premio: "Termo", cuantos: 3 }, { premio: "Bici", cuantos: 1 }], 10, 300, "es")).toBeNull();
    expect(frenoDeLasFilas(["a", "b", "c"], 2, 300, "es")).toEqual({ clave: "momFrenoPersonas", n: 2 });
  });

  it("el contador dice Gana 1 o Ganan 3; con más de un renglón, Gana va solo en el primero", () => {
    const tx = (k: "momGanaUno" | "momGanaN"): string => T.es[k] as string;
    expect(textoDelContador(1, 0, 1, tx)).toBe("Gana 1");
    expect(textoDelContador(3, 0, 2, tx)).toBe("Ganan 3");
    expect(textoDelContador(3, 1, 2, tx)).toBe("3");
    expect(textoDelContador(3, 0, 3, tx)).toBe("Ganan 3");
    expect(textoDelContador(2, 1, 3, tx)).toBe("2");
    expect(textoDelContador(1, 2, 3, (k) => T.en[k] as string)).toBe("1");
    expect(textoDelContador(1, 0, 3, (k) => T.en[k] as string)).toBe("1 winner");
  });
});

describe("los premios con contador, con la página de verdad", () => {
  it("tres termos y una bici dan cuatro ganadores y el mismo texto sellado que hoy da Premios distintos", async () => {
    const { pr } = await montar();
    expect(filas().length).toBe(1);
    expect(dice(1)).toBe("Gana 1");
    tresTermosYUnaBici();
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Bici"]);
    expect(dice(1)).toBe("Ganan 3");
    expect(dice(2)).toBe("1");
    expect($<HTMLInputElement>("nw").value).toBe("4");
    const sellado = pr.premioActual();
    expect(sellado).toBe("1.er premio: Termo, 2.º premio: Termo, 3.er premio: Termo, 4.º premio: Bici");

    // El camino de hoy, sin la bandera: Ganan 4, Premios distintos y un premio en cada lugar.
    momentos?.desmontarMomentos();
    momentos = null;
    const hoy = await montar({ bandera: false });
    for (let i = 0; i < 3; i++) $("nw-mas").click();
    $("btn-premios-lugar").click();
    const prize = $<HTMLInputElement>("prize");
    prize.value = "Termo";
    prize.dispatchEvent(new Event("input", { bubbles: true }));
    for (const [lugar, premio] of [[2, "Termo"], [3, "Termo"], [4, "Bici"]] as const) {
      const campo = document.querySelector<HTMLInputElement>(`#prize-lugares input[data-lugar="${lugar}"]`) as HTMLInputElement;
      campo.value = premio;
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    }
    expect(hoy.pr.premioActual()).toBe(sellado);
  });

  it("diez iguales son dos toques: el más y el atajo 10, que sale al tocar el más y se va al salir del renglón", async () => {
    const { pr } = await montar({ nombres: [...DIEZ, "Karen Lima", "Luis Arce"] });
    escribirFila(0, "Vale");
    const atajos = (): HTMLElement => $("momento-premio-1").closest("li")?.querySelector(".momento-atajos") as HTMLElement;
    expect(atajos().hidden).toBe(true);
    mas(1).click();
    expect(atajos().hidden).toBe(false);
    atajos().querySelector<HTMLButtonElement>('button[data-n="10"]')?.click();
    expect(dice(1)).toBe("Ganan 10");
    expect($<HTMLInputElement>("nw").value).toBe("10");
    expect(pr.premioActual()).toBe("Vale");
    expect(atajos().querySelector('button[data-n="10"]')?.getAttribute("aria-pressed")).toBe("true");
    // Salir del renglón los guarda.
    $("momento-premio-1").dispatchEvent(new FocusEvent("blur", { relatedTarget: $("btn-freeze") }));
    expect(atajos().hidden).toBe(true);
  });

  it("Sumar premio aparece cuando el primero ya tiene nombre, y suma un renglón con Gana 1 que recibe el foco", async () => {
    await montar();
    expect($("momento-otro-premio").hidden).toBe(true);
    escribirFila(0, "Termo");
    expect($("momento-otro-premio").hidden).toBe(false);
    expect($("momento-otro-premio").textContent).toBe("Premio");
    expect($("momento-otro-premio").dataset.ico).toBe("mas");
    expect($("momento-otro-premio").getAttribute("aria-label")).toBe("Sumar premio");
    otroPremio();
    expect(filas().length).toBe(2);
    expect(dice(2)).toBe("1");
    expect(document.activeElement).toBe($("momento-premio-2"));
    // Entra vacío y frena hasta que se escriba: nunca un premio repetido sin mirar.
    expect(freno()).toBe("Falta escribir el premio 2.");
    escribirFila(1, "Bici");
    expect(freno()).toBe("");
  });

  it("con tres renglones, Gana va solo en el primero y los de abajo muestran el número solo", async () => {
    await montar();
    escribirFila(0, "Termo");
    otroPremio();
    escribirFila(1, "Gorra");
    otroPremio();
    escribirFila(2, "Bici");
    expect([dice(1), dice(2), dice(3)]).toEqual(["Gana 1", "1", "1"]);
    // Cada contador tiene su nombre para el lector, con el renglón.
    expect($("momento-premio-2").closest("li")?.querySelector(".momento-contador")?.getAttribute("aria-label")).toBe("Cuántos ganan con el premio 2");
  });

  it("el menos en 1 es el tacho: Sacar, sin preguntar, con Deshacer, que lo devuelve a su lugar con su cantidad", async () => {
    await montar();
    vi.useFakeTimers();
    tresTermosYUnaBici();
    // Con uno solo no hay tacho: el menos en 1 queda apagado.
    expect(menos(1).dataset.ico).toBe("menos");
    expect(menos(2).dataset.ico).toBe("borrar");
    expect(menos(2).getAttribute("aria-label")).toBe("Sacar el premio 2");
    // El tacho lleva su palabra a la vista; el menos, solo su dibujo.
    expect(menos(2).textContent).toBe("Sacar");
    expect(menos(1).textContent).toBe("");
    menos(1).click();
    expect(dice(1)).toBe("Ganan 2");
    menos(1).click();
    // Después de una pausa, el tacho ya está armado.
    vi.advanceTimersByTime(PAUSA_DEL_TACHO_MS);
    menos(1).click();
    expect(filas().map((f) => f.value)).toEqual(["Bici"]);
    expect($("momento-premios-sacado").textContent).toContain("Se sacó Termo.");
    expect(document.activeElement).toBe($("momento-premios-deshacer"));
    expect(menos(1).disabled).toBe(true);
    $("momento-premios-deshacer").click();
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Bici"]);
    expect(dice(1)).toBe("Gana 1");
    expect($<HTMLInputElement>("nw").value).toBe("2");
    expect(document.activeElement).toBe($("momento-premio-1"));
  });

  it("bajar con toques seguidos hasta Gana 1 no saca el premio: el menos se ve apagado en la pausa y después es el tacho", async () => {
    await montar();
    vi.useFakeTimers();
    tresTermosYUnaBici();
    menos(1).click();
    vi.advanceTimersByTime(150);
    menos(1).click();
    // Recién llegado a 1, el menos se ve apagado y sigue siendo el menos: el toque de más no cae en un tacho invisible.
    expect(menos(1).getAttribute("aria-disabled")).toBe("true");
    expect(menos(1).dataset.ico).toBe("menos");
    expect(menos(1).disabled).toBe(false);
    vi.advanceTimersByTime(150);
    menos(1).click();
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Bici"]);
    expect(dice(1)).toBe("Gana 1");
    // Seguir tocando rápido tampoco: cada toque de más vuelve a esperar, y se sigue viendo apagado.
    vi.advanceTimersByTime(400);
    menos(1).click();
    vi.advanceTimersByTime(400);
    menos(1).click();
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Bici"]);
    expect(menos(1).getAttribute("aria-disabled")).toBe("true");
    // Con la pausa se vuelve el tacho, a la vista y para el lector, y saca.
    vi.advanceTimersByTime(PAUSA_DEL_TACHO_MS);
    expect(menos(1).hasAttribute("aria-disabled")).toBe(false);
    expect(menos(1).dataset.ico).toBe("borrar");
    expect(menos(1).getAttribute("aria-label")).toBe("Sacar el premio 1");
    menos(1).click();
    expect(filas().map((f) => f.value)).toEqual(["Bici"]);
  });

  it("Ordenar muestra Subir y Bajar con su palabra; el de arriba es el primer lugar y su ayuda lo dice", async () => {
    await montar();
    tresTermosYUnaBici();
    const ordenar = $<HTMLButtonElement>("momento-ordenar");
    expect(ordenar.hidden).toBe(false);
    expect(ordenar.textContent).toBe("Ordenar");
    expect(ordenar.title).toBe("El de arriba es el primer lugar y sale al final");
    expect($("momento-premio-2-subir").hidden).toBe(true);
    ordenar.click();
    expect(ordenar.getAttribute("aria-pressed")).toBe("true");
    expect($("momento-premio-2-subir").hidden).toBe(false);
    expect($("momento-premio-2-subir").textContent).toBe("Subir");
    expect($("momento-premio-2-subir").getAttribute("aria-label")).toBe("Subir el premio 2");
    expect($<HTMLButtonElement>("momento-premio-1-subir").disabled).toBe(true);
    $("momento-premio-2-subir").click();
    expect(filas().map((f) => f.value)).toEqual(["Bici", "Termo"]);
    // Los lugares cambian con el renglón entero: la bici es el primer lugar y los tres termos, del 2 al 4.
    expect([dice(1), dice(2)]).toEqual(["Gana 1", "3"]);
    expect($("sig-aviso").textContent).toBe("Bici, ahora premio 1 de 2");
    // El foco sigue al renglón; arriba de todo ya no sube, así que va a Bajar.
    expect(document.activeElement).toBe($("momento-premio-1-bajar"));
  });

  it("con Alt y las flechas se reordena desde el premio, con su anuncio; contra el borde dice que ya está ahí", async () => {
    await montar();
    tresTermosYUnaBici();
    tecla($("momento-premio-2"), "ArrowUp", true);
    expect(filas().map((f) => f.value)).toEqual(["Bici", "Termo"]);
    expect(document.activeElement).toBe($("momento-premio-1"));
    $("sig-aviso").textContent = "";
    tecla($("momento-premio-1"), "ArrowUp", true);
    expect($("sig-aviso").textContent).toBe("Bici ya es el premio 1");
    // Las flechas solas no mueven nada.
    expect(tecla($("momento-premio-1"), "ArrowDown")).toBe(true);
    expect(filas().map((f) => f.value)).toEqual(["Bici", "Termo"]);
  });

  it("no hay más ganadores que personas: el más se apaga, Sumar premio también, y dice por qué", async () => {
    await montar({ nombres: ["Ana Rojas", "Beto Mamani", "Carla Suarez"] });
    escribirFila(0, "Termo");
    mas(1).click();
    mas(1).click();
    expect(dice(1)).toBe("Ganan 3");
    expect(mas(1).disabled).toBe(true);
    expect($<HTMLButtonElement>("momento-otro-premio").disabled).toBe(true);
    expect($("momento-premios-tope").textContent).toBe("Hay 3 personas");
  });

  it("ni más que los que admite la red", async () => {
    h.tope = 2;
    await montar();
    escribirFila(0, "Termo");
    mas(1).click();
    expect(mas(1).disabled).toBe(true);
    expect($("momento-premios-tope").textContent).toBe("Hasta 2 premios");
  });

  it("si la lista se achica por debajo de los ganadores, la línea junto a la tecla dice qué hacer, antes del toque", async () => {
    await montar();
    escribirFila(0, "Termo");
    mas(1).click();
    mas(1).click();
    escribirLista(["Ana Rojas", "Beto Mamani"]);
    // Un solo renglón con Ganan 3: no hay premio para sacar, hay que bajar el contador.
    expect(freno()).toBe("Hay 2 personas. Bajá cuántos ganan para seguir.");
    expect($("btn-freeze").getAttribute("aria-disabled")).toBe("true");
  });

  it("con más premios que personas, la línea pide sacar uno, y un toque en la tecla lleva al último renglón", async () => {
    await montar();
    escribirFila(0, "Termo");
    otroPremio();
    escribirFila(1, "Bici");
    otroPremio();
    escribirFila(2, "Gorra");
    escribirLista(["Ana Rojas", "Beto Mamani"]);
    expect(freno()).toBe("Hay 2 personas. Sacá un premio para seguir.");
    $("btn-freeze").click();
    expect(document.activeElement).toBe($("momento-premio-3"));
  });

  it("si basta con bajar un contador, un toque en la tecla lleva al renglón que tiene más de un ganador", async () => {
    await montar();
    escribirFila(0, "Termo");
    mas(1).click();
    mas(1).click();
    otroPremio();
    escribirFila(1, "Bici");
    escribirLista(["Ana Rojas", "Beto Mamani", "Carla Suarez"]);
    expect(freno()).toBe("Hay 3 personas. Bajá cuántos ganan para seguir.");
    $("btn-freeze").click();
    expect(document.activeElement).toBe($("momento-premio-1"));
  });

  it("más de 160 bytes en un premio lo marca con aria-invalid y frena antes del toque", async () => {
    await montar();
    escribirFila(0, "Termo");
    otroPremio();
    escribirFila(1, "🎁".repeat(41));
    expect(filas()[1]?.getAttribute("aria-invalid")).toBe("true");
    expect(filas()[1]?.getAttribute("aria-describedby")).toContain("prize-largo");
    expect(freno()).toBe("El premio 2 no entra. Acortalo para seguir.");
    // El aviso de debajo nombra el premio, con la cuenta de lo que sobra: cuántos emojis hay que sacar para que pese 160.
    const armado = (emojis: number): string => `1.er premio: Termo, 2.º premio: ${"🎁".repeat(emojis)}`;
    let hayQueBorrar = 0;
    while (new TextEncoder().encode(armado(41 - hayQueBorrar)).length > 160) hayQueBorrar++;
    expect($("prize-largo").textContent).toBe(T.es.prizeNoEntran(true, 2));
    expect($("prize-sobra").textContent).toBe(T.es.prizeSobran(hayQueBorrar, true, 2));
  });

  it("debajo de un renglón con Ganan 3, el aviso de largo nombra el renglón que se ve, no su lugar", async () => {
    await montar();
    tresTermosYUnaBici();
    escribirFila(1, "🎁".repeat(41));
    // La bici es el 4.º lugar, pero en la mesa es el premio 2: el aviso y el freno dicen el mismo número.
    expect(freno()).toBe("El premio 2 no entra. Acortalo para seguir.");
    expect($("prize-largo").textContent).toBe(T.es.prizeNoEntran(true, 2));
    expect($("prize-sobra").textContent).toMatch(/ en el 2\.º premio\.$/);
    // Fuera de la mesa, el aviso vuelve a nombrar el lugar.
    momentos?.desmontarMomentos();
    momentos = null;
    const pr = await import("../premios");
    pr.mostrarQueNoEntran();
    expect($("prize-largo").textContent).toBe(T.es.prizeNoEntran(true, 4));
  });

  it("si igual se toca Sellar con un premio que no entra, se va a la mesa con el foco en ese renglón", async () => {
    await montar();
    tresTermosYUnaBici();
    momentos?.irAlMomento("lista");
    document.dispatchEvent(new CustomEvent("tinkazo:premios-no-entran", { detail: { lugar: 4 } }));
    expect(momentos?.momentoActual()).toBe("mesa");
    expect(document.activeElement).toBe($("momento-premio-2"));
  });

  it("un renglón vacío entre premios escritos frena, y al volver a la mesa no se rellena solo", async () => {
    await montar();
    escribirFila(0, "Termo");
    otroPremio();
    expect(filas().map((f) => f.value)).toEqual(["Termo", ""]);
    expect(freno()).toBe("Falta escribir el premio 2.");
    // Ir a la hoja y volver relee la página: el renglón vacío sigue vacío y sigue frenando.
    momentos?.irAlMomento("lista");
    momentos?.irAlMomento("mesa");
    expect(filas().map((f) => f.value)).toEqual(["Termo", ""]);
    expect(freno()).toBe("Falta escribir el premio 2.");
    escribirFila(1, "Bici");
    expect(freno()).toBe("");
  });

  it("con más ganadores pedidos que personas, al volver a la mesa ganan tantos como personas, sin frenar", async () => {
    await montar({ nombres: DIEZ.slice(0, 4) });
    momentos?.irAlMomento("lista");
    // Lo que pide el contador de siempre, escrito sin pasar por su ajuste (un borrador viejo).
    $<HTMLInputElement>("nw").value = "10";
    momentos?.irAlMomento("mesa");
    expect(filas()).toHaveLength(1);
    expect(dice(1)).toBe("Ganan 4");
    expect(freno()).toBe("");
    // La cantidad escondida baja con lo que se ve: si la lista vuelve a crecer, no reaparecen los diez (#646).
    expect($<HTMLInputElement>("nw").value).toBe("4");
    momentos?.irAlMomento("lista");
    escribirLista(DIEZ);
    momentos?.irAlMomento("mesa");
    expect(dice(1)).toBe("Ganan 4");
  });

  it("al recortar los ganadores por falta de gente, los premios escritos no se pierden", async () => {
    await montar();
    tresTermosYUnaBici();
    momentos?.irAlMomento("lista");
    escribirLista(DIEZ.slice(0, 2));
    momentos?.irAlMomento("mesa");
    expect($<HTMLInputElement>("nw").value).toBe("2");
    momentos?.irAlMomento("lista");
    escribirLista(DIEZ);
    const { premiosDeLaReserva } = await import("../premios");
    expect(premiosDeLaReserva().slice(0, 3)).toEqual(["Termo", "Termo", "Bici"]);
  });

  it("los premios recortados vuelven a sus renglones y a lo que se sella cuando la lista vuelve a tener gente, de a los que entran", async () => {
    await montar();
    tresTermosYUnaBici();
    const nw = $<HTMLInputElement>("nw");
    momentos?.irAlMomento("lista");
    escribirLista(DIEZ.slice(0, 2));
    momentos?.irAlMomento("mesa");
    expect([filas().map((f) => f.value), dice(1), nw.value]).toEqual([["Termo"], "Ganan 2", "2"]);
    momentos?.irAlMomento("lista");
    escribirLista(DIEZ.slice(0, 3));
    momentos?.irAlMomento("mesa");
    expect([filas().map((f) => f.value), dice(1), nw.value]).toEqual([["Termo"], "Ganan 3", "3"]);
    momentos?.irAlMomento("lista");
    escribirLista(DIEZ);
    momentos?.irAlMomento("mesa");
    expect([filas().map((f) => f.value), dice(1), dice(2), nw.value]).toEqual([["Termo", "Bici"], "Ganan 3", "1", "4"]);
    expect(freno()).toBe("");
  });

  it("si la persona tocó los premios ya recortados, lo que eligió queda: la lista que crece no los cambia", async () => {
    await montar();
    tresTermosYUnaBici();
    momentos?.irAlMomento("lista");
    escribirLista(DIEZ.slice(0, 2));
    momentos?.irAlMomento("mesa");
    menos(1).click();
    expect($<HTMLInputElement>("nw").value).toBe("1");
    mas(1).click();
    momentos?.irAlMomento("lista");
    escribirLista(DIEZ);
    momentos?.irAlMomento("mesa");
    expect([dice(1), $<HTMLInputElement>("nw").value]).toEqual(["Ganan 2", "2"]);
  });

  it("el tope se anuncia: su región está desde el principio, vacía, y el texto llega después (#646)", async () => {
    await montar({ nombres: DIEZ.slice(0, 2) });
    const tope = $("momento-premios-tope");
    expect(tope.getAttribute("role")).toBe("status");
    expect(tope.closest("[hidden]")).toBeNull();
    expect(tope.textContent).toBe("");
    escribirFila(0, "Termo");
    mas(1).click();
    expect($("momento-premios-tope")).toBe(tope);
    expect(tope.textContent).toBe("Hay 2 personas");
  });

  it("todos los renglones vacíos son el sorteo sin premio de siempre: no frena", async () => {
    await montar();
    mas(1).click();
    expect(freno()).toBe("");
    expect($<HTMLInputElement>("nw").value).toBe("2");
  });

  it("si otro código pone el premio (el borrador, la demo), los renglones lo siguen, juntando los iguales", async () => {
    const { pr, g } = await montar();
    g.ponerGanadores(4);
    pr.ponerPremio("1.er premio: Termo, 2.º premio: Termo, 3.er premio: Termo, 4.º premio: Bici");
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Bici"]);
    expect([dice(1), dice(2)]).toEqual(["Ganan 3", "1"]);
  });

  it("cada renglón lleva su clave, que lo sigue al moverlo, sacarlo y deshacer", async () => {
    await montar();
    tresTermosYUnaBici();
    const claves = (): string[] => [...document.querySelectorAll<HTMLElement>("#momento-premios-filas > li")].map((li) => li.dataset.clave ?? "");
    const [termo, bici] = claves();
    expect(termo).not.toBe(bici);
    tecla($("momento-premio-2"), "ArrowUp", true);
    expect(claves()).toEqual([bici, termo]);
    menos(1).click();
    expect(claves()).toEqual([termo]);
    $("momento-premios-deshacer").click();
    expect(claves()).toEqual([bici, termo]);
  });

  it("si un premio trae un dato de una persona, el aviso se ve en su propio renglón", async () => {
    await montar();
    escribirFila(0, "Termo");
    otroPremio();
    escribirFila(1, "Llamar al 70012345");
    (await import("../premio-publico")).mirarPremio();
    await new Promise((r) => setTimeout(r, 0));
    const linea = $("momento-premio-2-publico");
    expect(linea.textContent).toBe(T.es.premioPublico("numero"));
    expect((filas()[1] as HTMLInputElement).getAttribute("aria-describedby")).toBe("momento-premio-2-publico");
    expect($("momento-premio-1-publico").textContent).toBe("");
  });

  it("lo que reemplazan los renglones queda escondido: el cuadro de siempre, sus sugerencias y el contador", async () => {
    await montar();
    expect($("prize").closest<HTMLElement>(".premio-fila")?.hidden).toBe(true);
    expect($("prize-chips").hidden).toBe(true);
    expect($("ganadores-control").hidden).toBe(true);
    expect($("momento-mesa").contains($("momento-premios-filas"))).toBe(true);
  });

  it("sin la bandera no hay renglones y el premio y el contador quedan como siempre", async () => {
    await montar({ bandera: false });
    expect(document.getElementById("momento-premios-filas")).toBeNull();
    expect($("prize-chips").hidden).toBe(false);
    expect($("ganadores-control").hidden).toBe(false);
  });

  it("Enter lleva al renglón que sigue, y en el último a Sumar premio sin sumar renglones", async () => {
    await montar();
    tresTermosYUnaBici();
    const [primero, segundo] = filas() as [HTMLInputElement, HTMLInputElement];
    expect(filas().every((f) => f.getAttribute("enterkeyhint") === "next")).toBe(true);
    primero.focus();
    tecla(primero, "Enter");
    expect(document.activeElement).toBe(segundo);
    tecla(segundo, "Enter");
    expect(document.activeElement).toBe($("momento-otro-premio"));
    expect(filas().length).toBe(2);
  });

  it("el renglón vacío con el foco ofrece lo que se usó antes, con su reloj, y tocarlo lo escribe ahí sin sacarle el foco", async () => {
    await montar();
    localStorage.setItem("tinkazo.premios", JSON.stringify(["Mochila"]));
    const fila = filas()[0] as HTMLInputElement;
    expect(fila.placeholder).toBe("Premio");
    fila.focus();
    const caja = $("momento-premio-sugeridos");
    expect(caja.hidden).toBe(false);
    // Debajo del renglón, después de su contador: lo que se ve y el orden del teclado van parejos.
    expect(fila.closest("li")?.querySelector(".momento-contador")?.nextElementSibling).toBe(caja);
    const usado = caja.querySelector<HTMLButtonElement>('button[data-premio="Mochila"]');
    expect(usado?.textContent).toContain("Lo usaste antes");
    // El reloj de la familia de íconos, no el signo de la flecha circular.
    expect(usado?.dataset.ico).toBe("historial");
    expect(usado?.textContent).not.toContain("↺");
    usado?.click();
    expect(fila.value).toBe("Mochila");
    expect($<HTMLInputElement>("prize").value).toBe("Mochila");
    expect(document.activeElement).toBe(fila);
    expect(caja.hidden).toBe(true);
  });

  it("con las sugerencias abiertas, apretar un botón no las pliega antes del clic: nada se corre debajo del dedo", async () => {
    await montar();
    (filas()[0] as HTMLInputElement).focus();
    const caja = $("momento-premio-sugeridos");
    expect(caja.hidden).toBe(false);
    const apretar = (el: HTMLElement): boolean => el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    expect(apretar(mas(1))).toBe(false);
    expect(caja.hidden).toBe(false);
  });

  it("en una pantalla angosta se ofrecen cinco sugerencias como mucho", async () => {
    const antes = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("max-width: 899px"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
    try {
      await montar();
      localStorage.setItem("tinkazo.premios", JSON.stringify(["Mochila", "Taza", "Libro"]));
      (filas()[0] as HTMLInputElement).focus();
      const botones = [...$("momento-premio-sugeridos").querySelectorAll("button[data-premio]")];
      expect(botones.length).toBe(5);
    } finally {
      window.matchMedia = antes;
    }
  });

  it("el más que se apaga al llegar al tope deja el foco en el menos, y el menos que se apaga en 1, en el más", async () => {
    await montar({ nombres: ["Ana Rojas", "Beto Mamani", "Carla Suarez"] });
    escribirFila(0, "Termo");
    mas(1).focus();
    mas(1).click();
    mas(1).click();
    expect(mas(1).disabled).toBe(true);
    expect(document.activeElement).toBe(menos(1));
    menos(1).click();
    menos(1).click();
    expect(dice(1)).toBe("Gana 1");
    expect(menos(1).disabled).toBe(true);
    expect(document.activeElement).toBe(mas(1));
  });

  it("si Sumar premio se apaga con el foco adentro, el foco pasa al último premio", async () => {
    await montar({ nombres: ["Ana Rojas", "Beto Mamani", "Carla Suarez"] });
    escribirFila(0, "Termo");
    mas(1).click();
    const otro = $<HTMLButtonElement>("momento-otro-premio");
    otro.focus();
    escribirLista(["Ana Rojas", "Beto Mamani"]);
    expect(otro.disabled).toBe(true);
    expect(document.activeElement).toBe($("momento-premio-1"));
  });

  it("al cambiar cuántos ganan, el lector oye de qué premio es, una sola vez", async () => {
    await montar();
    tresTermosYUnaBici();
    const aviso = $("sig-aviso");
    mas(2).click();
    expect(aviso.textContent).toBe("Bici, ganan 2");
    menos(1).click();
    expect(aviso.textContent).toBe("Termo, ganan 2");
    // El número del contador no se anuncia solo: lo dice el aviso, con el premio.
    expect(document.querySelector(".momento-contador-n")?.hasAttribute("aria-live")).toBe(false);
    otroPremio();
    mas(3).click();
    expect(aviso.textContent).toBe("Premio 3, ganan 2");
    (await import("../../i18n")).setLang("en");
    mas(3).click();
    expect(aviso.textContent).toBe("Prize 3, 3 winners");
  });

  it("al ir a Turnos o Amigo secreto y volver a Premios, los renglones dicen lo mismo que la página sella", async () => {
    const { pr, tu } = await montar({ turnos: true });
    if (!tu) throw new Error("sin turnos");
    tresTermosYUnaBici();
    const sellado = pr.premioActual();
    expect(sellado).toBe("1.er premio: Termo, 2.º premio: Termo, 3.er premio: Termo, 4.º premio: Bici");
    for (const [prender, apagar] of [
      [() => tu.ponerModoTurnos(true), () => tu.ponerModoTurnos(false)],
      [() => tu.ponerModoAmigo(true), () => tu.ponerModoAmigo(false)],
    ] as const) {
      prender();
      apagar();
      expect(filas().map((f) => f.value)).toEqual(["Termo", "Bici"]);
      expect([dice(1), dice(2)]).toEqual(["Ganan 3", "1"]);
      expect($<HTMLInputElement>("nw").value).toBe("4");
      expect(pr.premioActual()).toBe(sellado);
    }
    // El próximo toque en un renglón escribe sobre lo mismo que la página: nada se pierde.
    mas(2).click();
    expect(pr.premioActual()).toBe("1.er premio: Termo, 2.º premio: Termo, 3.er premio: Termo, 4.º premio: Bici, 5.º premio: Bici");
  });

  it("lo que se sacó se dice en el idioma nuevo al cambiar de idioma", async () => {
    await montar();
    tresTermosYUnaBici();
    menos(2).click();
    expect($("momento-premios-sacado").textContent).toContain("Se sacó Bici.");
    (await import("../../i18n")).setLang("en");
    expect($("momento-premios-sacado").querySelector("span")?.textContent).toBe("Bici removed.");
    expect($("momento-premios-deshacer").textContent).toBe("Undo");
    otroPremio();
    menos(2).click();
    (await import("../../i18n")).setLang("es");
    expect($("momento-premios-sacado").querySelector("span")?.textContent).toBe("Se sacó el premio 2.");
  });

  it("Deshacer de un premio sacado se olvida al volver a leer los premios de la página", async () => {
    const { pr } = await montar();
    tresTermosYUnaBici();
    menos(2).click();
    const deshacer = $<HTMLButtonElement>("momento-premios-deshacer");
    expect(deshacer.hidden).toBe(false);
    pr.ponerPremio("Mochila");
    expect(deshacer.hidden).toBe(true);
    expect($("momento-premios-sacado").querySelector("span")?.textContent).toBe("");
  });

  it("Deshacer no pasa el tope: si ya no entra el premio, no lo suma y dice por qué", async () => {
    await montar();
    tresTermosYUnaBici();
    menos(2).click();
    expect(filas().length).toBe(1);
    expect($<HTMLInputElement>("nw").value).toBe("3");
    // La red ahora admite tres (el tope cambió sin volver a leer los renglones).
    h.tope = 3;
    momentos?.refrescarMomentos();
    $<HTMLButtonElement>("momento-premios-deshacer").click();
    expect(filas().length).toBe(1);
    expect($<HTMLInputElement>("nw").value).toBe("3");
    expect($("sig-aviso").textContent).toBe("Hasta 3 premios");
  });

  it("las sugerencias se alcanzan con el teclado: van justo después del renglón y no se van al pasar con Tab", async () => {
    await montar();
    escribirFila(0, "Termo");
    otroPremio();
    const fila = filas()[1] as HTMLInputElement;
    fila.focus();
    const caja = $("momento-premio-sugeridos");
    expect(caja.hidden).toBe(false);
    // Lo que sigue al contador del renglón en el orden del Tab son las sugerencias.
    expect(fila.closest("li")?.querySelector(".momento-contador")?.nextElementSibling).toBe(caja);
    const [primera, segunda] = [...caja.querySelectorAll<HTMLButtonElement>("button[data-premio]")];
    expect(primera?.type).toBe("button");
    // Tab desde el renglón a la primera sugerencia, y de una sugerencia a la otra: siguen a la vista.
    fila.dispatchEvent(new FocusEvent("blur", { relatedTarget: primera ?? null }));
    expect(caja.hidden).toBe(false);
    primera?.dispatchEvent(new FocusEvent("blur", { relatedTarget: segunda ?? null }));
    expect(caja.hidden).toBe(false);
    // Enter o Espacio sobre un botón lo tocan: elegirla la escribe en ese renglón y el foco vuelve a él.
    segunda?.click();
    expect(fila.value).toBe(segunda?.dataset.premio);
    expect(document.activeElement).toBe(fila);
    expect(caja.hidden).toBe(true);
    // Al salir de las sugerencias a otra cosa, se van.
    escribirFila(1, "");
    fila.focus();
    expect(caja.hidden).toBe(false);
    const ultima = [...caja.querySelectorAll<HTMLButtonElement>("button[data-premio]")].at(-1);
    ultima?.dispatchEvent(new FocusEvent("blur", { relatedTarget: $("btn-freeze") }));
    expect(caja.hidden).toBe(true);
  });

  it("los textos nuevos están en los dos idiomas y siguen la forma de escribir de la casa", () => {
    const claves = ["momGanaUno", "momGanaN", "momGrupoPremio", "momSacarPremioAria", "momOrdenar", "momOrdenarAyuda", "momSubirAria", "momBajarAria", "momOtroPremio", "momHayPersonas", "momHastaPremios", "momFrenoPersonas", "momFrenoRed", "momFrenoPersonasBajar", "momFrenoRedBajar", "momFrenoVacio", "momFrenoLargo", "momSacado", "momSacadoN", "momCuantosDe", "momCuantosDeN", "momSacarCorto"];
    for (const l of ["es", "en"] as const) {
      for (const clave of claves) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}.${clave}`).toBe("string");
        expect(texto as string, `${l}.${clave}`).not.toMatch(/[;«»·—–→]/);
        if (l === "en") expect(texto as string, `${l}.${clave}`).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });
});
