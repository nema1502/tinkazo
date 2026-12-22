// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../../state";

/**
 * La pantalla del mundo (#773) con la página de verdad (`index.html`), la mesa por momentos, la lista, los premios y el contador de
 * siempre. Se arma moviendo lo que existe: ningún id cambia, lo que se elige se escribe donde siempre, y al irse queda todo como
 * estaba. El 3D no corre acá (no hay placa): queda la imagen, que es lo que se ve sin él.
 */
vi.mock("../../stellar/config", async (orig) => ({ ...(await orig<typeof import("../../stellar/config")>()), topeDeGanadores: () => 32 }));
// Con placa los siete juegos se pueden ver: sin ella, el sello pone otro y el mundo no los ofrece.
vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const TRES = ["Ana Rojas", "Beto Mamani", "Carla Suarez"];
const NADA = { elegir: (): void => undefined, poner: (): void => undefined, alSellar: () => ({ turnos: false, juego: null, premio: "" }), soltar: (): void => undefined };

let ancho = 1366;
let soltar: Array<() => void> = [];
/** Los juegos que se eligieron a mano. */
let elegidos: Game[] = [];

/** Deja correr lo que la página dejó para después del toque. */
const turno = async (): Promise<void> => {
  for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0));
};

/** La herramienta como la arma `main.ts`, con la lista escrita y el mundo encima. */
async function armar(lista: readonly string[] = [], conMundo = true): Promise<typeof import("./mundo")> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Object.assign(document.body.dataset, { ficha: "momentos", mundo: "1", vista: "app", tab: "nuevo" });
  (await import("../../i18n")).setLang("es");
  const participants = await import("../participants");
  participants.bindParticipants();
  (await import("../premios")).montarPremios();
  (await import("../ganadores")).montarGanadores();
  participants.renderNames();
  const ficha = await import("../ficha");
  const { app } = await import("../../state");
  const { juegoPorDefecto } = await import("../recomendar");
  let aMano = false;
  const poner = (g: Game): void => {
    if (app.game === g) return;
    app.game = g;
    document.dispatchEvent(new CustomEvent("tinkazo:juego", { detail: { juego: g } }));
  };
  const acciones = {
    elegir: (g: Game): void => {
      aMano = true;
      elegidos.push(g);
      poner(g);
    },
    poner,
    alSellar: (n: number) => ({ turnos: false, juego: aMano ? null : juegoPorDefecto(n), premio: "" }),
    soltar: (): void => {
      aMano = false;
    },
  };
  ficha.conectarVitrina(acciones);
  ficha.iniciarFicha();
  const momentos = await import("../momentos/momentos");
  momentos.montarMomentos();
  const mundo = await import("./mundo");
  soltar = [() => mundo.desmontarMundo(), () => momentos.desmontarMomentos()];
  if (lista.length) await escribir(lista);
  if (conMundo) mundo.montarMundo(acciones);
  await turno();
  return mundo;
}

async function escribir(lista: readonly string[]): Promise<void> {
  const ta = $<HTMLTextAreaElement>("ta");
  ta.value = lista.join("\n");
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  await turno();
}
const seVe = (el: Element): boolean => el.closest("[hidden]") === null;
const premio = (): string => $<HTMLInputElement>("prize").value;
const ganan = (): string => $<HTMLInputElement>("nw").value;
const renglones = (): string[] => [...document.querySelectorAll("#mundo-renglones .mu-nom")].map((n) => n.textContent ?? "");
const repisa = (): string[] => [...document.querySelectorAll("#mundo-repisa .mu-n")].map((n) => n.textContent ?? "");
const orden = (): string[] => [...document.querySelectorAll<HTMLInputElement>("#mundo-premios-orden input")].map((n) => n.value);
const mandar = (input: HTMLInputElement, valor: string): Promise<void> => {
  input.value = valor;
  input.form?.dispatchEvent(new Event("submit", { cancelable: true }));
  return turno();
};
const sumar = (nombre: string): Promise<void> => mandar($<HTMLInputElement>("mundo-premio-nombre"), nombre);
const flecha = (key: string, en: Element | undefined): boolean => en?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })) ?? false;

