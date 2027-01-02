// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loQueDice } from "../qr-dicho";

vi.mock("../qr", () => ({ pintarQrDelComprobante: vi.fn(async (img: HTMLImageElement, enlace: string) => {
  img.dataset.enlace = enlace;
  loQueDice.set(img, enlace);
  img.src = `data:,${enlace.length}`;
  return true;
}) }));
vi.mock("../../enlace-corto", async (de) => {
  const real = await de<typeof import("../../enlace-corto")>();
  return { ...real, acortar: vi.fn(async () => null), enlaceParaElQr: vi.fn(real.enlaceParaElQr), alAcortar: (oye: (ruta: string, c: Corto) => void) => {
    const baja = real.alAcortar(oye);
    h.oyen.add(oye);
    return () => (baja(), void h.oyen.delete(oye));
  } };
});
const h = vi.hoisted(() => ({ logo: false, soltar: vi.fn(), oyen: new Set<(ruta: string, c: Corto) => void>() }));
/** Otro lugar de la página hizo el enlace corto de `ruta`. */
const llegaElCorto = (ruta: string, c: Corto): void => h.oyen.forEach((oye) => oye(ruta, c));
vi.mock("../logo-sorteo", async (de) => ({
  ...(await de<object>()),
  logoDelSorteo: () => (h.logo ? {} : null),
  piezaEnGrande: () => (h.logo ? Object.assign(document.createElement("span"), { className: "logo-pieza", soltar: h.soltar }) : null),
}));
vi.mock("../../premios-vivos/lienzo", async (de) => {
  const deVerdad = await de<typeof import("../../premios-vivos/lienzo")>();
  return { ...deVerdad, cargarPremios: vi.fn(deVerdad.cargarPremios) };
});
vi.mock("../../games/overlay", async (de) => ({ ...(await de<object>()), skipGame: vi.fn() }));

import type { Corto } from "../../enlace-corto";
import { caraDelShow } from "../../games/cara";
import { skipGame } from "../../games/overlay";
import { cargarPremios } from "../../premios-vivos/lienzo";
import { anotarFiesta, anotarMundo, type Encuadre, type EnPantalla, type FiestaAbierta, type MundoAnotado, type QuienFesteja } from "../../games/tres/fiesta/puente";
import { podiosDe, type Podio } from "../../games/tres/fiesta/pasos";
import { app, juegoQueSeJuega, type Beacon } from "../../state";
import { alTocarAusente } from "../resultado-ganadores";
import { setLang } from "../../i18n";
import { decirQuienMira, pantallaDelShow, type ResultadoParaVer, type ShowQueEmpieza } from "./enganche";
import { cualDeLosIguales, datosDeGano, gentioDe, montarElShow } from "./show";
import { bajarLoDeVarios } from "./varios";
import { escribir, NADA } from "../../vestidor/codigo";
import { vestirALaLista } from "../../vestidor/registro";
import { volverAVer, type AvisoDelShow } from "./momentos";
import { aplicarMundo } from "../mundo/bandera";
import { cascada, type Pantalla } from "../ventanas/cascada-prueba";

await bajarLoDeVarios();

/**
 * La pantalla del show con la cara nueva: nada delata a nadie antes del golpe, los botones son los de la página y vuelven a su
 * lugar, y con lugares por mostrar no sale nada que nombre a los que faltan.
 */
const NOMBRES = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina"];
const baliza = { round: 7, randomness: "ab".repeat(32), signature: "" } as Beacon;
const POR_LUGAR = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Termo";
let avisos: AvisoDelShow[] = [];

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const escena = (): HTMLElement | null => document.querySelector(".sg");
const paso = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const unCuadro = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

function pagina(): void {
  document.body.innerHTML = `<div id="stadium"></div><div id="winner-box">
    <div id="winner-cards"></div><p id="grab-estado" style="display:none"></p>
    <section id="again-row"><div class="row" id="again-acciones"><button class="primary" id="btn-again-sin">Siguiente: Termo</button><button class="ghost" id="btn-proof">Compartir</button></div></section>
    <div class="row grande-row"><button id="btn-grande">En grande</button><button id="btn-otro-juego">Otro juego</button><a id="btn-whatsapp">WhatsApp</a></div>
    <details id="mas-resultado"><summary>Más</summary><div class="row"><button id="btn-again-nueva">Cambiar lista</button><button id="btn-copy">Copiar</button></div></details></div>`;
  document.body.dataset.mundo = "1";
}
function sortear(premio: string, winners: number[], revelados?: number): void {
  app.frozen = { names: NOMBRES, listHash: "ab", ts: 0, at: "-", prize: premio, round: 7 } as unknown as typeof app.frozen;
  app.drawn = { beacon: baliza, winners, ...(revelados ? { revelados } : {}) } as typeof app.drawn;
}
const show = (mas: Partial<ShowQueEmpieza> = {}): ShowQueEmpieza => ({ nombres: NOMBRES, ganadores: [1], premio: "Termo", vistos: [], total: 1, turnos: false, stand: false, ...mas });
const resultado = (mas: Partial<ResultadoParaVer> = {}): ResultadoParaVer => ({ enlace: Promise.resolve("https://tinkazo.app/verificar.html#x"), corto: false, volverA: $("btn-proof") as HTMLButtonElement, vistos: [0], recien: 0, noEsta: null, ...mas });
/** El QR ya está dibujado. */
/** El código agrandado (`../qr-grande.ts`). Sin pantalla no hay `showModal`: se abre a mano. */
const qrGrande = (): HTMLDialogElement | null => document.querySelector<HTMLDialogElement>("dialog.qr-grande[open]");
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false;
  this.dispatchEvent(new Event("close"));
};
const conSuQr = (): Promise<void> => vi.waitFor(() => expect(document.querySelector(".sg-qr:not([hidden], .sg-qr-viene)")).not.toBeNull());
const golpe = (): boolean | undefined => caraDelShow()?.corona({ nombres: ["Beto Ríos"], personas: [1], desde: null, hace: 0 });

describe("la tarjeta mientras llega el número", () => {
  it("en un celular lo de Ya casi va arriba del botón de saltar, y no debajo", () => {
    const css = readFileSync("src/ui/show/show.css", "utf8"), saltar = Number(/:is\(\.st-actions button, \.gc-saltar\) \{ min-height: (\d+)px/.exec(css)?.[1]);
    const [piso = NaN, desde = NaN, tope = NaN] = (/body\[data-mundo\] \.gc-graba \{ top: auto; bottom: clamp\((\d+)px, (\d+)px - 100vw, (\d+)px\)/.exec(css) ?? []).slice(1).map(Number);
    expect(saltar).toBeGreaterThan(0);
    // El botón va a 20 de abajo, o a 34 si está la barra del iPhone, con su canto.
    for (const ancho of [320, 360, 390, 430, 480]) expect(Math.max(piso, Math.min(desde - ancho, tope)), String(ancho)).toBeGreaterThanOrEqual(34 + saltar + 8);
    // En una pantalla ancha hay lugar para los dos, y sigue abajo de todo.
    expect(Math.max(piso, Math.min(desde - 1366, tope))).toBe(26);
  });
});

describe("de quién es la cara", () => {
  it("con la misma lista, si alguien cambió de personaje el show sale con el nuevo", () => {
    const antes = gentioDe(NOMBRES).clave("Beto Ríos"), codigo = escribir({ ...NADA, peinado: 8 });
    expect(gentioDe(NOMBRES)).toBe(gentioDe(NOMBRES));
    vestirALaLista(() => new Map([["Beto Ríos", codigo]]));
    try {
      expect(String(gentioDe(NOMBRES).clave("Beto Ríos"))).toContain(codigo);
    } finally {
      vestirALaLista(null);
    }
    expect(gentioDe(NOMBRES).clave("Beto Ríos")).toBe(antes);
  });
});

describe("los suplentes", () => {
  it("van en la placa de quien ganó, en cualquier pantalla y recién con el último premio", () => {
    sortear("Termo", [1]);
    const de = (mas: Partial<ShowQueEmpieza>) => datosDeGano(show({ sinResultado: true, ...mas }), 1);
    expect(de({ suplentes: [2] })).toMatchObject({ nombre: "Beto Ríos", entre: "Suplente: Carla Soto", sinSello: true });
    expect(de({ suplentes: [2, 0] }).entre).toBe("Suplentes: Carla Soto, Ana Paz");
    expect(de({ suplentes: [2, 0, 3, 4] }).entre).toBe("4 suplentes");
    expect(de({ suplentes: [2], lugar: 1, total: 2 }).entre).toBe("");
    // Sin suplentes, la placa de siempre.
    expect(de({})).toMatchObject({ entre: "", sinSello: false });
  });

  it("con varios que ganan juntos van al lado del título, y no en la lista", () => {
    sortear("Termo", [1, 0]);
    pantallaDelShow()?.empieza(show({ ganadores: [1, 0], total: 2, sinResultado: true, suplentes: [2] }));
    caraDelShow()?.corona({ nombres: ["Beto Ríos", "Ana Paz"], personas: [1, 0], desde: null, hace: 0 });
    expect(escena()?.querySelector(".sg-entre")?.textContent).toBe("Suplente: Carla Soto");
    expect(escena()?.querySelector(".sg-tabla")?.textContent).not.toContain("Carla Soto");
  });
});

describe("a quién se le dice que ganó", () => {
  afterEach(() => decirQuienMira(() => null));
  it("en el celular de quien ganó, en grande y con todas las letras. En la sala y en el de los demás, Ganó", () => {
    const deLaSala = datosDeGano(show(), 1);
    expect([deLaSala.rotulo, deLaSala.titular]).toEqual(["Ganó", undefined]);
    decirQuienMira(() => deLaSala.nombre);
    expect(datosDeGano(show(), 1)).toMatchObject({ rotulo: "Ganaste", titular: "¡Ganaste!" });
    expect(datosDeGano(show(), 0).titular).toBeUndefined();
    setLang("en");
    try {
      expect(datosDeGano(show(), 1)).toMatchObject({ rotulo: "You won", titular: "You won!" });
    } finally {
      setLang("es");
    }
  });
});

const oir = (e: Event): void => void avisos.push((e as CustomEvent<AvisoDelShow>).detail);
beforeEach(() => {
  pagina();
  avisos = [];
  h.logo = false;
  h.soltar.mockClear();
  document.addEventListener("tinkazo:show", oir);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  HTMLElement.prototype.scrollTo ??= () => undefined;
  montarElShow();
});
afterEach(async () => {
  document.querySelector<HTMLButtonElement>(".sg-x")?.click();
  pantallaDelShow()?.termina();
  await paso();
  pantallaDelShow()?.noEstaba(null);
  document.removeEventListener("tinkazo:show", oir);
  vi.restoreAllMocks();
  app.frozen = null;
  app.drawn = null;
  history.replaceState(null, "", "/");
});

/** jsdom no dibuja: se ve lo que no está escondido. */
const seDibuja = (): void => {
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function (this: HTMLElement) {
    return (this.closest("[hidden]") || this.closest<HTMLElement>('[style*="display: none"]') ? [] : [{}]) as unknown as DOMRectList;
  });
};
/** Los cuadros los da la prueba: `a(s)` corre el que toca a los `s` segundos del golpe. */
function conCuadros(): { a: (s: number) => void } {
  const pedidos: FrameRequestCallback[] = [], reloj = vi.spyOn(performance, "now").mockReturnValue(1000);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((f) => pedidos.push(f));
  return {
    a(s) {
      reloj.mockReturnValue(1000 + s * 1000);
      for (const f of pedidos.splice(0)) f(1000 + s * 1000);
    },
  };
}
/** Un lienzo que no dibuja: mide el texto y deja pasar lo demás. */
const lienzoDeMentira = (): object =>
  new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => o[k] ?? (k === "measureText" ? (s: string) => ({ width: s.length * 12 }) : () => ({ addColorStop: () => undefined })),
    set: (o, k: string, v) => ((o[k] = v), true),
  });
const tecla = (key: string, mas: KeyboardEventInit = {}): boolean => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mas }));

describe("el golpe", () => {
  it("antes no hay nada de quien ganó en la página, y en el golpe está su nombre entero", () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    expect(escena()).toBeNull();
    expect(document.body.textContent).not.toContain("Beto");
    expect(avisos).toEqual([]);
    golpe();
    expect(escena()?.querySelector("h2")?.textContent).toBe("Beto Ríos");
    expect(escena()?.getAttribute("aria-label")).toMatch(/^Ganó Beto Ríos, Termo/);
    // La sala todavía no lo leyó: el lector tampoco lo encuentra.
    expect(escena()?.getAttribute("aria-hidden")).toBe("true");
    expect(avisos).toEqual([{ momento: "golpe", nombres: ["Beto Ríos"] }]);
  });

  it("mientras no está el resultado, un toque adelanta el final y no hay botones que apretar por error", () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    golpe();
    expect(escena()?.querySelector("button")).toBeNull();
    escena()?.click();
    expect(skipGame).toHaveBeenCalledTimes(1);
  });

  it("si nadie pide el resultado (una repetición, el celular de quien mira), se va sola al terminar", async () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    golpe();
    pantallaDelShow()?.termina();
    await paso();
    expect(escena()).toBeNull();
    // Y avisa que se fue: la música que acompaña no se queda en el festejo.
    expect(avisos.map((a) => a.momento)).toEqual(["golpe", "fuera"]);
  });

  it("un juego detrás de otro no avisa que se fue, ni tampoco cuando el resultado queda a la vista", async () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show({ sinResultado: true }));
    golpe();
    pantallaDelShow()?.termina();
    pantallaDelShow()?.empieza(show());
    await paso();
    expect(avisos.map((a) => a.momento)).toEqual(["golpe"]);
    golpe();
    pantallaDelShow()?.termina();
    pantallaDelShow()?.resultado(show(), resultado());
    await paso();
    expect(avisos.map((a) => a.momento)).toEqual(["golpe", "golpe", "gano"]);
  });

  it("sin haber visto empezar el show no nombra a nadie: va el cartel de siempre", () => {
    sortear(POR_LUGAR, [1, 3, 4], 1);
    expect(golpe()).toBe(false);
    expect(escena()).toBeNull();
    expect(avisos).toEqual([]);
    // La escena fija de las capturas no pasa por el sorteo, y sí la muestra.
    history.replaceState(null, "", "/?pose=race");
    expect(golpe()).toBe(true);
    expect(escena()?.querySelectorAll("li")).toHaveLength(3);
  });

  it("en una repetición no promete el QR ni dice entre cuántos, y dice cuál de los iguales es", () => {
    sortear("Termo", [1, 3, 4], 1);
    pantallaDelShow()?.empieza(show({ total: 3, sinResultado: true }));
    expect(golpe()).toBe(true);
    expect(escena()?.getAttribute("aria-label")).toMatch(/^Ganó [^,]+, Termo, 1 de 3$/);
    expect(escena()?.dataset.entre).toBe("");
  });

  it("si el mundo se va, la escena se cierra y vuelve el cartel de siempre", async () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    golpe();
    delete document.body.dataset.mundo;
    await paso();
    expect(escena()).toBeNull();
    expect(caraDelShow()).toBeNull();
    expect(pantallaDelShow()).toBeNull();
  });

  it("si la escena no se puede abrir, va el cartel de siempre y el resultado de siempre, sin nada a medias", () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => {
      throw new TypeError("a este navegador le falta algo");
    });
    const antes = document.body.innerHTML;
    expect(golpe()).toBe(false);
    expect(escena()).toBeNull();
    pantallaDelShow()?.termina();
    expect(pantallaDelShow()?.resultado(show(), resultado())).toBe(false);
    expect(document.body.innerHTML).toBe(antes);
    expect(aviso).toHaveBeenCalledTimes(2);
  });

  it("con el teclado también se adelanta el final, y con el resultado a la vista ya no", () => {
    vi.mocked(skipGame).mockClear();
    sortear("Termo", [1, 3]);
    for (const juntos of [{}, { ganadores: [1, 3], total: 2 }]) {
      pantallaDelShow()?.empieza(show(juntos));
      golpe();
      for (const [i, k] of ["Enter", " ", "Escape"].entries()) {
        expect(tecla(k), k).toBe(false);
        expect(skipGame, k).toHaveBeenCalledTimes(i + 1);
      }
      // Una tecla que se queda apretada no cuenta, y las demás hacen lo suyo.
      tecla("Enter", { repeat: true });
      expect(tecla("a")).toBe(true);
      expect(skipGame).toHaveBeenCalledTimes(3);
      expect(escena()).not.toBeNull();
      pantallaDelShow()?.termina();
      pantallaDelShow()?.resultado(show(juntos), resultado({ vistos: juntos.total ? [0, 1] : [0] }));
      expect(tecla("Enter")).toBe(true);
      expect(skipGame).toHaveBeenCalledTimes(3);
      escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
      vi.mocked(skipGame).mockClear();
    }
  });

  it("una ventana que se arrastra se acomoda una vez por cuadro, y el lienzo solo se pide de nuevo si cambió de medida", () => {
    const cuadros: FrameRequestCallback[] = [], antes = [innerWidth, innerHeight] as const, medidas: number[] = [];
    // Quieta, la escena no pide sus cuadros: los que hay son los de acomodarse.
    document.documentElement.dataset.mov = "apagado";
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((f) => cuadros.push(f));
    const ancho = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width") as PropertyDescriptor;
    try {
      sortear("Termo", [1]);
      pantallaDelShow()?.resultado(show(), resultado());
      const lienzo = escena()?.querySelector(".sg-lienzo") as HTMLCanvasElement;
      Object.defineProperty(lienzo, "width", { configurable: true, get: () => ancho.get?.call(lienzo), set: (v: number) => (medidas.push(v), ancho.set?.call(lienzo, v)) });
      cuadros.length = 0;
      for (const w of [700, 800, 900]) {
        Object.assign(window, { innerWidth: w });
        dispatchEvent(new Event("resize"));
      }
      expect(cuadros).toHaveLength(1);
      cuadros.shift()?.(0);
      expect(medidas).toEqual([900]);
      dispatchEvent(new Event("resize"));
      cuadros.shift()?.(0);
      expect(medidas).toEqual([900]);
    } finally {
      delete document.documentElement.dataset.mov;
      Object.assign(window, { innerWidth: antes[0], innerHeight: antes[1] });
    }
  });

  it("quieta también se completa: si la imagen del premio llega tarde se vuelve a pintar con ella, después de cambiar de tamaño también", async () => {
    const llegan: (() => void)[] = [], llega = (): void => llegan.splice(0).forEach((f) => f());
    const copias = new Map<unknown, unknown[]>(), pinceles = new WeakMap<HTMLCanvasElement, object>();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(function (this: HTMLCanvasElement) {
      const suyo = pinceles.get(this) ?? Object.assign(lienzoDeMentira(), { drawImage: (img: unknown) => void copias.set(this, [...(copias.get(this) ?? []), img]) });
      pinceles.set(this, suyo);
      return suyo;
    } as never);
    vi.stubGlobal("Image", class { src = ""; decode = (): Promise<void> => new Promise((r) => { llegan.push(r); }); });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      sortear("Bici", [1]);
      pantallaDelShow()?.empieza(show({ premio: "Bici" }));
      caraDelShow()?.corona({ nombres: ["Beto Ríos"], personas: [1], desde: null, hace: Infinity });
      const lienzo = escena()?.querySelector(".sg-lienzo"), llevaImagen = (): boolean => (copias.get(lienzo) ?? []).some((img) => copias.has(img));
      dispatchEvent(new Event("resize"));
      await vi.advanceTimersByTimeAsync(10_000);
      expect((copias.get(lienzo) ?? []).length).toBeGreaterThan(0);
      copias.set(lienzo, []);
      llega();
      await vi.advanceTimersByTimeAsync(0);
      expect(llevaImagen()).toBe(true);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("al girar el celular se vuelve a anotar dónde quedó el nombre", () => {
    const antes = [innerWidth, innerHeight] as const, cuadros = conCuadros();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(lienzoDeMentira() as never);
    const cartel = (): string => escena()?.querySelector<HTMLElement>(".sg-lienzo")?.dataset.cartel ?? "";
    try {
      Object.assign(window, { innerWidth: 844, innerHeight: 390 });
      sortear("Termo", [1]);
      pantallaDelShow()?.empieza(show());
      golpe();
      cuadros.a(0.3);
      expect(cartel()).toBe("");
      cuadros.a(1);
      const acostado = cartel();
      expect(acostado).toMatch(/^\d+(,\d+){3}$/);
      Object.assign(window, { innerWidth: 390, innerHeight: 844 });
      dispatchEvent(new Event("resize"));
      cuadros.a(1.1);
      const [x = 0, , w = 0] = cartel().split(",").map(Number);
      expect(cartel()).not.toBe(acostado);
      expect(x + w).toBeLessThanOrEqual(390);
    } finally {
      Object.assign(window, { innerWidth: antes[0], innerHeight: antes[1] });
    }
  });

  it("al girar el celular de acostado a parado, la letra del QR no queda afuera de la pantalla", async () => {
    const girar = (w: number, a: number): void => {
      Object.assign(window, { innerWidth: w, innerHeight: a });
      dispatchEvent(new Event("resize"));
    }, antes = [innerWidth, innerHeight] as const;
    try {
      girar(1366, 768);
      sortear("Termo", [1]);
      pantallaDelShow()?.resultado(show(), resultado());
      expect(escena()?.classList.contains("sg-con-letra")).toBe(true);
      girar(390, 844);
      await vi.waitFor(() => expect(escena()?.classList.contains("sg-retrato")).toBe(true));
      expect(escena()?.classList.contains("sg-con-letra")).toBe(false);
    } finally {
      girar(...antes);
    }
  });
});

