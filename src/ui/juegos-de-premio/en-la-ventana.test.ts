// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../../state";

/**
 * La fila en la ventana de los juegos de verdad (#849): elegir la carrera de noche es elegir un juego como los demás. Se ve, se queda aunque la lista
 * cambie, y se suelta solo cuando la carrera tampoco entraría.
 */
vi.mock("../../stellar/config", async (orig) => ({ ...(await orig<typeof import("../../stellar/config")>()), topeDeGanadores: () => 32 }));
vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));
vi.mock("../sin-cuenta", async (orig) => ({ ...(await orig<typeof import("../sin-cuenta")>()), sinCuentaElegido: () => true }));

/** Lo que la fila de cada prueba oye en la página se va con ella: si no, la de antes seguiría dibujando en la que sigue. */
const oidos: Array<() => void> = [], oir = document.addEventListener.bind(document);
document.addEventListener = ((tipo: string, f: EventListener, o?: AddEventListenerOptions) => {
  if (tipo.startsWith("tinkazo:")) oidos.push(() => document.removeEventListener(tipo, f));
  oir(tipo, f, o);
}) as typeof document.addEventListener;
const dejarDeOir = (): void => oidos.splice(0).forEach((f) => f());
const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(q: string): E => document.querySelector(q) as E;
const gente = (n: number): string[] => Array.from({ length: n }, (_, i) => `Persona ${i + 1} Flores`);
const ponerReloj = globalThis.setTimeout;
let relojes: Array<ReturnType<typeof setTimeout>> = [], soltar: Array<() => void> = [], elegidos: Game[] = [];
const turno = async (): Promise<void> => {
  for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0));
};

async function escribir(lista: readonly string[]): Promise<void> {
  const ta = $<HTMLTextAreaElement>("#ta");
  ta.value = lista.join("\n");
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  await turno();
}

/** La herramienta como la arma `main.ts`, con los juegos ya abiertos. */
async function armar(lista: readonly string[], conLaFila = true): Promise<{ app: (typeof import("../../state"))["app"] }> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Object.assign(document.body.dataset, { ficha: "momentos", mundo: "1", vista: "app", tab: "nuevo" });
  (await import("../../i18n")).setLang("es");
  const participants = await import("../participants");
  participants.bindParticipants();
  (await import("../premios")).montarPremios();
  (await import("../ganadores")).montarGanadores();
  participants.renderNames();
  const ficha = await import("../ficha"), { app } = await import("../../state"), { juegoPorDefecto } = await import("../recomendar");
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
    soltar: (): void => void (aMano = false),
  };
  ficha.conectarVitrina(acciones);
  ficha.iniciarFicha();
  const momentos = await import("../momentos/momentos"), mundo = await import("../mundo/mundo");
  await (await import("../mundo/despues-aparte")).bajarLoDeDespues();
  momentos.montarMomentos();
  soltar = [() => mundo.desmontarMundo(), () => momentos.desmontarMomentos()];
  await escribir(lista);
  mundo.montarMundo(acciones);
  if (conLaFila) (await import("./fila")).ponerLaFila({ tiene: () => true, abrir: () => undefined });
  await turno();
  return { app };
}
const abrirLaVentana = async (): Promise<void> => {
  $("#mundo-juego").click();
  await turno();
};
const carta = (): HTMLButtonElement => $<HTMLButtonElement>("#mundo-juegos .jp-carta");
const seVe = (): string => $("#mundo-juego").getAttribute("aria-label") ?? "";

beforeEach(() => {
  elegidos = [];
  sessionStorage.clear();
  localStorage.clear();
  vi.stubEnv("VITE_JUEGOS_DE_PREMIO", "1");
  history.replaceState(null, "", "/#sortear");
  vi.stubGlobal("setTimeout", (f: () => void, ms?: number) => {
    const id = ponerReloj(f, ms);
    relojes.push(id);
    return id;
  });
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: /min-width: (\d+)px/.test(q) || q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
});
afterEach(() => {
  for (const f of soltar) f();
  soltar = [];
  dejarDeOir();
  for (const r of relojes) clearTimeout(r);
  relojes = [];
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  for (const k of Object.keys(document.body.dataset)) delete document.body.dataset[k];
  document.body.innerHTML = "";
});

