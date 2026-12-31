// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leerLista, sinDibujos } from "./lista-pegada";

/** Una lista de WhatsApp como llega (#593): con su saludo, su título en negrita y un dibujo al lado de cada nombre. */
function ventana(texto: string): { van: string[]; aparte: string[] } | null {
  const { tabla } = leerLista(texto);
  if (!tabla) return null;
  const nombre = (i: number): string => tabla.rows[i]?.[0] ?? "";
  return { van: tabla.rows.map((_, i) => i).filter((i) => !tabla.aparte?.has(i)).map(nombre), aparte: [...(tabla.aparte ?? [])].map(([i]) => nombre(i)) };
}
const LOS_TRES = ["Ana Paz", "Beto Luna", "Carla"], NUMERADA = "1. Ana Paz 🎉\n2. Beto Luna 🚀\n3. Carla 🙋‍♀️";

describe("el título de la lista no es una persona", () => {
  it.each(["Lista para el sorteo", "*Lista para el sorteo* 🎁", "🎉 Lista para el sorteo 🎉", "Lista para el sorteo:", "Sorteo de Navidad 🎄", "Les paso la lista para el sorteo 👇", "Quien quiera sumarse al sorteo que se anote 👇"])("%s", (titulo) => {
    for (const lista of [NUMERADA, LOS_TRES.join("\n")]) expect(ventana(`${titulo}\n${lista}`)).toEqual({ van: LOS_TRES, aparte: [sinDibujos(titulo)] });
  });

  it.each([["Hola a todos 👋", "Les paso la lista para el sorteo 🎁"], ["Buenas chicos", "Lista para el sorteo:"], ["Hola a todos", "*Lista para el sorteo*"]])("tampoco si arriba saluda: %s, %s", (saludo, titulo) => {
    expect(ventana(`${saludo}\n${titulo}\n${NUMERADA}\nGracias 🙏`)).toEqual({ van: LOS_TRES, aparte: [saludo, titulo, "Gracias 🙏"].map((r) => sinDibujos(r)) });
  });

  it("un equipo, un invitado con su número y alguien que se llama Hola siguen siendo personas", () => {
    for (const texto of ["Lista Azul\nLista Roja\nLista Verde", "Invitado 1\nInvitado 2\nAna", "Hola Condori\nAna Paz\nBeto Luna", "7 Mares\nAna\nBeto\n3 Amigos"]) expect(ventana(texto), texto).toBeNull();
    expect(ventana("Hola a todos\nLista Azul\nLista Roja\nLista Verde")).toEqual({ van: ["Lista Azul", "Lista Roja", "Lista Verde"], aparte: ["Hola a todos"] });
    expect(ventana("Hola a todos\nLista Azul\nAna\nBeto")).toEqual({ van: ["Lista Azul", "Ana", "Beto"], aparte: ["Hola a todos"] });
  });
});

describe("los dibujos no quedan pegados al nombre", () => {
  it.each([["Ana 🎉", "Ana"], ["🎁 Ana", "Ana"], ["Ana 🙋🏽‍♀️❤️", "Ana"], ["Ana 🇧🇴", "Ana"], ["*Ana Paz*", "Ana Paz"], ["Paz, Ana 🎉", "Paz, Ana"]])("%s", (crudo, limpio) => expect(sinDibujos(crudo)).toBe(limpio));

  it("lo que es parte del nombre queda, y quien es solo un dibujo también", () => {
    for (const texto of ["🎉", "Ana ❤ Beto", "Marca™", "7 ✅", "A 🌸", "_ana_", "Ana Paz", " Ana ", "***", "10 ✅"]) expect(sinDibujos(texto), texto).toBe(texto);
  });

  it("si el dibujo es lo único que distingue a dos, queda: nadie se pierde", () => {
    expect(sinDibujos("Ana 🌸\nAna\nBeto 🎉")).toBe("Ana 🌸\nAna\nBeto");
    expect(ventana("Lista para el sorteo\n1. Ana 🌸\n2. Ana\n3. Beto 🎉")?.van).toEqual(["Ana 🌸", "Ana", "Beto"]);
    expect(ventana("[10:21, 24/12/2026] Ana 🌸: yo\n[10:22, 24/12/2026] Ana: yo\n[10:23, 24/12/2026] Carla ✨: yo")?.van).toEqual(["Ana 🌸", "Ana", "Carla"]);
  });

  it("en un chat, quien escribió y está en la lista con su dibujo es una sola persona", () => {
    expect(ventana("[10:21, 24/12/2026] Beto Luna 🚀: *Lista para el sorteo* 🎁\n1. Ana Paz 🎉\n2. Beto Luna ✅\n3. Carla")).toEqual({ van: ["Ana Paz", "Beto Luna ✅", "Carla"], aparte: [] });
  });

  it("una lista muy larga se limpia enseguida", () => {
    const desde = performance.now();
    expect(sinDibujos(Array.from({ length: 5000 }, (_, i) => `Ana ${i}${" ".repeat(200)}🎉`).join("\n")).split("\n")[4999]).toBe("Ana 4999");
    expect(performance.now() - desde).toBeLessThan(5000);
  });
});

describe("en el cuadro", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });
  it("pegada sin título o desde un archivo, entra con los nombres limpios, y lo que se escribe a mano no se toca", async () => {
    document.body.innerHTML = new DOMParser().parseFromString(readFileSync(join(process.cwd(), "index.html"), "utf8"), "text/html").body.innerHTML;
    (await import("../i18n")).setLang("es");
    const p = await import("./participants");
    // La ventana baja aparte: acá ya está.
    await import("./importer");
    (await import("./ganadores")).montarGanadores();
    p.bindParticipants();
    document.execCommand = () => false;
    Element.prototype.scrollIntoView = () => undefined;
    vi.useFakeTimers();
    const ta = document.getElementById("ta") as HTMLTextAreaElement;
    const vaciar = (): void => {
      ta.value = "";
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const pegar = (texto: string): void => {
      const e = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(e, "clipboardData", { value: { getData: () => texto } });
      ta.dispatchEvent(e);
    };
    for (const texto of [NUMERADA, NUMERADA.replace(/\d\. /g, ""), "Ana Paz 🎉, Beto Luna 🚀, Carla"]) {
      vaciar();
      pegar(texto);
      expect(p.parseNames(), texto).toEqual(LOS_TRES);
      vaciar();
      p.loadFile(texto, "lista.txt");
      expect(p.parseNames(), texto).toEqual(LOS_TRES);
    }
    vaciar();
    ta.value = "Ana 🌸\nBeto";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    vi.advanceTimersByTime(3000);
    expect(p.parseNames()).toEqual(["Ana 🌸", "Beto"]);
  });
});
