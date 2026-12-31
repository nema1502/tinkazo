// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Entry } from "./history";

/**
 * Un sorteo empezado siempre se puede seguir (#744): el aviso de la herramienta y la tarjeta de Mis sorteos cuando la pestaña se cerró con
 * algo por mostrar. Mientras falte un premio, Mis sorteos no dice quién ganó, y su botón principal es el que sigue.
 */
vi.mock("./compartir", () => ({ compartirEvento: () => undefined, compartirSorteo: () => undefined }));

const ANA = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const PROOF = "https://tinkazo.app/verificar.html#p=comprobante-de-prueba", TX = "cd".repeat(32);
const GANADORES = ["Ana Rojas", "Beto Mamani", "Nora Quispe"], GENTE = [...GANADORES, "Dani Flores", "Eva Choque"];
const lista = (): HTMLElement => document.getElementById("hist-list") as HTMLElement;
const aviso = (): HTMLElement => document.getElementById("pendiente") as HTMLElement;
const estado = (): string => lista().querySelector(".hc-estado")?.textContent ?? "";
/** La que lleva el color de la casa en la lista. El formulario de Nuevo evento tiene el suyo, plegado. */
const laPrincipal = (): string => [...document.querySelectorAll("#sec-history [data-principal]")].map((b) => b.textContent ?? "").join(", ");
const principales = (): string[] => [...document.querySelectorAll("#sec-history .primary")].map((b) => b.textContent ?? "");

/** Un sorteo de tres premios ya sorteado, guardado y con su comprobante, sellado hace diez minutos. */
async function anotar(mas: Partial<Entry> = {}, sin: (keyof Entry)[] = []): Promise<typeof import("./history")> {
  const h = await import("./history"), { network } = await import("../stellar/config");
  const fila: Entry = {
    organizer: ANA, listHash: "ab".repeat(32), count: 5, numWinners: 3, round: 4242, sealedAt: Math.floor(Date.now() / 1000) - 600,
    prize: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro", names: GENTE, winners: GANADORES, id: "9", contract: network.contractId ?? "", proof: PROOF, drawTx: TX, porGrabar: false, ...mas,
  };
  for (const k of sin) delete fila[k];
  h.remember(fila);
  h.renderHistory(ANA);
  return h;
}
const nadieGano = (): void => {
  for (const n of GANADORES) expect(document.body.textContent).not.toContain(n);
  expect(document.body.innerHTML).not.toContain(PROOF);
  expect(document.body.innerHTML).not.toContain(TX);
};

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8"), desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  document.body.innerHTML = `<aside id="pendiente" style="display:none"></aside><div id="sec-frozen" style="display:none"></div>${html.slice(desde, html.indexOf("</section>", desde) + "</section>".length)}`;
  // La cadena no contesta: lo que se mira es lo de este navegador.
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
  (await import("../i18n")).setLang("es");
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("se cerró la pestaña con premios por mostrar", () => {
  it.each([
    [0, "Falta mostrar quién ganó"],
    [1, "Falta mostrar 2 premios"],
    [2, "Falta mostrar un premio"],
  ])("con %i vistos la tarjeta dice %s, no nombra a nadie, y lo principal es seguir", async (vistos, dice) => {
    const h = await anotar({ vistos });
    nadieGano();
    expect(estado()).toBe(dice);
    expect(principales()).toEqual(["Seguir el sorteo"]);
    expect(lista().querySelector("[data-compartir], [data-repetir], [data-rearmar], [data-evento]")).toBeNull();
    const csv = h.toCsv(ANA);
    for (const n of GANADORES) expect(csv).not.toContain(n);
    // Lo guardado sigue entero.
    expect(h.historyOf(ANA)[0]?.winners).toEqual(GANADORES);
  });

  it("si se terminó de mostrar en otro aparato, Ver el resultado lo cierra acá sin repetir los premios", async () => {
    const h = await anotar({ vistos: 1 }), ver = lista().querySelector<HTMLElement>("[data-ya-se-vio]");
    expect(ver?.textContent).toBe("Ver el resultado");
    expect(ver?.className).toContain("ghost");
    ver?.click();
    nadieGano();
    document.querySelector<HTMLElement>(".dlg-card [data-si-se-vio]")?.click();
    expect([estado(), h.historyOf(ANA)[0]?.vistos]).toEqual(["Sorteado", 3]);
    for (const n of GANADORES) expect(lista().textContent).toContain(n);
    expect(laPrincipal()).toBe("Compartir");
    expect(document.activeElement).toBe(lista().querySelector("[data-compartir]"));
    expect(aviso().style.display).toBe("none");
  });

  it("si además falta guardarlo, lo principal igual es seguir: Guardarlo ahora espera", async () => {
    await anotar({ vistos: 0, porGrabar: true }, ["drawTx", "proof"]);
    nadieGano();
    expect(principales()).toEqual(["Seguir el sorteo"]);
    expect(lista().querySelector("[data-grabar]")).toBeNull();
  });

  it("con todos vistos, y en los de antes que no lo anotaban, la tarjeta es la de siempre", async () => {
    await anotar({ vistos: 3 });
    for (const n of GANADORES) expect(lista().textContent).toContain(n);
    await anotar({ round: 1, listHash: "cd".repeat(32) });
    expect(lista().textContent).not.toMatch(/Falta mostrar/);
    expect(aviso().style.display).toBe("none");
  });

  it("lo que la sala vio no se desanda si algo que tardó llega después", async () => {
    const h = await anotar({ vistos: 2 });
    await anotar({ vistos: 1 });
    expect(h.historyOf(ANA)[0]?.vistos).toBe(2);
  });

  it("de un contrato anterior no se puede seguir acá, así que tampoco se esconde para siempre", async () => {
    await anotar({ vistos: 1, contract: "COTRO" });
    expect(lista().textContent).toContain(GANADORES[0]);
    expect(lista().querySelector("[data-retomar]")).toBeNull();
  });

  it("con el resultado en duda no nombra a nadie ni ofrece seguirlo", async () => {
    await anotar({ vistos: 1, noCoincide: true });
    for (const n of GANADORES) expect(lista().textContent).not.toContain(n);
    expect(document.querySelector("[data-retomar], [data-retomar-pendiente]")).toBeNull();
  });
});