describe("para todos: el teclado, el lector y la voz", () => {
  const abrir = (mas: Partial<ResultadoParaVer> = {}): void => {
    sortear("Termo", [1]);
    pantallaDelShow()?.resultado(show(), resultado(mas));
  };

  it("el lector oye también qué se lleva y entre cuántos salió", () => {
    abrir();
    // Va todo en el nombre de la escena: que ganó no se dice dos veces.
    expect(escena()?.getAttribute("aria-label")).toBe("Ganó Beto Ríos, Termo, Salió entre 5 personas");
    expect(escena()?.hasAttribute("aria-describedby")).toBe(false);
  });

  it("con varios ganadores el lector oye también quiénes son, y si son muchos, los primeros y cuántos más", () => {
    const seOye = (): string | null | undefined => escena()?.getAttribute("aria-label");
    sortear("Termo", [1, 0]);
    pantallaDelShow()?.resultado(show({ ganadores: [1, 0], total: 2 }), resultado({ vistos: [0, 1], recien: 1 }));
    expect(seOye()).toMatch(/Beto Ríos, Ana Paz(, |$)/);
    const muchos = Array.from({ length: 14 }, (_, i) => `Nora ${String.fromCharCode(65 + i)}`), todos = muchos.map((_, i) => i);
    sortear("Turnos", todos);
    if (app.frozen) app.frozen.names = muchos;
    pantallaDelShow()?.resultado(show({ nombres: muchos, ganadores: todos, premio: "Turnos", total: 14, turnos: true }), resultado({ vistos: todos, recien: 13 }));
    expect(seOye()).toContain(`, ${muchos.slice(0, 10).join(", ")}, y 4 más`);
    expect(seOye()).not.toContain(muchos[10]);
  });

  it("el QR se llama como lo que se lee al lado", () => {
    abrir();
    const qr = escena()?.querySelector<HTMLButtonElement>(".sg-qr") as HTMLButtonElement;
    expect(qr.getAttribute("aria-label")).toBe("Salió entre 5 personas. Comprobalo. Agrandar el QR");
  });

  it("el tabulador da la vuelta adentro de la escena, y con una ventana encima es de ella", () => {
    seDibuja();
    abrir();
    const dentro = escena() as HTMLElement;
    $("btn-grande").focus();
    expect(tecla("Tab")).toBe(false);
    const primero = document.activeElement as HTMLElement;
    expect(dentro.contains(primero)).toBe(true);
    expect(tecla("Tab", { shiftKey: true })).toBe(false);
    const ultimo = document.activeElement as HTMLElement;
    expect(dentro.contains(ultimo)).toBe(true);
    expect(ultimo).not.toBe(primero);
    // En el medio, el navegador hace lo suyo.
    expect(tecla("Tab", { shiftKey: true })).toBe(true);
    expect(tecla("Tab")).toBe(false);
    expect(document.activeElement).toBe(primero);
    document.body.insertAdjacentHTML("beforeend", '<div class="modal-back"><button id="de-la-ventana">Listo</button></div>');
    $("de-la-ventana").focus();
    expect(tecla("Tab")).toBe(true);
    expect(document.activeElement?.id).toBe("de-la-ventana");
    document.querySelector(".modal-back")?.remove();
  });

  it("en la repetición el tabulador también pasa por la equis, que va encima de la escena, y el lector de pantalla la alcanza", () => {
    seDibuja();
    document.body.dataset.repitiendo = "1";
    document.body.insertAdjacentHTML("beforeend", '<div class="rep-arriba"><button class="rep-x">x</button></div>');
    try {
      abrir();
      const dentro = escena() as HTMLElement, equis = document.querySelector(".rep-x");
      expect(dentro.hasAttribute("aria-modal")).toBe(false);
      dentro.focus();
      expect(tecla("Tab")).toBe(false);
      expect(document.activeElement).toBe(equis);
      // De la equis a la escena lo lleva el navegador, y hacia atrás da la vuelta.
      expect(tecla("Tab")).toBe(true);
      expect(tecla("Tab", { shiftKey: true })).toBe(false);
      expect(dentro.contains(document.activeElement)).toBe(true);
      expect(tecla("Tab")).toBe(false);
      expect(document.activeElement).toBe(equis);
    } finally {
      delete document.body.dataset.repitiendo;
      document.querySelector(".rep-arriba")?.remove();
    }
  });

  it("la escena se presenta y se lleva el foco cuando el nombre ya se lee, y antes el tabulador no cae en la página tapada", () => {
    seDibuja();
    const cuadros = conCuadros();
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    $("btn-grande").focus();
    golpe();
    const dentro = escena() as HTMLElement;
    cuadros.a(0.3);
    expect(tecla("Tab")).toBe(false);
    expect(document.activeElement?.id).toBe("btn-grande");
    expect([dentro.getAttribute("aria-hidden"), dentro.getAttribute("role"), dentro.getAttribute("aria-modal")]).toEqual(["true", null, null]);
    cuadros.a(0.7);
    expect([dentro.getAttribute("aria-hidden"), dentro.getAttribute("role"), dentro.getAttribute("aria-modal")]).toEqual([null, "dialog", "true"]);
    expect(document.activeElement).toBe(dentro);
    expect(tecla("Tab")).toBe(false);
    expect(document.activeElement).toBe(dentro);
  });

  it("si el show termina sin resultado, el foco vuelve a donde estaba y, si eso ya no se ve, a lo primero del resultado", async () => {
    seDibuja();
    for (const [sigue, donde] of [[true, "btn-otro-juego"], [false, "btn-again-sin"]] as const) {
      const cuadros = conCuadros();
      sortear("Termo", [1]);
      pantallaDelShow()?.empieza(show({ sinResultado: true }));
      $("btn-otro-juego").focus();
      golpe();
      cuadros.a(0.7);
      expect(document.activeElement).toBe(escena());
      if (!sigue) $("btn-otro-juego").style.display = "none";
      pantallaDelShow()?.termina();
      await paso();
      expect(escena()).toBeNull();
      expect(document.activeElement?.id).toBe(donde);
    }
  });

  it("con una ventana abierta encima, presentarse no le saca el foco", () => {
    const cuadros = conCuadros();
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    golpe();
    document.body.insertAdjacentHTML("beforeend", '<div class="modal-back"><button id="de-la-ventana">Listo</button></div>');
    $("de-la-ventana").focus();
    cuadros.a(0.7);
    expect(escena()?.getAttribute("role")).toBe("dialog");
    expect(document.activeElement?.id).toBe("de-la-ventana");
    document.querySelector(".modal-back")?.remove();
  });

  it("y cuando llega el resultado, tampoco: lo que se está escribiendo sigue en la ventana", () => {
    const cuadros = conCuadros();
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    golpe();
    cuadros.a(0.7);
    document.body.insertAdjacentHTML("beforeend", '<div class="modal-back"><button id="de-la-ventana">Listo</button></div>');
    $("de-la-ventana").focus();
    pantallaDelShow()?.termina();
    expect(pantallaDelShow()?.resultado(show(), resultado())).toBe(true);
    expect(escena()?.classList.contains("sg-lista")).toBe(true);
    expect(document.activeElement?.id).toBe("de-la-ventana");
    document.querySelector(".modal-back")?.remove();
  });

  it("Escape cierra de a una cosa: el QR grande, la pregunta, Más y recién después la escena", async () => {
    abrir({ noEsta: () => undefined });
    const qr = escena()?.querySelector<HTMLButtonElement>(".sg-qr") as HTMLButtonElement, mas = $("mas-resultado") as HTMLDetailsElement;
    mas.open = true;
    escena()?.querySelector<HTMLButtonElement>(".ausente button")?.click();
    await conSuQr();
    qr.click();
    await vi.waitFor(() => expect(qrGrande()).not.toBeNull());
    expect(escena()?.querySelector("[data-ausente-no]")).not.toBeNull();
    const cerrado = (): boolean[] => [qrGrande() === null, !escena()?.querySelector("[data-ausente-no]"), !mas.open];
    // El QR está encima de todo: se cierra primero. Después la pregunta, y recién después Más.
    tecla("Escape");
    expect(cerrado()).toEqual([true, false, false]);
    tecla("Escape");
    expect(cerrado()).toEqual([true, true, false]);
    tecla("Escape");
    expect(cerrado()).toEqual([true, true, true]);
    expect(escena()).not.toBeNull();
    tecla("Escape");
    expect(escena()).toBeNull();
  });

  it("al volver, el foco va a lo que sigue y, si no se ve, a lo primero que se pueda tocar", () => {
    seDibuja();
    abrir();
    tecla("Escape");
    expect(document.activeElement?.id).toBe("btn-proof");
    $("btn-proof").style.display = "none";
    $("btn-again-sin").style.display = "none";
    abrir();
    tecla("Escape");
    expect(document.activeElement?.id).toBe("btn-grande");
  });

  it("el logo de quien organiza se suelta al cerrar: ningún oyente queda colgado", () => {
    h.logo = true;
    abrir();
    expect(escena()?.querySelector(".sg-logo .logo-pieza")).not.toBeNull();
    expect(h.soltar).not.toHaveBeenCalled();
    tecla("Escape");
    expect(h.soltar).toHaveBeenCalledTimes(1);
  });

  it("en un celular con todos juntos, el renglón de Hecho con Tinkazo tiene su lugar desde el golpe: el título no baja cuando llega el resultado", () => {
    const antes = innerWidth, sitios = (): string[] => [...(escena()?.querySelectorAll(":scope > .sg-logo") ?? [])].map((e) => e.className), css = readFileSync("src/ui/show/show.css", "utf8");
    const van = (ancho: number, logo: boolean, mas: Partial<ShowQueEmpieza> = {}): string[] => {
      Object.assign(window, { innerWidth: ancho });
      h.logo = logo;
      sortear("Termo", [1, 3]);
      pantallaDelShow()?.empieza(show({ ganadores: [1, 3], total: 2, ...mas }));
      golpe();
      expect(escena()?.classList.contains("sg-todos")).toBe(true);
      return sitios();
    };
    const cerrar = (): void => void escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    try {
      expect(van(390, true)).toEqual(["sg-logo sg-guarda"]);
      expect(css).toMatch(/\.sg-guarda \{ visibility: hidden; \}/);
      // Con el resultado llega el de verdad, y queda uno solo.
      pantallaDelShow()?.resultado(show({ ganadores: [1, 3], total: 2 }), resultado({ vistos: [0, 1], recien: 1 }));
      expect(sitios()).toEqual(["sg-logo"]);
      cerrar();
      // Sin logo, en la compu y donde no llega ningún resultado, nada.
      expect(van(390, false)).toEqual([]);
      pantallaDelShow()?.resultado(show({ ganadores: [1, 3], total: 2 }), resultado({ vistos: [0, 1], recien: 1 }));
      cerrar();
      expect(van(1366, true)).toEqual([]);
      pantallaDelShow()?.resultado(show({ ganadores: [1, 3], total: 2 }), resultado({ vistos: [0, 1], recien: 1 }));
      cerrar();
      expect(van(390, true, { sinResultado: true })).toEqual([]);
    } finally {
      h.logo = false;
      Object.assign(window, { innerWidth: antes });
    }
  });

  it("con los colores forzados del sistema, cada botón tiene su borde", () => {
    const css = readFileSync("src/ui/show/show.css", "utf8"), forzado = css.slice(css.indexOf("@media (forced-colors: active)"));
    expect(forzado).toMatch(/\.sg :is\(button[^{]*\{ border: 2px solid ButtonText; \}/);
    expect(forzado).toMatch(/:focus-visible \{ outline: 3px solid Highlight; \}/);
    // Los dibujos, con lo que baja después.
    expect(readFileSync("src/ui/show/despues.css", "utf8")).toMatch(/@media \(forced-colors: active\) \{[^@]*\[data-ico\]::before \{ background-color: ButtonText/);
  });

  it("con muchos ganadores, las teclas de página y las flechas recorren la lista", () => {
    sortear("Termo", [1, 3]);
    pantallaDelShow()?.resultado(show({ ganadores: [1, 3], total: 2 }), resultado({ vistos: [0, 1] }));
    const lista = escena()?.querySelector(".sg-tabla") as HTMLElement;
    // Si entra entera, las teclas no son suyas.
    expect(tecla("PageDown")).toBe(true);
    Object.defineProperty(lista, "scrollHeight", { configurable: true, value: 1000 });
    Object.defineProperty(lista, "clientHeight", { configurable: true, value: 400 });
    expect(tecla("PageDown")).toBe(false);
    expect(lista.scrollTop).toBe(360);
    expect(tecla("ArrowUp")).toBe(false);
    expect(lista.scrollTop).toBe(300);
    // Con el foco adentro de la lista, el navegador ya lo hace.
    lista.tabIndex = 0;
    lista.focus();
    expect(tecla("PageDown")).toBe(true);
  });

  it("con el movimiento apagado desde la página, nada queda brincando", () => {
    expect(readFileSync("src/ui/show/show.css", "utf8")).toMatch(/\nhtml\[data-mov="apagado"\] :is\(\.sg \*, [^{]*\{ animation: none !important; transition: none !important; \}/);
  });

  it("con muchos ganadores las filas no se achican: No está nunca queda encima de la persona de abajo", () => {
    expect(readFileSync("src/ui/show/show.css", "utf8")).toMatch(/\.sg-tabla \{[^}]*grid-auto-rows: max-content;/);
  });

  it("con todos juntos, la línea que dice que falta guardar tiene su renglón: no va encima de los botones ni contra el borde", () => {
    const css = readFileSync("src/ui/show/show.css", "utf8");
    // Va después que la de siempre, que la deja fija contra el borde de abajo, y pesa más.
    expect(css.indexOf(".sg-todos .sg-grab { position: static;")).toBeGreaterThan(css.indexOf("\n.sg-grab { position: absolute;"));
  });

  it("con todos juntos en el celular, los botones de un ejemplo ocupan la fila como los de un sorteo, y no se enciman", () => {
    const css = readFileSync("src/ui/show/show.css", "utf8"), celular = css.slice(css.indexOf("@media (max-width: 699px)"));
    const regla = /\.sg-todos \.sg-abajo > (:is\([^{]*\)) \{ display: contents; \}/.exec(celular)?.[1] ?? "nada";
    // La fila de un sorteo, la de la demo y la del ensayo y el stand, tal como están en la página.
    const pagina = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
    for (const fila of ["#again-acciones", ".demo-fin > .hero-ctas", "#ensayo-fin > .row", "#stand-fin > .row"]) expect(pagina.querySelector(fila)?.matches(regla), fila).toBe(true);
  });

  it("si las filas no entran, se llega a la primera: la lista se corre desde arriba", () => {
    const css = readFileSync("src/ui/show/show.css", "utf8");
    expect(css).toMatch(/\.sg-tabla \{[^}]*align-content: safe center;/);
    // Ninguna otra regla de la lista la vuelve a centrar a secas: con muchos, los primeros quedan más arriba de donde se puede llegar.
    for (const hoja of [css, readFileSync("src/ui/show/ganaron.css", "utf8"), readFileSync("src/ui/show/quien-falta.css", "utf8")])
      for (const [, reglas = ""] of hoja.matchAll(/\.sg-tabla(?::[^{},]*)? \{([^}]*)\}/g)) expect(reglas).not.toMatch(/align-content: center/);
  });
});

describe("el resultado se queda en la escena", () => {
  it("los botones son los de la página, con sus ids, y al cerrar vuelven a su lugar", async () => {
    const antes = document.body.innerHTML;
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    golpe();
    const boton = $("btn-proof"), alTocar = vi.fn();
    boton.addEventListener("click", alTocar);
    pantallaDelShow()?.termina();
    expect(pantallaDelShow()?.resultado(show(), resultado())).toBe(true);
    await paso();
    expect(document.querySelectorAll(".sg")).toHaveLength(1);
    expect(escena()?.contains(boton)).toBe(true);
    expect($("btn-proof")).toBe(boton);
    boton.click();
    expect(alTocar).toHaveBeenCalledTimes(1);
    for (const id of ["btn-otro-juego", "btn-whatsapp", "btn-again-nueva"]) expect(escena()?.querySelector("#mas-resultado")?.contains($(id)), id).toBe(true);
    escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    expect(escena()).toBeNull();
    expect(document.body.innerHTML).toBe(antes);
    expect(avisos.map((a) => a.momento)).toEqual(["golpe", "gano", "fuera"]);
  });

  it("cada botón que saca de la escena avisa que terminó, antes de hacer lo suyo", () => {
    for (const id of ["btn-otro-juego", "btn-again-nueva", "btn-again-sin"]) {
      sortear("Termo", [1]);
      pantallaDelShow()?.resultado(show(), resultado());
      const alTocar = vi.fn(() => avisos.at(-1)?.momento);
      $(id).addEventListener("click", alTocar, { once: true });
      $(id).click();
      expect(escena(), id).toBeNull();
      expect(alTocar, id).toHaveReturnedWith("fuera");
    }
  });

  it("con Escape se vuelve a la página, y no si hay una ventana encima", () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.resultado(show(), resultado());
    const ventana = document.createElement("dialog");
    ventana.setAttribute("open", "");
    document.body.append(ventana);
    dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(escena()).not.toBeNull();
    ventana.remove();
    dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(escena()).toBeNull();
  });

  it("un ejemplo lo dice, ofrece lo suyo y no lleva ningún QR, que no hay nada que comprobar", async () => {
    const casos = [
      ["stand", "stand-otra", "Ronda de ejemplo: no se puede comprobar", `<div id="stand-fin"><div class="row"><button class="primary" id="stand-otra">Otra ronda</button></div><button id="stand-salir">Salir</button></div>`],
      ["ensayo", "ens-otro", "Era un ejemplo. Quien salió no vale.", `<div id="ensayo-fin"><div class="row"><button class="primary" id="ens-otro">Otro juego</button></div></div>`],
    ] as const;
    for (const [modo, id, dice, html] of casos) {
      $("winner-box").insertAdjacentHTML("beforeend", html);
      document.body.dataset[modo] = "1";
      sessionStorage.setItem(`tinkazo.${modo}`, "1");
      sortear("Termo", [1]);
      pantallaDelShow()?.resultado(show({ stand: modo === "stand" }), resultado());
      await paso();
      expect(escena()?.querySelector(".sg-nota")?.textContent, modo).toBe(dice);
      expect(escena()?.contains($(id)), modo).toBe(true);
      expect(escena()?.contains($("btn-proof")), modo).toBe(false);
      expect(escena()?.querySelector(".sg-qr"), modo).toBeNull();
      escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
      expect($(`${modo}-fin`).contains($(id)), modo).toBe(true);
      delete document.body.dataset[modo];
      sessionStorage.clear();
    }
  });

  it("el botón principal del ejemplo, Probar otro juego, cierra la escena y su toque llega: antes no hacía nada", async () => {
    $("winner-box").insertAdjacentHTML("beforeend", `<div id="ensayo-fin"><div class="row"><button class="primary" id="ens-otro">Otro juego</button></div></div>`);
    document.body.dataset.ensayo = "1";
    sessionStorage.setItem("tinkazo.ensayo", "1");
    let escenaAlTocar: Element | null | undefined;
    $("ens-otro").addEventListener("click", () => (escenaAlTocar = escena()));
    sortear("Termo", [1]);
    pantallaDelShow()?.resultado(show(), resultado());
    await paso();
    expect(escena()?.contains($("ens-otro"))).toBe(true);
    $("ens-otro").click();
    expect(escenaAlTocar, "cuando le toca al botón, la escena ya no tapa la ventana de los juegos").toBeNull();
    expect(document.activeElement?.id).toBe("ens-otro");
    delete document.body.dataset.ensayo;
    sessionStorage.clear();
  });

  it("con todos juntos el QR tiene su lugar desde el principio: cuando llega, el título y la lista no se corren", async () => {
    sortear("Termo", [1, 3]);
    let llega: (enlace: string) => void = () => undefined;
    const enlace = new Promise<string>((listo) => (llega = listo)), s = show({ ganadores: [1, 3], total: 2 }), conLugar = (): boolean | undefined => escena()?.classList.contains("sg-con-qr");
    pantallaDelShow()?.empieza(s);
    golpe();
    expect(conLugar()).toBe(true);
    pantallaDelShow()?.termina();
    pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1], enlace }));
    await paso();
    // Su cuadro ya está con los botones, y el dibujo llega después: nada aparece ni se corre.
    const qr = escena()?.querySelector<HTMLElement>(".sg-qr") as HTMLElement;
    expect([qr.hidden, qr.querySelector("img")?.dataset.enlace, conLugar()]).toEqual([false, undefined, true]);
    llega("https://tinkazo.app/verificar.html#x");
    await vi.waitFor(() => expect(qr.querySelector("img")?.dataset.enlace).toContain("verificar"));
    expect([qr.hidden, conLugar()]).toEqual([false, true]);
    const css = ["show", "ganaron", "quien-falta"].map((n) => readFileSync(`src/ui/show/${n}.css`, "utf8")).join("");
    expect(css).not.toContain(":has(.sg-qr:not([hidden]))");
  });

  it("y si no va a haber QR, ese lugar se devuelve", async () => {
    sortear("Termo", [1, 3]);
    for (const enlace of [() => Promise.resolve(""), () => Promise.reject(new Error("sin enlace"))]) {
      const s = show({ ganadores: [1, 3], total: 2 });
      pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1], enlace: enlace() }));
      await vi.waitFor(() => expect(escena()?.classList.contains("sg-con-qr")).toBe(false));
      expect(escena()?.querySelector<HTMLElement>(".sg-qr")?.hidden).toBe(true);
      document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    }
    // Con el QR a la vista, lo guardado no coincide: el QR se va, y su hueco también.
    const s = show({ ganadores: [1, 3], total: 2 }), grab = $("grab-estado");
    pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1], enlace: Promise.resolve("https://tinkazo.app/verificar.html#x") }));
    await vi.waitFor(() => expect(escena()?.querySelector<HTMLElement>(".sg-qr img")?.dataset.enlace).toContain("verificar"));
    expect(escena()?.classList.contains("sg-con-qr")).toBe(true);
    Object.assign(grab.dataset, { grabacion: "no-coincide" });
    grab.textContent = "Lo guardado no coincide.";
    grab.style.display = "block";
    await vi.waitFor(() => expect(escena()?.classList.contains("sg-con-qr")).toBe(false));
    expect(escena()?.querySelector(".sg-qr")).toBeNull();
    delete grab.dataset.grabacion;
    grab.style.display = "none";
    document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    // La repetición de un sorteo no lo trae.
    pantallaDelShow()?.empieza(show({ ganadores: [1, 3], total: 2, sinResultado: true }));
    golpe();
    expect(escena()?.classList.contains("sg-con-qr")).toBe(false);
  });

  it("dice entre cuántos salió, al lado del QR y para el lector", async () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.resultado(show(), resultado());
    expect(escena()?.querySelector(".sg-qr-letra")?.textContent).toBe("Salió entre 5 personasComprobalo");
    expect(escena()?.getAttribute("aria-label")).toBe("Ganó Beto Ríos, Termo, Salió entre 5 personas");
  });

  it("sin el QR todavía se lee entre cuántos salió, y si no llega se va entero: nada queda suelto en la tarjeta de quien ganó", () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.resultado(show(), resultado({ enlace: new Promise(() => undefined) }));
    const raiz = escena() as HTMLElement, qr = raiz.querySelector(".sg-qr") as HTMLElement, [cuantos, invita] = ["small", "b"].map((x) => qr.querySelector(`.sg-qr-letra ${x}`) as Element) as [Element, Element];
    raiz.classList.add("sg-con-letra");
    const mira = cascada(["src/ui/show/show.css", "src/ui/show/quien-falta.css", "src/ui/show/despues.css"], { ancho: 1366, alto: 768 });
    /** Lo que queda, contando lo que se hereda. */
    const seVe = (el: Element | null): boolean => {
      for (let x = el; x && x !== raiz; x = x.parentElement) if (mira(x, "display") === "none") return false;
      for (let x = el; x && x !== raiz; x = x.parentElement) {
        const v = mira(x, "visibility");
        if (v) return v === "visible";
      }
      return true;
    };
    expect([qr.classList.contains("sg-qr-viene"), seVe(cuantos), seVe(invita), seVe(qr)]).toEqual([true, true, false, true]);
    // A los treinta segundos el cuadro se va, con lo escrito al lado: solo, quedaba flotando en medio de la tarjeta.
    qr.hidden = true;
    expect([seVe(cuantos), seVe(invita), seVe(qr)]).toEqual([false, false, false]);
    // Con el QR a la vista, los dos.
    qr.hidden = false;
    qr.classList.remove("sg-qr-viene");
    expect([seVe(cuantos), seVe(invita), seVe(qr)]).toEqual([true, true, true]);
    // Parado no hay lugar para la letra, y escondido no queda nada.
    raiz.classList.remove("sg-con-letra");
    qr.classList.add("sg-qr-viene");
    qr.hidden = true;
    expect([seVe(cuantos), seVe(qr)]).toEqual([false, false]);
  });

  it("el QR tiene su lugar desde que salen los botones: cuando llega el enlace no aparece nada nuevo (#705)", async () => {
    sortear("Termo", [1]);
    let llega: (enlace: string) => void = () => undefined;
    pantallaDelShow()?.resultado(show(), resultado({ enlace: new Promise((r) => void (llega = r)) }));
    const qr = escena()?.querySelector<HTMLButtonElement>(".sg-qr") as HTMLButtonElement;
    expect(qr.hidden).toBe(false);
    // Mientras tanto lleva el dibujo de un QR y no se agranda: todavía no hay qué escanear.
    expect([qr.dataset.ico, qr.getAttribute("aria-disabled")]).toEqual(["qr", "true"]);
    qr.click();
    await new Promise((r) => setTimeout(r, 20));
    expect(qrGrande()).toBeNull();
    llega("https://tinkazo.app/verificar.html#x");
    await conSuQr();
    expect(qr.querySelector("img")?.dataset.enlace).toContain("verificar");
    expect([qr.hidden, qr.dataset.ico, qr.hasAttribute("aria-disabled")]).toEqual([false, undefined, false]);
    qr.click();
    await vi.waitFor(() => expect(qrGrande()).not.toBeNull());
    qrGrande()?.close();
  });

  it("si el enlace largo no entra en un QR, su lugar espera al corto sin irse y volver, y si no llega se va", async () => {
    const { pintarQrDelComprobante } = await import("../qr"), { enlaceParaElQr } = await import("../../enlace-corto");
    for (const corto of ["https://tinkazo.app/c/x", null]) {
      let llega: (enlace: string | null) => void = () => undefined;
      vi.mocked(pintarQrDelComprobante).mockResolvedValueOnce(false);
      vi.mocked(enlaceParaElQr).mockResolvedValueOnce({ ahora: "https://tinkazo.app/verificar.html#largo", despues: new Promise((r) => void (llega = r)) });
      const pintadas = vi.mocked(pintarQrDelComprobante).mock.calls.length;
      sortear("Termo", [1]);
      pantallaDelShow()?.resultado(show(), resultado());
      const qr = escena()?.querySelector<HTMLButtonElement>(".sg-qr") as HTMLButtonElement;
      await vi.waitFor(() => expect(vi.mocked(pintarQrDelComprobante).mock.calls.length).toBeGreaterThan(pintadas));
      await paso();
      expect([qr.hidden, qr.dataset.ico]).toEqual([false, "qr"]);
      llega(corto);
      await vi.waitFor(() => expect([qr.hidden, qr.dataset.ico]).toEqual(corto ? [false, undefined] : [true, "qr"]));
      escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    }
  });

  it("si no hay enlace para comprobar, el lugar del QR se va", async () => {
    for (const pedir of [() => Promise.resolve(""), () => Promise.reject(new Error("sin enlace"))]) {
      sortear("Termo", [1]);
      pantallaDelShow()?.resultado(show(), resultado({ enlace: pedir() }));
      const qr = escena()?.querySelector<HTMLButtonElement>(".sg-qr") as HTMLButtonElement;
      await vi.waitFor(() => expect(qr.hidden).toBe(true));
      escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    }
  });

  describe("si el enlace corto no llega a tiempo", () => {
    const CORTO = { corto: "https://tinkazo.app/c/AbCdEfGh#clave", id: "AbCdEfGh", borrar: "x" }, DIEZ_S = 10_000;
    const elDelQr = (): string | undefined => escena()?.querySelector<HTMLElement>(".sg-qr img")?.dataset.enlace;
    const cerrar = (): void => escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    /** El resultado a la vista con su enlace largo, con el reloj en la mano de la prueba. Devuelve lo que pide enlaces cortos. */
    async function conElLargo(mas: Partial<ResultadoParaVer> = {}, largo = "https://tinkazo.app/verificar.html#x"): Promise<ReturnType<typeof vi.mocked<typeof import("../../enlace-corto").acortar>>> {
      const pide = vi.mocked((await import("../../enlace-corto")).acortar);
      // Lo que baja aparte ya está, como en una página que estuvo quieta.
      await vi.dynamicImportSettled();
      pide.mockReset().mockResolvedValue(null);
      sortear("Termo", [1]);
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      pantallaDelShow()?.resultado(show(), resultado({ corto: true, enlace: Promise.resolve(largo), ...mas }));
      await vi.advanceTimersByTimeAsync(0);
      expect(elDelQr()).toBe(largo);
      return pide;
    }
    afterEach(() => void vi.useRealTimers());

    it("se lo vuelve a pedir, cada vez más separado, y cuando llega el QR cambia por el que se lee de lejos", async () => {
      const pide = await conElLargo();
      expect(pide).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(DIEZ_S);
      expect([pide.mock.calls.length, elDelQr()]).toEqual([2, "https://tinkazo.app/verificar.html#x"]);
      pide.mockResolvedValue(CORTO);
      await vi.advanceTimersByTimeAsync(2 * DIEZ_S - 1);
      expect(pide).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect([pide.mock.calls.length, elDelQr()]).toEqual([3, CORTO.corto]);
      // Ya está: no se pide ninguno más, y siempre fue el mismo enlace.
      await vi.advanceTimersByTimeAsync(6 * DIEZ_S);
      expect(pide).toHaveBeenCalledTimes(3);
      expect(new Set(pide.mock.calls.map(([largo]) => largo))).toEqual(new Set(["https://tinkazo.app/verificar.html#x"]));
    });

    it("si el QR está agrandado cuando llega, el grande también cambia", async () => {
      await import("../qr-grande");
      const pide = await conElLargo();
      escena()?.querySelector<HTMLButtonElement>(".sg-qr")?.click();
      await vi.waitFor(() => expect(qrGrande()).not.toBeNull());
      const grande = (): string | undefined => qrGrande()?.querySelector("img")?.dataset.enlace;
      expect(grande()).toBe("https://tinkazo.app/verificar.html#x");
      pide.mockResolvedValue(CORTO);
      await vi.advanceTimersByTimeAsync(DIEZ_S);
      await vi.waitFor(() => expect(grande()).toBe(CORTO.corto));
      qrGrande()?.close();
    });

    it("al cerrar el resultado se deja de pedir, también si había uno en camino", async () => {
      const pide = await conElLargo();
      cerrar();
      await vi.advanceTimersByTimeAsync(3 * DIEZ_S);
      expect(pide).toHaveBeenCalledTimes(1);
      let llega: (c: null) => void = () => undefined;
      const otro = await conElLargo();
      otro.mockImplementation(() => new Promise((r) => void (llega = r)));
      await vi.advanceTimersByTimeAsync(DIEZ_S);
      expect(otro).toHaveBeenCalledTimes(2);
      cerrar();
      llega(null);
      await vi.advanceTimersByTimeAsync(3 * DIEZ_S);
      expect(otro).toHaveBeenCalledTimes(2);
    });

    it("si mientras tanto llega otro comprobante, el de antes no se pide más ni pisa al nuevo", async () => {
      const pide = await conElLargo(), nuevo = "https://tinkazo.app/verificar.html#y";
      document.dispatchEvent(new CustomEvent("tinkazo:comprobante", { detail: nuevo }));
      await vi.advanceTimersByTimeAsync(0);
      pide.mockClear();
      await vi.advanceTimersByTimeAsync(3 * DIEZ_S);
      expect(pide.mock.calls.map(([largo]) => largo)).toEqual([nuevo, nuevo]);
      expect(elDelQr()).toBe(nuevo);
    });

    it("al guardarse el sorteo, el que ya se lee de lejos no vuelve al largo: espera al corto del comprobante nuevo", async () => {
      const pide = await conElLargo(), nuevo = "https://tinkazo.app/verificar.html#guardado", OTRO = "https://tinkazo.app/c/HgFeDcBa#clave";
      pide.mockResolvedValue(CORTO);
      await vi.advanceTimersByTimeAsync(DIEZ_S);
      expect(elDelQr()).toBe(CORTO.corto);
      pide.mockResolvedValue(null);
      document.dispatchEvent(new CustomEvent("tinkazo:comprobante", { detail: nuevo }));
      await vi.advanceTimersByTimeAsync(DIEZ_S);
      expect([pide.mock.lastCall?.[0], elDelQr()]).toEqual([nuevo, CORTO.corto]);
      pide.mockResolvedValue({ ...CORTO, corto: OTRO });
      await vi.advanceTimersByTimeAsync(2 * DIEZ_S);
      expect(elDelQr()).toBe(OTRO);
    });

    it("si el corto lo hizo Mandar, el QR lo toma en el momento y no pide otro, también después de rendirse", async () => {
      const largo = "https://tinkazo.app/verificar.html#deEste";
      for (const espera of [0, 60 * DIEZ_S]) {
        const pide = await conElLargo({}, largo);
        await vi.advanceTimersByTimeAsync(espera);
        const van = pide.mock.calls.length;
        llegaElCorto("/verificar.html#deOtroSorteo", { ...CORTO, corto: "https://tinkazo.app/c/HgFeDcBa#clave" });
        await vi.advanceTimersByTimeAsync(0);
        expect(elDelQr()).toBe(largo);
        llegaElCorto("/verificar.html#deEste", CORTO);
        await vi.advanceTimersByTimeAsync(0);
        expect(elDelQr()).toBe(CORTO.corto);
        await vi.advanceTimersByTimeAsync(60 * DIEZ_S);
        expect(pide).toHaveBeenCalledTimes(van);
        cerrar();
        expect(h.oyen.size).toBe(0);
        vi.useRealTimers();
      }
    });

    it("donde no se pide el corto no se insiste", async () => {
      const pide = await conElLargo({ corto: false });
      await vi.advanceTimersByTimeAsync(3 * DIEZ_S);
      expect(pide).not.toHaveBeenCalled();
    });

    it("si no sale nunca se deja de pedir: son cinco veces más, y con la pestaña tapada no se gasta ninguna", async () => {
      const pide = await conElLargo(), tapada = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
      await vi.advanceTimersByTimeAsync(20 * DIEZ_S);
      expect(pide).toHaveBeenCalledTimes(1);
      tapada.mockReturnValue(false);
      await vi.advanceTimersByTimeAsync(360 * DIEZ_S);
      expect([pide.mock.calls.length, elDelQr()]).toEqual([6, "https://tinkazo.app/verificar.html#x"]);
      expect(escena()?.querySelector<HTMLElement>(".sg-qr")?.hidden).toBe(false);
    });

    it("sin internet no gasta ningún pedido, y cuando vuelve lo pide en el momento, también después de rendirse", async () => {
      const pide = await conElLargo(), hayRed = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      await vi.advanceTimersByTimeAsync(60 * DIEZ_S);
      expect(pide).toHaveBeenCalledTimes(1);
      hayRed.mockReturnValue(true);
      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(0);
      expect(pide).toHaveBeenCalledTimes(2);
      // Con las pausas desde el principio, hasta que se rinde.
      await vi.advanceTimersByTimeAsync(360 * DIEZ_S);
      const van = pide.mock.calls.length;
      expect(van).toBe(6);
      // Un wifi que va y viene no pide cada vez: entre uno y otro pasan diez segundos.
      pide.mockResolvedValue(CORTO);
      for (let i = 0; i < 5; i++) window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(DIEZ_S);
      expect([pide.mock.calls.length, elDelQr()]).toEqual([van + 1, CORTO.corto]);
      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(6 * DIEZ_S);
      expect(pide).toHaveBeenCalledTimes(van + 1);
    });

    it("al cerrar el resultado, que vuelva internet ya no pide nada", async () => {
      const pide = await conElLargo();
      cerrar();
      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(3 * DIEZ_S);
      expect(pide).toHaveBeenCalledTimes(1);
    });

    describe("con el pedido de verdad y un servicio de mentira", () => {
      const deVerdad = globalThis.setTimeout;
      let cual = 0;
      /** Lo que cifra el enlace no corre con el reloj de la prueba: se espera a que pase de verdad. */
      const hasta = async (f: () => boolean, que: string): Promise<void> => {
        for (let i = 0; i < 1500 && !f(); i++) {
          await new Promise((r) => void deVerdad(r, 2));
          await vi.advanceTimersByTimeAsync(0);
        }
        expect(f(), que).toBe(true);
      };
      /** El resultado con un servicio que contesta a los `segundos`. Devuelve cuántas veces se le pidió uno nuevo, y el enlace largo. */
      async function conServicio(segundos: number, estado: number): Promise<{ altas: () => number; largo: string }> {
        const real = await vi.importActual<typeof import("../../enlace-corto")>("../../enlace-corto"), largo = `https://tinkazo.app/verificar.html#uLargo${++cual}`;
        await vi.dynamicImportSettled();
        vi.mocked((await import("../../enlace-corto")).acortar).mockReset().mockImplementation(real.acortar);
        const pedir = vi.fn(() => new Promise<Response>((r) => void setTimeout(() => r(new Response(JSON.stringify({ id: "AbCdEfGh", borrar: "x" }), { status: estado })), segundos * 1000)));
        vi.stubGlobal("fetch", pedir);
        sortear("Termo", [1]);
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        pantallaDelShow()?.resultado(show(), resultado({ corto: true, enlace: Promise.resolve(largo) }));
        await hasta(() => pedir.mock.calls.length === 1, "el primer pedido");
        return { altas: () => pedir.mock.calls.length, largo };
      }
      afterEach(async () => {
        vi.unstubAllGlobals();
        vi.mocked((await import("../../enlace-corto")).acortar).mockReset().mockResolvedValue(null);
      });

      it("una respuesta lenta se aprovecha: a los 8, a los 35 o a los 90 segundos sale el corto, y se creó uno solo", async () => {
        for (const segundos of [8, 35, 90]) {
          const { altas, largo } = await conServicio(segundos, 201);
          await vi.advanceTimersByTimeAsync((segundos - 1) * 1000);
          expect([altas(), elDelQr()], `a los ${segundos}`).toEqual([1, largo]);
          await vi.advanceTimersByTimeAsync(1000);
          await hasta(() => !!elDelQr()?.includes("/c/AbCdEfGh#"), `el corto a los ${segundos}`);
          await vi.advanceTimersByTimeAsync(60 * DIEZ_S);
          expect(altas(), `a los ${segundos}`).toBe(1);
          cerrar();
          vi.useRealTimers();
        }
      });

      it("con un enlace que no entra en un QR, si la primera respuesta tarda más de medio minuto no queda un cuadro sin nada que escanear, y vuelve con el corto", async () => {
        const { pintarQrDelComprobante } = await import("../qr"), pinta = vi.mocked(pintarQrDelComprobante), siempre = pinta.getMockImplementation();
        pinta.mockImplementation(async (img, enlace, lado) => enlace.includes("/c/") && ((await siempre?.(img, enlace, lado)) ?? false));
        try {
          const { altas } = await conServicio(45, 201), qr = escena()?.querySelector<HTMLElement>(".sg-qr");
          await vi.advanceTimersByTimeAsync(2 * DIEZ_S);
          expect([altas(), qr?.hidden]).toEqual([1, false]);
          await vi.advanceTimersByTimeAsync(2 * DIEZ_S);
          expect([altas(), qr?.hidden]).toEqual([1, true]);
          await vi.advanceTimersByTimeAsync(DIEZ_S);
          await hasta(() => qr?.hidden === false, "el QR con el corto");
          expect([altas(), elDelQr()?.includes("/c/AbCdEfGh#")]).toEqual([1, true]);
        } finally {
          if (siempre) pinta.mockImplementation(siempre);
        }
      });

      it("si dice que el cupo está lleno no se le pide más", async () => {
        const { altas, largo } = await conServicio(1, 429);
        await vi.advanceTimersByTimeAsync(2000);
        await hasta(() => elDelQr() === largo, "el largo");
        for (let i = 0; i < 12; i++) {
          await vi.advanceTimersByTimeAsync(3 * DIEZ_S);
          await new Promise((r) => void deVerdad(r, 5));
        }
        expect([altas(), elDelQr()]).toEqual([1, largo]);
      });
    });

    it("con todos juntos y un enlace que no entra en un QR, no queda un cuadro sin nada que escanear: su lugar se guarda vacío y el corto lo llena sin mover la lista", async () => {
      const { pintarQrDelComprobante } = await import("../qr"), pinta = vi.mocked(pintarQrDelComprobante), siempre = pinta.getMockImplementation();
      pinta.mockImplementation(async (img, enlace, lado) => enlace.includes("/c/") && ((await siempre?.(img, enlace, lado)) ?? false));
      try {
        for (const llega of [true, false]) {
          const pide = vi.mocked((await import("../../enlace-corto")).acortar);
          await vi.dynamicImportSettled();
          pide.mockReset().mockResolvedValue(null);
          sortear("Termo", [1, 3]);
          vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
          pantallaDelShow()?.resultado(show({ ganadores: [1, 3], total: 2 }), resultado({ corto: true, vistos: [0, 1] }));
          await vi.advanceTimersByTimeAsync(0);
          // Escondido no mide nada: el dibujo sale a la medida de su cuadro cuando vuelve.
          const cuadro = escena()?.querySelector<HTMLElement>(".sg-qr") as HTMLElement;
          Object.defineProperty(cuadro, "clientHeight", { get: () => (cuadro.hidden ? 0 : 140) });
          const como = (): unknown[] => {
            const qr = escena()?.querySelector<HTMLElement>(".sg-qr");
            return [qr?.hidden, qr?.classList.contains("sg-qr-viene"), escena()?.classList.contains("sg-con-qr")];
          };
          expect(como()).toEqual([true, true, true]);
          // Medir de nuevo, como al girar el celular, no lo trae.
          window.dispatchEvent(new Event("resize"));
          await vi.advanceTimersByTimeAsync(DIEZ_S);
          expect(como()).toEqual([true, true, true]);
          if (llega) pide.mockResolvedValue(CORTO);
          await vi.advanceTimersByTimeAsync(60 * DIEZ_S);
          // El título y la lista miden lo mismo con el QR puesto y sin él.
          expect(como()).toEqual([!llega, !llega, true]);
          if (llega) expect(pinta.mock.lastCall?.[2]).toBe(140);
          cerrar();
          vi.useRealTimers();
        }
      } finally {
        if (siempre) pinta.mockImplementation(siempre);
      }
    });
  });

  it("sin sello lo dice a la vista, con una persona o con varias, y con sello no", () => {
    for (const sinSello of [true, false]) {
      for (const lugares of [[1], [1, 2]]) {
        sortear("Termo", lugares);
        if (app.frozen) app.frozen.sinSello = sinSello;
        pantallaDelShow()?.resultado(show({ ganadores: lugares, total: lugares.length }), resultado({ vistos: lugares.map((_, i) => i) }));
        const dice = (lugares.length > 1 ? escena()?.querySelector(".sg-titulo")?.textContent : escena()?.dataset.entre) ?? "";
        expect(dice.includes("No quedó guardado. No se puede comprobar."), `${lugares.length}`).toBe(sinSello);
        // La placa lo sabe, y lo pinta también acostada, donde el pie de siempre no va (`escena.test.ts`).
        if (lugares.length === 1) expect(datosDeGano(show({ ganadores: lugares, total: 1 }), 1).sinSello).toBe(sinSello);
        // Sin sello no hay nada que comprobar: ni el QR ni su invitación.
        expect(escena()?.querySelector(".sg-qr") === null, `${lugares.length}`).toBe(sinSello);
        escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
      }
    }
  });

  it("un orden de turnos sin sello también lo dice, y con sello no dice entre cuántos", () => {
    for (const sinSello of [true, false]) {
      sortear("Orden de turnos", [1, 2, 0, 3, 4]);
      if (app.frozen) app.frozen.sinSello = sinSello;
      pantallaDelShow()?.resultado(show({ ganadores: [1, 2, 0, 3, 4], total: 5, turnos: true }), resultado({ vistos: [0, 1, 2, 3, 4] }));
      const dice = [...(escena()?.querySelectorAll(".sg-titulo small") ?? [])].map((n) => n.textContent);
      expect(dice).toEqual(sinSello ? ["No quedó guardado. No se puede comprobar."] : []);
      escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    }
  });

  it("el QR sale con el comprobante y un toque lo agranda", async () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.resultado(show(), resultado());
    await conSuQr();
    const qr = escena()?.querySelector<HTMLButtonElement>(".sg-qr") as HTMLButtonElement;
    expect(qr.querySelector("img")?.dataset.enlace).toContain("verificar");
    qr.click();
    await vi.waitFor(() => expect(qrGrande()).not.toBeNull());
    qrGrande()?.close();
    expect(document.activeElement).toBe(qr);
  });
});

