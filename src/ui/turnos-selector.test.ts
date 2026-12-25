// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * El modo se elige a la vista: tres pestañas arriba de la lista, con un ícono y una palabra (Premios, Turnos y Amigo
 * secreto). Lo que hace cada una lo dice su ayuda al pasar el mouse. Es una elección
 * previa: no compite con Pegar lista ni con Sellar la lista, y con la lista cerrada se queda quieta. Lo que se sella y
 * quién puede salir no cambian (eso lo cuidan `turnos.test.ts` y `src/modos/`).
 *
 * Varias participaciones por persona no es un modo aparte: vale en los dos (en un orden se lee Más de un turno) y está en
 * Más opciones.
 */

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const estilos = readFileSync(join(process.cwd(), "src", "ficha.css"), "utf8");
const nombres = (n: number): string => Array.from({ length: n }, (_, i) => `Participante ${i + 1}`).join("\n");
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const sorteo = (): HTMLButtonElement => $("btn-modo-sorteo") as HTMLButtonElement;
const turnos = (): HTMLButtonElement => $("btn-turnos") as HTMLButtonElement;
const titulo = (): string => document.querySelector("#sec-participants .head h2")?.textContent ?? "";
const ayuda = (): string => $("turnos-ayuda").textContent ?? "";
const pliegue = (): HTMLDetailsElement => $("mas-opciones") as HTMLDetailsElement;
const unMomento = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** Las claves que se ven en el selector, en el título del paso y en el pliegue según el modo. */
const CLAVES = ["modoRotulo", "modoSorteo", "modoTurnos", "amigoOption", "turnsHelp", "amigoHelp", "turnsTitulo", "masOpciones", "modoComoEs"] as const;
/** Las comillas angulares, el punto medio, la raya larga y la flecha no se escriben en ningún texto que se vea: se arman con su código. */
const PROHIBIDOS = new RegExp(`[;${String.fromCharCode(0xab, 0xbb, 0xb7, 0x2014, 0x2192)}]|rifa|loter[ií]a|raffle|ticket|boleto|apuesta|\\bbet\\b`, "i");
const JERGA = /\b(XLM|drand|hash|firma|token|transacci[oó]n|blockchain|Soroban|Stellar|modo)\b/i;

interface Modulos {
  participants: typeof import("./participants");
  turnos: typeof import("./turnos");
  i18n: typeof import("../i18n");
}

/** Arma la página como `main.ts`: la lista, los campos, el selector y el pliegue, con `n` personas en el cuadro. */
async function montar(n: number): Promise<Modulos> {
  vi.resetModules();
  sessionStorage.clear();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  const i18n = await import("../i18n");
  i18n.setLang("es");
  const participants = await import("./participants");
  const ganadores = await import("./ganadores");
  const t = await import("./turnos");
  const plegable = await import("./plegable");
  participants.bindParticipants();
  ganadores.montarGanadores();
  t.montarTurnos();
  plegable.initPlegables();
  const ta = $("ta") as HTMLTextAreaElement;
  ta.value = nombres(n);
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  return { participants, turnos: t, i18n };
}

beforeEach(() => {
  history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.unstubAllEnvs();
  history.replaceState(null, "", "/");
});

