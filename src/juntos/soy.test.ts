// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cajaDeSoy, coincidencias, porNombreEntero, recordado } from "./soy";
import { tocayos } from "./tocayos";

const mandado = vi.hoisted(() => vi.fn((_texto: string): string => "whatsapp"));
vi.mock("../ui/mandar", () => ({ mandarTexto: async (x: string) => mandado(x) }));

/** ¿Sos vos?: se busca escribiendo, queda solo en este celular, se puede saltear y dice cuando hay dos que se llaman igual. */
const NOMBRES = ["Ana Quispe", "Ana Quispe (2)", "Beto Rojas", "Nora Vargas", "Noralí Vargas"];
let caja: ReturnType<typeof cajaDeSoy>;
const elegido = vi.fn();
const escribir = (q: string): void => {
  const i = caja.el.querySelector("input") as HTMLInputElement;
  i.value = q;
  i.dispatchEvent(new Event("input"));
};
const opciones = (): string[] => [...caja.el.querySelectorAll(".jv-soy-op")].map((b) => b.textContent ?? "");

beforeEach(() => {
  localStorage.clear();
  elegido.mockReset();
  document.body.replaceChildren();
  caja = cajaDeSoy("noche1", elegido);
  document.body.append(caja.el);
  caja.poner(NOMBRES);
});

afterEach(() => vi.useRealTimers());

