// @vitest-environment jsdom
/** Soy una empresa, la tercera puerta de Tu cuenta: lleva al camino, a la que quedó a medias, a la que está en marcha o al premio. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_DE_LA_SALA } from "../campana/en-curso";
import { laPuertaDeLaEmpresa, ponerLaPuertaDeLaEmpresa } from "../ingreso/puertas";
import { ponerSoyUnaEmpresa, puertaDeEmpresa } from "./en-la-cuenta";
import { SE_VA } from "../se-va";
import { CLAVE_DEL_FORMULARIO } from "./marca";

const h = vi.hoisted(() => ({ momento: false }));
vi.mock("../ingreso/tecla", () => ({ enElMomento: () => h.momento }));

/** Lo que dice la puerta y a dónde lleva. */
const lee = (): (string | undefined)[] => {
  let fue: string | undefined;
  const p = puertaDeEmpresa((d) => (fue = d));
  p?.abrir();
  return [p?.texto, fue];
};
const conSala = (fase: string): void => localStorage.setItem(CLAVE_DE_LA_SALA, JSON.stringify({ mainnet: { sala: { evento: "cafe-ana", vence: Date.now() + 3_600_000 }, fase } }));

beforeEach(() => {
  localStorage.clear();
  h.momento = false;
  vi.stubEnv("VITE_CAMPANAS", "1");
});
afterEach(() => {
  vi.unstubAllEnvs();
  document.body.removeAttribute("data-show");
  ponerLaPuertaDeLaEmpresa(null);
});

describe("Soy una empresa en Tu cuenta", () => {
  it("está con su dibujo y lleva al camino", () => {
    expect(lee()).toEqual(["Soy una empresa", "/crear-campana.html"]);
    expect(puertaDeEmpresa()?.dibujo).toContain('class="puestito"');
  });

  it("quien la dejó a medias la sigue, quien tiene una abierta va a ella, y con el sorteo hecho va a entregar el premio", () => {
    localStorage.setItem(CLAVE_DEL_FORMULARIO, JSON.stringify({ nombre: "Café Ana" }));
    expect(lee()).toEqual(["Seguir mi campaña", "/crear-campana.html"]);
    conSala("abierta");
    expect(lee()).toEqual(["Ver mi campaña", "/?campana&red=oficial"]);
    conSala("sorteada");
    expect(lee()).toEqual(["Entregar el premio", "/?campana&red=oficial"]);
  });

  it("avisa que se va antes de irse: Tu cuenta se cierra en el mismo toque", () => {
    const orden: string[] = [], anota = (): void => void orden.push("avisa");
    document.addEventListener(SE_VA, anota);
    vi.stubGlobal("location", { search: "", assign: (d: string) => void orden.push(d) });
    puertaDeEmpresa()?.abrir();
    vi.unstubAllGlobals();
    document.removeEventListener(SE_VA, anota);
    expect(orden).toEqual(["avisa", "/crear-campana.html"]);
  });

  it("desde que se toca Sortear hasta la lista siguiente no se ofrece", () => {
    h.momento = true;
    expect(puertaDeEmpresa()).toBeNull();
    h.momento = false;
    document.body.setAttribute("data-show", "race");
    expect(puertaDeEmpresa()).toBeNull();
    document.body.removeAttribute("data-show");
    expect(puertaDeEmpresa()).not.toBeNull();
  });

  it("sin las campañas abiertas, o con lo guardado roto, no promete nada de más", () => {
    localStorage.setItem(CLAVE_DEL_FORMULARIO, "{roto");
    expect(lee()[0]).toBe("Soy una empresa");
    vi.stubEnv("VITE_CAMPANAS", "0");
    expect(puertaDeEmpresa()).toBeNull();
  });

  it("puesta, Tu cuenta la encuentra y la pregunta de nuevo cada vez que se abre", () => {
    ponerSoyUnaEmpresa();
    const quien = { persona: "G", red: "mainnet" };
    expect(laPuertaDeLaEmpresa(quien)?.texto).toBe("Soy una empresa");
    localStorage.setItem(CLAVE_DEL_FORMULARIO, JSON.stringify({ nombre: "Café Ana" }));
    expect(laPuertaDeLaEmpresa(quien)?.texto).toBe("Seguir mi campaña");
  });
});