describe("varios premios", () => {
  it("con lugares por mostrar no hay QR ni nada que nombre a quienes faltan, y lo que sigue lleva su premio dibujado", async () => {
    sortear(POR_LUGAR, [1, 3, 4], 1);
    const s = show({ premio: POR_LUGAR, ganadores: [4], lugar: 3, total: 3 });
    pantallaDelShow()?.empieza(s);
    golpe();
    pantallaDelShow()?.termina();
    pantallaDelShow()?.resultado(s, resultado({ volverA: $("btn-again-sin") as HTMLButtonElement, vistos: [2], recien: 2 }));
    await paso();
    expect(escena()?.querySelector(".sg-qr")).toBeNull();
    expect(escena()?.textContent).toContain("Eva Nina");
    for (const falta of ["Beto", "Diego"]) expect(escena()?.textContent).not.toContain(falta);
    expect(escena()?.querySelector("#btn-again-sin .sg-cosa svg")).not.toBeNull();
    expect($("btn-again-sin").textContent).toBe("Siguiente: Termo 2 de 3");
    escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    expect($("btn-again-sin").innerHTML).toBe("Siguiente: Termo");
    pantallaDelShow()?.resultado(s, resultado({ volverA: $("btn-again-sin") as HTMLButtonElement, vistos: [2], recien: 2 }));
    $("btn-again-sin").click();
    // La escena sigue hasta que la tapa lo que viene: no se ve la página en el medio.
    expect(escena()).not.toBeNull();
    expect(avisos.at(-1)?.momento).toBe("sigue");
    // En ese toque no arrancó ningún juego: lo que hay a la vista es el resultado, y se dice, sin que parezca que alguien acaba de ganar.
    await paso();
    expect(avisos.at(-1)).toEqual({ momento: "gano", nombres: ["Eva Nina"], lugar: 3, deNuevo: true });
    // Con el juego en marcha no, aunque se toque de nuevo.
    $("btn-again-sin").click();
    pantallaDelShow()?.empieza(show({ premio: POR_LUGAR, ganadores: [3], lugar: 2, total: 3, vistos: [2] }));
    const habia = avisos.length;
    $("btn-again-sin").click();
    await paso();
    expect(avisos.slice(habia)).toEqual([]);
    expect(avisos.at(-1)?.momento).toBe("sigue");
  });

  it("un resultado que se vuelve a abrir lo dice, para que nadie lo festeje otra vez", () => {
    sortear("Termo", [1, 3]);
    const s = show({ ganadores: [1, 3], total: 2 });
    volverAVer(() => pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1], verATodos: true })));
    expect(avisos).toEqual([{ momento: "ganaron", nombres: ["Beto Ríos", "Diego Luna"], deNuevo: true }]);
    document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1] }));
    expect(avisos.at(-1)).toEqual({ momento: "ganaron", nombres: ["Beto Ríos", "Diego Luna"] });
  });

  it("dice 1 de 2 solo entre los premios iguales, en el orden en que se ven", () => {
    const s = { premio: POR_LUGAR, total: 3 };
    expect(cualDeLosIguales({ ...s, vistos: [] }, 2)).toBe("1 de 2");
    expect(cualDeLosIguales({ ...s, vistos: [2] }, 1)).toBe("2 de 2");
    expect(cualDeLosIguales({ ...s, vistos: [2, 1] }, 0)).toBe("");
    expect(cualDeLosIguales({ premio: "Termo", total: 3, vistos: [0] }, 1)).toBe("2 de 3");
    expect(cualDeLosIguales({ premio: "", total: 3, vistos: [] }, 0)).toBe("");
  });

  it("con el último, Ver a todos: cada quien con su premio, y ahí está compartir", async () => {
    sortear(POR_LUGAR, [1, 3, 4], 3);
    const s = show({ premio: POR_LUGAR, ganadores: [1], lugar: 1, total: 3, vistos: [2, 1] });
    pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1, 2], recien: 0 }));
    expect(escena()?.contains($("btn-proof"))).toBe(false);
    escena()?.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(escena()?.querySelector(".sg-tabla")).not.toBeNull());
    expect([...(escena()?.querySelectorAll("li") ?? [])].map((li) => li.textContent)).toEqual(["Beto RíosBici", "Diego LunaTermo", "Eva NinaTermo"]);
    expect(escena()?.contains($("btn-proof"))).toBe(true);
    expect(avisos.at(-1)).toEqual({ momento: "ganaron", nombres: ["Beto Ríos", "Diego Luna", "Eva Nina"] });
  });

  it("No está pide confirmar, y después se ve a quién reemplazó", async () => {
    sortear(POR_LUGAR, [1, 3, 4], 3);
    const noEsta = vi.fn();
    pantallaDelShow()?.resultado(show({ premio: POR_LUGAR, lugar: 1, total: 3 }), resultado({ vistos: [0, 1, 2], recien: 0, noEsta }));
    escena()?.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(escena()?.querySelector(".sg-tabla")).not.toBeNull());
    const caja = escena()?.querySelector<HTMLElement>("li .ausente") as HTMLElement;
    caja.scrollIntoView = vi.fn();
    caja.querySelector<HTMLButtonElement>("button")?.click();
    expect(noEsta).not.toHaveBeenCalled();
    // En la lista la pregunta puede quedar abajo de lo que se ve: se corre hasta mostrarla entera.
    expect(caja.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    pantallaDelShow()?.noEstaba({ nombres: ["Beto Ríos"], premio: POR_LUGAR });
    caja.querySelector<HTMLButtonElement>("[data-ausente-si]")?.click();
    expect(noEsta).toHaveBeenCalledWith(0);
    expect(escena()).toBeNull();
    expect(avisos.at(-1)?.momento).toBe("fuera");
    // El sello nuevo, solo para la bici.
    sortear("Bici", [2]);
    pantallaDelShow()?.resultado(show({ premio: "Bici", ganadores: [2] }), resultado());
    escena()?.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(escena()?.querySelector(".sg-tabla")).not.toBeNull());
    expect(escena()?.querySelector("em")?.textContent).toBe("En lugar de Beto Ríos");
    expect(escena()?.querySelectorAll("li")).toHaveLength(3);
    expect(alTocarAusente).toBeTypeOf("function");
  });

  it("si quien no estaba tenía dos premios salteados, cada reemplazo va en el puesto del suyo", async () => {
    const TRES = "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo", todos = (): (string | null)[] => [...(escena()?.querySelectorAll("li") ?? [])].map((li) => li.textContent);
    // Beto tiene el 1 y el 3, con dos participaciones que se ven como la misma persona.
    sortear(TRES, [1, 3, 1], 3);
    pantallaDelShow()?.noEstaba({ nombres: ["Beto Ríos", "Beto Ríos"], premio: TRES });
    const DOS = "1.er premio: Bici, 2.º premio: Termo";
    sortear(DOS, [2, 4], 2);
    pantallaDelShow()?.resultado(show({ premio: DOS, ganadores: [2], lugar: 1, total: 2, vistos: [1] }), resultado({ vistos: [0, 1], recien: 0 }));
    escena()?.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(escena()?.querySelector(".sg-tabla")).not.toBeNull());
    expect(todos()).toEqual(["Carla SotoBiciEn lugar de Beto Ríos", "Diego LunaPolera", "Eva NinaTermoEn lugar de Beto Ríos"]);
  });

  it("si a quien no estaba ya se le pagó un premio, ese sigue siendo suyo y quien reemplaza va en el puesto del otro", async () => {
    const TRES = "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo";
    // Beto tiene el 1, que ya se pagó, y el 3.
    sortear(TRES, [1, 3, 1], 3);
    pantallaDelShow()?.noEstaba({ nombres: ["Beto Ríos"], premio: TRES, lugares: [2] });
    sortear("Termo", [2]);
    pantallaDelShow()?.resultado(show({ premio: "Termo", ganadores: [2] }), resultado());
    escena()?.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(escena()?.querySelector(".sg-tabla")).not.toBeNull());
    expect([...(escena()?.querySelectorAll("li") ?? [])].map((li) => li.textContent)).toEqual(["Beto RíosBici", "Diego LunaPolera", "Carla SotoTermoEn lugar de Beto Ríos"]);
  });

  it("si faltaron dos personas a la vez, quien reemplaza a cada una va en su puesto y dice a quién reemplaza", async () => {
    const TRES = "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo", DOS = "1.er premio: Bici, 2.º premio: Termo";
    sortear(TRES, [1, 3, 0], 3);
    pantallaDelShow()?.noEstaba({ nombres: ["Beto Ríos", "Ana Paz"], premio: TRES });
    sortear(DOS, [2, 4], 2);
    pantallaDelShow()?.resultado(show({ premio: DOS, ganadores: [2], lugar: 1, total: 2, vistos: [1] }), resultado({ vistos: [0, 1], recien: 0 }));
    escena()?.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(escena()?.querySelector(".sg-tabla")).not.toBeNull());
    const lis = [...(escena()?.querySelectorAll<HTMLElement>("li") ?? [])];
    expect(lis.map((li) => li.textContent)).toEqual(["Carla SotoBiciEn lugar de Beto Ríos", "Diego LunaPolera", "Eva NinaTermoEn lugar de Ana Paz"]);
    expect(lis.map((li) => li.dataset.mayor !== undefined)).toEqual([true, false, false]);
  });
});

