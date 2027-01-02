// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Escucha, Sala } from "../../sala/cliente";

/**
 * El modo stand adentro del mundo (#773), con la página de verdad y los módulos de siempre: la ronda (`../stand.ts`), la sala
 * (`../stand-sala.ts`) y la lista. De mentira son solo el servicio de la sala, que entrega los nombres sin cifrar, y la placa.
 */
const h = vi.hoisted(() => ({ escucha: null as Escucha | null, quitados: [] as number[], sinPieza: 0, pedidas: 0 }));
vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));
// Acá nadie mira los retratos. Sin esto se seguían moldeando con la prueba ya terminada, y a veces fallaban sin su página.
vi.mock("../../games/tres/gente/aparato", async (orig) => ({ ...(await orig<typeof import("../../games/tres/gente/aparato")>()), vanLosRetratos: () => false }));
vi.mock("../sin-cuenta", async (orig) => ({ ...(await orig<typeof import("../sin-cuenta")>()), sinCuentaElegido: () => true }));
vi.mock("../qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));
vi.mock("../../sala/cifra", async (orig) => ({ ...(await orig<typeof import("../../sala/cifra")>()), descifrarNombre: async (_: string, dato: string) => dato }));
vi.mock("../../sala/cliente", async (orig) => ({
  ...(await orig<typeof import("../../sala/cliente")>()),
  crearSala: async (): Promise<Sala> => ({ id: "AbCd1234", token: "t".repeat(22), clave: "c".repeat(22), vence: Date.now() + 9e6, servicio: "https://sala.example" }),
  escucharSala: (_: Sala, e: Escucha) => {
    h.escucha = e;
    return { parar: () => undefined };
  },
  cerrarSala: async () => true,
  nombresEnSala: async () => [],
  quitarNombreEnSala: async (_: Sala, n: number) => {
    h.quitados.push(n);
    return true;
  },
}));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const TRES = ["Ana Rojas", "Beto Mamani", "Carla Suarez"];
const seVe = (el: Element | null): boolean => el !== null && el.isConnected && el.closest("[hidden]") === null;
const turno = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
};
const hasta = (f: () => void): Promise<void> => vi.waitFor(f, { timeout: 20_000, interval: 5 });
const lista = (): string[] => $<HTMLTextAreaElement>("ta").value.split("\n").filter(Boolean);
const alLado = (): string[] => [...document.querySelectorAll("#mundo-lado button")].map((b) => b.textContent ?? "");
const enLaTele = (): string[] => [...document.querySelectorAll("#mundo-stand-llegaron .mu-n")].map((n) => n.textContent ?? "");

let soltar: Array<() => void> = [], ancho = 1366, n = 0;
let app: typeof import("../../state")["app"];

/** La herramienta como la arma `main.ts`, con el stand conectado y todavía sin entrar. */
async function armar(conMundo = true): Promise<typeof import("./mundo")> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Object.assign(document.body.dataset, { ficha: "momentos", vista: "app", tab: "nuevo", ...(conMundo ? { mundo: "1" } : {}) });
  (await import("../../i18n")).setLang("es");
  app = (await import("../../state")).app;
  const participants = await import("../participants");
  participants.bindParticipants();
  (await import("../premios")).montarPremios();
  (await import("../ganadores")).montarGanadores();
  participants.renderNames();
  const acciones = { elegir: () => undefined, poner: () => undefined, alSellar: () => ({ turnos: false, juego: null, premio: "" }), soltar: () => undefined };
  const ficha = await import("../ficha");
  ficha.conectarVitrina(acciones);
  ficha.iniciarFicha();
  const momentos = await import("../momentos/momentos");
  momentos.montarMomentos();
  const mundo = await import("./mundo");
  await (await import("./al-llegar")).bajarLoDeAlSellar();
  soltar = [() => mundo.desmontarMundo(), () => momentos.desmontarMomentos()];
  if (conMundo) mundo.montarMundo(acciones);
  (await import("../stand-sala")).initStandSala();
  (await import("../stand")).initStand();
  await turno();
  return mundo;
}
/** Desde la portada: el botón que ya está en la página. */
async function entrar(): Promise<void> {
  document.querySelector<HTMLElement>("[data-entrar-stand]")?.click();
  await hasta(() => expect($("mundo-stand-a-mano")).not.toBeNull());
  await turno();
}
async function mostrarElQr(): Promise<void> {
  $("mundo-traer").click();
  await hasta(() => expect(seVe($("sala-abierta"))).toBe(true));
  await turno();
}
async function llegan(...nombres: string[]): Promise<void> {
  for (const nombre of nombres) h.escucha?.alNombre(++n, nombre);
  await turno();
}
async function escribir(nombres: readonly string[]): Promise<void> {
  const ta = $<HTMLTextAreaElement>("ta");
  ta.value = nombres.join("\n");
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  await turno();
}
/** La ronda arrancó: la lista está cerrada y todavía no salió nadie. */
async function enMarcha(): Promise<void> {
  app.frozen = { names: lista(), listHash: "ab", ts: 1, at: "-", prize: "", round: 7, numWinners: 1 } as unknown as typeof app.frozen;
  document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
  await turno();
}
/** Salió alguien, y la escena de quien salió ya se cerró. */
async function salio(): Promise<void> {
  app.drawn = { winners: [0], round: 7, beacon: null } as unknown as typeof app.drawn;
  $("winner-box").style.display = "block";
  document.dispatchEvent(new CustomEvent("tinkazo:paso"));
  await turno();
}