describe("la carrera de noche en la ventana de los juegos", () => {
  it("va debajo de las ocho, y al tocarla queda elegida y se ve en su lugar", async () => {
    const { app } = await armar(gente(5));
    await abrirLaVentana();
    expect(document.querySelectorAll("#mundo-juegos .mu-cartas .mu-carta")).toHaveLength(8);
    expect($("#mundo-juegos .mu-cartas").nextElementSibling?.className).toBe("jp-fila");
    carta().click();
    await turno();
    expect([elegidos, app.game, $("#ficha-escena").dataset.juego]).toEqual([["salar"], "salar", "salar"]);
    expect(seVe()).toContain("Carrera de noche");
    // De fondo va su lugar, sin nadie, y en los dos temas es de noche.
    expect([...document.querySelectorAll("#mundo-fondo [data-juego='salar'] img")].map((i) => i.getAttribute("src"))).toEqual(["/juegos/mundo/salar.webp", "/juegos/mundo/salar.webp"]);
    await abrirLaVentana();
    expect([carta().getAttribute("aria-current"), document.querySelectorAll("#mundo-juegos .mu-cartas [aria-current]").length]).toEqual(["true", 0]);
  });

  it("se queda aunque sume o saque gente, y con más de la que entra en la carrera vuelve el juego del sello y se dice", async () => {
    const { app } = await armar(gente(5));
    await abrirLaVentana();
    carta().click();
    for (const n of [6, 40, 200, 2]) {
      await escribir(gente(n));
      expect(app.game, String(n)).toBe("salar");
    }
    await escribir(gente(230));
    expect(app.game).not.toBe("salar");
    expect($(".mu-dice").textContent).toContain("Carrera de noche");
    await abrirLaVentana();
    expect([carta().getAttribute("aria-disabled"), carta().querySelector("em")?.textContent]).toEqual(["true", "Hasta 200"]);
  });

  it("con las flechas se sale hacia el primero o hacia el último, y pasando de juego nunca se llega a ella", async () => {
    const { app } = await armar(gente(5)), { SELECTOR } = await import("../recomendar");
    const elegirla = async (): Promise<void> => {
      await abrirLaVentana();
      carta().click();
      await turno();
      expect(app.game).toBe("salar");
    };
    await elegirla();
    $("#mundo-juego-despues").click();
    expect(app.game).toBe(SELECTOR[0]);
    await elegirla();
    $("#mundo-juego-antes").click();
    expect(app.game).toBe(SELECTOR.at(-1));
    const vistos = new Set<Game>();
    for (let i = 0; i < 20; i++) {
      $("#mundo-juego-despues").click();
      vistos.add(app.game);
    }
    expect([vistos.size, vistos.has("salar")]).toEqual([8, false]);
  });

  it("si termina de bajar con la ventana ya abierta, aparece ahí, sin tocar las ocho ni mover el foco", async () => {
    await armar(gente(5), false);
    await abrirLaVentana();
    const antes = [...document.querySelectorAll("#mundo-juegos .mu-cartas .mu-carta")], foco = document.activeElement;
    expect(document.querySelectorAll(".jp-fila")).toHaveLength(0);
    (await import("./fila")).ponerLaFila();
    expect(document.querySelectorAll("#mundo-juegos .jp-fila")).toHaveLength(1);
    expect([...document.querySelectorAll("#mundo-juegos .mu-cartas .mu-carta")]).toEqual(antes);
    expect(document.activeElement).toBe(foco);
  });

  it("con la llave apagada la ventana no avisa nada y no hay fila", async () => {
    vi.stubEnv("VITE_JUEGOS_DE_PREMIO", "0");
    const avisos = vi.fn();
    document.addEventListener("tinkazo:las-cartas", avisos);
    await armar(gente(5));
    await abrirLaVentana();
    expect([document.querySelectorAll("#mundo-juegos .mu-carta").length, document.querySelectorAll(".jp-fila").length]).toEqual([8, 0]);
    expect(avisos).not.toHaveBeenCalled();
    document.removeEventListener("tinkazo:las-cartas", avisos);
  });
});
