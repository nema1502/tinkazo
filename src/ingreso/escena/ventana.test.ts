// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";
import { LO_QUE_SE_LEE, RENGLON_DE_HOY } from "../../contrato-contacto";
import { tx } from "./textos";
import { abrirEntrada, CALLA_MS, DICE_QUE_CARGA_MS, TARDA_MS, type BilleteraDeLaEntrada, type FormasDeEntrar, type Mandos, type OpcionesDeLaEntrada, type Salio, type VentanaDeEntrar } from "./ventana";

/** La ventana de entrar con cada forma de mentira: qué se ve en cada paso, a dónde se vuelve y a dónde va el foco. */
let v: VentanaDeEntrar | null = null;
const nunca = new Promise<never>(() => undefined);
const correo = { mandar: vi.fn(async (): Promise<Salio | "mandado"> => "mandado"), verificar: vi.fn(async (): Promise<Salio> => "codigo-mal") };
const varial = (salio: Promise<Salio> = nunca, lista = true) => async () => [{ nombre: "Varial", logo: "/x.webp", lista, instalar: "https://example.org/", entrar: () => salio }];
const google = { montar: vi.fn((l: HTMLElement) => void (l.innerHTML = "<button>G</button>")), reintentar: vi.fn() };
const abrir = (o: Partial<OpcionesDeLaEntrada> = {}): VentanaDeEntrar => (v = abrirEntrada({ modo: "entrar", google, formas: { correo, billeteras: varial() }, ...o }));
const q = <T extends HTMLElement = HTMLElement>(s: string): T => document.querySelector(s) as T;
const paso = (): string | undefined => q(".ent-vt")?.dataset.paso;
const titulo = (): string => q("#ent-titulo").textContent ?? "";
const linea = (): string => q("#ent-linea").textContent ?? "";
/** Lo que se ve de lo que se toca, en su orden. */
const seVe = (): string[] => [...document.querySelectorAll<HTMLElement>(".ent-cuerpo > [data-p]")].filter((e) => !e.hidden).map((e) => e.dataset.p ?? "");
const irA = (a: string): void => q(`[data-ir="${a}"]`).click();
const escribir = (s: string, texto: string): void => {
  const e = q<HTMLInputElement>(s);
  e.value = texto;
  e.dispatchEvent(new Event("input", { bubbles: true }));
};
const GMAIL = ["rosa", "gmail.com"].join("@");
const tecla = (): void => q('[data-p="tecla"]').click();
const vuelta = (): Promise<void> => vi.advanceTimersByTimeAsync(0) as unknown as Promise<void>;