/** Los oyentes de la página de cada prueba: con los de la anterior, su sala seguía mirando el cuadro y guardando lo suyo. */
const oyentes: Parameters<typeof document.addEventListener>[] = [], oirEnLaPagina = document.addEventListener.bind(document);

beforeEach(() => {
  document.addEventListener = (...x: Parameters<typeof document.addEventListener>) => void (oyentes.push(x), oirEnLaPagina(...x));
  ancho = 1366;
  n = 0;
  Object.assign(h, { escucha: null, quitados: [], sinPieza: 0, pedidas: 0 });
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", "/#sortear");
  vi.stubGlobal("scrollTo", () => undefined);
  HTMLElement.prototype.scrollTo ??= () => undefined;
  HTMLElement.prototype.scrollIntoView ??= () => undefined;
  vi.stubGlobal("matchMedia", (q: string) => {
    const min = /min-width: (\d+)px/.exec(q);
    return { matches: min ? ancho >= Number(min[1]) : q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined };
  });
});
afterEach(() => {
  for (const f of soltar) f();
  soltar = [];
  for (const [tipo, f, op] of oyentes.splice(0)) document.removeEventListener(tipo, f, op);
  if (app) app.frozen = app.drawn = null;
  vi.doUnmock("./stand");
  vi.doUnmock("../draw");
  vi.unstubAllGlobals();
  for (const k of Object.keys(document.body.dataset)) delete document.body.dataset[k];
  document.body.innerHTML = "";
});

describe("se entra al mismo lugar", () => {
  it("con la bandera el mundo sigue armado: escena, tecla, el cartel del modo en la cabecera, y ni premios ni cuenta", async () => {
    await armar();
    await entrar();
    expect(document.body.dataset.stand).toBe("1");
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
    expect(document.body.hasAttribute("data-mundo-viene")).toBe(false);
    expect($("mundo-escena").isConnected).toBe(true);
    expect($("stand-banda").closest("header")).not.toBeNull();
    expect($("stand-banda").querySelector('[data-i="standBandaModo"]')).not.toBeNull();
    expect(document.querySelectorAll("#mundo-repisa *")).toHaveLength(0);
    expect(document.activeElement?.id).toBe("mundo-traer");
  });

  it("mientras lo suyo baja, la herramienta no se ve: nunca la ficha de siempre", async () => {
    await armar();
    document.querySelector<HTMLElement>("[data-entrar-stand]")?.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(document.body.hasAttribute("data-mundo-viene") || document.body.hasAttribute("data-mundo-vivo")).toBe(true);
    await hasta(() => expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true));
    expect(document.body.hasAttribute("data-mundo-viene")).toBe(false);
  });

  it("sin la bandera, el stand es el de siempre y no queda nada del mundo", async () => {
    await armar(false);
    const sala = $("stand-sala"), padre = sala.parentElement;
    document.querySelector<HTMLElement>("[data-entrar-stand]")?.click();
    await turno();
    expect(document.body.dataset.stand).toBe("1");
    expect(document.querySelectorAll('[id^="mundo-"], [class^="mu-"]')).toHaveLength(0);
    expect(sala.parentElement).toBe(padre);
    expect($("stand-banda").closest("main")).not.toBeNull();
  });

  it("si lo del stand no baja se pide otra vez, y si tampoco, queda el stand de siempre entero", async () => {
    vi.doMock("./stand", () => {
      h.pedidas++;
      throw new Error("sin internet");
    });
    const callar = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await armar();
    document.querySelector<HTMLElement>("[data-entrar-stand]")?.click();
    await hasta(() => expect(document.body.dataset.mundo).toBeUndefined());
    expect(document.body.hasAttribute("data-mundo-viene")).toBe(false);
    expect(document.querySelectorAll('[id^="mundo-"]')).toHaveLength(0);
    expect($("stand-banda").closest("main")).not.toBeNull();
    expect(seVe($("sala-crear"))).toBe(true);
    callar.mockRestore();
  });

  it("ningún id se repite, y al desarmarlo cada pieza vuelve a su lugar", async () => {
    const m = await armar();
    const antes = new Map(["stand-sala", "stand-banda", "sala-error", "sala-deshacer", "sala-revisar"].map((id) => [id, $(id).parentElement]));
    await entrar();
    const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    m.desmontarMundo();
    for (const [id, padre] of antes) expect($(id).parentElement, id).toBe(padre);
    expect(document.querySelectorAll('[id^="mundo-stand"], .mu-avisos, .mu-suyas')).toHaveLength(0);
  });
});

