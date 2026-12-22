// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../state";

/**
 * La vitrina de la mesa por momentos (#626) muestra el juego que se va a jugar, con lo que el sello y el show corrigen al final: un
 * juego que ya salió del selector, uno que no sirve para turnos, la ruleta con más personas de las que admite y el aparato que no
 * puede dibujar el elegido. Con la página de verdad y la recomendación de verdad.
 */
const h = vi.hoisted(() => ({ webgl: true }));
vi.mock("../games/webgl", () => ({ hasWebGL: () => h.webgl }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;

/** Monta la escena con `n` personas y un juego elegido a mano: el sello no lo cambia por su cuenta (`juego: null`). */
async function conElegido(juego: Game, n: number, o: { turnos?: boolean; ruta?: string } = {}): Promise<HTMLElement> {
  vi.resetModules();
  history.replaceState(null, "", o.ruta ?? "/");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  document.body.dataset.ficha = "momentos";
  $("names").replaceChildren(...Array.from({ length: n }, () => document.createElement("li")));
  (await import("../state")).app.game = juego;
  const ficha = await import("./ficha");
  ficha.conectarVitrina({ elegir: () => undefined, poner: () => undefined, alSellar: () => ({ turnos: o.turnos ?? false, juego: null, premio: "" }) });
  ficha.iniciarFicha();
  return $("ficha-escena");
}

beforeEach(() => {
  h.webgl = true;
});
afterEach(() => {
  delete document.body.dataset.ficha;
  document.body.innerHTML = "";
});

describe("la vitrina de la mesa muestra lo que se va a jugar", () => {
  it("el elegido a mano, si se puede jugar", async () => {
    expect((await conElegido("pinata", 10)).dataset.juego).toBe("pinata");
  });

  it("uno que salió del selector pasa al que pone el sello, salvo en la demo, que juega el de su enlace", async () => {
    expect((await conElegido("chovena", 10)).dataset.juego).toBe("race");
    expect((await conElegido("chovena", 10, { ruta: "/?demo=chovena" })).dataset.juego).toBe("chovena");
  });

  it("en un orden de turnos, uno que habla de premios pasa a la ruleta", async () => {
    expect((await conElegido("pinata", 10, { turnos: true })).dataset.juego).toBe("wheel");
  });

  it("la ruleta con más personas de las que admite pasa al que la reemplaza, con una imagen que existe y su nombre", async () => {
    const escena = await conElegido("wheel", 230);
    const juego = escena.dataset.juego ?? "";
    expect(juego).not.toBe("wheel");
    for (const img of escena.querySelectorAll("img")) {
      const rutas = [img.getAttribute("src") ?? "", ...(img.srcset ? img.srcset.split(",").map((s) => s.trim().split(" ")[0] ?? "") : [])];
      for (const ruta of rutas) expect(() => readFileSync(join(process.cwd(), "public", ruta)), ruta).not.toThrow();
    }
    const { nombreDelJuego } = await import("./momentos/vitrina-mesa");
    expect(nombreDelJuego()).not.toBe("");
  });

  it("los que solo abren con su enlace: la imagen que tienen, o el nombre solo, nunca una imagen rota", async () => {
    const escena = await conElegido("luz", 10, { ruta: "/?demo=luz" });
    const { app, params } = await import("../state");
    expect(params.has("demo")).toBe(true);
    const { nombreDelJuego } = await import("./momentos/vitrina-mesa");
    const vistos: Array<[string | undefined, number]> = [];
    for (const juego of ["luz", "ledger", "rockets", "totora", "tombola", "stellar"] as const) {
      app.game = juego;
      document.dispatchEvent(new CustomEvent("tinkazo:juego"));
      const imagenes = [...escena.querySelectorAll("img")];
      vistos.push([escena.dataset.juego, imagenes.length]);
      for (const img of imagenes) expect(() => readFileSync(join(process.cwd(), "public", img.getAttribute("src") ?? "")), `${juego} ${img.getAttribute("src")}`).not.toThrow();
      expect(nombreDelJuego(), juego).not.toBe("");
    }
    expect(vistos).toEqual([["luz", 2], ["ledger", 0], ["rockets", 0], ["totora", 0], ["tombola", 2], ["stellar", 2]]);
  });

  it("en un aparato sin WebGL muestra el mismo juego: su show es el mundo de ese juego (`games/mundo/`)", async () => {
    h.webgl = false;
    expect((await conElegido("pinata", 10)).dataset.juego).toBe("pinata");
  });
});