beforeEach(() => {
  vi.useFakeTimers();
  // En la compu: ahí siempre hay una billetera que ofrecer.
  vi.stubGlobal("matchMedia", (m: string) => ({ matches: m.includes("hover") }));
  document.body.innerHTML = '<button id="abre">Entrar</button>';
  q("#abre").focus();
  correo.mandar.mockClear().mockResolvedValue("mandado");
  correo.verificar.mockClear().mockResolvedValue("codigo-mal");
  google.montar.mockClear();
  google.reintentar.mockClear();
});
afterEach(() => {
  v?.cerrar();
  v = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("la entrada", () => {
  it("Google, Correo y Billetera a la vista, con los términos, y nada plegado", () => {
    abrir();
    expect(titulo()).toBe(tx("tEntrar"));
    expect(seVe()).toEqual(["trio", "google", "par", "legal"]);
    expect(document.querySelector("details, [aria-expanded]")).toBeNull();
    expect(q(".ent-legal a").getAttribute("href")).toBe("/terminos.html");
    expect(document.activeElement).toBe(q("#ent-titulo"));
  });

  it("lo que no anda en este aparato no se muestra", () => {
    abrir({ formas: { correo } });
    expect(q('[data-ir="billetera"]').hidden).toBe(true);
    expect(q('[data-ir="correo"]').hidden).toBe(false);
    v?.cerrar();
    abrir({ formas: {} });
    expect(seVe()).toEqual(["trio", "google", "legal"]);
  });

  it("en Prueba: la cuenta de prueba a la vista, practicar es gratis y nada que aceptar", async () => {
    const prueba = vi.fn(async (): Promise<Salio> => "entro");
    abrir({ enPrueba: true, formas: { correo, prueba } });
    expect(seVe()).toEqual(["trio", "google", "par", "prueba"]);
    expect(q(".ent-trio span").textContent).toBe(tx("g1Prueba"));
    q("[data-cuenta-de-prueba]").click();
    expect(paso()).toBe("entrando");
    await vuelta();
    expect(document.querySelector(".ent-velo")).toBeNull();
  });

  it("con un cupón no ofrece la billetera, que no lo puede usar", () => {
    abrir({ cupon: true });
    expect(titulo()).toBe(tx("tCupon"));
    expect(seVe()).toEqual(["linea", "google", "solo", "legal"]);
    q('[data-p="solo"]').click();
    expect(paso()).toBe("correo");
  });

  it("con un motivo lo dice en el título, y el detalle ocupa el lugar de los dibujitos", () => {
    abrir({ motivo: "Entrá para sellar tu lista", detalle: "Con otra cuenta." });
    expect(titulo()).toBe("Entrá para sellar tu lista");
    expect(seVe()).toEqual(["linea", "google", "par", "legal"]);
    expect(linea()).toBe("Con otra cuenta.");
  });

  it("un motivo que parece código entra como texto", () => {
    abrir({ motivo: '<img src=x onerror="alert(1)">' });
    expect(q("#ent-titulo").querySelector("img")).toBeNull();
  });

  it("dentro de una app: Abrir en el navegador y el correo, sin Google", () => {
    abrir({ modo: "app", formas: { correo } });
    expect(seVe()).toEqual(["linea", "afuera", "solo", "legal"]);
    q('[data-p="solo"]').click();
    escribir(".ent-campo", GMAIL);
    expect(seVe()).toEqual(["campo", "linea", "afuera", "solo"]);
    q(".ent-volver").click();
    expect(paso()).toBe("app");
  });

  it("dentro de una app, en Prueba, la cuenta de prueba sigue a la vista: ahí anda", async () => {
    const prueba = vi.fn(async (): Promise<Salio> => "entro");
    abrir({ modo: "app", enPrueba: true, formas: { correo, prueba } });
    expect(seVe()).toEqual(["linea", "afuera", "solo", "prueba"]);
    q("[data-cuenta-de-prueba]").click();
    await vuelta();
    expect(prueba).toHaveBeenCalledTimes(1);
  });

  it("al renovar: tu personaje, Google y Ahora no, que cierra", () => {
    const cerro = vi.fn();
    abrir({ modo: "renovar", formas: {}, quien: { de: clave("Rosa Poma")!, nombre: "Rosa Poma" }, alCerrar: cerro });
    expect(seVe()).toEqual(["linea", "google", "solo"]);
    expect(q(".ent-placa").textContent).toBe("Rosa");
    q('[data-p="solo"]').click();
    expect(cerro).toHaveBeenCalledWith(false);
  });
});

describe("lo que se guarda de quien entra", () => {
  const casilla = (): HTMLInputElement => q<HTMLInputElement>(".ent-guarda input");

  it("lo dice al lado de los botones y al abrir la ventana, con la casilla de las novedades sin marcar", () => {
    abrir({ guarda: true });
    expect(seVe()).toEqual(["trio", "google", "par", "guarda", "legal"]);
    expect(q("#ent-guarda").textContent).toBe(LO_QUE_SE_LEE[RENGLON_DE_HOY].renglon.es);
    expect(q(".ent-vt").getAttribute("aria-describedby")).toBe("ent-guarda");
    expect(casilla().checked).toBe(false);
    expect(casilla().closest("label")?.textContent).toBe(LO_QUE_SE_LEE[RENGLON_DE_HOY].novedades.es);
    expect(v?.leido()).toEqual({ novedades: false });
    casilla().click();
    expect(v?.leido()).toEqual({ novedades: true });
    // En otro paso ya no se ve, y sigue leído y como quedó.
    irA("correo");
    expect(q(".ent-guarda").hidden).toBe(true);
    expect(q(".ent-vt").hasAttribute("aria-describedby")).toBe(false);
    expect(v?.leido()).toEqual({ novedades: true });
  });

  it("también al renovar, con un cupón, y si se abre directo en el correo", () => {
    for (const o of [{ modo: "renovar", formas: {} }, { cupon: true }, { paso: "correo" }] as const) {
      abrir({ guarda: true, ...o });
      expect(seVe(), JSON.stringify(o)).toContain("guarda");
      expect(v?.leido()).toEqual({ novedades: false });
      v?.cerrar();
    }
  });

  it("al renovar va el renglón sin la casilla: ya contestó al entrar, y desmarcada parecería que no la quiere", () => {
    abrir({ guarda: true, modo: "renovar", formas: {} });
    expect(casilla().closest("label")?.hidden).toBe(true);
    v?.cerrar();
    abrir({ guarda: true });
    expect(casilla().closest("label")?.hidden).toBe(false);
  });

  it("dentro de una app se dice donde se entra, que es en el correo", () => {
    abrir({ guarda: true, modo: "app" });
    expect(seVe()).not.toContain("guarda");
    expect(v?.leido()).toBeNull();
    q('[data-p="solo"]').click();
    expect(paso()).toBe("correo");
    expect(seVe()).toContain("guarda");
    expect(v?.leido()).toEqual({ novedades: false });
    // La ventana ya estaba abierta: lo dice el campo, a donde va el foco, y una sola vez.
    expect(q(".ent-campo").getAttribute("aria-describedby")).toBe("ent-linea ent-guarda");
    expect(q(".ent-vt").hasAttribute("aria-describedby")).toBe(false);
    v?.cerrar();
    abrir({ guarda: true });
    irA("correo");
    expect(q(".ent-campo").getAttribute("aria-describedby")).toBe("ent-linea");
  });

  it("quien termina de entrar con un código sabe qué se leyó, también con la casilla ya fuera de la vista", async () => {
    let leyo: unknown = "nada";
    correo.verificar.mockImplementation((async (_c: string, m: Mandos) => ((leyo = m.leido?.()), "entro")) as never);
    abrir({ guarda: true });
    casilla().click();
    irA("correo");
    escribir(".ent-campo", "beto@example.org");
    tecla();
    await vuelta();
    escribir(".ent-codigo", "123456");
    await vuelta();
    expect(leyo).toEqual({ novedades: true });
  });

  it("a quien pidió novedades y elige una billetera se le dice que por ahí no llegan. A los demás, nada de más", async () => {
    abrir({ guarda: true });
    irA("billetera");
    await vuelta();
    expect(linea()).toBe(tx("firma"));
    q(".ent-volver").click();
    casilla().click();
    irA("billetera");
    await vuelta();
    expect(linea()).toBe(`${tx("firma")} ${tx("sinNovedades")}`);
  });

  it("donde no se guarda nada no se dice, y no cuenta como leído", () => {
    abrir();
    expect(seVe()).not.toContain("guarda");
    expect(v?.leido()).toBeNull();
    v?.cerrar();
    // Directo a las billeteras: ahí no hay nombre ni correo.
    abrir({ guarda: true, paso: "billetera" });
    expect(v?.leido()).toBeNull();
    q(".ent-volver").click();
    expect(v?.leido()).toEqual({ novedades: false });
  });

  it("con el teclado se llega a la casilla sin salir de la ventana", () => {
    abrir({ guarda: true });
    q(".ent-legal a").focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", cancelable: true }));
    expect(q(".ent-vt").contains(document.activeElement)).toBe(true);
    casilla().focus();
    expect(document.activeElement).toBe(casilla());
  });
});

describe("al renovar", () => {
  it("sin un nombre guardado no queda una placa vacía debajo del personaje", () => {
    abrir({ modo: "renovar", formas: {}, quien: { de: clave("Rosa Poma")!, nombre: "" } });
    expect(q(".ent-placa").hidden).toBe(true);
    v?.cerrar();
    abrir({ modo: "renovar", formas: {}, quien: { de: clave("Rosa Poma")!, nombre: "Rosa Poma" } });
    expect(q(".ent-placa").hidden).toBe(false);
  });
});

describe("cerrarla y volver", () => {
  it("la equis, Escape y el fondo la cierran, y el foco vuelve a donde estaba", () => {
    for (const cierra of [() => q(".ent-x").click(), () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))]) {
      abrir();
      cierra();
      expect(document.querySelector(".ent-velo")).toBeNull();
      expect(document.activeElement?.id).toBe("abre");
    }
  });

  it("el foco no se escapa con Tab", () => {
    abrir();
    const tocables = [...document.querySelectorAll<HTMLElement>(".ent-vt button, .ent-vt a")].filter((e) => !e.closest("[hidden]")), ultimo = tocables.at(-1)!;
    ultimo.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", cancelable: true }));
    expect(document.activeElement).toBe(tocables[0]);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, cancelable: true }));
    expect(document.activeElement).toBe(ultimo);
  });

  it("agrandar con los dedos no achica la ventana, y el teclado del iPhone sí", () => {
    const visible = Object.assign(new EventTarget(), { height: 785, scale: 1 });
    vi.stubGlobal("visualViewport", visible);
    abrir();
    const alto = (): string => q(".ent-velo").style.getPropertyValue("--alto-visible");
    Object.assign(visible, { height: 392.5, scale: 2 }).dispatchEvent(new Event("resize"));
    expect(alto()).toBe("785px");
    Object.assign(visible, { height: 452, scale: 1 }).dispatchEvent(new Event("resize"));
    expect(alto()).toBe("452px");
  });

  it("con el cartel de la billetera encima, el teclado es del cartel", () => {
    abrir();
    const cartel = document.createElement("dialog"), b = document.createElement("button");
    cartel.setAttribute("open", "");
    cartel.append(b);
    document.body.append(cartel);
    b.focus();
    for (const key of ["Tab", "Escape"]) {
      const e = new KeyboardEvent("keydown", { key, cancelable: true });
      document.dispatchEvent(e);
      expect(e.defaultPrevented, key).toBe(false);
    }
    expect(paso()).toBe("entrar");
    expect(document.activeElement).toBe(b);
  });

  it("Volver lleva al paso de antes, y el correo escrito queda", async () => {
    abrir();
    irA("correo");
    escribir(".ent-campo", "ana@example.org");
    tecla();
    await vuelta();
    expect(paso()).toBe("codigo");
    q(".ent-volver").click();
    expect(paso()).toBe("correo");
    expect(q<HTMLInputElement>(".ent-campo").value).toBe("ana@example.org");
    q(".ent-volver").click();
    expect(paso()).toBe("entrar");
  });

  it("no cambia de lugar el botón de Google, que se volvería a cargar", () => {
    abrir();
    const suyo = q(".ent-goo-lugar").firstElementChild;
    irA("correo");
    escribir(".ent-campo", GMAIL);
    expect(seVe()).toContain("google");
    expect(q(".ent-goo-lugar").firstElementChild).toBe(suyo);
    expect(google.montar).toHaveBeenCalledTimes(1);
  });
});