describe("una sola acción de color en cada momento", () => {
  it("sin dos personas, Mostrar el QR. Con dos, Empezar la ronda. Cuando salió alguien, Otra ronda", async () => {
    await armar();
    await entrar();
    expect($("mundo-traer").textContent).toBe("Mostrar el QR");
    expect(seVe($("btn-freeze"))).toBe(false);
    await escribir(TRES.slice(0, 1));
    expect($("mundo-traer").textContent).toBe("Mostrar el QR");
    await escribir(TRES);
    expect(seVe($("mundo-traer"))).toBe(false);
    expect(seVe($("btn-freeze"))).toBe(true);
    expect($("btn-freeze").textContent).toContain("Empezar la ronda");
    // Con gente y sin QR, mostrarlo sigue a mano, y no compite.
    expect(seVe($("mundo-stand-mostrar"))).toBe(true);
    await enMarcha();
    await salio();
    expect(document.querySelector("#mundo-sigue .mu-sigue-t")?.textContent).toBe("Otra ronda");
    expect(alLado()).toEqual(["Cambiar la lista", "Hacer un sorteo de verdad"]);
    // Quien salió se ve grande, sin premio, y la verdad sigue a la vista. No hay nada que guardar, pagar ni mandar.
    expect(document.querySelector("#mundo-salieron .mu-salio .mu-n")?.textContent).toBe("Ana Rojas");
    expect(document.querySelector("#mundo-salieron .mu-de-que")?.textContent).toBe("Salió");
    expect(document.querySelector(".mu-nota")?.textContent).toBe("Ronda de ejemplo: no se puede comprobar");
  });

  it("Cuántos salen aparece con dos personas y cambia el de siempre", async () => {
    await armar();
    await entrar();
    expect(seVe($("mundo-stand-salen"))).toBe(false);
    await escribir(TRES);
    expect(seVe($("mundo-stand-salen"))).toBe(true);
    const [menos, mas] = $("mundo-stand-salen").querySelectorAll("button");
    expect(menos?.disabled).toBe(true);
    mas?.click();
    await turno();
    expect($<HTMLInputElement>("nw").value).toBe("2");
    expect($("mundo-stand-salen").querySelector("output")?.textContent).toContain("2");
  });
});

