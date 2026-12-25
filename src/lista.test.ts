// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ names: ["Ana", "Beto"], prize: "" }));

vi.mock("./pagina", () => ({}));
vi.mock("./version-nueva", () => ({}));
vi.mock("./protocol/proof", () => ({ decodePreview: async () => ({ names: h.names, prize: h.prize }) }));

const TEXTOS = {
  es: {
    salaN: "{n} personas",
    salaPart: "{n} personas, {k} participaciones",
    salaRep: "repetido",
    listaCabina: "{g}, línea {l}",
    teleLinea0: "Roja",
    buscateNada: "No estás en la lista",
    buscateUno: "Estás en el puesto {p} de {n}",
    buscateVarios: "Aparecés {k} veces, en los puestos {p}",
    buscateDos: " Tu nombre exacto aparece {k} veces",
    vLugar: "Lugar {n}",
  },
  en: {
    salaN: "{n} people",
    salaPart: "{n} people, {k} entries",
    salaRep: "repeated",
    listaCabina: "{g}, {l} line",
    teleLinea0: "Red",
    buscateNada: "You are not on the list",
    buscateUno: "You are number {p} of {n}",
    buscateVarios: "You appear {k} times, at {p}",
    buscateDos: " Your exact name appears {k} times",
    vLugar: "Spot {n}",
  },
};

async function montar(search = ""): Promise<void> {
  vi.resetModules();
  history.replaceState(null, "", `/lista.html${search}`);
  document.body.innerHTML = `
    <p id="l-count"></p><p id="l-huella"></p>
    <p id="l-premio-row"></p><p id="l-premio"></p>
    <section id="l-ok"></section><section id="l-error"></section>
    <label for="l-buscar">Buscate</label><input id="l-buscar" /><p id="l-buscar-out"></p><ol id="l-lista"></ol>`;
  const { setLang, usarTextos } = await import("./idioma");
  usarTextos(TEXTOS);
  setLang("es");
  await import("./lista");
  await vi.waitFor(() => expect(document.querySelectorAll("#l-lista li")).toHaveLength(h.names.length));
}

beforeEach(() => {
  h.names = ["Ana", "Beto"];
  h.prize = "";
});

describe("la cabina de la lista para buscarse", () => {
  it("aparece cuando el enlace dice que el juego es Teleférico", async () => {
    await montar("?juego=teleferico");
    const cabinas = [...document.querySelectorAll("#l-lista .cabina")];
    expect(cabinas).toHaveLength(2);
    expect(cabinas[0]?.textContent).toBe("Guacamayas, línea Roja");
  });

  it.each(["", "?juego=race"])("no aparece sin ese dato o con otro juego (%s)", async (search) => {
    await montar(search);
    expect(document.querySelectorAll("#l-lista li")).toHaveLength(2);
    expect(document.querySelector("#l-lista .cabina")).toBeNull();
  });
});

