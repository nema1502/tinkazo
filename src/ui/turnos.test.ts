// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * Orden de turnos en la herramienta (`turnos.ts`), con el markup de verdad de `index.html` y el resto de la lista
 * (`participants.ts`): la cantidad que sigue a la lista, el tope de la red, el borrador y, sobre todo, que sin la
 * bandera y sin el parámetro la herramienta de siempre no cambia en nada.
 */

const h = vi.hoisted(() => ({ tope: 300 }));
vi.mock("../stellar/config", async (orig) => ({ ...(await orig<typeof import("../stellar/config")>()), topeDeGanadores: () => h.tope }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const nombres = (n: number): string => Array.from({ length: n }, (_, i) => `Participante ${i + 1}`).join("\n");

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const campo = (): HTMLInputElement => $("nw") as HTMLInputElement;
const premio = (): HTMLInputElement => $("prize") as HTMLInputElement;
const sellar = (): HTMLButtonElement => $("btn-freeze") as HTMLButtonElement;
const opcion = (): HTMLElement => $("turnos-opcion");
const boton = (): HTMLButtonElement => $("btn-turnos") as HTMLButtonElement;
const amigoBtn = (): HTMLButtonElement | null => document.getElementById("btn-amigo") as HTMLButtonElement | null;
const nota = (): HTMLElement => $("turnos-nota");
const rotulo = (selector: string): string => document.querySelector(selector)?.textContent ?? "";
const BORRADOR = "tinkazo.borrador";
/** El punto medio (U+00B7) no se escribe en ningún texto que se vea: se arma con su código para no dejarlo en el archivo. */
const PUNTO_MEDIO = String.fromCharCode(0xb7);

interface Modulos {
  participants: typeof import("./participants");
  turnos: typeof import("./turnos");
  ganadores: typeof import("./ganadores");
}

/** Arma la página como `main.ts`: la lista, los campos y la opción, con `n` personas en el cuadro. */
async function montar(n: number, tope = 300): Promise<Modulos> {
  vi.resetModules();
  h.tope = tope;
  sessionStorage.clear();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  const participants = await import("./participants");
  const ganadores = await import("./ganadores");
  const turnos = await import("./turnos");
  participants.bindParticipants();
  ganadores.montarGanadores();
  turnos.montarTurnos();
  poner(n);
  return { participants, turnos, ganadores };
}

/** Pone `n` personas en el cuadro, como si se pegaran. */
function poner(n: number): void {
  const ta = $("ta") as HTMLTextAreaElement;
  ta.value = nombres(n);
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}

const escribirPremio = (texto: string): void => {
  premio().value = texto;
  premio().dispatchEvent(new Event("input", { bubbles: true }));
  premio().dispatchEvent(new Event("change", { bubbles: true }));
};

beforeEach(() => {
  history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.unstubAllEnvs();
  history.replaceState(null, "", "/");
});

describe("el markup de la opción", () => {
  it("nace escondida, apagada y con los textos en español y en inglés", () => {
    const html = new DOMParser().parseFromString(pagina, "text/html");
    expect(html.getElementById("turnos-opcion")?.hasAttribute("hidden")).toBe(true);
    expect(html.getElementById("btn-turnos")?.getAttribute("aria-pressed")).toBe("false");
    for (const clave of ["turnsOption", "modoTurnos", "turnsHelp", "turnsPrizeLabel", "turnsPrize", "turnsLimit"]) {
      for (const l of ["es", "en"] as const) expect(typeof T[l][clave], `${l}.${clave}`).toBe("string");
    }
    expect(T.es.turnsLimit).toContain("{n}");
    expect(T.en.turnsLimit).toContain("{n}");
  });

  it("la pestaña dice Turnos, y la ayuda que salen todos en orden", () => {
    expect(T.es.modoTurnos).toBe("Turnos");
    expect(T.en.modoTurnos).toBe("Turns");
    // El nombre entero es el título de lo que se comparte.
    expect(T.es.turnsOption).toBe("Orden de turnos");
    expect(T.en.turnsOption).toBe("Turn order");
    expect(T.es.turnsHelp).toBe("Salen todos, en orden.");
    expect(T.en.turnsHelp).toBe("Everyone is drawn, in order.");
    expect(T.es.turnsPrize).toBe("Turnos");
    expect(T.en.turnsPrize).toBe("Turns");
  });

  it("ningún texto del modo usa las palabras de ganar, en ninguno de los dos idiomas", () => {
    const prohibidas = /ganador|ganan?\b|gané|premio|pozo|suerte|aportes|winner|\bwins?\b|prize|\bpot\b|luck|rifa|lotería|raffle|lottery/i;
    for (const k of Object.keys(T.es).filter((c) => c.startsWith("turns"))) {
      for (const l of ["es", "en"] as const) {
        const v = T[l][k];
        expect(typeof v === "string" ? v : "", `${l}.${k}`).not.toMatch(prohibidas);
        expect(typeof v === "string" ? v : "", `${l}.${k}`).not.toContain(PUNTO_MEDIO);
      }
    }
  });
});

describe("con la bandera apagada a propósito (VITE_MODOS=0) la herramienta es la de siempre", () => {
  it("la opción sigue escondida y nada del campo ni de los rótulos cambia", async () => {
    vi.stubEnv("VITE_MODOS", "0");
    await montar(12);
    expect(opcion().hidden).toBe(true);
    expect(campo().disabled).toBe(false);
    expect(campo().value).toBe("1");
    expect(rotulo('label[for="nw"]')).toBe("Gana");
    expect(rotulo("#prize-etiqueta")).toBe("¿Qué se sortea?");
    expect($("prize-chips").style.display).toBe("");
    expect($("ganadores-control").style.display).toBe("");
    expect(premio().value).toBe("");
  });

  it("la cantidad no sigue a la lista, y una lista más larga que el tope de la red sigue pudiéndose sellar", async () => {
    const { turnos } = await montar(40, 32);
    expect(campo().value).toBe("1");
    expect(sellar().disabled).toBe(false);
    expect(turnos.ordenNoCabe(40)).toBe(false);
    expect(nota().hidden).toBe(true);
    poner(3);
    expect(campo().value).toBe("1");
  });

  it("la dirección sin ?modo no prende nada con la bandera apagada", async () => {
    vi.stubEnv("VITE_MODOS", "0");
    const { turnos } = await montar(5);
    turnos.abrirConElModoPedido();
    expect(turnos.modoTurnosActivo()).toBe(false);
    expect(campo().disabled).toBe(false);
  });

  it("el borrador es el de siempre, sin el campo del modo, con la bandera apagada", async () => {
    vi.stubEnv("VITE_MODOS", "0");
    const { participants } = await montar(6);
    participants.guardarBorrador();
    const guardado = JSON.parse(sessionStorage.getItem(BORRADOR) as string) as Record<string, unknown>;
    expect(Object.keys(guardado).sort()).toEqual(["nw", "premio", "texto"]);
  });
});

describe("a la vista", () => {
  it("con la bandera VITE_MODOS=1 la opción se ve, pero no está elegida", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    const { turnos } = await montar(5);
    expect(opcion().hidden).toBe(false);
    expect(boton().getAttribute("aria-pressed")).toBe("false");
    expect(turnos.modoTurnosActivo()).toBe(false);
    expect(campo().disabled).toBe(false);
  });

  it("con ?modo=turnos la opción se ve y la herramienta abre con ella elegida", async () => {
    history.replaceState(null, "", "/?modo=turnos");
    const { turnos } = await montar(12);
    expect(opcion().hidden).toBe(false);
    turnos.abrirConElModoPedido();
    expect(turnos.modoTurnosActivo()).toBe(true);
    expect(boton().getAttribute("aria-pressed")).toBe("true");
    expect(campo().value).toBe("12");
    expect(campo().disabled).toBe(true);
    expect(premio().value).toBe("Turnos");
    // La opción está a la vista, arriba de la lista: el pliegue no se abre para mostrarla.
    expect(($("mas-opciones") as HTMLDetailsElement).open).toBe(false);
  });

  it("con ?modo=varias la opción se ve pero no se prende: esa es de otra tarea", async () => {
    history.replaceState(null, "", "/?modo=varias");
    const { turnos } = await montar(12);
    expect(opcion().hidden).toBe(false);
    turnos.abrirConElModoPedido();
    expect(turnos.modoTurnosActivo()).toBe(false);
  });
});

describe("prendido: la cantidad sigue a la lista", () => {
  const prender = async (n: number, tope = 300): Promise<Modulos> => {
    history.replaceState(null, "", "/?modo=turnos");
    const m = await montar(n, tope);
    boton().click();
    return m;
  };

  it("al tocar la opción: la cantidad es la de la lista, el campo y los atajos se bloquean, el nombre queda en Turnos", async () => {
    await prender(12);
    expect(boton().getAttribute("aria-pressed")).toBe("true");
    expect(campo().value).toBe("12");
    expect(campo().disabled).toBe(true);
    for (const b of document.querySelectorAll<HTMLButtonElement>("#nw-atajos button")) expect(b.disabled).toBe(true);
    expect($("ganadores-control").style.display).toBe("none");
    expect($("prize-chips").style.display).toBe("none");
    expect(premio().value).toBe("Turnos");
    // El nombre se puede editar: no se bloquea.
    expect(premio().disabled).toBe(false);
  });

  it("los rótulos hablan de turnos y no de ganar ni de premio", async () => {
    await prender(12);
    expect($("ganadores-control").style.display).toBe("none");
    expect(rotulo("#prize-etiqueta")).toBe("Nombre de los turnos");
  });

  it("si la lista cambia, los turnos son la nueva cantidad", async () => {
    await prender(12);
    poner(15);
    expect(campo().value).toBe("15");
    poner(3);
    expect(campo().value).toBe("3");
    poner(2);
    expect(campo().value).toBe("2");
    poner(300);
    expect(campo().value).toBe("300");
  });

  it("con la lista vacía o de una persona la cantidad queda en 1 y no se puede sellar", async () => {
    await prender(0);
    expect(campo().value).toBe("1");
    expect(sellar().disabled).toBe(true);
    poner(1);
    expect(campo().value).toBe("1");
    expect(sellar().disabled).toBe(true);
    poner(2);
    expect(campo().value).toBe("2");
    expect(sellar().disabled).toBe(false);
  });

  it("el resumen de antes de sellar sigue a la lista", async () => {
    await prender(12);
    // Dice los turnos, no cuántos ganan.
    expect($("sellar-resumen").textContent).toBe("12 personas, turnos del 1 al 12. Al sellar, la lista queda cerrada.");
    poner(4);
    expect($("sellar-resumen").textContent).toBe("4 personas, turnos del 1 al 4. Al sellar, la lista queda cerrada.");
    // Si el nombre ya no empieza con Turnos, el resumen vuelve a ser el de siempre.
    premio().value = "Termo";
    premio().dispatchEvent(new Event("input", { bubbles: true }));
    expect($("sellar-resumen").textContent).toContain("4 personas, 4 ganadores, Termo");
  });

  it("apagarlo devuelve el campo y el nombre a lo que tenían", async () => {
    history.replaceState(null, "", "/?modo=turnos");
    const { turnos, ganadores } = await montar(12);
    ganadores.ponerGanadores(3);
    escribirPremio("Termo");
    turnos.ponerModoTurnos(true);
    expect(premio().value).toBe("Turnos");
    turnos.ponerModoTurnos(false);
    expect(campo().value).toBe("3");
    expect(campo().disabled).toBe(false);
    expect(premio().value).toBe("Termo");
    expect(rotulo('label[for="nw"]')).toBe("Ganan");
    expect($("ganadores-control").style.display).toBe("");
    expect($("prize-chips").style.display).toBe("");
  });

  it("el campo queda bloqueado aunque la lista se cierre y se vuelva a abrir; la opción se bloquea con la lista", async () => {
    const { participants } = await prender(12);
    participants.cerrarLista(true);
    expect(boton().disabled).toBe(true);
    expect(campo().disabled).toBe(true);
    participants.cerrarLista(false);
    expect(boton().disabled).toBe(false);
    expect(campo().disabled).toBe(true);
  });

  it("con la lista cerrada la cantidad ya no sigue a la lista: lo sellado no se reescribe", async () => {
    const { participants, ganadores } = await prender(12);
    participants.cerrarLista(true);
    // Lo que deja un sello retomado: la cantidad sellada, con la lista ya cerrada y la lista que se vuelve a pintar.
    ganadores.ponerGanadores(1);
    participants.renderNames();
    expect(campo().value).toBe("1");
    // Al abrir la lista otra vez, vuelve a seguirla.
    participants.cerrarLista(false);
    expect(campo().value).toBe("12");
  });
});

describe("el nombre de los turnos", () => {
  it("lo que escribe la persona queda si empieza con Turnos o Turns; si no, la palabra va por delante", async () => {
    history.replaceState(null, "", "/?modo=turnos");
    await montar(5);
    boton().click();
    escribirPremio("Turnos de limpieza");
    expect(premio().value).toBe("Turnos de limpieza");
    escribirPremio("turns for the lab");
    expect(premio().value).toBe("turns for the lab");
    escribirPremio("Orden de noviembre");
    expect(premio().value).toBe("Turnos: Orden de noviembre");
    escribirPremio("");
    expect(premio().value).toBe("Turnos");
    escribirPremio("Turnstile");
    expect(premio().value).toBe("Turnos: Turnstile");
  });

  it("antes de sellar se ajusta aunque no haya salido del cuadro, y fuera del modo no toca nada", async () => {
    history.replaceState(null, "", "/?modo=turnos");
    const { turnos } = await montar(5);
    expect(turnos.ajustarPremioDeTurnos()).toBe("");
    escribirPremio("  Termo  ");
    expect(turnos.ajustarPremioDeTurnos()).toBe("Termo");
    expect(premio().value).toBe("  Termo  ");
    boton().click();
    premio().value = "Orden de turnos del grupo";
    expect(turnos.ajustarPremioDeTurnos()).toBe("Turnos: Orden de turnos del grupo");
    expect(premio().value).toBe("Turnos: Orden de turnos del grupo");
    // Sesenta letras que pesan tres bytes no entran en el sello, y la red lo rechazaba.
    premio().value = `Turnos: ${"獎".repeat(52)}`;
    expect(turnos.ajustarPremioDeTurnos()).toBe("Turnos…");
    premio().value = `Turnos ${"🎁".repeat(45)} 1 Bs`;
    expect(turnos.ajustarPremioDeTurnos()).toBe("Turnos");
  });

  it("al cambiar de idioma, el nombre por defecto se traduce y uno escrito no se toca", async () => {
    history.replaceState(null, "", "/?modo=turnos");
    const { turnos } = await montar(5);
    const { setLang } = await import("../i18n");
    turnos.ponerModoTurnos(true);
    setLang("en");
    expect(premio().value).toBe("Turns");
    expect(rotulo("#prize-etiqueta")).toBe("Name of the turns");
    escribirPremio("Turnos de limpieza");
    setLang("es");
    expect(premio().value).toBe("Turnos de limpieza");
    expect(rotulo("#prize-etiqueta")).toBe("Nombre de los turnos");
  });
});

describe("el tope de la red: un orden incompleto no se sella", () => {
  const prender = async (n: number, tope: number): Promise<Modulos> => {
    history.replaceState(null, "", "/?modo=turnos");
    const m = await montar(n, tope);
    boton().click();
    return m;
  };

  it("en testnet (32): 40 personas, no se puede sellar y se dice llano", async () => {
    const { turnos } = await prender(40, 32);
    expect(turnos.ordenNoCabe()).toBe(true);
    expect(sellar().disabled).toBe(true);
    expect(nota().hidden).toBe(false);
    expect(nota().textContent).toBe("El orden llega hasta 32 turnos en este modo. Achicá la lista para poder sellar.");
    // Los turnos son los de la lista entera: no se recorta a 32 haciéndolo pasar por un orden.
    expect(campo().value).toBe("40");
  });

  it("con la lista que no entra, el resumen de antes de sellar no promete el sello", async () => {
    await prender(40, 32);
    // Sin la promesa del sello, y con el motivo a la vista junto al botón (el mismo de la nota del pliegue).
    expect($("sellar-resumen").textContent).toBe("40 personas, turnos del 1 al 40. El orden llega hasta 32 turnos en este modo. Achicá la lista para poder sellar.");
    expect($("sellar-resumen").textContent).not.toContain("Al sellar");
    // Con una lista que sí entra, la promesa del sello vuelve.
    poner(20);
    expect($("sellar-resumen").textContent).toBe("20 personas, turnos del 1 al 20. Al sellar, la lista queda cerrada.");
  });

  it("el aviso habla de turnos, no de personas: 20 personas con 2 turnos cada una son 40 turnos y no entran", async () => {
    expect(T.es.turnsLimit).toContain("turnos");
    expect(T.es.turnsLimit).not.toContain("personas");
    expect(T.en.turnsLimit).toContain("turns");
    expect(T.en.turnsLimit).not.toContain("people");
    expect(T.es.turnsLimit).toContain("Achicá la lista");
    expect(T.en.turnsLimit).toContain("Shorten the list");
    expect(T.es.turnsLimit).not.toMatch(/red/i);
    expect(T.en.turnsLimit).not.toMatch(/network/i);
    await prender(2, 32);
    const ta = $("ta") as HTMLTextAreaElement;
    ta.value = Array.from({ length: 20 }, (_, i) => [`Persona ${i + 1} (1/2)`, `Persona ${i + 1} (2/2)`]).flat().join("\n");
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    expect(sellar().disabled).toBe(true);
    expect(nota().hidden).toBe(false);
    expect(nota().textContent).toBe("El orden llega hasta 32 turnos en este modo. Achicá la lista para poder sellar.");
    expect($("sellar-resumen").textContent).toContain("20 personas, 40 turnos");
  });

  it("más de 300 líneas: el resumen no habla de ganadores ni promete el sello, y sellar sigue apagado", async () => {
    for (const lineas of [301, 320]) {
      await prender(lineas, 300);
      const resumen = $("sellar-resumen").textContent ?? "";
      expect(resumen, `${lineas}`).toBe(`${lineas} personas, turnos del 1 al ${lineas}. El orden llega hasta 300 turnos en este modo. Achicá la lista para poder sellar.`);
      expect(resumen, `${lineas}`).not.toMatch(/ganador|Al sellar/);
      expect(sellar().disabled, `${lineas}`).toBe(true);
    }
  });

  it("justo por encima del tope de una red chica, lo mismo", async () => {
    await prender(33, 32);
    expect($("sellar-resumen").textContent).toBe("33 personas, turnos del 1 al 33. El orden llega hasta 32 turnos en este modo. Achicá la lista para poder sellar.");
    expect(sellar().disabled).toBe(true);
  });

  it("con 32 entra, con 33 no; al volver a una lista que entra, la nota se va y se puede sellar", async () => {
    const { turnos } = await prender(32, 32);
    expect(turnos.ordenNoCabe()).toBe(false);
    expect(sellar().disabled).toBe(false);
    // Mientras la lista entra no hay nada que avisar.
    expect(nota().hidden).toBe(true);
    poner(33);
    expect(turnos.ordenNoCabe()).toBe(true);
    expect(sellar().disabled).toBe(true);
    expect(nota().hidden).toBe(false);
    expect(nota().textContent).toContain("hasta 32 turnos");
    poner(20);
    expect(sellar().disabled).toBe(false);
    // Resuelto, el aviso se va.
    expect(nota().hidden).toBe(true);
    expect(nota().textContent).toBe("");
  });

  it("apagar el modo con una lista que no entra deja sellar como siempre", async () => {
    const { turnos } = await prender(40, 32);
    expect(sellar().disabled).toBe(true);
    turnos.ponerModoTurnos(false);
    expect(sellar().disabled).toBe(false);
    expect(nota().hidden).toBe(true);
  });

  it("el aviso se vuelve a escribir en inglés", async () => {
    await prender(40, 32);
    const { setLang } = await import("../i18n");
    setLang("en");
    expect(nota().textContent).toBe("The order goes up to 32 turns in this mode. Shorten the list to seal it.");
  });

  it("con el contrato de 300 una lista de 300 entra", async () => {
    const { turnos } = await prender(300, 300);
    expect(turnos.ordenNoCabe()).toBe(false);
    expect(sellar().disabled).toBe(false);
    expect(campo().value).toBe("300");
  });
});

describe("el tope de la red no se adelanta", () => {
  const prender = async (n: number, tope = 300): Promise<Modulos> => {
    history.replaceState(null, "", "/?modo=turnos");
    const m = await montar(n, tope);
    boton().click();
    return m;
  };

  it("al elegir Turnos o Amigo secreto con una lista que entra, no se dice nada", async () => {
    const { turnos } = await prender(12, 300);
    expect(nota().hidden).toBe(true);
    expect(nota().textContent).toBe("");
    turnos.ponerModoAmigo(true);
    expect(nota().hidden).toBe(true);
  });

  it("cuando la lista lo pasa, la cifra es la de la red de ahora, en los dos idiomas", async () => {
    await prender(40, 32);
    expect(nota().hidden).toBe(false);
    expect(nota().textContent).toBe(String(T.es.turnsLimit).replace("{n}", "32"));
    const { setLang } = await import("../i18n");
    setLang("en");
    expect(nota().textContent).toBe(String(T.en.turnsLimit).replace("{n}", "32"));
    setLang("es");
  });
});

describe("el borrador guarda el modo", () => {
  it("lo guarda junto con la cantidad y lo repone en otra carga, aunque la dirección ya no traiga ?modo", async () => {
    history.replaceState(null, "", "/?modo=turnos");
    const { participants, turnos } = await montar(12);
    turnos.ponerModoTurnos(true);
    escribirPremio("Turnos de limpieza");
    participants.guardarBorrador();
    const guardado = sessionStorage.getItem(BORRADOR) as string;
    expect(JSON.parse(guardado)).toMatchObject({ nw: 12, premio: "Turnos de limpieza", modo: "turnos" });

    // Volver de entrar con Google: la dirección es "/" y la página nace con el cuadro vacío.
    history.replaceState(null, "", "/");
    const otra = await montar(0);
    sessionStorage.setItem(BORRADOR, guardado);
    otra.participants.reponerBorrador();
    expect(otra.turnos.modoTurnosActivo()).toBe(true);
    expect(opcion().hidden).toBe(false);
    expect(campo().value).toBe("12");
    expect(campo().disabled).toBe(true);
    expect(premio().value).toBe("Turnos de limpieza");
    expect(boton().getAttribute("aria-pressed")).toBe("true");
  });

  it("volver a Sortear premios después de reponer un orden deja un ganador, no a todos", async () => {
    history.replaceState(null, "", "/?modo=turnos");
    const { participants, turnos } = await montar(8);
    turnos.ponerModoTurnos(true);
    participants.guardarBorrador();
    const guardado = sessionStorage.getItem(BORRADOR) as string;
    expect(JSON.parse(guardado)).toMatchObject({ nw: 8, modo: "turnos" });

    // Recargar: la página nace con el cuadro vacío y repone el orden.
    history.replaceState(null, "", "/");
    const otra = await montar(0);
    sessionStorage.setItem(BORRADOR, guardado);
    otra.participants.reponerBorrador();
    expect(otra.turnos.modoTurnosActivo()).toBe(true);
    expect(campo().value).toBe("8");
    expect(premio().value).toBe("Turnos");

    // Y después se elige Sortear premios: vuelve a un ganador, como al elegir el orden sin recargar.
    otra.turnos.ponerModoTurnos(false);
    expect(campo().value).toBe("1");
    expect(premio().value).toBe("");
    expect($("sellar-resumen").textContent).toContain("8 personas, 1 ganador");
  });

  it("un borrador de turnos con un nombre propio lo conserva al volver a Sortear premios", async () => {
    const q = await montar(0);
    sessionStorage.setItem(BORRADOR, JSON.stringify({ texto: nombres(6), premio: "Turnos de limpieza", nw: 6, modo: "turnos" }));
    q.participants.reponerBorrador();
    expect(q.turnos.modoTurnosActivo()).toBe(true);
    expect(campo().value).toBe("6");
    expect(premio().value).toBe("Turnos de limpieza");
    q.turnos.ponerModoTurnos(false);
    expect(campo().value).toBe("1");
    expect(premio().value).toBe("Turnos de limpieza");
  });

  it("un borrador sin modo no prende nada", async () => {
    const q = await montar(0);
    sessionStorage.setItem(BORRADOR, JSON.stringify({ texto: nombres(8), premio: "", nw: 2 }));
    q.participants.reponerBorrador();
    expect(q.turnos.modoTurnosActivo()).toBe(false);
    expect(campo().value).toBe("2");
    expect(campo().disabled).toBe(false);
  });

  it("al prender el modo se guarda el borrador enseguida", async () => {
    vi.useFakeTimers();
    try {
      history.replaceState(null, "", "/?modo=turnos");
      await montar(7);
      boton().click();
      vi.advanceTimersByTime(500);
      expect(JSON.parse(sessionStorage.getItem(BORRADOR) as string)).toMatchObject({ nw: 7, modo: "turnos" });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("el botón de Amigo secreto en el selector (S2)", () => {
  const prenderAmigo = async (n: number, tope = 300): Promise<Modulos> => {
    vi.stubEnv("VITE_MODOS", "1");
    const m = await montar(n, tope);
    amigoBtn()?.click();
    return m;
  };

  it("montarTurnos arma un tercer botón en el selector, con su texto y subtítulo en los dos idiomas", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    await montar(5);
    const b = amigoBtn();
    expect(b).toBeTruthy();
    expect(b?.closest("#modo-botones")).not.toBeNull();
    expect(b?.querySelector(".modo-tit")?.textContent).toBe("Amigo secreto");
    expect(b?.getAttribute("aria-pressed")).toBe("false");
    const { setLang } = await import("../i18n");
    setLang("en");
    expect(b?.querySelector(".modo-tit")?.textContent).toBe("Secret Santa");
    setLang("es");
  });

  it("sin la bandera el botón no está y la herramienta es la de siempre", async () => {
    // Desde #157 la bandera viene prendida por defecto: para vivir "sin la bandera" hay que apagarla a propósito.
    vi.stubEnv("VITE_MODOS", "0");
    await montar(5);
    expect(amigoBtn()).toBeNull();
  });

  it("al tocarlo la cantidad sigue a la lista, el campo se bloquea y el nombre queda en Amigo secreto", async () => {
    const { turnos } = await prenderAmigo(12);
    expect(turnos.modoAmigoActivo()).toBe(true);
    expect(amigoBtn()?.getAttribute("aria-pressed")).toBe("true");
    expect(boton()?.getAttribute("aria-pressed")).toBe("false");
    expect(campo().value).toBe("12");
    expect(campo().disabled).toBe(true);
    expect(premio().value).toBe("Amigo secreto");
    poner(15);
    expect(campo().value).toBe("15");
  });

  it("los rótulos hablan del amigo secreto y no de turnos", async () => {
    await prenderAmigo(12);
    expect($("ganadores-control").style.display).toBe("none");
    expect(rotulo("#prize-etiqueta")).toBe("Nombre del amigo secreto");
  });

  it("el nombre escrito se ajusta con la frase por delante, y antes de sellar también", async () => {
    const { turnos } = await prenderAmigo(5);
    escribirPremio("Navidad");
    expect(premio().value).toBe("Amigo secreto: Navidad");
    premio().value = "Cambió de idea";
    expect(turnos.ajustarPremioDeTurnos()).toBe("Amigo secreto: Cambió de idea");
    expect(premio().value).toBe("Amigo secreto: Cambió de idea");
  });

  it("con la lista que no entra en el contrato no se puede sellar, como en un orden", async () => {
    await prenderAmigo(40, 32);
    expect(sellar().disabled).toBe(true);
    expect(nota().hidden).toBe(false);
    expect(nota().textContent).toContain("hasta 32 turnos");
    poner(20);
    expect(sellar().disabled).toBe(false);
  });

  it("apagarlo vuelve al sorteo común con lo que había antes", async () => {
    const { turnos } = await montar(12);
    ganadoresAntes(3);
    escribirPremio("Termo");
    turnos.ponerModoAmigo(true);
    expect(premio().value).toBe("Amigo secreto");
    turnos.ponerModoAmigo(false);
    expect(turnos.modoAmigoActivo()).toBe(false);
    expect(turnos.modoTurnosActivo()).toBe(false);
    expect(campo().value).toBe("3");
    expect(campo().disabled).toBe(false);
    expect(premio().value).toBe("Termo");
  });

  it("de Orden de turnos a Amigo secreto el nombre queda Amigo secreto, no Amigo secreto: Turnos", async () => {
    const { turnos } = await montar(6);
    turnos.ponerModoTurnos(true);
    expect(premio().value).toBe("Turnos");
    turnos.ponerModoAmigo(true);
    expect(premio().value).toBe("Amigo secreto");
    turnos.ponerModoTurnos(true);
    expect(premio().value).toBe("Turnos");
  });

  it("pasar de un modo al otro y apagar devuelve el nombre y la cantidad del sorteo de premios", async () => {
    const { turnos } = await montar(12);
    ganadoresAntes(3);
    escribirPremio("Termo");
    turnos.ponerModoTurnos(true);
    turnos.ponerModoAmigo(true);
    turnos.ponerModoAmigo(false);
    expect(campo().value).toBe("3");
    expect(premio().value).toBe("Termo");
  });

  it("un borrador con el nombre Amigo secreto vuelve al modo amigo, no al de turnos", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    const { participants, turnos } = await montar(8);
    turnos.ponerModoAmigo(true);
    participants.guardarBorrador();
    const guardado = sessionStorage.getItem(BORRADOR) as string;
    history.replaceState(null, "", "/");
    const otra = await montar(0);
    sessionStorage.setItem(BORRADOR, guardado);
    otra.participants.reponerBorrador();
    expect(otra.turnos.modoAmigoActivo()).toBe(true);
    expect(premio().value).toBe("Amigo secreto");
    expect(campo().value).toBe("8");
  });
});

describe("lo que el Amigo secreto no protege (S3)", () => {
  const prenderAmigo = async (n: number): Promise<Modulos> => {
    vi.stubEnv("VITE_MODOS", "1");
    const m = await montar(n);
    amigoBtn()?.click();
    return m;
  };

  it("la ayuda de su pestaña dice que quien organiza ve el reparto, también para el lector de pantalla", async () => {
    await prenderAmigo(10);
    expect(amigoBtn()?.title).toMatch(/vos ves el reparto/i);
    // La pestaña se describe con su propia ayuda (su `title`), no con la del modo elegido.
    expect(amigoBtn()?.hasAttribute("aria-describedby")).toBe(false);
    expect($("turnos-ayuda").textContent).toMatch(/vos ves el reparto/i);
  });

  it("con 2 o 3 personas dice que no hay secreto, y con 4 el aviso se va", async () => {
    for (const n of [2, 3]) {
      await prenderAmigo(n);
      expect(nota().hidden, `${n} personas`).toBe(false);
      expect(nota().textContent, `${n} personas`).toMatch(/no hay secreto/i);
    }
    await prenderAmigo(4);
    expect(nota().hidden).toBe(true);
  });

  it("que con la lista y el número se puede calcular se dice al mandar los enlaces, en los dos idiomas", () => {
    expect(T.es.amigoAvisoComprobante).toMatch(/la lista y el número del sorteo/i);
    expect(T.en.amigoAvisoComprobante).toMatch(/the list and the draw number/i);
  });
});

/** Pone la cantidad del campo a mano, como la ventana de ingreso al volver. */
function ganadoresAntes(n: number): void {
  const campoNw = $("nw") as HTMLInputElement;
  campoNw.value = String(n);
  campoNw.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("la marca del Amigo secreto en la página (data-modo-lista)", () => {
  const marca = (): string | undefined => document.documentElement.dataset.modoLista;
  afterEach(() => {
    delete document.documentElement.dataset.modoLista;
  });

  it("se pone al elegir Amigo secreto", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    await montar(6);
    expect(marca()).toBeUndefined();
    amigoBtn()?.click();
    expect(marca()).toBe("amigo");
  });

  it("se va al volver a Sortear premios o al pasar a Orden de turnos", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    await montar(6);
    amigoBtn()?.click();
    boton().click();
    expect(marca()).toBeUndefined();
    amigoBtn()?.click();
    ($("btn-modo-sorteo") as HTMLButtonElement).click();
    expect(marca()).toBeUndefined();
  });

  it("la hoja esconde los juegos y el volumen del paso 2, y la verificación del resultado", () => {
    const css = readFileSync(join(process.cwd(), "src", "styles.css"), "utf8");
    const paso2 = /html\[data-modo-lista="amigo"\] :is\(([^)]*)\)\s*\{\s*display: none !important;/.exec(css)?.[1] ?? "";
    for (const sel of ["#gamepick", "#pick-label", "#lanzar .juego-actual"]) expect(paso2).toContain(sel);
    const resultado = /#winner-box\.es-amigo :is\(([^)]*)\)\s*\{\s*display: none !important;/.exec(css)?.[1] ?? "";
    for (const sel of [".verify", "#lore-box", ".grande-row", "#motion-note"]) expect(resultado).toContain(sel);
  });
});