describe("mientras entra", () => {
  it("dice Entrando, y a los ocho segundos que tarda, con Cancelar", async () => {
    const cancelar = vi.fn();
    abrir().entrando(cancelar);
    expect(seVe()).toEqual(["espera"]);
    expect(q(".ent-espera").textContent).toBe(tx("entrando"));
    await vi.advanceTimersByTimeAsync(TARDA_MS);
    expect(q(".ent-espera").textContent).toBe(tx("tarda"));
    expect(document.activeElement).toBe(q('[data-p="cancelar"]'));
    q('[data-p="cancelar"]').click();
    expect(cancelar).toHaveBeenCalledTimes(1);
    expect(paso()).toBe("entrar");
  });

  it("cerrarla mientras termina de entrar lo cancela, igual que Cancelar. Si se cierra porque entró, no", () => {
    const cancelar = vi.fn();
    abrir().entrando(cancelar);
    q(".ent-x").click();
    expect(cancelar).toHaveBeenCalledTimes(1);
    abrir().entrando(cancelar);
    v?.cerrar(true);
    // Ya de vuelta en el principio no queda nada que cancelar.
    abrir().entrando(cancelar);
    v?.volver();
    q(".ent-x").click();
    expect(cancelar).toHaveBeenCalledTimes(1);
  });

  it("si lo de Google tarda, un lector de pantalla lo oye en una región que ya estaba vacía. Si llega enseguida, no", async () => {
    const dice = (): string | null => q('.ent-dice[role="status"]').textContent;
    abrir().esperandoGoogle(true);
    expect(dice()).toBe("");
    expect(q(".ent-goo").getAttribute("aria-busy")).toBe("true");
    await vi.advanceTimersByTimeAsync(DICE_QUE_CARGA_MS);
    expect(dice()).toBe(tx("cargando"));
    v?.esperandoGoogle(false);
    expect([dice(), q(".ent-goo").getAttribute("aria-busy")]).toEqual(["", "false"]);
    v?.esperandoGoogle(true);
    v?.esperandoGoogle(false);
    await vi.advanceTimersByTimeAsync(DICE_QUE_CARGA_MS);
    expect(dice()).toBe("");
  });

  it("si no se puede cancelar, no hay un botón que no hace nada", async () => {
    abrir({ google: undefined, formas: { google: () => nunca } } as unknown as Partial<OpcionesDeLaEntrada>);
    q(".login-google").click();
    await vi.advanceTimersByTimeAsync(TARDA_MS);
    expect(seVe()).toEqual(["espera"]);
  });

  it("quien cerró la ventana de Google vuelve a donde estaba, sin que se le diga que no se abrió", async () => {
    abrir({ google: undefined, formas: { google: async () => "cancelo" } } as unknown as Partial<OpcionesDeLaEntrada>);
    q(".login-google").click();
    await vuelta();
    expect(seVe()).toEqual(["trio", "google", "legal"]);
  });

  it("con la ventana de Google bloqueada se dice qué hacer, y a un correo de Google también se le manda el código", async () => {
    abrir({ google: undefined, formas: { correo, google: async () => ({ dice: "Permití las ventanas.", googleBloqueado: true }) } } as unknown as Partial<OpcionesDeLaEntrada>);
    irA("correo");
    escribir(".ent-campo", GMAIL);
    expect(seVe()).toEqual(["campo", "linea", "google", "solo"]);
    q(".login-google").click();
    await vuelta();
    expect([paso(), linea()]).toEqual(["fallo", "Permití las ventanas."]);
    irA("correo");
    expect(q<HTMLInputElement>(".ent-campo").value).toBe(GMAIL);
    expect(seVe()).toEqual(["campo", "linea", "tecla"]);
    tecla();
    await vuelta();
    expect(correo.mandar).toHaveBeenCalledTimes(1);
  });

  it("si no se pudo, Probar de nuevo, Correo y Billetera", async () => {
    const probar = vi.fn();
    abrir().fallo(probar);
    expect(seVe()).toEqual(["linea", "tecla", "par"]);
    tecla();
    expect(probar).toHaveBeenCalledTimes(1);
    expect(paso()).toBe("entrar");
  });

  it("una falla de Google no saca a quien está escribiendo su correo: se dice al volver", () => {
    abrir();
    irA("correo");
    v?.fallo(() => undefined);
    expect(paso()).toBe("correo");
    q(".ent-volver").click();
    expect(paso()).toBe("fallo");
  });

  it("una falla de Google que llega mientras se comprueba el código no lo tapa: la persona ve qué pasó con el suyo", async () => {
    let contesta: (r: Salio) => void = () => undefined;
    correo.verificar.mockReturnValue(new Promise<Salio>((r) => (contesta = r)));
    abrir();
    irA("correo");
    escribir(".ent-campo", "ana@example.org");
    tecla();
    await vuelta();
    escribir(".ent-codigo", "482913");
    await vuelta();
    expect(paso()).toBe("entrando");
    v?.fallo(() => undefined);
    expect(paso()).toBe("entrando");
    contesta("codigo-mal");
    await vuelta();
    expect(paso()).toBe("codigo");
    expect(linea()).toBe(tx("codigoMal"));
    // La de Google se dice recién al volver al principio.
    q(".ent-volver").click();
    q(".ent-volver").click();
    expect(paso()).toBe("fallo");
  });

  it("una falla de Google mientras se lo espera a él se dice en el acto", () => {
    abrir();
    v?.entrando();
    v?.fallo(() => undefined);
    expect(paso()).toBe("fallo");
  });

  it("si Google falló y su lugar quedó vacío, al volver al principio se arma otra vez, una sola vez", async () => {
    abrir();
    v?.esperandoGoogle(true);
    v?.fallo(() => undefined);
    // Ya no espera nada.
    expect(q(".ent-vt").dataset.google).toBeUndefined();
    irA("correo");
    expect(google.reintentar).not.toHaveBeenCalled();
    q(".ent-volver").click();
    await vuelta();
    expect(paso()).toBe("entrar");
    expect(google.reintentar).toHaveBeenCalledTimes(1);
    irA("correo");
    q(".ent-volver").click();
    await vuelta();
    expect(google.reintentar).toHaveBeenCalledTimes(1);
  });

  it("Probar de nuevo lo pide una sola vez", async () => {
    const probar = vi.fn();
    abrir().fallo(probar);
    tecla();
    await vuelta();
    expect(probar).toHaveBeenCalledTimes(1);
    expect(google.reintentar).not.toHaveBeenCalled();
  });

  it("lo que falló sin internet no se cuenta cuando vuelve: la entrada queda en el principio, con Google en camino", async () => {
    const red = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    abrir();
    v?.fallo(() => undefined);
    expect(paso()).toBe("sinred");
    red.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    await vuelta();
    expect(paso()).toBe("entrar");
    expect(google.reintentar).toHaveBeenCalledTimes(1);
  });

  it("lo que aparece ya escrito también se dice en la región que está siempre: Entrando y los avisos de Google", () => {
    const dice = (): string | null => q('.ent-dice[role="status"]').textContent;
    abrir().entrando();
    expect(dice()).toBe(tx("entrando"));
    v?.volver();
    expect(dice()).toBe("");
    v?.nota("noAbre");
    expect(dice()).toBe(tx("noAbre"));
    v?.nota(null);
    expect(dice()).toBe("");
    v?.nota("noSalio");
    expect(dice()).toBe(tx("noSalio"));
  });

  it("sin internet se dice, y al volver la entrada vuelve sola", () => {
    const red = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    abrir();
    expect(paso()).toBe("sinred");
    expect(seVe()).toEqual(["linea", "tecla"]);
    red.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    expect(paso()).toBe("entrar");
  });
});