describe("el aviso al abrir la herramienta", () => {
  it.each([
    ["en la espera", {}, ["winners", "proof", "drawTx", "porGrabar"]],
    ["con el juego a medias", { vistos: 0 }, []],
    ["con premios por salir", { vistos: 1 }, []],
  ] as [string, Partial<Entry>, (keyof Entry)[]][])("sale %s, con Retomarlo y los premios en el orden en que salen", async (_cuando, mas, sin) => {
    await anotar(mas, sin);
    expect(aviso().style.display).toBe("");
    expect(aviso().textContent).toBe("Sin terminar: Libro, Termo y BiciRetomarlo");
  });

  it("sale también un rato largo después, y no al otro día", async () => {
    const ahora = Math.floor(Date.now() / 1000);
    await anotar({ vistos: 1, sealedAt: ahora - 20 * 3600 });
    expect(aviso().style.display).toBe("");
    await anotar({ vistos: 1, sealedAt: ahora - 25 * 3600 });
    expect(aviso().style.display).toBe("none");
  });

  it("Ahora no lo cierra, también al volver a abrir, y el sorteo sigue en Mis sorteos", async () => {
    await anotar({ vistos: 1, round: 1, listHash: "cd".repeat(32) });
    await anotar({ vistos: 1 });
    const cerrar = aviso().querySelector<HTMLElement>("[data-ahora-no]");
    expect(cerrar?.getAttribute("aria-label")).toBe("Ahora no. Queda en Mis sorteos.");
    expect(readFileSync(resolve(process.cwd(), "src/iconos.css"), "utf8")).toContain(`[data-ico="${cerrar?.dataset.ico}"] {`);
    cerrar?.click();
    // Un toque alcanza: no aparece en su lugar el otro que también quedó sin terminar.
    expect([aviso().style.display, aviso().textContent]).toEqual(["none", ""]);
    vi.resetModules();
    const h = await import("./history");
    h.renderHistory(ANA);
    expect(aviso().style.display).toBe("none");
    expect(lista().querySelectorAll("[data-retomar]")).toHaveLength(2);
    // Uno que se corta después se ofrece como siempre.
    const otro = await anotar({ vistos: 0, round: 2, listHash: "ef".repeat(32) });
    expect(aviso().style.display).toBe("");
    // Borrar el historial se lleva también que se dijo Ahora no: es de la fila.
    otro.forget(ANA);
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/(ab|cd|ef){8}/);
  });

  it("si se cerró y se retomó desde Mis sorteos, la próxima vez que se corte se ofrece otra vez", async () => {
    vi.doMock("./seguir-el-sorteo", () => ({ seguirElSorteo: async (_f: Entry, antes: () => void) => (antes(), "listo") }));
    try {
      const h = await anotar({ vistos: 1 });
      aviso().querySelector<HTMLElement>("[data-ahora-no]")?.click();
      lista().querySelector<HTMLElement>("[data-retomar]")?.click();
      await vi.waitFor(() => {
        h.renderHistory(ANA);
        expect(aviso().style.display).toBe("");
      });
    } finally {
      vi.doUnmock("./seguir-el-sorteo");
    }
  });

  it("se va apenas el sorteo vuelve a la pantalla, por el camino que sea", async () => {
    await anotar({ vistos: 1 });
    expect(aviso().querySelector("button")).not.toBeNull();
    (document.getElementById("sec-frozen") as HTMLElement).style.display = "block";
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 3 } }));
    expect(aviso().style.display).toBe("none");
    expect(aviso().textContent).toBe("");
  });
});