describe("el markup del selector", () => {
  const html = new DOMParser().parseFromString(pagina, "text/html");
  const opcion = html.getElementById("turnos-opcion") as HTMLElement;

  it("está fuera del pliegue, en la sección de la lista y antes de Pegar lista", () => {
    expect(opcion).not.toBeNull();
    expect(html.getElementById("mas-opciones")?.contains(opcion)).toBe(false);
    expect(html.getElementById("sec-participants")?.contains(opcion)).toBe(true);
    const pegar = html.getElementById("btn-pegar") as HTMLElement;
    expect(opcion.compareDocumentPosition(pegar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Y antes del botón de sellar: es una elección previa.
    const sellar = html.getElementById("btn-freeze") as HTMLElement;
    expect(opcion.compareDocumentPosition(sellar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("los botones van en un grupo con su nombre, con un ícono y una palabra cada uno, y Premios elegido de entrada", () => {
    const grupo = opcion.querySelector('[role="group"]') as HTMLElement;
    expect(grupo.getAttribute("data-i-aria")).toBe("modoRotulo");
    const botones = [...grupo.querySelectorAll("button")];
    expect(botones.map((b) => b.id)).toEqual(["btn-modo-sorteo", "btn-turnos"]);
    expect(html.getElementById("btn-modo-sorteo")?.getAttribute("aria-pressed")).toBe("true");
    expect(html.getElementById("btn-turnos")?.getAttribute("aria-pressed")).toBe("false");
    for (const b of botones) {
      expect(b.getAttribute("type"), b.id).toBe("button");
      expect(b.dataset.ico, b.id).toBeTruthy();
      // La palabra va en su parte, con su clave. El botón no lleva clave propia, que la pisaría, ni un subtítulo.
      expect(b.hasAttribute("data-i"), b.id).toBe(false);
      expect(b.querySelectorAll("[data-i]"), b.id).toHaveLength(1);
      expect(b.textContent?.trim().split(" "), b.id).toHaveLength(1);
    }
    // La ayuda del modo nace vacía y escondida: se dice al elegirlo.
    expect(html.getElementById("turnos-ayuda")?.hasAttribute("hidden")).toBe(true);
    expect(html.getElementById("turnos-ayuda")?.textContent).toBe("");
    // Nace escondido: sin la bandera ni el parámetro, la herramienta es la de siempre.
    expect(opcion.hasAttribute("hidden")).toBe(true);
  });

  it("el título del paso tiene su id para cambiar con el modo", () => {
    const span = html.querySelector("#sec-participants .head h2 > span") as HTMLElement;
    expect(span.id).toBe("p1-titulo");
    expect(span.getAttribute("data-i")).toBe("p1");
  });
});

describe("los textos del selector", () => {
  it("existen en español y en inglés, sin comillas angulares, punto y coma, rayas ni palabras de apuesta, y sin jerga", () => {
    for (const l of ["es", "en"] as const) {
      for (const k of CLAVES) {
        const v = T[l][k];
        expect(typeof v, `${l}.${k}`).toBe("string");
        expect(String(v), `${l}.${k}`).not.toMatch(PROHIBIDOS);
        expect(String(v), `${l}.${k}`).not.toMatch(JERGA);
      }
    }
  });

  it("una palabra por modo, y lo que hace en una línea corta", () => {
    expect([T.es.modoSorteo, T.es.modoTurnos, T.es.amigoOption]).toEqual(["Premios", "Turnos", "Amigo secreto"]);
    expect([T.en.modoSorteo, T.en.modoTurnos, T.en.amigoOption]).toEqual(["Prizes", "Turns", "Secret Santa"]);
    // La ayuda del orden dice que salen todos, no un ganador.
    expect(T.es.turnsHelp).toMatch(/Salen todos, en orden/);
    for (const l of ["es", "en"] as const) for (const k of ["turnsHelp", "amigoHelp"] as const) expect(String(T[l][k]).split(" ").length, `${l}.${k}`).toBeLessThanOrEqual(11);
  });
});

describe("elegir el modo con un toque", () => {
  it("con los modos a la vista, el selector se ve con Premios elegido", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    const { turnos: m } = await montar(8);
    expect($("turnos-opcion").hidden).toBe(false);
    expect(sorteo().getAttribute("aria-pressed")).toBe("true");
    expect(turnos().getAttribute("aria-pressed")).toBe("false");
    expect($("modo-botones").dataset.modo).toBe("sorteo");
    expect(m.modoTurnosActivo()).toBe(false);
    expect(titulo()).toBe("Participantes");
    expect(ayuda()).toBe("");
    expect($("turnos-ayuda").hidden).toBe(true);
  });

  it("con los tres botones, el grupo va en tres columnas desde que carga, con Premios elegido", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    await montar(8);
    const grupo = $("modo-botones");
    expect(grupo.querySelectorAll(".modo-op")).toHaveLength(3);
    expect(grupo.dataset.modo).toBe("sorteo");
    expect(grupo.classList.contains("con-amigo")).toBe(true);
  });

  it("cada modo lleva su propio ícono", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    await montar(8);
    const iconos = ["btn-modo-sorteo", "btn-turnos", "btn-amigo"].map((id) => $(id).dataset.ico);
    expect(iconos).toEqual(["regalo", "turnos", "amigo"]);
  });

  it("con los tres botones, elegir Orden de turnos deja el grupo en tres columnas", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    await montar(8);
    turnos().click();
    expect($("modo-botones").dataset.modo).toBe("turnos");
    expect($("modo-botones").classList.contains("con-amigo")).toBe(true);
  });

  it("tocar Orden de turnos lo elige: cambian el título del paso, el resumen y la tecla, y Más opciones no se abre", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    const { turnos: m } = await montar(8);
    turnos().click();
    await unMomento();
    expect(m.modoTurnosActivo()).toBe(true);
    expect(turnos().getAttribute("aria-pressed")).toBe("true");
    expect(sorteo().getAttribute("aria-pressed")).toBe("false");
    expect($("modo-botones").dataset.modo).toBe("turnos");
    expect(titulo()).toBe("Quiénes tienen turno");
    expect($("sellar-resumen").textContent).toBe("8 personas, turnos del 1 al 8. Al sellar, la lista queda cerrada.");
    expect(pliegue().open).toBe(false);
    expect(pliegue().querySelector("summary")?.textContent).toBe("Opciones");
    // Cuántos ganan no va: salen todos. La tecla es la misma acción y dice qué se sella: los turnos.
    expect($("ganadores-control").style.display).toBe("none");
    expect($("btn-freeze").textContent).toBe("Sellar los 8 turnos");
  });

  it("tocar otra vez Orden de turnos no lo apaga, y Sortear premios vuelve al sorteo común", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    const { turnos: m } = await montar(8);
    turnos().click();
    turnos().click();
    expect(m.modoTurnosActivo()).toBe(true);
    sorteo().click();
    await unMomento();
    expect(m.modoTurnosActivo()).toBe(false);
    expect(sorteo().getAttribute("aria-pressed")).toBe("true");
    expect(turnos().getAttribute("aria-pressed")).toBe("false");
    expect($("modo-botones").dataset.modo).toBe("sorteo");
    expect(titulo()).toBe("Participantes");
    expect(ayuda()).toBe("");
    expect($("ganadores-control").style.display).toBe("");
    expect(($("nw") as HTMLInputElement).value).toBe("1");
    expect($("sellar-resumen").textContent).toContain("8 personas, 1 ganador");
    // Tocar el que ya está elegido no hace nada.
    sorteo().click();
    expect(m.modoTurnosActivo()).toBe(false);
  });

  it("lo que hace cada modo lo dice la ayuda de su pestaña y, con el dedo, un botón con ícono al elegirlo: en la pantalla no queda escrito", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    const { i18n } = await montar(0);
    expect(turnos().title).toBe("Salen todos, en orden.");
    expect($("btn-amigo").title).toBe("Cada quien le regala a otra persona. Vos ves el reparto.");
    const boton = (): HTMLButtonElement => $("btn-modo-ayuda") as HTMLButtonElement;
    // Con Premios no hay nada que explicar: ni el botón.
    expect(boton().closest("[hidden]")).not.toBeNull();
    turnos().click();
    expect(ayuda()).toBe("Salen todos, en orden.");
    // En una pantalla táctil no hay mouse: el botón la despliega y la vuelve a plegar.
    expect(boton().closest("[hidden]")).toBeNull();
    expect(boton().dataset.ico).toBeTruthy();
    expect(boton().textContent?.trim()).toBe(T.es.modoComoEs);
    expect(boton().getAttribute("aria-controls")).toBe("turnos-ayuda");
    expect(boton().getAttribute("aria-expanded")).toBe("false");
    expect($("turnos-ayuda").hidden).toBe(true);
    boton().click();
    expect(boton().getAttribute("aria-expanded")).toBe("true");
    expect($("turnos-ayuda").hidden).toBe(false);
    expect($("turnos-ayuda").classList.contains("sr-only")).toBe(false);
    expect($("turnos-ayuda").closest("[hidden]")).toBeNull();
    boton().click();
    expect($("turnos-ayuda").hidden).toBe(true);
    // Al elegir otro modo arranca plegada.
    boton().click();
    i18n.setLang("en");
    expect(ayuda()).toBe("Everyone is drawn, in order.");
    expect($("btn-amigo").title).toBe(String(T.en.amigoHelp));
    i18n.setLang("es");
    $("btn-amigo").click();
    expect(ayuda()).toBe("Cada quien le regala a otra persona. Vos ves el reparto.");
    expect(boton().getAttribute("aria-expanded")).toBe("false");
    expect($("turnos-ayuda").hidden).toBe(true);
    // En Premios no hay nada que explicar.
    sorteo().click();
    expect($("turnos-ayuda").hidden).toBe(true);
    expect(boton().closest("[hidden]")).not.toBeNull();
  });

  it("cada pestaña se describe con su propia ayuda: ninguna apunta a la del modo elegido, que con Premios queda vacía", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    await montar(0);
    for (const b of document.querySelectorAll<HTMLButtonElement>(".modo-op")) expect(b.hasAttribute("aria-describedby"), b.id).toBe(false);
    turnos().click();
    for (const b of document.querySelectorAll<HTMLButtonElement>(".modo-op")) expect(b.hasAttribute("aria-describedby"), b.id).toBe(false);
  });

  it("en el sorteo común, más de un ganador no abre el pliegue: la cantidad ya está a la vista", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    await montar(8);
    const nw = $("nw") as HTMLInputElement;
    nw.value = "3";
    nw.dispatchEvent(new Event("change", { bubbles: true }));
    expect(pliegue().open).toBe(false);
  });

  it("con ?modo=turnos abre con el orden elegido en el selector y el pliegue cerrado", async () => {
    history.replaceState(null, "", "/?modo=turnos");
    const { turnos: m } = await montar(12);
    m.abrirConElModoPedido();
    await unMomento();
    expect(turnos().getAttribute("aria-pressed")).toBe("true");
    expect(sorteo().getAttribute("aria-pressed")).toBe("false");
    expect(titulo()).toBe("Quiénes tienen turno");
    expect(pliegue().open).toBe(false);
  });
});