describe("el correo", () => {
  it("un correo de Google no pide un código por su cuenta, con mayúsculas y espacios tampoco", async () => {
    abrir();
    irA("correo");
    for (const x of [GMAIL, ` ${GMAIL.toUpperCase()} `, ["ana", "GoogleMail.com"].join("@")]) {
      escribir(".ent-campo", x);
      expect(seVe(), x).toEqual(["campo", "linea", "google", "solo"]);
      expect(linea()).toBe(tx("esGmail"));
      q(".ent-campo").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      tecla();
      await vuelta();
    }
    expect(correo.mandar).not.toHaveBeenCalled();
    escribir(".ent-campo", "ana@example.org");
    expect(seVe()).toEqual(["campo", "linea", "tecla"]);
  });

  it("quien vuelve a una cuenta que ya tenía pide su código también con un correo de Google", async () => {
    abrir({ paso: "correo", formas: { correo: { ...correo, tambienGoogle: true } } });
    escribir(".ent-campo", GMAIL);
    expect(seVe()).toEqual(["campo", "linea", "tecla", "legal"]);
    tecla();
    await vuelta();
    expect(correo.mandar).toHaveBeenCalledWith(GMAIL, expect.anything());
    expect(paso()).toBe("codigo");
  });

  it("quien ya entraba con un código lo dice y lo recibe, aunque este navegador no lo sepa. Con otro correo se vuelve a empezar", async () => {
    abrir();
    irA("correo");
    escribir(".ent-campo", GMAIL);
    const ya = q('[data-p="solo"]');
    expect(ya.textContent).toBe(tx("yaConCodigo"));
    ya.click();
    await vuelta();
    expect(correo.mandar).toHaveBeenCalledWith(GMAIL, expect.anything());
    expect(paso()).toBe("codigo");
    q(".ent-volver").click();
    expect(seVe()).toEqual(["campo", "linea", "tecla"]);
    escribir(".ent-campo", ["beto", "gmail.com"].join("@"));
    expect(seVe()).toEqual(["campo", "linea", "google", "solo"]);
  });

  it("dentro de una app también: ahí el código anda y Google no", async () => {
    abrir({ modo: "app", formas: { correo } });
    q('[data-p="solo"]').click();
    escribir(".ent-campo", GMAIL);
    q('[data-p="solo"]').click();
    await vuelta();
    expect(paso()).toBe("codigo");
  });

  it("la línea no se escribe de nuevo con cada letra: un lector de pantalla la repetiría encima de lo que se escribe", () => {
    abrir();
    irA("correo");
    const mira = new MutationObserver(() => undefined);
    mira.observe(q("#ent-linea"), { childList: true, characterData: true, subtree: true });
    for (const t of ["a", "an", "ana", "ana@example.org"]) escribir(".ent-campo", t);
    expect(mira.takeRecords()).toHaveLength(0);
    // Cuando cambia lo que hay que hacer, sí. Y una sola vez.
    escribir(".ent-campo", GMAIL);
    expect(linea()).toBe(tx("esGmail"));
    expect(mira.takeRecords().length).toBeGreaterThan(0);
    escribir(".ent-campo", ` ${GMAIL}`);
    expect(mira.takeRecords()).toHaveLength(0);
    mira.disconnect();
  });

  it("a un correo al que le falta algo se le dice, con el foco en el campo", () => {
    abrir();
    irA("correo");
    expect(document.activeElement).toBe(q(".ent-campo"));
    escribir(".ent-campo", "ana@");
    tecla();
    expect(linea()).toBe(tx("correoMal"));
    expect(document.activeElement).toBe(q(".ent-campo"));
    expect(correo.mandar).not.toHaveBeenCalled();
  });

  const conCodigo = async (): Promise<void> => {
    abrir();
    irA("correo");
    escribir(".ent-campo", "ana@example.org");
    tecla();
    await vuelta();
  };

  it("dos toques mandan un solo código", async () => {
    abrir();
    irA("correo");
    escribir(".ent-campo", "ana@example.org");
    tecla();
    tecla();
    await vuelta();
    expect(correo.mandar).toHaveBeenCalledTimes(1);
  });

  it("un código pegado con espacios se limpia y entra solo", async () => {
    correo.verificar.mockResolvedValue("entro");
    await conCodigo();
    expect(linea()).toContain("ana@example.org");
    expect(document.activeElement).toBe(q(".ent-codigo"));
    escribir(".ent-codigo", " 482 913 ");
    await vuelta();
    expect(correo.verificar).toHaveBeenCalledWith("482913", expect.anything());
    expect(document.querySelector(".ent-velo")).toBeNull();
  });

  it("uno equivocado se marca y se escribe de nuevo, y al quinto se pide otro", async () => {
    await conCodigo();
    for (let i = 1; i <= 5; i++) {
      escribir(".ent-codigo", `48291${i}`);
      await vuelta();
      if (i < 5) {
        expect(linea()).toBe(tx("codigoMal"));
        expect(q(".ent-numeros").classList.contains("ent-mal")).toBe(true);
        escribir(".ent-codigo", "4");
        expect(q(".ent-numeros").classList.contains("ent-mal")).toBe(false);
      }
    }
    expect(linea()).toBe(tx("codigoMuchos"));
    expect(q(".ent-dice").textContent).toBe(tx("codigoMuchos"));
    const otro = q('[data-p="dos"] button');
    expect(document.activeElement).toBe(otro);
    otro.click();
    await vuelta();
    expect(linea()).toBe(tx("codigoOtro"));
    expect(correo.mandar).toHaveBeenCalledTimes(2);
  });

  it("uno vencido lleva a pedir otro", async () => {
    correo.verificar.mockResolvedValue("codigo-vencido");
    await conCodigo();
    escribir(".ent-codigo", "482913");
    await vuelta();
    expect(linea()).toBe(tx("codigoVencido"));
    // El foco va a Mandar otro, que no nombra la línea: el motivo lo dice la región que está siempre.
    expect(q(".ent-dice").textContent).toBe(tx("codigoVencido"));
    expect(q('[data-p="dos"] button').classList.contains("ent-fuerte")).toBe(true);
  });

  it("otra falla la cuenta quien lo intentó, y lo que llega tarde no se le suma a otra cosa", async () => {
    let sigue: () => boolean = () => false;
    correo.mandar.mockResolvedValue({ dice: "Sin conexión.", sumar: (_l: HTMLElement, s: () => boolean) => void (sigue = s) } as Salio);
    await conCodigo();
    expect(paso()).toBe("correo");
    expect(linea()).toBe("Sin conexión.");
    expect(sigue()).toBe(true);
    escribir(".ent-campo", "beto@example.org");
    expect(sigue()).toBe(false);
  });
});