describe("buscarse en la lista por palabras (#528)", () => {
  beforeEach(() => {
    // jsdom no se desplaza ni sabe de movimiento reducido.
    vi.stubGlobal("scrollBy", () => undefined);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
  });
  const buscarCon = async (q: string): Promise<string> => {
    const campo = document.getElementById("l-buscar") as HTMLInputElement;
    campo.value = q;
    campo.dispatchEvent(new Event("input"));
    return document.getElementById("l-buscar-out")?.textContent ?? "";
  };
  const marcadas = (): string[] => [...document.querySelectorAll("#l-lista li.match")].map((li) => li.textContent ?? "");

  it("María Gutiérrez encuentra a María Fernanda Gutiérrez Villarroel", async () => {
    h.names = ["Ana", "María Fernanda Gutiérrez Villarroel", "Sean O'Brien"];
    await montar();
    expect(await buscarCon("María Gutiérrez")).toBe("Estás en el puesto 2 de 3");
    expect(marcadas()).toEqual(["María Fernanda Gutiérrez Villarroel"]);
    expect(await buscarCon("Villarroel Maria")).toBe("Estás en el puesto 2 de 3");
    expect(await buscarCon("OBrien")).toBe("Estás en el puesto 3 de 3");
    expect(marcadas()).toEqual(["Sean O'Brien"]);
  });

  it("lleva hasta el nombre sin sacar de la pantalla el campo ni el muñeco de quien escribe", async () => {
    const mueve = vi.fn();
    vi.stubGlobal("scrollBy", mueve);
    vi.stubGlobal("innerHeight", 664);
    h.names = Array.from({ length: 60 }, (_, i) => `Persona ${i + 1}`);
    await montar();
    const yo = document.createElement("span"), en = (el: Element | null, top: number, height: number): void => void (el && (el.getBoundingClientRect = () => ({ top, height, bottom: top + height }) as DOMRect));
    yo.className = "lst-yo";
    document.body.prepend(yo);
    en(yo, 200, 86);
    document.querySelectorAll("#l-lista li").forEach((li, i) => en(li, 500 + 60 * i, 50));
    // Cerca, queda en el medio de la pantalla.
    await buscarCon("Persona 3");
    expect(mueve).toHaveBeenLastCalledWith({ top: 192, behavior: "smooth" });
    en(yo, 400, 86);
    await buscarCon("Persona 3");
    expect(mueve).toHaveBeenLastCalledWith({ top: 620 - 307, behavior: "smooth" });
    // Lejos, hasta donde el muñeco sigue entero.
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    await buscarCon("Persona 57");
    expect(mueve).toHaveBeenLastCalledWith({ top: 392, behavior: "auto" });
    // Al terminar de escribir, hasta su renglón: ahí ve cómo está escrito su nombre.
    const campo = document.getElementById("l-buscar") as HTMLInputElement, hastaElRenglon = { top: 500 + 60 * 56 - 307, behavior: "auto" };
    campo.dispatchEvent(new Event("change"));
    expect(mueve).toHaveBeenLastCalledWith(hastaElRenglon);
    await buscarCon("Persona 57");
    expect(mueve).toHaveBeenLastCalledWith({ top: 392, behavior: "auto" });
    campo.focus();
    campo.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(mueve).toHaveBeenLastCalledWith(hastaElRenglon);
    expect(document.activeElement).not.toBe(campo);
  });

  it("al terminar, quien ya recorrió la lista por su cuenta se queda donde está. Buscar en el teclado sí lo lleva", async () => {
    const mueve = vi.fn(), ve = Object.assign(new EventTarget(), { height: 380, scale: 1 });
    vi.stubGlobal("scrollBy", mueve);
    vi.stubGlobal("visualViewport", ve);
    h.names = Array.from({ length: 60 }, (_, i) => `Persona ${i + 1}`);
    await montar();
    const campo = document.getElementById("l-buscar") as HTMLInputElement;
    for (const como of ["touchmove", "wheel"]) {
      campo.focus();
      await buscarCon("Persona 57");
      mueve.mockClear();
      document.body.dispatchEvent(new Event(como, { bubbles: true }));
      ve.height = 664;
      ve.dispatchEvent(new Event("resize"));
      campo.dispatchEvent(new Event("change"));
      expect(mueve, como).not.toHaveBeenCalled();
      ve.height = 380;
      ve.dispatchEvent(new Event("resize"));
    }
    campo.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(mueve).toHaveBeenCalled();
    // Otra letra es otra búsqueda.
    document.body.dispatchEvent(new Event("touchmove", { bubbles: true }));
    await buscarCon("Persona 5");
    mueve.mockClear();
    campo.dispatchEvent(new Event("change"));
    expect(mueve).toHaveBeenCalledTimes(1);
  });

  it("en Android, cerrar el teclado con el botón de atrás también lleva hasta el nombre", async () => {
    const ve = Object.assign(new EventTarget(), { height: 664, scale: 1 }), mueve = vi.fn();
    vi.stubGlobal("visualViewport", ve);
    vi.stubGlobal("scrollBy", mueve);
    h.names = Array.from({ length: 60 }, (_, i) => `Persona ${i + 1}`);
    await montar();
    const campo = document.getElementById("l-buscar") as HTMLInputElement, queda = (alto: number, scale = 1): void => {
      Object.assign(ve, { height: alto / scale, scale });
      ve.dispatchEvent(new Event("resize"));
    };
    campo.focus();
    queda(380);
    await buscarCon("Persona 57");
    mueve.mockClear();
    // Aparece la barra del navegador, o acerca la página con dos dedos: sigue escribiendo.
    queda(436);
    queda(380, 2);
    queda(380);
    expect(mueve).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(campo);
    // Se cierra de a poco.
    for (const alto of [440, 480]) queda(alto);
    expect(mueve).not.toHaveBeenCalled();
    queda(560);
    expect(mueve).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(campo);
    queda(664);
    expect(mueve).toHaveBeenCalledTimes(1);
    // Sin nada escrito, o si ya no estaba en el campo, la página no se mueve.
    campo.value = "";
    for (const alto of [380, 664]) { campo.focus(); queda(alto); }
    campo.value = "Persona 57";
    campo.blur();
    for (const alto of [380, 664]) queda(alto);
    expect(mueve).toHaveBeenCalledTimes(1);
  });

  it("sin coincidencias sugiere probar solo con el apellido, en los dos idiomas", async () => {
    h.names = ["Ana Quispe", "Beto"];
    await montar();
    const { setLang } = await import("./idioma");
    expect(await buscarCon("Ana Mamani")).toBe("No estás en la lista");
    expect(marcadas()).toEqual([]);
    setLang("en");
    expect(await buscarCon("Ana Mamani")).toBe("You are not on the list");
  });
});

