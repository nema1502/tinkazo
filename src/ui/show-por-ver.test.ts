// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { QUICKNET } from "../protocol/quicknet";
import type { Entry } from "./history";

/**
 * Quién ganó se descubre en el show (#955). Un sorteo que se cortó antes de verlo no lo dice en Mis sorteos, ni en la planilla, ni en el
 * panel de la cuenta: ofrece Ver el show. En otro aparato de la misma cuenta, durante un día, también, con Ver quién ganó a un toque.
 */

const h = vi.hoisted(() => ({ resumeFrozen: vi.fn(), arranca: vi.fn(), graba: vi.fn(), libre: true, porElOtro: false, dice: vi.fn() }));
vi.mock("./grabar-sorteo", () => ({ terminarDeGrabar: (...a: unknown[]) => h.graba(...a) }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: WHO }), decirEnUnaLinea: (x: string) => h.dice(x) }));
vi.mock("../sound", async (orig) => ({ ...(await orig<typeof import("../sound")>()), beep: () => undefined }));
vi.mock("./compartir", () => ({ compartirEvento: () => undefined, compartirSorteo: () => undefined }));
vi.mock("./ver-el-show", () => ({ dejarLugar: () => h.libre, porElDeLaPantalla: () => h.porElOtro, arrancarElShow: (...a: unknown[]) => h.arranca(...a) }));
vi.mock("./freeze", () => ({ resumeFrozen: (...a: unknown[]) => h.resumeFrozen(...a) }));

const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const TX = "cd".repeat(32), SELLO = "ef".repeat(32);
const PROOF = "https://tinkazo.app/verificar.html#p=comprobante-de-prueba";
const NOMBRES = ["Ana Rojas", "Beto Mamani", "Cami Quispe", "Dani Flores", "Eva Choque"];
const HORA = 3600;
type Dice = (typeof T.es)[keyof typeof T.es] | undefined;

const pagina = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
function seccionDeMisSorteos(): string {
  const desde = pagina.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  return pagina.slice(desde, pagina.indexOf("</section>", desde) + "</section>".length);
}
const hace = (s: number): number => Math.floor(Date.now() / 1000) - s;
/** Un sorteo que se jugó en este aparato, ya guardado. */
const deAca = (mas: Partial<Entry> = {}): Entry => ({
  organizer: WHO, listHash: "ab".repeat(32), count: 5, numWinners: 1, round: 4242, sealedAt: hace(600), prize: "Bici",
  names: NOMBRES, winners: ["Ana Rojas"], id: "9", proof: PROOF, sealTx: SELLO, drawTx: TX, porGrabar: false, ...mas,
});
/** El mismo, como lo cuenta la cadena en un aparato que no lo jugó. */
const deOtro = (mas: Partial<Entry> = {}): Entry => ({
  organizer: WHO, listHash: "ab".repeat(32), count: 5, numWinners: 1, round: 4242, sealedAt: hace(600), prize: "Bici", id: "9", fromChain: true, winnerIdx: [3], ...mas,
});
const lista = (): HTMLElement => document.getElementById("hist-list") as HTMLElement;
const estado = (): string | null | undefined => lista().querySelector(".hc-estado")?.textContent;
const boton = (dice: Dice): HTMLButtonElement | undefined => [...lista().querySelectorAll("button")].find((b) => b.textContent === dice);
/** Lo que tarda el 3, 2, 1. Con los relojes de mentira puestos. */
const contado = (): void => void vi.advanceTimersByTime(2_700);
async function pintar(...filas: Entry[]): Promise<typeof import("./history")> {
  const hist = await import("./history");
  localStorage.setItem("tinkazo.history.testnet", JSON.stringify(filas));
  hist.renderHistory(WHO);
  return hist;
}

