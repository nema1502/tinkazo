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
// Con placa los ocho juegos se pueden ver: sin ella, el sello pone otro y el mundo no los ofrece.
vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));
// Se sigue sin cuenta: la tecla sella en vez de pedir que entres.
vi.mock("../sin-cuenta", async (orig) => ({ ...(await orig<typeof import("../sin-cuenta")>()), sinCuentaElegido: () => true }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const TRES = ["Ana Rojas", "Beto Mamani", "Carla Suarez"];
const NADA = { elegir: (): void => undefined, poner: (): void => undefined, alSellar: () => ({ turnos: false, juego: null, premio: "" }), soltar: (): void => undefined };

let ancho = 1366;
let soltar: Array<() => void> = [];
/** La línea que queda fija arriba de la tecla. */
const junto = (): string => document.getElementById("mundo-junto")?.textContent ?? "";
/** Los juegos que se eligieron a mano. */
let elegidos: Game[] = [];

/**
 * Los relojes que deja andando la página de cada prueba (guardar el borrador, dejar de teclear) se apagan con ella: si no, escriben
 * en la página de la prueba que sigue.
 */
const ponerReloj = globalThis.setTimeout;
let relojes: Array<ReturnType<typeof setTimeout>> = [];

/** Deja correr lo que la página dejó para después del toque. */
const vueltas = async (): Promise<void> => {
  for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0));
};
/** Lo que ya pasó después de un toque, con lo que ese toque haya mandado a bajar: con la máquina cargada, una parte tarda más que las vueltas. */
const turno = async (): Promise<void> => {
  await vueltas();
  await vi.dynamicImportSettled();
  await vueltas();
};

