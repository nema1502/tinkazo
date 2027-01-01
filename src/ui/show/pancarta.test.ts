// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import type { Logo } from "../../logo";
import { LUGARES, optico } from "../../logo-lugares";
import { altoDelLogo, esRetrato } from "./disposicion";

const LOGO: Logo = { t: "image/png", b: "AAAA" }, OTRO: Logo = { t: "image/png", b: "BBBB" };
const deMentira = vi.hoisted(() => ({ abre: vi.fn(), crea: vi.fn(), en3D: true, oscura: false }));
vi.mock("../../games/webgl", async (de) => ({ ...(await de<object>()), hasWebGL: () => deMentira.en3D }));
vi.mock("../../logo", () => ({ logoALienzo: deMentira.abre, huellaLogo: (l: Logo) => l.b }));
vi.mock("../../logo-apoyo", async (de) => ({ ...(await de<object>()), mirarLogo: () => ({ tinta: { cubos: [], contorno: [], densidad: 0.3, radio: 0.5 }, placa: { color: deMentira.oscura ? "#171126" : null, tinta: [0, 0, 1, 1] }, forma: deMentira.oscura ? "placa" : "suelto" }) }));
vi.mock("../../games/tres/fiesta/pancarta", () => ({ crearPancarta: deMentira.crea }));
vi.mock("../../foto/pancarta", () => ({}));
const { altoEnElCartelito, estorbosDe, pancartaDe, prepararLaMarca } = await import("./pancarta"), { marcarEnMarcha, soltarLaMarcha } = await import("../sorteo-en-marcha"), { anotarPancarta, pancartaAnotada } = await import("../../games/tres/fiesta/puente");

/** Un logo que todavía no se abrió: la tela de uno que ya se hizo se recuerda. */
let nuevos = 0;
const otroLogo = (): Logo => ({ t: "image/png", b: `NUEVO${++nuevos}` });
const ultima = () => deMentira.crea.mock.calls.at(-1)![0] as { p: number; seVe(si: boolean): void; tapada(): boolean };
const archivo = (): HTMLCanvasElement => Object.assign(document.createElement("canvas"), { width: 300, height: 100 });
beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  deMentira.abre.mockImplementation(async () => archivo());
  Range.prototype.getBoundingClientRect = () => ({ width: 300, right: 420, bottom: 150 }) as DOMRect;
});
afterEach(() => {
  anotarPancarta(null);
  document.body.innerHTML = "";
  delete document.body.dataset.pancarta;
  document.body.removeAttribute("data-con-nombre");
  vi.clearAllMocks();
});