describe("mientras se pregunta si no está, su botón sigue en la fila", () => {
  const abrir = (): HTMLElement => {
    sortear("Termo", [1]);
    pantallaDelShow()?.resultado(show(), resultado({ noEsta: vi.fn() }));
    return escena()?.querySelector(".sg-abajo .ausente") as HTMLElement;
  };

  it("nada se corre de lugar: queda donde estaba, y dice que la pregunta está abierta", () => {
    const caja = abrir(), abajo = caja.parentElement as HTMLElement, puesto = [...abajo.children].indexOf(caja);
    caja.querySelector("button")?.click();
    const queda = abajo.children[puesto] as HTMLElement, b = queda.querySelector("button") as HTMLElement;
    expect(caja.querySelector("[data-ausente-si]")).not.toBeNull();
    expect([queda.children.length, b.textContent, b.dataset.ico, b.getAttribute("aria-expanded")]).toEqual([1, "No está", "persona", "true"]);
    expect(queda.nextElementSibling).toBe(caja);
  });

  it.each([["un celular acostado", 667, 375, ""], ["un celular parado y corto", 360, 640, " sg-retrato"], ["la compu", 1366, 768, ""]])("con Ver el video en la fila, en %s mide lo mismo antes y después de tocarlo", (_donde, ancho, alto, parado) => {
    const caja = abrir(), abajo = caja.parentElement as HTMLElement, puesto = [...abajo.children].indexOf(caja);
    // El video se suma cuando la grabación está lista.
    const video = document.createElement("button");
    video.id = "btn-video";
    (abajo.querySelector("#again-acciones") ?? abajo).append(video);
    const raiz = escena() as HTMLElement;
    raiz.classList.toggle("sg-retrato", parado !== "");
    const hojas = ["src/ui/show/show.css", "src/ui/show/quien-falta.css", "src/ui/show/despues.css", "src/ui/video/en-el-show.css"];
    const mira = cascada(hojas, { ancho, alto }), dibujo = cascada(hojas, { ancho, alto }, "::before");
    const comoSeVe = (): (string | null)[] => {
      const lugar = abajo.children[puesto] as HTMLElement, b = lugar.querySelector("button") ?? lugar;
      return [...["flex", "margin", "min-width", "display"].map((p) => mira(lugar, p)), ...["padding", "gap", "width", "min-height", "font-size", "line-height"].map((p) => mira(b, p)), dibujo(b, "display")];
    };
    const antes = comoSeVe();
    if (ancho < 700) expect(antes).toContain(parado ? "4px 1px" : "0 8px");
    caja.querySelector("button")?.click();
    expect(abajo.children[puesto]).not.toBe(caja);
    expect(comoSeVe()).toEqual(antes);
  });

  it("tocarlo de nuevo cierra la pregunta, y al cancelar vuelve a ser uno solo", () => {
    const caja = abrir(), abajo = caja.parentElement as HTMLElement, cuantos = (): number => [...abajo.querySelectorAll("button")].filter((b) => b.textContent === "No está").length;
    for (const como of ["mismo", "cancelar"]) {
      caja.querySelector("button")?.click();
      expect(cuantos(), como).toBe(1);
      (como === "mismo" ? (abajo.querySelector('[aria-expanded="true"]') as HTMLElement) : (caja.querySelector("[data-ausente-no]") as HTMLElement)).click();
      expect(caja.querySelector("[data-ausente-si]"), como).toBeNull();
      expect(cuantos(), como).toBe(1);
      expect(document.activeElement, como).toBe(caja.querySelector("button"));
    }
  });
});