/** La herramienta como la arma `main.ts`, con la lista escrita y el mundo encima. */
async function armar(lista: readonly string[] = [], conMundo = true, antesDeLaMesa: () => Promise<void> = async () => undefined): Promise<typeof import("./mundo")> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Object.assign(document.body.dataset, { ficha: "momentos", mundo: "1", vista: "app", tab: "nuevo" });
  (await import("../../i18n")).setLang("es");
  const participants = await import("../participants");
  participants.bindParticipants();
  (await import("../premios")).montarPremios();
  (await import("../ganadores")).montarGanadores();
  participants.renderNames();
  await antesDeLaMesa();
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
  await (await import("./al-llegar")).bajarLoDeAlSellar();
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
/** Con dos premios la página pide cómo salen, que baja aparte: se espera a que llegue, y no un tiempo fijo. */
const sumar = async (nombre: string): Promise<void> => {
  await mandar($<HTMLInputElement>("mundo-premio-nombre"), nombre);
  await import("./como");
  await turno();
};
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

  it("al girar el aparato, una ventana abierta desde Tu gente se cierra: se mudaba con la lista y quedaba cortada", async () => {
    const alCambiar: (() => void)[] = [];
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("min-width"), media: q, addEventListener: (_: string, f: () => void) => void alCambiar.push(f), removeEventListener: () => undefined }));
    await armar(TRES);
    const abierta = document.createElement("dialog"), cerrar = vi.fn();
    Object.assign(abierta, { close: cerrar, open: true });
    $("momento-lista").append(abierta);
    for (const f of alCambiar) f();
    expect(cerrar).toHaveBeenCalled();
    abierta.remove();
    // La de participaciones se cierra con su Listo, que es quien sabe que estaba abierta.
    const listo = document.createElement("button"), alListo = vi.fn();
    listo.id = "btn-varias-listo";
    listo.addEventListener("click", alListo);
    document.getElementById("btn-varias-listo")?.remove();
    abierta.append(listo);
    $("momento-lista").append(abierta);
    for (const f of alCambiar) f();
    expect(alListo).toHaveBeenCalledTimes(1);
    abierta.remove();
  });

  it("con el stand es el mismo lugar, sin premios y con su QR, y al salir se arma otra vez con todo", async () => {
    await armar(TRES);
    expect(repisa()).not.toHaveLength(0);
    document.body.dataset.stand = "1";
    await vi.waitFor(() => expect($("mundo-stand-a-mano")).not.toBeNull(), { timeout: 20_000, interval: 5 });
    expect($("tecla").closest(".mu-hoja")).not.toBeNull();
    expect($("mundo-stand-a-mano").closest("#mundo-escena")).not.toBeNull();
    expect(repisa()).toHaveLength(0);
    delete document.body.dataset.stand;
    await turno();
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
    expect(document.querySelectorAll('[id^="mundo-stand"]')).toHaveLength(0);
    expect(repisa()).not.toHaveLength(0);
  });

  /** Las hojas del micro que se piden, con una red de mentira que siempre contesta. Con movimiento: quieto no se ve más que el primer micro. */
  function hojasQueBajan(direccion = "/?mundo=1#sortear"): string[] {
    const pedidas: string[] = [];
    vi.stubGlobal("matchMedia", (q: string) => {
      const min = /min-width: (\d+)px/.exec(q);
      return { matches: !!min && ancho >= Number(min[1]), media: q, addEventListener: () => undefined, removeEventListener: () => undefined };
    });
    history.replaceState(null, "", direccion);
    vi.stubGlobal("Image", class {
      onload?: () => void;
      set src(cual: string) {
        const hoja = /\/micro\/(\w+)/.exec(cual)?.[1];
        if (hoja) pedidas.push(hoja);
        queueMicrotask(() => this.onload?.());
      }
    });
    return pedidas;
  }

  it("los micros en los que va a ir la gente bajan mientras se arma la lista: al tocar Sellar ya están", async () => {
    const pedidas = hojasQueBajan();
    await armar(TRES);
    await vi.waitFor(() => expect(pedidas).toEqual(["0", "comun"]));
    await escribir(Array.from({ length: 12 }, (_, i) => `Persona${i} Apellido${i}`));
    await vi.waitFor(() => expect(pedidas).toEqual(["0", "comun", "1", "2"]));
    const { app } = await import("../../state");
    expect(app.frozen).toBeFalsy();
  });

  it("quien juega varias veces ocupa varios asientos: bajan los micros de todas sus veces", async () => {
    const pedidas = hojasQueBajan();
    await armar(TRES.flatMap((n) => Array.from({ length: 5 }, (_, i) => `${n} (${i + 1}/5)`)));
    await vi.waitFor(() => expect(pedidas).toEqual(["0", "comun", "1", "2"]));
  });

  it("las placas del logo bajan solo si hay un logo, también si se pone después", async () => {
    const pedidas = hojasQueBajan();
    await armar(TRES);
    await vi.waitFor(() => expect(pedidas).toEqual(["0", "comun"]));
    history.replaceState(null, "", "/?mundo=1&logo=prueba#sortear");
    $("logo-poner").setAttribute("aria-label", "Cambiar tu logo");
    await vi.waitFor(() => expect(pedidas).toEqual(["0", "comun", "placas"]));
  });

  it("con otra espera, o sin ninguna, baja solo el micro de la parada", async () => {
    const pedidas = hojasQueBajan("/?mundo=1&espera=no&logo=prueba#sortear");
    await armar(Array.from({ length: 12 }, (_, i) => `Persona${i} Apellido${i}`));
    await vi.waitFor(() => expect(pedidas).toEqual(["0", "comun"]));
    await turno();
    expect(pedidas).toEqual(["0", "comun"]);
  });

  it("en Mis sorteos no está a la vista, y con la lista sellada sigue el mismo lugar", async () => {
    await armar(TRES);
    document.body.dataset.tab = "historial";
    await turno();
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(false);
    // Se va entero: la página es la de siempre, y la cabecera también.
    expect(document.querySelectorAll('[id^="mundo-"], [class*="mu-"]')).toHaveLength(0);
    expect(document.querySelector("header #mesa-ficha-modo")).toBeNull();
    document.body.dataset.tab = "nuevo";
    await turno();
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
    const escena = $("mundo-escena"), { app } = await import("../../state");
    app.frozen = { names: TRES, listHash: "ab", ts: 0, at: "-", prize: "Termo", round: 7, numWinners: 1 } as unknown as typeof app.frozen;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    await turno();
    expect($("mundo-escena")).toBe(escena);
    expect(document.body.hasAttribute("data-mundo-despues")).toBe(true);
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
  it("si la tecla guarda el sorteo de quien ya salió, el toque llega aunque haya un nombre a medio escribir (#718)", async () => {
    await armar(TRES);
    contar();
    $("btn-freeze").dataset.momento = "cerrada";
    $<HTMLInputElement>("mundo-nombre").value = "Nora Paz";
    await tocar();
    expect(sellos).toBe(1);
    expect(renglones()).toEqual(TRES);
    delete $("btn-freeze").dataset.momento;
  });
  it("un nombre escrito y sin sumar entra en la lista, se dice, y ese toque todavía no sella", async () => {
    await armar(TRES);
    contar();
    $<HTMLInputElement>("mundo-nombre").value = "Nora Paz";
    await tocar();
    expect(renglones()).toEqual([...TRES, "Nora Paz"]);
    expect($<HTMLInputElement>("mundo-nombre").value).toBe("");
    expect($("btn-freeze").textContent).toBe("Sortear entre 4");
    expect(sellos).toBe(0);
    // Queda dicho arriba de la tecla hasta que se vuelve a tocar: no se borra solo, y nadie cree que el toque no hizo nada.
    expect($("mundo-junto").previousElementSibling?.className).toBe("mu-publico");
    expect([...$("mundo-escena").children].slice([...$("mundo-escena").children].indexOf($("mundo-junto")) + 1).every((x) => /^mu-(?:nota|lado)$/.test(x.className))).toBe(true);
    expect($("mundo-junto").getAttribute("role")).toBe("status");
    expect(junto()).toBe("Nora Paz, 4 personas. Tocá otra vez para sortear.");
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio"));
    await turno();
    expect(junto()).toContain("Tocá otra vez");
    await tocar();
    expect(sellos).toBe(1);
    expect(junto()).toBe("");
  });

  it.each([["la compu", 1366], ["el celular", 390]])("lo escrito que no es un nombre no frena el toque ni abre nada: %s", async (_, w) => {
    ancho = w;
    await armar(TRES);
    contar();
    const campo = $<HTMLInputElement>("mundo-nombre"), dice = document.querySelector(".mu-g-arriba .mu-linea span"), habia = dice?.textContent;
    for (const [i, x] of ["X", "Z", "Un texto pegado por error. ".repeat(8), "Ana Rojas", "X, Ana Rojas"].entries()) {
      campo.value = x;
      await tocar();
      expect(sellos, x).toBe(i + 1);
      expect(junto()).toBe("");
      expect(dice?.textContent).toBe(habia);
      expect(document.querySelectorAll("dialog[open], .mu-globo")).toHaveLength(0);
    }
    expect(renglones()).toEqual(TRES);
  });

  it("un nombre y algo que no lo es: entra el nombre, se dice por qué lo otro no, y el toque que sigue ya sella", async () => {
    await armar(TRES);
    contar();
    const campo = $<HTMLInputElement>("mundo-nombre");
    campo.value = "Nora Paz, X";
    await tocar();
    expect(sellos).toBe(0);
    expect(renglones()).toEqual([...TRES, "Nora Paz"]);
    expect(junto()).toBe("Nora Paz, 4 personas. Un nombre lleva al menos 2 letras. Tocá otra vez para sortear.");
    expect(campo.value).toBe("X");
    await tocar();
    expect(sellos).toBe(1);
    expect(junto()).toBe("");
  });

  it("si después de sumarse la lista cambia, la línea de arriba de la tecla ya no vale y se va", async () => {
    await armar(TRES);
    $<HTMLInputElement>("mundo-nombre").value = "Nora Paz";
    await tocar();
    expect(junto()).not.toBe("");
    await escribir(TRES);
    expect(junto()).toBe("");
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

  it.each(["btn-modo-sorteo", "btn-turnos", "btn-amigo"])("con los premios sin lugar por un aviso, el botón Premios de arriba los abre en un toque (desde %s)", async (desde) => {
    await armar(TRES);
    (await import("../turnos")).montarTurnos();
    // La regla que los esconde con otro modo es de la hoja, que acá no está puesta.
    document.head.insertAdjacentHTML("beforeend", '<style id="de-prueba">.mu-escena:not([data-modo="sorteo"]) .mu-repisa { display: none; }</style>');
    const abierta = (): boolean => $("mundo-premios").hasAttribute("open");
    const tocar = async (id: string): Promise<void> => {
      ($(id).querySelector("span") ?? $(id)).dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await turno();
    };
    try {
      // A la vista se tocan ellos: el botón no abre nada, tampoco al volver de otro modo.
      await tocar(desde);
      await tocar("btn-modo-sorteo");
      expect(abierta()).toBe(false);
      $("mundo-repisa").style.visibility = "hidden";
      await tocar(desde);
      if (desde !== "btn-modo-sorteo") {
        expect($("modo-botones").dataset.modo).not.toBe("sorteo");
        expect(abierta()).toBe(false);
        await tocar("btn-modo-sorteo");
      }
      expect(abierta()).toBe(true);
    } finally {
      document.getElementById("de-prueba")?.remove();
    }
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
    // Quien espera a que se abra (Tu marca, si no bajó) se entera.
    const oye = vi.fn();
    document.addEventListener("tinkazo:detalles", oye, { once: true });
    $("mundo-abrir-detalles").click();
    expect($("mundo-detalles").hasAttribute("open")).toBe(true);
    expect(oye).toHaveBeenCalledTimes(1);
  });
});

describe("desde el toque de Sellar, antes de que la lista se cierre", () => {
  /** El toque en curso (se espera la llave o la red), y el que espera para seguir solo, con la tecla en Revisando. */
  const ESPERAS: Array<[string, () => Promise<(si: boolean) => void>]> = [
    ["el toque en curso", async () => (await import("../logo-a-tiempo")).marcarTocoSellar],
    ["la tecla en Revisando", async () => {
      const { marcarToqueQueEspera } = await import("../toque-que-espera");
      return (si) => marcarToqueQueEspera(si ? Date.now() + 60_000 : null);
    }],
  ];

  it.each(ESPERAS)("no se abre ninguna ventana ni cambia el juego: %s", async (_, como) => {
    ancho = 390;
    await armar(TRES);
    const marcar = await como();
    const { listaBloqueada } = await import("../participants");
    const juego = $("ficha-escena").dataset.juego;
    marcar(true);
    expect(listaBloqueada()).toBe(false);
    for (const b of [document.querySelector<HTMLElement>("#mundo-repisa button"), $("mundo-abrir-detalles"), $("mundo-cuantas"), $("mundo-juego"), $("mundo-juego-despues"), $("mundo-sorprendeme")]) b?.click();
    flecha("ArrowRight", document.body);
    await turno();
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(0);
    expect(elegidos).toEqual([]);
    expect($("ficha-escena").dataset.juego).toBe(juego);
    // Si el sello no sigue, todo se abre como antes.
    marcar(false);
    await turno();
    $("mundo-abrir-detalles").click();
    expect($("mundo-detalles").hasAttribute("open")).toBe(true);
  });

  it("la que le dejó el lugar a una de la página no vuelve en medio del toque", async () => {
    ancho = 390;
    await armar(TRES);
    $("mundo-cuantas").click();
    const v = document.createElement("div");
    v.className = "modal-back";
    document.body.append(v);
    await turno();
    expect($("mundo-gente").hasAttribute("open")).toBe(false);
    const { marcarTocoSellar } = await import("../logo-a-tiempo");
    marcarTocoSellar(true);
    v.remove();
    await turno();
    expect($("mundo-gente").hasAttribute("open")).toBe(false);
    marcarTocoSellar(false);
  });

  it("el viaje de Sorprendeme se corta, y queda el que ya estaba elegido", async () => {
    const pasaron: string[] = [];
    vi.doMock("./escenario", () => ({
      montarEscenario: () => ({ mostrar: (g: string, como: string) => void (como === "pasa" && pasaron.push(g)), refrescar: () => undefined, mirar: () => undefined, soltar: () => undefined }),
    }));
    // Con movimiento: quieto no hay viaje.
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("min-width"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    try {
      await armar(Array.from({ length: 12 }, (_, i) => `Persona ${i + 10}`));
      $("mundo-sorprendeme").click();
      await vi.waitFor(() => expect(pasaron.length).toBeGreaterThan(1), 5000);
      (await import("../logo-a-tiempo")).marcarTocoSellar(true);
      const iban = pasaron.length;
      await vi.waitFor(() => expect(document.body.hasAttribute("data-mundo-viaja")).toBe(false), 10_000);
      expect(pasaron).toHaveLength(iban);
      expect(elegidos).toHaveLength(1);
      expect($("ficha-escena").dataset.juego).toBe(elegidos[0]);
      (await import("../logo-a-tiempo")).marcarTocoSellar(false);
    } finally {
      vi.doUnmock("./escenario");
    }
  });
});

describe("con la lista ya sellada", () => {
  const sellada = async (mas: Record<string, unknown> = {}) => {
    await armar(TRES);
    const { app } = await import("../../state");
    app.frozen = { names: TRES, listHash: "ab", ts: 0, at: "-", prize: "Termo", round: 7, numWinners: 1, ...mas } as unknown as typeof app.frozen;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    await turno();
    return app;
  };

  it("si el sello entra tarde, el lugar deja de decir que le falta en el acto", async () => {
    const app = await sellada({ sinSello: true });
    const { t } = await import("../../i18n");
    const nota = (): string => [...document.querySelectorAll(".mu-nota")].map((n) => n.textContent ?? "").join(" ");
    expect(nota()).toContain(t("redSinSelloEtiqueta"));
    delete (app.frozen as unknown as { sinSello?: boolean }).sinSello;
    document.dispatchEvent(new CustomEvent("tinkazo:sello"));
    await turno();
    expect(nota()).not.toContain(t("redSinSelloEtiqueta"));
    app.frozen = null;
  });

  it("el micro de la parada se vuelve a medir si cambia solo el alto de la pantalla, y no más después de irse", async () => {
    const ancho = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
    try {
      vi.stubGlobal("innerHeight", 900);
      const app = await sellada(), micro = document.querySelector<HTMLElement>(".mu-micro")!;
      const alto = (): number => Number.parseFloat(micro.style.getPropertyValue("--u"));
      const antes = alto();
      expect(antes).toBeGreaterThan(1);
      vi.stubGlobal("innerHeight", 640);
      window.dispatchEvent(new Event("resize"));
      const ahora = alto();
      expect(ahora).toBeLessThan(antes);
      app.frozen = null;
      for (const f of soltar) f();
      soltar = [];
      vi.stubGlobal("innerHeight", 900);
      window.dispatchEvent(new Event("resize"));
      expect(alto()).toBe(ahora);
    } finally {
      ancho.mockRestore();
    }
  });
});

describe("el aviso del sorteo de antes", () => {
  it("va debajo de lo que la cuenta dice arriba, a la vista como ellos, y la escena empieza debajo de él", async () => {
    const vigias: { medir: () => void; mira: Element[] }[] = [];
    vi.stubGlobal("ResizeObserver", class {
      mira: Element[] = [];
      constructor(readonly medir: () => void) {
        vigias.push(this);
      }
      observe = (e: Element): void => void this.mira.push(e);
      unobserve = (): void => undefined;
      disconnect = (): void => undefined;
    });
    await armar(TRES);
    const pendiente = $("pendiente");
    const { medir, mira } = vigias.find((v) => v.mira.includes(pendiente))!;
    expect(mira).toContain($("gate"));
    medir();
    expect(document.body.style.getPropertyValue("--mu-encima")).toBe("0px");
    Object.defineProperty(pendiente, "offsetHeight", { configurable: true, get: () => 96 });
    medir();
    expect(document.body.style.getPropertyValue("--mu-encima")).toBe("104px");
    expect(document.body.style.getPropertyValue("--mu-bajo")).toBe("0px");
    // Lo crea `draw.ts` después de montado el mundo: se mira apenas aparece.
    const antes = document.createElement("aside");
    antes.id = "grab-anterior";
    Object.defineProperty(antes, "offsetHeight", { configurable: true, get: () => 90 });
    antes.getBoundingClientRect = () => ({ bottom: 300 }) as DOMRect;
    pendiente.after(antes);
    await turno();
    expect(mira).toContain(antes);
    medir();
    expect(document.body.style.getPropertyValue("--mu-bajo")).toBe("300px");
    antes.remove();
    const css = readFileSync("src/ui/mundo/mundo.css", "utf8");
    expect(css.match(/:is\(#gate, #pendiente, #grab-anterior\) \{/g)).toHaveLength(2);
    expect(css).toContain("#sec-participants #grab-anterior { margin-top: var(--mu-encima, 0px); }");
    expect(css).toContain(":is(.mu-hoja, #_#_#_) { padding-top: var(--mu-bajo, 0px); }");
    expect(css).toContain(".mu-hoja > :is(.mu-tecla, .mu-cuantas, #momento-mesa#momento-mesa) { position: sticky; bottom: 0;");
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

  it.each([390, 1366])("con Luma o archivo abierto y %i px de ancho, también se cierra: escondido adentro dejaría la página entera sin responder", async (px) => {
    ancho = px;
    await armar([]);
    if (px < 900) $("mundo-cuantas").click();
    $("momento-subir").click();
    expect(abierta("momento-agregar-menu")).toBe(true);
    const v = deLaPagina("modal-back");
    await turno();
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(0);
    expect(v.contains(document.activeElement)).toBe(true);
    v.remove();
    await turno();
    expect([abierta("mundo-gente"), abierta("momento-agregar-menu")]).toEqual([px < 900, false]);
  });

  it("el foco nunca queda en un botón que no se ve: con uno apagado y otro escondido, va al primero que se puede tocar", async () => {
    ancho = 390;
    await armar(TRES);
    $("mundo-cuantas").click();
    // Así nace Que lo vean en su celular: Mandar y Copiar apagados hasta que está el enlace, En grande escondido y Cerrar.
    const v = document.createElement("div");
    v.setAttribute("role", "dialog");
    v.setAttribute("aria-modal", "true");
    v.innerHTML = '<button type="button" disabled>Mandar</button><button type="button" hidden>En grande</button><button type="button" data-cerrar>Cerrar</button>';
    document.body.append(v);
    await turno();
    expect(abierta("mundo-gente")).toBe(false);
    expect((document.activeElement as HTMLElement).dataset.cerrar).toBe("");
    v.remove();
    await turno();
  });

  it("con una ventana encima, del mundo o de la página, el lugar queda marcado como tapado y nada se mueve debajo", async () => {
    await armar(TRES);
    const tapado = (): boolean => document.body.hasAttribute("data-mundo-tapado");
    expect(tapado()).toBe(false);
    // También la de entrar, que no es una `.modal-back`.
    for (const clase of ["modal-back", "ent-velo"]) {
      const v = deLaPagina(clase);
      await turno();
      expect(tapado(), clase).toBe(true);
      v.remove();
      await turno();
      expect(tapado(), clase).toBe(false);
    }
    $("mundo-juego").click();
    await turno();
    expect(tapado()).toBe(true);
    $("mundo-juegos").querySelector<HTMLElement>(".mu-cerrar")?.click();
    await vi.waitFor(() => expect(tapado()).toBe(false), { timeout: 5000 });
  });

  it("si la ventana ya estaba abierta cuando el mundo se arma, también queda tapado, y al irse la marca se va con él", async () => {
    const m = await armar(TRES, false);
    const v = deLaPagina("modal-back");
    await turno();
    m.montarMundo(NADA);
    expect(document.body.hasAttribute("data-mundo-tapado")).toBe(true);
    m.desmontarMundo();
    expect(document.body.hasAttribute("data-mundo-tapado")).toBe(false);
    v.remove();
    await turno();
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

  it("lo que se pega de una vez cierra Tu gente y se dice cuántas personas entraron, salvo que ya se esté escribiendo otra", async () => {
    ancho = 390;
    await armar(TRES);
    const llega = async (gente: readonly string[]): Promise<void> => {
      const v = deLaPagina("modal-back");
      await turno();
      await escribir(gente);
      v.remove();
      await turno();
    };
    $("mundo-cuantas").click();
    await llega([...TRES, "Diego Flores", "Elena Condori"]);
    await vi.waitFor(() => expect(abierta("mundo-gente")).toBe(false), { timeout: 5000 });
    await vi.waitFor(() => expect($("sig-aviso").textContent).toBe("Entraron 2 nombres"), { timeout: 5000 });
    $("mundo-cuantas").click();
    const reloj = vi.spyOn(window, "setTimeout");
    await llega([...TRES, "Diego Flores", "Elena Condori", "Franco Paz"]);
    $<HTMLInputElement>("mundo-nombre").value = "Nor";
    // El reloj que la cierra, corrido acá mismo.
    (reloj.mock.calls.find(([, ms]) => ms === 700)?.[0] as () => void)();
    reloj.mockRestore();
    await turno();
    expect(abierta("mundo-gente")).toBe(true);
    expect($<HTMLInputElement>("mundo-nombre").value).toBe("Nor");
  });

  it("con otra lista encima no se cierra sola: Se usó la lista nueva se lee, con su Recuperar la anterior", async () => {
    ancho = 390;
    await armar(TRES);
    const linea = $("lista-nueva");
    linea.getClientRects = () => (linea.style.display === "none" ? [] : [{}]) as unknown as DOMRectList;
    $("mundo-cuantas").click();
    const v = deLaPagina("modal-back");
    await turno();
    await escribir(["Diego Flores", "Elena Condori", "Franco Paz", "Gabi Rojas"]);
    (await import("../lista-nueva")).mostrarListaNueva(true);
    const reloj = vi.spyOn(window, "setTimeout");
    v.remove();
    await turno();
    (reloj.mock.calls.find(([, ms]) => ms === 700)?.[0] as () => void)();
    reloj.mockRestore();
    await turno();
    expect(abierta("mundo-gente")).toBe(true);
    expect($("mundo-gente").contains($("btn-recuperar-anterior"))).toBe(true);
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
      // Con el juego o quien ganó a la vista el minuto no corre: al volver de un juego largo, el lugar está despierto.
      const tarjeta = document.createElement("div");
      tarjeta.className = "game-card";
      document.body.append(tarjeta);
      pasaUnMinuto();
      expect(dormido()).toBe(false);
      tarjeta.remove();
      hora += 59_000;
      siesta();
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
  /** Lo que se puede tocar en una ventana, con lo que dice, en su orden. */
  const seOfreceEn = (ventana: string): string[] =>
    [...document.querySelectorAll<HTMLElement>(`#${ventana} > .mu-v-cuerpo :is(button, a, input, select)`)].filter(seVe).map((b) => (b.textContent ?? "").trim());
  const CUATRO = ["Sonido", "English", "Ayuda", "Para empresas"];
  const cerrar = (ventana: string): void => document.querySelector<HTMLElement>(`#${ventana} .mu-cerrar`)?.click();

  it("van cuatro botones, siempre los mismos: sin lista, con lista y en Turnos (#854)", async () => {
    await armar([]);
    $("mundo-abrir-detalles").click();
    expect(seOfreceEn("mundo-detalles")).toEqual(CUATRO);
    (await import("./mundo")).desmontarMundo();
    await armar(TRES);
    $("mundo-abrir-detalles").click();
    expect(seOfreceEn("mundo-detalles")).toEqual(CUATRO);
    cerrar("mundo-detalles");
    $("modo-botones").dataset.modo = "turnos";
    document.dispatchEvent(new Event("tinkazo:momento"));
    await turno();
    $("mundo-abrir-detalles").click();
    expect(seOfreceEn("mundo-detalles")).toEqual(CUATRO);
  });

  it("en el ejemplo se suma solo Salir del ejemplo", async () => {
    await armar(TRES);
    const { marcarEnsayo } = await import("../../ensayo-modo");
    marcarEnsayo(true);
    try {
      $("mundo-abrir-detalles").click();
      expect(seOfreceEn("mundo-detalles")).toEqual([...CUATRO, "Salir del ejemplo"]);
    } finally {
      marcarEnsayo(false);
    }
  });

  it("las bases están en Premios, y donde no hay premios, en Tu gente con el nombre del sorteo", async () => {
    await armar(TRES);
    expect($("mesa-ficha-bases").closest("#mundo-premios .mu-v-cuerpo")).not.toBeNull();
    $("modo-botones").dataset.modo = "turnos";
    document.dispatchEvent(new Event("tinkazo:momento"));
    await turno();
    for (const id of ["mesa-ficha-bases", "premio-campo"]) expect($(id).closest(".mu-g-arriba > div:not([hidden])"), id).not.toBeNull();
    $("modo-botones").dataset.modo = "sorteo";
    document.dispatchEvent(new Event("tinkazo:momento"));
    await turno();
    expect($("mesa-ficha-bases").closest("#mundo-premios .mu-v-cuerpo")).not.toBeNull();
    // El nombre del sorteo es de esos dos modos: con premios no se ve.
    expect(seVe($("premio-campo"))).toBe(false);
  });

  it("en Turnos y en Amigo secreto, elegidos de verdad, el nombre del sorteo se ve en Tu gente y se puede cambiar", async () => {
    await armar(TRES);
    const turnos = await import("../turnos"), hojas = ["src/styles.css", "src/ficha.css", "src/ui/mundo/mundo.css", "src/ui/mundo/ventanas.css"];
    turnos.montarTurnos();
    const { cascada } = await import("../ventanas/cascada-prueba");
    document.body.toggleAttribute("data-mundo-vivo", true);
    for (const [id, dice] of [["btn-turnos", "Turnos"], ["btn-amigo", "Amigo secreto"]] as const) {
      $(id).hidden = false;
      $(id).click();
      document.dispatchEvent(new Event("tinkazo:momento"));
      await turno();
      expect(premio()).toBe(dice);
      const campo = $("premio-campo"), de = cascada(hojas, { ancho: 412, alto: 785 });
      expect(campo.closest(".mu-g-arriba > div:not([hidden])"), id).not.toBeNull();
      // La página lo deja escondido con el nombre de siempre: acá no hay otro botón que lo traiga.
      expect(campo.hidden, id).toBe(true);
      expect(de(campo, "display"), id).toBe("block");
      // La mesa de premios esconde además el renglón donde se escribe.
      const fila = $("prize").closest(".premio-fila") as HTMLElement;
      expect([fila.hidden, de(fila, "display")], id).toEqual([true, "flex"]);
    }
  });

  it("sin cuenta, Mis sorteos está en Ayuda. Con cuenta está en Tu cuenta, y no se repite", async () => {
    await armar(TRES);
    const wallet = await import("../wallet-ui"), quien = vi.spyOn(wallet, "currentSession");
    await import("./como");
    const estan = async (): Promise<string[]> => {
      $("mundo-abrir-detalles").click();
      $("mundo-ver-como").click();
      await vi.waitFor(() => expect($("mundo-como-se-usa").hasAttribute("open")).toBe(true));
      const son = [...document.querySelectorAll<HTMLAnchorElement>('#mundo-como-se-usa .mu-enlaces a[href="#mis-sorteos"]')].map((a) => a.textContent ?? "");
      cerrar("mundo-como-se-usa");
      return son;
    };
    quien.mockReturnValue(null);
    expect(await estan()).toEqual(["Mis sorteos"]);
    // Otra vez: no se suma dos veces.
    expect(await estan()).toEqual(["Mis sorteos"]);
    quien.mockReturnValue({ address: "GAAA" } as unknown as ReturnType<typeof wallet.currentSession>);
    expect(await estan()).toEqual([]);
  });

  /** Toca Para empresas: `true` si abrió la ventana con el logo, `false` si es el enlace de siempre. */
  const empresasTieneElLogo = async (): Promise<boolean> => {
    $("mundo-abrir-detalles").click();
    const sigue = $("mundo-empresas").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    // Su ventana y el cuadro del logo bajan aparte, con el toque.
    if (!sigue) await vi.waitFor(() => expect(document.querySelector("#mundo-marca[open]")).not.toBeNull(), 10_000);
    cerrar("mundo-marca");
    cerrar("mundo-detalles");
    return !sigue;
  };
  const conUnaMarca = async (): Promise<void> => {
    (await import("../../marca-de-empresa/marca")).guardarMarca({ nombre: "Café Nora" });
    (await import("../../marca-de-empresa/activa")).sortearConMiMarca();
  };
  /** Un logo que ya no va en el próximo sorteo y espera en Tus logos. Devuelve su huella. */
  const enTusLogos = async (): Promise<string> => {
    const { aBase64, validarLogo } = await import("../../logo"), { guardarLogo, quitarLogo } = await import("../../logo-guardado");
    const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), 0x49, 0x48, 0x44, 0x52, ...u32(20), ...u32(20), 8, 2, 0, 0, 0, 0, 0, 0, 0, ...new Array<number>(40).fill(7)]);
    const { huella } = guardarLogo(validarLogo({ t: "image/png", b: aBase64(png) }) as NonNullable<ReturnType<typeof validarLogo>>);
    quitarLogo();
    return huella;
  };

  it("dice que al recargar el sorteo vuelve a su lugar mientras esté armada, y no en la página de una campaña", async () => {
    await armar(TRES);
    const { alRecargarVuelve } = await import("../quien-repone");
    expect(alRecargarVuelve()).toBe(true);
    document.documentElement.dataset.campana = "";
    expect(alRecargarVuelve()).toBe(false);
    delete document.documentElement.dataset.campana;
    (await import("./mundo")).desmontarMundo();
    expect(alRecargarVuelve()).toBe(false);
  });

  it("el logo es de las empresas: sin una marca, Para empresas lleva a su página, y quien sortea con la suya la encuentra ahí", async () => {
    await armar(TRES);
    // jsdom no navega: alcanza con saber que el enlace sigue.
    vi.spyOn(console, "error").mockReturnValue(undefined);
    expect(await empresasTieneElLogo()).toBe(false);
    await conUnaMarca();
    expect(await empresasTieneElLogo()).toBe(true);
    expect($("mesa-ficha-logo").closest("#mundo-marca")).not.toBeNull();
    expect($("mesa-ficha-logo").hidden).toBe(false);
    expect([$("mundo-armar-campana").textContent, $("mundo-armar-campana").getAttribute("href")]).toEqual(["Armá tu campaña", $("mundo-empresas").getAttribute("href")]);
    // En un Amigo secreto no hay logo que mostrar.
    $("modo-botones").dataset.modo = "amigo";
    expect(await empresasTieneElLogo()).toBe(false);
  });

  it("quien tiene su logo solo en Tus logos sigue con la puerta: ahí lo borra o lo vuelve a poner, y queda con su marca", async () => {
    await armar(TRES);
    vi.spyOn(console, "error").mockReturnValue(undefined);
    const huella = await enTusLogos();
    // Sin tocar Para empresas, la herramienta no lo ofrece.
    expect($("mesa-ficha-logo").hidden).toBe(true);
    expect(await empresasTieneElLogo()).toBe(true);
    expect($("mesa-ficha-logo").hidden).toBe(false);
    const G = await import("../../logo-guardado"), { marcaActiva } = await import("../../marca-de-empresa/marca");
    expect(marcaActiva()).toBeNull();
    G.ponerGuardado(huella);
    expect(marcaActiva()?.logo).toEqual(G.logoActual()?.logo);
  });

  it("después de Sin mi marca, Para empresas trae otra vez el logo: su cuadro ya había bajado y estaba escondido", async () => {
    await armar(TRES);
    vi.spyOn(console, "error").mockReturnValue(undefined);
    await conUnaMarca();
    // La marca puesta trae el cuadro sola, sin tocar Para empresas.
    (await import("../../marca-de-empresa/traer")).iniciarLaMarcaSiHay();
    await vi.waitFor(() => expect($("logo-poner").hidden).toBe(false), 10_000);
    await enTusLogos();
    (await import("../../marca-de-empresa/activa")).sortearSinMiMarca();
    await vi.waitFor(() => expect($("mesa-ficha-logo").hidden).toBe(true));
    expect(await empresasTieneElLogo()).toBe(true);
    expect($("logo-poner").hidden).toBe(false);
    await vi.waitFor(() => expect($("mesa-ficha-logo").hidden).toBe(false));
  });

  it("borrado de Tus logos, no queda nada que cuidar: Para empresas vuelve a su página, como dicen los Términos", async () => {
    await armar(TRES);
    vi.spyOn(console, "error").mockReturnValue(undefined);
    const huella = await enTusLogos();
    expect(await empresasTieneElLogo()).toBe(true);
    (await import("../../logo-guardado")).olvidarArchivo(huella);
    expect(await empresasTieneElLogo()).toBe(false);
  });

  it("si el navegador borró el logo que estaba puesto, Para empresas lo muestra y lo dice", async () => {
    localStorage.setItem("tinkazo.logos", JSON.stringify({ actual: "un-logo-que-ya-no-esta", m: {} }));
    await armar(TRES);
    (await import("../../marca-de-empresa/traer")).iniciarLaMarcaSiHay();
    await vi.waitFor(() => expect($("logo-poner").dataset.iAria).toBe("logoPerdido"), 10_000);
    expect(await empresasTieneElLogo()).toBe(true);
    expect($("mesa-ficha-logo").getAttribute("aria-label")).toBe($("logo-poner").getAttribute("aria-label"));
  });

  it("si la ventana de empresas no baja, el toque abre el logo, y si tampoco está, lleva a la página de las empresas", async () => {
    vi.doMock("./como-marca", () => {
      throw new TypeError("sin red");
    });
    const cuadro = vi.fn();
    try {
      await armar(TRES);
      vi.spyOn(console, "error").mockReturnValue(undefined);
      await conUnaMarca();
      $("mundo-abrir-detalles").click();
      $("mundo-empresas").click();
      $("logo-poner").addEventListener("click", (e) => {
        e.stopImmediatePropagation();
        cuadro();
      }, true);
      await vi.waitFor(() => expect(cuadro).toHaveBeenCalledTimes(1), 10_000);
      expect($("mundo-detalles").hasAttribute("open")).toBe(false);
      const sigue = vi.fn((e: Event) => e.defaultPrevented);
      $("mundo-abrir-detalles").click();
      $("logo-poner").remove();
      $("mundo-detalles").addEventListener("click", sigue);
      $("mundo-empresas").click();
      await vi.waitFor(() => expect(sigue.mock.results.map((r) => r.value as boolean)).toEqual([true, false]), 10_000);
    } finally {
      vi.doUnmock("./como-marca");
    }
  });

  it("los botones que llevan el punto de la invitación leen lo que hay que decir, y Detalles ya no es uno", async () => {
    await armar(TRES);
    const { LO_QUE_HAY_QUE_DECIR } = await import("../../juntos/lo-que-hay-que-decir");
    for (const id of ["mundo-pantalla", "mundo-cuantas", "mundo-pantalla-gente"]) expect($(id).getAttribute("aria-describedby"), id).toBe(LO_QUE_HAY_QUE_DECIR);
    expect($("mundo-abrir-detalles").hasAttribute("aria-describedby")).toBe(false);
  });

  it("apagar el sonido no toca lo que la persona eligió de la música ni de la vibración", async () => {
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { vibrate: () => true }));
    await armar(TRES);
    const { toggleSound, isMuted } = await import("../../sound"), { toggleMusic, musicOn } = await import("../../music"), { setVibracion, vibracionOn } = await import("../../vibrar");
    $("btn-sound").addEventListener("click", toggleSound);
    $("btn-music").addEventListener("click", toggleMusic);
    $("btn-vibrar").addEventListener("click", () => setVibracion(!vibracionOn()));
    // El evento pone su propia música: quedan solo los golpes del juego.
    if (musicOn()) toggleMusic();
    $("mundo-abrir-detalles").click();
    $("mundo-sonido").click();
    $("mundo-sound").click();
    expect([isMuted(), musicOn(), vibracionOn()]).toEqual([true, false, true]);
    $("mundo-sound").click();
    expect([isMuted(), musicOn(), vibracionOn()]).toEqual([false, false, true]);
    // Al cerrarla, el foco vuelve al botón que se ve.
    cerrar("mundo-lo-que-suena");
    expect(document.activeElement?.id).toBe("mundo-abrir-detalles");
  });

  it("el logo se abre con la ventana de empresas cerrada: la suya es de la página, y debajo de otra no se podría tocar", async () => {
    await armar(TRES);
    let abierta: boolean | null = null;
    await conUnaMarca();
    $("logo-poner").addEventListener("click", (e) => {
      e.stopImmediatePropagation();
      abierta = $("mundo-marca").hasAttribute("open") || $("mundo-detalles").hasAttribute("open");
    }, true);
    $("mundo-abrir-detalles").click();
    $("mundo-empresas").click();
    await vi.waitFor(() => expect(document.querySelector("#mundo-marca[open]")).not.toBeNull(), 10_000);
    $("mesa-ficha-logo").click();
    expect(abierta).toBe(false);
    // La ventana del logo le devuelve el foco a lo que lo tenía: Detalles.
    expect(document.activeElement?.id).toBe("mundo-abrir-detalles");
  });

  it("Ayuda dice primero cómo escribirnos y lleva a cómo funciona, los precios, los términos, la seguridad y la opinión: el pie no se ve en el mundo", async () => {
    await armar(TRES);
    const enlaces = (): string[][] => [...document.querySelectorAll<HTMLAnchorElement>("#mundo-como-se-usa a:not([href='#mis-sorteos'])")].map((a) => [a.textContent ?? "", a.getAttribute("href") ?? ""]);
    const delPie = (clave: string): string => document.querySelector(`footer [data-i="${clave}"]`)?.getAttribute("href") ?? "no está";
    const claves = ["navEscribinos", "navComo", "navPrecios", "navTerminos", "navSeguridad", "navFeedback"];
    await import("./como");
    $("mundo-abrir-detalles").click();
    $("mundo-ver-como").click();
    await turno();
    expect(enlaces()).toEqual(["Escribinos: hola@tinkazo.app", "Cómo funciona", "Precios", "Términos", "Seguridad", "Contanos qué mejorar"].map((dice, i) => [dice, delPie(claves[i] ?? "")]));
    cerrar("mundo-como-se-usa");
    await turno();
    $("mundo-abrir-detalles").click();
    expect($("mundo-empresas").getAttribute("href")).toBe(delPie("navEmpresas"));
    // Sin campañas prendidas no se ve en ningún lado: lleva la misma marca que en el pie (`src/styles.css`).
    expect($("mundo-empresas").hasAttribute("data-campana-enlace")).toBe(true);
    history.replaceState(history.state, "", "/?theme=dark&lang=es");
    $("mundo-idioma").click();
    // La dirección deja de pedir el de antes: al recargar no vuelve.
    expect(location.search).toBe("?theme=dark");
    history.replaceState(history.state, "", "/");
    expect($("mundo-empresas").textContent).toBe("For companies");
    $("mundo-ver-como").click();
    await turno();
    expect(enlaces().map(([dice]) => dice)).toEqual(["Write to us: hola@tinkazo.app", "How it works", "Pricing", "Terms", "Security", "Tell us what to improve"]);
  });

  it("si Ayuda no baja, lo que lleva adentro queda en Detalles y el toque no termina en nada (#854)", async () => {
    let sinRed = true;
    vi.doMock("./como", async (orig) => {
      if (sinRed) throw new TypeError("sin red");
      return orig();
    });
    try {
      await armar(TRES);
      const aMano = (): string[] => [...document.querySelectorAll<HTMLAnchorElement>("#mundo-detalles .mu-enlaces a")].map((a) => a.textContent ?? "");
      $("mundo-abrir-detalles").click();
      expect(aMano()).toEqual([]);
      $("mundo-ver-como").click();
      await vi.waitFor(() => expect(aMano()).toEqual(["Mis sorteos", "Escribinos: hola@tinkazo.app", "Cómo funciona", "Precios", "Términos", "Seguridad", "Contanos qué mejorar"]));
      expect($("mundo-detalles").hasAttribute("open")).toBe(true);
      expect(document.activeElement?.textContent).toBe("Mis sorteos");
      // Otro toque no los repite.
      $("mundo-ver-como").click();
      await turno();
      expect(aMano()).toHaveLength(7);
      sinRed = false;
    } finally {
      vi.doUnmock("./como");
    }
  });

  it("en la demostración Ayuda también se abre, sin ofrecer otro ejemplo", async () => {
    history.replaceState(null, "", "/?demo=race");
    await armar(TRES);
    await import("./como");
    $("mundo-abrir-detalles").click();
    $("mundo-ver-como").click();
    // Baja aparte: en una máquina cargada tarda más de un turno.
    await vi.waitFor(() => expect(document.getElementById("mundo-como-se-usa")?.hasAttribute("open")).toBe(true), { timeout: 5000 });
    expect($("mundo-como-ejemplo").hidden).toBe(true);
  });
});

describe("tu gente", () => {
  const linea = (): string => document.querySelector(".mu-g-arriba .mu-linea > span")?.textContent ?? "";

  it("Jugar varias veces está con las otras formas de armar la lista, si se ofrece en la página (#854)", async () => {
    await armar(TRES);
    const varias = $("mundo-varias"), deSiempre = $<HTMLButtonElement>("btn-varias"), abierto = vi.fn();
    expect(varias.closest(".mu-formas")).not.toBeNull();
    expect(varias.textContent).toBe("Jugar varias veces");
    deSiempre.addEventListener("click", (e) => {
      e.stopImmediatePropagation();
      abierto();
    }, true);
    const ponerse = async (si: boolean): Promise<void> => {
      deSiempre.hidden = !si;
      document.dispatchEvent(new Event("tinkazo:momento"));
      await turno();
    };
    await ponerse(false);
    expect(varias.hidden).toBe(true);
    await ponerse(true);
    deSiempre.disabled = false;
    await ponerse(true);
    expect(varias.hidden).toBe(!(await import("../../modos/bandera")).modesVisible());
    varias.click();
    expect(abierto).toHaveBeenCalledOnce();
  });

  it("con la lista sellada, Lista cerrada está a lo ancho y con su nombre, y dice por qué no se cambia y cuándo sí (#744)", async () => {
    await armar(TRES);
    const cerrada = $("mundo-lista-cerrada"), icono = $("mundo-gente-grande"), abre = vi.fn();
    expect([cerrada.hidden, icono.hidden]).toEqual([true, false]);
    const { app } = await import("../../state");
    app.frozen = { names: TRES, listHash: "ab", ts: 0, at: "-", prize: "Termo", round: 7, numWinners: 1 } as unknown as typeof app.frozen;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    await turno();
    // La lista cerrada se puede seguir mostrando en grande a la sala, desde la esquina de siempre.
    expect([cerrada.hidden, icono.hidden, seVe(icono), icono.getAttribute("aria-label")]).toEqual([false, false, true, "Mostrar la lista en grande"]);
    expect([cerrada.textContent, cerrada.dataset.ico]).toEqual(["Lista cerrada", "candado"]);
    // La hoja que esconde las formas de sumar gente con la lista cerrada la deja a la vista.
    expect(readFileSync(join(process.cwd(), "src/ui/mundo/despues.css"), "utf8")).toContain(".mu-formas > :not(#mundo-lista-cerrada)");
    $("btn-sala").addEventListener("click", (e) => {
      e.stopImmediatePropagation();
      abre();
    }, true);
    const porque = document.querySelector(".mu-g-arriba > .mu-linea") as HTMLElement;
    expect([porque.textContent, porque.getAttribute("role")]).toEqual(["", "status"]);
    expect(seVe(porque)).toBe(true);
    cerrada.click();
    // No abre la pantalla con el QR: la gente está ahí mismo, debajo. El QR tiene su propio botón.
    expect(abre).not.toHaveBeenCalled();
    expect(porque.textContent).toBe("Se cerró para que nadie la cambie. Al terminar se puede.");
    expect(seVe($("mundo-renglones"))).toBe(true);
    expect($("mundo-pantalla-gente").hidden).toBe(false);
    (await import("../../i18n")).setLang("en");
    await turno();
    expect(porque.textContent).toBe("It was closed so nobody can change it. You can once you finish.");
    (await import("../../i18n")).setLang("es");
    icono.click();
    expect(abre).toHaveBeenCalledOnce();
    // Con el sorteo hecho ya no espera a que termine, y tocarla de nuevo muestra la lista en grande: un botón a la vista siempre hace algo.
    app.drawn = { beacon: { round: 7, randomness: "ab", signature: "" }, winners: [0] };
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    await turno();
    expect(porque.textContent).toBe("");
    cerrada.click();
    expect(porque.textContent).toBe("");
    expect(abre).toHaveBeenCalledTimes(2);
    app.drawn = null;
    cerrada.click();
    expect(porque.textContent).not.toBe("");
    // Con otra lista por armar ya no vale.
    app.frozen = null;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    await turno();
    expect(porque.textContent).toBe("");
  });

  it("Que lo vean en su celular está en Tu gente, con todas sus letras, y en la compu además arriba, en Pantalla", async () => {
    await armar(TRES);
    expect(seVe($("mundo-pantalla"))).toBe(true);
    expect($("mundo-pantalla-gente").closest(".mu-g-arriba")).not.toBeNull();
    expect($("mundo-pantalla-gente").textContent).toBe("Que lo vean en su celular");
  });

  it("en el ejemplo no se ofrece sumar gente ni editar la lista, que no se puede: va Sortear con mi lista, hasta que se sella", async () => {
    await armar(TRES);
    const deSiempre = ["mundo-pegar", "mundo-con-qr", "mundo-archivo", "mundo-gente-texto"], mia = $("mundo-mi-lista");
    expect(mia.hidden).toBe(true);
    // Quien estaba editando todo como texto vuelve a los renglones: ahí no se puede escribir.
    $("mundo-gente-texto").click();
    expect($("momento-lista").classList.contains("mu-texto")).toBe(true);
    $<HTMLTextAreaElement>("ta").readOnly = true;
    document.body.dataset.ensayo = "1";
    await turno();
    expect(deSiempre.filter((id) => !$(id).hidden)).toEqual([]);
    expect($("momento-lista").classList.contains("mu-texto")).toBe(false);
    expect(mia.hidden).toBe(false);
    expect(mia.textContent).toBe("Sortear con mi lista");
    // Pintar de nuevo no cambia nada de lo que el mundo mira: al sacar una clase que ya no estaba se pintaba sin parar, y la página no volvía.
    const cambios: (string | null)[] = [], ojo = new MutationObserver((ms) => void cambios.push(...ms.map((m) => m.attributeName)));
    for (const e of [$("momento-lista"), document.body]) ojo.observe(e, { attributes: true });
    for (let i = 0; i < 3; i++) {
      document.dispatchEvent(new CustomEvent("tinkazo:patrocinio"));
      await turno();
    }
    ojo.disconnect();
    expect(cambios).toEqual([]);
    // Es el botón del final del ejemplo, que sale de él.
    const sale = vi.fn();
    $("ens-mio").addEventListener("click", sale);
    mia.click();
    expect(sale).toHaveBeenCalledTimes(1);
    const { app } = await import("../../state");
    app.frozen = { names: TRES, listHash: "ab", ts: 0, at: "-", prize: "Termo", round: 7, numWinners: 1 } as unknown as typeof app.frozen;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    await turno();
    expect(mia.hidden).toBe(true);
    app.frozen = null;
  });

  it("en la cabecera de la lista, que acá no se ve, no queda nada para tocar sin su botón en el mundo", async () => {
    await armar(TRES);
    // La lista en grande tiene el suyo (mundo-gente-grande). Si se suma otro a esa cabecera, el mundo tiene que darle un lugar.
    expect([...$("lista-cab").querySelectorAll("button, a, input, select")].map((b) => b.id)).toEqual(["btn-sala", "btn-invitar"]);
    expect($("mundo-gente-grande")).not.toBeNull();
    // Que lo vean en su celular (`../../juntos/mundo/boton.ts`).
    expect($("mundo-pantalla-gente")).not.toBeNull();
  });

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
    // Un texto larguísimo sin comas no es un nombre: queda en el campo, y se dice.
    await mandar(campo, "a".repeat(121));
    expect(renglones()).toEqual(TRES);
    expect(campo.value).toHaveLength(121);
    expect(linea()).toBe("Es muy largo para un nombre.");
  });

  it("lo que no es un nombre dice por qué no entró, y el siguiente nombre borra ese aviso", async () => {
    await armar(TRES);
    const campo = $<HTMLInputElement>("mundo-nombre");
    await mandar(campo, "X");
    expect(renglones()).toEqual(TRES);
    expect(campo.value).toBe("X");
    expect(linea()).toBe("Un nombre lleva al menos 2 letras.");
    await mandar(campo, "Nora Paz, X");
    expect(renglones()).toEqual([...TRES, "Nora Paz"]);
    expect(campo.value).toBe("X");
    expect(linea()).toBe("Un nombre lleva al menos 2 letras.");
    await mandar(campo, "Ximena");
    expect(linea()).toBe("");
  });

  it("con 180 personas la lista es una sola parada del Tab, y entre ellas se pasa con las flechas y se sacan con Supr", async () => {
    await armar(Array.from({ length: 180 }, (_, i) => `Persona ${i}`));
    const sacar = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>("#mundo-renglones .mu-fuera")];
    const paradas = (): number[] => sacar().flatMap((b, i) => (b.tabIndex === 0 ? [i] : []));
    const foco = (): number => sacar().indexOf(document.activeElement as HTMLButtonElement);
    expect(sacar()).toHaveLength(180);
    expect(paradas()).toEqual([0]);
    expect($("mundo-renglones").getAttribute("aria-label")).toBe("Tu gente");
    expect(document.getElementById($("mundo-renglones").getAttribute("aria-describedby") ?? "")?.textContent).toBe("Usá las flechas de arriba y abajo");
    sacar()[0]?.focus();
    for (const [tecla, va] of [["ArrowDown", 1], ["ArrowDown", 2], ["ArrowUp", 1], ["End", 179], ["ArrowDown", 179], ["Home", 0], ["ArrowUp", 0], ["ArrowDown", 1]] as const) {
      flecha(tecla, sacar()[foco()]);
      expect([foco(), paradas()], tecla).toEqual([va, [va]]);
    }
    flecha("Delete", sacar()[1]);
    await turno();
    expect(renglones()).toHaveLength(179);
    expect(renglones()[1]).toBe("Persona 2");
    expect([foco(), paradas()]).toEqual([1, [1]]);
    // Si se va el de la parada por otro lado, sigue habiendo una.
    await escribir(["Ana Rojas", "Beto Mamani"]);
    expect(paradas()).toEqual([0]);
  });

  it("una tecla que queda apretada saca a una sola persona, y las flechas apretadas sí siguen", async () => {
    await armar([...TRES, "Diego Flores"]);
    const foco = (): Element | null => document.activeElement;
    // El navegador repite la tecla, y con Enter repite también el toque del botón, salvo que la repetición quede parada.
    const apretada = async (key: string): Promise<boolean> => {
      const e = new KeyboardEvent("keydown", { key, repeat: true, bubbles: true, cancelable: true });
      const sigue = foco()?.dispatchEvent(e) ?? false;
      await turno();
      return sigue;
    };
    document.querySelector<HTMLElement>("#mundo-renglones .mu-fuera")?.focus();
    flecha("Delete", foco() ?? undefined);
    await turno();
    for (const tecla of ["Delete", "Backspace", "Enter", "Delete"]) expect(await apretada(tecla), tecla).toBe(false);
    expect(renglones()).toEqual(["Beto Mamani", "Carla Suarez", "Diego Flores"]);
    await apretada("ArrowDown");
    await apretada("ArrowDown");
    expect(foco()?.getAttribute("aria-label")).toBe("Sacar a Diego Flores");
    $("mundo-gente-deshacer").click();
    await turno();
    expect(renglones()).toEqual([...TRES, "Diego Flores"]);
  });

  it("dos toques al mismo renglón, o alguien que ya se fue por otro lado, no dejan a Deshacer sin nada que traer", async () => {
    await armar(TRES);
    const fuera = (i: number): HTMLElement | undefined => document.querySelectorAll<HTMLElement>("#mundo-renglones .mu-fuera")[i];
    const b = fuera(1);
    b?.click();
    b?.click();
    await turno();
    expect(renglones()).toEqual(["Ana Rojas", "Carla Suarez"]);
    $("mundo-gente-deshacer").click();
    await turno();
    expect(renglones()).toEqual(TRES);
    // Y vuelta a sacar: la marca del renglón que se iba no quedó en el nuevo.
    fuera(1)?.click();
    await turno();
    expect(renglones()).toEqual(["Ana Rojas", "Carla Suarez"]);
    // Mientras Carla sale, la lista cambia por otro lado y ya no está.
    fuera(1)?.click();
    $<HTMLTextAreaElement>("ta").value = "Ana Rojas\nNora Paz";
    $("ta").dispatchEvent(new Event("input", { bubbles: true }));
    await turno();
    expect(renglones()).toEqual(["Ana Rojas", "Nora Paz"]);
    expect($("mundo-gente-deshacer").hidden).toBe(true);
    expect(linea()).toBe("");
  });

  it("con el dedo, el lector no oye nada de flechas: se pasa deslizando", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("coarse") || q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    await armar(TRES);
    expect($("mundo-renglones").getAttribute("aria-label")).toBe("Tu gente");
    expect($("mundo-renglones").hasAttribute("aria-describedby")).toBe(false);
    expect(document.querySelectorAll("#mundo-renglones .mu-fuera")).toHaveLength(3);
  });

  it("un texto demasiado largo para un nombre se avisa mientras se escribe, y el aviso se va al acortarlo", async () => {
    await armar(TRES);
    const escribiendo = (dice: string): void => {
      $<HTMLInputElement>("mundo-nombre").value = dice;
      $("mundo-nombre").dispatchEvent(new Event("input", { bubbles: true }));
    };
    escribiendo("Nora Paz, X");
    expect(linea()).toBe("");
    escribiendo(`Nora Paz, ${"a".repeat(121)}`);
    expect(linea()).toBe("Es muy largo para un nombre.");
    escribiendo("Nora Paz");
    expect(linea()).toBe("");
  });

  it("una sola letra se avisa al dejar de escribir y no en cada nombre que empieza, y desde el toque de Sortear ya no se dice nada", async () => {
    await armar(TRES);
    const pausas: Array<() => void> = [], dejar = globalThis.setTimeout;
    // La pausa se corre a mano: lo que la página deja para dentro de más de un segundo es solo eso.
    vi.stubGlobal("setTimeout", (f: () => void, ms = 0) => (ms === 1500 ? (pausas.push(f), dejar(() => undefined, 0)) : dejar(f, ms)));
    const escribiendo = (dice: string): void => {
      $<HTMLInputElement>("mundo-nombre").value = dice;
      $("mundo-nombre").dispatchEvent(new Event("input", { bubbles: true }));
    };
    const parar = (): void => pausas.splice(0).at(-1)?.();
    escribiendo("J");
    expect(linea()).toBe("");
    parar();
    expect(linea()).toBe("Un nombre lleva al menos 2 letras.");
    escribiendo("Ju");
    expect(linea()).toBe("");
    parar();
    expect(linea()).toBe("");
    escribiendo("Nora Paz, X");
    parar();
    expect(linea()).toBe("Un nombre lleva al menos 2 letras.");
    escribiendo("");
    parar();
    expect(linea()).toBe("");
    // Se tocó Sortear antes de la pausa: ese momento no se interrumpe.
    escribiendo("J");
    const { marcarTocoSellar } = await import("../logo-a-tiempo");
    marcarTocoSellar(true);
    parar();
    expect(linea()).toBe("");
    marcarTocoSellar(false);
  });

  it("lo que se avisa al escribir no se lleva a Deshacer ni lo que pasó, y se va solo él", async () => {
    await armar(TRES);
    const campo = $<HTMLInputElement>("mundo-nombre"), volver = $("mundo-gente-deshacer");
    const escribiendo = (dice: string): void => {
      campo.value = dice;
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    };
    await mandar(campo, "Diego Flores, Nora Paz");
    expect([linea(), volver.hidden]).toEqual(["Entraron 2 nombres", false]);
    escribiendo("a".repeat(121));
    expect([linea(), volver.hidden]).toEqual(["Entraron 2 nombres. Es muy largo para un nombre.", false]);
    // Tampoco al intentar sumarlo, ni con uno que ya está.
    await mandar(campo, "X");
    expect([linea(), volver.hidden]).toEqual(["Entraron 2 nombres. Un nombre lleva al menos 2 letras.", false]);
    await mandar(campo, "Ana Rojas");
    expect([linea(), volver.hidden]).toEqual(["Entraron 2 nombres. Ana Rojas ya está", false]);
    escribiendo("");
    expect([linea(), volver.hidden]).toEqual(["Entraron 2 nombres", false]);
    // El campo se vacía solo al sumar: el aviso que sigue sale igual.
    escribiendo("a".repeat(121));
    await mandar(campo, "Eva Luna");
    expect([linea(), volver.hidden]).toEqual(["", true]);
    escribiendo("a".repeat(121));
    expect(linea()).toBe("Es muy largo para un nombre.");
  });

  it("lo que se estaba escribiendo se guarda también cuando la página queda atrás: el celular la puede cerrar ahí sin avisar", async () => {
    await armar(TRES);
    $<HTMLInputElement>("mundo-nombre").value = "Diego";
    $("mundo-premio-mas").click();
    $<HTMLInputElement>("mundo-premio-nombre").value = "Cena para dos";
    $("mundo-premio-nombre").dispatchEvent(new Event("input", { bubbles: true }));
    const guardado = (): Array<string | null> => ["nombre", "premio-nombre"].map((k) => sessionStorage.getItem(`tinkazo.mundo-${k}`));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(guardado()).toEqual([null, null]);
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    try {
      document.dispatchEvent(new Event("visibilitychange"));
    } finally {
      delete (document as unknown as Record<string, unknown>).hidden;
    }
    expect(guardado()).toEqual(["Diego", "Cena para dos"]);
  });

  it("sumar dice Sumar", async () => {
    await armar(TRES);
    const b = document.querySelector<HTMLElement>(".mu-escribe button");
    expect([b?.textContent, b?.getAttribute("aria-label")]).toEqual(["Sumar", null]);
  });

  it("el nombre a medio escribir sigue ahí después de ir a Mis sorteos y volver, y sellado ya no", async () => {
    await armar(TRES);
    const campo = (): HTMLInputElement => $<HTMLInputElement>("mundo-nombre");
    const irA = async (tab: string): Promise<void> => {
      document.body.dataset.tab = tab;
      await turno();
    };
    campo().value = "Nora";
    await irA("historial");
    expect(document.getElementById("mundo-nombre")).toBeNull();
    await irA("nuevo");
    expect(campo().value).toBe("Nora");
    // Ya sumado no vuelve.
    await mandar(campo(), "Nora");
    await irA("historial");
    await irA("nuevo");
    expect(campo().value).toBe("");
    // Al irse a entrar con la cuenta la página se va sin desarmar nada.
    campo().value = "Diego";
    window.dispatchEvent(new Event("pagehide"));
    expect(sessionStorage.getItem("tinkazo.mundo-nombre")).toBe("Diego");
    const { app } = await import("../../state");
    app.frozen = { names: TRES } as unknown as typeof app.frozen;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    await turno();
    expect(sessionStorage.getItem("tinkazo.mundo-nombre")).toBeNull();
    app.frozen = null;
  });

  it("en el celular, si lo escrito no es un nombre Listo deja la ventana con el porqué, y el toque que sigue la cierra", async () => {
    ancho = 390;
    await armar(TRES);
    $("mundo-cuantas").click();
    $<HTMLInputElement>("mundo-nombre").value = "X";
    const listo = document.querySelector<HTMLElement>("#mundo-gente > .mu-tecla");
    listo?.click();
    await turno();
    expect($("mundo-gente").hasAttribute("open")).toBe(true);
    expect(linea()).toBe("Un nombre lleva al menos 2 letras.");
    listo?.click();
    await turno();
    expect($("mundo-gente").hasAttribute("open")).toBe(false);
  });

  it("en el celular, una lista larga arma sus renglones recién al abrir Tu gente, y ahí están todos y al día", async () => {
    ancho = 390;
    await armar(TRES);
    const muchas = Array.from({ length: 300 }, (_, i) => `Persona ${i}`);
    await escribir(muchas);
    expect($("mundo-cuantas").textContent).toBe("300");
    // Con la ventana cerrada no se arma nada para nadie.
    expect(renglones().length).toBeLessThan(10);
    $("mundo-cuantas").click();
    expect(renglones()).toEqual(muchas);
    expect(document.querySelector("#mundo-gente .mu-num")?.textContent).toBe("300");
    // Abierta, sigue al día.
    await mandar($<HTMLInputElement>("mundo-nombre"), "Nora Paz");
    expect(renglones()).toEqual([...muchas, "Nora Paz"]);
    document.querySelector<HTMLElement>("#mundo-gente .mu-cerrar")?.click();
    await turno();
    await escribir(muchas.slice(0, 100));
    $("mundo-cuantas").click();
    expect(renglones()).toEqual(muchas.slice(0, 100));
    document.querySelector<HTMLElement>("#mundo-renglones .mu-fuera")?.click();
    await turno();
    expect(renglones()).toEqual(muchas.slice(1, 100));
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

  it("el 1 de la ventana es el 1 en todos lados: en lo sellado, en el show que sale último, en las bases y al medio del podio", async () => {
    const { lugarDelProximoShow, renglonesDePremios } = await import("../orden-de-premios"), { premioDeLugarEn } = await import("../lugares-de-meta");
    const { premioActual } = await import("../premios"), { podiosDe } = await import("../../games/tres/fiesta/pasos");
    const gente = Array.from({ length: 12 }, (_, i) => `Persona ${i + 1}`), DIEZ = ["Bici", "Gorra", "Termo", "Taza", "Libro", "Polera", "Mochila", "Buzo", "Parlante", "Llavero"];
    for (const suma of [["Bici", "Gorra", "Termo"], ["Bici", "Gorra", "Gorra"], DIEZ]) {
      for (const f of soltar) f();
      await armar(gente);
      $("mundo-premio-mas").click();
      for (const p of suma) await sumar(p);
      expect(orden(), suma.join()).toEqual([...new Set(suma)]);
      expect(document.querySelector<HTMLElement>("#mundo-premios .mu-el-uno")?.textContent).toBe("El 1 es el mayor y sale al final");
      const sellado = premioActual(), n = suma.length;
      expect(suma.map((_, i) => premioDeLugarEn(sellado, i + 1))).toEqual(suma);
      // De a uno sale primero el de número más alto y al final el 1.
      expect(Array.from({ length: n }, (_, vistos) => (lugarDelProximoShow(n, vistos, sellado) ?? -1) + 1)).toEqual(suma.map((_, i) => n - i));
      expect(renglonesDePremios(sellado, "{n}. {premio}")).toEqual(suma.map((p, i) => `${i + 1}. ${p}`));
      await listo();
    }
    // Los lugares del podio van del 1 para abajo: el 1 al medio y en lo más alto.
    const [uno, ...otros] = podiosDe(3);
    expect(uno?.x).toBe(0);
    for (const p of otros) expect(p.y).toBeLessThan(uno?.y ?? 0);
  });

  it("los que se eligen antes de tener gente no se pierden: entran de a uno por persona, y se dice", async () => {
    await armar();
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Bici", "Taza", "Libro"]) await sumar(p);
    await listo();
    expect(repisa()).toEqual(["Termo", "Bici", "Taza", "Libro", "Premio"]);
    await escribir(TRES.slice(0, 1));
    await escribir(TRES.slice(0, 2));
    // Quedan los de arriba, que son los mayores.
    expect(repisa()).toEqual(["Termo", "Bici", "Premio"]);
    expect(ganan()).toBe("2");
    // Cuáles son queda dicho arriba de la tecla mientras esperen, y no unos segundos: quien sella sabe qué queda afuera.
    expect(junto()).toBe("Esperan gente: Taza, Libro.");
    await escribir(TRES);
    expect(repisa()).toEqual(["Termo", "Bici", "Taza", "Premio"]);
    expect(ganan()).toBe("3");
    expect(junto()).toBe("Esperan gente: Libro.");
    expect(document.querySelector(".mu-dice")?.textContent).toBe("De vuelta: Taza.");
    await escribir([...TRES, "Diego Flores", "Elena Condori"]);
    expect(repisa()).toEqual(["Termo", "Bici", "Taza", "Libro", "Premio"]);
    expect(junto()).toBe("");
    expect(document.querySelector(".mu-dice")?.textContent).toBe("De vuelta: Libro.");
    // Uno que se saca a mano no vuelve solo.
    $("mundo-premio-mas").click();
    document.querySelector<HTMLElement>('.mu-orden li:last-child [data-hace="menos"]')?.click();
    await turno();
    await escribir([...TRES, "Diego Flores", "Elena Condori", "Franco Paz"]);
    expect(repisa()).toEqual(["Termo", "Bici", "Taza", "Premio"]);
  });

  it("con la ventana de los premios cerrada, arriba de la tecla se dice que en los celulares algunos van más cortos. Si no entra, se dice una vez arriba de todo", async () => {
    await armar(TRES);
    $("mundo-premio-mas").click();
    for (const que of ["Canasta con vino, quesos y un regalo sorpresa de la tienda", "Mochila con todo lo que hace falta para el curso adentro", "Entrada doble al cine con pochoclo y refresco para los dos"]) await sumar(que);
    await listo();
    const dice = "En los celulares, algunos premios van más cortos.";
    await vi.waitFor(() => expect(junto()).toBe(dice), { timeout: 3_000 });
    // Lo que manda es si entra, no cuánto mide la pantalla.
    for (const alto of [600, 360, 800]) {
      vi.stubGlobal("innerHeight", alto);
      window.dispatchEvent(new Event("resize"));
      expect(junto(), String(alto)).toBe(dice);
    }
    // Con todo lo demás ya no entra: lo taparía la tecla.
    const mide = vi.spyOn($("mundo-escena"), "getBoundingClientRect").mockReturnValue({ bottom: 30 } as DOMRect), arriba = document.querySelector(".mu-dice") as HTMLElement;
    // Ya se había leído: no se repite arriba.
    window.dispatchEvent(new Event("resize"));
    expect([junto(), arriba.textContent]).toEqual(["", ""]);
    // Uno que no se leyó, sí, una sola vez. Con la ventana abierta lo dice ella, y arriba espera a que se cierre.
    const corta = $("prize-corto"), sinNombre = "Son muchos premios distintos: 3 van a salir sin nombre en los celulares.";
    $("mundo-premio-mas").click();
    corta.dataset.afuera = sinNombre;
    window.dispatchEvent(new Event("resize"));
    expect(arriba.textContent).toBe("");
    await listo();
    await vi.waitFor(() => expect(arriba.textContent).toBe(sinNombre), { timeout: 3_000 });
    expect(junto()).toBe("");
    arriba.textContent = "";
    window.dispatchEvent(new Event("resize"));
    expect(arriba.textContent).toBe("");
    corta.dataset.afuera = dice;
    mide.mockRestore();
    window.dispatchEvent(new Event("resize"));
    expect(junto()).toBe(dice);
    // Sin nada que acortar, no dice nada.
    document.querySelector<HTMLElement>("#mundo-premio-mas")?.click();
    for (let i = 0; i < 2; i++) {
      document.querySelector<HTMLElement>('.mu-orden li:last-child [data-hace="menos"]')?.click();
      await turno();
    }
    await vi.waitFor(() => expect(junto()).toBe(""), { timeout: 3_000 });
  });

  it("en la repisa, un premio largo muestra también cómo termina: los vales que solo cambian el monto no se leen iguales", async () => {
    await armar(TRES);
    for (const n of [100, 50]) await sumar(`Vale de compra en la librería por ${n} Bs`);
    await sumar("Termo");
    await listo();
    expect([...document.querySelectorAll("#mundo-repisa .mu-partido")].map((x) => x.lastElementChild?.textContent)).toEqual(["por 100 Bs", "por 50 Bs"]);
    expect(repisa()).toEqual(["Vale de compra en la… por 100 Bs", "Vale de compra en la… por 50 Bs", "Termo", "Premio"]);
    // El lector oye el premio entero.
    expect(document.querySelector("#mundo-repisa .mu-premio")?.getAttribute("aria-label")).toContain("Vale de compra en la librería por 100 Bs");
  });

  it("un toque afuera cierra la ventana, y el segundo clic de quien hace doble clic para abrirla no", async () => {
    await armar(TRES);
    const v = $("mundo-premios"), abierta = (): boolean => v.hasAttribute("open");
    v.getBoundingClientRect = () => ({ left: 400, right: 900, top: 100, bottom: 700 }) as DOMRect;
    const tocar = (x: number, detail: number): void => {
      const donde = { bubbles: true, clientX: x, clientY: 300 };
      v.dispatchEvent(new MouseEvent("pointerdown", donde));
      v.dispatchEvent(new MouseEvent("pointerup", donde));
      v.dispatchEvent(new MouseEvent("click", { ...donde, detail }));
    };
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 200, clientY: 300 }));
    $("mundo-premio-mas").click();
    tocar(200, 2);
    expect(abierta()).toBe(true);
    // Firefox y Safari vuelven a contar desde uno.
    tocar(200, 1);
    expect(abierta()).toBe(true);
    // En su borde, adentro, tampoco.
    tocar(500, 1);
    expect(abierta()).toBe(true);
    tocar(60, 1);
    await vi.waitFor(() => expect(abierta()).toBe(false));
  });

  it("los que esperan gente están dichos en su ventana, y se sacan con un toque", async () => {
    await armar();
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Bici", "Taza", "Libro"]) await sumar(p);
    // Llega gente con la ventana abierta: lo dice ahí, donde se ve.
    await escribir(TRES.slice(0, 2));
    expect(orden()).toEqual(["Termo", "Bici"]);
    const espera = document.querySelector("#mundo-premios .mu-esperan") as HTMLElement;
    expect(espera.getAttribute("role")).toBe("status");
    expect(espera.firstElementChild?.textContent).toBe("Entran 2 premios, uno por persona. Esperan gente: Taza, Libro.");
    expect(seVe($("mundo-premios-quitar"))).toBe(true);
    // Uno vuelve con la ventana abierta, y se dice ahí mismo.
    await escribir(TRES);
    expect(orden()).toEqual(["Termo", "Bici", "Taza"]);
    expect(document.querySelector("#mundo-premios .mu-linea:not(.mu-esperan) > span")?.textContent).toBe("De vuelta: Taza.");
    $("mundo-premios-quitar").click();
    await turno();
    expect(espera.firstElementChild?.textContent).toBe("");
    expect(seVe($("mundo-premios-quitar"))).toBe(false);
    expect($("mundo-premios").contains(document.activeElement)).toBe(true);
    expect(junto()).toBe("");
    await escribir([...TRES, "Diego Flores", "Elena Condori"]);
    expect(orden()).toEqual(["Termo", "Bici", "Taza"]);
  });

  it("si un premio trae un dato de una persona, se ve en su renglón y arriba de la tecla, y se va cuando deja de pasar", async () => {
    await armar(TRES);
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Cena con nora@example.org"]) await sumar(p);
    const avisos = (): string[] => [...document.querySelectorAll("#mundo-premios-orden .mu-publica")].map((p) => p.textContent ?? "");
    // El aviso sale al dejar de escribir.
    await vi.waitFor(() => expect(avisos()).toEqual(["", "Todos van a ver ese correo."]), 5000);
    const renglon = $("mundo-premios-orden").children[1] as HTMLElement, aviso = renglon.querySelector(".mu-publica") as HTMLElement;
    expect(aviso.getAttribute("role")).toBe("status");
    expect(renglon.querySelector("input")?.getAttribute("aria-describedby")).toBe(aviso.id);
    await listo();
    expect(junto()).toBe("Cena con nora@example.org. Todos van a ver ese correo.");
    expect(seVe($("mundo-junto"))).toBe(true);
    // En un orden de turnos no hay premio que publicar.
    const modo = async (m: string): Promise<void> => {
      $("modo-botones").dataset.modo = m;
      $("turnos-opcion").dispatchEvent(new CustomEvent("tinkazo:modo"));
      await turno();
    };
    await modo("turnos");
    expect(junto()).toBe("");
    await modo("sorteo");
    await vi.waitFor(() => expect(junto()).toContain("ese correo"), 5000);
    $("mundo-premio-mas").click();
    const input = $("mundo-premios-orden").querySelectorAll("input")[1] as HTMLInputElement;
    input.value = "Cena para dos";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await turno();
    expect(avisos()).toEqual(["", ""]);
    expect(input.hasAttribute("aria-describedby")).toBe(false);
    expect(junto()).toBe("");
  });

  it("los que esperan gente siguen esperando después de ir a Mis sorteos y volver, y ninguno aparece dos veces", async () => {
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
    // Recargar: los guarda y los repone uno solo, la mesa. Antes los reponían los dos.
    (await import("../participants")).guardarBorrador();
    const alIrse = sessionStorage.getItem("tinkazo.borrador") ?? "";
    for (const f of soltar) f();
    await armar([], true, async () => {
      sessionStorage.setItem("tinkazo.borrador", alIrse);
      (await import("../participants")).reponerBorrador();
    });
    expect(repisa()).toEqual(["Termo", "Bici", "Taza", "Premio"]);
    await escribir([...TRES, "Diego Flores"]);
    expect(repisa()).toEqual(["Termo", "Bici", "Taza", "Libro", "Premio"]);
  });

  it("cambiar los que se ven no pierde los que esperan gente", async () => {
    await armar();
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Bici", "Taza"]) await sumar(p);
    await listo();
    await escribir(TRES.slice(0, 2));
    expect(repisa()).toEqual(["Termo", "Bici", "Premio"]);
    $("mundo-premio-mas").click();
    const ultimo = document.querySelector<HTMLInputElement>("#mundo-premios-orden li:last-child input") as HTMLInputElement;
    ultimo.value = "Gorra";
    ultimo.dispatchEvent(new Event("change", { bubbles: true }));
    await turno();
    await listo();
    expect(repisa()).toEqual(["Termo", "Gorra", "Premio"]);
    await escribir(TRES);
    expect(repisa()).toEqual(["Termo", "Gorra", "Taza", "Premio"]);
  });

  it.each([
    // Los que se veían son los dos primeros lugares.
    [["Gorra"], ["Gorra", "Gorra", "Termo", "Termo"], "1.er premio: Gorra, 2.º premio: Gorra, 3.er premio: Termo, 4.º premio: Termo"],
    // Y si vuelven a decir todos lo mismo se sella un solo premio para todos, como siempre.
    [["Gorra", "Termo"], ["Termo", "", "", ""], "Termo"],
  ])("con cuatro premios iguales y dos personas, cambiarlos por %j no deja sin nombre a los que esperan gente", async (nombres, lugares, sellado) => {
    await armar();
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Termo", "Termo", "Termo"]) await sumar(p);
    await listo();
    await escribir(TRES.slice(0, 2));
    expect(ganan()).toBe("2");
    for (const nombre of nombres) {
      $("mundo-premio-mas").click();
      const unico = document.querySelector<HTMLInputElement>("#mundo-premios-orden li input") as HTMLInputElement;
      unico.value = nombre;
      unico.dispatchEvent(new Event("change", { bubbles: true }));
      await turno();
      await listo();
    }
    await escribir([...TRES, "Diego Flores"]);
    expect(ganan()).toBe("4");
    const { premiosDeLosCampos, premioActual } = await import("../premios");
    expect(premiosDeLosCampos()).toEqual(lugares);
    expect(premioActual()).toBe(sellado);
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
    // El de arriba es el 1, también en lo que se sella.
    expect(premio()).toBe("20 USDC");
    expect((await import("../premios")).premiosDeLosCampos()).toEqual(["20 USDC", "Bici"]);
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
    // Con dos distintos, cuál es el mayor queda dicho debajo.
    expect(document.querySelector<HTMLElement>("#mundo-premios .mu-el-uno")?.hidden).toBe(false);
    const { premiosDeLosCampos } = await import("../premios");
    expect(premiosDeLosCampos()).toEqual(["Termo", "Termo", "Bici"]);
    expect(repisa()).toEqual(["Termo", "Bici", "Premio"]);
    // La mesa los lee del mismo lugar.
    expect([...document.querySelectorAll<HTMLInputElement>("#momento-premios-filas input")].map((i) => i.value)).toEqual(["Termo", "Bici"]);
  });

  it("con los ganadores ya en el tope y sin premio escrito, el primer premio les pone nombre, y otro más no entra", async () => {
    await armar(TRES);
    $<HTMLInputElement>("nw").value = "3";
    $("nw").dispatchEvent(new Event("change", { bubbles: true }));
    await turno();
    $("mundo-premio-mas").click();
    expect(orden()).toEqual([""]);
    await sumar("Termo");
    expect(orden()).toEqual(["Termo"]);
    // Todos iguales: no hay mayor.
    expect(document.querySelector<HTMLElement>("#mundo-premios .mu-el-uno")?.hidden).toBe(true);
    expect([premio(), ganan()]).toEqual(["Termo", "3"]);
    for (const p of ["Bici", "Termo"]) await sumar(p);
    expect(orden()).toEqual(["Termo"]);
    expect(ganan()).toBe("3");
    expect(document.querySelector("#mundo-premios .mu-linea")?.textContent).toContain("Hay 3 personas");
  });

  it("el premio a medio escribir sigue ahí después de ir a Mis sorteos y volver, y Listo lo suma", async () => {
    await armar(TRES);
    $("mundo-premio-mas").click();
    buscar("Cena para dos");
    for (const tab of ["historial", "nuevo"]) {
      document.body.dataset.tab = tab;
      await turno();
    }
    $("mundo-premio-mas").click();
    expect($<HTMLInputElement>("mundo-premio-nombre").value).toBe("Cena para dos");
    await listo();
    expect(repisa()).toEqual(["Cena para dos", "Premio"]);
    // Una búsqueda que terminó en un toque del estante no se guarda.
    $("mundo-premio-mas").click();
    buscar("Taza");
    document.querySelector<HTMLElement>('[data-cosa="taza"]')?.click();
    document.body.dataset.tab = "historial";
    await turno();
    expect(sessionStorage.getItem("tinkazo.mundo-premio-nombre")).toBeNull();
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

  it("la ventana se abre desde el primer premio, aunque se haya cerrado más abajo", async () => {
    await armar(TRES);
    $("mundo-premio-mas").click();
    const cuerpo = document.querySelector("#mundo-premios .mu-v-cuerpo") as HTMLElement;
    cuerpo.scrollTop = 300;
    document.querySelector<HTMLElement>("#mundo-premios .mu-cerrar")?.click();
    await turno();
    $("mundo-premio-mas").click();
    expect(cuerpo.scrollTop).toBe(0);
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

describe("el juego de cada premio", () => {
  const cartas = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>("#mundo-premios-orden .cj-carta")];
  const juegos = (): (string | undefined)[] => cartas().map((c) => c.dataset.juego);
  const op = (g: string): HTMLButtonElement | null => document.querySelector(`#mundo-premios .cj-tira [data-juego="${g}"]`);
  const cuatro = async (): Promise<void> => {
    await armar([...TRES, "Diego Flores"]);
    $("mundo-premio-mas").click();
  };

  it("con un solo premio no hay nada que elegir ahí, y con más, todos salen con el del sorteo", async () => {
    await cuatro();
    await sumar("Termo");
    expect(cartas()).toEqual([]);
    await sumar("Bici");
    expect(juegos()).toEqual(["race", "race"]);
    expect(cartas()[0]?.getAttribute("aria-label")).toBe("Termo: se juega con Carrera de llamas. Cambiar de juego");
  });

  it("un toque abre la tira, otro elige el de ese premio, y elegir el de todos lo suelta", async () => {
    await cuatro();
    for (const p of ["Termo", "Bici"]) await sumar(p);
    cartas()[1]?.click();
    expect(op("race")?.getAttribute("aria-pressed")).toBe("true");
    op("sapo")?.click();
    expect(document.querySelector(".cj-tira")).toBeNull();
    expect(juegos()).toEqual(["race", "sapo"]);
    expect(document.activeElement).toBe(cartas()[1]);
    // No entra en lo que se sella ni cambia el juego del sorteo.
    expect(premio()).not.toContain("apo");
    expect(elegidos).toEqual([]);
    // Con el foco en la carta, las flechas pasan de juego.
    flecha("ArrowLeft", cartas()[1]);
    expect(juegos()).toEqual(["race", "race"]);
    expect(sessionStorage.getItem("tinkazo.juego-por-premio")).toBeNull();
  });

  it("el juego va con su premio aunque cambie de lugar o de nombre", async () => {
    await cuatro();
    for (const p of ["Termo", "Bici"]) await sumar(p);
    cartas()[1]?.click();
    op("trompo")?.click();
    flecha("ArrowUp", document.querySelectorAll("#mundo-premios-orden .mu-asa")[1]);
    await turno();
    expect(orden()).toEqual(["Bici", "Termo"]);
    expect(juegos()).toEqual(["trompo", "race"]);
    const nombre = document.querySelector<HTMLInputElement>("#mundo-premios-orden input") as HTMLInputElement;
    nombre.value = "Bicicleta";
    nombre.dispatchEvent(new Event("change", { bubbles: true }));
    await turno();
    expect(juegos()).toEqual(["trompo", "race"]);
  });

  it("el que no entra con toda la gente se ofrece donde ya entra: para el segundo premio juega uno menos", async () => {
    await armar(Array.from({ length: 15 }, (_, i) => `Persona ${i + 1}`));
    await import("./como");
    $("mundo-premio-mas").click();
    for (const p of ["Termo", "Bici"]) await sumar(p);
    // Bici, el 2, sale primero: ahí juegan todos.
    cartas()[1]?.click();
    expect(op("trompo")).toBeNull();
    cartas()[1]?.click();
    cartas()[0]?.click();
    op("trompo")?.click();
    expect(juegos()).toEqual(["trompo", "race"]);
    // El juego de la tarjeta es ese mismo.
    expect([...document.querySelectorAll('#mundo-como-salen [data-modo="deAUno"] .mu-osc')].map((i) => i.getAttribute("src"))).toEqual(["/juegos/carta/race.webp", "/juegos/carta/trompo.webp"]);
  });

  it("Escape cierra la tira y no la ventana", async () => {
    await cuatro();
    for (const p of ["Termo", "Bici"]) await sumar(p);
    cartas()[0]?.click();
    const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    document.activeElement?.dispatchEvent(e);
    // Sin esto el navegador cierra la ventana entera.
    expect(e.defaultPrevented).toBe(true);
    expect(document.querySelector(".cj-tira")).toBeNull();
    expect($("mundo-premios").hasAttribute("open")).toBe(true);
  });
});

describe("cómo salen los premios (#809)", () => {
  const salen = (): HTMLElement => $("mundo-como-salen");
  const opcion = (modo: string): HTMLButtonElement => salen().querySelector(`[data-modo="${modo}"]`) as HTMLButtonElement;
  const elegida = (): string | undefined => salen().querySelector<HTMLElement>('[aria-pressed="true"]')?.dataset.modo;
  const seis = async (): Promise<void> => {
    await armar([...TRES, "Diego Flores", "Eva Nina", "Fito Paz"]);
    // Ya bajó, como pasa en un rato libre.
    await import("./como");
    $("mundo-premio-mas").click();
  };

  it("con un premio no está, con dos distintos viene uno para cada uno, y con el mismo para varios, todos en uno", async () => {
    await seis();
    await sumar("Llavero");
    expect(document.getElementById("mundo-como-salen")).toBeNull();
    await sumar("Llavero");
    expect(salen().hidden).toBe(false);
    expect(elegida()).toBe("juntos");
    // En un solo juego no hay un juego de cada premio que elegir.
    expect(document.querySelector("#mundo-premios-orden .cj-carta")).toBeNull();
    await sumar("Bici");
    expect(elegida()).toBe("deAUno");
    expect(document.querySelectorAll("#mundo-premios-orden .cj-carta")).toHaveLength(2);
  });

  it("un toque elige, manda aunque cambien los premios, y no toca lo que se sella", async () => {
    await seis();
    for (const p of ["Bici", "Termo"]) await sumar(p);
    const antes = [premio(), ganan()];
    opcion("juntos").click();
    await turno();
    expect(elegida()).toBe("juntos");
    expect([premio(), ganan()]).toEqual(antes);
    expect(document.querySelector("#mundo-premios-orden .cj-carta")).toBeNull();
    await sumar("Libro");
    expect(elegida()).toBe("juntos");
    expect(sessionStorage.getItem("tinkazo.como-salen")).toBe("juntos");
  });

  it("dice lo que dura de verdad: un juego, o la suma de los de cada premio", async () => {
    await seis();
    for (const p of ["Bici", "Termo", "Libro"]) await sumar(p);
    const { currentPace, segundosDelShow } = await import("../../state"), { enMinutos } = await import("../en-minutos");
    // Entre un juego y el que sigue la sala festeja cinco segundos. Con todos en uno, no hay entre medio.
    const tres = [6, 5, 4].reduce((s, n) => s + segundosDelShow(currentPace(), "race", n, 1), 2 * 5);
    expect(opcion("juntos").querySelector("small")?.textContent).toBe(enMinutos(segundosDelShow(currentPace(), "race", 6, 3)));
    expect(opcion("deAUno").querySelector("small")?.textContent).toBe(enMinutos(tres));
    expect(opcion("deAUno").getAttribute("aria-label")).toBe(`Un juego para cada uno. 3 juegos. En el medio podés cambiarlos o juntar los que faltan. ${enMinutos(tres)}`);
    // Tres minutos y cinco segundos son tres minutos, y no cuatro: la diferencia entre las dos formas se ve.
    expect([41, 60, 102, 185, 215, 255].map(enMinutos)).toEqual(["41 s", "60 s", "1,5 min", "3 min", "3,5 min", "4,5 min"]);
  });

  it("el selector de duración promete lo mismo que la tarjeta elegida, antes de sellar", async () => {
    await seis();
    for (const p of ["Bici", "Termo", "Libro"]) await sumar(p);
    const { currentPace, paceSeconds, segundosDelShow } = await import("../../state"), { enMinutos } = await import("../en-minutos");
    opcion("juntos").click();
    await turno();
    expect(enMinutos(paceSeconds(currentPace()))).toBe(opcion("juntos").querySelector("small")?.textContent);
    // De a uno dice lo de cada juego: el del primero que sale, con toda la gente.
    opcion("deAUno").click();
    await turno();
    expect(paceSeconds(currentPace())).toBe(segundosDelShow(currentPace(), "race", 6, 1));
    // Son tres juegos y ese tiempo es el de uno: lo aclara, para que nadie se quede corto.
    const { duracionDicha } = await import("../duracion");
    expect(duracionDicha(currentPace())).toBe(`${segundosDelShow(currentPace(), "race", 6, 1)} s por premio`);
    opcion("juntos").click();
    await turno();
    expect(duracionDicha(currentPace())).toBe(`${segundosDelShow(currentPace(), "race", 6, 3)} s`);
  });

  it("con un solo premio, o sin ninguno escrito, también promete lo de esa gente y no un número para cualquiera", async () => {
    await armar(Array.from({ length: 25 }, (_, i) => `Persona ${i + 1}`));
    const { app, currentPace, paceSeconds, segundosDelShow } = await import("../../state"), { duracionDicha } = await import("../duracion"), dura = segundosDelShow(currentPace(), "race", 25, 1);
    // Una carrera de veinticinco dura otra cosa que lo que se promete sin saber cuánta gente hay.
    expect(app.game).toBe("race");
    expect(dura).not.toBe(segundosDelShow(currentPace(), "race", null, 1));
    expect(paceSeconds(currentPace())).toBe(dura);
    $("mundo-premio-mas").click();
    await sumar("Bici");
    expect(paceSeconds(currentPace())).toBe(dura);
    expect(duracionDicha(currentPace())).toBe(`${dura} s`);
  });

  it("lo que hace la elegida se lee, no solo se oye", async () => {
    await seis();
    for (const p of ["Bici", "Termo", "Libro"]) await sumar(p);
    const que = (): string | null | undefined => salen().querySelector(".mu-salen-que")?.textContent;
    expect(que()).toBe("3 juegos. En el medio podés cambiarlos o juntar los que faltan");
    opcion("juntos").click();
    await turno();
    expect(que()).toBe("Un solo juego y salen los 3");
  });

  it("con letra grande las tarjetas se apilan en lugar de cortar las palabras, y la lista no desaparece", async () => {
    // jsdom no mide: se mira que la hoja no vuelva a dos columnas fijas. El ancho de cada tarjeta sale de sus palabras.
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("src/ui/mundo/como-salen.css", "utf8");
    const regla = (que: string): string => css.split("\n").find((l) => l.startsWith(`${que} {`)) ?? "";
    expect(regla(".mu-salen")).toContain("flex-wrap: wrap");
    expect(css).not.toContain("grid-template-columns");
    for (const r of [".mu-sale", ".mu-sale-dice"]) expect(regla(r)).toContain("min-width: min-content");
    // La frase que dice qué hace la elegida no se esconde en ninguna pantalla.
    expect(css).not.toMatch(/\.mu-salen-que \{[^}]*display: none/);
    expect(css).toMatch(/\.mu-v-cuerpo:has\(\+ \.mu-salen:not\(\[hidden\]\)\) \{[^}]*min-height: 120px/);
  });

  it("en un orden de turnos no sale", async () => {
    await seis();
    for (const p of ["Bici", "Termo"]) await sumar(p);
    expect(salen().hidden).toBe(false);
    // Escrito como un orden, con tantos lugares como gente: no hay premios que repartir de a uno.
    const { escribirPremios } = await import("./premios-pagina");
    escribirPremios([{ premio: "Turnos", cuantos: 6 }]);
    await turno();
    expect(ganan()).toBe("6");
    expect(salen().hidden).toBe(true);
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

  it("las flechas pasan de juego con el foco en el juego o en ningún lado, y no en un botón de otra parte", async () => {
    await armar(TRES);
    for (const b of [$("mundo-premio-mas"), $("btn-freeze"), $("mundo-sorprendeme"), $("mundo-abrir-detalles"), document.querySelector(".mu-fuera")]) {
      // Sin preventDefault: la flecha sigue siendo de quien tiene el foco.
      expect(flecha("ArrowRight", b ?? undefined), b?.id).toBe(true);
      flecha("ArrowLeft", b ?? undefined);
    }
    expect(elegidos).toEqual([]);
    for (const id of ["mundo-juego", "mundo-juego-antes", "mundo-juego-despues"]) expect(flecha("ArrowRight", $(id)), id).toBe(false);
    expect(elegidos).toHaveLength(3);
  });

  it("el nombre del juego se ve como un botón: lleva su flecha para abajo, y en un Amigo secreto, que no abre nada, no (#854)", async () => {
    const { cascada } = await import("../ventanas/cascada-prueba");
    await armar([...TRES, "Dora Paz"]);
    const flechita = document.querySelector("#mundo-juego > [data-ico='abajo']") as HTMLElement, de = cascada(["src/ui/mundo/mundo.css", "src/ui/mundo/despues.css", "src/ui/mundo/despues-chica.css"], { ancho: 412, alto: 785 });
    // El lector ya oye Ver todos los juegos.
    expect([flechita.textContent, $("mundo-juego").getAttribute("aria-label")]).toEqual(["", expect.stringMatching(/Ver todos los juegos$/)]);
    expect(de(flechita, "display")).toBe("grid");
    (await import("../turnos")).montarTurnos();
    $("btn-amigo").hidden = false;
    $("btn-amigo").click();
    document.dispatchEvent(new Event("tinkazo:momento"));
    await vi.waitFor(() => expect($<HTMLButtonElement>("mundo-juego").disabled).toBe(true));
    expect(de(flechita, "display")).toBe("none");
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

describe("cambiar de juego y cómo salen, sin abrir nada (#854)", () => {
  const afuera = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("#mundo-escena #mundo-salen .mu-sale")];
  const elegida = (): (string | undefined)[] => afuera().filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.modo);
  const seOfrecen = (): boolean => afuera().length === 2 && seVe(afuera()[0] as HTMLElement);

  it("Cambiar juego lleva la foto del que va, y con un toque se ven los ocho", async () => {
    await armar(TRES);
    const cambiar = $("mundo-cambiar-juego"), va = $("ficha-escena").dataset.juego as Game;
    const fotos = (): string[] => [...cambiar.querySelectorAll("img")].map((i) => new URL(i.src).pathname);
    expect(cambiar.textContent).toBe("Cambiar juego");
    expect(fotos()).toEqual([`/juegos/carta/${va}.webp`, `/juegos/carta/${va}-light.webp`]);
    cambiar.click();
    expect($("mundo-juegos").hasAttribute("open")).toBe(true);
    const cartas = [...document.querySelectorAll<HTMLElement>("#mundo-juegos .mu-carta")];
    expect(cartas).toHaveLength(8);
    for (const c of cartas) expect(c.querySelectorAll("img").length, c.dataset.juego).toBe(2);
    const otra = cartas.find((c) => c.dataset.juego !== va && c.getAttribute("aria-disabled") !== "true") as HTMLElement;
    otra.click();
    await turno();
    expect(elegidos).toEqual([otra.dataset.juego]);
    expect(fotos()[0]).toBe(`/juegos/carta/${otra.dataset.juego}.webp`);
  });

  it("con más de una persona que gana, las dos maneras están en la pantalla y un toque cambia la elegida", async () => {
    await armar(TRES);
    await sumar("Termo");
    await turno();
    // Con un solo ganador no hay nada que elegir.
    expect(seOfrecen()).toBe(false);
    await sumar("Polera");
    await vi.waitFor(() => expect(seOfrecen()).toBe(true));
    // La ventana no hizo falta, y dice lo mismo que ella: premios distintos, un juego para cada uno.
    expect($("mundo-premios").hasAttribute("open")).toBe(false);
    expect(elegida()).toEqual(["deAUno"]);
    expect(afuera().map((b) => b.querySelector("b")?.textContent)).toEqual(["Todos en un juego", "Un juego para cada uno"]);
    // El dibujo es la diferencia: una pantalla con los dos premios, o una para cada premio.
    expect(afuera().map((b) => [...b.querySelectorAll(".mu-pantallita")].map((p) => p.querySelectorAll(".mu-cosa").length))).toEqual([[2], [1, 1]]);
    afuera()[0]?.click();
    expect(elegida()).toEqual(["juntos"]);
    expect((await import("../como-salen")).comoSalen(premio())).toBe("juntos");
    expect(document.querySelector('#mundo-como-salen [data-modo="juntos"]')?.getAttribute("aria-pressed")).toBe("true");
  });

  it("un premio que ganan dos también se elige, y desde el toque de Sellar ya no cambia", async () => {
    await armar(TRES);
    await sumar("Termo");
    document.querySelector<HTMLElement>('#mundo-premios-orden [data-hace="mas"]')?.click();
    await vi.waitFor(() => expect(seOfrecen()).toBe(true));
    expect(elegida()).toEqual(["juntos"]);
    (await import("../participants")).cerrarLista(true);
    afuera()[1]?.click();
    expect(elegida()).toEqual(["juntos"]);
    (await import("../participants")).cerrarLista(false);
    await turno();
    afuera()[1]?.click();
    expect(elegida()).toEqual(["deAUno"]);
  });
});

describe("lo que el mundo esconde tiene su puerta", () => {
  /** El botón de siempre, como lo deja a la vista cambiar de lista o pegar otra encima (`draw.ts`, `participants.ts`). */
  const ofrecer = async (): Promise<void> => {
    $("btn-recuperar").style.display = "";
    await turno();
  };
  const deLaEscena = (): HTMLButtonElement | null => $("mundo-junto").querySelector("button");
  const CON_COMAS = ["Mamani, Juan", "Mamani, Rosa", "Ana Rojas"];

  it("la lista de antes se recupera desde Tu gente, y su botón es el de siempre", async () => {
    const m = await armar(TRES, false), boton = $("btn-recuperar");
    m.montarMundo(NADA);
    await turno();
    // Con las otras formas de traer gente, que acá no se ven, quedaba escondido aunque la página lo ofreciera.
    expect(boton.closest(".origenes")).toBeNull();
    expect(boton.parentElement?.className).toBe("mu-g-arriba");
    expect(boton.style.display).toBe("none");
    m.desmontarMundo();
    expect(boton.closest(".origenes")).not.toBeNull();
    const css = readFileSync(join(process.cwd(), "src/ui/mundo/ventanas.css"), "utf8");
    const regla = css.split("\n").find((l) => l.includes(".mu-g-arriba #btn-recuperar")) ?? "";
    // Sin apuro en la regla: quien dice si se ve es la página, con su estilo puesto a mano.
    expect(regla).toContain("display: flex");
    expect(regla).not.toContain("!important");
  });

  it("en el celular, con la lista vacía, la tecla lleva a Tu gente, y ahí está el botón", async () => {
    ancho = 390;
    await armar();
    await ofrecer();
    $("mundo-traer").click();
    expect($("mundo-gente").hasAttribute("open")).toBe(true);
    expect($("mundo-gente").contains($("btn-recuperar"))).toBe(true);
    expect($("btn-recuperar").style.display).toBe("");
  });

  it("en el celular, una pregunta sin responder por la coma se dice en la pantalla, y el toque la abre en Tu gente", async () => {
    ancho = 390;
    await armar(TRES);
    expect(deLaEscena()).toBeNull();
    const ta = $("ta");
    let preguntas = 0;
    ta.addEventListener("tinkazo:comas", () => preguntas++);
    await escribir(CON_COMAS);
    expect(deLaEscena()?.textContent).toBe("Falta confirmar un nombre");
    // Mirar si falta no abre nada ni mueve el foco: solo el toque.
    expect(preguntas).toBe(0);
    expect($("mundo-gente").hasAttribute("open")).toBe(false);
    deLaEscena()?.click();
    expect(preguntas).toBe(1);
    expect($("mundo-gente").hasAttribute("open")).toBe(true);
    expect(document.activeElement?.closest("#lista-cuidado")).not.toBeNull();
    const { dejarLasComas } = await import("../pregunta-comas");
    dejarLasComas(CON_COMAS);
    $("mundo-gente").querySelector<HTMLElement>(".mu-cerrar")?.click();
    await turno();
    expect(deLaEscena()).toBeNull();
  });

  it("en la compu esa pregunta no se repite: Tu gente está al lado", async () => {
    await armar(CON_COMAS);
    expect(deLaEscena()).toBeNull();
  });

  it("Cómo se usa se ve en su ventana, venga de donde venga, y al cerrarla el foco vuelve a la herramienta", async () => {
    Element.prototype.scrollIntoView = () => undefined;
    await armar(TRES);
    await import("./como");
    const tutorial = await import("../tutorial");
    tutorial.initTutorial();
    // Con su dirección: la abren el final del ejemplo, Mis sorteos vacío y las otras páginas.
    for (const desde of ["end", "menu"] as const) {
      tutorial.abrirTutorial(desde);
      // Se arma y se abre en el cuadro que sigue: con la máquina cargada, unos turnos no alcanzaban.
      await vi.waitFor(() => expect($("mundo-como-se-usa")?.hasAttribute("open"), desde).toBe(true), 10_000);
      const ventana = $("mundo-como-se-usa");
      expect(ventana.contains(document.activeElement)).toBe(true);
      // El panel de siempre queda detrás del mundo: se cierra.
      expect($("como-panel").hidden).toBe(true);
      expect([...ventana.querySelectorAll("li > :last-child")].map((h) => h.textContent)).toEqual(["Traé a tu gente", "Elegí el juego y los premios", "Sortear"]);
      ventana.querySelector<HTMLElement>(".mu-cerrar")?.click();
      await turno();
      expect(ventana.hasAttribute("open")).toBe(false);
      expect(document.activeElement?.id).toBe("mundo-abrir-detalles");
    }
    // Y desde Detalles, con un toque.
    $("mundo-abrir-detalles").click();
    $("mundo-ver-como").click();
    await turno();
    const ventana = $("mundo-como-se-usa");
    await vi.waitFor(() => expect(ventana.hasAttribute("open")).toBe(true));
    expect($("mundo-detalles").hasAttribute("open")).toBe(false);
    let ejemplos = 0;
    $("como-ensayo").addEventListener("click", () => ejemplos++);
    $("mundo-como-ejemplo").click();
    await turno();
    expect(ejemplos).toBe(1);
    expect(ventana.hasAttribute("open")).toBe(false);
  });

  it("Cómo se usa no se abre desde el toque de Sellar", async () => {
    Element.prototype.scrollIntoView = () => undefined;
    await armar(TRES);
    const tutorial = await import("../tutorial");
    tutorial.initTutorial();
    (await import("../participants")).cerrarLista(true);
    tutorial.abrirTutorial("menu");
    await turno();
    expect(document.querySelector("#mundo-como-se-usa[open]")).toBeNull();
    expect($("como-panel").hidden).toBe(true);
  });

  it("si Cómo se usa todavía no bajó, Detalles queda abierto hasta que llega: no queda un hueco", async () => {
    Element.prototype.scrollIntoView = () => undefined;
    let llega = (): void => undefined;
    const espera = new Promise<void>((r) => { llega = r; });
    vi.doMock("./como", async () => {
      await espera;
      return vi.importActual("./como");
    });
    await armar(TRES);
    (await import("../tutorial")).initTutorial();
    $("mundo-abrir-detalles").click();
    $("mundo-ver-como").click();
    await turno();
    expect($("mundo-detalles").hasAttribute("open")).toBe(true);
    expect(document.getElementById("mundo-como-se-usa")).toBeNull();
    llega();
    await vi.waitFor(() => expect($("mundo-detalles").hasAttribute("open")).toBe(false), { timeout: 10_000 });
    expect($("mundo-como-se-usa").hasAttribute("open")).toBe(true);
    vi.doUnmock("./como");
  });

  it.each([1366, 390])("desde la guía de Luma (?traer=archivo), con %i px de ancho se abre Luma o archivo con el foco en elegir el archivo", async (px) => {
    ancho = px;
    history.replaceState(null, "", "/?traer=archivo#sortear");
    const m = await armar([], false);
    (await import("../luma-ayuda")).initLumaAyuda();
    const abierto = (id: string): boolean => $(id).hasAttribute("open");
    await turno();
    // El mundo todavía se está armando: abierta ahora, la ventana se cerraría al mudarse.
    expect(abierto("momento-agregar-menu")).toBe(false);
    m.montarMundo(NADA);
    document.body.dataset.mundoListo = "1";
    await vi.waitFor(() => expect(document.activeElement).toBe($("csv-luma")));
    expect(abierto("momento-agregar-menu")).toBe(true);
    expect(abierto("mundo-gente")).toBe(px < 900);
    expect($("luma-ayuda").hidden).toBe(false);
    expect($("momento-agregar-t").textContent).toBe("Luma o archivo");
    // Se cierra como siempre, y no vuelve sola.
    $("momento-agregar-cerrar").click();
    expect([abierto("momento-agregar-menu"), $("luma-ayuda").hidden, sessionStorage.getItem("tinkazo.traer")]).toEqual([false, true, null]);
  });

  it("si quien llega desde la guía de Luma tocó Entrar mientras la herramienta cargaba, nada se abre encima", async () => {
    history.replaceState(null, "", "/?traer=archivo#sortear");
    const m = await armar([], false);
    (await import("../luma-ayuda")).initLumaAyuda();
    const entrar = document.createElement("div");
    entrar.className = "in-ventana";
    document.body.append(entrar);
    m.montarMundo(NADA);
    document.body.dataset.mundoListo = "1";
    await (await import("../../herramienta-carga")).cargarEstilosDeLaHerramienta().catch(() => undefined);
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(0);
    expect(document.activeElement).not.toBe($("csv-luma"));
  });

  describe("los pasos de Luma que quedaron de antes de recargar", () => {
    /** La página recargada en la portada o en Mis sorteos, con la marca de la pestaña y el mundo ya armado. */
    const recargar = async (en: { vista?: string; tab?: string }): Promise<void> => {
      ancho = 390;
      sessionStorage.setItem("tinkazo.traer", "1");
      const m = await armar([], false);
      Object.assign(document.body.dataset, en);
      (await import("../luma-ayuda")).initLumaAyuda();
      m.montarMundo(NADA);
      document.body.dataset.mundoListo = "1";
      await calma();
    };
    /** Las hojas de la herramienta terminaron de llegar, y lo que esperaba por ellas ya corrió. */
    const calma = async (): Promise<void> => {
      await (await import("../../herramienta-carga")).cargarEstilosDeLaHerramienta().catch(() => undefined);
      for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    };
    const abiertas = (): string[] => [...document.querySelectorAll("dialog[open]")].map((d) => d.id);

    it.each([["la portada", { vista: "portada" }], ["Mis sorteos", { tab: "historial" }]])("en %s no abren ninguna ventana, que ahí no se ve y deja la página sin responder, y esperan a la herramienta", async (_n, en) => {
      await recargar(en);
      expect(abiertas()).toEqual([]);
      Object.assign(document.body.dataset, { vista: "app", tab: "nuevo" });
      await vi.waitFor(() => expect(document.activeElement).toBe($("csv-luma")));
      expect(abiertas().sort()).toEqual(["momento-agregar-menu", "mundo-gente"]);
    });

    it.each([["la portada", { vista: "portada" }], ["Mis sorteos", { tab: "historial" }]])("ya abiertos, si la página vuelve a %s no quedan abiertos sin que se vean", async (_n, a) => {
      await recargar({});
      await vi.waitFor(() => expect(abiertas().sort()).toEqual(["momento-agregar-menu", "mundo-gente"]));
      Object.assign(document.body.dataset, a);
      await calma();
      expect(abiertas()).toEqual([]);
    });

    it("si la herramienta se abre para practicar, no se ponen encima", async () => {
      await recargar({ vista: "portada" });
      const { marcarEnsayo } = await import("../../ensayo-modo");
      marcarEnsayo(true);
      document.body.dataset.vista = "app";
      await calma();
      expect(abiertas()).toEqual([]);
      marcarEnsayo(false);
    });

    it("si ya hay otra ventana a la vista, como la de dejar listo el aparato, no la tapan ni le sacan el foco", async () => {
      await recargar({ vista: "portada" });
      const oferta = document.createElement("div");
      oferta.className = "modal-back";
      document.body.append(oferta);
      document.body.dataset.vista = "app";
      await calma();
      expect(abiertas()).toEqual([]);
      expect(document.activeElement).not.toBe($("csv-luma"));
    });

    /** Desde la guía, con la herramienta a la vista y los pasos todavía por salir: la persona toca `boton` mientras tanto. */
    const tocarMientrasSeEspera = async (boton: string): Promise<void> => {
      ancho = 390;
      history.replaceState(null, "", "/?traer=archivo#sortear");
      const m = await armar([], false);
      (await import("../luma-ayuda")).initLumaAyuda();
      m.montarMundo(NADA);
      $(boton).click();
    };

    it.each([["mundo-abrir-detalles", "mundo-detalles"], ["mundo-juego", "mundo-juegos"]])("si mientras se esperaba la persona abrió otra ventana (%s), no se ponen encima ni le sacan el foco", async (boton, ventana) => {
      await tocarMientrasSeEspera(boton);
      expect(abiertas()).toEqual([ventana]);
      const foco = document.activeElement;
      document.body.dataset.mundoListo = "1";
      await calma();
      expect(abiertas()).toEqual([ventana]);
      expect(document.activeElement).toBe(foco);
      // No se pierden: siguen a la vista adentro de Luma o archivo.
      expect($("luma-ayuda").hidden).toBe(false);
      expect(sessionStorage.getItem("tinkazo.traer")).toBe("1");
    });

    it("si lo que abrió es Tu gente, los pasos salen ahí", async () => {
      await tocarMientrasSeEspera("mundo-cuantas");
      expect(abiertas()).toEqual(["mundo-gente"]);
      document.body.dataset.mundoListo = "1";
      await vi.waitFor(() => expect(document.activeElement).toBe($("csv-luma")));
      expect(abiertas().sort()).toEqual(["momento-agregar-menu", "mundo-gente"]);
    });
  });

  it("un aviso de la cuenta se ve en la ventana que está abierta, cualquiera del mundo, y al cerrarla no se pierde", async () => {
    await armar(TRES);
    const { avisarQueListo, avisarQueNoCargo, avisarQueTarda } = await import("../aviso-no-cargo");
    const ventanas = [...document.querySelectorAll<HTMLDialogElement>("dialog.mu-ventana")];
    expect(ventanas.length).toBeGreaterThan(5);
    const avisos = [avisarQueNoCargo, () => avisarQueTarda(1), avisarQueListo];
    for (const [i, v] of ventanas.entries()) {
      v.setAttribute("open", "");
      avisos[i % avisos.length]?.();
      const el = document.querySelector<HTMLElement>(".wallet-notice");
      expect(el?.parentElement, v.id).toBe(v);
      v.removeAttribute("open");
      await turno();
      expect(el?.parentElement, v.id).toBe(document.body);
      el?.remove();
    }
    // Sin ninguna abierta va donde siempre.
    avisarQueListo();
    expect(document.querySelector(".wallet-notice")?.parentElement).toBe(document.body);
  });
});