describe("mientras se sella, o con otra pestaña abierta", () => {
  it.each<[string, (si: boolean) => Promise<void>]>([
    ["el toque de Sellar", async (si) => (await import("./logo-a-tiempo")).marcarTocoSellar(si)],
    ["el toque que espera para seguir solo", async (si) => (await import("./toque-que-espera")).marcarToqueQueEspera(si ? Date.now() + 60_000 : null)],
  ])("desde %s el aviso no está, y vuelve si ese sello no salió", async (_que, tocar) => {
    const h = await anotar({ vistos: 1 });
    expect(aviso().style.display).toBe("");
    await tocar(true);
    expect([aviso().style.display, aviso().textContent]).toEqual(["none", ""]);
    h.renderHistory(ANA);
    expect(aviso().style.display).toBe("none");
    await tocar(false);
    expect(aviso().querySelector("[data-retomar-pendiente]")).not.toBeNull();
  });

  /** Lo que anota la otra pestaña: esta no se entera hasta que se toca algo. */
  const enLaOtra = (vistos: number): void => {
    const clave = Object.keys(localStorage).find((k) => k.startsWith("tinkazo.history")) ?? "";
    localStorage.setItem(clave, JSON.stringify((JSON.parse(localStorage.getItem(clave) ?? "[]") as Entry[]).map((e) => ({ ...e, vistos }))));
  };
  it.each([
    ["el aviso", "#pendiente [data-retomar-pendiente]"],
    ["Mis sorteos", "#hist-list [data-retomar]"],
  ])("desde %s se sigue donde lo dejó la otra pestaña, y no desde el primer premio", async (_de, boton) => {
    const seguir = vi.fn(async (_f: Entry) => "listo");
    vi.doMock("./seguir-el-sorteo", () => ({ seguirElSorteo: seguir }));
    try {
      await anotar({ vistos: 0 });
      enLaOtra(2);
      document.querySelector<HTMLElement>(boton)?.click();
      await vi.waitFor(() => expect(seguir.mock.calls[0]?.[0]).toMatchObject({ vistos: 2, names: GENTE }));
      // Si allá ya salieron todos, no se vuelve a sortear nada.
      enLaOtra(3);
      document.querySelector<HTMLElement>(boton)?.click();
      await vi.dynamicImportSettled();
      expect(seguir).toHaveBeenCalledTimes(1);
      expect(aviso().style.display).toBe("none");
      expect(estado()).toBe("Sorteado");
    } finally {
      vi.doUnmock("./seguir-el-sorteo");
    }
  });
});

describe("salieron todos y alguien no estaba", () => {
  const dejar = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:se-deja", { detail: { frozen: { listHash: "ab".repeat(32), round: 4242 }, drawn: { ausentes: [1] }, faltaron: [], enlace: "" } }));
  const seOfrece = (): boolean[] => [aviso().style.display === "", lista().querySelector("[data-retomar]") !== null];
  it("se ofrece seguirlo con los nombres a la vista, y se va al sortear de nuevo su premio", async () => {
    const h = await anotar({ vistos: 3, ausentes: [1] });
    expect(seOfrece()).toEqual([true, true]);
    expect(estado()).toBe("Falta sortear un premio de nuevo");
    for (const n of GANADORES) expect(lista().textContent).toContain(n);
    expect(laPrincipal()).toBe("Seguir el sorteo");
    dejar();
    h.renderHistory(ANA);
    expect(seOfrece()).toEqual([false, false]);
    // Que no estaba se sigue diciendo: su premio es de otra persona.
    expect(lista().textContent).toContain("no estaba");
    expect(estado()).toBe("Sorteado");
  });
  it("lo que falta hacer va arriba de todo, sin la cabecera del evento, y con quienes ganaron dibujados", async () => {
    const { ponerLaCaraDeMisSorteos } = await import("./ventanas/enganche"), { CARA_DE_MIS_SORTEOS } = await import("./ventanas/mis-sorteos");
    ponerLaCaraDeMisSorteos(CARA_DE_MIS_SORTEOS);
    const h = await anotar({ vistos: 3, ausentes: [0, 1] });
    expect(estado()).toBe("Falta sortear 2 premios de nuevo");
    expect(lista().querySelector(".hist-evento")).toBeNull();
    // Más bajos que siempre: el botón queda a la vista.
    expect(lista().querySelector(".hist-card.de-nuevo > .vn-escena")).not.toBeNull();
    dejar();
    h.renderHistory(ANA);
    expect(lista().querySelector(".hist-evento")).not.toBeNull();
    expect(lista().querySelector(".hist-card:not(.de-nuevo) > .vn-escena")).not.toBeNull();
  });
  it("a uno de antes, que no anotaba cuánto se vio, no le falta nada: muestra quién ganó y nada se vuelve a sortear", async () => {
    await anotar({ ausentes: [1] });
    expect(seOfrece()).toEqual([false, false]);
    expect(estado()).toBe("Sorteado");
    expect(lista().textContent).toContain("Ana Rojas");
  });
  it("también si apareció, y al otro día no se ofrece más", async () => {
    const h = await anotar({ vistos: 3, ausentes: [1] });
    h.anotarQuienNoEsta("ab".repeat(32), 4242, []);
    expect(seOfrece()).toEqual([false, false]);
    await anotar({ vistos: 3, ausentes: [1], sealedAt: Math.floor(Date.now() / 1000) - 25 * 3600 });
    expect(seOfrece()).toEqual([false, false]);
  });
});

