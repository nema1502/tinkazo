// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { datoDePersona } from "./premio-publico";

const LISTA = ["María Fernanda Gutiérrez Villarroel", "Juan Cruz", "Ana", "Luz", "Mesa 4", "Beto (1/2)", "Beto (2/2)"];

describe("qué dato de una persona trae el premio", () => {
  it.each([
    ["Pedilo a nora@example.org", "correo"],
    ["Torta 70012345", "numero"],
    ["Torta, llamar al 700 12 345", "numero"],
    ["Torta, llamar al 7001-2345", "numero"],
    ["Retirar con +591 700 12345", "numero"],
    ["Retirar con +1 (555) 010-9999", "numero"],
    ["Entrada, CI 4567890", "numero"],
    ["Entrada, cel. 2 41 12 34", "numero"],
    ["Cena en calle Sucre 214", "direccion"],
    ["Cena en Av. Banzer 1200", "direccion"],
    ["Retirar en edificio Alfa, piso 3", "direccion"],
    ["Dinner at 12 Oak Hill Road", "direccion"],
    ["Torta para María Gutiérrez", "nombre"],
    ["torta para maria gutierrez", "nombre"],
    ["Torta para Ana", "nombre"],
    ["torta para ana", "nombre"],
    ["Un regalo de Beto", "nombre"],
    ["Ana", "nombre"],
  ])("%s", (premio, dato) => {
    expect(datoDePersona(premio, LISTA)).toBe(dato);
  });

  it.each([
    "", "Polera", "50 USD", "Bs 1.000", "1.500.000 Bs", "70.000.000 Bs", "10000000 Bs", "Bs 10000000", "$ 10000000", "2 entradas 12/12/2026", "Entradas 12-12-2026", "Entradas para el 12.12.2026",
    "Premios de 100, 200 y 300", "100 200 300", "Combo 2x1", "Viaje a Santa Cruz", "Lámpara de luz", "Luz LED", "Anaconda de peluche", "Mesa de ping pong", "Pen drive 64 GB", "Celular Samsung A15",
    "Auriculares JBL 520", "Cena para 2 en un restaurante", "Audífonos Sony WH-1000XM5", "Taladro inalámbrico 20 V",
  ])("nada en: %s", (premio) => {
    expect(datoDePersona(premio, LISTA)).toBeNull();
  });

  describe("quien está anotado con una sola palabra", () => {
    const SUELTOS = ["Juan", "Frida", "Ana", "Beto Rojas"];

    it.each(["Libro de Juan Rulfo", "Cuadro de Frida Kahlo", "Café Juan Valdez", "Disco de Ana Belén y Víctor Manuel"])("no lo nombra un premio común con un nombre propio adentro: %s", (premio) => {
      expect(datoDePersona(premio, SUELTOS)).toBeNull();
    });

    it.each(["Torta para Juan", "torta para juan", "Un regalo de Juan", "Regalo de Ana y Beto", "Juan", "Gift for Frida"])("sí lo nombra: %s", (premio) => {
      expect(datoDePersona(premio, SUELTOS)).toBe("nombre");
    });
  });

  it("con una lista de dos mil personas alcanza con una pasada corta", () => {
    const grande = Array.from({ length: 2000 }, (_, i) => `Persona Apellido${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26) % 26)} Otro`);
    const desde = performance.now();
    expect(datoDePersona("Polera oficial del evento, talla M", grande)).toBeNull();
    expect(performance.now() - desde).toBeLessThan(500);
  });
});