it("en la lista del podio, No está va al lado del nombre y su lugar se guarda desde el golpe: al llegar no crece ningún renglón", () => {
  const css = readFileSync("src/ui/show/show.css", "utf8"), pone = (cual: string): string => css.slice(css.indexOf(cual) + cual.length).split("}", 1)[0] ?? "", em = (de: string, que: string): number => Number(new RegExp(`${que}: ([\\d.]+)em`).exec(de)?.[1]);
  const boton = Number(/width: (\d+)px/.exec(pone(".sg-con-boton li:not(:has(.sg-ausente))::after {"))?.[1]), nombre = em(pone(".sg-con-boton .sg-dice {"), "min-width");
  const [, ems, mas] = /max\(17\.5em, ([\d.]+)em \+ (\d+)px\)/.exec(pone(".sg-con-boton .sg-tabla {")) ?? [];
  expect(Number(mas)).toBe(boton);
  // Lo de adentro de un renglón: su figura, su premio, el nombre, tres separaciones y el aire de los costados.
  expect(Number(ems)).toBeCloseTo(em(pone(".sg-tabla .sg-quien {"), "width") + em(pone(".sg-tabla .sg-cosa {"), "width") + nombre + 1.5 + 1, 5);
});

describe("los botones de abajo, cuando pasan a otro renglón", () => {
  /** Dónde va el aviso del ejemplo, con las hojas de verdad y en el orden en que bajan. */
  const elAviso = (p: Pantalla, mas = ""): { alLado: boolean; right: string; baja: string | null } => {
    document.body.innerHTML = `<div class="sala sg sg-todos${mas}"><h2 class="sg-titulo"></h2><p class="sg-nota"></p></div>`;
    const mira = cascada(["src/ui/show/show.css", "src/ui/show/ganaron.css", "src/ui/show/despues.css"], p), nota = document.querySelector(".sg-nota") as Element;
    return { alLado: mira(nota, "left") === "auto", right: mira(nota, "right") ?? "", baja: mira(document.querySelector(".sg-titulo") as Element, "margin-top") };
  };

  it("en la compu el aviso del ejemplo va al lado del título, y no lo baja: con trece, eso le sacaba el lugar al podio y la lista lo tapaba", () => {
    // Baja con lo de después del resultado, que es cuando llega el aviso.
    expect(elAviso({ ancho: 1366, alto: 768 })).toMatchObject({ alLado: true, baja: "0" });
    // Parada no entra entre el título y los botones de arriba, y el título de los turnos y el del Amigo secreto son largos: va arriba, y el título baja.
    for (const [p, mas] of [[{ ancho: 1080, alto: 1920 }, ""], [{ ancho: 1024, alto: 1366 }, ""], [{ ancho: 1366, alto: 768 }, " sg-de-turnos"], [{ ancho: 1366, alto: 768 }, " sg-amigo"], [{ ancho: 1024, alto: 768 }, " sg-amigo"]] as const) expect(elAviso(p, mas)).toMatchObject({ alLado: false, baja: "48px" });
  });

  it.each([[1024, 768], [1366, 768], [1600, 1200], [1920, 1080], [2560, 1440], [3840, 2160]])("y en %i por %i queda antes de Cerrar y del sonido, que crecen con el alto", (ancho, alto) => {
    const { right } = elAviso({ ancho, alto }), lado = Math.max(48, Math.round(alto * 0.07) * 0.8), sonido = lado + 8;
    const px = right.replace("env(safe-area-inset-right, 0px)", "0px").replace("var(--sg-son, 0px)", `${sonido}px`).replace("var(--sg-alto) * .8", `${lado}px`);
    const [, borde, minimo, cerrar, son, aire] = (/^calc\(max\((\d+)px, 0px\) \+ max\((\d+)px, ([\d.]+)px\) \+ ([\d.]+)px \+ (\d+)px\)$/.exec(px) ?? []).map(Number) as number[];
    expect(Number(borde) + Math.max(Number(minimo), Number(cerrar)) + Number(son) + Number(aire)).toBeGreaterThanOrEqual(12 + lado + 8 + lado + 8);
  });

  /** Una medida de la hoja en píxeles: la del aviso y la del logo dependen del tamaño de la pantalla. */
  const enPx = (medida: string, p: Pantalla): number => {
    const de = medida.trim(), dentro = /^(max|min|calc)\((.*)\)$/.exec(de), partes: string[] = [];
    let hondo = 0, va = "";
    const por = dentro?.[1] === "calc" ? "+" : ",";
    for (const c of dentro?.[2] ?? "") {
      hondo += c === "(" ? 1 : c === ")" ? -1 : 0;
      if (c === por && hondo === 0) { partes.push(va); va = ""; } else va += c;
    }
    partes.push(va);
    if (dentro?.[1] === "calc") return partes.reduce((suma, x) => suma + enPx(x, p), 0);
    if (dentro) return Math[dentro[1] as "max" | "min"](...partes.map((x) => enPx(x, p)));
    if (de.startsWith("env(")) return 0;
    const veces = /^([\d.]+) \* (.*)$/.exec(de);
    if (veces) return Number(veces[1]) * enPx(veces[2] as string, p);
    const [, n, u] = /^([\d.]+)(px|vh|vw)$/.exec(de) ?? [];
    if (!u) throw new Error(`no sé medir ${de}`);
    return Number(n) * (u === "vh" ? p.alto / 100 : u === "vw" ? p.ancho / 100 : 1);
  };

  it.each([[1366, 768], [1920, 1080], [2560, 1440], [3440, 1440], [3840, 2160]])("y en %i por %i el logo de quien organiza queda debajo del aviso, que crece con la pantalla", (ancho, alto) => {
    const p = { ancho, alto }, letra = /font: 700 (max\(.*\))\/([\d.]+) /.exec(/^\.sg-nota \{.*$/m.exec(readFileSync("src/ui/show/show.css", "utf8"))?.[0] ?? "");
    for (const clase of ["sg-todos", "sg-todos sg-de-turnos", "sg-gano"]) {
      document.body.innerHTML = `<div class="sala sg ${clase}"><h2 class="sg-titulo"></h2><p class="sg-nota"></p><div class="sg-logo"></div></div>`;
      const mira = cascada(["src/ui/show/show.css", "src/ui/show/ganaron.css", "src/ui/show/despues.css"], p), nota = document.querySelector(".sg-nota") as Element;
      const aire = Number.parseFloat(mira(nota, "padding") ?? "") * 2, bajoElAviso = enPx(mira(nota, "top") ?? "", p) + enPx(letra?.[1] ?? "", p) * (Number(letra?.[2]) + aire);
      expect(enPx(mira(document.querySelector(".sg-logo") as Element, "top") ?? "", p), clase).toBeGreaterThanOrEqual(bajoElAviso + 8);
    }
  });

  it("en un ejemplo con logo, la lista empieza debajo de él: el aviso lo baja, y quedaba encima de los primeros nombres", async () => {
    h.logo = true;
    document.body.insertAdjacentHTML("beforeend", '<div id="stand-fin"><div class="row"><button id="stand-otra">Otra ronda</button></div></div>');
    document.body.dataset.stand = "1";
    const alto = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("sg-logo") ? 98 : 0; });
    // Esta página de prueba no mide lo escrito.
    Range.prototype.getBoundingClientRect ??= () => ({ right: 0 }) as DOMRect;
    try {
      sortear("Termo", [1, 3]);
      pantallaDelShow()?.resultado(show({ ganadores: [1, 3], total: 2, stand: true }), resultado({ vistos: [0, 1], recien: 1 }));
      expect(escena()?.querySelector(".sg-logo")).not.toBeNull();
      await vi.waitFor(() => expect(escena()?.querySelector<HTMLElement>(".sg-titulo")?.style.minHeight).toBe("98px"));
    } finally {
      alto.mockRestore();
      delete document.body.dataset.stand;
      h.logo = false;
    }
  });

  it("a quienes ganaron les queda menos alto, y se acomodan otra vez: su premio quedaba encima de entre cuántos salió", async () => {
    let avisa = (): void => undefined;
    const mirados: Element[] = [];
    vi.stubGlobal("ResizeObserver", class { constructor(f: () => void) { avisa = f; } observe(e: Element): void { mirados.push(e); } disconnect(): void { mirados.length = 0; } });
    try {
      sortear("Termo", [1, 3]);
      pantallaDelShow()?.resultado(show({ ganadores: [1, 3], total: 2 }), resultado({ vistos: [0, 1], recien: 1 }));
      const raiz = escena() as HTMLElement, abajo = raiz.querySelector(".sg-abajo") as HTMLElement;
      expect(raiz.classList.contains("sg-todos")).toBe(true);
      await vi.waitFor(() => expect(mirados).toEqual([abajo]));
      const midio = async (alto: number): Promise<boolean> => {
        Object.defineProperty(abajo, "offsetHeight", { value: alto, configurable: true });
        raiz.style.removeProperty("--sg-alto");
        avisa();
        await unCuadro();
        await unCuadro();
        return raiz.style.getPropertyValue("--sg-alto") !== "";
      };
      expect(await midio(60)).toBe(true);
      // Con el mismo alto no hay nada que acomodar.
      expect(await midio(60)).toBe(false);
      expect(await midio(132)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/** El letrero de cada quien, sin su No está. */
const loQueDicen = (cuales: string): string[] =>
  [...(escena()?.querySelectorAll(cuales) ?? [])].map((li) => {
    const dice = li.querySelector(".sg-dice")?.cloneNode(true) as HTMLElement | undefined;
    dice?.querySelector(".ausente")?.remove();
    return dice?.textContent ?? "";
  });

describe("varios premios en un solo show", () => {
  const JUNTOS = { premio: "Termo", ganadores: [1, 3], total: 2 } as const;
  const filas = (): string[] => loQueDicen("li");

  it("la que abrió el golpe sigue, y con el resultado cada quien tiene su No está", () => {
    sortear("Termo", [1, 3]);
    pantallaDelShow()?.empieza(show(JUNTOS));
    golpe();
    const abierta = escena(), tabla = escena()?.querySelector(".sg-tabla");
    expect(escena()?.querySelector(".sg-ausente")).toBeNull();
    pantallaDelShow()?.termina();
    const noEsta = vi.fn();
    pantallaDelShow()?.resultado(show(JUNTOS), resultado({ vistos: [0, 1], noEsta }));
    expect(escena()).toBe(abierta);
    expect(filas()).toEqual(["Beto RíosTermo", "Diego LunaTermo"]);
    expect(escena()?.querySelectorAll("li .sg-ausente")).toHaveLength(2);
    // Ya habían entrado: son los mismos, y no entran otra vez.
    expect(escena()?.querySelector(".sg-tabla")).toBe(tabla);
    expect(escena()?.querySelectorAll(".sg-tabla")).toHaveLength(1);
    escena()?.querySelector<HTMLButtonElement>("li:nth-child(2) .sg-ausente button")?.click();
    escena()?.querySelector<HTMLButtonElement>("[data-ausente-si]")?.click();
    expect(noEsta).toHaveBeenCalledWith(1);
  });

  it("quien ya tenía su premio sigue en la tabla desde el golpe, y se ve a quién reemplazan los demás", () => {
    sortear("Termo", [1, 3, 4]);
    pantallaDelShow()?.noEstaba({ nombres: ["Beto Ríos", "Beto Ríos"], premio: "Termo" });
    sortear("Termo", [0, 2]);
    const s = show({ ...JUNTOS, ganadores: [0, 2] }), todos = ["Diego LunaTermo", "Eva NinaTermo", "Ana PazTermoEn lugar de Beto Ríos", "Carla SotoTermoEn lugar de Beto Ríos"];
    pantallaDelShow()?.empieza(s);
    golpe();
    expect(filas()).toEqual(todos);
    pantallaDelShow()?.termina();
    pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1], noEsta: () => undefined }));
    expect(filas()).toEqual(todos);
    // Lo del sorteo anterior ya no se toca.
    expect(escena()?.querySelectorAll("li .sg-ausente")).toHaveLength(2);
  });
});

describe("varios premios en un solo juego (#809)", () => {
  const CINCO = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza, 4.º premio: Libro, 5.º premio: Gorra";
  const filas = (): string[] => loQueDicen(".sg-tabla > li");

  it("los que faltaban: en el golpe, cada quien con el premio de su lugar, y después Ver a todos", async () => {
    sortear(CINCO, [1, 3, 4, 0, 2], 5);
    const s = show({ premio: CINCO, ganadores: [1, 3, 4], lugares: [0, 1, 2], total: 5, vistos: [4, 3] });
    pantallaDelShow()?.empieza(s);
    expect(escena()).toBeNull();
    golpe();
    expect(filas()).toEqual(["Beto RíosBici", "Diego LunaTermo", "Eva NinaTaza"]);
    pantallaDelShow()?.termina();
    const noEsta = vi.fn();
    pantallaDelShow()?.resultado(show({ premio: CINCO, ganadores: [1, 3, 4, 0, 2], total: 5 }), resultado({ vistos: [0, 1, 2, 3, 4], recien: 0, juntos: [0, 1, 2], noEsta }));
    await paso();
    expect(document.querySelectorAll(".sg")).toHaveLength(1);
    expect(filas()).toHaveLength(3);
    // No está también se puede decir acá, de cada quien.
    expect(escena()?.querySelectorAll(".sg-tabla .sg-ausente")).toHaveLength(3);
    escena()?.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(filas()).toHaveLength(5));
    expect(filas().slice(3)).toEqual(["Ana PazLibro", "Carla SotoGorra"]);
    expect(escena()?.contains($("btn-proof"))).toBe(true);
  });

  it("todos en un juego: están todos desde el golpe, con lo que sigue a la vista y sin un paso de más", async () => {
    sortear("Llavero", [1, 3, 4]);
    const s = show({ premio: "Llavero", ganadores: [1, 3, 4], lugares: [0, 1, 2], total: 3 });
    pantallaDelShow()?.empieza(s);
    golpe();
    pantallaDelShow()?.termina();
    pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1, 2], recien: 0, noEsta: vi.fn() }));
    await paso();
    expect(filas()).toEqual(["Beto RíosLlavero", "Diego LunaLlavero", "Eva NinaLlavero"]);
    expect(escena()?.querySelector("#sg-ver-todos")).toBeNull();
    expect(escena()?.contains($("btn-proof"))).toBe(true);
    expect(escena()?.querySelectorAll(".sg-tabla .sg-ausente")).toHaveLength(3);
  });

  it("si alguien no estaba y sus dos premios salen juntos, cada No está es del suyo, y quienes ya habían ganado siguen", async () => {
    sortear("Termo", [1, 3, 4]);
    pantallaDelShow()?.noEstaba({ nombres: ["Beto Ríos", "Beto Ríos"], premio: "Termo" });
    sortear("Termo", [2, 0]);
    const s = show({ ganadores: [2, 0], lugares: [0, 1], total: 2 }), noEsta = vi.fn();
    pantallaDelShow()?.empieza(s);
    golpe();
    pantallaDelShow()?.termina();
    pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1], recien: 0, noEsta }));
    await paso();
    const suyos = (): Array<[string | null | undefined, string | undefined]> => [...(escena()?.querySelectorAll(".sg-tabla > li") ?? [])].map((li) => [li.querySelector(".pantalla-nombre")?.textContent, li.querySelector<HTMLElement>(".sg-ausente")?.dataset.k]);
    expect(suyos()).toEqual([["Carla Soto", "0"], ["Ana Paz", "1"]]);
    escena()?.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(filas()).toHaveLength(4));
    // Los del sorteo de antes ya tienen su premio: no se tocan.
    expect(suyos()).toEqual([["Diego Luna", undefined], ["Eva Nina", undefined], ["Carla Soto", "0"], ["Ana Paz", "1"]]);
    const caja = escena()?.querySelector<HTMLElement>('.sg-ausente[data-k="1"]');
    caja?.querySelector<HTMLButtonElement>("button")?.click();
    caja?.querySelector<HTMLButtonElement>("[data-ausente-si]")?.click();
    expect(noEsta).toHaveBeenCalledWith(1);
  });

  const TRES = "1.er premio: Bici, 2.º premio: Audífonos, 3.er premio: Termo";
  it("con tres premios distintos en un juego, el 1 va primero, y cada No está es del suyo", async () => {
    sortear(TRES, [4, 3, 1]);
    const s = show({ premio: TRES, ganadores: [4, 3, 1], lugares: [0, 1, 2], total: 3 }), noEsta = vi.fn(), todos = ["Eva NinaBici", "Diego LunaAudífonos", "Beto RíosTermo"];
    pantallaDelShow()?.empieza(s);
    golpe();
    expect(filas()).toEqual(todos);
    pantallaDelShow()?.termina();
    pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1, 2], recien: 0, noEsta }));
    await paso();
    expect(filas()).toEqual(todos);
    const lis = [...(escena()?.querySelectorAll<HTMLElement>(".sg-tabla > li") ?? [])];
    expect(lis.map((li) => li.dataset.mayor !== undefined)).toEqual([true, false, false]);
    // Quién ganó qué no cambia: su lugar en lo sellado sigue siendo el suyo.
    expect(lis.map((li) => li.querySelector<HTMLElement>(".sg-ausente")?.dataset.k)).toEqual(["0", "1", "2"]);
  });

  it("si no estaba quien ganó el premio 1, quien lo reemplaza ocupa su lugar, al medio y arriba", async () => {
    sortear(TRES, [4, 3, 1]);
    pantallaDelShow()?.noEstaba({ nombres: ["Eva Nina"], premio: "Bici" });
    sortear("Bici", [0]);
    const s = show({ premio: "Bici", ganadores: [0] });
    pantallaDelShow()?.empieza(s);
    golpe();
    pantallaDelShow()?.termina();
    pantallaDelShow()?.resultado(s, resultado());
    escena()?.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(filas()).toHaveLength(3));
    expect(filas()).toEqual(["Ana PazBiciEn lugar de Eva Nina", "Diego LunaAudífonos", "Beto RíosTermo"]);
    expect([...(escena()?.querySelectorAll<HTMLElement>(".sg-tabla > li") ?? [])].map((li) => li.dataset.mayor !== undefined)).toEqual([true, false, false]);
  });

  it("la tarjeta lleva el dibujo de cada premio, hasta cuatro", () => {
    const el = document.createElement("div");
    el.dataset.juego = "race";
    el.innerHTML = '<p class="gc-premio">Bici, Termo y Taza</p>';
    pantallaDelShow()?.tarjeta(el, "Bici, Termo y Taza", ["Bici", "Termo", "Termo", "Taza"]);
    expect(el.querySelectorAll(".gc-premio .sg-cosa")).toHaveLength(3);
  });
});

