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

/**
 * Los relojes que deja andando la página de cada prueba (guardar el borrador, dejar de teclear) se apagan con ella: si no, escriben
 * en la página de la prueba que sigue.
 */
const ponerReloj = globalThis.setTimeout;
let relojes: Array<ReturnType<typeof setTimeout>> = [];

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
  vi.stubGlobal("setTimeout", (f: () => void, ms?: number) => {
    const id = ponerReloj(f, ms);
    relojes.push(id);
    return id;
  });
  vi.stubGlobal("matchMedia", (q: string) => {
    const min = /min-width: (\d+)px/.exec(q);
    return { matches: min ? ancho >= Number(min[1]) : q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined };
  });
});
afterEach(() => {
  for (const f of soltar) f();
  soltar = [];
  for (const r of relojes) clearTimeout(r);
  relojes = [];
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
    // Se va entero: la página de la lista cerrada es la de siempre, y la cabecera también.
    expect(document.querySelectorAll('[id^="mundo-"], [class*="mu-"]')).toHaveLength(0);
    expect(document.querySelector("header #mesa-ficha-modo")).toBeNull();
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

describe("antes del sello", () => {
  /** Los toques que le llegaron a la tecla de siempre. */
  let sellos = 0;
  const tocar = async (): Promise<void> => {
    $("btn-freeze").click();
    await turno();
  };
  const contar = (): void => {
    sellos = 0;
    $("btn-freeze").addEventListener("click", () => sellos++);
  };
  const dice = (): string => document.querySelector(".mu-dice")?.textContent ?? "";

  it("un nombre escrito y sin sumar entra en la lista, se dice, y ese toque todavía no sella", async () => {
    await armar(TRES);
    contar();
    $<HTMLInputElement>("mundo-nombre").value = "Nora Paz";
    await tocar();
    expect(renglones()).toEqual([...TRES, "Nora Paz"]);
    expect($<HTMLInputElement>("mundo-nombre").value).toBe("");
    expect(dice()).toBe("Nora Paz, 4 personas");
    expect($("btn-freeze").textContent).toBe("Sortear entre 4");
    expect(sellos).toBe(0);
    await tocar();
    expect(sellos).toBe(1);
  });

  it("si lo escrito ya está en la lista no se pierde nada, y el toque sigue", async () => {
    await armar(TRES);
    contar();
    $<HTMLInputElement>("mundo-nombre").value = "Ana Rojas";
    await tocar();
    expect(sellos).toBe(1);
    expect(renglones()).toEqual(TRES);
  });

  it("en el celular, la línea de quienes ya ganaron se ve antes del sello: el primer toque abre Tu gente en ella", async () => {
    ancho = 390;
    await armar(TRES);
    const { faltaDecirQuienesYaGanaron } = await import("../participants");
    const { anotarQuienesGanaron } = await import("../ya-ganaron");
    anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    await escribir(TRES);
    const linea = $("ya-ganaron");
    expect(linea.style.display).not.toBe("none");
    // Pintada adentro de una ventana cerrada no es vista.
    expect(linea.closest("[hidden]")).not.toBeNull();
    expect(faltaDecirQuienesYaGanaron()).toBe(true);
    expect($("mundo-gente").hasAttribute("open")).toBe(true);
    expect(linea.closest("[hidden]")).toBeNull();
    expect(document.activeElement).toBe(linea);
    document.querySelector<HTMLElement>("#mundo-gente .mu-cerrar")?.click();
    await turno();
    expect(faltaDecirQuienesYaGanaron()).toBe(false);
  });

  it("en el celular, la pregunta por la coma abre Tu gente con la pregunta a la vista", async () => {
    ancho = 390;
    await armar(["Mamani, Juan", "Mamani, Rosa", "Ana Rojas"]);
    const { faltaResponderLasComas } = await import("../pregunta-comas");
    expect(faltaResponderLasComas()).toBe(true);
    expect($("mundo-gente").hasAttribute("open")).toBe(true);
    expect(document.activeElement?.id).toBe("lista-cuidado");
  });

  it("lo que frena en los premios se arregla en su ventana: el toque la abre", async () => {
    await armar([...TRES, "Diego Flores"]);
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Bici", "Taza", "Libro"]) await sumar(p);
    document.querySelector<HTMLElement>("#mundo-premios .mu-cerrar")?.click();
    await escribir(TRES);
    expect($("btn-freeze").dataset.frenoMesa).toBe("1");
    contar();
    await tocar();
    expect(sellos).toBe(0);
    expect($("mundo-premios").hasAttribute("open")).toBe(true);
  });

  it("desde que se toca Sellar no se abre ninguna ventana del mundo, aunque todavía esté a la vista", async () => {
    ancho = 390;
    await armar(TRES);
    (await import("../participants")).cerrarLista(true);
    await turno();
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
    for (const b of [document.querySelector<HTMLElement>("#mundo-repisa button"), $("mundo-abrir-detalles"), $("mundo-cuantas"), $("mundo-juego")]) b?.click();
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(0);
    (await import("../participants")).cerrarLista(false);
    await turno();
    $("mundo-abrir-detalles").click();
    expect($("mundo-detalles").hasAttribute("open")).toBe(true);
  });
});

describe("si algo del mundo falla", () => {
  it.each([
    ["una pieza a la mitad", "./publico", "montarPublico"],
    ["la última pieza", "./gente", "montarGente"],
  ])("queda la mesa entera, sin restos: %s", async (_, modulo, que) => {
    const callada = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const falla = (): never => {
      throw new Error("no se pudo");
    };
    vi.doMock(modulo, async (orig) => ({ ...(await orig<Record<string, unknown>>()), [que]: falla }));
    try {
      const m = await armar(TRES, false);
      const lugar = (e: Element): string => e.parentElement?.id || (e.parentElement?.className ?? "");
      const antes = new Map([...document.querySelectorAll("[id]")].map((e) => [e.id, lugar(e)]));
      m.montarMundo(NADA);
      await turno();
      expect(callada).toHaveBeenCalled();
      expect(document.body.hasAttribute("data-mundo-vivo")).toBe(false);
      expect(document.body.dataset.mundo).toBeUndefined();
      expect(document.querySelectorAll('[id^="mundo-"], [class*="mu-"]')).toHaveLength(0);
      for (const [id, donde] of antes) expect(lugar($(id)), id).toBe(donde);
      // Y no lo vuelve a intentar.
      await escribir([...TRES, "Diego Flores"]);
      expect(document.body.hasAttribute("data-mundo-vivo")).toBe(false);
    } finally {
      vi.doUnmock(modulo);
      callada.mockRestore();
    }
  });

  it("si falla al pintar, ya armado, también", async () => {
    const callada = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await armar(TRES);
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
    const grupo = $("mundo-grupo");
    grupo.setAttribute = () => {
      throw new Error("no se pudo");
    };
    await escribir([...TRES, "Diego Flores"]);
    expect(document.querySelectorAll('[id^="mundo-"], [class*="mu-"]')).toHaveLength(0);
    expect($("sec-participants").contains($("momento-lista"))).toBe(true);
    expect($("ta").closest("dialog")).toBeNull();
    callada.mockRestore();
  });
});

describe("las ventanas de la página", () => {
  /** Lo que abre la página: un fondo con su cartel, que toma el foco y lo devuelve. */
  const deLaPagina = (clase: string): HTMLElement => {
    const v = document.createElement("div");
    v.className = clase;
    v.innerHTML = '<div role="dialog" aria-modal="true" tabindex="-1"><button type="button">Usar</button></div>';
    document.body.append(v);
    return v;
  };
  const abierta = (id: string): boolean => $(id).hasAttribute("open");
  const pasaron = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

  it.each(["modal-back", "sala"])("en el celular, Tu gente le deja el lugar a la que se abre encima, y vuelve al cerrarse: %s", async (clase) => {
    ancho = 390;
    await armar(TRES);
    $("mundo-cuantas").click();
    $("mundo-archivo").focus();
    const v = deLaPagina(clase);
    await turno();
    // Abierta la taparía: un <dialog> va siempre adelante y no deja tocar lo demás.
    expect(abierta("mundo-gente")).toBe(false);
    expect(v.contains(document.activeElement)).toBe(true);
    v.remove();
    await turno();
    expect(abierta("mundo-gente")).toBe(true);
    expect(document.activeElement?.id).toBe("mundo-archivo");
  });

  it("si con ella llegó gente, Tu gente vuelve un momento y se va sola", async () => {
    ancho = 390;
    await armar(TRES);
    $("mundo-cuantas").click();
    const v = deLaPagina("modal-back");
    await turno();
    await escribir([...TRES, "Diego Flores", "Elena Condori"]);
    v.remove();
    await turno();
    expect(abierta("mundo-gente")).toBe(true);
    await vi.waitFor(() => expect(abierta("mundo-gente")).toBe(false), { timeout: 5000 });
    expect(renglones()).toHaveLength(5);
  });

  it("sin ninguna del mundo abierta, o mientras se sella, no abre nada al cerrarse", async () => {
    ancho = 390;
    await armar(TRES);
    deLaPagina("modal-back").remove();
    await turno();
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(0);
    $("mundo-cuantas").click();
    const v = deLaPagina("modal-back");
    await turno();
    (await import("../participants")).cerrarLista(true);
    v.remove();
    await turno();
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(0);
    (await import("../participants")).cerrarLista(false);
    await pasaron(0);
  });

  it("desde el toque de Sellar el lugar queda quieto, y si no sigue vuelve a moverse", async () => {
    await armar(TRES);
    const { marcarTocoSellar } = await import("../logo-a-tiempo");
    marcarTocoSellar(true);
    expect(document.body.hasAttribute("data-mundo-sella")).toBe(true);
    marcarTocoSellar(false);
    expect(document.body.hasAttribute("data-mundo-sella")).toBe(false);
  });

  it("en el toque de Sellar no se vuelve a armar la lista: los renglones son los mismos, y si no sigue muestra lo que cambió", async () => {
    await armar(TRES);
    const { marcarTocoSellar } = await import("../logo-a-tiempo");
    const { cerrarLista } = await import("../participants");
    const antes = [...document.querySelectorAll("#mundo-renglones > li")];
    const siguen = (): boolean => antes.every((li, i) => document.querySelectorAll("#mundo-renglones > li")[i] === li);
    marcarTocoSellar(true);
    cerrarLista(true);
    await turno();
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
    expect(siguen()).toBe(true);
    cerrarLista(false);
    await escribir([...TRES, "Nora Paz"]);
    expect(renglones()).toEqual(TRES);
    marcarTocoSellar(false);
    await turno();
    expect(siguen()).toBe(true);
    expect(renglones()).toEqual([...TRES, "Nora Paz"]);
  });

  it("al minuto sin tocar nada el lugar se duerme con su 3D, y lo despierta un toque o alguien que llega", async () => {
    // El reloj de la siesta lo corre la prueba.
    let siesta = (): void => undefined;
    const poner = globalThis.setTimeout;
    vi.stubGlobal("setTimeout", (f: () => void, ms = 0) => {
      if (ms < 50_000) return poner(f, ms);
      siesta = f;
      return poner(() => undefined, 0);
    });
    let hora = performance.now();
    vi.spyOn(performance, "now").mockImplementation(() => hora);
    try {
      await armar(TRES);
      const dormido = (): boolean => document.body.hasAttribute("data-mundo-dormido");
      const pasaUnMinuto = (): void => {
        hora += 60_001;
        siesta();
      };
      hora += 30_000;
      siesta();
      expect(dormido()).toBe(false);
      pasaUnMinuto();
      expect(dormido()).toBe(true);
      document.dispatchEvent(new Event("pointerdown"));
      expect(dormido()).toBe(false);
      pasaUnMinuto();
      expect(dormido()).toBe(true);
      await escribir([...TRES, "Nora Paz"]);
      expect(dormido()).toBe(false);
      pasaUnMinuto();
      (await import("./mundo")).desmontarMundo();
      expect(dormido()).toBe(false);
    } finally {
      vi.mocked(performance.now).mockRestore();
    }
  });
});

describe("Detalles", () => {
  it("el logo se abre con Detalles cerrada: su ventana es de la página, y debajo de otra no se podría tocar", async () => {
    await armar(TRES);
    let abierta: boolean | null = null;
    $("logo-poner").addEventListener("click", (e) => {
      e.stopImmediatePropagation();
      abierta = $("mundo-detalles").hasAttribute("open");
    }, true);
    $("mundo-abrir-detalles").click();
    $("mesa-ficha-logo").click();
    expect(abierta).toBe(false);
    // La ventana del logo le devuelve el foco a lo que lo tenía: Detalles.
    expect(document.activeElement?.id).toBe("mundo-abrir-detalles");
  });

  it("lleva a cómo funciona, los precios, los términos, la seguridad y la opinión: el pie no se ve en el mundo", async () => {
    await armar(TRES);
    $("mundo-abrir-detalles").click();
    const enlaces = (): string[][] => [...document.querySelectorAll<HTMLAnchorElement>("#mundo-detalles a")].map((a) => [a.textContent ?? "", a.getAttribute("href") ?? ""]);
    const delPie = (clave: string): string => document.querySelector(`footer [data-i="${clave}"]`)?.getAttribute("href") ?? "no está";
    const van = ["navComo", "navPrecios", "navTerminos", "navSeguridad", "navFeedback"].map(delPie);
    expect(enlaces().map(([, a]) => a)).toEqual(van);
    expect(enlaces().map(([dice]) => dice)).toEqual(["Cómo funciona", "Precios", "Términos", "Seguridad", "Contanos qué mejorar"]);
    $("mundo-idioma").click();
    expect(enlaces().map(([dice]) => dice)).toEqual(["How it works", "Pricing", "Terms", "Security", "Tell us what to improve"]);
  });
});

describe("tu gente", () => {
  it("varias personas separadas con comas entran todas, con vuelta atrás, y lo que no es un nombre queda en el campo", async () => {
    await armar(TRES);
    await mandar($<HTMLInputElement>("mundo-nombre"), "Diego Flores, Nora  Paz, Ana Rojas, X");
    expect(renglones()).toEqual([...TRES, "Diego Flores", "Nora Paz"]);
    expect($<HTMLInputElement>("mundo-nombre").value).toBe("X");
    expect(document.querySelector(".mu-g-arriba .mu-linea")?.textContent).toContain("Entraron 2 nombres");
    $("mundo-gente-deshacer").click();
    await turno();
    expect(renglones()).toEqual(TRES);
  });

  it("una lista entera separada con comas en el lugar de un nombre entra toda, sin cortarse, y Deshacer la saca", async () => {
    await armar(TRES);
    const muchas = Array.from({ length: 180 }, (_, i) => `Persona Numero ${i + 1}`), campo = $<HTMLInputElement>("mundo-nombre");
    // El navegador corta lo pegado en el largo del campo: no lleva ninguno.
    expect(campo.maxLength).toBe(-1);
    await mandar(campo, muchas.join(", "));
    expect(renglones()).toEqual([...TRES, ...muchas]);
    $("mundo-gente-deshacer").click();
    await turno();
    expect(renglones()).toEqual(TRES);
    // Un texto larguísimo sin comas no es un nombre: queda en el campo.
    await mandar(campo, "a".repeat(121));
    expect(renglones()).toEqual(TRES);
    expect(campo.value).toHaveLength(121);
  });

  it("Deshacer no se lleva a quien llegó después: si la lista cambió por otro lado, ya no se ofrece", async () => {
    await armar(TRES);
    const volver = $("mundo-gente-deshacer"), ta = $<HTMLTextAreaElement>("ta");
    document.querySelectorAll<HTMLElement>(".mu-fuera")[1]?.click();
    await turno();
    expect(volver.hidden).toBe(false);
    await escribir(["Ana Rojas", "Carla Suarez", "Diego Flores"]);
    expect(volver.hidden).toBe(true);
    // Ni con un toque que llegó antes de que se guarde.
    document.querySelectorAll<HTMLElement>(".mu-fuera")[1]?.click();
    await turno();
    expect(volver.hidden).toBe(false);
    ta.value = "Ana Rojas\nDiego Flores\nNora Paz";
    volver.click();
    await turno();
    expect(ta.value).toBe("Ana Rojas\nDiego Flores\nNora Paz");
  });

  it("en el celular, Listo suma el nombre que quedó escrito", async () => {
    ancho = 390;
    await armar(TRES);
    $("mundo-cuantas").click();
    $<HTMLInputElement>("mundo-nombre").value = "Nora Paz";
    document.querySelector<HTMLElement>("#mundo-gente > .mu-tecla")?.click();
    await turno();
    expect($("mundo-gente").hasAttribute("open")).toBe(false);
    expect(renglones()).toEqual([...TRES, "Nora Paz"]);
  });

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

  it("lo que oye el lector al sumar a alguien dice bien cuántas personas hay, también con una sola", async () => {
    await armar();
    const nombre = $<HTMLInputElement>("mundo-nombre");
    await mandar(nombre, "Ana");
    expect($("sig-aviso").textContent).toBe("Ana, 1 persona");
    await mandar(nombre, "Beto");
    expect($("sig-aviso").textContent).toBe("Beto, 2 personas");
  });

  it("un nombre con marcado se ve como texto", async () => {
    await armar(["<b>Ana</b> Rojas", "Beto Mamani"]);
    expect(renglones()[0]).toBe("<b>Ana</b> Rojas");
  });

  it("el grupo es un dibujo con su texto, y la lista de verdad está entera con 200", async () => {
    await armar(TRES);
    expect($("mundo-grupo").getAttribute("role")).toBe("img");
    expect($("mundo-grupo").getAttribute("aria-label")).toBe("3 personas");
    await escribir(Array.from({ length: 200 }, (_, i) => `Persona ${i}`));
    expect($("mundo-grupo").getAttribute("aria-label")).toBe("200 personas");
    expect(renglones()).toHaveLength(200);
    // Sumar a alguien al final no rehace los renglones de los demás.
    const primero = document.querySelector("#mundo-renglones li");
    await mandar($<HTMLInputElement>("mundo-nombre"), "Nora Paz");
    expect(renglones()).toHaveLength(201);
    expect(renglones().at(-1)).toBe("Nora Paz");
    expect(document.querySelector("#mundo-renglones li")).toBe(primero);
  });
});

describe("los premios", () => {
  const listo = async (): Promise<void> => {
    document.querySelector<HTMLElement>("#mundo-premios > .mu-tecla")?.click();
    await turno();
  };
  const buscar = (texto: string): void => {
    const e = $<HTMLInputElement>("mundo-premio-nombre");
    e.value = texto;
    e.dispatchEvent(new Event("input", { bubbles: true }));
  };

  it("los que se eligen antes de tener gente no se pierden: entran de a uno por persona, y se dice", async () => {
    await armar();
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Bici", "Taza", "Libro"]) await sumar(p);
    await listo();
    expect(repisa()).toEqual(["Termo", "Bici", "Taza", "Libro", "Premio"]);
    await escribir(TRES.slice(0, 1));
    await escribir(TRES.slice(0, 2));
    expect(repisa()).toEqual(["Termo", "Bici", "Premio"]);
    expect(ganan()).toBe("2");
    expect(document.querySelector(".mu-dice")?.textContent).toBe("Hay 2 personas: entran 2 premios. Al sumar gente vuelven los demás.");
    await escribir(TRES);
    expect(repisa()).toEqual(["Termo", "Bici", "Taza", "Premio"]);
    expect(ganan()).toBe("3");
    await escribir([...TRES, "Diego Flores", "Elena Condori"]);
    expect(repisa()).toEqual(["Termo", "Bici", "Taza", "Libro", "Premio"]);
    // Uno que se saca a mano no vuelve solo.
    $("mundo-premio-mas").click();
    document.querySelector<HTMLElement>('.mu-orden li:last-child [data-hace="menos"]')?.click();
    await turno();
    await escribir([...TRES, "Diego Flores", "Elena Condori", "Franco Paz"]);
    expect(repisa()).toEqual(["Termo", "Bici", "Taza", "Premio"]);
  });

  it("los que esperan gente siguen esperando después de ir a Mis sorteos y volver, y de recargar", async () => {
    await armar(TRES.slice(0, 2));
    await escribir([]);
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Bici", "Taza", "Libro"]) await sumar(p);
    await listo();
    await escribir(TRES.slice(0, 2));
    expect(repisa()).toEqual(["Termo", "Bici", "Premio"]);
    document.body.dataset.tab = "historial";
    await turno();
    expect(document.querySelector("#mundo-repisa")).toBeNull();
    document.body.dataset.tab = "nuevo";
    await turno();
    await escribir(TRES);
    expect(repisa()).toEqual(["Termo", "Bici", "Taza", "Premio"]);
    // Recargar: la página nueva repone el borrador, y el que falta también vuelve.
    for (const f of soltar) f();
    const m = await armar(TRES, false);
    const { escribirPremios } = await import("./premios-pagina");
    escribirPremios(["Termo", "Bici", "Taza"].map((premio) => ({ premio, cuantos: 1 })));
    m.montarMundo(NADA);
    await turno();
    await escribir([...TRES, "Diego Flores"]);
    expect(repisa()).toEqual(["Termo", "Bici", "Taza", "Libro", "Premio"]);
    expect(sessionStorage.getItem("tinkazo.mundo.esperan")).toBeNull();
  });

  it("si al volver los premios son otros, o ya se selló, no aparece ninguno de los de antes", async () => {
    sessionStorage.setItem("tinkazo.mundo.esperan", JSON.stringify([["Termo", "Bici"], ["Taza"]]));
    await armar(TRES);
    expect(repisa()).toEqual(["Premio"]);
    expect(sessionStorage.getItem("tinkazo.mundo.esperan")).toBeNull();
    sessionStorage.setItem("tinkazo.mundo.esperan", "esto no se lee");
    for (const f of soltar) f();
    await armar(TRES);
    expect(repisa()).toEqual(["Premio"]);
    sessionStorage.setItem("tinkazo.mundo.esperan", JSON.stringify([["Termo"], ["Taza"]]));
    const { app } = await import("../../state");
    app.frozen = { names: TRES } as unknown as typeof app.frozen;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    await turno();
    expect(sessionStorage.getItem("tinkazo.mundo.esperan")).toBeNull();
    app.frozen = null;
  });

  it("Listo suma el premio que quedó escrito, y una búsqueda a medias no: lo dice, y el toque que sigue cierra", async () => {
    await armar(TRES);
    $("mundo-premio-mas").click();
    buscar("Cena para dos");
    await listo();
    expect($("mundo-premios").hasAttribute("open")).toBe(false);
    expect(repisa()).toEqual(["Cena para dos", "Premio"]);
    $("mundo-premio-mas").click();
    buscar("taz");
    await listo();
    expect($("mundo-premios").hasAttribute("open")).toBe(true);
    expect(document.querySelector("#mundo-premios .mu-linea")?.textContent).toBe("taz no se sumó. Si es tu premio, tocá el más.");
    await listo();
    expect($("mundo-premios").hasAttribute("open")).toBe(false);
    expect(repisa()).toEqual(["Cena para dos", "Premio"]);
    // Elegido de los estantes después de buscarlo, no se suma otra vez.
    $("mundo-premio-mas").click();
    buscar("Taza");
    document.querySelector<HTMLElement>('[data-cosa="taza"]')?.click();
    await listo();
    expect(repisa()).toEqual(["Cena para dos", "Taza", "Premio"]);
    expect(ganan()).toBe("2");
  });

  it("si lo escrito no entra, la ventana queda con el porqué, y el toque que sigue la cierra", async () => {
    await armar(TRES.slice(0, 2));
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Bici"]) await sumar(p);
    buscar("Cena para dos");
    await listo();
    expect($("mundo-premios").hasAttribute("open")).toBe(true);
    expect(document.querySelector("#mundo-premios .mu-linea")?.textContent).toContain("Hay 2 personas");
    expect($<HTMLInputElement>("mundo-premio-nombre").value).toBe("Cena para dos");
    await listo();
    expect($("mundo-premios").hasAttribute("open")).toBe(false);
  });

  it("cambiar un nombre no cambia los botones por otros: ni el foco ni el toque que lo confirma se pierden", async () => {
    await armar(TRES);
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Bici"]) await sumar(p);
    const li = document.querySelector<HTMLElement>("#mundo-premios-orden li") as HTMLElement;
    const input = li.querySelector("input") as HTMLInputElement, mas = li.querySelector<HTMLElement>('[data-hace="mas"]') as HTMLElement;
    const dibujo = li.querySelector(".mu-cosa")?.innerHTML;
    input.focus();
    input.value = "  20  USDC ";
    // Con Tab o con un toque, el navegador avisa del cambio cuando el foco ya se está yendo al más.
    input.dispatchEvent(new Event("change", { bubbles: true }));
    mas.focus();
    await turno();
    expect(document.activeElement).toBe(mas);
    expect(mas.isConnected).toBe(true);
    expect(orden()).toEqual(["20 USDC", "Bici"]);
    expect(premio()).toBe("20 USDC");
    expect(li.querySelector(".mu-asa")?.getAttribute("aria-label")).toContain("20 USDC");
    expect(li.querySelector(".mu-cosa")?.innerHTML).not.toBe(dibujo);
    expect(li.querySelector<HTMLElement>(".mu-montos")?.hidden).toBe(false);
    expect(li.querySelectorAll(".mu-montos button").length).toBeGreaterThan(1);
    mas.click();
    expect(ganan()).toBe("3");
    // Enter lo confirma y deja el foco en su renglón.
    input.focus();
    input.value = "Gorra";
    flecha("Enter", input);
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.activeElement).toBe(li.querySelector(".mu-asa"));
    expect(orden()).toEqual(["Gorra", "Bici"]);
    expect(li.querySelector<HTMLElement>(".mu-montos")?.hidden).toBe(true);
  });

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

  it("al cerrar la ventana el foco vuelve a la repisa, aunque se haya vuelto a dibujar", async () => {
    await armar(TRES);
    $("mundo-premio-mas").focus();
    $("mundo-premio-mas").click();
    await sumar("Termo");
    document.querySelector<HTMLElement>("#mundo-premios .mu-cerrar")?.click();
    await turno();
    expect($("mundo-premios").hasAttribute("open")).toBe(false);
    expect(document.activeElement?.id).toBe("mundo-premio-mas");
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

  it("sacar dos premios casi a la vez saca los dos, y Deshacer trae el último a su lugar", async () => {
    await armar(TRES);
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Polera", "Bici"]) await sumar(p);
    const [termo, polera] = document.querySelectorAll<HTMLElement>('.mu-orden [data-hace="menos"]');
    // El segundo toque llega con el primero todavía saliendo.
    termo?.click();
    polera?.click();
    await turno();
    expect(orden()).toEqual(["Bici"]);
    $("mundo-premio-deshacer").click();
    await turno();
    expect(orden()).toEqual(["Polera", "Bici"]);
  });
});

describe("el juego", () => {
  it("con una ventana de otra parte encima el 3D no se da por ido: él mismo mira cuándo se cierra", async () => {
    let mirar = (): boolean => false;
    vi.doMock("./escenario", () => ({
      montarEscenario: (_: HTMLElement, op: { seVe: () => boolean }) => {
        mirar = op.seVe;
        return { mostrar: () => undefined, refrescar: () => undefined, mirar: () => undefined, soltar: () => undefined };
      },
    }));
    try {
      await armar(TRES);
      expect(mirar()).toBe(true);
      const otra = document.createElement("div");
      otra.className = "modal-back";
      document.body.append(otra);
      expect(mirar()).toBe(true);
      otra.remove();
      // Las del mundo avisan al abrirse y al cerrarse.
      $("mundo-abrir-detalles").click();
      expect(mirar()).toBe(false);
      document.querySelector<HTMLElement>("#mundo-detalles .mu-cerrar")?.click();
      await turno();
      expect(mirar()).toBe(true);
    } finally {
      vi.doUnmock("./escenario");
    }
  });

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