describe("con ?modo=amigo, el botón de la guía de Amigo secreto", () => {
  it("abre con Amigo secreto elegido, y la lista que ya estaba sigue", async () => {
    history.replaceState(null, "", "/?modo=amigo&lang=es#sortear");
    const { turnos: m } = await montar(5);
    m.abrirConElModoPedido();
    await unMomento();
    expect(m.modoAmigoActivo()).toBe(true);
    expect([$("btn-amigo"), turnos(), sorteo()].map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    expect(($("prize") as HTMLInputElement).value).toBe("Amigo secreto");
    expect(($("ta") as HTMLTextAreaElement).value.trim().split("\n")).toHaveLength(5);
  });

  it.each([["Premios", "btn-modo-sorteo", "sorteo"], ["Turnos", "btn-turnos", "turnos"]])("quien después toca %s se queda con eso al recargar: la dirección ya no pide el otro", async (_n, id, queda) => {
    history.replaceState(null, "", "/?modo=amigo&lang=es#sortear");
    const { turnos: m } = await montar(5);
    m.abrirConElModoPedido();
    $(id).click();
    expect(location.search + location.hash).toBe("?lang=es#sortear");
    m.abrirConElModoPedido();
    expect($("modo-botones").dataset.modo).toBe(queda);
  });

  it.each([["turnos", "btn-modo-sorteo"], ["amigo", "btn-turnos"]])("quien llegó con ?modo=%s sin # y elige otro sigue en la herramienta al recargar: la dirección lo dice", async (modo, id) => {
    history.replaceState(null, "", `/?modo=${modo}&lang=es`);
    const { turnos: m } = await montar(5);
    document.body.dataset.vista = "app";
    m.abrirConElModoPedido();
    $(id).click();
    expect(location.search + location.hash).toBe("?lang=es#sortear");
  });

  it.each([["Premios", "btn-modo-sorteo"], ["Amigo secreto", "btn-amigo"]])("con el enlace del grupo, sin # al final, después de tocar %s recargar sigue en la herramienta", async (_n, id) => {
    history.replaceState({ momento: "mesa" }, "", "/?modo=turnos");
    const { turnos: m } = await montar(5);
    document.body.dataset.vista = "app";
    m.abrirConElModoPedido();
    $(id).click();
    expect(location.search + location.hash).toBe("#sortear");
    // El momento de la herramienta y de dónde se vino están en el historial: siguen ahí.
    expect(history.state).toEqual({ momento: "mesa" });
  });

  it("y quien llega con ?modo=turnos y toca Amigo secreto, también", async () => {
    history.replaceState(null, "", "/?modo=turnos#sortear");
    const { turnos: m } = await montar(5);
    m.abrirConElModoPedido();
    $("btn-amigo").click();
    expect(location.search + location.hash).toBe("#sortear");
    m.abrirConElModoPedido();
    expect($("modo-botones").dataset.modo).toBe("amigo");
  });
});

describe("con la lista cerrada el modo ya no se cambia", () => {
  it("los dos botones se apagan, el selector se queda donde está y el modo no cambia", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    const { participants, turnos: m } = await montar(8);
    turnos().click();
    participants.cerrarLista(true);
    expect(sorteo().disabled).toBe(true);
    expect(turnos().disabled).toBe(true);
    expect($("turnos-opcion").hidden).toBe(false);
    sorteo().click();
    expect(m.modoTurnosActivo()).toBe(true);
    expect(turnos().getAttribute("aria-pressed")).toBe("true");
    participants.cerrarLista(false);
    expect(sorteo().disabled).toBe(false);
    expect(turnos().disabled).toBe(false);
  });
});