describe("todos juntos en el mundo del juego", () => {
  /** Un mundo de mentira, con lo que le piden. */
  function mundo(podios: () => EnPantalla[] = () => []): { abierta: QuienFesteja[][]; juegos: string[]; preparar: ReturnType<typeof vi.fn>; puede: { si: boolean }; soltar: () => void } {
    const abierta: QuienFesteja[][] = [], juegos: string[] = [], preparar = vi.fn(), puede = { si: true };
    const fiesta: FiestaAbierta = { cuadro: () => true, reunir: () => undefined, podios, alojar: () => undefined, congelar: () => undefined, soltar: () => undefined };
    const suyo: MundoAnotado = { puede: () => puede.si, preparar, abrir: (g, juego) => (abierta.push([...g]), juegos.push(juego), fiesta) };
    anotarMundo(suyo);
    return { abierta, juegos, preparar, puede, soltar: () => {
      document.querySelector<HTMLButtonElement>(".sg-x")?.click();
      anotarMundo(null);
      anotarFiesta(null);
    } };
  }

  it("con el movimiento apagado, los nombres van a su podio en cuanto el mundo dibuja, y mientras tanto están en la lista", () => {
    const donde: EnPantalla[] = [], m = mundo(() => donde), { a } = conCuadros();
    document.documentElement.dataset.mov = "apagado";
    try {
      sortear("Termo", [1, 3]);
      // Una repetición: el resultado no llega nunca, y nadie más vuelve a medir.
      pantallaDelShow()?.empieza(show({ ganadores: [1, 3], total: 2, sinResultado: true }));
      golpe();
      const lis = (): HTMLElement[] => [...(escena()?.querySelectorAll<HTMLElement>("li") ?? [])];
      // Todavía no hay podio: nadie queda encimado en una esquina.
      expect(escena()?.classList.contains("sg-al-pie")).toBe(false);
      a(0.02);
      expect(escena()?.classList.contains("sg-al-pie")).toBe(false);
      donde.push({ x: 300, y: 400, ancho: 200 }, { x: 600, y: 420, ancho: 200 });
      const tabla = escena()?.querySelector(".sg-tabla") as HTMLElement;
      tabla.classList.add("sg-apretada", "sg-dos");
      a(0.04);
      expect(escena()?.classList.contains("sg-al-pie")).toBe(true);
      // Al pie cada nombre va en su cartel: lo que apretaba la lista se va.
      expect([...tabla.classList].filter((c) => c === "sg-apretada" || c === "sg-dos")).toEqual([]);
      expect(lis().map((l) => l.style.transform)).toEqual(["translate(205.0px, 410.0px)", "translate(505.0px, 430.0px)"]);
    } finally {
      delete document.documentElement.dataset.mov;
      m.soltar();
    }
  });

  it("con tantos que los nombres van en la lista, cada vez que se acomoda la escena la lista se mide una sola vez", () => {
    const donde = Array.from({ length: 7 }, (_, i): EnPantalla => ({ x: 100 + i * 120, y: 400, ancho: 110 })), m = mundo(() => donde), { a } = conCuadros();
    let medidas = 0;
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
      if (this.classList.contains("sg-tabla")) medidas++;
      return 0;
    });
    try {
      const ganadores = [0, 1, 2, 3, 4, 0, 1];
      sortear("Termo", ganadores);
      pantallaDelShow()?.empieza(show({ ganadores, total: 7, sinResultado: true }));
      golpe();
      a(0.02);
      medidas = 0;
      dispatchEvent(new Event("resize"));
      a(2);
      expect(escena()?.classList.contains("sg-al-pie")).toBe(false);
      expect(medidas).toBe(1);
      expect(escena()?.style.getPropertyValue("--sg-alto")).toMatch(/^\d+px$/);
    } finally {
      m.soltar();
    }
  });

  it("la lista guarda el lugar de No está solo si va a llegar: en una campaña no llega nunca, y ese lugar es del podio", () => {
    const donde = Array.from({ length: 7 }, (_, i): EnPantalla => ({ x: 100 + i * 120, y: 400, ancho: 110 })), m = mundo(() => donde), { a } = conCuadros();
    const ganadores = [0, 1, 2, 3, 4, 0, 1], guarda = (): boolean | undefined => escena()?.classList.contains("sg-con-boton");
    try {
      let t = 0;
      for (const conNoEsta of [false, true]) {
        const s = show({ ganadores, total: 7, ...(conNoEsta ? { conNoEsta } : {}) });
        sortear("Termo", ganadores);
        pantallaDelShow()?.empieza(s);
        golpe();
        a((t += 0.02));
        expect(guarda(), `en el golpe, ${conNoEsta}`).toBe(conNoEsta);
        // Con el resultado manda lo que trae: así, si al final no se ofrece, el lugar no queda vacío.
        for (const noEsta of [conNoEsta ? () => undefined : null, null]) {
          pantallaDelShow()?.termina();
          pantallaDelShow()?.resultado(s, resultado({ vistos: ganadores.map((_, k) => k), noEsta }));
          a((t += 0.02));
          expect(guarda(), `con el resultado, ${conNoEsta}`).toBe(noEsta !== null);
          escena()?.querySelector<HTMLButtonElement>(".sg-x")?.click();
        }
      }
    } finally {
      m.soltar();
    }
  });

  it.each(["wheel", "race"])("en el ejemplo de cualquiera (?demo=%s), sin pedir nada en la dirección, quien gana festeja en 3D con uno y con tres premios", async (juego) => {
    history.replaceState(null, "", `/?demo=${juego}`);
    delete document.body.dataset.mundo;
    // La salida se arma con la bandera: la dirección no trae `mundo=1`.
    expect(aplicarMundo("1", location.search)).toBe(true);
    const m = mundo();
    try {
      for (const [ganadores, lugar, total] of [[[1], 1, 1], [[1], 1, 3], [[3], 2, 3], [[4], 3, 3], [[1, 3, 4], undefined, 3]] as const) {
        sortear(total === 1 ? "Bici" : POR_LUGAR, total === 1 ? [1] : [1, 3, 4], lugar);
        pantallaDelShow()?.empieza(show({ ganadores: [...ganadores], total, premio: app.frozen?.prize ?? "", vistos: [], ...(lugar && total > 1 ? { lugar } : {}) }));
        caraDelShow()?.arranca();
        expect(golpe()).toBe(true);
        expect(escena()?.classList.contains("sg-en-el-mundo"), `${ganadores} de ${total}`).toBe(true);
        expect(m.abierta.at(-1)?.map((g) => g.persona)).toEqual([...ganadores]);
        expect(m.abierta.at(-1)?.every((g) => g.premio !== null)).toBe(true);
        pantallaDelShow()?.termina();
        await paso();
      }
    } finally {
      delete document.body.dataset.ficha;
      m.soltar();
    }
  });

  it("en el celular más chico, con cinco en la lista y el renglón de lo guardado, nada queda debajo de los botones", async () => {
    // jsdom no dibuja: 36 px por fila cada 40, los botones en dos renglones, y la línea en dos.
    const FILA = 40, BOTONES = 132, LINEA = 58, RELLENO = 24, m = mundo(() => NOMBRES.map((_, i) => ({ x: 60 * (i + 1), y: 200, ancho: 60 })));
    vi.stubGlobal("innerWidth", 360);
    vi.stubGlobal("innerHeight", 640);
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return this.matches(".sg-tabla > li") ? [...(this.parentElement?.children ?? [])].indexOf(this) * FILA : 0;
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.matches(".sg-tabla > li") ? 36 : this.matches(".sg-abajo") ? BOTONES : this.matches(".sg-grab") && !this.hidden ? LINEA : 0;
    });
    const podio = (): number => parseFloat(escena()?.style.getPropertyValue("--sg-podio") ?? "");
    try {
      sortear("Termo", [0, 1, 2, 3, 4]);
      const s = show({ ganadores: [0, 1, 2, 3, 4], total: 5 });
      pantallaDelShow()?.empieza(s);
      golpe();
      pantallaDelShow()?.termina();
      pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1, 2, 3, 4], noEsta: () => undefined }));
      // El resultado, sus botones y la línea llegan casi juntos: se acomoda una vez, antes de que se pinte el cuadro que viene.
      await unCuadro();
      const sinLinea = podio();
      expect(sinLinea).toBeGreaterThan(0);
      Object.assign($("grab-estado").dataset, { grabacion: "pendiente" });
      $("grab-estado").textContent = "Se guarda solo en cuanto se pueda.";
      $("grab-estado").style.display = "block";
      await paso();
      expect(podio() + 4 * FILA + 36 + LINEA + BOTONES + RELLENO).toBeLessThanOrEqual(640);
      // Guardado no se ve, y devuelve su lugar.
      Object.assign($("grab-estado").dataset, { grabacion: "guardado" });
      await paso();
      expect(podio()).toBe(sinLinea);
    } finally {
      m.soltar();
      vi.unstubAllGlobals();
    }
  });

  it("al pie de su podio, la pregunta de No está va en su panel oscuro, hacia arriba y encima de los botones", () => {
    // En la hoja que viene con el show: el botón se ofrece aunque lo que baja después no haya llegado.
    const css = readFileSync("src/ui/show/show.css", "utf8"), regla = (sel: string): string => css.slice(css.indexOf(`\n${sel} {`)).split("}")[0] ?? "";
    const panel = regla(":is(.sg-al-pie .sg-tabla, .sg-bloques:not(.sg-en-lista)) .sg-ausente:has(.ausente-q)");
    for (const x of ["position: absolute", "bottom: 6px", "background: var(--sg-panel)", "width: max(100%, min(320px, 100vw - 28px))"]) expect(panel).toContain(x);
    const encima = Number(/z-index: (\d+) !important/.exec(regla(".sg-al-pie .sg-tabla:has(.ausente-q)"))?.[1]), botones = Number(/z-index: (\d+)/.exec(regla(".sg-abajo"))?.[1]);
    expect(encima).toBeGreaterThan(botones);
    // Con una sola persona, también en su panel, arriba de la fila de botones.
    for (const x of ["position: absolute", "bottom: calc(100% + 14px)", "background: var(--sg-panel)"]) expect(regla(".sg-abajo .sg-ausente:has(.ausente-q)")).toContain(x);
    // Los colores del cartel amarillo son solo del botón de antes de preguntar, y bajan después.
    expect(readFileSync("src/ui/show/quien-falta.css", "utf8")).toContain(".sg-al-pie .sg-tabla .sg-ausente:not(:has(.ausente-q)) button");
  });

  it("después de un reemplazo no dice una cuenta que no vale para todos", () => {
    const entre = (): string | undefined => escena()?.querySelector(".sg-entre")?.textContent ?? undefined, m = mundo();
    try {
      sortear("Termo", [1, 3, 4]);
      const s = show({ ganadores: [1, 3, 4], total: 3 });
      pantallaDelShow()?.empieza(s);
      golpe();
      expect(entre()).toBe("Salieron entre 5 personas");
      pantallaDelShow()?.termina();
      pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1, 2] }));
      escena()?.querySelector<HTMLButtonElement>(".sg-x")?.click();
      pantallaDelShow()?.noEstaba({ nombres: ["Beto Ríos"], premio: "Termo" });
      sortear("Termo", [0, 2]);
      const otro = show({ ganadores: [0, 2], total: 2 });
      pantallaDelShow()?.empieza(otro);
      golpe();
      expect(escena()?.querySelectorAll("li")).toHaveLength(4);
      expect(entre()).toBeUndefined();
    } finally {
      m.soltar();
    }
  });

  it("los nombres entran una sola vez: cuando llega el resultado no vuelven a aparecer", () => {
    const donde = [{ x: 300, y: 400, ancho: 200 }, { x: 600, y: 420, ancho: 200 }], m = mundo(() => donde), { a } = conCuadros();
    try {
      const s = show({ ganadores: [1, 3], total: 2 }), ya = (): boolean | undefined => escena()?.classList.contains("sg-ya-entraron");
      sortear("Termo", [1, 3]);
      pantallaDelShow()?.empieza(s);
      golpe();
      a(0.04);
      expect(ya()).toBe(false);
      a(2.6);
      pantallaDelShow()?.termina();
      pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1] }));
      a(2.62);
      expect(ya()).toBe(true);
      expect(readFileSync("src/ui/show/show.css", "utf8")).toContain(".sg-ya-entraron .sg-tabla li { animation: none; }");
    } finally {
      m.soltar();
    }
  });

  it("si alguien no estaba, en el podio están los mismos que en la lista y en su orden", () => {
    const m = mundo();
    try {
      sortear("Termo", [1, 3, 4]);
      pantallaDelShow()?.noEstaba({ nombres: ["Beto Ríos"], premio: "Termo" });
      sortear("Termo", [0, 2]);
      pantallaDelShow()?.empieza(show({ ganadores: [0, 2], total: 2 }));
      caraDelShow()?.arranca();
      golpe();
      expect([...(escena()?.querySelectorAll("li b") ?? [])].map((b) => b.textContent)).toEqual(["Diego Luna", "Eva Nina", "Ana Paz", "Carla Soto"]);
      expect(m.abierta[0]?.map((g) => g.persona)).toEqual([3, 4, 0, 2]);
      // Y sus cuatro premios ya estaban armados.
      expect(m.preparar.mock.calls.at(-1)?.[1]).toHaveLength(4);
    } finally {
      m.soltar();
    }
  });

  it("en 3D el premio 1 va al medio y en lo más alto, el 2 a un lado y el 3 al otro", async () => {
    const m = mundo(), distintos = "1.er premio: Bici, 2.º premio: Audífonos, 3.er premio: Termo";
    try {
      for (const premio of [distintos, "Termo"]) {
        sortear(premio, [4, 3, 1]);
        pantallaDelShow()?.empieza(show({ premio, ganadores: [4, 3, 1], total: 3 }));
        caraDelShow()?.arranca();
        golpe();
        expect(m.abierta.at(-1)?.map((g) => g.persona), premio).toEqual([4, 3, 1]);
        pantallaDelShow()?.termina();
        await paso();
      }
      const [uno, dos, tres] = podiosDe(3) as [Podio, Podio, Podio];
      expect([uno.x, Math.sign(dos.x), Math.sign(tres.x)]).toEqual([0, -1, 1]);
      expect(uno.y).toBeGreaterThan(Math.max(dos.y, tres.y));
    } finally {
      m.soltar();
    }
  });

  it("con el mundo del juego vivo no se prepara nada de la otra escena", () => {
    vi.useFakeTimers();
    const m = mundo(), dibuja = vi.spyOn(document, "createElement");
    const lienzos = (): number => dibuja.mock.calls.filter(([que]) => que === "canvas").length;
    try {
      sortear("Termo", [1]);
      // Con gente que no salió en ninguna prueba de antes: lo ya dibujado queda guardado.
      pantallaDelShow()?.empieza(show({ nombres: ["Nora Gil", "Iván Rea", "Olga Mita"] }));
      caraDelShow()?.arranca();
      vi.advanceTimersByTime(8000);
      expect(lienzos()).toBe(0);
    } finally {
      vi.useRealTimers();
      m.soltar();
    }
  });

  it("la gente está en la fiesta aunque el juego arranque sin el título", () => {
    const preparar = vi.fn();
    anotarMundo({ puede: () => true, preparar, abrir: () => null });
    try {
      sortear("Termo", [1]);
      pantallaDelShow()?.empieza(show());
      caraDelShow()?.arranca();
      expect(preparar).toHaveBeenCalled();
      expect(preparar.mock.calls[0]?.[0]).toHaveLength(NOMBRES.length);
    } finally {
      anotarMundo(null);
    }
  });

  it("el podio deja lugar para cada nombre con su No está desde el golpe, y no se corre cuando llegan los botones", () => {
    const cuadros: Encuadre[] = [];
    anotarMundo({
      puede: () => true,
      preparar: () => undefined,
      abrir: () => ({
        congelar: () => undefined,
        cuadro: (_t, en) => (cuadros.push(en), true),
        reunir: () => undefined,
        podios: () => [{ x: 300, y: 400, ancho: 200 }, { x: 600, y: 420, ancho: 200 }],
        alojar: () => undefined,
        soltar: () => undefined,
      }),
    });
    // La lista empuja a los botones hacia abajo. Con los nombres al pie del podio, quedan en su lugar.
    const suLugar = (el: HTMLElement): number => (el.classList.contains("sg-abajo") ? (el.closest(".sg-al-pie") ? innerHeight - 78 : innerHeight + 120) : 0);
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return suLugar(this);
    });
    // Mientras entran subiendo se los ve más abajo de donde van a quedar.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return new DOMRect(0, suLugar(this) + 40, 100, 40);
    });
    try {
      const s = show({ premio: "Termo", ganadores: [1, 3], total: 2 }), hasta = (): number => {
        const { libre } = cuadros[cuadros.length - 1] as Encuadre;
        return libre.y + libre.h;
      };
      sortear("Termo", [1, 3]);
      pantallaDelShow()?.empieza(s);
      golpe();
      const enElGolpe = hasta();
      pantallaDelShow()?.termina();
      pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1], noEsta: () => undefined }));
      expect(escena()?.classList.contains("sg-al-pie")).toBe(true);
      expect(innerHeight - 78 - hasta()).toBeGreaterThanOrEqual(130);
      expect(Math.abs(hasta() - enElGolpe)).toBeLessThan(2);
    } finally {
      document.querySelector<HTMLButtonElement>(".sg-x")?.click();
      anotarMundo(null);
      anotarFiesta(null);
    }
  });

  it("con los nombres al pie la lista no se mide, y el resultado y su QR en el mismo cuadro son una sola medida", async () => {
    const PODIOS: EnPantalla[] = [{ x: 300, y: 400, ancho: 200 }, { x: 600, y: 420, ancho: 200 }], pedidos: Array<boolean | undefined> = [];
    const { a } = conCuadros(), fiesta: FiestaAbierta = { cuadro: () => true, reunir: () => undefined, podios: (llego) => (pedidos.push(llego), PODIOS), alojar: () => undefined, congelar: () => undefined, soltar: () => undefined };
    anotarMundo({ puede: () => true, preparar: () => undefined, abrir: () => fiesta });
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("sg-abajo") ? innerHeight - 78 : 0;
    });
    let deLaLista = 0;
    for (const que of ["clientWidth", "clientHeight", "scrollHeight"] as const) vi.spyOn(Element.prototype, que, "get").mockImplementation(function (this: Element) {
      if (this.classList.contains("sg-tabla")) deLaLista++;
      return 0;
    });
    try {
      const s = show({ premio: "Termo", ganadores: [1, 3], total: 2 });
      sortear("Termo", [1, 3]);
      pantallaDelShow()?.empieza(s);
      golpe();
      a(0.02);
      expect(escena()?.classList.contains("sg-al-pie")).toBe(true);
      // Pasado el viaje de la cámara, cada cuadro pide dónde está el podio y solo medir pide dónde va a quedar.
      a(2);
      deLaLista = pedidos.length = 0;
      pantallaDelShow()?.termina();
      pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1] }));
      await vi.waitFor(() => expect(escena()?.querySelector<HTMLElement>(".sg-qr")?.hidden).toBe(false));
      dispatchEvent(new Event("resize"));
      expect(pedidos.filter(Boolean)).toHaveLength(0);
      a(2.1);
      expect(pedidos.filter(Boolean)).toHaveLength(1);
      expect(deLaLista).toBe(0);
      expect(escena()?.classList.contains("sg-al-pie")).toBe(true);
      expect(escena()?.style.getPropertyValue("--sg-alto")).toMatch(/^\d+px$/);
    } finally {
      document.querySelector<HTMLButtonElement>(".sg-x")?.click();
      anotarMundo(null);
      anotarFiesta(null);
    }
  });

  it("en una pantalla enorme, la lista que no entra con el podio usa todo el alto y no se lee en letra chica", () => {
    const pantalla = { ancho: innerWidth, alto: innerHeight }, letras: string[] = [];
    Object.assign(window, { innerWidth: 3840, innerHeight: 2160 });
    const m = mundo(() => [{ x: 700, y: 600, ancho: 200 }]);
    // Entra solo si es toda suya, y a la letra que se lee desde lejos.
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      if (!this.classList.contains("sg-tabla")) return 0;
      letras.push(this.style.getPropertyValue("--l"));
      return this.closest(".sg-sin-podio") ? 900 : 1100;
    });
    try {
      const nombres = Array.from({ length: 13 }, (_, i) => `Ana ${i}`), ganadores = nombres.map((_, i) => i);
      sortear("Termo", ganadores);
      pantallaDelShow()?.empieza(show({ nombres, ganadores, total: 13 }));
      golpe();
      expect(escena()?.classList.contains("sg-en-el-mundo")).toBe(true);
      expect(escena()?.classList.contains("sg-sin-podio")).toBe(true);
      expect(parseFloat(escena()?.querySelector<HTMLElement>(".sg-tabla")?.style.getPropertyValue("--l") ?? "0")).toBeGreaterThanOrEqual(56);
      expect(letras.length).toBeGreaterThan(0);
    } finally {
      Object.assign(window, { innerWidth: pantalla.ancho, innerHeight: pantalla.alto });
      m.soltar();
    }
  });

  it("el aviso de guardado se queda en su esquina: no entra en la columna del título y la lista", () => {
    const hoja = document.createElement("style");
    hoja.textContent = readFileSync("src/ui/show/show.css", "utf8");
    document.head.append(hoja);
    const m = mundo();
    try {
      sortear("Termo", [1, 3]);
      const s = show({ ganadores: [1, 3], total: 2 });
      pantallaDelShow()?.empieza(s);
      golpe();
      pantallaDelShow()?.termina();
      pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1] }));
      const enLaColumna = [...(hoja.sheet?.cssRules ?? [])].filter((r): r is CSSStyleRule => r instanceof CSSStyleRule && r.style.position === "relative" && r.selectorText.includes(".sg-en-el-mundo"));
      const cae = (que: string): boolean => enLaColumna.some((r) => escena()?.querySelector(que)?.matches(r.selectorText));
      expect(cae(".sg-titulo")).toBe(true);
      expect(cae(".sg-grab")).toBe(false);
    } finally {
      hoja.remove();
      m.soltar();
    }
  });

  it("el podio va al lugar del juego que se jugó, y no al del elegido", () => {
    const m = mundo(), elegido = app.game;
    app.game = "sapo";
    try {
      // Con tres premios el sapo pudo haber pasado a la ruleta: lo que se jugó queda anotado en el resultado.
      sortear("Termo", [1, 3]);
      app.drawn = { ...app.drawn!, juego: "pinata" };
      for (const ganadores of [[1, 3], [1]]) {
        pantallaDelShow()?.empieza(show({ ganadores, total: ganadores.length }));
        caraDelShow()?.arranca();
        expect(m.preparar.mock.calls.at(-1)?.[2]).toBe("pinata");
        golpe();
        expect(m.juegos.at(-1)).toBe("pinata");
        document.querySelector<HTMLButtonElement>(".sg-x")?.click();
      }
    } finally {
      app.game = elegido;
      m.soltar();
    }
  });

  it("sin la nota de qué se jugó, el podio va al lugar del juego que toca con esa gente y esos premios", () => {
    const m = mundo(), elegido = app.game;
    app.game = "sapo";
    try {
      const muchos = Array.from({ length: 30 }, (_, i) => `Persona ${i}`), ganadores = Array.from({ length: 20 }, (_, i) => i), seJuega = juegoQueSeJuega("sapo", 30, 20);
      expect(seJuega).not.toBe("sapo");
      sortear("Termo", ganadores);
      app.frozen!.names = muchos;
      pantallaDelShow()?.empieza(show({ nombres: muchos, ganadores, total: 20 }));
      golpe();
      expect(m.juegos.at(-1)).toBe(seJuega);
    } finally {
      app.game = elegido;
      m.soltar();
    }
  });

  /**
   * Una pantalla que mide como la de verdad, con lo que dice la hoja: tres columnas o las que entren, renglones de 2,6 letras, 14 px entre
   * el título, la lista y los botones, y la lista desde donde termina el podio.
   */
  function queMide(W: number, H: number): { letra: () => number; entera: () => boolean; podio: () => number; volver: () => void } {
    const pantalla = { innerWidth, innerHeight }, TITULO = H * 0.2, GAP = 14, raiz = (): HTMLElement => escena() as HTMLElement, esTabla = (e: HTMLElement): boolean => e.classList.contains("sg-tabla");
    Object.assign(window, { innerWidth: W, innerHeight: H });
    const hoja = document.createElement("style");
    hoja.textContent = ".sg-todos { row-gap: 14px; padding-bottom: 24px; }";
    document.head.append(hoja);
    const letraDe = (t: HTMLElement): number => parseFloat(t.style.getPropertyValue("--l")) || 16, podio = (): number => (raiz().classList.contains("sg-sin-podio") ? TITULO : parseFloat(raiz().style.getPropertyValue("--sg-podio")) || TITULO);
    const linea = (): number => (raiz().querySelector<HTMLElement>(".sg-grab:not([hidden])")?.dataset.grabacion === "en-la-pagina" ? 40 + GAP : 0), botones = (): number => H - 24 - 54;
    const deCada = (t: HTMLElement): { filas: number; alto: number; sep: number; cols: number } => {
      const l = letraDe(t), cols = Math.max(1, Math.floor((W * 0.95) / (17.5 * l)));
      return { filas: Math.ceil(t.children.length / cols), alto: 2.6 * l, sep: 0.55 * l, cols };
    };
    const alto = (t: HTMLElement): number => { const { filas, alto: a, sep } = deCada(t); return filas * a + (filas - 1) * sep + 0.8 * letraDe(t); };
    const mide = (que: "offsetTop" | "offsetHeight" | "clientHeight" | "scrollHeight", f: (e: HTMLElement) => number): void => void vi.spyOn(que === "clientHeight" || que === "scrollHeight" ? Element.prototype : HTMLElement.prototype, que as "clientHeight", "get").mockImplementation(function (this: Element) {
      return Math.round(f(this as HTMLElement));
    });
    const fila = (li: HTMLElement): number => Math.floor([...li.parentElement!.children].indexOf(li) / deCada(li.parentElement!).cols);
    mide("offsetTop", (e) => (e.classList.contains("sg-abajo") ? botones() : e.tagName === "LI" ? fila(e) * (deCada(e.parentElement!).alto + deCada(e.parentElement!).sep) : 0));
    mide("offsetHeight", (e) => (e.classList.contains("sg-titulo") ? TITULO : e.classList.contains("sg-abajo") ? 54 : e.classList.contains("sg-grab") ? (linea() ? 40 : 0) : e.tagName === "LI" ? deCada(e.parentElement!).alto : 0));
    mide("clientHeight", (e) => (esTabla(e) ? botones() - linea() - podio() - 2 * GAP - 0.02 * H : 0));
    mide("scrollHeight", (e) => (esTabla(e) ? Math.max(alto(e), e.clientHeight) : 0));
    const lista = (): HTMLElement => raiz().querySelector(".sg-tabla") as HTMLElement;
    return { letra: () => letraDe(lista()), entera: () => alto(lista()) <= lista().clientHeight + 1, podio, volver: () => {
      hoja.remove();
      Object.assign(window, pantalla);
    } };
  }

  it.each([13, 20, 24])("en un proyector, con %i que ganan, la lista entra entera con una letra que se lee desde el fondo", (n) => {
    const p = queMide(1920, 1080), m = mundo(() => [{ x: 700, y: 600, ancho: 200 }]);
    try {
      const nombres = Array.from({ length: 40 }, (_, i) => `Persona ${i}`), ganadores = nombres.slice(0, n).map((_, i) => i);
      sortear("Termo", ganadores);
      app.frozen!.names = nombres;
      pantallaDelShow()?.empieza(show({ nombres, ganadores, total: n }));
      golpe();
      expect(escena()?.classList.contains("sg-al-pie")).toBe(false);
      expect(p.letra()).toBeGreaterThanOrEqual(28);
      expect(p.entera()).toBe(true);
    } finally {
      m.soltar();
      p.volver();
    }
  });

  it("con todos juntos, si falta algo por guardar, la línea tiene su lugar arriba de los botones y la lista se acomoda sola", async () => {
    // Ancha: con ocho y la letra que se lee desde el fondo, todavía queda lugar para el podio.
    const p = queMide(2560, 1080), m = mundo(() => [{ x: 700, y: 500, ancho: 200 }]);
    try {
      const nombres = Array.from({ length: 40 }, (_, i) => `Persona ${i}`), ganadores = [0, 1, 2, 3, 4, 5, 6, 7];
      sortear("Termo", ganadores);
      app.frozen!.names = nombres;
      const s = show({ nombres, ganadores, total: 8 });
      pantallaDelShow()?.empieza(s);
      golpe();
      pantallaDelShow()?.termina();
      pantallaDelShow()?.resultado(s, resultado({ vistos: ganadores }));
      const antes = p.podio();
      const g = $("grab-estado");
      g.style.display = "block";
      g.dataset.grabacion = "error";
      g.textContent = "No se pudo guardar.";
      await paso();
      const linea = escena()?.querySelector<HTMLElement>(".sg-grab");
      expect(linea?.dataset.grabacion).toBe("en-la-pagina");
      expect(linea?.textContent).not.toBe("");
      expect(p.podio()).toBeLessThan(antes);
      expect(p.entera()).toBe(true);
      // Va antes que los botones, también en el celular.
      expect(linea!.compareDocumentPosition(escena()!.querySelector(".sg-abajo")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      const css = readFileSync("src/ui/show/show.css", "utf8");
      expect(css).toMatch(/\.sg \.pantalla-grab, #_#_\) \{ order: 0;/);
      // El título tiene su margen con más peso: sin el important, los botones suben hasta él y los nombres se van del podio.
      expect(css).toContain(".sg-al-pie .sg-titulo { margin-bottom: auto !important; }");
      expect(css).not.toContain(".sg-al-pie .sg-abajo { margin-top");
    } finally {
      m.soltar();
      p.volver();
    }
  });

  it("en el proyector, si al pie del podio los nombres no llegan a 28 px, van en la lista", () => {
    const pantalla = { ancho: innerWidth, alto: innerHeight };
    Object.assign(window, { innerWidth: 1920, innerHeight: 1080 });
    mundo(() => [{ x: 700, y: 600, ancho: 200 }, { x: 1200, y: 620, ancho: 200 }]);
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("sg-abajo") ? innerHeight - 78 : 0;
    });
    // Cada nombre pide diez letras de ancho: en su lugar de 200 px entra hasta en 20.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
      return parseFloat(this.parentElement?.style.getPropertyValue("--l") || "0") * 10;
    });
    try {
      const s = show({ premio: "Termo", ganadores: [1, 3], total: 2 });
      sortear("Termo", [1, 3]);
      pantallaDelShow()?.empieza(s);
      golpe();
      expect(escena()?.classList.contains("sg-en-el-mundo")).toBe(true);
      expect(escena()?.classList.contains("sg-al-pie")).toBe(false);
      expect(escena()?.querySelector("li")?.style.transform).toBe("");
    } finally {
      document.querySelector<HTMLButtonElement>(".sg-x")?.click();
      Object.assign(window, { innerWidth: pantalla.ancho, innerHeight: pantalla.alto });
      anotarMundo(null);
      anotarFiesta(null);
    }
  });
});

