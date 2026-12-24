// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * Los campos de premio por lugar en la página: lo que no entra en lo que se sella se ve al escribir, debajo de los
 * campos, y deja de verse al acortar. Con la página de mentira y sin red.
 */

function armarPagina(ganadores: number): void {
  // La misma estructura de index.html: las sugerencias viven dentro de #premio-campo y los lugares cuelgan de
  // #ganadores-control, fuera de él.
  document.body.innerHTML =
    `<details id="mas-opciones"><summary>Premio</summary><div class="field premio-campo" id="premio-campo">` +
    `<label for="prize" id="prize-etiqueta" class="sr-only">¿Qué se sortea?</label><div class="premio-fila"><span id="prize-n1" hidden></span><input id="prize" maxlength="60"></div>` +
    `<div id="prize-chips" role="group" aria-labelledby="prize-etiqueta"></div><div id="prize-plata" role="status" hidden></div></div>` +
    `<div id="ganadores-control"><button type="button" id="btn-premios-lugar" hidden></button>` +
    `<div id="prize-lugares" hidden></div></div></details>` +
    `<input id="nw" type="number" value="${ganadores}">`;
}

const lugar = (n: number): HTMLInputElement =>
  (n === 1 ? document.getElementById("prize") : document.querySelector(`#prize-lugares input[data-lugar="${n}"]`)) as HTMLInputElement;

/** Escribe en un campo como lo hace el teclado: el valor y el `input` que sube hasta la caja. */
function escribir(n: number, texto: string): void {
  const campo = lugar(n);
  campo.value = texto;
  campo.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
});

describe("la página de estas pruebas sigue a index.html", () => {
  /** Los elementos de los premios que usan estas pruebas. */
  const IDS = [
    "premio-campo",
    "prize-etiqueta",
    "prize-n1",
    "prize",
    "prize-chips",
    "prize-plata",
    "ganadores-control",
    "btn-premios-lugar",
    "prize-lugares",
  ];
  /** Dónde está cada uno respecto de los otros, y lo que lo nombra para el lector de pantalla. */
  const forma = (doc: Document): unknown[] =>
    IDS.map((id) => {
      const el = doc.getElementById(id);
      let padre = el?.parentElement ?? null;
      while (padre && !IDS.includes(padre.id)) padre = padre.parentElement;
      return {
        id,
        existe: el !== null,
        dentroDe: padre?.id ?? null,
        enSuFila: el?.parentElement?.classList.contains("premio-fila") ?? false,
        rol: el?.getAttribute("role") ?? null,
        nombradoPor: el?.getAttribute("aria-labelledby") ?? null,
        para: el?.getAttribute("for") ?? null,
      };
    });
  const orden = (doc: Document): string[] => [...doc.querySelectorAll(IDS.map((id) => `#${id}`).join(","))].map((e) => e.id);

  it("los campos, las sugerencias, su rótulo y el aviso están donde están en la página de verdad, y en el mismo orden", () => {
    const real = new DOMParser().parseFromString(readFileSync(join(process.cwd(), "index.html"), "utf8"), "text/html");
    armarPagina(3);
    expect(forma(document)).toEqual(forma(real));
    expect(orden(document)).toEqual(orden(real));
  });
});

describe("un texto armado vuelve a sus campos", () => {
  it("si el 1.º quedó vacío, el 2.º vuelve a su campo y no al cuadro del 1.er premio", async () => {
    armarPagina(3);
    const { montarPremios, ponerPremio, premioActual } = await import("./premios");
    montarPremios();
    ponerPremio("2.º premio: Termo, 3.er premio: Libro");
    expect(lugar(1).value).toBe("");
    expect(lugar(2).value).toBe("Termo");
    expect(lugar(3).value).toBe("Libro");
    // Al volver a armarlo, cada premio conserva su lugar.
    expect(premioActual()).toBe("2.º premio: Termo, 3.er premio: Libro");
  });

  it("con un lugar vacío en medio, hay campo hasta el lugar más alto aunque ahora gane uno solo", async () => {
    armarPagina(1);
    const { montarPremios, ponerPremio } = await import("./premios");
    montarPremios();
    ponerPremio("1.er premio: Bici, 3.er premio: Libro");
    expect(lugar(1).value).toBe("Bici");
    expect(lugar(2).value).toBe("");
    expect(lugar(3).value).toBe("Libro");
  });
});