describe("la pancarta que baja con el juego", () => {
  it("con logo queda anotada antes del golpe, y recién al plantarse sobra el cartelito", async () => {
    await pancartaDe(LOGO);
    const hace = pancartaAnotada();
    expect(hace).not.toBeNull();
    hace!();
    const tela = ultima();
    expect(tela.p).toBeCloseTo(3, 5);
    expect(document.body.dataset.pancarta).toBeUndefined();
    tela.seVe(true);
    expect(document.body.dataset.pancarta).toBe("1");
    // Al girar el celular ya no entra, o la fiesta terminó: vuelve.
    tela.seVe(false);
    expect(document.body.dataset.pancarta).toBeUndefined();
  });

  it("si la misma marca se vuelve a pedir con la fiesta en marcha, el cartelito no reaparece al lado de la pancarta", async () => {
    await pancartaDe(LOGO);
    pancartaAnotada()!();
    const tela = ultima();
    tela.seVe(true);
    await pancartaDe(LOGO);
    expect(document.body.dataset.pancarta).toBe("1");
    // Y la de un juego que ya se fue no toca lo de la que sigue.
    pancartaAnotada()!();
    ultima().seVe(true);
    tela.seVe(false);
    expect(document.body.dataset.pancarta).toBe("1");
    ultima().seVe(false);
    expect(document.body.dataset.pancarta).toBeUndefined();
  });

  it("al repetir un show el logo del comprobante va al lado de la llama", async () => {
    const { enLaEsquina } = await import("./pancarta");
    document.body.innerHTML = '<div class="rep-arriba"><span class="st-brand"></span><button></button></div>';
    enLaEsquina(document.querySelector(".st-brand"), LOGO);
    expect(document.querySelector(".st-brand + .logo-pieza + button")).not.toBeNull();
    enLaEsquina(null, LOGO);
    expect(document.querySelectorAll(".logo-pieza")).toHaveLength(1);
  });

  it("con la lista a todo el alto la marca va una sola vez, en la esquina, y no apagada atrás del velo", async () => {
    await pancartaDe(LOGO);
    pancartaAnotada()!();
    document.body.innerHTML = '<div class="sg sg-todos sg-en-el-mundo"></div>';
    expect(ultima().tapada()).toBe(false);
    document.querySelector(".sg")!.classList.add("sg-sin-podio");
    expect(ultima().tapada()).toBe(true);
  });

  it("escondido a la vista, el logo de la esquina sigue para quien escucha la pantalla, y no ocupa lugar", () => {
    const hoja = document.createElement("style");
    hoja.textContent = readFileSync("src/ui/show/pancarta.css", "utf8");
    document.body.innerHTML = '<div class="sg sg-gano sg-en-el-mundo"><div class="sg-logo"><span class="logo-pieza"><span class="logo-placa"><canvas role="img" aria-label="Logo"></canvas></span></span></div></div>';
    document.head.append(hoja);
    const placa = getComputedStyle(document.querySelector(".logo-placa")!);
    expect(placa.position).not.toBe("absolute");
    document.body.dataset.pancarta = "1";
    const con = getComputedStyle(document.querySelector(".logo-placa")!);
    expect([con.display, con.visibility, con.position]).toEqual([expect.not.stringMatching("none"), "visible", "absolute"]);
    expect(hoja.textContent).toMatch(/\.logo-placa \{[^}]*clip-path: inset\(50%\)/);
    hoja.remove();
  });

  it("el logo de la tela se compara con el de la esquina: la misma cuenta del show", () => {
    const visto = { tinta: { cubos: [], contorno: [], densidad: 0.3, radio: 0.5 }, placa: { color: "#ffffff", tinta: [0, 0, 1, 1] }, forma: "placa" } as never;
    for (const [W, H] of [[1920, 1080], [1366, 768], [390, 844], [844, 390], [568, 320], [820, 1180]] as const) for (const w of [300, 100]) {
      const fuente = Object.assign(document.createElement("canvas"), { width: w, height: 100 }), cual = LUGARES[W <= 700 ? "ganoCel" : "gano"], k = Math.min(W / cual.ref[0], H / cual.ref[1]);
      const suyo = optico({ alto: Math.min(cual.alto * k, altoDelLogo(H, esRetrato(W, H))), ancho: cual.ancho * k }, w / 100).h;
      expect(altoEnElCartelito(fuente, { recorte: [0, 0, 1, 1], visto }, W, H), `${W} ${w}`).toBeCloseTo(suyo, 5);
      expect(altoEnElCartelito(fuente, { recorte: [0, 0.25, 1, 0.75], visto }, W, H)).toBeCloseTo(suyo / 2, 5);
    }
  });

  it("sin logo no hay ninguna, y la del juego anterior no queda para el que sigue", async () => {
    await pancartaDe(LOGO);
    pancartaAnotada()!();
    const tela = ultima();
    tela.seVe(true);
    await pancartaDe(null);
    expect(pancartaAnotada()).toBeNull();
    // El juego cierra y su fiesta sigue en pantalla: el cartelito no vuelve.
    expect(document.body.dataset.pancarta).toBe("1");
    // Cuando la fiesta se suelta no queda nada para un sorteo sin logo.
    tela.seVe(false);
    expect(document.body.dataset.pancarta).toBeUndefined();
    await pancartaDe(OTRO);
    expect(document.body.dataset.pancarta).toBeUndefined();
  });

  it("si el juego se cierra mientras baja, no aparece después", async () => {
    let suelta = (_: HTMLCanvasElement): void => undefined;
    deMentira.abre.mockImplementationOnce(() => new Promise<HTMLCanvasElement>((listo) => (suelta = listo)));
    const va = pancartaDe(otroLogo());
    await pancartaDe(null);
    suelta(archivo());
    await va;
    expect(pancartaAnotada()).toBeNull();
  });

  it("si a la marca le toca una tela oscura, va la versión que hizo para lo oscuro, la misma de la esquina", async () => {
    const con = (tela: string) => deMentira.oscura = tela === "oscura";
    const abiertos = (): string[] => deMentira.abre.mock.calls.map(([l]) => (l as Logo).b);
    const [uno, dos, tres] = [otroLogo(), otroLogo(), otroLogo()];
    con("oscura");
    await pancartaDe(uno, OTRO);
    expect(abiertos()).toEqual([uno.b, OTRO.b]);
    deMentira.abre.mockClear();
    // Sin otra versión, o sobre una tela clara, el de siempre.
    await pancartaDe(dos, dos);
    con("clara");
    await pancartaDe(tres, OTRO);
    expect(abiertos()).toEqual([dos.b, tres.b]);
  });

  it("en un aparato sin 3D no baja nada: sigue el logo de la esquina", async () => {
    deMentira.en3D = false;
    try {
      await pancartaDe(LOGO);
      expect(deMentira.abre).not.toHaveBeenCalled();
      expect(pancartaAnotada()).toBeNull();
    } finally {
      deMentira.en3D = true;
    }
  });

  it("al empezar otro juego queda la foto de la fiesta con su marca, y ahí el cartelito no vuelve: en la pantalla que sigue, sí", async () => {
    const hoja = document.createElement("style");
    hoja.textContent = readFileSync("src/ui/show/pancarta.css", "utf8");
    document.head.append(hoja);
    const capa = (adentro: string): string => `<div class="sg sg-gano sg-en-el-mundo">${adentro}<div class="sg-logo"><span class="logo-placa"></span></div></div>`, donde = (i: number): string => getComputedStyle(document.querySelectorAll(".logo-placa")[i]!).position;
    document.body.innerHTML = capa('<canvas class="sg-foto-del-mundo"></canvas><canvas id="tres-canvas"></canvas>') + capa("");
    await pancartaDe(LOGO);
    pancartaAnotada()!();
    ultima().seVe(true);
    ultima().seVe(false);
    expect(document.body.dataset.pancarta).toBeUndefined();
    expect(donde(0)).toBe("absolute");
    expect(donde(1)).not.toBe("absolute");
    // Sin foto la fiesta se cerró de verdad, o la pancarta dejó de entrar: vuelve en todas.
    document.body.innerHTML = capa('<canvas id="tres-canvas"></canvas>');
    ultima().seVe(true);
    ultima().seVe(false);
    expect(donde(0)).not.toBe("absolute");
    hoja.remove();
  });

  it("con todos juntos, lo oscuro de arriba cambia de a poco y no en un cuadro, y sin la marca es el mismo de siempre", () => {
    const suya = readFileSync("src/ui/show/pancarta.css", "utf8"), deSiempre = /\.sg-todos\.sg-en-el-mundo::before \{[^}]*background: linear-gradient\(([^;]*)\);/.exec(readFileSync("src/ui/show/show.css", "utf8"))![1]!;
    expect(suya).toMatch(/@property --sg-velo \{ syntax: "<number>"; inherits: false; initial-value: 1; \}/);
    // El cambio está en la regla de los dos estados, que es lo que lo hace de a poco en los dos sentidos.
    expect(suya).toMatch(/\n\.sg-todos\.sg-en-el-mundo:not\(\.sg-sin-podio\)::before \{ --sg-velo: 1; transition: --sg-velo \.\d+s/);
    expect(suya).toMatch(/\.sg\[data-pancarta\]\)\.sg-todos\.sg-en-el-mundo:not\(\.sg-sin-podio\)::before \{ --sg-velo: 0; \}/);
    // Con el velo en 1, arriba y abajo son los de show.css.
    for (const parada of [...suya.matchAll(/linear-gradient\(rgb\(23 17 38 \/ calc\(\.8 \* var\(--sg-velo\)\)\), (rgb\(23 17 38 \/ 0\) 24%)\)/g), ...suya.matchAll(/linear-gradient\((rgb\(23 17 38 \/ 0\) 56%, rgb\(23 17 38 \/ \.9\) 92%)\)/g)]) expect(deSiempre).toContain(parada[1]);
    expect(deSiempre).toContain("rgb(23 17 38 / .8)");
  });

  it("si el archivo no se abre, sigue el logo de la esquina", async () => {
    const logo = otroLogo();
    deMentira.abre.mockImplementation(async () => null);
    await pancartaDe(logo);
    expect(pancartaAnotada()).toBeNull();
    // No se recuerda: si la vez siguiente abre, va.
    deMentira.abre.mockImplementation(async () => archivo());
    await pancartaDe(logo);
    expect(pancartaAnotada()).not.toBeNull();
  });

  it("con varios premios la tela se hace una vez, y no en cada juego", async () => {
    const logo = otroLogo(), telas = (): unknown => (pancartaAnotada()!(), (ultima() as unknown as { lienzo: unknown }).lienzo);
    await pancartaDe(logo);
    const primera = telas();
    await pancartaDe(null);
    await pancartaDe(logo);
    expect(telas()).toBe(primera);
    expect(deMentira.abre).toHaveBeenCalledOnce();
    await pancartaDe(otroLogo());
    expect(telas()).not.toBe(primera);
  });

  it("mientras se arma la lista queda hecha, y con un sorteo en marcha no se trabaja: la hace su juego", async () => {
    const logo = otroLogo(), sorteo = {};
    marcarEnMarcha(sorteo);
    await prepararLaMarca(logo);
    expect(deMentira.abre).not.toHaveBeenCalled();
    soltarLaMarcha(sorteo);
    await prepararLaMarca(logo);
    expect(deMentira.abre).toHaveBeenCalledOnce();
    // Nada se ve por prepararla, y el juego la encuentra hecha.
    expect(pancartaAnotada()).toBeNull();
    await pancartaDe(logo);
    expect(deMentira.abre).toHaveBeenCalledOnce();
    expect(pancartaAnotada()).not.toBeNull();
  });

  it("al repetir un show en un celular angosto, el logo se achica hasta donde empieza el sonido, y con lugar queda como es", async () => {
    const { enLaEsquina } = await import("./pancarta"), caja = (left: number, width: number): DOMRect => ({ left, width, right: left + width }) as DOMRect;
    vi.stubGlobal("innerWidth", 360);
    // La fila todavía no está en la página cuando el logo se abre: lo que avisa es que aparece.
    let alCambiar = (): void => undefined, mira: Element | null = null;
    vi.stubGlobal("ResizeObserver", class {
      constructor(f: () => void) { alCambiar = f; }
      observe(e: Element): void { mira = e; }
    });
    const anchoDe = (pantalla: number): number => {
      const fila = document.querySelector<HTMLElement>(".rep-arriba")!, pieza = document.querySelector<HTMLElement>(".logo-pieza")!;
      fila.getBoundingClientRect = () => caja(0, pantalla);
      document.querySelector<HTMLElement>(".rep-x")!.getBoundingClientRect = () => caja(pantalla, 48);
      pieza.getBoundingClientRect = () => caja(160, parseFloat(pieza.querySelector<HTMLElement>(".logo-placa")!.style.width));
      alCambiar();
      return parseFloat(pieza.querySelector<HTMLElement>(".logo-placa")!.style.width);
    };
    const suya = document.createElement("div");
    suya.innerHTML = '<div class="rep-arriba" style="padding-right: 12px"><span class="st-brand"></span><button class="rep-x"></button></div>';
    enLaEsquina(suya.querySelector(".st-brand"), otroLogo());
    await vi.waitFor(() => expect(suya.querySelector<HTMLElement>(".logo-pieza")!.dataset.listo).toBe("1"));
    document.body.replaceChildren(suya);
    expect(mira).toBe(suya.firstElementChild);
    // El borde, la equis, el sonido (68 en un navegador, con su palabra) y lo que los separa.
    const lugar = 360 - 12 - (48 + 8) - (48 * 1.45 + 8) - 160, entero = anchoDe(520);
    expect(48 * 1.45).toBeGreaterThanOrEqual(68);
    expect(anchoDe(360)).toBeCloseTo(lugar, 3);
    expect(entero).toBeGreaterThan(lugar);
    // Al girar el celular vuelve a su tamaño.
    expect(anchoDe(520)).toBeCloseTo(entero, 5);
    vi.unstubAllGlobals();
  });
});