describe("si el mundo del juego se cae en la fiesta", () => {
  const PODIO: EnPantalla[] = [{ x: 300, y: 400, ancho: 200 }, { x: 600, y: 420, ancho: 200 }];
  /** Un mundo que se puede caer, y que avisa como el de verdad. */
  function mundo(podios: EnPantalla[]): { caer: (avisa?: boolean) => void; soltar: () => void } {
    let vivo = true, avisar: (() => void) | undefined;
    const fiesta: FiestaAbierta = { cuadro: () => vivo, reunir: () => undefined, podios: () => podios, alojar: (_c, alCaer) => void (avisar = alCaer), congelar: () => undefined, soltar: () => undefined };
    anotarMundo({ puede: () => true, preparar: () => undefined, abrir: () => fiesta });
    return { caer: (avisa = false) => {
      vivo = false;
      if (avisa) avisar?.();
    }, soltar: () => {
      document.querySelector<HTMLButtonElement>(".sg-x")?.click();
      anotarMundo(null);
      anotarFiesta(null);
    } };
  }

  it("cada nombre vuelve a su renglón de la lista, y el QR se sigue acomodando", async () => {
    const m = mundo(PODIO), { a } = conCuadros();
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("sg-abajo") ? innerHeight - 78 : 0;
    });
    try {
      const s = show({ premio: "Termo", ganadores: [1, 3], total: 2 });
      sortear("Termo", [1, 3]);
      pantallaDelShow()?.empieza(s);
      golpe();
      a(0.02);
      pantallaDelShow()?.termina();
      pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1] }));
      a(1.5);
      const lis = (): HTMLElement[] => [...(escena()?.querySelectorAll<HTMLElement>("li") ?? [])];
      expect(lis().every((l) => l.style.transform)).toBe(true);
      await vi.waitFor(() => {
        a(1.55);
        expect(escena()?.querySelector<HTMLImageElement>(".sg-qr img")?.dataset.enlace).toBeTruthy();
      });
      m.caer();
      a(1.6);
      expect(escena()?.classList.contains("sg-en-el-mundo")).toBe(false);
      expect(lis().map((l) => [l.style.transform, l.style.width])).toEqual([["", ""], ["", ""]]);
      const { pintarQrDelComprobante } = await import("../qr");
      vi.mocked(pintarQrDelComprobante).mockClear();
      dispatchEvent(new Event("resize"));
      a(1.7);
      expect(pintarQrDelComprobante).toHaveBeenCalled();
    } finally {
      m.soltar();
    }
  });

  it.each([[[1]], [[1, 3]]])("con el movimiento apagado nadie pide otro cuadro: el mundo avisa, y sigue la escena de siempre (%j)", (ganadores) => {
    document.documentElement.dataset.mov = "apagado";
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(lienzoDeMentira() as never);
    const m = mundo(PODIO), { a } = conCuadros();
    try {
      sortear("Termo", ganadores);
      pantallaDelShow()?.empieza(show({ ganadores, total: ganadores.length }));
      golpe();
      a(0.02);
      a(0.04);
      expect(escena()?.classList.contains("sg-en-el-mundo")).toBe(true);
      m.caer(true);
      expect(escena()?.classList.contains("sg-en-el-mundo")).toBe(false);
      expect(escena()?.textContent).toContain("Beto Ríos");
    } finally {
      delete document.documentElement.dataset.mov;
      m.soltar();
    }
  });

  it("para elegir el juego que sigue se anima la placa, y no el mundo que quedó adelante en la página", () => {
    const m = mundo([]), animado: Element[] = [], anima = Element.prototype.animate;
    Element.prototype.animate = function (this: Element) {
      animado.push(this);
      return { finished: Promise.resolve(), cancel: () => undefined } as unknown as Animation;
    };
    try {
      const s = show({ premio: POR_LUGAR, ganadores: [1], total: 3, lugar: 1 });
      sortear(POR_LUGAR, [1, 3, 4], 1);
      pantallaDelShow()?.empieza(s);
      golpe();
      const suyo = document.createElement("canvas");
      suyo.id = "tres-canvas";
      escena()?.prepend(suyo);
      pantallaDelShow()?.termina();
      pantallaDelShow()?.resultado(s, resultado());
      escena()?.querySelector<HTMLButtonElement>(".cj-carta")?.click();
      expect(animado.some((e) => e.classList.contains("sg-lienzo"))).toBe(true);
      expect(animado).not.toContain(suyo);
    } finally {
      Element.prototype.animate = anima;
      m.soltar();
    }
  });

  it("con muchos y sin podio, la lista que no entra empieza por el primero: ninguno queda donde no se llega", () => {
    const css = readFileSync("src/ui/show/show.css", "utf8");
    expect(css).not.toMatch(/\.sg-sin-podio[^{]*\.sg-tabla \{[^}]*align-content: center/);
    expect(css).toMatch(/\.sg-sin-podio[^{]*\.sg-tabla \{ align-content: safe center; \}/);
  });
});

