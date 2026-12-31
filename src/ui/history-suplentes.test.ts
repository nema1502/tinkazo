// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import type { SorteoParaDibujar } from "./ventanas/enganche";
import type { Entry } from "./history";

/**
 * Un sorteo hecho con el SDK o con el asistente sella una regla escrita con palabras: los primeros lugares ganan y los
 * siguientes quedan de suplentes (`packages/sdk/src/rule.ts`, `src/suplentes.ts`). En Mis sorteos los suplentes van
 * aparte de quienes ganaron: en la tarjeta, en el dibujo, en el mensaje que se comparte y en la planilla que se baja.
 */

const h = vi.hoisted(() => ({ evento: vi.fn(), sorteo: vi.fn() }));
vi.mock("./compartir", () => ({
  compartirEvento: (...a: unknown[]) => h.evento(...a),
  compartirSorteo: (...a: unknown[]) => h.sorteo(...a),
}));

const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
/** La regla que escribe el sorteo en español para dos lugares y dos suplentes. */
const REGLA = " (ganan las primeras 2 personas distintas, las 2 siguientes son suplentes)";
const AHORA = Math.floor(Date.now() / 1000);

/** La fila como la trae la cadena cuando el sorteo se hizo con el SDK o el asistente: sin nombres, con los lugares. Ya se contestó que se vio. */
const deLaCadena = (mas: Partial<Entry> = {}): Entry => ({
  organizer: WHO, listHash: "aa", count: 8, numWinners: 4, round: 100, sealedAt: AHORA - 60,
  prize: `Termo${REGLA}`, id: "9", fromChain: true, winnerIdx: [1, 4, 6, 7], vistos: 4, ...mas,
});

/** La misma regla, con los nombres de la lista a mano. */
const conNombres = (mas: Partial<Entry> = {}): Entry => ({
  organizer: WHO, listHash: "bb", count: 8, numWinners: 4, round: 101, sealedAt: AHORA - 60,
  prize: `Termo${REGLA}`, id: "10",
  names: ["Ana", "Beto", "Carla", "Dani", "Eva", "Fabi", "Gabi", "Hugo"],
  winners: ["Beto", "Eva", "Gabi", "Hugo"],
  proof: "https://tinkazo.app/verificar.html#rPRUEBA",
  ...mas,
});

const seccion = (): string => {
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  return html.slice(desde, html.indexOf("</section>", desde) + "</section>".length);
};

const tarjeta = (): HTMLElement => document.querySelector<HTMLElement>("#hist-list article") as HTMLElement;
/** Las partes en negrita del detalle: quiénes ganaron y, aparte, quiénes quedaron de suplentes. */
const negritas = (): string[] => [...tarjeta().querySelectorAll(".hc-meta b")].map((b) => b.textContent ?? "");
const planilla = async (): Promise<{ cabecera: string[]; fila: string[] }> => {
  const hist = await import("./history");
  const [cabecera = "", fila = ""] = hist.toCsv(WHO).split("\n");
  const celdas = (linea: string): string[] => linea.slice(1, -1).split('","');
  return { cabecera: celdas(cabecera), fila: celdas(fila) };
};

beforeEach(() => {
  localStorage.clear();
  h.evento.mockReset();
  h.sorteo.mockReset();
  document.body.innerHTML = seccion();
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});
afterEach(() => {
  setLang("es");
  vi.unstubAllGlobals();
});