describe("el idioma", () => {
  it("al cambiar de idioma se traducen el nombre del grupo, las opciones y el título", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    const { i18n } = await montar(8);
    turnos().click();
    i18n.setLang("en");
    expect($("modo-botones").getAttribute("aria-label")).toBe(String(T.en.modoRotulo));
    expect(sorteo().querySelector(".modo-tit")?.textContent).toBe("Prizes");
    expect(turnos().querySelector(".modo-tit")?.textContent).toBe("Turns");
    expect(titulo()).toBe(String(T.en.turnsTitulo));
    i18n.setLang("es");
    expect(titulo()).toBe("Quiénes tienen turno");
  });
});

describe("los estilos del selector", () => {
  it("blancos de toque de 48 px o más, también en los celulares más angostos", () => {
    const altos = [...estilos.matchAll(/\.modo-op \{[^}]*?min-height:\s*(\d+)px/g)].map((m) => Number(m[1]));
    expect(altos.length).toBeGreaterThan(0);
    for (const alto of altos) expect(alto).toBeGreaterThanOrEqual(48);
  });

  it("la pestaña elegida se marca con tinta y con la hoja detrás, sin ningún color propio", () => {
    const elegida = /\.modo-op\[aria-pressed="true"\] \{([^}]*)\}/.exec(estilos)?.[1] ?? "";
    expect(elegida).toContain("background: var(--card)");
    expect(elegida).toContain("color: var(--ink)");
  });
});