describe("cada campo dice de qué lugar es", () => {
  /** El rótulo a la vista de cada lugar, del 1.º en adelante. */
  const rotulos = (): string[] => {
    const primero = document.getElementById("prize-n1") as HTMLElement;
    const resto = [...document.querySelectorAll("#prize-lugares .premio-fila .premio-lugar-n")].map((e) => e.textContent ?? "");
    return [primero.hidden ? "" : (primero.textContent ?? ""), ...resto];
  };

  it("con tres ganadores y premio en otro lugar, cada campo lleva su rótulo, también el primero", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    escribir(2, "Termo");
    expect(rotulos()).toEqual(["1.er premio", "2.º premio", "3.er premio"]);
    expect(lugar(1).getAttribute("aria-label")).toBe("1.er premio");
  });

  it("con tres ganadores y solo el cuadro de arriba escrito, ese no dice 1.er premio: se lo llevan todos", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    escribir(1, "Bici");
    expect(rotulos()).toEqual(["", "2.º premio", "3.er premio"]);
    expect(lugar(1).hasAttribute("aria-label")).toBe(false);
  });

  it("al borrar el premio del otro lugar, el cuadro de arriba vuelve a ser el de todos", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    escribir(1, "Bici");
    escribir(3, "Libro");
    expect(rotulos()[0]).toBe("1.er premio");
    escribir(3, "  ");
    expect(rotulos()[0]).toBe("");
  });

  it("un texto por lugares que vuelve a sus campos rotula el primero", async () => {
    armarPagina(3);
    const { montarPremios, ponerPremio } = await import("./premios");
    montarPremios();
    ponerPremio("1.er premio: Bici, 2.º premio: Termo");
    expect(rotulos()[0]).toBe("1.er premio");
  });

  it("el rótulo sigue a la vista después de escribir", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    escribir(1, "Bici");
    escribir(2, "Termo");
    expect(rotulos()).toEqual(["1.er premio", "2.º premio", "3.er premio"]);
    escribir(1, "Bicicleta");
    expect(rotulos()).toEqual(["1.er premio", "2.º premio", "3.er premio"]);
  });

  it("cada lugar va en su propio renglón con su rótulo al lado del campo", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    const fila = lugar(2).parentElement as HTMLElement;
    expect(fila.className).toBe("premio-fila");
    expect(fila.firstElementChild?.textContent).toBe("2.º premio");
  });

  it("con un solo ganador, el cuadro queda como siempre, sin rótulo ni nombre de lugar", async () => {
    armarPagina(1);
    const { montarPremios } = await import("./premios");
    montarPremios();
    expect((document.getElementById("prize-n1") as HTMLElement).hidden).toBe(true);
    expect(lugar(1).hasAttribute("aria-label")).toBe(false);
  });

  it("al volver de tres ganadores a uno, el rótulo del primero se va", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    escribir(2, "Termo");
    expect(rotulos()[0]).toBe("1.er premio");
    const nw = document.getElementById("nw") as HTMLInputElement;
    nw.value = "1";
    nw.dispatchEvent(new Event("change"));
    expect((document.getElementById("prize-n1") as HTMLElement).hidden).toBe(true);
    expect(lugar(1).hasAttribute("aria-label")).toBe(false);
  });
});

