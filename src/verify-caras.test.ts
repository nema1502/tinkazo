// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cuentaDePrueba, lineaDePrueba } from "./campana/cuentas-de-prueba";
import { contarLasListasDelEvento } from "./lista-cerrada";
import { clave, type Clave } from "./personajes/clave";
import { SOMBRA } from "./personajes/sombra";
import { figuraSvg } from "./personajes/svg";
import { clavesDeLasLineas, quienEsQuien } from "./quien-es-quien";
import { paginaNueva } from "./sitio/en-el-build";
import { conPremio } from "./sitio/piezas";
import { conLaLista } from "./sitio/figuras";
import { TEXTOS_SITIO } from "./sitio/textos";
import { withRepeatCounts } from "./ui/repeated-names";

/** La página de comprobar y la del evento, con la cara nueva: cada persona con la misma cara con la que jugó, y ningún emblema (#542). Acá no hay WebGL, así que va su figura, y así se ve cuál es. Los muñecos se prueban en `sitio/munecos.test.ts`. */
const LISTA = ["Ana Quispe", "ANA QUISPE", "Aná Quispe", "Beto Rojas", "beto rojas", "Nora Paz", "Nóra Paz", "Beto Rojas Nina"];
const comoEnLaPagina = (svg: string): string => {
  const d = document.createElement("div");
  d.innerHTML = svg;
  return d.innerHTML;
};
const cara = (k: Clave | null): string => comoEnLaPagina(figuraSvg(k, "chico"));
const caras = (): string[] => [...document.querySelectorAll("#v-names .s-carita")].map((c) => c.innerHTML);
const revision = (names: readonly string[], ganadores: readonly number[]): never => ({ ronda: 7, firma: "ab", semilla: "cd", ganadores, nombres: names, ancla: { tipo: "libre" } }) as never;

async function abrir(archivo: string): Promise<void> {
  const { T } = await import("./i18n"), { textosDeLaPagina } = await import("./idioma");
  const es = { ...T.es, ...TEXTOS_SITIO.es }, en = { ...T.en, ...TEXTOS_SITIO.en };
  const doc = new DOMParser().parseFromString(paginaNueva(archivo, readFileSync(resolve(archivo), "utf8"), {}, es as Record<string, unknown>) ?? "", "text/html");
  doc.querySelectorAll("script").forEach((x) => x.remove());
  document.body.className = doc.body.className;
  document.body.replaceChildren(...doc.body.children);
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = JSON.stringify({ es, en });
  document.body.append(textos);
  textosDeLaPagina();
}

beforeAll(() => {
  Element.prototype.scrollTo = () => undefined;
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
});
afterAll(() => {
  document.body.className = "";
  document.body.innerHTML = "";
});

describe("la página de comprobar", () => {
  let verify: typeof import("./verify");
  beforeAll(async () => {
    history.replaceState(null, "", "/verificar.html?lang=es");
    await abrir("verificar.html");
    verify = await import("./verify");
    await import("./sitio/comprobar");
  });

  it("cada renglón lleva la cara con la que jugó, sin que antes se vea un emblema", async () => {
    verify.renderList({ names: LISTA } as never);
    // En el mismo momento en que la lista aparece, todavía sin los dibujos.
    expect(document.querySelectorAll("#v-names > i")).toHaveLength(LISTA.length);
    expect(document.querySelector("#v-names img")).toBeNull();
    await vi.waitFor(() => expect(caras()).toEqual(clavesDeLasLineas(LISTA).map(cara)));
    expect(new Set(caras()).size).toBe(LISTA.length);
  });

  it("quien ganó, arriba, es la misma persona que en la lista", async () => {
    const i = LISTA.findIndex((n) => cara(clave(n)) !== cara(quienEsQuien(LISTA).clave(n)));
    expect(i).toBeGreaterThanOrEqual(0);
    verify.renderResult({ names: LISTA } as never, revision(LISTA, [i]), "", { fromChain: false });
    expect(document.querySelector("#v-winners img")).toBeNull();
    const suya = comoEnLaPagina(conPremio(null, "sorpresa", { de: quienEsQuien(LISTA).clave(LISTA[i] as string) }));
    await vi.waitFor(() => expect(document.querySelector("#s-ganadores")?.innerHTML).toBe(suya));
  });

  it("al buscarse, la cara de al lado es la del renglón que se encuentra", async () => {
    const campo = document.getElementById("v-buscar") as HTMLInputElement;
    campo.value = "Beto Rojas Nina";
    campo.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(document.getElementById("s-buscado")?.innerHTML).toBe(cara(quienEsQuien(LISTA).clave("Beto Rojas Nina"))));
  });

  it("de una lista de personas sin sus nombres no se inventa ninguna cara", async () => {
    verify.renderList({ names: [lineaDePrueba(1), "Ana Quispe", cuentaDePrueba(1)] } as never);
    const lista = [lineaDePrueba(1), "Ana Quispe", cuentaDePrueba(1)];
    await vi.waitFor(() => expect(caras()).toEqual([comoEnLaPagina(SOMBRA), cara(quienEsQuien(lista).clave("Ana Quispe")), cara(quienEsQuien(lista).clave(cuentaDePrueba(1)))]));
  });
});

describe("con una lista larga", () => {
  it("se arma de a tramos, y una sola vez aunque la pidan los renglones y quien ganó", async () => {
    const lista = Array.from({ length: 200 }, (_, i) => `Ana Paz ${i}`);
    let ahora = 0, sueltas = 0;
    const reloj = vi.spyOn(performance, "now").mockImplementation(() => (ahora += 50)), espera = vi.spyOn(globalThis, "setTimeout");
    const una = conLaLista(lista), otra = conLaLista(lista);
    expect(otra).toBe(una);
    const de = await una;
    sueltas = espera.mock.calls.length;
    reloj.mockRestore();
    espera.mockRestore();
    expect(sueltas).toBeGreaterThan(100);
    expect(lista.map(de)).toEqual(clavesDeLasLineas(lista));
  });
});

describe("la página del evento", () => {
  it("quien ganó cada sorteo lleva la cara que tiene en la lista de ese sorteo", async () => {
    await abrir("evento.html");
    const otra = [...LISTA].reverse(), gana = LISTA.find((n) => cara(quienEsQuien(LISTA).clave(n)) !== cara(quienEsQuien(otra).clave(n))) as string;
    expect(gana).toBeDefined();
    contarLasListasDelEvento([LISTA, otra, LISTA]);
    const tarjeta = (quien: string): HTMLElement => {
      const s = document.createElement("section");
      s.className = "block ev-sorteo";
      s.innerHTML = '<div class="head"><h2></h2></div><div class="body"><p class="ev-gana"><b><bdi></bdi></b></p></div>';
      (s.querySelector("bdi") as HTMLElement).textContent = quien;
      return s;
    };
    // En el tercero salió dos veces: va escrita una sola, con cuántas fueron, y es la misma persona.
    (document.getElementById("ev-lista") as HTMLElement).replaceChildren(tarjeta(gana), tarjeta(gana), tarjeta(withRepeatCounts("es", [gana, gana])[0] as string));
    await import("./sitio/evento");
    const suyas = [LISTA, otra, LISTA].map((l) => comoEnLaPagina(conPremio(null, "sorpresa", { de: quienEsQuien(l).clave(gana) })));
    await vi.waitFor(() => expect([...document.querySelectorAll("#ev-lista .s-ganadores")].map((g) => g.innerHTML)).toEqual(suyas));
  });
});