describe("la línea de debajo del premio", () => {
  const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
  const campo = (n = 1): HTMLInputElement => document.querySelector(n === 1 ? "#prize" : `#prize-lugares input[data-lugar="${n}"]`) as HTMLInputElement;
  const linea = (n = 1): string => document.getElementById(`prize-publico-${n}`)?.textContent ?? "no está";
  const escribir = (valor: string, n = 1): void => {
    campo(n).value = valor;
    campo(n).dispatchEvent(new Event("input", { bubbles: true }));
  };
  const esperar = (): void => void vi.advanceTimersByTime(1000);

  async function montar(ganadores = 1): Promise<void> {
    vi.resetModules();
    document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
    const p = await import("./participants");
    const g = await import("./ganadores");
    const turnos = await import("./turnos");
    const premios = await import("./premios");
    p.bindParticipants();
    g.montarGanadores();
    turnos.montarTurnos();
    premios.montarPremios();
    vi.useFakeTimers();
    p.setList("Ana Quispe\nBeto Mamani\nCarla Flores");
    if (ganadores > 1) {
      g.ponerGanadores(ganadores);
      premios.actualizarLugares();
    }
    esperar();
  }

  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    vi.useRealTimers();
    history.replaceState(null, "", "/");
  });

  it("no se ve nunca con un premio común, y la región está siempre", async () => {
    await montar();
    expect(linea()).toBe("");
    expect(document.getElementById("prize-publico-1")?.getAttribute("role")).toBe("status");
    escribir("Polera");
    esperar();
    expect(linea()).toBe("");
    expect(campo().hasAttribute("aria-describedby")).toBe(false);
    expect(document.body.textContent).not.toContain("a la vista de todos");
  });

  it("sale con un teléfono escrito, atada al campo, y se va apenas deja de estar", async () => {
    await montar();
    escribir("Torta, 70012345");
    expect(linea()).toBe("");
    esperar();
    expect(linea()).toBe("Todos van a ver ese número.");
    expect(campo().getAttribute("aria-describedby")).toBe("prize-publico-1");
    escribir("Torta");
    expect(linea()).toBe("");
    expect(campo().hasAttribute("aria-describedby")).toBe(false);
  });

  it("suma su línea a lo que ya describe el campo y, al irse, saca solo la suya", async () => {
    await montar();
    // Otra descripción del mismo campo, como la cuenta de letras que sobran de premios.ts.
    campo().setAttribute("aria-describedby", "otra-ayuda");
    escribir("Torta, 70012345");
    esperar();
    expect(campo().getAttribute("aria-describedby")?.split(" ").sort()).toEqual(["otra-ayuda", "prize-publico-1"]);
    escribir("Torta");
    expect(campo().getAttribute("aria-describedby")).toBe("otra-ayuda");
  });

  it("con varios lugares sale debajo del que lo trae, y una sola", async () => {
    await montar(3);
    escribir("Torta");
    escribir("Cena en calle Sucre 214", 2);
    escribir("Regalo para Ana Quispe", 3);
    esperar();
    expect([linea(1), linea(2), linea(3)]).toEqual(["", "Todos van a ver esa dirección.", ""]);
    expect(campo(2).closest(".premio-fila")?.nextElementSibling?.id).toBe("prize-publico-2");
    escribir("Cena", 2);
    expect([linea(1), linea(2), linea(3)]).toEqual(["", "", "Todos van a ver ese nombre."]);
  });

  it("sigue a la lista: si quien se nombra sale de ella, se va", async () => {
    await montar();
    escribir("Regalo para Ana Quispe");
    esperar();
    expect(linea()).toBe("Todos van a ver ese nombre.");
    (await import("./participants")).setList("Nora Paz\nBeto Mamani");
    esperar();
    expect(linea()).toBe("");
  });

  it("en turnos y en un Amigo secreto el campo ya no es un premio: no sale", async () => {
    history.replaceState(null, "", "/?modo=turnos");
    await montar();
    const turnos = await import("./turnos");
    for (const poner of [turnos.ponerModoTurnos, turnos.ponerModoAmigo]) {
      poner(true);
      escribir("Turnos, 70012345");
      esperar();
      expect(linea()).toBe("");
      poner(false);
    }
    escribir("Torta, 70012345");
    esperar();
    expect(linea()).toBe("Todos van a ver ese número.");
  });

  it("con la lista cerrada se va, y cambia con el idioma", async () => {
    await montar();
    escribir("Torta, nora@example.org");
    esperar();
    expect(linea()).toBe("Todos van a ver ese correo.");
    (await import("../i18n")).setLang("en");
    esperar();
    expect(linea()).toBe("Everyone will see that email.");
    (await import("../i18n")).setLang("es");
    (await import("./participants")).cerrarLista(true);
    esperar();
    expect(linea()).toBe("");
  });

  it("si los premios no entran en el sello, se dice eso solo", async () => {
    await montar(4);
    // Cuatro lugares piden cuatro nombres: con tres en la lista, el contador dice Ganan 3 y hay tres campos.
    (await import("./participants")).setList("Ana Quispe\nBeto Mamani\nCarla Flores\nDiego Rojas");
    for (const n of [1, 2, 3, 4]) escribir(`${"Premio bien largo ".repeat(3)}70012345`, n);
    esperar();
    expect(document.getElementById("prize-largo")?.hidden).toBe(false);
    expect([1, 2, 3, 4].map((n) => linea(n))).toEqual(["", "", "", ""]);
  });
});
