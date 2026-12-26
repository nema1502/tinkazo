// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../idioma";
import { T } from "../i18n";
import { entreCuantos } from "./pantalla";

/**
 * El resultado en grande dice entre cuántos salió, con la palabra y la cuenta de la foto del sorteo (`compartir.ts`):
 * «Salió entre 18 personas». Con varias participaciones por persona, las dos cuentas. Lo que se ve de verdad lo mira el
 * ensayo con un navegador.
 */

vi.mock("../enlace-corto", () => ({ acortar: async () => null, enlaceParaElQr: async () => ({ ahora: "", despues: Promise.resolve(null) }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => false }));
vi.mock("./logo-sorteo", () => ({ piezaEnGrande: () => null, hechoConTinkazo: () => document.createElement("span") }));

const lista = (n: number): string[] => Array.from({ length: n }, (_, i) => `Persona ${i + 1}`);

afterEach(() => setLang("es"));

describe("el resultado en grande: entre cuántos salió", () => {
  it("con un ganador, «Salió entre N personas»; con varios, «Salieron»", () => {
    setLang("es");
    const nombres = lista(18);
    expect(entreCuantos(nombres, ["Persona 4"])).toBe("Salió entre 18 personas");
    expect(entreCuantos(nombres, ["Persona 4", "Persona 9", "Persona 1"])).toBe("Salieron entre 18 personas");
  });

  it("en inglés, la misma línea de la foto", () => {
    setLang("en");
    expect(entreCuantos(lista(57), ["Persona 2"])).toBe("Drawn from 57 people");
  });

  it("es la misma frase que lleva la foto del sorteo, en los dos idiomas", () => {
    for (const idioma of ["es", "en"] as const) {
      setLang(idioma);
      const foto = String(T[idioma].fotoEntreUno).replace("{n}", "8");
      expect(entreCuantos(lista(8), ["Persona 1"])).toBe(foto);
    }
  });
});

describe("la línea en la pantalla grande", () => {
  /** Abre el resultado en grande de un sorteo entre `n` personas, con `premios` ganadores y, si se dice, los lugares ya vistos. */
  async function abrir(n: number, premios: number, premio = "Termo", revelados?: number): Promise<HTMLElement> {
    vi.resetModules();
    document.body.innerHTML = "";
    const { app } = await import("../state");
    app.frozen = { names: lista(n), listHash: "00".repeat(32), ts: 1, at: "", prize: premio, round: 1 } as never;
    app.drawn = {
      beacon: { round: 1, randomness: "00".repeat(32), signature: "" },
      winners: Array.from({ length: premios }, (_, i) => i),
      ...(revelados === undefined ? {} : { revelados }),
    } as never;
    const { mostrarResultado } = await import("./pantalla");
    await mostrarResultado("https://tinkazo.app/v#x");
    return document.querySelector(".pantalla") as HTMLElement;
  }

  it("va una vez, debajo de los nombres, y no nombra a nadie", async () => {
    const back = await abrir(18, 1);
    const linea = [...back.querySelectorAll(".pantalla-entre")];
    expect(linea.map((p) => p.textContent)).toEqual(["Salió entre 18 personas"]);
    expect(back.querySelector(".pantalla-ganadores")?.lastElementChild).toBe(linea[0]);
  });

  it("quién ganó se oye al abrirse: lo dice el nombre de la ventana, que recibe el foco", async () => {
    const uno = await abrir(18, 1);
    expect(uno.getAttribute("aria-label")).toBe("Lo que salió, Persona 1, Termo, Salió entre 18 personas");
    expect(document.activeElement).toBe(uno);
    expect((await abrir(18, 3)).getAttribute("aria-label")).toBe("Lo que salió, Persona 1, Persona 2, Persona 3, Salieron entre 18 personas");
    expect((await abrir(18, 3, "Termo", 1)).getAttribute("aria-label"), "de a uno, solo los ya vistos").not.toContain("Persona 2");
  });

  it("con los premios de a uno habla solo de los que la sala ya vio: no adelanta que faltan otros", async () => {
    expect((await abrir(18, 3, "Termo", 1)).querySelector(".pantalla-entre")?.textContent).toBe("Salió entre 18 personas");
    expect((await abrir(18, 3, "Termo", 3)).querySelector(".pantalla-entre")?.textContent).toBe("Salieron entre 18 personas");
  });

  it("un orden de turnos no la lleva, como tampoco la lleva su foto", async () => {
    const back = await abrir(4, 4, "Turnos");
    expect(back.classList.contains("turnos")).toBe(true);
    expect(back.querySelector(".pantalla-entre")).toBeNull();
  });
});
