// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PUESTITO, PUESTITO_DE_PAGINA } from "./dibujo";

/** La marca baja solo si hace falta: quien hace un sorteo común no baja nada, y a quien tiene la suya le llega sola, aunque falle la red. */
const h = vi.hoisted(() => ({ iniciadas: 0, cuadros: 0, falla: false, cuenta: null as string | null }));
vi.mock("../campana/en-curso", () => ({ cuentaConectada: () => h.cuenta }));
vi.mock("./cuadro", () => ({ ponerElCuadro: () => void h.cuadros++ }));
vi.mock("./en-la-herramienta", () => ({
  iniciarMarcaEnLaHerramienta: () => {
    if (h.falla) throw new Error("sin red");
    h.iniciadas++;
  },
}));

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
let P: typeof import("./puesta"), T: typeof import("./traer");
// Cada prueba trae el módulo de nuevo: lo que oía la página en la anterior se saca.
const oyen: [EventTarget, string, EventListener][] = [];
for (const quien of [document, window]) {
  const agregar = quien.addEventListener.bind(quien) as (que: string, fn: EventListener, o?: unknown) => void;
  quien.addEventListener = ((que: string, fn: EventListener, o?: unknown) => {
    if (/^(?:tinkazo:cuenta|storage|online|drop|dragover|visibilitychange|tinkazo:detalles)$/.test(que)) oyen.push([quien, que, fn]);
    agregar(que, fn, o);
  }) as typeof quien.addEventListener;
}
const quieto = async (): Promise<void> => {
  await vi.dynamicImportSettled();
  await new Promise((r) => setTimeout(r, 5));
};

beforeEach(async () => {
  for (const [quien, que, fn] of oyen.splice(0)) quien.removeEventListener(que, fn);
  vi.resetModules();
  localStorage.clear();
  history.replaceState(null, "", "/");
  Object.assign(h, { cuenta: null, iniciadas: 0, cuadros: 0, falla: false });
  P = await import("./puesta");
  T = await import("./traer");
});