beforeEach(() => {
  ancho = 1366;
  elegidos = [];
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", "/#sortear");
  vi.stubGlobal("matchMedia", (q: string) => {
    const min = /min-width: (\d+)px/.exec(q);
    return { matches: min ? ancho >= Number(min[1]) : q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined };
  });
});
afterEach(() => {
  for (const f of soltar) f();
  soltar = [];
  vi.unstubAllGlobals();
  for (const k of Object.keys(document.body.dataset)) delete document.body.dataset[k];
  document.body.innerHTML = "";
});

describe("el mundo se arma con lo que ya existe", () => {
  it("ningún id cambia ni se repite, y cada pieza de siempre es el mismo nodo", async () => {
    const m = await armar(TRES, false);
    const antes = new Map([...document.querySelectorAll("[id]")].map((e) => [e.id, e]));
    m.montarMundo(NADA);
    await turno();
    for (const [id, el] of antes) expect(document.getElementById(id), id).toBe(el);
    const ahora = [...document.querySelectorAll("[id]")].map((e) => e.id);
    expect(ahora.filter((id, i) => ahora.indexOf(id) !== i)).toEqual([]);
    expect(ahora.filter((id) => !antes.has(id) && !id.startsWith("mundo-"))).toEqual([]);
  });

  it("al irse, la mesa queda exactamente como antes de armarlo", async () => {
    const m = await armar(TRES, false);
    const antes = document.body.outerHTML;
    m.montarMundo(NADA);
    await turno();
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
    m.desmontarMundo();
    await turno();
    // Lo que dice la tecla lo vuelve a escribir la mesa.
    (await import("../momentos/momentos")).refrescarMomentos();
    expect(document.body.outerHTML).toBe(antes);
  });

  it("con el stand vuelve la ficha de siempre, sin restos del mundo, y al salir se arma otra vez", async () => {
    await armar(TRES);
    document.body.dataset.stand = "1";
    await turno();
    expect(document.querySelectorAll('[id^="mundo-"]')).toHaveLength(0);
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(false);
    expect($("tecla").parentElement?.classList.contains("ficha-lado")).toBe(true);
    expect($("ta").closest(".ficha-lista")?.parentElement?.classList.contains("ficha-hoja")).toBe(true);
    delete document.body.dataset.stand;
    await turno();
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
  });

  it("con la lista sellada, o en Mis sorteos, no está a la vista", async () => {
    await armar(TRES);
    document.body.dataset.tab = "historial";
    await turno();
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(false);
    document.body.dataset.tab = "nuevo";
    await turno();
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
    const { app } = await import("../../state");
    app.frozen = { names: TRES } as unknown as typeof app.frozen;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    await turno();
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(false);
    app.frozen = null;
  });
});

describe("la tecla", () => {
  it("sin gente trae a la gente, con una pide otra, y con dos es la de sellar de siempre", async () => {
    await armar();
    expect($("mundo-traer").textContent).toBe("Traé a tu gente");
    expect(seVe($("mundo-traer"))).toBe(true);
    expect(seVe($("btn-freeze"))).toBe(false);
    $("mundo-traer").click();
    expect(document.activeElement?.id).toBe("mundo-nombre");
    await escribir(TRES.slice(0, 1));
    expect($("mundo-traer").textContent).toBe("Sumá a alguien más");
    await escribir(TRES);
    expect(seVe($("mundo-traer"))).toBe(false);
    expect(seVe($("btn-freeze"))).toBe(true);
    expect($("btn-freeze").textContent).toBe("Sortear entre 3");
  });

  it("en el celular dice Sortear, y cuánta gente hay va al lado y abre la lista", async () => {
    ancho = 390;
    await armar(TRES);
    expect($("btn-freeze").textContent).toBe("Sortear");
    expect($("mundo-cuantas").textContent).toBe("3");
    expect($("mundo-gente").hasAttribute("open")).toBe(false);
    $("mundo-cuantas").click();
    expect($("mundo-gente").hasAttribute("open")).toBe(true);
    expect($("mundo-gente").contains($("momento-lista"))).toBe(true);
    // La lista de siempre sigue adentro de la ficha: soltar un archivo en cualquier parte lo toma.
    expect($("sec-participants").contains($("momento-lista"))).toBe(true);
  });
});