describe("el QR y quien llega", () => {
  it("el toque abre la tele, y quien escanea está ahí con su muñeco y su nombre", async () => {
    await armar();
    await entrar();
    await mostrarElQr();
    expect($("stand-sala").classList.contains("grande")).toBe(true);
    expect(document.body.hasAttribute("data-mundo-tele")).toBe(true);
    expect(document.querySelector(".mu-hoja")?.hasAttribute("inert")).toBe(true);
    await llegan(...TRES);
    expect(lista()).toEqual(TRES);
    expect($("mundo-stand-hay").textContent).toBe("3 personas se sumaron");
    // Sin medidas de pantalla entra una persona, y la última dice cuántas más hay.
    expect(document.querySelector("#mundo-stand-llegaron .mu-y-mas")?.textContent).toContain("3");
    $("sala-grande").click();
    await turno();
    expect(document.body.hasAttribute("data-mundo-tele")).toBe(false);
    expect(document.querySelector(".mu-hoja")?.hasAttribute("inert")).toBe(false);
    expect(seVe($("mundo-stand-qr"))).toBe(true);
    // El cartel, con la gente que ya está, vuelve a la sala en un toque: el código en grande y los nombres que llegan.
    expect(lista().length).toBeGreaterThan(1);
    $("mundo-stand-qr").click();
    await turno();
    expect($("stand-sala").classList.contains("grande")).toBe(true);
    expect($("mundo-stand-hay").textContent).toBe("3 personas se sumaron");
    expect(document.querySelector("dialog.qr-grande")).toBeNull();
  });

  it("con lugar se ven todos, y lo que alguien escribió entra siempre como texto", async () => {
    await armar();
    await entrar();
    Object.defineProperties($("mundo-stand-llegaron"), { clientWidth: { value: 900 }, clientHeight: { value: 500 } });
    await mostrarElQr();
    await escribir([...TRES, "<b>Dora</b>"]);
    expect(enLaTele()).toEqual(["<b>Dora</b>", ...[...TRES].reverse()]);
    expect(document.querySelector("#mundo-stand-llegaron b")).toBeNull();
    expect([...document.querySelectorAll("#mundo-renglones .mu-nom")].at(-1)?.textContent).toBe("<b>Dora</b>");
  });

  it("quien llega con la ronda en marcha espera la que sigue: no aparece nada, y al terminar se dice", async () => {
    await armar();
    await entrar();
    await mostrarElQr();
    await llegan(...TRES);
    $("sala-grande").click();
    await enMarcha();
    const antes = $("mundo-junto").textContent;
    await llegan("Dora Quispe");
    expect($("mundo-junto").textContent).toBe(antes);
    expect(lista()).toEqual(TRES);
    await salio();
    expect($("mundo-junto").textContent).toBe("Dora Quispe entra en la que sigue");
    expect(alLado()).toContain("Ver el QR en grande");
    await llegan("Elsa Poma");
    expect($("mundo-junto").textContent).toContain("2");
  });
});

describe("nada se pierde", () => {
  it("lo que hay que revisar, gente nueva, cerrar el QR y Deshacer tienen su camino", async () => {
    await armar();
    await entrar();
    await mostrarElQr();
    await llegan(...TRES, "Ana Rojas");
    $("sala-grande").click();
    await turno();
    expect(lista()).toEqual(TRES);
    expect($("mundo-stand-revisar").textContent).toContain("1");
    expect(seVe($("mundo-stand-revisar"))).toBe(true);
    expect($("sala-revisar").closest(".mu-revisar")).not.toBeNull();
    $("mundo-stand-nueva").click();
    await turno();
    expect(lista()).toEqual([]);
    expect(seVe($("sala-deshacer"))).toBe(true);
    expect($("sala-deshacer").closest(".mu-lugar")).not.toBeNull();
    $("sala-deshacer-b").click();
    await turno();
    expect(lista()).toEqual(TRES);
    $("mundo-stand-cerrar").click();
    await turno();
    expect(seVe($("mundo-stand-qr"))).toBe(false);
    expect(lista()).toEqual(TRES);
    expect(seVe($("sala-deshacer"))).toBe(true);
  });

  it("quitar a quien llegó por el QR lo saca también de la sala, y se deshace", async () => {
    await armar();
    await entrar();
    await mostrarElQr();
    await llegan(...TRES);
    $("sala-grande").click();
    await turno();
    document.querySelector<HTMLElement>("#mundo-renglones li .mu-fuera")?.click();
    await turno();
    expect(lista()).toHaveLength(2);
    expect(seVe($("sala-deshacer"))).toBe(true);
    $("sala-deshacer-b").click();
    await turno();
    expect(lista()).toEqual(TRES);
  });

  it("en el celular, Escribir a mano abre Tu gente", async () => {
    ancho = 390;
    await armar();
    await entrar();
    $("mundo-stand-a-mano").click();
    await turno();
    expect($("mundo-gente").hasAttribute("open")).toBe(true);
  });
});

describe("lo que corrigieron a mano, al soltar la ronda", () => {
  const corregidos = (): unknown => (JSON.parse(sessionStorage.getItem("tinkazo.sala") ?? "null") as { corregidos?: unknown } | null)?.corregidos;
  // Con `newDraw` y `unfreeze` de verdad: dejan el cuadro vacío un instante y avisan en ese mismo turno.
  it.each([["stand-otra", true], ["stand-editar", true], ["stand-cambiar", false]] as const)("con %s se sigue sabiendo cuál es el renglón de cada uno, y se lo puede sacar", async (boton, conResultado) => {
    await armar();
    // Quien avisa de cada paso, como en la página (`main.ts`): sin eso nadie miraba el cuadro vacío.
    (await import("../siguiente")).initSiguiente({ segundos: () => 0 });
    await entrar();
    await mostrarElQr();
    await llegan("Juan Perez", "Maria Rojas", "Beto Mamani");
    await escribir(["Juan Pérez Soto", "Maria Rojas", "Beto Mamani"]);
    expect(corregidos()).toEqual([[1, "Juan Pérez Soto"]]);
    await enMarcha();
    if (conResultado) {
      await salio();
      // Lo que `newDraw` lee de una ronda de verdad.
      Object.assign(app.drawn as object, { beacon: { round: 7 } });
    }
    $(boton).click();
    await turno();
    expect([app.frozen, app.drawn, lista()]).toEqual([null, null, ["Juan Pérez Soto", "Maria Rojas", "Beto Mamani"]]);
    expect(corregidos()).toEqual([[1, "Juan Pérez Soto"]]);
    // La sala lo saca: se va su renglón, corregido y todo.
    h.escucha?.alQuitado?.(1);
    await turno();
    expect(lista()).toEqual(["Maria Rojas", "Beto Mamani"]);
  });
});