describe("los suplentes de un sorteo del SDK o del asistente en Mis sorteos", () => {
  it("en la tarjeta de la cadena van aparte: los lugares que ganaron y los que quedaron de suplentes", async () => {
    const hist = await import("./history");
    hist.remember(deLaCadena());
    hist.renderHistory(WHO);
    expect(negritas()).toEqual(["nº 2, 5 de la lista", "Suplentes: nº 7, 8 de la lista"]);
    expect(hist.winnerLabel(deLaCadena())).toBe("nº 2, 5 de la lista");
  });

  it("recién sorteado en otro lado no dice quién ganó ni quiénes son suplentes, y al ver el resultado van aparte", async () => {
    vi.resetModules();
    const hist = await import("./history");
    hist.remember(deLaCadena({ vistos: undefined }));
    hist.renderHistory(WHO);
    expect(negritas()).toEqual([]);
    expect(tarjeta().textContent).not.toMatch(/de la lista|Suplentes/);
    tarjeta().querySelector<HTMLElement>("[data-ya-se-vio]")!.click();
    // Pregunta primero si la sala ya lo vio.
    const si = await vi.waitFor(() => {
      const b = [...document.querySelectorAll<HTMLElement>(".dlg-card button")].find((x) => x.className.includes("dlg-main"));
      expect(b).toBeDefined();
      return b!;
    });
    si.click();
    await vi.waitFor(() => expect(negritas()).toEqual(["nº 2, 5 de la lista", "Suplentes: nº 7, 8 de la lista"]));
  });

  it("con los nombres a mano también: ganan los dos primeros y los otros dos quedan aparte", async () => {
    const hist = await import("./history");
    hist.remember(conNombres());
    hist.renderHistory(WHO);
    expect(negritas()).toEqual(["Beto, Eva", "Suplentes: Gabi, Hugo"]);
    // Otra oración, como en el mensaje que se comparte.
    expect(tarjeta().querySelector(".hc-meta")?.textContent).toContain("ganaron Beto, Eva. Suplentes: Gabi, Hugo");
    expect(hist.winnerLabel(conNombres())).toBe("Beto, Eva");
  });

  it("sin nombres y con un premio por lugar, la tarjeta dice los puestos de quienes ganaron, cada uno con lo suyo, y no los premios sueltos", async () => {
    const hist = await import("./history");
    const premios = "1.er premio: Bici, 2.º premio: Termo";
    hist.remember(deLaCadena({ prize: premios, numWinners: 2, winnerIdx: [1, 4] }));
    hist.renderHistory(WHO);
    expect(negritas()).toEqual(["nº 5 de la lista (Termo), nº 2 de la lista (Bici)"]);
    localStorage.clear();
    hist.remember(deLaCadena({ listHash: "ab", prize: `${premios}${REGLA}` }));
    hist.renderHistory(WHO);
    expect(negritas()).toEqual(["nº 2, 5 de la lista", "Suplentes: nº 7, 8 de la lista"]);
  });

  it("en un evento también van aparte: en la fila para sumarlo y en la del sorteo ya sumado, sin recortar lo guardado", async () => {
    vi.resetModules();
    const guardados = (): { sorteos: unknown[] }[] => JSON.parse(localStorage.getItem("tinkazo.eventos.testnet") ?? "[]");
    localStorage.setItem("tinkazo.eventos.testnet", JSON.stringify([{ id: "e1", nombre: "Feria", organizer: WHO, sorteos: [] }]));
    const hist = await import("./history");
    hist.remember(conNombres());
    hist.renderHistory(WHO);
    const filaDelEvento = (): string => document.querySelector("#hist-eventos .evn-sorteo .hc-meta")?.innerHTML ?? "";
    expect(filaDelEvento()).toBe("#10: ganaron <b>Beto, Eva</b>. <b>Suplentes: Gabi, Hugo</b>");
    document.querySelector<HTMLButtonElement>("[data-evento-sumar]")!.click();
    expect(filaDelEvento()).toBe("ganaron <b>Beto, Eva</b>. <b>Suplentes: Gabi, Hugo</b>");
    // La página del evento rehace el sorteo y compara todos los lugares: el enlace los lleva enteros.
    expect(guardados()[0]?.sorteos).toEqual([{ enlace: conNombres().proof, ganadores: ["Beto", "Eva", "Gabi", "Hugo"] }]);
  });

  it("con un solo suplente lo dice en singular", async () => {
    const hist = await import("./history");
    hist.remember(conNombres({ listHash: "cc", round: 102, numWinners: 3, prize: "Termo (ganan las primeras 2 personas distintas, la siguiente es suplente)", winners: ["Beto", "Eva", "Gabi"] }));
    hist.renderHistory(WHO);
    expect(negritas()).toEqual(["Beto, Eva", "Suplente: Gabi"]);
  });

  it("el dibujo de la tarjeta lleva solo a quienes ganaron, con el premio de su lugar", async () => {
    const { ponerLaCaraDeMisSorteos } = await import("./ventanas/enganche");
    const visto: SorteoParaDibujar[] = [];
    ponerLaCaraDeMisSorteos({ dibujar: (s) => (visto.push(s), ""), ordenar: () => undefined });
    const hist = await import("./history");
    hist.remember(conNombres());
    hist.renderHistory(WHO);
    expect(visto[0]?.ganaron).toEqual(["Beto", "Eva"]);
    expect(visto[0]?.premios).toEqual([`Termo${REGLA}`, `Termo${REGLA}`]);
    ponerLaCaraDeMisSorteos(null);
  });

  it("al compartirlo desde Mis sorteos, la foto lleva a quienes ganaron, y nada nombra a los suplentes", async () => {
    // Los toques se conectan una sola vez por página: esta empieza de cero.
    vi.resetModules();
    const hist = await import("./history");
    hist.remember(conNombres());
    hist.renderHistory(WHO);
    document.querySelector<HTMLButtonElement>("#hist-list [data-compartir]")!.click();
    expect(h.sorteo).toHaveBeenCalledTimes(1);
    const [, ganadores, , , op] = h.sorteo.mock.calls[0] as [string, string[], string, unknown, Record<string, unknown>];
    expect(ganadores).toEqual(["Beto", "Eva"]);
    expect(JSON.stringify(op)).not.toMatch(/Gabi|Hugo/);
  });

  it("la planilla tiene su columna de suplentes, al final: las demás quedan en el lugar de siempre", async () => {
    const hist = await import("./history");
    hist.remember(conNombres());
    const { cabecera, fila } = await planilla();
    // Quien lee la planilla por la posición de la columna sigue leyendo lo mismo.
    expect(cabecera).toEqual([
      "id", "fecha", "cuenta", "list_hash", "participantes", "ganadores", "ronda", "premio", "tx_sello", "tx_sorteo",
      "comprobante", "origen", "contrato", "no_estaban", "suplentes",
    ]);
    expect(fila).toHaveLength(cabecera.length);
    expect([fila[cabecera.indexOf("ganadores")], fila[cabecera.indexOf("suplentes")]]).toEqual(["Beto | Eva", "Gabi | Hugo"]);
  });

  it("sin nombres, la planilla dice los lugares de quienes ganaron y los de los suplentes, cada uno en su columna", async () => {
    const hist = await import("./history");
    hist.remember(deLaCadena());
    const { cabecera, fila } = await planilla();
    expect([fila[cabecera.indexOf("ganadores")], fila[cabecera.indexOf("suplentes")]]).toEqual(["#2 | #5", "#7 | #8"]);
  });

  it("sin suplentes, el renglón de la tarjeta es el de siempre, letra por letra", async () => {
    const hist = await import("./history");
    hist.remember(conNombres({ listHash: "ee", round: 104, prize: "Termo", numWinners: 2, winners: ["Beto", "Eva"] }));
    hist.renderHistory(WHO);
    expect(tarjeta().querySelector(".hc-meta")?.innerHTML).toContain("8 personas, ganaron <b>Beto, Eva</b>");
    // La que trae la cadena sin nombres dice los puestos, y son dos: ganaron.
    localStorage.clear();
    hist.remember(deLaCadena({ listHash: "ff", round: 105, prize: "Termo", numWinners: 2, winnerIdx: [1, 4] }));
    hist.renderHistory(WHO);
    expect(tarjeta().querySelector(".hc-meta")?.innerHTML).toContain("8 personas, ganaron <b>nº 2, 5 de la lista</b>");
  });

  it("un sorteo sin regla en el texto sigue igual: todos los lugares en ganadores y la columna de suplentes vacía", async () => {
    const hist = await import("./history");
    hist.remember(conNombres({ listHash: "dd", round: 103, prize: "Termo", numWinners: 2, winners: ["Beto", "Eva"] }));
    hist.renderHistory(WHO);
    expect(negritas()).toEqual(["Beto, Eva"]);
    const { cabecera, fila } = await planilla();
    expect([fila[cabecera.indexOf("ganadores")], fila[cabecera.indexOf("suplentes")]]).toEqual(["Beto | Eva", ""]);
  });
});