describe("salieron todos y alguien no estaba: cuánto se ofrece", () => {
  const HACE = 25 * 3600, seOfrece = (): boolean[] => [aviso().style.display === "", lista().querySelector("[data-retomar]") !== null];
  const marcar = (h: typeof import("./history"), quienes: number[], enPantalla = false): void => {
    h.anotarQuienNoEsta("ab".repeat(32), 4242, quienes, enPantalla);
    h.renderHistory(ANA);
  };
  const seDejo = (alSalir: boolean): void => void document.dispatchEvent(new CustomEvent("tinkazo:se-deja", { detail: { frozen: { listHash: "ab".repeat(32), round: 4242 }, drawn: { ausentes: [1] }, faltaron: [], enlace: "", alSalir } }));

  it("si el resultado se soltó solo porque su cuenta salió, su premio sigue por sortear", async () => {
    const h = await anotar({ vistos: 3, ausentes: [1] });
    seDejo(true);
    h.renderHistory(ANA);
    expect(seOfrece()).toEqual([true, true]);
  });
  it("si se dejó y volvió a la pantalla con alguien todavía sin estar, se vuelve a ofrecer", async () => {
    const h = await anotar({ vistos: 3, ausentes: [1, 2] });
    seDejo(false);
    // Lo que tardó en anotarse llega después de dejarlo: sigue dejado.
    marcar(h, [1, 2]);
    expect(seOfrece()).toEqual([false, false]);
    marcar(h, [2], true);
    expect(seOfrece()).toEqual([true, true]);
  });
  it("el día se cuenta desde que se vio que no estaba, y no desde el sello: se pudo sellar ayer y sortear hoy", async () => {
    const h = await anotar({ vistos: 3, sealedAt: Math.floor(Date.now() / 1000) - HACE });
    expect(seOfrece()).toEqual([false, false]);
    marcar(h, [1], true);
    expect(seOfrece()).toEqual([true, true]);
    const ahora = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(ahora + HACE * 1000);
    h.renderHistory(ANA);
    expect(seOfrece()).toEqual([false, false]);
    vi.mocked(Date.now).mockRestore();
  });
});