describe("Otra ronda", () => {
  it("cuenta Arranca en 3 en la tecla, en el mismo lugar, y Cambiar la lista la frena", async () => {
    await armar();
    await entrar();
    await escribir(TRES);
    await enMarcha();
    await salio();
    $("winner-box").style.display = "none";
    app.drawn = null;
    app.frozen = null;
    document.body.dataset.standArrancando = "1";
    document.dispatchEvent(new CustomEvent("tinkazo:paso"));
    await turno();
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
    expect(document.querySelector("#mundo-sigue .mu-sigue-t")?.textContent).toBe("Arranca en 3");
    expect(alLado()).toEqual(["Cambiar la lista"]);
    // Hasta que arranca, nada abre otra cosa ni saca de acá.
    expect($<HTMLButtonElement>("stand-salir-banda").disabled).toBe(true);
    delete document.body.dataset.standArrancando;
    await turno();
    expect(seVe($("btn-freeze"))).toBe(true);
    expect($<HTMLButtonElement>("stand-salir-banda").disabled).toBe(false);
  });
});

it("con el show que sigue aparte la tecla es Volver al show, y nada a mano suelta la ronda (#955)", async () => {
  await armar();
  await entrar();
  await escribir(TRES);
  await enMarcha();
  await hasta(() => expect(alLado()).toContain("Cambiar la lista"));
  // Atrás en pleno juego: el resultado ya está puesto y nadie lo vio.
  app.drawn = { winners: [0], round: 7, beacon: null } as unknown as typeof app.drawn;
  $("stadium").style.display = "block";
  const volver = document.createElement("button"), vuelve = vi.fn();
  volver.id = "btn-volver-show";
  volver.addEventListener("click", vuelve);
  $("btn-draw").after(volver);
  document.body.setAttribute("data-show-aparte", "");
  const tecla = $<HTMLButtonElement>("mundo-sigue");
  await hasta(() => expect(tecla.textContent).toContain("Volver al show"));
  expect([tecla.disabled, alLado()]).toEqual([false, []]);
  tecla.click();
  expect(vuelve).toHaveBeenCalledTimes(1);
  // El botón de la página, que sigue ahí aunque no se vea, tampoco la suelta.
  $("stand-cambiar").click();
  expect([app.frozen?.names, app.drawn?.winners]).toEqual([TRES, [0]]);
  document.body.removeAttribute("data-show-aparte");
});

it("Otra ronda tocada en la escena de quien salió la cierra primero: si no, la ronda no arranca detrás de una ventana", async () => {
  // Acá no corre ningún juego, y sin eso la ronda no se da por mostrada: se suelta como al terminar.
  vi.doMock("../draw", async (orig) => ({ ...(await orig<typeof import("../draw")>()), newDraw: () => { app.frozen = app.drawn = null; } }));
  await armar();
  await entrar();
  await escribir(TRES);
  await enMarcha();
  await salio();
  // La escena del resultado (`../show/show.ts`) trae los botones de la página y los devuelve al cerrarse. Con un toque de verdad no
  // se entera de que la ronda se soltó: mira antes de que el botón haga lo suyo.
  const fin = $("stand-otra").parentElement as HTMLElement, escena = document.createElement("div"), x = document.createElement("button");
  escena.className = "sala pantalla sg";
  escena.setAttribute("role", "dialog");
  escena.setAttribute("aria-modal", "true");
  x.className = "sg-x";
  x.addEventListener("click", () => {
    fin.append($("stand-otra"));
    escena.remove();
  });
  escena.append(x, $("stand-otra"));
  document.body.append(escena);
  let abierta: boolean | null = null;
  $("stand-otra").addEventListener("click", () => { abierta = escena.isConnected; });
  $("stand-otra").click();
  expect(abierta).toBe(false);
  expect(app.drawn).toBeNull();
  expect(document.body.dataset.standArrancando).toBe("1");
  $("stand-cambiar").click();
  await turno();
  expect(document.body.dataset.standArrancando).toBeUndefined();
});