/** Dos líneas de persona con la forma de la sala: prefijo, 25 letras y una de cierre. */
const LINEA_A = `p1:${"a".repeat(25)}a`;
const LINEA_B = `p1:${"b".repeat(25)}q`;

const filas = (): string[] => [...document.querySelectorAll("#l-lista li")].map((li) => li.textContent ?? "");
const buscadorVisible = (): boolean =>
  ["#l-buscar", "#l-buscar-out", 'label[for="l-buscar"]'].every((sel) => !document.querySelector<HTMLElement>(sel)?.hidden);

describe("la lista en grande con líneas de persona", () => {
  it("una lista de líneas muestra Lugar n y no ofrece el buscador", async () => {
    h.names = [LINEA_A, LINEA_B];
    await montar();
    expect(filas()).toEqual(["Lugar 1", "Lugar 2"]);
    expect(document.getElementById("l-lista")?.innerHTML).not.toContain("p1:");
    for (const sel of ["#l-buscar", "#l-buscar-out", 'label[for="l-buscar"]']) expect(document.querySelector<HTMLElement>(sel)?.hidden).toBe(true);
  });

  it("una lista mezclada muestra los nombres como nombres y las líneas como Lugar n, sin buscador", async () => {
    h.names = ["Ana", LINEA_A];
    await montar();
    expect(filas()).toEqual(["Ana", "Lugar 2"]);
    expect(document.getElementById("l-lista")?.innerHTML).not.toContain("p1:");
    expect(buscadorVisible()).toBe(false);
  });

  it("una lista de nombres queda como siempre, con el buscador", async () => {
    h.names = ["Ana", "Beto"];
    await montar();
    expect(filas()).toEqual(["Ana", "Beto"]);
    expect(buscadorVisible()).toBe(true);
    for (const sel of ["#l-buscar", "#l-buscar-out", 'label[for="l-buscar"]']) expect(document.querySelector(sel)?.hasAttribute("hidden")).toBe(false);
  });

  it("el lugar se vuelve a escribir al cambiar de idioma", async () => {
    h.names = [LINEA_A, LINEA_B];
    await montar();
    const { setLang } = await import("./idioma");
    setLang("en");
    await vi.waitFor(() => expect(filas()).toEqual(["Spot 1", "Spot 2"]));
  });
});

describe("lo que se sortea, arriba de la lista", () => {
  const dice = async (prize: string): Promise<string | null | undefined> => {
    h.prize = prize;
    await montar();
    return document.getElementById("l-premio")?.textContent;
  };
  it("con muchos premios se lee cuántos son, cada uno con cuántos hay, y con lugar para cortar el renglón", async () => {
    const quince = "15 en orden: Polera,Stickers,Taza,Termo,Gorra,Buzo,Bolsa de tela,Libreta,Entrada doble,Canasta,Mochila,Llavero x4.";
    expect(await dice(quince)).toBe("15 premios: Polera, Stickers, Taza, Termo, Gorra, Buzo, Bolsa de tela, Libreta, Entrada doble, Canasta, Mochila, Llavero x4");
    // También los que quedaron sin nombre, y en el idioma en que se lee.
    expect(await dice("12 en orden: Bici, - x11.")).toBe("12 premios: Bici, 11 sin nombre");
    (await import("./idioma")).setLang("en");
    expect(document.getElementById("l-premio")?.textContent).toBe("12 prizes: Bici, 11 without a name");
  });
  it("un lugar que quien organiza dejó sin premio no es uno sin nombre", async () => {
    expect(await dice("4 en orden: Bici, -, Mate, Polera.")).toBe("3 premios: Bici, Mate, Polera");
  });
  it("con uno o con sus lugares escritos queda como siempre", async () => {
    for (const p of ["Bici", "1.er premio: Bici, 2.º premio: Termo"]) expect(await dice(p)).toBe(p);
  });
});