describe("lo que no toca", () => {
  const alMedio = (van: ReturnType<typeof estorbosDe>, W: number): number => Math.max(0, ...van.filter((e) => e.x < W / 2 && e.x + e.w > W / 2).map((e) => e.y + e.h));
  it("con todos juntos, el título hasta donde llegan sus letras: al medio queda libre", () => {
    document.body.innerHTML = '<div class="sg sg-todos"><h2 class="sg-titulo">Ganaron<small>Salieron entre 12 personas</small></h2></div>';
    const van = estorbosDe(1920, 1080);
    expect(van).toContainEqual({ x: 0, y: 0, w: 420, h: 150 });
    expect(alMedio(van, 1920)).toBe(0);
    // En un celular parado, el título es un renglón entero.
    expect(alMedio(estorbosDe(390, 844), 390)).toBe(150);
    document.body.toggleAttribute("data-con-nombre", true);
    expect(alMedio(estorbosDe(1920, 1080), 1920)).toBe(52);
  });

  it("en un ensayo, en el celular y con todos juntos, no va: el aviso que llega después baja todo y la sacaba a los segundos", () => {
    const todo = { x: 0, y: 0, w: 390, h: 844 }, { body } = document;
    body.innerHTML = '<div class="sg sg-todos"><h2 class="sg-titulo">Ganaron</h2></div>';
    expect(estorbosDe(390, 844)).not.toContainEqual(todo);
    try {
      for (const modo of ["demo", "ensayo", "stand"]) {
        body.dataset[modo] = "1";
        expect(estorbosDe(390, 844), modo).toEqual([todo]);
        // En la compu el aviso va al lado del título.
        expect(estorbosDe(1920, 1080).some((e) => e.w === 1920 && e.h === 1080), modo).toBe(false);
        delete body.dataset[modo];
      }
      body.dataset.ensayo = "1";
      body.innerHTML = '<div class="sg sg-gano"></div>';
      expect(estorbosDe(390, 844)).not.toContainEqual(todo);
    } finally {
      for (const modo of ["demo", "ensayo", "stand"]) delete body.dataset[modo];
    }
  });

  it("los botones que llegan con el resultado tienen su lugar desde el golpe", () => {
    document.body.innerHTML = '<div class="sg sg-gano"></div>';
    const antes = estorbosDe(1920, 1080);
    document.querySelector(".sg")!.innerHTML = '<button class="sg-x"></button><div class="sg-logo"></div>';
    expect(estorbosDe(1920, 1080)).toEqual(antes);
    expect(antes.some((e) => e.x + e.w === 1920 && e.w > 130 && e.h > 64)).toBe(true);
  });

  it("con una persona en el celular, el QR de la izquierda", () => {
    document.body.innerHTML = '<div class="sg sg-gano"></div>';
    expect(estorbosDe(390, 844, [{ w: 112, h: 112 }])).toContainEqual({ x: 0, y: 0, w: 112, h: 112 });
  });
});