it("en la tele un nombre que se pasa por menos de un píxel se acomoda, y uno de una palabra nunca lleva puntos suspensivos", async () => {
  const { acomodar } = await import("./stand");
  // Cada letra mide 8 y el lugar 66: «Carla Ro» mide 64, y con sus bordes se pasa por medio píxel, que el navegador redondea para abajo.
  const mide = (x: Element): number => Math.max(...(x.classList.contains("mu-dos") ? (x.textContent ?? "").split(/[ -]/) : [x.textContent ?? ""]).map((s) => s.length * 8)) + (x.classList.contains("mu-dos") ? 2 : 6);
  const deNombre = (x: Element): boolean => x.classList.contains("mu-n");
  const mock = [
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) { return deNombre(this) ? Math.min(66, mide(this)) : 56; }),
    vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(function (this: Element) { const m = mide(this); return m > 66 && m <= 66.5 ? 66 : Math.max(66 < m ? m : 0, Math.min(66, m)); }),
  ];
  const ul = document.createElement("ul"), van = ["Carla R.", "Constantinopla R.", "Ana", "Bartholomeusz", "Hermenegildas R.", "Hermenegildas P."];
  ul.append(...van.map((s) => { const li = document.createElement("li"), x = document.createElement("span"); x.className = "mu-n"; x.textContent = s; li.append(x); return li; }));
  acomodar(ul);
  const [carla, maxi, ana, barto] = [...ul.querySelectorAll<HTMLElement>(".mu-n")] as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
  // «Carla R.» mide 70: baja a otro renglón.
  expect([carla.textContent, carla.classList.contains("mu-dos")]).toEqual(["Carla R.", true]);
  // Ni en dos renglones: el nombre solo, con la letra que entra entera.
  expect([maxi.textContent, maxi.classList.contains("mu-dos"), Number(maxi.style.getPropertyValue("--k")) * 112 <= 66 - 6]).toEqual(["Constantinopla", false, true]);
  // Si el nombre solo es el de dos, lleva su inicial, y tampoco se corta.
  const dos = [...ul.querySelectorAll<HTMLElement>(".mu-n")].slice(4);
  expect(dos.map((x) => [x.textContent, x.classList.contains("mu-dos"), Number(x.style.getPropertyValue("--k")) * 104 <= 66 - 2])).toEqual([["Hermenegildas R.", true, true], ["Hermenegildas P.", true, true]]);
  expect([ana.textContent, ana.style.getPropertyValue("--k")]).toEqual(["Ana", ""]);
  expect([barto.textContent, Number(barto.style.getPropertyValue("--k")) * 104 <= 66 - 6]).toEqual(["Bartholomeusz", true]);
  for (const m of mock) m.mockRestore();
});

it("con mucha gente se lee el nombre de cada uno, no su tratamiento, un emoji ni un artículo", async () => {
  const { abreviados } = await import("../../foto/nombres");
  expect(abreviados(["Dr. José Quispe Mamani", "🎉 Ana Paz", "De la Cruz Nora", "Los Kjarkas", "Familia Quispe Mamani", "Beto"], 60)).toEqual(["José", "Ana", "De la Cruz", "Los Kjarkas", "Familia Quispe", "Beto"]);
  expect(abreviados(["Dr. José Quispe Mamani", "Familia Quispe Mamani"], 88)).toEqual(["José Q.", "Familia Quispe Mamani"]);
  // Sin nombre, un apellido con «de la» va entero: «De C.» decía menos que con las figuras más chicas.
  for (const lado of [56, 88, 220]) expect(abreviados(["De la Cruz", "Beto Paz"], lado)[0]).toBe("De la Cruz");
  // En árabe, «عبد» solo no es nadie, y serían dos iguales.
  expect(abreviados(["عبد الرحمن", "عبد الله الشريف", "أبو بكر الشريف"], 60)).toEqual(["عبد الرحمن", "عبد الله", "أبو بكر"]);
});