describe("tu gente", () => {
  it("un nombre escrito entra en la lista de siempre, y no se repite", async () => {
    await armar(TRES);
    await mandar($<HTMLInputElement>("mundo-nombre"), "  Diego   Flores ");
    expect($<HTMLTextAreaElement>("ta").value.split("\n")).toEqual([...TRES, "Diego Flores"]);
    expect(renglones()).toEqual([...TRES, "Diego Flores"]);
    await mandar($<HTMLInputElement>("mundo-nombre"), "Ana Rojas");
    expect($<HTMLTextAreaElement>("ta").value.split("\n")).toHaveLength(4);
    expect(document.querySelector(".mu-g-arriba .mu-linea")?.textContent).toContain("Ana Rojas ya está");
  });

  it("sacar a alguien la saca de la lista, y se puede volver atrás", async () => {
    await armar(TRES);
    document.querySelectorAll<HTMLElement>(".mu-fuera")[1]?.click();
    await turno();
    expect(renglones()).toEqual(["Ana Rojas", "Carla Suarez"]);
    expect($("btn-freeze").textContent).toBe("Sortear entre 2");
    $("mundo-gente-deshacer").click();
    await turno();
    expect(renglones()).toEqual(TRES);
  });

  it("un nombre con marcado se ve como texto", async () => {
    await armar(["<b>Ana</b> Rojas", "Beto Mamani"]);
    expect(renglones()[0]).toBe("<b>Ana</b> Rojas");
  });

  it("el grupo es un dibujo con su texto, y la lista de verdad está entera con 300", async () => {
    await armar(TRES);
    expect($("mundo-grupo").getAttribute("role")).toBe("img");
    expect($("mundo-grupo").getAttribute("aria-label")).toBe("3 personas");
    await escribir(Array.from({ length: 300 }, (_, i) => `Persona ${i}`));
    expect($("mundo-grupo").getAttribute("aria-label")).toBe("300 personas");
    expect(renglones()).toHaveLength(300);
  });
});