beforeEach(() => {
  vi.resetModules();
  h.resumeFrozen.mockReset();
  h.libre = true;
  h.porElOtro = false;
  h.dice.mockReset();
  history.replaceState(null, "", "/#mis-sorteos");
  localStorage.clear();
  document.body.innerHTML = `<div id="sec-frozen" style="display:block"></div>${seccionDeMisSorteos()}`;
  // La cadena no contesta: lo que se mira es lo de este navegador.
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("un sorteo que se cortó antes de verlo", () => {
  it("la fila no nombra a nadie: dice que hay un show por ver, con su tecla, y la planilla tampoco lo dice", async () => {
    const hist = await pintar(deAca({ vistos: 0 }));
    expect(lista().textContent).not.toContain("Ana Rojas");
    expect(lista().querySelector(`a[href="${PROOF}"]`)).toBeNull();
    expect(lista().innerHTML).not.toContain(TX);
    expect(estado()).toBe(T.es.histPorVer);
    expect(boton(T.es.histVerShow)?.classList.contains("primary")).toBe(true);
    // La planilla lo dice: vacía parecería una lista que nunca se sorteó.
    expect(hist.toCsv(WHO)).toContain(`"${T.es.histPorVer}"`);
    // Acá no se ofrece saltearse el show.
    expect(boton(T.es.histVerQuien)).toBeUndefined();
    const csv = hist.toCsv(WHO);
    expect(csv).not.toContain("Ana Rojas");
    expect(csv).not.toContain(PROOF);
  });

  it.each([
    ["siguiéndolo en vivo con este navegador", "tinkazo.vistos", [["testnet:CSUYO:9", [0]]]],
    ["en la página de su evento", "tinkazo.shows-vistos", [`4242:${"ab".repeat(32)}:1`]],
  ] as const)("si además se lo vio %s, la fila sigue ofreciendo Ver el show: sin él no tendría comprobante", async (_, donde, que) => {
    localStorage.setItem(donde, JSON.stringify(que));
    await pintar(deAca({ contract: "CSUYO", vistos: 0, proof: undefined, drawTx: undefined, porGrabar: true }));
    expect(estado()).toBe(T.es.histPorVer);
    expect(boton(T.es.histVerShow)?.classList.contains("primary")).toBe(true);
    expect(lista().textContent).not.toContain("Ana Rojas");
  });

  it("Ver el show lo pone en pantalla y lo arranca en el mismo toque", async () => {
    h.arranca.mockReset();
    await pintar(deAca({ vistos: 0 }));
    boton(T.es.histVerShow)?.click();
    await vi.waitFor(() => expect(h.arranca).toHaveBeenCalledTimes(1));
    expect(h.resumeFrozen).toHaveBeenCalledWith(expect.objectContaining({ names: NOMBRES, round: 4242, id: "9" }));
  });

  it("con otro sorteo a medias en la pantalla, Ver el show lleva a ese y no lo pisa", async () => {
    h.libre = false;
    await pintar(deAca({ vistos: 0 }));
    boton(T.es.histVerShow)?.click();
    await vi.waitFor(() => expect(location.hash).toBe("#sortear"));
    expect(h.resumeFrozen).not.toHaveBeenCalled();
    await vi.dynamicImportSettled();
    // Con un show en marcha no hace falta decir nada: su tecla ya dice Volver al show.
    expect(h.dice).not.toHaveBeenCalled();
  });

  it("y si al de la pantalla le falta algo, dice por qué se ve ese y no el que se tocó", async () => {
    h.libre = false;
    h.porElOtro = true;
    await pintar(deAca({ vistos: 0 }));
    boton(T.es.histVerShow)?.click();
    await vi.waitFor(() => expect(h.dice).toHaveBeenCalledWith(T.es.histPrimeroEste));
    expect(location.hash).toBe("#sortear");
  });

  it("con premios por salir todavía falta el show, y con todos vistos queda como siempre", async () => {
    const tres = { numWinners: 3, prize: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro", winners: NOMBRES.slice(0, 3) };
    const hist = await pintar(deAca({ ...tres, vistos: 2 }));
    expect(lista().textContent).not.toContain("Ana Rojas");
    // Los dos que la sala sí vio siguen a la vista con su premio: se pueden entregar. El comprobante, que los nombra a todos, no.
    expect(lista().querySelector(".hc-meta")?.textContent).toContain("Cami Quispe (Libro), Beto Mamani (Termo)");
    expect(lista().querySelector(".hc-meta")?.textContent).not.toContain("Bici)");
    expect(lista().querySelector(`a[href="${PROOF}"]`)).toBeNull();
    expect(estado()).toBe(T.es.histPorVer);
    expect(boton(T.es.histVerShow)?.classList.contains("primary")).toBe(true);
    expect(hist.toCsv(WHO)).toContain(`"${T.es.histPorVer} | Beto Mamani | Cami Quispe"`);
    expect(hist.toCsv(WHO)).not.toContain("Ana Rojas");
    await pintar(deAca({ ...tres, vistos: 3 }));
    for (const n of tres.winners) expect(lista().textContent).toContain(n);
    expect(estado()).toBe(T.es.histStateDone);
    expect(lista().querySelector(`a[href="${PROOF}"]`)).not.toBeNull();
  });

  it("lo que falta guardar se guarda desde ahí sin decir quién ganó, y la fila guardada no pierde a nadie", async () => {
    h.graba.mockReset().mockResolvedValue({ estado: "guardado", txHash: TX });
    const hist = await pintar(deAca({ vistos: 0, porGrabar: true, drawTx: undefined, proof: undefined }));
    expect(estado()).toBe(T.es.histPorVer);
    // Lo primero sigue siendo el show.
    expect(boton(T.es.histVerShow)?.classList.contains("primary")).toBe(true);
    expect(boton(T.es.pendienteGrabarBtn)?.classList.contains("ghost")).toBe(true);
    boton(T.es.pendienteGrabarBtn)?.click();
    await vi.waitFor(() => expect(hist.historyOf(WHO)[0]?.porGrabar).toBe(false));
    expect(hist.historyOf(WHO)[0]).toMatchObject({ winners: ["Ana Rojas"], vistos: 0, drawTx: TX });
    expect(hist.historyOf(WHO)[0]).not.toHaveProperty("porVer");
    await vi.waitFor(() => expect(boton(T.es.pendienteGrabarBtn)).toBeUndefined());
    expect(estado()).toBe(T.es.histPorVer);
    expect(lista().textContent).not.toContain("Ana Rojas");
  });

  it("si la lista no quedó en este aparato no hay show que repetir: la fila no lo promete y quién ganó está a un toque", async () => {
    await pintar(deAca({ vistos: 0, names: undefined }));
    expect(estado()).toBe(T.es.histStateDone);
    expect(boton(T.es.histVerShow)).toBeUndefined();
    expect(lista().textContent).not.toContain("Ana Rojas");
    vi.useFakeTimers();
    boton(T.es.histVerQuien)?.click();
    contado();
    expect(lista().textContent).toContain("Ana Rojas");
    expect(lista().querySelector(`a[href="${PROOF}"]`)).not.toBeNull();
  });

  it("los de antes, que no anotaban cuánto se vio, no cambian", async () => {
    await pintar(deAca());
    expect(lista().textContent).toContain("Ana Rojas");
    expect(estado()).toBe(T.es.histStateDone);
  });

  it("con lo guardado en duda no hay show que ofrecer: la fila lo dice", async () => {
    await pintar(deAca({ vistos: 0, noCoincide: true }));
    expect(boton(T.es.histVerShow)).toBeUndefined();
    expect(lista().textContent).toContain(T.es.grabNoCoincide);
  });
});

describe("Ver el show de un sorteo que se vio hasta la mitad", () => {
  const tres = { numWinners: 3, prize: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro", winners: NOMBRES.slice(0, 3), vistos: 2, ausentes: [2] };

  it("lleva lo que la fila guarda, y no lo que muestra: cuántos se vieron, quiénes no estaban y que ya quedó guardado", async () => {
    h.arranca.mockReset();
    await pintar(deAca(tres));
    boton(T.es.histVerShow)?.click();
    await vi.waitFor(() => expect(h.arranca).toHaveBeenCalledTimes(1));
    expect(h.arranca.mock.calls[0]?.[0]).toMatchObject({ vistos: 2, ausentes: [2], drawTx: TX, porGrabar: false, winners: tres.winners });
  });

  it("lo que la sala ya vio no se olvida, aunque el sorteo se vuelva a anotar desde el principio", async () => {
    const hist = await pintar(deAca(tres)), vistos = (): number | undefined => hist.historyOf(WHO)[0]?.vistos;
    hist.remember(deAca({ ...tres, vistos: 0 }));
    expect(vistos()).toBe(2);
    hist.renderHistory(WHO);
    expect(lista().querySelector(".hc-meta")?.textContent).toContain("Cami Quispe (Libro");
    hist.remember(deAca({ ...tres, vistos: 3 }));
    expect(vistos()).toBe(3);
  });
});

describe("al volver a abrir la herramienta después de un corte", () => {
  const aviso = (): HTMLElement => document.getElementById("pendiente") as HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = `<div id="pendiente" style="display:none"></div><div id="sec-frozen" style="display:none"></div>${seccionDeMisSorteos()}`;
  });

  it("la primera pantalla avisa que hay un show por ver, sin decir quién ganó, y lo arranca en un toque", async () => {
    h.arranca.mockReset();
    h.resumeFrozen.mockImplementation(() => void (document.getElementById("sec-frozen")?.style.setProperty("display", "block")));
    await pintar(deAca({ vistos: 0 }));
    expect(aviso().style.display).toBe("");
    // Una sola tecla, sin frase ni caja.
    expect([aviso().textContent, aviso().children.length, aviso().classList.contains("solo-show")]).toEqual(["Ver el show: Bici", 1, true]);
    // Con varios premios los nombra como su fila, en el orden en que salen: el aviso no tapa el juego con una lista.
    await pintar(deAca({ vistos: 1, numWinners: 3, prize: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro", winners: NOMBRES.slice(0, 3) }));
    expect(aviso().textContent).toBe("Ver el show: Libro, Termo y Bici");
    await pintar(deAca({ vistos: 0 }));
    expect(aviso().textContent).not.toContain("Ana Rojas");
    const tecla = aviso().querySelector("button");
    expect(tecla?.textContent).toBe("Ver el show: Bici");
    tecla?.click();
    await vi.waitFor(() => expect(h.arranca).toHaveBeenCalledTimes(1));
    expect(aviso().style.display).toBe("none");
  });

  it("la tecla va al costado, sin caja, y la escena no se corre: no es otro aviso que tape la primera pantalla", () => {
    const css = readFileSync(resolve(process.cwd(), "src/ui/show-por-ver.css"), "utf8");
    expect(css).toMatch(/#pendiente\.solo-show \{[^}]*left: auto;[^}]*border: 0; background: none;/);
    expect(css).toContain("#sec-participants:has(#pendiente.solo-show button) .mu-escena { padding-top: 9px; }");
  });

  it("dice Ver el show en todos los anchos, sin cortarse, y en un celular angosto el nombre del evento le hace lugar y se lee entero", () => {
    const css = readFileSync(resolve(process.cwd(), "src/ui/show-por-ver.css"), "utf8");
    // Los premios, solo para el lector: fuera de cualquier ancho de pantalla.
    expect(css).toMatch(/\nbody\[data-mundo-vivo\] #pendiente\.solo-show button span \{ position: absolute; width: 1px;/);
    expect(css).not.toMatch(/solo-show button \{[^}]*ellipsis/);
    const angosto = (ancho: number): string => css.split(`@media (max-width: ${ancho}px) {\n`)[1]?.split("\n}")[0] ?? "";
    expect(angosto(411)).toMatch(/\.ea-nombre::before \{ display: none; \}/);
    expect(angosto(350)).toMatch(/--show: 104px;[^]*:lang\(en\) \{ --show: 139px; \}/);
  });

  it("la hora se cuenta desde que se jugó: con la lista cerrada mucho antes, también avisa", async () => {
    await pintar(deAca({ vistos: 0, sealedAt: hace(5 * HORA), jugadoAt: hace(120) }));
    expect(aviso().textContent).toBe("Ver el show: Bici");
    await pintar(deAca({ vistos: 0, sealedAt: hace(5 * HORA), jugadoAt: hace(2 * HORA) }));
    expect(aviso().style.display).toBe("none");
  });

  it("visto entero, de hace horas o que se está viendo en otra pestaña, no avisa nada", async () => {
    for (const mas of [{ vistos: 1 }, { vistos: 0, sealedAt: hace(5 * HORA) }]) {
      await pintar(deAca(mas));
      expect(aviso().style.display).toBe("none");
    }
    // La marca que deja la otra pestaña mientras su sala lo mira (`lugares-por-ver.ts`).
    const enOtra = deAca({ vistos: 0 });
    localStorage.setItem(`tinkazo.lugares-por-ver.${enOtra.listHash}.${enOtra.round}`, String(Date.now() + HORA * 1000));
    await pintar(enOtra);
    expect(aviso().style.display).toBe("none");
  });

  it("uno sellado y sin sortear se ofrece como siempre", async () => {
    await pintar(deAca({ winners: undefined, drawTx: undefined, proof: undefined, porGrabar: undefined }));
    expect(aviso().querySelector("button")?.textContent).toBe(T.es.pendienteBtn);
    expect(aviso().classList.contains("solo-show")).toBe(false);
  });
});

describe("los sorteos del mismo día, con uno por ver", () => {
  const visto = (k: number): Entry => deAca({ listHash: `0${k}`.repeat(32), id: String(k), prize: `Libro ${k}`, winners: ["Beto Mamani"], vistos: 1, sealedAt: hace(600 * k), proof: `${PROOF}-${k}` });
  const falta = (): Entry => deAca({ vistos: 0, sealedAt: hace(6000), proof: undefined });

  it("lo primero es su show, y el grupo dice que falta: no se manda incompleto sin saberlo", async () => {
    await pintar(visto(1), visto(2), falta());
    const cabecera = (): string => lista().querySelector(".hist-evento")?.textContent ?? "";
    expect(cabecera()).toContain(String(T.es.evFaltaShow).replace("{que}", "Bici"));
    expect([...lista().querySelectorAll("[data-principal]")].map((b) => b.textContent)).toEqual([T.es.histVerShow]);
    await pintar(visto(1), visto(2), { ...falta(), vistos: 1, proof: PROOF });
    expect(cabecera()).not.toContain("Falta ver");
    expect([...lista().querySelectorAll("[data-principal]")].map((b) => b.textContent)).toEqual([T.es.histGrupoCompartir]);
    // Uno de otro día no es de este grupo.
    await pintar(visto(1), visto(2), { ...falta(), sealedAt: hace(40 * HORA) });
    expect(cabecera()).not.toContain("Falta ver");
  });

  it("al ponerle nombre al grupo, el que falta queda anotado en ese evento, para sumarse cuando termine su show", async () => {
    const hist = await pintar(visto(1), visto(2), falta());
    lista().querySelector<HTMLButtonElement>("[data-nombrar]")?.click();
    const { leerEventos } = await import("./eventos"), { network } = await import("../stellar/config");
    const [ev] = leerEventos(network.name);
    expect(ev?.sorteos).toHaveLength(2);
    const fila = hist.historyOf(WHO).find((e) => e.id === "9");
    expect(fila).toMatchObject({ evento: ev?.id, vistos: 0, winners: ["Ana Rojas"] });
    expect(lista().textContent).not.toContain("Ana Rojas");
    // El evento con nombre también dice cuál falta, y lo primero sigue siendo su show: no se manda incompleto sin saberlo.
    const tarjeta = (): string => document.getElementById(`evn-c-${ev?.id}`)?.textContent ?? "", dice = String(T.es.evFaltaShow).replace("{que}", "Bici");
    expect(tarjeta()).toContain(dice);
    expect([...document.querySelectorAll("#sec-history [data-principal]")].map((b) => b.textContent)).toEqual([T.es.histVerShow]);
    hist.remember({ ...(fila as Entry), vistos: 1 });
    hist.renderHistory(WHO);
    expect(tarjeta()).not.toContain("Falta ver");
  });
});

describe("un sorteo que se hizo en otro aparato de la misma cuenta", () => {
  it("durante un día no dice quién ganó, y a un toque sí: queda dicho también después", async () => {
    await pintar(deOtro());
    // Sin la lista en este aparato no hay show que ofrecer, y la fila no lo promete.
    expect(estado()).toBe(T.es.histStateDone);
    expect(boton(T.es.histVerShow)).toBeUndefined();
    expect(lista().querySelector(".hc-meta")?.textContent).not.toMatch(/ganó|puesto|4/i);
    vi.useFakeTimers();
    boton(T.es.histVerQuien)?.click();
    contado();
    vi.useRealTimers();
    expect(estado()).toBe(T.es.histStateDone);
    expect(lista().textContent).toContain(T.es.histWon);
    // Al abrir la página otra vez no lo vuelve a preguntar.
    vi.resetModules();
    document.body.innerHTML = seccionDeMisSorteos();
    await pintar(deOtro());
    expect(estado()).toBe(T.es.histStateDone);
  });

  it("si la lista está en este aparato, primero va Ver el show", async () => {
    await pintar(deOtro({ names: NOMBRES }));
    expect(estado()).toBe(T.es.histPorVer);
    expect(boton(T.es.histVerShow)?.classList.contains("primary")).toBe(true);
    // Con el show a un toque no se ofrece saltearlo.
    expect(boton(T.es.histVerQuien)).toBeUndefined();
  });

  it.each([
    ["en su evento o en su comprobante", "tinkazo.shows-vistos", [`4242:${"ab".repeat(32)}:1`], true],
    ["siguiéndolo en vivo", "tinkazo.vistos", [["testnet:CSUYO:9", [0]]], true],
    ["en vivo, pero de otro contrato", "tinkazo.vistos", [["testnet:COTRO:9", [0]]], false],
    ["con otra cantidad de premios", "tinkazo.shows-vistos", [`4242:${"ab".repeat(32)}:2`], false],
  ] as const)("quien ya vio el show %s en este aparato", async (_, donde, que, seDice) => {
    localStorage.setItem(donde, JSON.stringify(que));
    await pintar(deOtro({ contract: "CSUYO", names: NOMBRES }));
    expect(lista().querySelector(".hc-meta")?.textContent?.includes(String(T.es.histWon))).toBe(seDice);
    expect(boton(T.es.histVerShow) === undefined).toBe(seDice);
  });

  it("pasado un día se ve como siempre", async () => {
    await pintar(deOtro({ sealedAt: hace(25 * HORA) }));
    expect(estado()).toBe(T.es.histStateDone);
    expect(boton(T.es.histVerQuien)).toBeUndefined();
    expect(lista().textContent).toContain(T.es.histWon);
  });

  it("el día se cuenta desde que salió el número: una lista cerrada ayer se puede estar jugando ahora", async () => {
    const round = Math.floor((hace(60) - QUICKNET.genesisTime) / QUICKNET.period) + 1;
    await pintar(deOtro({ sealedAt: hace(25 * HORA), round }));
    expect(boton(T.es.histVerQuien)).toBeDefined();
    expect(lista().querySelector(".hc-meta")?.textContent).not.toContain(T.es.histWon);
  });

  it("y si se jugó mucho después de su número, desde que se jugó: lo dice la cadena", async () => {
    const ayer = { sealedAt: hace(50 * HORA), round: Math.floor((hace(49 * HORA) - QUICKNET.genesisTime) / QUICKNET.period) + 1 };
    await pintar(deOtro({ ...ayer, drawnAt: hace(60) }));
    expect(boton(T.es.histVerQuien)).toBeDefined();
    expect(lista().querySelector(".hc-meta")?.textContent).not.toContain(T.es.histWon);
    await pintar(deOtro({ ...ayer, drawnAt: hace(25 * HORA) }));
    expect(boton(T.es.histVerQuien)).toBeUndefined();
    expect(lista().textContent).toContain(T.es.histWon);
  });

  it("un orden de turnos no nombra a nadie en su fila: no cambia", async () => {
    await pintar(deOtro({ prize: "Turnos", numWinners: 5, winnerIdx: [3, 0, 1, 4, 2] }));
    expect(estado()).toBe(T.es.histStateDone);
  });
});

describe("Ver quién ganó", () => {
  it("tampoco lo dice de golpe: la sala cuenta 3, 2, 1 y recién ahí sale en la fila", async () => {
    vi.useFakeTimers();
    try {
      // Mis sorteos trae la cuenta consigo: no depende de otra parte que puede no haber bajado.
      await pintar(deOtro());
      boton(T.es.histVerQuien)?.click();
      for (const n of ["3", "2", "1"]) {
        expect(document.querySelector(".cortina.tres h2")?.textContent).toBe(n);
        expect(lista().querySelector(".hc-meta")?.textContent).not.toContain(T.es.histWon);
        vi.advanceTimersByTime(900);
      }
      expect(document.querySelector(".cortina")).toBeNull();
      const renglon = lista().querySelector<HTMLElement>(".hc-meta");
      expect(renglon?.textContent).toContain(T.es.histWon);
      // El botón apretado ya no está: el foco va al renglón que lo dice, y el lector de pantalla lo lee.
      expect(document.activeElement).toBe(renglon);
    } finally {
      vi.useRealTimers();
    }
  });

  it("con otro show que sigue aparte lleva a ese: no lo trae de golpe, no le cuenta encima y no dice quién ganó el otro", async () => {
    await import("./tres-dos-uno");
    await pintar(deOtro());
    document.body.setAttribute("data-show-aparte", "");
    try {
      boton(T.es.histVerQuien)?.click();
      expect([location.hash, document.body.hasAttribute("data-show-aparte"), document.querySelector(".cortina")]).toEqual(["#sortear", true, null]);
      expect(lista().querySelector(".hc-meta")?.textContent).not.toContain(T.es.histWon);
      // La cuenta es de quien la pide: sola no trae un show que no es el suyo.
      document.dispatchEvent(new CustomEvent("tinkazo:contar", { detail: () => undefined, cancelable: true }));
      expect(document.body.hasAttribute("data-show-aparte")).toBe(true);
    } finally {
      document.body.removeAttribute("data-show-aparte");
    }
  });
});

describe("la planilla, con sorteos de otro aparato", () => {
  const bajada = (): { baja: ReturnType<typeof vi.fn>; dice: () => Promise<string> } => {
    const baja = vi.fn<(b: Blob) => string>(() => "blob:planilla");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: baja, revokeObjectURL: () => undefined }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const dice = (): Promise<string> => new Promise((listo) => {
      const lee = new FileReader();
      lee.onload = () => listo(String(lee.result));
      lee.readAsText(baja.mock.calls[0]?.[0] as Blob);
    });
    return { baja, dice };
  };
  const otros = (): Entry[] => [1, 2, 3].map((k) => deOtro({ listHash: `0${k}`.repeat(32), id: String(k), winnerIdx: [k] }));

  it("un solo 3, 2, 1 los destapa a todos y recién ahí baja, con quién ganó en cada uno", async () => {
    const { baja, dice } = bajada(), hist = await pintar(...otros());
    vi.useFakeTimers();
    hist.downloadCsv(WHO);
    expect([baja.mock.calls.length, document.querySelectorAll(".cortina.tres").length]).toEqual([0, 1]);
    expect(hist.toCsv(WHO)).toContain(`"${T.es.histPorVer}"`);
    contado();
    vi.useRealTimers();
    expect(baja).toHaveBeenCalledTimes(1);
    const texto = await dice();
    for (const puesto of ["#2", "#3", "#4"]) expect(texto).toContain(`"${puesto}"`);
    expect(texto).not.toContain(T.es.histPorVer);
    expect(boton(T.es.histVerQuien)).toBeUndefined();
    // La próxima baja en el acto.
    hist.downloadCsv(WHO);
    expect(baja).toHaveBeenCalledTimes(2);
  });

  it("el que tiene su show a un toque se sigue callando, y con otro show aparte no se cuenta nada", async () => {
    const { baja, dice } = bajada(), hist = await pintar(deAca({ vistos: 0 }), deOtro({ listHash: "05".repeat(32), id: "5", names: NOMBRES }));
    hist.downloadCsv(WHO);
    expect([baja.mock.calls.length, document.querySelector(".cortina")]).toEqual([1, null]);
    const texto = await dice();
    expect(texto.split(`"${T.es.histPorVer}"`)).toHaveLength(3);
    expect(texto).not.toContain("Ana Rojas");
    await pintar(...otros());
    document.body.setAttribute("data-show-aparte", "");
    hist.downloadCsv(WHO);
    document.body.removeAttribute("data-show-aparte");
    expect([baja.mock.calls.length, document.querySelector(".cortina")]).toEqual([2, null]);
  });
});

describe("el panel chico de la cuenta", () => {
  it("con el show por ver no ofrece el comprobante, que lo dice", async () => {
    const { calla } = await import("./show-por-ver");
    expect([calla(deAca({ vistos: 0 })), calla(deAca({ vistos: 1 })), calla(deAca())]).toEqual([true, false, false]);
  });
});