it("con las figuras más chicas, dos personas con el mismo nombre no se leen igual", async () => {
  const { abreviados } = await import("../../foto/nombres");
  expect(abreviados(["Guadalupe Fernández", "GUADALUPE Hernández", "Rosa Condori", "José Quispe", "José Martín de la Vega", "Ana"], 56)).toEqual(["Guadalupe F.", "GUADALUPE H.", "Rosa", "José Q.", "José Martín V.", "Ana"]);
  // Si la inicial tampoco las separa, va el apellido.
  expect(abreviados(["Guadalupe Flores", "Guadalupe Fernández"], 56)).toEqual(["Guadalupe Flores", "Guadalupe Fernández"]);
});

it("en la pantalla grande nadie pierde el apellido cuando el segundo nombre también puede ser uno", async () => {
  const { abreviados } = await import("../../foto/nombres");
  const van = ["Ana Victoria Condori", "José Martín de la Vega", "Juan Laura Mamani", "María José Gutiérrez"];
  expect(abreviados(van, 220)).toEqual(["Ana Victoria Condori", "José Martín de la Vega", "Juan Laura Mamani", "María Gutiérrez"]);
  expect(abreviados(van, 108)).toEqual(["Ana Victoria C.", "José Martín V.", "Juan Laura M.", "María G."]);
  // Dos que se leerían igual van enteros.
  expect(abreviados(["Ana Victoria Condori", "Ana Victoria Choque"], 108)).toEqual(["Ana Victoria Condori", "Ana Victoria Choque"]);
});

/** Una lista con lo que mide cada nombre como lo mide el navegador: las mayúsculas ocupan más, se parte por palabras o después de un guion, y nunca una palabra. */
function enLaLista(van: readonly string[], lugar: number): HTMLElement[] {
  const lista = document.createElement("ul"), RENGLON = 17;
  const mide = (s: string): number => [...s].reduce((x, c) => x + (c === " " ? 4 : c === c.toUpperCase() && c !== c.toLowerCase() ? 12 : 8), 0);
  lista.replaceChildren(...van.map((dice) => {
    const n = Object.assign(document.createElement("span"), { className: "mu-n", textContent: dice }), dos = (): boolean => n.classList.contains("mu-dos");
    const trozos = (): string[] => (n.textContent ?? "").split(/ |(?<=-)/);
    const renglones = (): number => {
      let son = 1, va = 0;
      for (const p of trozos()) {
        if (va && va + 4 + mide(p) > lugar) (son++, (va = 0));
        va += (va ? 4 : 0) + mide(p);
      }
      return son;
    };
    Object.defineProperties(n, {
      clientWidth: { get: () => (dos() ? lugar : Math.min(lugar, mide(n.textContent ?? ""))) },
      scrollWidth: { get: () => (dos() ? Math.max(lugar, ...trozos().map(mide)) : mide(n.textContent ?? "")) },
      clientHeight: { get: () => (dos() ? Math.min(2, renglones()) * RENGLON : 26) },
      scrollHeight: { get: () => (dos() ? renglones() * RENGLON : 26) },
    });
    return n;
  }));
  // Lo que mide la figura: el nombre puede medir hasta 10 más (stand.css).
  Object.defineProperty(lista, "clientWidth", { value: lugar - 10 });
  return [...lista.children] as HTMLElement[];
}

it("el nombre que no entra baja a otro renglón según lo que mide, y si quiere tres va más corto", async () => {
  const { acomodar } = await import("./stand"), ns = enLaLista(["Beto", "ROSA CONDORI", "Familia Quispe Mamani", "Fernández-Gutiérrez", "Familia Fernández de la Vega", "Genoveva Victoria Fernández"], 98);
  acomodar(ns[0]?.parentElement as HTMLElement);
  expect(ns.map((n) => n.classList.contains("mu-dos"))).toEqual([false, true, true, true, true, true]);
  expect(ns.map((n) => n.textContent)).toEqual(["Beto", "ROSA CONDORI", "Familia Quispe", "Fernández-Gutiérrez", "Familia Fernández", "Genoveva V. Fernández"]);
});

it("al acortarse nadie pierde el apellido ni queda igual que otra persona", async () => {
  const { acomodar } = await import("./stand"), van = ["Guadalupe Victoria Fernández", "Guadalupe Victoria Hernández", "Familia Quispe Mamani", "Familia Quispe Condori", "Alejandra Montenegro (1)", "Alejandra Montenegro (2)", "Guadalupe Fernández"];
  const ns = enLaLista(van, 104);
  acomodar(ns[0]?.parentElement as HTMLElement);
  const dicen = ns.map((n) => n.textContent ?? "");
  expect(new Set(dicen).size).toBe(van.length);
  expect(dicen).toEqual(["Guadalupe V. Fernández", "Guadalupe V. Hernández", "Familia Q. Mamani", "Familia Q. Condori", "Alejandra M. (1)", "Alejandra M. (2)", "Guadalupe Fernández"]);
});