describe("en la página de una campaña", () => {
  it("seguir o repetir otro dice que la página es de la campaña, con el camino a ella, sin pedir la lista", async () => {
    const seguir = vi.fn();
    vi.doMock("./seguir-en-otro-aparato", () => ({ seguirDesdeAca: seguir }));
    try {
      document.documentElement.dataset.campana = "1";
      await anotar({ fromChain: true }, ["names", "winners", "proof", "drawTx", "porGrabar"]);
      const nota = (): string => lista().querySelector(".hc-grab-nota")?.textContent ?? "";
      lista().querySelector<HTMLElement>("[data-retomar]")?.click();
      expect(nota()).toBe("Esta página es la de tu campaña. Terminala o dejala, y volvé a probar. Ir a la campaña");
      expect(seguir).not.toHaveBeenCalled();
      await anotar({ vistos: 3 });
      lista().querySelector<HTMLElement>("[data-repetir]")?.click();
      expect(nota()).toContain("Esta página es la de tu campaña.");
      lista().querySelector<HTMLElement>(".hc-grab-nota button")?.click();
      expect(location.hash).toBe("#sortear");
    } finally {
      delete document.documentElement.dataset.campana;
      vi.doUnmock("./seguir-en-otro-aparato");
      history.replaceState(null, "", "/");
    }
  });
  it("no se ofrece retomar otro sorteo encima de su panel, y el suyo sí", async () => {
    vi.doMock("../campana/en-curso", async (orig) => ({ ...(await orig<object>()), esSorteoDeCampana: (id?: bigint) => id === 77n }));
    try {
      document.documentElement.dataset.campana = "1";
      await anotar({ vistos: 1 });
      expect(aviso().style.display).toBe("none");
      await anotar({ vistos: 1, id: "77", round: 5, listHash: "cd".repeat(32) });
      expect(aviso().querySelector("[data-retomar-pendiente]")).not.toBeNull();
    } finally {
      delete document.documentElement.dataset.campana;
      vi.doUnmock("../campana/en-curso");
    }
  });
});

describe("repetir con la misma gente", () => {
  it("se ofrece donde los nombres están en este aparato y el sorteo ya se vio", async () => {
    await anotar({ vistos: 3 });
    const repetir = lista().querySelector<HTMLElement>("[data-repetir]");
    expect(repetir?.textContent).toBe("Repetir con la misma gente");
    // Un ícono que no existe se ve como un cuadrado negro.
    expect(readFileSync(resolve(process.cwd(), "src/iconos.css"), "utf8")).toContain(`[data-ico="${repetir?.dataset.ico}"] {`);
    localStorage.clear();
    await anotar({}, ["names"]);
    expect(lista().querySelector("[data-repetir]")).toBeNull();
  });
  it("una lista de equipos no, tampoco en una pestaña que ya no sabe sus nombres: volverían 56 letras por renglón", async () => {
    const cuentas = ["A", "B", "C", "D", "E"].map((x) => `G${x.repeat(55)}`);
    await anotar({ vistos: 3, names: cuentas, winners: cuentas.slice(0, 3) });
    expect(estado()).toBe("Sorteado");
    expect(lista().querySelector("[data-repetir]")).toBeNull();
  });
});

describe("borrar de este navegador", () => {
  it("se lleva también los juegos de sus sorteos, que nombran sus premios, y deja los de otra cuenta", async () => {
    const CLAVE = "tinkazo.juegos-del-sorteo", de = (h: string, premio: string): unknown => [`${h.repeat(32)}:4242`, { todos: "sapo", propios: [[premio, "trompo"]] }];
    localStorage.setItem(CLAVE, JSON.stringify([de("ab", "Bici de Ana"), de("cd", "Termo de Beto")]));
    const h = await anotar({ vistos: 1 });
    await anotar({ organizer: "otra-cuenta", listHash: "cd".repeat(32) });
    h.forget(ANA);
    expect(localStorage.getItem(CLAVE)).not.toContain("Bici de Ana");
    expect(localStorage.getItem(CLAVE)).toContain("Termo de Beto");
  });
});

