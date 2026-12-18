// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tu logo no queda abierta encima de un sorteo en marcha. Si aparece la espera, la cortina o el show (el sello volvió solo,
 * llegó la ronda), la ventana se cierra sin cambiar el logo puesto y sin llevarse el foco de la capa que se abrió.
 */

vi.mock("./logo-ficha", () => ({ ofrecerDeshacer: () => undefined }));

let V: typeof import("./logo-ventana");
beforeAll(async () => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe(): void {} unobserve(): void {} disconnect(): void {} });
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  V = await import("./logo-ventana");
});
const html = document.documentElement;
const tic = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
};
beforeEach(() => {
  for (const e of [...document.body.children]) if (!e.classList.contains("lv-velo")) e.remove();
  const st = document.createElement("div");
  st.id = "stadium";
  st.style.display = "none";
  document.body.append(st);
});

describe("la ventana se cierra sola cuando el sorteo arranca", () => {
  for (const tapa of ["espera", "cortina", "game-card"]) {
    it(`al aparecer .${tapa}`, async () => {
      await V.abrir();
      expect(html.classList.contains("lv-abierta")).toBe(true);
      const capa = document.createElement("div");
      capa.className = tapa;
      capa.tabIndex = -1;
      document.body.append(capa);
      capa.focus();
      await tic();
      expect(html.classList.contains("lv-abierta")).toBe(false);
      // El foco se queda en la capa que se abrió.
      expect(document.activeElement).toBe(capa);
    });
  }

  it("al mostrarse el estadio", async () => {
    await V.abrir();
    document.getElementById("stadium")!.style.display = "block";
    await tic();
    expect(html.classList.contains("lv-abierta")).toBe(false);
  });

  it("otra cosa que se agrega a la página no la cierra", async () => {
    await V.abrir();
    document.body.append(document.createElement("span"));
    await tic();
    expect(html.classList.contains("lv-abierta")).toBe(true);
    document.querySelector<HTMLButtonElement>(".lv-x")?.click();
    expect(html.classList.contains("lv-abierta")).toBe(false);
  });
});

describe("cerrada, la ventana no deja escenas en la página", () => {
  it("la escena de la espera se va al cerrar: nadie la toma por la espera de verdad", async () => {
    await V.abrir();
    document.querySelector<HTMLButtonElement>(".lv-x")?.click();
    expect(html.classList.contains("lv-abierta")).toBe(false);
    expect(document.querySelector(".espera, .sala, .game-card, .cortina")).toBeNull();
    // Y al abrir otra vez, la muestra vuelve.
    await V.abrir();
    expect(document.querySelector(".lv-velo .espera")).not.toBeNull();
    document.querySelector<HTMLButtonElement>(".lv-x")?.click();
  });
});

describe("Listo y los lienzos", () => {
  const v = readFileSync("src/ui/logo-ventana.ts", "utf8");
  const listo = v.slice(v.indexOf("async function listo("), v.indexOf("function quitar("));

  it("si la copia reducida falló, el original de Tus logos es el archivo ya redibujado, nunca el crudo de la cámara", () => {
    expect(listo).not.toContain("archivoActual");
    expect(listo).toContain("original: orig ?? e.blob");
  });

  it("en la rama que no se escribe en la base, Tus logos también se recorta a ocho", () => {
    const rama = listo.slice(listo.indexOf("else {"), listo.indexOf('decir(tx("puesto"))'));
    expect(rama).toContain("recortar(");
  });

  it("el archivo armado que deja de valer suelta su lienzo, y el que arma Listo también", () => {
    const cambio = v.slice(v.indexOf("function cambio("), v.indexOf("function alVuelo("));
    expect(cambio).toContain("dejarFinal()");
    expect(cambio).not.toMatch(/\bfinal = null/);
    // Uno que llegó tarde (la mano se movió otra vez) se suelta sin mostrarse.
    expect(cambio).toContain("Motor.soltar(e.lienzo)");
    expect(listo).toContain("if (e !== final) Motor.soltar(e.lienzo)");
    const fase = v.slice(v.indexOf("function ponerFase("), v.indexOf("function revisar("));
    expect(fase).toContain("dejarFinal()");
    expect(fase).not.toMatch(/\bfinal = null/);
  });

  it("mientras llega otra imagen, Listo se apaga y no sigue con los lienzos de la anterior", () => {
    const traer = v.slice(v.indexOf("export async function traer("), v.indexOf("async function listo("));
    // Al empezar a traer otra con un logo ya listo, la tecla se apaga, y al fallar vuelve.
    expect(traer).toMatch(/ven\.classList\.add\("ocupada"\);\s*tecla\.disabled = true;/);
    expect(traer).toMatch(/ven\.classList\.remove\("ocupada"\);\s*tecla\.disabled = exportando;/);
    // Listo no arranca con una imagen en camino, y corta si cambió la imagen que estaba armando.
    expect(listo).toContain('if (exportando || !p || !s || fase !== "lista" || !id || ven.classList.contains("ocupada")) return;');
    expect(listo).toContain("if (!abierta || n !== turno || marco.p !== p) return;");
    expect(listo).toContain('tecla.disabled = (fase as Fase) === "trabajando" || ven.classList.contains("ocupada");');
  });
});