it("una palabra no se parte: si es más ancha que el lugar se achica un poco su letra, y nunca de más", async () => {
  const { acomodar } = await import("./stand"), ns = enLaLista(["Alejandra", "Ana", "Hermenegilda Paz", "MONTENEGROS"], 66);
  acomodar(ns[0]?.parentElement as HTMLElement);
  const letra = ns.map((n) => n.style.getPropertyValue("--k"));
  // Entera y en un renglón, con la letra un poco más chica. La que ni así entra se achica lo que haga falta: nunca con puntos suspensivos.
  expect([ns[0]?.textContent, ns[0]?.classList.contains("mu-dos"), Number(letra[0]) >= 0.7 && Number(letra[0]) < 1]).toEqual(["Alejandra", false, true]);
  expect([letra[1], ns[2]?.textContent, letra[3], ns[3]?.classList.contains("mu-dos")]).toEqual(["", "H. Paz", String(59 / 126), false]);
  const css = readFileSync(join(process.cwd(), "src/ui/mundo/stand.css"), "utf8"), de = css.split(".mu-llegaron .mu-n").slice(1).map((x) => x.split("}")[0]).join("");
  expect(de).not.toContain("overflow-wrap");
  expect(de).toContain("font-size: calc(var(--k, 1) * ");
});

it("en la tele todas las figuras miden lo mismo, y el segundo renglón de la última fila tiene su lugar", async () => {
  await armar();
  await entrar();
  Object.defineProperties($("mundo-stand-llegaron"), { clientWidth: { value: 900 }, clientHeight: { value: 500 } });
  await mostrarElQr();
  await escribir(["Familia Quispe Mamani", "Beto", ...Array.from({ length: 30 }, (_, i) => `Persona ${i}`)]);
  expect([...document.querySelectorAll<HTMLElement>("#mundo-stand-llegaron .mu-fig")].filter((f) => f.style.height !== "")).toEqual([]);
  const css = readFileSync(join(process.cwd(), "src/ui/mundo/stand.css"), "utf8"), de = (sel: string): string => css.split(sel)[1]?.split("}")[0] ?? "";
  // Lo que el segundo renglón baja de su fila es lo que la lista se alarga abajo, afuera de su alto: no entra menos gente ni queda más chica.
  const baja = /margin-bottom: -(\d+)px/.exec(de(".mu-n.mu-dos {"))?.[1];
  expect(de("body[data-mundo-tele] .mu-llegaron {")).toContain(`margin: 0 0 -${baja}px; padding: 0 0 ${baja}px;`);
});

it("cada persona entra lo más grande que se puede, y si no entran todas se dice cuántas más hay", async () => {
  const { comoEntran } = await import("./stand");
  expect(comoEntran(3, 1000, 600)).toMatchObject({ lado: 260 });
  expect(comoEntran(12, 1000, 600).entran).toBeGreaterThanOrEqual(12);
  expect(comoEntran(60, 1000, 600).lado).toBeLessThan(comoEntran(12, 1000, 600).lado);
  expect(comoEntran(200, 1000, 600).entran).toBeLessThan(200);
  expect(comoEntran(5, 0, 0)).toEqual({ lado: 56, entran: 1 });
});

it("con el celular acostado, en el stand Cambiar juego no va encima del nombre del juego", () => {
  // Ahí el nombre tiene solo la columna de al lado del QR. En la herramienta tiene toda la fila (se mide en scripts/probar-evento.mjs).
  const stand = readFileSync("src/ui/mundo/stand.css", "utf8"), mundo = readFileSync("src/ui/mundo/mundo.css", "utf8");
  const hasta = Number(/@media \(max-height: 480px\) and \(min-width: 600px\) and \(max-width: (\d+)px\) \{\s*\.mu-escena/.exec(mundo)?.[1]);
  const escondido = [...stand.matchAll(/@media \(min-width: (\d+)px\) and \(max-width: (\d+)px\) and \(max-height: 480px\) \{ body\[data-stand="1"\]:not\(\[data-mundo-despues\]\) \.mu-(?:abajo|cambiar) \{ display: none; \} \}/g)].map((m) => [Number(m[1]), Number(m[2])]);
  expect(hasta).toBe(1099);
  for (const ancho of [600, 667, 799, 800, 844, 932, hasta]) expect(escondido.some(([de, a]) => ancho >= de! && ancho <= a!), `${ancho}`).toBe(true);
});
