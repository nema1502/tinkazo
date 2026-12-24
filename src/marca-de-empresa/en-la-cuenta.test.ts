// @vitest-environment jsdom
/** Soy una empresa, adentro de Tu cuenta: lleva al camino, a la que quedó a medias o a la que está en marcha. */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_DE_LA_SALA } from "../campana/en-curso";
import { ponerEnTuCuenta } from "./en-la-cuenta";
import { CLAVE_DEL_FORMULARIO } from "./marca";

const h = vi.hoisted(() => ({ momento: false }));
vi.mock("../ingreso/tecla", () => ({ enElMomento: () => h.momento }));

const poner = (): HTMLElement => {
  const cuerpo = document.createElement("div");
  document.body.replaceChildren(cuerpo);
  ponerEnTuCuenta(cuerpo);
  return cuerpo;
};
const lee = (c: HTMLElement): (string | null | undefined)[] => [c.querySelector("strong")?.textContent, c.querySelector("a")?.textContent, c.querySelector("a")?.getAttribute("href")];

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("VITE_CAMPANAS", "1");
});
afterEach(() => {
  vi.unstubAllEnvs();
  document.body.replaceChildren();
});

describe("Soy una empresa en Tu cuenta", () => {
  it("está con su dibujo y lleva al camino", () => {
    const c = poner();
    expect(lee(c)).toEqual(["¿Tenés un negocio?", "Soy una empresa", "/crear-campana.html"]);
    expect(c.querySelector("svg[aria-hidden]")).not.toBeNull();
    ponerEnTuCuenta(c);
    expect(c.querySelectorAll(".soy-tarjeta")).toHaveLength(1);
  });

  it("quien la dejó a medias la sigue, y quien tiene una abierta va a ella", () => {
    localStorage.setItem(CLAVE_DEL_FORMULARIO, JSON.stringify({ nombre: "Café Ana" }));
    expect(lee(poner())).toEqual(["Tu campaña quedó a medias", "Seguir mi campaña", "/crear-campana.html"]);
    localStorage.setItem(CLAVE_DE_LA_SALA, JSON.stringify({ mainnet: { sala: { evento: "cafe-ana", vence: Date.now() + 3_600_000 }, fase: "abierta" } }));
    expect(lee(poner())).toEqual(["Tu campaña está en marcha", "Ver mi campaña", "/?campana&red=oficial"]);
  });

  it("con el sorteo ya hecho dice que salió y qué falta", () => {
    localStorage.setItem(CLAVE_DE_LA_SALA, JSON.stringify({ mainnet: { sala: { evento: "cafe-ana", vence: Date.now() + 3_600_000 }, fase: "sorteada" } }));
    const c = poner();
    expect(lee(c).slice(0, 2)).toEqual(["Tu sorteo ya salió", "Ver mi campaña"]);
    expect(c.textContent).toContain("Entrá y entregá el premio.");
  });

  it("desde que se toca Sortear hasta la lista siguiente no se ofrece", () => {
    h.momento = true;
    expect(poner().childElementCount).toBe(0);
    h.momento = false;
    document.body.setAttribute("data-show", "race");
    expect(poner().childElementCount).toBe(0);
    document.body.removeAttribute("data-show");
    expect(poner().childElementCount).toBe(1);
  });

  it("sin las campañas abiertas, o con lo guardado roto, no promete nada de más", () => {
    localStorage.setItem(CLAVE_DEL_FORMULARIO, "{roto");
    expect(lee(poner())[1]).toBe("Soy una empresa");
    vi.stubEnv("VITE_CAMPANAS", "0");
    expect(poner().childElementCount).toBe(0);
  });

  it("Tu cuenta la engancha", () => {
    expect(readFileSync("src/ingreso/cuenta.ts", "utf8")).toContain("ponerEnTuCuenta(dlg.cuerpo)");
  });
});