describe("¿Sos vos?", () => {
  it("el nombre no queda en el celular: se borra al abrir otra noche, y pasadas las doce horas", () => {
    const elegir = (): void => {
      escribir("beto");
      caja.el.querySelector<HTMLButtonElement>(".jv-soy-op")?.click();
      expect(JSON.stringify({ ...localStorage })).toContain("Beto Rojas");
    };
    elegir();
    expect(recordado("noche2")).toBeNull();
    expect(localStorage.length).toBe(0);
    caja.el.querySelector<HTMLButtonElement>("[data-otro]")?.click();
    elegir();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 11 * 3_600_000);
    expect(recordado("noche1")?.nombre).toBe("Beto Rojas");
    vi.setSystemTime(Date.now() + 2 * 3_600_000);
    expect(recordado("noche1")).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it("no muestra ningún nombre hasta que se escribe, y encuentra sin tildes ni mayúsculas", () => {
    expect(caja.el.textContent).not.toContain("Quispe");
    escribir("b");
    expect(opciones()).toEqual([]);
    escribir("norali");
    expect(opciones()).toEqual(["Soy Noralí Vargas"]);
  });

  it("quien entró por el nombre del enlace se encuentra con su nombre y su apellido, y con menos no se le muestra a nadie", () => {
    const con = (q: string): string[] => porNombreEntero([...NOMBRES, "Cami"], q).ofrecer;
    for (const q of ["", "an", "ana", "quispe", "ana q", "an quispe", "be ro", "ana rojas", "(2)", "2"]) expect(con(q), q).toEqual([]);
    expect(con("quispe  ANA")).toEqual(["Ana Quispe", "Ana Quispe (2)"]);
    expect(con("norali vargas")).toEqual(["Noralí Vargas"]);
    expect(con("cami")).toEqual(["Cami"]);
    caja = cajaDeSoy("noche1", elegido, () => true, true);
    document.body.replaceChildren(caja.el);
    caja.poner(NOMBRES);
    expect(caja.el.querySelector("input")?.placeholder).toBe("Tu nombre y tu apellido");
    escribir("beto");
    expect(caja.el.textContent).toContain("Escribí tu nombre y tu apellido.");
    expect(opciones()).toEqual([]);
    // Con un nombre solo todavía no se sabe si falta: avisarle a quien organiza se ofrece cuando escribió los dos.
    expect(caja.el.querySelector("[data-avisar]")).toBeNull();
    escribir("beto rios");
    expect(caja.el.querySelector("[data-avisar]")).not.toBeNull();
    escribir("beto rojas");
    expect(opciones()).toEqual(["Soy Beto Rojas"]);
  });

  it("se encuentra también si escribe su nombre más largo que en la lista, si ahí va una inicial o si lo repite", () => {
    const lista = ["Ana Quispe", "Ana de la Cruz", "María Fernández", "Beto R.", "Nora"];
    const con = (q: string): string[] => porNombreEntero(lista, q).ofrecer;
    expect(con("Ana María Quispe Mamani")).toEqual(["Ana Quispe"]);
    expect(con("maria del carmen fernandez")).toEqual(["María Fernández"]);
    expect(con("beto rojas")).toEqual(["Beto R."]);
    expect(con("nora vargas")).toEqual(["Nora"]);
    expect(con("ana cruz")).toEqual(["Ana de la Cruz"]);
    // Una palabra repetida, o las que lleva cualquiera, no son nombre y apellido.
    for (const q of ["maria maria", "de la", "ana de la", "maria"]) expect(con(q), q).toEqual([]);
    // Con una lista de palabras escrita de corrido no se barre la sala.
    expect(con("ana quispe maria fernandez beto cruz nora")).toEqual([]);
  });

  it("con uno que se parece y puede ser otro, no se elige solo con la tecla, y se puede avisar que no está", () => {
    caja = cajaDeSoy("noche1", elegido, () => true, true);
    document.body.replaceChildren(caja.el);
    caja.poner(["Ana Quispe Rojas"]);
    escribir("ana quispe mamani");
    expect(opciones()).toEqual(["Soy Ana Quispe Rojas"]);
    caja.el.querySelector("input")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(elegido).not.toHaveBeenCalled();
    expect(caja.el.querySelector("[data-avisar]")).not.toBeNull();
    escribir("ana quispe");
    expect(caja.el.querySelector("[data-avisar]")).toBeNull();
    caja.el.querySelector("input")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(elegido).toHaveBeenCalledWith("Ana Quispe Rojas");
  });

  it("al elegirse saluda, avisa y se acuerda solo en ese celular y en esa noche", () => {
    escribir("beto");
    caja.el.querySelector<HTMLButtonElement>(".jv-soy-op")?.click();
    expect(elegido).toHaveBeenCalledWith("Beto Rojas");
    expect(caja.el.textContent).toContain("Hola, Beto Rojas");
    expect(recordado("noche1")?.nombre).toBe("Beto Rojas");
    expect(recordado("noche2")).toBeNull();
  });

  it("con dos personas que se llaman igual, lo dice", () => {
    expect(tocayos(NOMBRES, "Ana Quispe (2)")).toBe(2);
    expect(tocayos(NOMBRES, "Beto Rojas")).toBe(1);
    // En una lista numerada cada quien es uno: el número es parte de su nombre.
    for (const cual of ["Boleto", "Mesa", "Depto", "Persona", "Número #"]) {
      const lista = Array.from({ length: 40 }, (_, i) => `${cual} ${i + 1}`);
      expect(tocayos(lista, `${cual} 7`), cual).toBe(1);
    }
    escribir("ana");
    caja.el.querySelector<HTMLButtonElement>(".jv-soy-op")?.click();
    expect(caja.el.textContent).toContain("Hay 2 personas con ese nombre");
  });

  it("se puede saltear, y volver a buscarse después", () => {
    caja.el.querySelector<HTMLButtonElement>("[data-mirar]")?.click();
    expect(elegido).toHaveBeenCalledWith(null);
    expect(caja.el.querySelector("input")).toBeNull();
    caja.el.querySelector<HTMLButtonElement>("[data-buscar]")?.click();
    expect(caja.el.querySelector("input")).not.toBeNull();
  });

  it("no pierde lo escrito si la lista cambia mientras tanto", () => {
    escribir("carl");
    expect(opciones()).toEqual([]);
    expect(caja.el.textContent).toContain("No te encontramos");
    caja.poner([...NOMBRES, "Carla Paz"]);
    expect((caja.el.querySelector("input") as HTMLInputElement).value).toBe("carl");
    expect(opciones()).toEqual(["Soy Carla Paz"]);
  });

  it("quien no está le avisa a quien organiza en un toque, mientras la lista se puede arreglar", () => {
    escribir("carla paz");
    expect(caja.el.querySelector("[data-avisar]")).toBeNull();
    document.body.replaceChildren();
    caja = cajaDeSoy("noche1", elegido, () => true);
    document.body.append(caja.el);
    caja.poner(NOMBRES);
    escribir("Carla Paz");
    caja.el.querySelector<HTMLButtonElement>("[data-avisar]")?.click();
    expect(mandado).toHaveBeenCalledTimes(1);
    expect(mandado.mock.calls[0]?.[0]).toContain("Carla Paz");
    escribir("beto");
    expect(caja.el.querySelector("[data-avisar]")).toBeNull();
  });

  it("con muchos parecidos pide escribir más, y nunca pone la lista entera", () => {
    const muchos = Array.from({ length: 40 }, (_, i) => `Ana ${String.fromCharCode(65 + (i % 26))}${i}x`);
    expect(coincidencias(muchos, "ana").ofrecer).toHaveLength(5);
    expect(coincidencias(muchos, "ana").total).toBe(40);
  });

  it("un nombre de la lista entra siempre como texto", () => {
    caja.poner(["<img src=x onerror=alert(1)>", "Beto"]);
    escribir("img");
    caja.el.querySelector<HTMLButtonElement>(".jv-soy-op")?.click();
    expect(caja.el.querySelector("img")).toBeNull();
    expect(caja.el.textContent).toContain("Hola, <img");
  });
});