describe("la marca, solo cuando hay una", () => {
  it("sin marca, sin logo y sin cuenta no baja, y el logo no se ofrece", async () => {
    T.iniciarLaMarcaSiHay();
    await quieto();
    expect([h.iniciadas, h.cuadros]).toEqual([0, 0]);
    expect(P.conLogoALaMano()).toBe(false);
    expect(P.logoSobreLoOscuro("x", { t: "image/png", b: PNG })?.b).toBe(PNG);
  });

  it("con una marca guardada, o con un logo puesto de antes, baja al abrir, y avisa a quien la mira", async () => {
    localStorage.setItem(P.CLAVE_DE_LA_MARCA, "{}");
    const oir = vi.fn();
    P.alCambiarLaMarca(oir);
    T.iniciarLaMarcaSiHay();
    await quieto();
    expect([h.iniciadas, oir.mock.calls.length]).toEqual([1, 1]);
    vi.resetModules();
    localStorage.clear();
    const { guardarLogo } = await import("../logo-guardado"), { validarLogo } = await import("../logo");
    guardarLogo(validarLogo({ t: "image/png", b: PNG })!);
    (await import("./traer")).iniciarLaMarcaSiHay();
    await quieto();
    expect(h.iniciadas).toBe(2);
  });

  it("si la página se recargó con el editor del logo abierto, su paso del historial se gasta. Los demás no se tocan", async () => {
    const atras = vi.spyOn(history, "back");
    history.replaceState({ momento: "mesa" }, "");
    T.iniciarLaMarcaSiHay();
    expect(atras).not.toHaveBeenCalled();
    history.pushState({ momento: "mesa", editorDelLogo: true }, "");
    T.iniciarLaMarcaSiHay();
    await vi.waitFor(() => expect(history.state).toEqual({ momento: "mesa" }));
    expect(atras).toHaveBeenCalledTimes(1);
    atras.mockRestore();
  });

  it("al abrir se olvidan los logos borrados que ya ningún sorteo usa, aunque no haya marca", async () => {
    const G = await import("../logo-guardado"), { validarLogo } = await import("../logo");
    G.guardarLogo(validarLogo({ t: "image/png", b: PNG })!);
    const huella = G.logoActual()!.huella, crudo = JSON.parse(localStorage.getItem("tinkazo.logos")!);
    crudo.actual = null;
    crudo.m[huella].o = 1;
    localStorage.setItem("tinkazo.logos", JSON.stringify(crudo));
    vi.resetModules();
    (await import("./traer")).iniciarLaMarcaSiHay();
    expect(localStorage.getItem("tinkazo.logos") ?? "").not.toContain(huella);
  });

  it("un archivo soltado donde nadie lo toma no se lleva la página, aunque no haya marca", () => {
    T.iniciarLaMarcaSiHay();
    const e = Object.assign(new Event("drop", { bubbles: true, cancelable: true }), { dataTransfer: { types: ["Files"], files: [] } });
    expect(document.body.dispatchEvent(e)).toBe(false);
  });

  it("al entrar una cuenta baja una sola vez: de quién es la marca se anota ahí, y Tu cuenta lleva su puerta", async () => {
    T.iniciarLaMarcaSiHay();
    // La página avisa también al abrirse sin cuenta.
    document.dispatchEvent(new CustomEvent("tinkazo:cuenta"));
    await quieto();
    expect(h.iniciadas).toBe(0);
    h.cuenta = "GANA";
    for (let i = 0; i < 3; i++) document.dispatchEvent(new CustomEvent("tinkazo:cuenta"));
    await quieto();
    expect(h.iniciadas).toBe(1);
  });

  it("si no pudo bajar, se intenta otra vez al volver la conexión", async () => {
    localStorage.setItem(P.CLAVE_DE_LA_MARCA, "{}");
    h.falla = true;
    T.iniciarLaMarcaSiHay();
    await quieto();
    h.falla = false;
    dispatchEvent(new Event("online"));
    await quieto();
    expect(h.iniciadas).toBe(1);
  });

  const conLogo = async (romperlo = false): Promise<void> => {
    const G = await import("../logo-guardado"), { validarLogo } = await import("../logo");
    G.guardarLogo(validarLogo({ t: "image/png", b: PNG })!);
    if (romperlo) localStorage.setItem("tinkazo.logos", JSON.stringify({ ...JSON.parse(localStorage.getItem("tinkazo.logos")!), m: {} }));
    vi.resetModules();
    P = await import("./puesta");
    T = await import("./traer");
  };

  it.each(["al volver a la página", "al abrir Detalles", "al abrir Detalles en la pantalla del mundo"])("si Tu marca no baja, el logo que se va a sellar se ve igual, y %s se intenta otra vez", async (cual) => {
    await conLogo();
    document.body.innerHTML = '<details id="mas-opciones"><summary>Detalles</summary></details>';
    h.falla = true;
    T.iniciarLaMarcaSiHay();
    // Mientras baja no se muestra nada: casi siempre baja.
    expect(P.conLogoALaMano()).toBe(false);
    await quieto();
    expect([h.iniciadas, h.cuadros, P.conLogoALaMano()]).toEqual([0, 1, true]);
    h.falla = false;
    if (cual === "al abrir Detalles") document.getElementById("mas-opciones")!.dispatchEvent(new Event("toggle"));
    else document.dispatchEvent(new Event(cual === "al volver a la página" ? "visibilitychange" : P.SE_ABRIO_DETALLES));
    await quieto();
    // Ya bajó: el logo es de una marca, y manda ella.
    expect([h.iniciadas, P.conLogoALaMano()]).toEqual([1, false]);
  });

  it.each(["se vuelve a la página en plena espera", "ya estaba bajando al tocar Sellar"])("si %s, la marca se pone recién cuando termina el momento del sorteo", async (cual) => {
    const { marcarTocoSellar } = await import("../ui/logo-a-tiempo");
    localStorage.setItem(P.CLAVE_DE_LA_MARCA, "{}");
    h.falla = cual.startsWith("se vuelve");
    T.iniciarLaMarcaSiHay();
    if (h.falla) await quieto();
    h.falla = false;
    marcarTocoSellar(true);
    document.dispatchEvent(new Event("visibilitychange"));
    await quieto();
    expect(h.iniciadas).toBe(0);
    // El toque terminó, y el show sigue en la pantalla.
    document.body.setAttribute("data-show", "1");
    marcarTocoSellar(false);
    await quieto();
    expect(h.iniciadas).toBe(0);
    document.body.removeAttribute("data-show");
    await quieto();
    expect(h.iniciadas).toBe(1);
  });

  it("si el navegador perdió el logo que estaba puesto, el cuadro baja y lo dice, aunque no haya una marca", async () => {
    await conLogo(true);
    T.iniciarLaMarcaSiHay();
    await quieto();
    expect([h.iniciadas, h.cuadros, P.conLogoALaMano()]).toEqual([1, 1, true]);
  });

  it("el cuadro del logo baja una vez, recién con la marca puesta", async () => {
    let puesta = false;
    P.conectarLaMarca({ puesta: () => puesta, sobreLoOscuro: (_h, l) => l });
    T.iniciarLaMarcaSiHay();
    P.avisarDeLaMarca();
    await quieto();
    expect(h.cuadros).toBe(0);
    puesta = true;
    P.avisarDeLaMarca();
    P.avisarDeLaMarca();
    await quieto();
    expect(h.cuadros).toBe(1);
    // Mientras tanto está escondido en la página: nadie lo ve aparecer y desaparecer.
    const cuadro = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html").getElementById("logo-poner");
    expect(cuadro?.hidden).toBe(true);
  });

  describe("si la ventana de Para empresas no baja", () => {
    let abierta = true, falla = (): void => undefined;
    const tocado = vi.fn<(que: string) => void>();
    /** Toca Para empresas en Detalles, con una ventana que falla recién con `falla()`. */
    const tocar = async (logoALaVista: boolean): Promise<{ enlace: HTMLElement; sale: Promise<unknown> }> => {
      document.body.innerHTML = '<div><a id="mundo-empresas">Para empresas</a></div><button id="logo-poner"></button>';
      abierta = true;
      tocado.mockClear();
      const enlace = document.getElementById("mundo-empresas")!, suyo = document.getElementById("logo-poner")!;
      suyo.hidden = !logoALaVista;
      enlace.addEventListener("click", () => tocado("la página de las empresas"));
      suyo.addEventListener("click", () => tocado("el logo"));
      const baja = new Promise<never>((_, no) => (falla = () => no(new TypeError("sin red"))));
      const sale = T.traerElLogo(enlace, () => baja, { abierta: () => abierta, cerrar: async () => void (abierta = false) });
      await quieto();
      return { enlace, sale };
    };

    it.each([[true, "el logo"], [false, "la página de las empresas"]] as const)("con Detalles a la vista el toque sigue (con el logo: %s), y mientras baja se ve que está en eso", async (conLogo, donde) => {
      const { enlace, sale } = await tocar(conLogo);
      expect(enlace.getAttribute("aria-busy")).toBe("true");
      falla();
      expect(await sale).toBeNull();
      expect(tocado.mock.calls).toEqual([[donde]]);
      expect(enlace.hasAttribute("aria-busy")).toBe(false);
    });

    it.each([true, false])("con Detalles ya cerrada no abre nada ni saca a nadie de la herramienta (con el logo: %s)", async (conLogo) => {
      const { sale } = await tocar(conLogo);
      abierta = false;
      falla();
      expect(await sale).toBeNull();
      expect(tocado).not.toHaveBeenCalled();
    });

    it.each([true, false])("si mientras tanto empezó el sorteo, tampoco (con el logo: %s)", async (conLogo) => {
      const { sale } = await tocar(conLogo);
      document.body.setAttribute("data-show", "1");
      try {
        falla();
        expect(await sale).toBeNull();
        expect(tocado).not.toHaveBeenCalled();
      } finally {
        document.body.removeAttribute("data-show");
      }
    });

    it("sin conexión no se va a una página que no abre: lo dice, y el toque siguiente vuelve a probar", async () => {
      const linea = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      try {
        const { enlace, sale } = await tocar(false);
        falla();
        expect(await sale).toBeNull();
        expect(tocado).not.toHaveBeenCalled();
        const avisos = (): (string | undefined)[] => [...document.querySelectorAll<HTMLElement>('[role="alert"]')].map((e) => e.dataset.i);
        expect(avisos()).toEqual(["logoNoAbrio"]);
        expect(await T.traerElLogo(enlace, async () => "la ventana", { abierta: () => true, cerrar: async () => undefined })).toBe("la ventana");
        expect(avisos()).toEqual([]);
      } finally {
        linea.mockRestore();
      }
    });
  });

  it("en la demostración no baja nunca", async () => {
    history.replaceState(null, "", "/?demo=race");
    localStorage.setItem(P.CLAVE_DE_LA_MARCA, "{}");
    h.cuenta = "GANA";
    T.iniciarLaMarcaSiHay();
    document.dispatchEvent(new CustomEvent("tinkazo:cuenta"));
    await quieto();
    expect(h.iniciadas).toBe(0);
  });

  it("la herramienta no la trae de entrada, y lo que baja después no parte lo que la herramienta ya baja junto", () => {
    for (const f of ["src/main.ts", "src/ui/logo-sorteo.ts"]) {
      const pide = [...readFileSync(f, "utf8").matchAll(/^import .*marca-de-empresa\/([\w-]+)"/gm)].map((m) => m[1]);
      expect(pide.filter((x) => x !== "puesta" && x !== "traer"), f).toEqual([]);
    }
    expect(readFileSync("src/main.ts", "utf8")).not.toMatch(/^import .*(?:logo-ficha|logo-soltar)"/m);
    for (const f of ["en-la-herramienta", "activa", "marca", "puesta"]) expect(readFileSync(`src/marca-de-empresa/${f}.ts`, "utf8"), f).not.toMatch(/^import (?!type).*"\.\.\/(?:state|ui\/)/m);
  });
});

describe("el puestito de la cabecera", () => {
  it("el archivo es el mismo dibujo que el de adentro de la página", () => {
    const trazos = (s: string): string[] => [...new DOMParser().parseFromString(s, "text/html").querySelectorAll("path")].map((p) => `${p.getAttribute("fill")} ${p.getAttribute("d")}`);
    const suyo = trazos(readFileSync("public/emblemas/puestito.svg", "utf8"));
    expect(suyo.length).toBeGreaterThan(3);
    expect(suyo).toEqual(trazos(PUESTITO));
    // Va en la cabecera de todas las páginas, y a lo grande en la portada.
    expect(readFileSync("src/sitio/marco.css", "utf8")).toMatch(/\.s-cab \.s-soy \{[^}]*url\(\/emblemas\/puestito\.svg\)/);
    expect(PUESTITO_DE_PAGINA).toContain('src="/emblemas/puestito.svg" alt=""');
  });
});