describe("vaciar los lugares", () => {
  it("borra los premios del 2.º lugar en adelante y deja el del 1.er premio", async () => {
    armarPagina(3);
    const { montarPremios, premioActual, vaciarLugares } = await import("./premios");
    montarPremios();
    escribir(1, "Bici");
    escribir(2, "Termo");
    escribir(3, "Libro");
    vaciarLugares();
    expect([lugar(1).value, lugar(2).value, lugar(3).value]).toEqual(["Bici", "", ""]);
    expect(premioActual()).toBe("Bici");
  });
});

describe("los nombres largos", () => {
  it("nunca piden acortar nada: entran todos, y el campo conserva lo que se escribió", async () => {
    armarPagina(5);
    const { lugaresDeMeta, montarPremios, premioActual } = await import("./premios");
    montarPremios();
    const nombre = (n: number): string => `Auriculares inalámbricos con micrófono modelo ${n}`;
    for (const n of [1, 2, 3, 4, 5]) escribir(n, nombre(n));
    expect(new TextEncoder().encode(premioActual()).length).toBeLessThanOrEqual(160);
    expect(lugaresDeMeta(premioActual())?.map((l) => l.premio)).toEqual([1, 2, 3, 4, 5].map(nombre));
    expect([1, 2, 3, 4, 5].map((n) => lugar(n).value)).toEqual([1, 2, 3, 4, 5].map(nombre));
    expect(document.querySelector("[aria-invalid]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/letra|acort|no entra/i);
  });
});

describe("las sugerencias y los recientes sirven para el lugar que tiene el foco", () => {
  it("al enfocar el 2.º premio salen los recientes y elegir uno lo pone en ese lugar", async () => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["Termo"]));
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    const chips = document.getElementById("prize-chips") as HTMLElement;
    const campo2 = lugar(2);
    campo2.focus();
    expect(document.getElementById("premio-campo")!.classList.contains("sugiere")).toBe(true);
    expect(chips.querySelector("button")?.textContent).toContain("Termo");
    chips.querySelector<HTMLButtonElement>("button[data-premio='Termo']")!.click();
    expect(campo2.value).toBe("Termo");
    expect(lugar(1).value).toBe("");
    expect(document.getElementById("premio-campo")!.classList.contains("sugiere")).toBe(false);
  });

  it("al escribir en un lugar las sugerencias se van, y al vaciarlo vuelven", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    lugar(2).focus();
    expect(document.getElementById("premio-campo")!.classList.contains("sugiere")).toBe(true);
    escribir(2, "Gorra");
    expect(document.getElementById("premio-campo")!.classList.contains("sugiere")).toBe(false);
    escribir(2, "");
    expect(document.getElementById("premio-campo")!.classList.contains("sugiere")).toBe(true);
  });

  it("el botón de la sugerencia se marca según el lugar que tiene el foco", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    escribir(1, "Libro");
    escribir(2, "Termo");
    lugar(2).focus();
    const boton = document.querySelector<HTMLButtonElement>("#prize-chips button[data-premio='Termo']");
    expect(boton?.getAttribute("aria-pressed")).toBe("true");
  });

  it("con la flecha abajo se llega a las sugerencias del 2.º premio y elegir escribe en ese lugar", async () => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["Termo"]));
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    const campo2 = lugar(2);
    campo2.focus();
    expect(document.getElementById("premio-campo")!.classList.contains("sugiere")).toBe(true);
    campo2.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    const boton = document.activeElement as HTMLButtonElement;
    expect(boton.tagName).toBe("BUTTON");
    expect(boton.dataset.premio).toBe("Termo");
    expect(document.getElementById("premio-campo")!.classList.contains("sugiere")).toBe(true);
    boton.click();
    expect(campo2.value).toBe("Termo");
    expect(lugar(1).value).toBe("");
  });

  it("el grupo de sugerencias dice para qué lugar son y sigue al campo con foco", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    const chips = document.getElementById("prize-chips") as HTMLElement;
    escribir(2, "Termo");
    lugar(1).focus();
    expect(chips.getAttribute("aria-label")).toBe(T.es.prizeSugerencias(1));
    lugar(3).focus();
    expect(chips.getAttribute("aria-label")).toBe(T.es.prizeSugerencias(3));
    expect(chips.getAttribute("aria-label")).toContain("3.er premio");
    expect(chips.hasAttribute("aria-labelledby")).toBe(false);
  });

  it("con un solo ganador, el grupo se llama como el cuadro y no habla del 1.er premio", async () => {
    armarPagina(1);
    const { montarPremios } = await import("./premios");
    montarPremios();
    const chips = document.getElementById("prize-chips") as HTMLElement;
    lugar(1).focus();
    expect(chips.getAttribute("aria-labelledby")).toBe("prize-etiqueta");
    expect(chips.hasAttribute("aria-label")).toBe(false);
  });

  it("con varios ganadores y nada escrito en otro lugar, el grupo del cuadro de arriba tampoco dice 1.er premio", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    const chips = document.getElementById("prize-chips") as HTMLElement;
    lugar(1).focus();
    expect(chips.getAttribute("aria-labelledby")).toBe("prize-etiqueta");
    lugar(2).focus();
    expect(chips.getAttribute("aria-label")).toBe(T.es.prizeSugerencias(2));
  });

  it("un reciente armado por lugares se ofrece en un lugar premio por premio, y el sello se sigue leyendo por lugares", async () => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["1.er premio: Termo, 2.º premio: Bici"]));
    armarPagina(3);
    const { lugaresDeMeta, montarPremios, premioActual } = await import("./premios");
    montarPremios();
    escribir(1, "Libro");
    lugar(2).focus();
    const ofrecidos = [...document.querySelectorAll<HTMLButtonElement>("#prize-chips button[data-premio]")].map((b) => b.dataset.premio);
    expect(ofrecidos).toContain("Termo");
    expect(ofrecidos).toContain("Bici");
    expect(ofrecidos.some((p) => (p ?? "").includes("premio:"))).toBe(false);
    document.querySelector<HTMLButtonElement>("#prize-chips button[data-premio='Bici']")!.click();
    expect(lugar(2).value).toBe("Bici");
    expect(lugaresDeMeta(premioActual())?.map((l) => [l.lugar, l.premio])).toEqual([
      [1, "Libro"],
      [2, "Bici"],
    ]);
  });

  it("en el cuadro de arriba, el reciente armado se sigue ofreciendo entero y vuelve a sus campos", async () => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["1.er premio: Termo, 2.º premio: Bici"]));
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    lugar(2).focus();
    lugar(1).focus();
    // El botón muestra el texto limpio, que puede cambiar la marca del 2.º: se lo busca por lo que lleva.
    const armado = [...document.querySelectorAll<HTMLButtonElement>("#prize-chips button[data-premio]")].find(
      (b) => (b.dataset.premio ?? "").includes("Termo") && (b.dataset.premio ?? "").includes("Bici"),
    );
    expect(armado).toBeDefined();
    armado!.click();
    expect([lugar(1).value, lugar(2).value]).toEqual(["Termo", "Bici"]);
  });

  it("un premio armado que se recuerda al sellar se ofrece después en cada lugar, premio por premio", async () => {
    armarPagina(3);
    const { armarMeta, leerRecientes, lugaresDeMeta, montarPremios, recordarPremio } = await import("./premios");
    montarPremios();
    // El camino de verdad: el sello llama a recordarPremio con el texto armado.
    recordarPremio(armarMeta(["Termo", "Bici", "Libro"], "es"));
    expect(lugaresDeMeta(leerRecientes()[0] ?? "")?.map((l) => l.premio)).toEqual(["Termo", "Bici", "Libro"]);
    lugar(2).focus();
    const ofrecidos = [...document.querySelectorAll<HTMLButtonElement>("#prize-chips button[data-premio]")].map((b) => b.dataset.premio ?? "");
    expect(ofrecidos).toEqual(expect.arrayContaining(["Termo", "Bici", "Libro"]));
    expect(ofrecidos.some((p) => p.includes("premio:"))).toBe(false);
  });

  it("un reciente guardado antes, con la marca del 2.º cambiada por una o, también vuelve a sus lugares", async () => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["1.er premio: Termo, 2.o premio: Bici, 3.er premio: Libro"]));
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    lugar(2).focus();
    const ofrecidos = [...document.querySelectorAll<HTMLButtonElement>("#prize-chips button[data-premio]")].map((b) => b.dataset.premio ?? "");
    expect(ofrecidos).toEqual(expect.arrayContaining(["Termo", "Bici", "Libro"]));
    lugar(1).focus();
    const armado = [...document.querySelectorAll<HTMLButtonElement>("#prize-chips button[data-premio]")].find((b) =>
      (b.dataset.premio ?? "").includes("Bici"),
    );
    expect(armado?.dataset.premio).toBe("1.er premio: Termo, 2.º premio: Bici, 3.er premio: Libro");
    armado!.click();
    expect([lugar(1).value, lugar(2).value, lugar(3).value]).toEqual(["Termo", "Bici", "Libro"]);
  });

  it("al enfocar el campo de un lugar, las sugerencias que se abren debajo se llevan a la vista una vez", async () => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["Termo"]));
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    const encuadrados: { el: Element; op: unknown }[] = [];
    Element.prototype.scrollIntoView = function (this: Element, op?: boolean | ScrollIntoViewOptions): void {
      encuadrados.push({ el: this, op });
    };
    try {
      const chips = document.getElementById("prize-chips") as HTMLElement;
      lugar(3).focus();
      expect(encuadrados).toEqual([{ el: chips, op: { block: "nearest" } }]);
      // Tocar el mismo campo con las sugerencias ya a la vista no vuelve a mover nada.
      lugar(3).dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(encuadrados).toHaveLength(1);
      // El foco se queda en el campo, para seguir escribiendo.
      expect(document.activeElement).toBe(lugar(3));
      // Al pasar a otro lugar las sugerencias se mudan con él, y se vuelven a acercar.
      lugar(2).focus();
      expect(encuadrados).toHaveLength(2);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("elegir con el puntero una sugerencia del 2.º premio deja el foco en ese campo y no en Sumar uno", async () => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["Termo"]));
    armarPagina(3);
    document.getElementById("ganadores-control")!.insertAdjacentHTML("afterbegin", '<button type="button" id="nw-mas">+</button>');
    const { montarPremios } = await import("./premios");
    montarPremios();
    const campo2 = lugar(2);
    campo2.focus();
    // El puntero no le saca el foco al campo (el mousedown de la caja lo evita): el clic llega con el foco en el campo.
    document.querySelector<HTMLButtonElement>("#prize-chips button[data-premio='Termo']")!.click();
    expect(campo2.value).toBe("Termo");
    expect(document.activeElement).toBe(campo2);
  });

  it("la flecha abajo lleva a la vista la sugerencia que enfoca", async () => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["Termo"]));
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    const encuadrados: { el: Element; op: unknown }[] = [];
    Element.prototype.scrollIntoView = function (this: Element, op?: boolean | ScrollIntoViewOptions): void {
      encuadrados.push({ el: this, op });
    };
    try {
      lugar(3).focus();
      lugar(3).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      const boton = document.activeElement as HTMLButtonElement;
      expect(boton.tagName).toBe("BUTTON");
      expect(encuadrados).toContainEqual({ el: boton, op: { block: "nearest" } });
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("con el foco en una sugerencia, la flecha abajo pasa a la siguiente y no vuelve a la primera", async () => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["Termo"]));
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    lugar(2).focus();
    lugar(2).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    const primero = document.activeElement as HTMLButtonElement;
    expect(primero.tagName).toBe("BUTTON");
    primero.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    const segundo = document.activeElement as HTMLButtonElement;
    expect(segundo.tagName).toBe("BUTTON");
    expect(segundo).not.toBe(primero);
  });

  it("pasar el foco del 1.er premio a un lugar y de un lugar a otro deja las sugerencias a la vista", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    const sugiere = (): boolean => document.getElementById("premio-campo")!.classList.contains("sugiere");
    lugar(1).focus();
    expect(sugiere()).toBe(true);
    lugar(2).focus();
    expect(sugiere()).toBe(true);
    lugar(3).focus();
    expect(sugiere()).toBe(true);
  });

  it("con el foco en el 3.er lugar la caja queda justo después de ese campo y vuelve al 1.er premio", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    const chips = document.getElementById("prize-chips") as HTMLElement;
    const campo3 = lugar(3);
    campo3.focus();
    expect(campo3.nextElementSibling).toBe(chips);
    expect(chips.getAttribute("aria-label")).toBe(T.es.prizeSugerencias(3));
    expect(chips.getAttribute("aria-label")).toContain("3.er premio");
    lugar(1).focus();
    expect(chips.parentElement?.id).toBe("premio-campo");
    expect(chips.nextElementSibling?.id).toBe("prize-plata");
  });

  it("al elegir una sugerencia con el teclado el foco vuelve al campo que se escribía", async () => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["Termo"]));
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    const campo3 = lugar(3);
    campo3.focus();
    campo3.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    const boton = document.activeElement as HTMLButtonElement;
    expect(boton.tagName).toBe("BUTTON");
    boton.click();
    expect(campo3.value).toBe("Termo");
    expect(document.activeElement).toBe(campo3);
  });

  it("Escape sobre una sugerencia las cierra y no se reabren hasta escribir o salir del campo", async () => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["Termo"]));
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    const sugiere = (): boolean => document.getElementById("premio-campo")!.classList.contains("sugiere");
    const campo2 = lugar(2);
    campo2.focus();
    expect(sugiere()).toBe(true);
    campo2.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    const boton = document.activeElement as HTMLButtonElement;
    expect(boton.tagName).toBe("BUTTON");
    boton.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(sugiere()).toBe(false);
    expect(document.activeElement).toBe(campo2);
    // Volver a tocar el campo no las reabre: solo una tecla que escriba o salir del campo.
    campo2.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(sugiere()).toBe(false);
    escribir(2, "Gorra");
    expect(sugiere()).toBe(false);
    escribir(2, "");
    expect(sugiere()).toBe(true);
    // Salir del campo y volver lo deja como nuevo.
    campo2.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    const otro = document.activeElement as HTMLButtonElement;
    otro.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(sugiere()).toBe(false);
    lugar(3).focus();
    expect(sugiere()).toBe(true);
    campo2.focus();
    expect(sugiere()).toBe(true);
  });
});