describe("los premios", () => {
  it("se escriben donde siempre: tocar suma, tocar lo mismo suma otro", async () => {
    await armar([...TRES, "Diego Flores", "Elena Condori", "Franco Paz"]);
    expect(repisa()).toEqual(["Premio"]);
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "termo", "Bici"]) await sumar(p);
    expect(orden()).toEqual(["Termo", "Bici"]);
    expect(premio()).toBe("Termo");
    expect(ganan()).toBe("3");
    const { premiosDeLosCampos } = await import("../premios");
    expect(premiosDeLosCampos()).toEqual(["Termo", "Termo", "Bici"]);
    expect(repisa()).toEqual(["Termo", "Bici", "Premio"]);
    // La mesa los lee del mismo lugar.
    expect([...document.querySelectorAll<HTMLInputElement>("#momento-premios-filas input")].map((i) => i.value)).toEqual(["Termo", "Bici"]);
  });

  it("sale del estante con un toque, y el que lleva un monto lo muestra para tocar", async () => {
    await armar(TRES);
    $("mundo-premio-mas").click();
    document.querySelector<HTMLElement>('[data-cosa="taza"]')?.click();
    await turno();
    document.querySelector<HTMLElement>('[data-estante="1"]')?.click();
    document.querySelector<HTMLElement>('[data-cosa="usdc"]')?.click();
    await turno();
    expect(orden()).toEqual(["Taza", "10 USDC"]);
    document.querySelector<HTMLElement>('[data-monto="50"]')?.click();
    await turno();
    expect(orden()).toEqual(["Taza", "50 USDC"]);
  });

  it("se ordenan con las flechas desde el asa, y el foco lo sigue", async () => {
    await armar(TRES);
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Bici", "Taza"]) await sumar(p);
    const asas = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(".mu-asa")];
    asas()[2]?.focus();
    flecha("ArrowUp", asas()[2]);
    expect(orden()).toEqual(["Termo", "Taza", "Bici"]);
    expect(document.activeElement).toBe(asas()[1]);
    flecha("ArrowUp", asas()[1]);
    flecha("ArrowUp", asas()[0]);
    expect(orden()).toEqual(["Taza", "Termo", "Bici"]);
    expect(premio()).toBe("Taza");
  });

  it("no entran más ganadores que personas, y lo dice", async () => {
    await armar(TRES.slice(0, 2));
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Bici", "Taza"]) await sumar(p);
    expect(orden()).toEqual(["Termo", "Bici"]);
    expect(document.querySelector("#mundo-premios .mu-linea")?.textContent).toContain("Hay 2 personas");
  });

  it("sacar un premio tiene vuelta atrás, y sin ninguno queda como el sorteo sin premio de siempre", async () => {
    await armar(TRES);
    $("mundo-premio-mas").click();
    await sumar("Termo");
    document.querySelector<HTMLElement>('.mu-orden [data-hace="menos"]')?.click();
    await turno();
    expect(orden()).toEqual([]);
    expect(premio()).toBe("");
    expect(ganan()).toBe("1");
    expect(document.activeElement?.id).toBe("mundo-premio-deshacer");
    $("mundo-premio-deshacer").click();
    await turno();
    expect(orden()).toEqual(["Termo"]);
    expect(premio()).toBe("Termo");
  });
});

describe("el juego", () => {
  const elQueSeVe = (): string | undefined => document.querySelector<HTMLElement>(".mu-capas > :last-child")?.dataset.juego;

  it("el que se ve es el que pone el sello, y pasar con la flecha lo elige", async () => {
    await armar(TRES);
    const primero = $("ficha-escena").dataset.juego;
    expect(elQueSeVe()).toBe(primero);
    $("mundo-juego-despues").click();
    await turno();
    expect(elegidos).toHaveLength(1);
    expect($("ficha-escena").dataset.juego).toBe(elegidos[0]);
    expect(elQueSeVe()).toBe(elegidos[0]);
    flecha("ArrowLeft", document.body);
    await turno();
    expect(elegidos.at(-1)).toBe(primero);
    // Escribiendo un nombre, las flechas son del cursor.
    flecha("ArrowRight", $("mundo-nombre"));
    expect(elegidos).toHaveLength(2);
  });

  it("Sorprendeme deja elegido otro que entra, y el que no entra dice hasta cuántos", async () => {
    await armar(Array.from({ length: 25 }, (_, i) => `Persona ${i + 10}`));
    const antes = $("ficha-escena").dataset.juego;
    $("mundo-sorprendeme").click();
    await turno();
    expect(elegidos).toHaveLength(1);
    expect(elegidos[0]).not.toBe(antes);
    expect(elegidos[0]).not.toBe("trompo");
    expect(elQueSeVe()).toBe(elegidos[0]);
    $("mundo-juego").click();
    const trompo = document.querySelector<HTMLElement>('.mu-carta[data-juego="trompo"]');
    expect(trompo?.getAttribute("aria-disabled")).toBe("true");
    expect(trompo?.querySelector("em")?.textContent).toMatch(/^Hasta \d+$/);
    trompo?.click();
    expect(elegidos).toHaveLength(1);
  });
});