describe("lo que se sorteó en otro aparato", () => {
  const deOtro = (e: Partial<Entry>): Promise<typeof import("./history")> => anotar({ fromChain: true, winnerIdx: [0, 1, 2], ...e }, ["names", "winners", "proof", "drawTx", "porGrabar"]);
  it("hace un rato: no dice qué lugar ganó, porque no sabe si la sala lo vio, y ofrece seguir desde acá", async () => {
    await deOtro({});
    expect(estado()).toBe("Sorteado en otro aparato");
    expect(lista().textContent).not.toMatch(/ganó|ganaron|La lista quedó/);
    // Casi siempre la sala ya lo vio: lo primero es preguntarlo, y desde ahí se sigue si no.
    expect([...lista().querySelectorAll(".hc-acciones button")].map((b) => b.textContent).slice(0, 2)).toEqual(["Ver el resultado", "Seguir desde acá"]);
    expect(principales()).toEqual(["Ver el resultado"]);
    // No se sabe si falta algo: no se marca como pendiente ni se sube arriba de lo de hoy.
    expect(lista().querySelector("[data-por-hacer]")).toBeNull();
  });
  const ventana = (): HTMLElement | null => document.querySelector(".dlg-card");
  const verElResultado = (): void => lista().querySelector<HTMLElement>("[data-ya-se-vio]")?.click();
  it("Ver el resultado pregunta antes: sin contestar no nombra a nadie ni saca el camino de seguir", async () => {
    const h = await deOtro({});
    verElResultado();
    expect(ventana()?.textContent).toContain("¿La sala ya vio todos los premios?");
    expect(lista().textContent).not.toContain("nº");
    ventana()?.querySelector<HTMLElement>("[data-dlg=x]")?.click();
    expect(ventana()).toBeNull();
    h.renderHistory(ANA);
    expect(principales()).toEqual(["Ver el resultado"]);
    expect(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("tinkazo.history")) ?? "")).not.toContain('"vistos"');
  });
  it("si la sala no lo vio, la misma ventana lleva a seguir el sorteo", async () => {
    const seguir = vi.fn();
    vi.doMock("./seguir-en-otro-aparato", () => ({ seguirDesdeAca: seguir }));
    try {
      await deOtro({ numWinners: 1, winnerIdx: [2], prize: "Bici" });
      verElResultado();
      expect(ventana()?.textContent).toContain("¿La sala ya vio quién ganó?");
      ventana()?.querySelector<HTMLElement>("[data-no-se-vio]")?.click();
      await vi.waitFor(() => expect(seguir).toHaveBeenCalledTimes(1));
      expect(ventana()).toBeNull();
      expect(estado()).toBe("Sorteado en otro aparato");
    } finally {
      vi.doUnmock("./seguir-en-otro-aparato");
    }
  });
  it("si ya se vio, el resultado sale sin pedir la lista, y queda visto", async () => {
    const h = await deOtro({});
    // El archivo lleva el lugar que ya es público, sin nombres: no sale con la columna vacía.
    expect(h.toCsv(ANA)).toContain('"#1 | #2 | #3"');
    expect(lista().querySelector("[data-rearmar]")).toBeNull();
    const ver = lista().querySelector<HTMLElement>("[data-ya-se-vio]");
    expect(ver?.textContent).toBe("Ver el resultado");
    ver?.click();
    // Vino a ver el resultado: esa es la principal, y seguirlo queda al lado.
    expect([...(ventana()?.querySelectorAll(".dlg-pie button") ?? [])].map((b) => b.textContent)).toEqual(["Sí, mostrar el resultado", "No, seguir el sorteo"]);
    expect(ventana()?.querySelector(".dlg-main")?.textContent).toBe("Sí, mostrar el resultado");
    ventana()?.querySelector<HTMLElement>("[data-si-se-vio]")?.click();
    expect(estado()).toBe("Sorteado");
    expect(lista().textContent).toContain("ganaron nº 3 de la lista (Libro), nº 2 de la lista (Termo), nº 1 de la lista (Bici)");
    expect(lista().querySelector("[data-rearmar]")).not.toBeNull();
    expect(document.activeElement).toBe(lista().querySelector("[data-rearmar]"));
    expect(lista().querySelector("[data-ya-se-vio], [data-retomar]")).toBeNull();
    h.renderHistory(ANA);
    expect(estado()).toBe("Sorteado");
  });
  it.each(["sinNumero", "ocupada"] as const)("si no se pudo seguir (%s) no queda nada anotado: se puede volver a elegir", async (como) => {
    let contestar: (c: string) => void = () => undefined;
    vi.doMock("./seguir-el-sorteo", () => ({ seguirElSorteo: () => new Promise((r) => (contestar = r)) }));
    vi.doMock("./seguir-en-otro-aparato", () => ({ seguirDesdeAca: (_f: Entry, seguir: (n: string[], v: number) => void) => seguir(GENTE, 3) }));
    try {
      const h = await deOtro({}), nota = (): string => lista().querySelector(".hc-grab-nota")?.textContent ?? "";
      lista().querySelector<HTMLElement>("[data-retomar]")?.click();
      // Con mala red el número tarda: se dice qué se espera.
      await vi.waitFor(() => expect(nota()).toBe("Trayendo el resultado…"));
      await vi.waitFor(() => {
        contestar(como);
        expect(nota()).not.toMatch(/Trayendo|^$/);
      });
      expect(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("tinkazo.history")) ?? "")).not.toMatch(/"names"|"vistos"/);
      h.renderHistory(ANA);
      expect(principales()).toEqual(["Ver el resultado"]);
    } finally {
      vi.doUnmock("./seguir-el-sorteo");
      vi.doUnmock("./seguir-en-otro-aparato");
    }
  });
  it("si la lista se volvió a pintar mientras se esperaba, igual lo dice", async () => {
    let contestar: (c: string) => void = () => undefined;
    vi.doMock("./seguir-el-sorteo", () => ({ seguirElSorteo: () => new Promise((r) => (contestar = r)) }));
    try {
      const h = await anotar({ vistos: 1 }), nota = (): string => lista().querySelector(".hc-grab-nota")?.textContent ?? "";
      const seguir = lista().querySelector<HTMLElement>("[data-retomar]");
      seguir?.click();
      await vi.dynamicImportSettled();
      h.renderHistory(ANA);
      expect([seguir?.isConnected, nota()]).toEqual([false, ""]);
      contestar("sinNumero");
      await vi.waitFor(() => expect(nota()).toContain("No pudimos traer el resultado"));
    } finally {
      vi.doUnmock("./seguir-el-sorteo");
    }
  });
  it("si siguió, quedan los nombres en este aparato, y sale con el logo que está puesto acá", async () => {
    const seguido = vi.fn();
    vi.doMock("./logo-del-sello", () => ({ marcaDelSello: () => ({ logo: "huella-de-aca" }) }));
    vi.doMock("./seguir-el-sorteo", () => ({ seguirElSorteo: async (f: Entry, antes: () => void) => (seguido(f), antes(), "listo") }));
    vi.doMock("./seguir-en-otro-aparato", () => ({ seguirDesdeAca: (_f: Entry, seguir: (n: string[], v: number) => void) => seguir(GENTE, 1) }));
    try {
      const h = await deOtro({});
      lista().querySelector<HTMLElement>("[data-retomar]")?.click();
      await vi.waitFor(() => expect(h.historyOf(ANA)[0]?.names).toEqual(GENTE));
      expect(lista().querySelector(".hc-grab-nota")).toBeNull();
      expect([seguido.mock.calls[0]?.[0], h.historyOf(ANA)[0]]).toEqual([expect.objectContaining({ logo: "huella-de-aca" }), expect.objectContaining({ logo: "huella-de-aca" })]);
    } finally {
      vi.doUnmock("./logo-del-sello");
      vi.doUnmock("./seguir-el-sorteo");
      vi.doUnmock("./seguir-en-otro-aparato");
    }
  });
  it("se selló anteayer y se sorteó hace un rato: cuenta la hora del sorteo, y no dice qué lugares ganaron", async () => {
    const ahora = Math.floor(Date.now() / 1000);
    await deOtro({ sealedAt: ahora - 2 * 86_400, sorteadoEl: ahora - 600 });
    expect(estado()).toBe("Sorteado en otro aparato");
    expect(lista().textContent).not.toContain("nº");
    expect(principales()).toEqual(["Ver el resultado"]);
  });
  it("el de anoche se puede seguir hoy a cualquier hora, y no dice quién ganó", async () => {
    await deOtro({ sealedAt: Math.floor(Date.now() / 1000) - 30 * 3600 });
    expect(estado()).toBe("Sorteado en otro aparato");
    expect(lista().textContent).not.toContain("nº");
    expect(lista().querySelector("[data-retomar]")).not.toBeNull();
    expect(principales()).toEqual(["Ver el resultado"]);
  });
  const selladoAca = (hace: number): Promise<typeof import("./history")> => anotar({ vistos: 0, winnerIdx: [0, 1, 2], sealedAt: Math.floor(Date.now() / 1000) - hace }, ["winners", "proof", "drawTx", "porGrabar"]);
  it("el aparato que lo selló no nombra a nadie aunque pasen días, y se sigue con su lista: solo pregunta si la sala ya lo vio", async () => {
    const h = await selladoAca(5 * 86_400);
    expect(estado()).toBe("Sorteado en otro aparato");
    expect(lista().textContent).not.toMatch(/nº|ganaron/);
    expect(h.toCsv(ANA)).not.toContain("#1");
    expect([...lista().querySelectorAll(".hc-acciones button")].map((b) => b.textContent).slice(0, 2)).toEqual(["Ver el resultado", "Seguir desde acá"]);
  });
  it("se apagó la compu, se siguió en el celular y la compu volvió: Retomarlo pregunta antes, y no repite los premios", async () => {
    const seguir = vi.fn(), retomar = vi.fn();
    vi.doMock("./seguir-en-otro-aparato", () => ({ seguirDesdeAca: seguir }));
    vi.doMock("./seguir-el-sorteo", () => ({ seguirElSorteo: retomar }));
    try {
      await selladoAca(600);
      const tocar = (): void => aviso().querySelector<HTMLElement>("[data-retomar-pendiente]")?.click();
      tocar();
      expect(ventana()?.textContent).toContain("¿La sala ya vio todos los premios?");
      // Vino a retomarlo: esa es la principal.
      expect(ventana()?.querySelector(".dlg-main")?.textContent).toBe("No, seguir el sorteo");
      ventana()?.querySelector<HTMLElement>("[data-no-se-vio]")?.click();
      await vi.waitFor(() => expect(seguir).toHaveBeenCalledTimes(1));
      expect(retomar).not.toHaveBeenCalled();
      tocar();
      ventana()?.querySelector<HTMLElement>("[data-si-se-vio]")?.click();
      expect([aviso().style.display, estado(), location.hash]).toEqual(["none", "Sorteado", "#mis-sorteos"]);
    } finally {
      vi.doUnmock("./seguir-en-otro-aparato");
      vi.doUnmock("./seguir-el-sorteo");
      history.replaceState(null, "", "/");
    }
  });
  it("la hora del sorteo llega con lo que contesta la cadena", async () => {
    const { mergeWithChain } = await import("./history"), { network } = await import("../stellar/config");
    const r = { id: "9", contract: network.contractId ?? "", organizer: ANA, listHash: "ab".repeat(32), count: 5, numWinners: 3, round: 4242, sealedAt: 1000, prize: "", drawn: true, winners: [0, 1, 2], drawnAt: 5000 };
    expect(mergeWithChain([], [r])[0]?.sorteadoEl).toBe(5000);
    expect(mergeWithChain([{ organizer: ANA, listHash: r.listHash, id: "9", count: 5, numWinners: 3, round: 4242, sealedAt: 1000, prize: "" }], [r])[0]?.sorteadoEl).toBe(5000);
  });
  it("uno viejo que se selló en otro aparato y nadie sorteó conserva su botón, y no pasa adelante de lo de hoy", async () => {
    await anotar({ fromChain: true, sealedAt: Math.floor(Date.now() / 1000) - 40 * 86_400 }, ["names", "winners", "proof", "drawTx", "porGrabar"]);
    expect(lista().querySelector("[data-retomar]:not([data-por-hacer])")).not.toBeNull();
    const { CARA_DE_MIS_SORTEOS } = await import("./ventanas/mis-sorteos");
    lista().insertAdjacentHTML("afterbegin", '<article class="hist-card" id="de-hoy"></article>');
    CARA_DE_MIS_SORTEOS.ordenar(lista());
    expect(lista().firstElementChild?.id).toBe("de-hoy");
    lista().querySelector("[data-retomar]")?.setAttribute("data-por-hacer", "");
    CARA_DE_MIS_SORTEOS.ordenar(lista());
    expect(lista().firstElementChild?.querySelector("[data-retomar]")).not.toBeNull();
  });
  it("uno viejo a medias no le saca el botón principal a lo que se puede compartir, y si no hay otra cosa lo conserva", async () => {
    const dias = (n: number): number => Math.floor(Date.now() / 1000) - n * 86_400;
    await anotar({ fromChain: true, sealedAt: dias(40), round: 1, listHash: "cd".repeat(32), id: "8" }, ["names", "winners", "proof", "drawTx", "porGrabar"]);
    expect(principales()).toEqual(["Seguir desde acá"]);
    await anotar({ vistos: 3, sealedAt: dias(50) });
    expect(laPrincipal()).toBe("Compartir");
    expect(lista().querySelector("[data-retomar]:not([data-por-hacer])")).not.toBeNull();
  });
  it("con premios distintos, cada lugar de la lista va con lo suyo y en el orden del título", async () => {
    await deOtro({ sealedAt: Math.floor(Date.now() / 1000) - 3 * 86_400, count: 9, numWinners: 2, winnerIdx: [7, 0], prize: "1.er premio: Termo, 2.º premio: Bicicleta" });
    expect(lista().querySelector("h3")?.textContent).toBe("Bicicleta y Termo");
    expect(lista().textContent).toContain("ganaron nº 1 de la lista (Bicicleta), nº 8 de la lista (Termo)");
    // Con el mismo premio para todos alcanza con los números.
    await deOtro({ round: 2, sealedAt: Math.floor(Date.now() / 1000) - 3 * 86_400, winnerIdx: [7, 0, 4], prize: "Llavero" });
    expect(lista().textContent).toContain("ganaron nº 8, 1, 5 de la lista");
  });
  it("hace días: como siempre, con el lugar de la lista", async () => {
    await deOtro({ sealedAt: Math.floor(Date.now() / 1000) - 3 * 86_400 });
    expect(estado()).toBe("Sorteado");
    expect(lista().querySelector("[data-retomar]")).toBeNull();
  });
  it("sin sortear: ofrece seguir desde acá también con una cuenta de siempre", async () => {
    await anotar({ fromChain: true }, ["names", "winners", "proof", "drawTx", "porGrabar"]);
    expect(principales()).toEqual(["Seguir desde acá"]);
    expect(lista().textContent).not.toContain("La lista quedó en el equipo");
  });
});