describe("las sugerencias siguen en la página aunque los campos por lugar se rearmen", () => {
  const chips = (): HTMLElement | null => document.getElementById("prize-chips");
  const sugiere = (): boolean => document.getElementById("premio-campo")!.classList.contains("sugiere");
  /** Cambia cuántos ganan como lo hace el contador, sin mover el foco. */
  const cambiarGanadores = (n: number): void => {
    const nw = document.getElementById("nw") as HTMLInputElement;
    nw.value = String(n);
    nw.dispatchEvent(new Event("change"));
  };
  /** La caja está en su sitio de siempre: debajo del 1.er premio, antes del aviso de largo. */
  const enSuSitio = (): boolean => chips()?.parentElement?.id === "premio-campo" && chips()?.nextElementSibling?.id === "prize-plata";

  beforeEach(() => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["Termo"]));
  });

  it("con el foco en el 2.º lugar, cambiar cuántos ganan no se las lleva y vuelven junto al campo enfocado", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    lugar(2).focus();
    expect(lugar(2).nextElementSibling).toBe(chips());
    cambiarGanadores(4);
    expect(chips()?.isConnected).toBe(true);
    expect(enSuSitio()).toBe(true);
    lugar(2).focus();
    expect(lugar(2).nextElementSibling).toBe(chips());
    expect(sugiere()).toBe(true);
    chips()!.querySelector<HTMLButtonElement>("button[data-premio='Termo']")!.click();
    expect(lugar(2).value).toBe("Termo");
    expect(lugar(1).value).toBe("");
  });

  it("con el foco en el 2.º lugar, volver a un solo ganador no se lleva las sugerencias del 1.er premio", async () => {
    armarPagina(3);
    const { montarPremios } = await import("./premios");
    montarPremios();
    lugar(2).focus();
    cambiarGanadores(1);
    expect(lugar(2)).toBeNull();
    expect(enSuSitio()).toBe(true);
    lugar(1).focus();
    expect(sugiere()).toBe(true);
    chips()!.querySelector<HTMLButtonElement>("button[data-premio='Termo']")!.click();
    expect(lugar(1).value).toBe("Termo");
  });

  it("con el foco en el 3.er lugar, cambiar de idioma no se las lleva y siguen hablando de ese lugar", async () => {
    armarPagina(3);
    const i18n = await import("../i18n");
    const { montarPremios } = await import("./premios");
    montarPremios();
    lugar(3).focus();
    try {
      i18n.setLang("en");
      expect(enSuSitio()).toBe(true);
      lugar(3).focus();
      expect(lugar(3).nextElementSibling).toBe(chips());
      expect(chips()!.getAttribute("aria-label")).toBe(T.en.prizeSugerencias(3));
      chips()!.querySelector<HTMLButtonElement>("button[data-premio='Termo']")!.click();
      expect(lugar(3).value).toBe("Termo");
    } finally {
      i18n.setLang("es");
    }
  });

  it("con el foco en un lugar, que la lista achique los campos no se las lleva", async () => {
    armarPagina(5);
    const g = await import("./ganadores");
    const { montarPremios } = await import("./premios");
    montarPremios();
    lugar(4).focus();
    g.lineasDeLaLista(3);
    expect(lugar(4)).toBeNull();
    expect(enSuSitio()).toBe(true);
  });

  it("al salir de los campos de premio la caja vuelve a su sitio, y al volver a un lugar se va con él", async () => {
    armarPagina(3);
    document.body.insertAdjacentHTML("beforeend", '<button type="button" id="otra-cosa">Otra cosa</button>');
    const { montarPremios } = await import("./premios");
    montarPremios();
    lugar(2).focus();
    expect(lugar(2).nextElementSibling).toBe(chips());
    (document.getElementById("otra-cosa") as HTMLButtonElement).focus();
    expect(enSuSitio()).toBe(true);
    expect(sugiere()).toBe(false);
    lugar(3).focus();
    expect(lugar(3).nextElementSibling).toBe(chips());
    expect(sugiere()).toBe(true);
  });

  it("Escape sobre una sugerencia del 1.er premio las cierra hasta escribir o salir de los premios", async () => {
    armarPagina(3);
    document.body.insertAdjacentHTML("beforeend", '<button type="button" id="otra-cosa">Otra cosa</button>');
    const { montarPremios } = await import("./premios");
    montarPremios();
    lugar(1).focus();
    lugar(1).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    const boton = document.activeElement as HTMLButtonElement;
    expect(boton.tagName).toBe("BUTTON");
    boton.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(sugiere()).toBe(false);
    expect(document.activeElement).toBe(lugar(1));
    lugar(1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(sugiere()).toBe(false);
    escribir(1, "G");
    escribir(1, "");
    expect(sugiere()).toBe(true);
    lugar(1).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(sugiere()).toBe(false);
    (document.getElementById("otra-cosa") as HTMLButtonElement).focus();
    lugar(1).focus();
    expect(sugiere()).toBe(true);
  });

  it("después de rearmar los campos, Escape sobre una sugerencia del 2.º lugar las deja cerradas hasta salir", async () => {
    armarPagina(3);
    document.body.insertAdjacentHTML("beforeend", '<button type="button" id="otra-cosa">Otra cosa</button>');
    const { montarPremios } = await import("./premios");
    montarPremios();
    lugar(2).focus();
    cambiarGanadores(4);
    lugar(2).focus();
    lugar(2).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    const boton = document.activeElement as HTMLButtonElement;
    expect(boton.tagName).toBe("BUTTON");
    expect(lugar(2).nextElementSibling).toBe(chips());
    boton.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(sugiere()).toBe(false);
    expect(document.activeElement).toBe(lugar(2));
    lugar(2).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(sugiere()).toBe(false);
    (document.getElementById("otra-cosa") as HTMLButtonElement).focus();
    expect(enSuSitio()).toBe(true);
    lugar(2).focus();
    expect(sugiere()).toBe(true);
  });
});