describe("la billetera", () => {
  const verla = async (f: FormasDeEntrar): Promise<void> => {
    abrir({ formas: f });
    irA("billetera");
    await vuelta();
  };

  it("la que está se abre, y mientras tanto dice qué hacer", async () => {
    await verla({ billeteras: varial() });
    expect(linea()).toBe(tx("firma"));
    q("[data-billetera]").click();
    expect(titulo()).toBe(tx("tAcepta").replace("{b}", "Varial"));
    expect(seVe()).toEqual(["linea", "dos"]);
  });

  it("abierta directo en las billeteras, dice para qué se entra y qué pasa con la otra cuenta", async () => {
    abrir({ paso: "billetera", motivo: "Entrá para sellar tu lista", detalle: "Tu saldo sigue en la cuenta que dejás." });
    await vuelta();
    expect(paso()).toBe("billetera");
    expect(linea()).toBe("Tu saldo sigue en la cuenta que dejás.");
    expect(seVe()).toEqual(["linea", "billeteras", "legal"]);
  });

  it("quien abre directo en un paso ve los términos ahí, porque no pasó por el primero. En Prueba no hay nada que aceptar", async () => {
    for (const cual of ["billetera", "correo"] as const) {
      abrir({ paso: cual });
      await vuelta();
      expect(paso()).toBe(cual);
      expect(seVe(), cual).toContain("legal");
      v?.cerrar();
      abrir({ paso: cual, enPrueba: true });
      await vuelta();
      expect(seVe(), cual).not.toContain("legal");
      v?.cerrar();
      // Desde el primer paso ya los vio.
      abrir();
      irA(cual);
      await vuelta();
      expect(seVe(), cual).not.toContain("legal");
      v?.cerrar();
    }
  });

  it("si no aceptó lo dice con Probar, y si no contesta en un minuto también", async () => {
    await verla({ billeteras: varial(Promise.resolve<Salio>("no-acepto")) });
    q("[data-billetera]").click();
    await vuelta();
    expect(q(".ent-aviso span").textContent).toBe(tx("no").replace("{b}", "Varial"));
    // El foco va al botón, y el botón lleva el texto: quien no ve la pantalla oye qué pasó y qué hacer.
    const probar = q(".ent-aviso button");
    expect(document.activeElement).toBe(probar);
    expect(document.getElementById(probar.getAttribute("aria-describedby") ?? "")?.textContent).toBe(tx("no").replace("{b}", "Varial"));
    v?.cerrar();
    await verla({ billeteras: varial() });
    q("[data-billetera]").click();
    await vi.advanceTimersByTimeAsync(CALLA_MS);
    expect(q(".ent-aviso span").textContent).toBe(tx("calla").replace("{b}", "Varial"));
    q(".ent-aviso button").click();
    expect(paso()).toBe("acepta");
  });

  it("las de este aparato primero y en grande, y las demás abajo", async () => {
    const una = (nombre: string, lista: boolean): BilleteraDeLaEntrada => ({ nombre, logo: "/x.webp", lista, instalar: "https://example.org/", entrar: () => nunca });
    const grupos = (): (string | null)[][] => [...document.querySelectorAll(".ent-bs")].map((g) => [g.className, ...[...g.querySelectorAll("button")].map((b) => b.textContent)]);
    await verla({ billeteras: async () => [una("Albedo", true), una("Varial", true), una("Rabet", false), una("OneKey", false), una("xBull", false)] });
    expect([...document.querySelectorAll(".ent-grupo")].map((g) => g.textContent)).toEqual([tx("aca"), tx("lasDemas")]);
    expect(grupos()).toEqual([["ent-bs ent-bs-2", "Albedo", "Varial"], ["ent-bs ent-bs-4", "Rabet", "OneKey", "xBull"]]);
    v?.cerrar();
    // Sin ninguna lista no hay grupos que nombrar.
    await verla({ billeteras: varial(nunca, false) });
    expect(document.querySelector(".ent-grupo")).toBeNull();
    expect(grupos()).toEqual([["ent-bs ent-bs-2", "Varial"]]);
  });

  it("arrepentirse la suelta, por Cancelar, por volver y por la equis, y entrar no", async () => {
    const cancelar = vi.fn(), una = (entra: Promise<Salio>): FormasDeEntrar => ({ billeteras: async () => [{ nombre: "Albedo", logo: "/x.webp", lista: true, instalar: "", entrar: () => entra, cancelar }] });
    for (const [i, sale] of ['[data-p="dos"] button + button', ".ent-volver", ".ent-x"].entries()) {
      await verla(una(nunca));
      q("[data-billetera]").click();
      q(sale).click();
      expect(cancelar, sale).toHaveBeenCalledTimes(i + 1);
      v?.cerrar();
    }
    await verla(una(Promise.resolve<Salio>("entro")));
    q("[data-billetera]").click();
    await vuelta();
    expect(document.querySelector(".ent-velo")).toBeNull();
    expect(cancelar).toHaveBeenCalledTimes(3);
  });

  it("con su ventana abierta la espera, aunque pase el minuto: puede estar creando su cuenta", async () => {
    let sigue = true;
    await verla({ billeteras: async () => [{ nombre: "Albedo", logo: "/x.webp", lista: true, instalar: "", entrar: () => nunca, sigueAbierta: () => sigue }] });
    q("[data-billetera]").click();
    await vi.advanceTimersByTimeAsync(CALLA_MS * 3);
    expect(paso()).toBe("acepta");
    sigue = false;
    await vi.advanceTimersByTimeAsync(CALLA_MS);
    expect(q(".ent-aviso span").textContent).toBe(tx("calla").replace("{b}", "Albedo"));
  });

  it("cuando ya aceptó y falta terminar de entrar, no queda Cancelar ni Abrir otra vez: no cancelaban nada", async () => {
    let termina: (r: Salio) => void = () => undefined;
    const cancelar = vi.fn();
    const una: FormasDeEntrar = { billeteras: async () => [{ nombre: "Albedo", logo: "/x.webp", lista: true, instalar: "", cancelar, entrar: (m) => (setTimeout(() => m.acepto?.(), 10), new Promise((r) => (termina = r))) }] };
    await verla(una);
    q("[data-billetera]").click();
    expect(paso()).toBe("acepta");
    await vi.advanceTimersByTimeAsync(10);
    expect(paso()).toBe("entrando");
    // Ni queda pidiendo que acepte.
    expect(titulo()).toBe(tx("tEntrar"));
    await vi.advanceTimersByTimeAsync(TARDA_MS);
    expect(seVe()).toEqual(["espera"]);
    expect(cancelar).not.toHaveBeenCalled();
    // Lo que pase al terminar se cuenta igual.
    termina({ dice: "No se pudo." });
    await vuelta();
    expect(paso()).toBe("fallo");
    expect(linea()).toBe("No se pudo.");
  });

  it("en una compu que se toca con el dedo, Varial sigue teniendo su puerta", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("screen", { width: 1280, height: 800 });
    await verla({ billeteras: varial() });
    expect(q(".ent-grupo").textContent).toBe(tx("aca"));
  });

  it("en un aparato donde no anda ninguna, su botón no está", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    abrir();
    expect(q('[data-ir="billetera"]').hidden).toBe(true);
  });

  it("la que falta dice cómo instalarla, con su enlace", async () => {
    await verla({ billeteras: varial(nunca, false) });
    q("[data-billetera]").click();
    expect(paso()).toBe("billetera");
    expect(q<HTMLAnchorElement>(".ent-aviso a").href).toBe("https://example.org/");
    expect(document.activeElement).toBe(q(".ent-aviso a"));
  });

  it("después de ir a instalarla, el botón sigue: Ya la instalé cierra y abre de nuevo la página, que recién ahí la ve", async () => {
    const yaInstale = vi.fn();
    await verla({ billeteras: varial(nunca, false), yaInstale });
    q("[data-billetera]").click();
    const enlace = q(".ent-aviso a");
    enlace.addEventListener("click", (e) => e.preventDefault());
    enlace.click();
    await vuelta();
    const sigue = q(".ent-aviso button");
    expect([q(".ent-aviso span").textContent, sigue.textContent]).toEqual([tx("alVolver"), tx("yaInstale")]);
    expect(document.activeElement).toBe(sigue);
    sigue.click();
    expect(document.querySelector(".ent-velo")).toBeNull();
    expect(yaInstale).toHaveBeenCalledTimes(1);
  });
});

describe("al comprobar el código", () => {
  it("cerrar la ventana o Cancelar lo cancelan, y quien entra sabe que la ventana ya no está", async () => {
    const cancelar = vi.fn(), abierta: boolean[] = [];
    let sigue: () => boolean = () => false;
    const llegar = async (): Promise<void> => {
      abrir({ formas: { correo: { ...correo, verificar: (_c, m) => (m.sePuedeCancelar(cancelar), (sigue = m.sigue), nunca) } } });
      irA("correo");
      escribir(".ent-campo", "ana@example.org");
      tecla();
      await vuelta();
      escribir(".ent-codigo", "123456");
      await vuelta();
      expect(paso()).toBe("entrando");
      abierta.push(sigue());
    };
    await llegar();
    q(".ent-x").click();
    abierta.push(sigue());
    expect(cancelar).toHaveBeenCalledTimes(1);
    await llegar();
    await vi.advanceTimersByTimeAsync(TARDA_MS);
    q('[data-p="cancelar"]').click();
    expect(cancelar).toHaveBeenCalledTimes(2);
    expect(paso()).toBe("entrar");
    expect(abierta).toEqual([true, false, true]);
  });
});