describe("los turnos y el amigo secreto", () => {
  it("los turnos van en fila con su número, sin premios y sin el amarillo de quien gana", () => {
    sortear("Turnos", [2, 0, 1, 4, 3]);
    const s = show({ premio: "Turnos", ganadores: [2, 0, 1, 4, 3], total: 5, turnos: true });
    pantallaDelShow()?.empieza(s);
    golpe();
    expect([...(escena()?.querySelectorAll(".sg-n") ?? [])].map((n) => n.textContent)).toEqual(["1", "2", "3", "4", "5"]);
    expect(escena()?.querySelector("li .pantalla-nombre")?.textContent).toBe("Carla Soto");
    expect(escena()?.querySelector(".sg-turnos")).not.toBeNull();
    expect(escena()?.querySelector("li .sg-cosa")).toBeNull();
  });

  it("el amigo secreto muestra a cada persona con su enlace, y nunca a quién le toca", () => {
    sortear("Amigo secreto", [1, 2, 3, 4, 0]);
    $("winner-cards").innerHTML = `<ul class="amigo-lista">${NOMBRES.map((n) => `<li><span class="winner-name">${n}</span><button data-amigo-mandar>Mandar</button></li>`).join("")}</ul>`;
    expect(pantallaDelShow()?.amigo($("btn-again-nueva") as HTMLButtonElement)).toBe(true);
    const filas = [...(escena()?.querySelectorAll(".amigo-lista > li") ?? [])];
    expect(filas.map((li) => li.querySelector(".winner-name")?.textContent)).toEqual(NOMBRES);
    for (const li of filas) {
      // Sin su muñeco no se la dibuja de otra manera.
      expect(li.querySelector(".sg-quien.sg-vacio")?.children).toHaveLength(0);
      expect(NOMBRES.filter((n) => li.textContent?.includes(n))).toHaveLength(1);
    }
    expect(escena()?.querySelector(".sg-tabla, .sg-n, canvas")).toBeNull();
  });
});

it("la imagen grande de cada premio se baja en una tele o un proyector, y nunca en un celular, tampoco acostado", () => {
  const antes = [innerWidth, innerHeight, devicePixelRatio] as const, medir = ([w, a, puntos]: readonly [number, number, number]): void => void Object.assign(window, { innerWidth: w, innerHeight: a, devicePixelRatio: puntos });
  const grandes = (medida: readonly [number, number, number]): unknown => {
    medir(medida);
    pantallaDelShow()?.empieza(show());
    return vi.mocked(cargarPremios).mock.lastCall?.[2];
  };
  try {
    // Un celular grande acostado tiene muchos puntos, pero ahí el premio se ve chico.
    for (const celular of [[932, 430, 3], [956, 440, 3], [932, 375, 3], [430, 932, 3]] as const) expect(grandes(celular), String(celular)).toBe(false);
    for (const tele of [[1920, 1080, 2], [3840, 2160, 1], [1280, 720, 2]] as const) expect(grandes(tele), String(tele)).toBe(true);
    // Una compu común: la de siempre alcanza.
    expect(grandes([1366, 768, 1])).toBe(false);
  } finally {
    medir(antes);
  }
});

it("un navegador que no entiende :has igual esconde la nota de lo que sigue: su regla va sola", () => {
  const regla = readFileSync("src/ui/show/show.css", "utf8").split("\n").find((l) => l.includes(".again-sigue"));
  expect(regla).toBe(".sg-abajo #mas-resultado .again-sigue { display: none; }");
});

describe("la ronda del ensayo y del stand", () => {
  it("no lleva el amarillo ni la cinta de antes", () => {
    const css = readFileSync("src/ui/show/show.css", "utf8");
    const regla = css.split("\n").find((l) => l.startsWith("body[data-mundo] #st-round#st-round::after {")) ?? "";
    for (const parte of ["border: 0", "box-shadow: none", "text-transform: none", "background: rgb(23 17 38 / .9)"]) expect(regla).toContain(parte);
  });
});