describe("los campos por lugar siguen lo que dice el contador", () => {
  it("con cinco pedidos y tres nombres, hay campos hasta el 3.er lugar, y al crecer la lista vuelven los demás con lo escrito", async () => {
    armarPagina(5);
    const g = await import("./ganadores");
    const { montarPremios } = await import("./premios");
    montarPremios();
    escribir(4, "Libro");
    g.lineasDeLaLista(3);
    expect(g.ganadoresMostrados()).toBe(3);
    expect(lugar(3)).not.toBeNull();
    expect(lugar(4)).toBeNull();
    g.lineasDeLaLista(8);
    expect(lugar(5)).not.toBeNull();
    expect(lugar(4).value).toBe("Libro");
  });

  it("cambiar de idioma con la lista achicada no pierde lo escrito en un lugar que no se ve", async () => {
    armarPagina(5);
    const g = await import("./ganadores");
    const i18n = await import("../i18n");
    const { montarPremios } = await import("./premios");
    montarPremios();
    escribir(4, "Libro");
    g.lineasDeLaLista(3);
    i18n.setLang("en");
    i18n.setLang("es");
    g.lineasDeLaLista(8);
    expect(lugar(4).value).toBe("Libro");
  });

  it("lo que se guarda lleva también lo de los lugares que la lista sacó de la vista, y al reponerlo vuelve cuando la lista alcanza", async () => {
    armarPagina(5);
    const g = await import("./ganadores");
    const { montarPremios, premiosDeLaReserva, reponerLugares } = await import("./premios");
    montarPremios();
    escribir(2, "Termo");
    escribir(4, "Libro");
    g.lineasDeLaLista(3);
    expect(premiosDeLaReserva()).toEqual(["Termo", "", "Libro", ""]);
    // Lo que está a la vista manda sobre lo guardado de ese mismo lugar.
    escribir(2, "Gorra");
    expect(premiosDeLaReserva()).toEqual(["Gorra", "", "Libro", ""]);
    // Otra vez la página, con la lista corta: lo del 4.º lugar no tiene campo y espera.
    reponerLugares(["Termo", "", "Libro"]);
    expect(lugar(2).value).toBe("Termo");
    expect(lugar(4)).toBeNull();
    g.lineasDeLaLista(8);
    expect(lugar(4).value).toBe("Libro");
  });

  it("empezar de nuevo vacía también lo que quedó guardado de un lugar que no se ve", async () => {
    armarPagina(3);
    const g = await import("./ganadores");
    const { montarPremios, vaciarLugares } = await import("./premios");
    montarPremios();
    escribir(3, "Libro");
    g.lineasDeLaLista(2);
    vaciarLugares();
    g.lineasDeLaLista(8);
    expect(lugar(3).value).toBe("");
  });
});
