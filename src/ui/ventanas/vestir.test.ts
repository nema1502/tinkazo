// @vitest-environment jsdom
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang, t } from "../../i18n";
import { anotarSelloEnCurso, enElMomento } from "../../ingreso/tecla";
import { abrirVentanaDeEntrar } from "../../ingreso/ventana";
import { abrirPantalla } from "../../llave/pantalla";
import { MIRAR_EL_MOMENTO_MS } from "../al-salir-del-momento";
import { abrirDialogo, botonPrincipal } from "../dialogo";
import { alguien } from "./dibujos";
import { cuandoVanLasVentanas, ponerLaCaraDeMisSorteos } from "./enganche";
import { CARA_DE_MIS_SORTEOS } from "./mis-sorteos";
import { SALUDA_MS, SE_VA_MS } from "./saludo";
import { vestirVentanas, type Cuenta } from "./vestir";

const leQuedan = vi.hoisted(() => ({ n: null as number | null }));
vi.mock("../momentos/lo-que-queda", () => ({ sorteosQueQuedan: () => leQuedan.n }));

/**
 * Las ventanas con la cara nueva: se viste lo que ya existe. El dibujo no le cambia a nadie sus palabras, sus botones, su foco ni lo que
 * hace, y sin la bandera las ventanas son las de siempre.
 */
const RAIZ = process.cwd();
const ANA: Cuenta = { address: "tk:x", name: "Ana Pérez" };
let cuenta: Cuenta | null = ANA;
let dejar: (() => void) | null = null;
const vestir = (): void => void (dejar = vestirVentanas({ cuenta: () => cuenta, enElMomento, confiar: () => true }));
/** Los observadores avisan en la vuelta que sigue. */
const vuelta = (): Promise<void> => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
const escena = (de: ParentNode = document): HTMLElement | null => de.querySelector(".vn-escena");
/** Los archivos que bajan con `entradas`, sin contar los que se piden después. */
function loQueBaja(...entradas: string[]): Set<string> {
  const vistos = new Set<string>(), faltan = entradas.map((f) => resolve(RAIZ, f));
  while (faltan.length) {
    const f = faltan.pop() as string;
    if (vistos.has(f)) continue;
    vistos.add(f);
    if (!f.endsWith(".ts")) continue;
    for (const m of readFileSync(f, "utf8").matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gm)) {
      const base = resolve(dirname(f), m[1] as string), r = [base, `${base}.ts`, resolve(base, "index.ts")].find((x) => existsSync(x) && statSync(x).isFile());
      if (r) faltan.push(r);
    }
  }
  return new Set([...vistos].map((f) => relative(RAIZ, f).split("\\").join("/")));
}
/** Las hojas de la cara nueva, puestas en la página. Las reglas por tamaño de pantalla no cuentan acá. */
const conEstilos = (): void => {
  const hoja = document.createElement("style");
  hoja.textContent = ["ventanas.css", "contenido.css"].map((f) => readFileSync(resolve(RAIZ, "src/ui/ventanas", f), "utf8")).join("\n");
  document.body.append(hoja);
};
/** Lo que oye el lector: todo menos lo que va escondido. */
const seOye = (el: Element): string => {
  const copia = el.cloneNode(true) as Element;
  for (const x of copia.querySelectorAll('[aria-hidden="true"], .vn-quedan')) x.remove();
  return copia.textContent ?? "";
};

function ventanaDeEntrar(): ReturnType<typeof abrirDialogo> {
  const d = abrirDialogo({ titulo: "Entrar" });
  d.cuerpo.classList.add("in-ventana");
  d.cuerpo.insertAdjacentHTML("beforeend", '<p class="in-linea">Una línea</p><div class="in-google"><button id="g">Google</button></div><p class="login-terminos">Los términos</p>');
  return d;
}

beforeEach(() => {
  setLang("es");
  cuenta = ANA;
  document.body.innerHTML = '<div id="wallet-box"></div><button id="btn-freeze">Sortear</button><button id="abre">Entrar</button>';
});
afterEach(() => {
  dejar?.();
  dejar = null;
  leQuedan.n = null;
  anotarSelloEnCurso(false);
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("sin la cara nueva", () => {
  it("una ventana no lleva nada de acá", async () => {
    const d = ventanaDeEntrar();
    await vuelta();
    expect(document.body.dataset.ventanas).toBeUndefined();
    expect(document.documentElement.outerHTML).not.toMatch(/\bvn-/);
    d.cerrar();
  });

  it("la página arranca sin bajar nada de esta carpeta, salvo el enganche de Mis sorteos", () => {
    const vistos = loQueBaja("src/main.ts", "src/ui/history.ts");
    const deAca = [...vistos].filter((f) => f.startsWith("src/ui/ventanas/"));
    expect(vistos.size).toBeGreaterThan(50);
    expect(deAca).toEqual(["src/ui/ventanas/enganche.ts"]);
    // El momento del sorteo lo dice la página, con la lista sellada y con el ingreso propio detrás de su bandera.
    expect(readFileSync(resolve(RAIZ, "src/main.ts"), "utf8")).toMatch(/enPlenoSorteo = \(\): boolean => app\.frozen !== null \|\| \(\(import\.meta\.env\.VITE_INGRESO_PROPIO [^\n]*&& enElMomento\(\)\);/);
    expect(readFileSync(resolve(RAIZ, "src/main.ts"), "utf8")).toMatch(/if \(conMundo \|\| document\.querySelector\("\.s-portada"\)\) \{[^}]*cuandoVanLasVentanas\(\(\) => import\("\.\/ui\/ventanas\/vestir"\)/);
  });
});

describe("cuándo bajan", () => {
  it("de afuera de su carpeta no traen nada que no baje ya con la página o con el mundo", () => {
    const ya = new Set([...loQueBaja("src/main.ts"), ...loQueBaja("src/ui/mundo/mundo.ts")]), traen = [...loQueBaja("src/ui/ventanas/vestir.ts")];
    expect(traen).toContain("src/ui/momentos/lo-que-queda.ts");
    expect(traen.filter((f) => !f.startsWith("src/ui/ventanas/") && !ya.has(f))).toEqual([]);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("ya, si se llega directo a la herramienta, y en la portada cuando queda en calma", () => {
    const enCalma: (() => void)[] = [];
    vi.stubGlobal("requestIdleCallback", (f: () => void) => enCalma.push(f));
    const bajar = vi.fn(async () => undefined);
    cuandoVanLasVentanas(bajar, false);
    expect(bajar).not.toHaveBeenCalled();
    for (const f of enCalma) f();
    expect(bajar).toHaveBeenCalledTimes(1);
    cuandoVanLasVentanas(bajar, true);
    expect(bajar).toHaveBeenCalledTimes(2);
  });

  it("apenas alguien toca la portada, sin esperar a la calma, y una sola vez", () => {
    const enCalma: (() => void)[] = [];
    vi.stubGlobal("requestIdleCallback", (f: () => void) => enCalma.push(f));
    const bajar = vi.fn(async () => undefined);
    cuandoVanLasVentanas(bajar, false);
    document.getElementById("abre")?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(bajar).toHaveBeenCalledTimes(1);
    for (const f of enCalma) f();
    expect(bajar).toHaveBeenCalledTimes(1);
  });

  it("si no llegan, la página sigue y las ventanas son las de siempre", async () => {
    const dijo = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    cuandoVanLasVentanas(async () => { throw new Error("sin red"); }, true);
    await vuelta();
    expect(dijo).toHaveBeenCalledTimes(1);
    dijo.mockRestore();
    const d = ventanaDeEntrar();
    await vuelta();
    expect(escena()).toBeNull();
    d.cerrar();
  });
});

describe("vestir una ventana", () => {
  it("suma el dibujo, escondido para el lector, y no toca lo que dice ni dónde está el foco", async () => {
    vestir();
    const d = ventanaDeEntrar(), dice = seOye(d.card), foco = document.activeElement;
    await vuelta();
    expect(escena(d.cuerpo)?.dataset.vn).toBe("entrar");
    expect(escena()?.getAttribute("aria-hidden")).toBe("true");
    expect(seOye(d.card)).toBe(dice);
    expect(document.activeElement).toBe(foco);
    expect(document.getElementById("g")).not.toBeNull();
    d.cerrar();
    expect(document.querySelector(".modal-back")).toBeNull();
  });

  it("si la ventana se vuelve a pintar el dibujo vuelve, y siempre hay uno solo", async () => {
    vestir();
    const d = ventanaDeEntrar();
    await vuelta();
    for (let i = 0; i < 3; i++) {
      d.cuerpo.innerHTML = `<p>Vuelta ${i}</p><p class="login-terminos">Los términos</p>`;
      await vuelta();
      expect(document.querySelectorAll(".vn-escena")).toHaveLength(1);
    }
  });

  it("una que ya estaba abierta cuando llegó la cara nueva también se viste", async () => {
    ventanaDeEntrar();
    vestir();
    await vuelta();
    expect(escena()).not.toBeNull();
  });

  it("la que solo pregunta algo queda con lo que dice, sin dibujo", async () => {
    vestir();
    const d = abrirDialogo({ titulo: "Borrar" });
    d.pie.append(botonPrincipal("Sí"));
    await vuelta();
    expect(escena()).toBeNull();
    expect(document.body.dataset.ventanas).toBe("dia");
  });

  it("en Tu cuenta y al preparar el aparato, la figura es la de quien está adentro", async () => {
    vestir();
    const d = abrirDialogo({ titulo: "Tu cuenta" });
    d.cuerpo.classList.add("in-cuenta");
    d.cuerpo.append(document.createElement("p"));
    await vuelta();
    const mia = escena()?.querySelector(".fig")?.outerHTML;
    const suelta = document.createElement("div");
    suelta.innerHTML = alguien("ana perez" as never);
    expect(mia).toBe(suelta.querySelector(".fig")?.outerHTML);
  });

  it("en Tu cuenta, los sorteos que quedan siguen a lo que pasa con la ventana abierta", async () => {
    leQuedan.n = 3;
    vestir();
    const d = abrirDialogo({ titulo: "Tu cuenta" });
    d.cuerpo.classList.add("in-cuenta");
    const dice = async (): Promise<string | undefined> => {
      d.cuerpo.append(document.createElement("p"));
      await vuelta();
      expect(document.querySelectorAll(".vn-quedan").length).toBeLessThan(2);
      return document.querySelector(".vn-quedan")?.textContent ?? undefined;
    };
    expect(await dice()).toBe(t("momTeQuedan").replace("{n}", "3"));
    leQuedan.n = 1;
    expect(await dice()).toBe(t("momQueda1"));
    leQuedan.n = 0;
    expect(await dice()).toBeUndefined();
  });

  it("si no se pudo entrar, probar de nuevo es la acción principal, y es la única", async () => {
    conEstilos();
    vestir();
    const v = abrirVentanaDeEntrar({ modo: "entrar", llave: null, otraVezLaLlave: async () => null, alEntrar: () => undefined, otrasFormas: () => undefined });
    await vuelta();
    const altos = [...document.querySelectorAll<HTMLElement>(".dlg-pie button")].map((b) => [b.classList.contains("in-probar"), getComputedStyle(b).minHeight]);
    expect(altos.filter(([, alto]) => alto === "62px")).toEqual([[true, "62px"]]);
    expect(altos.length).toBeGreaterThan(1);
    v.cerrar();
  });

  it("al dejar de vestir no queda nada escuchando ni marcado", async () => {
    vestir();
    dejar?.();
    ventanaDeEntrar();
    await vuelta();
    expect(document.body.dataset.ventanas).toBeUndefined();
    expect(escena()).toBeNull();
  });
});

describe("la hoja del modo", () => {
  async function hoja(): Promise<HTMLElement> {
    const back = document.createElement("div");
    back.className = "modal-back modo-back";
    back.innerHTML = '<div class="modal-card modo-card" tabindex="-1"><h3>Modo</h3><section class="modo-opcion">Oficial</section><section class="modo-opcion">Prueba</section><button class="primary modo-cambiar">Pasar a Oficial</button><button class="mini ghost">Cerrar</button></div>';
    document.body.append(back);
    await vuelta();
    await vuelta();
    return back.firstElementChild as HTMLElement;
  }

  it("la equis es una sola y lo primero para el teclado, y los otros botones quedan como estaban", async () => {
    vestir();
    const card = await hoja();
    expect([...card.querySelectorAll("button")].map((b) => [b.textContent, b.classList.contains("vn-x")])).toEqual([["Cerrar", true], ["Pasar a Oficial", false]]);
    expect(card.firstElementChild?.classList.contains("vn-x")).toBe(true);
    card.append(document.createElement("p"));
    await vuelta();
    expect(card.querySelectorAll(".vn-x")).toHaveLength(1);
  });

  it("con la hoja recorrida, el título y la equis siguen en su lugar", async () => {
    conEstilos();
    vestir();
    const card = await hoja();
    expect(getComputedStyle(card.querySelector(".vn-x") as Element).position).toBe("sticky");
    expect(getComputedStyle(card.querySelector("h3") as Element).position).toBe("sticky");
  });
});

describe("el tamaño y el lugar", () => {
  const css = (f: string): string => readFileSync(resolve(RAIZ, f), "utf8");

  it("traer la lista es ancha apenas la lista va al lado de lo que se elige", () => {
    const apila = /@media \(max-width: (\d+)px\) \{\s*\.modal-card\.importer[^@]*\.imp-body \{ display: block/.exec(css("src/styles.css"))?.[1];
    const ancha = /@media \(min-width: (\d+)px\) \{ [^@]*\.importer \{ width: min\(1060px, 100%\)/.exec(css("src/ui/ventanas/contenido.css"))?.[1];
    expect(Number(apila)).toBeGreaterThan(0);
    expect(Number(ancha)).toBe(Number(apila) + 1);
  });

  it("lo de adentro no queda debajo de la muesca con el celular acostado", () => {
    const hoja = css("src/ui/ventanas/ventanas.css");
    expect(hoja).toContain("--vn-izq: env(safe-area-inset-left, 0px); --vn-der: env(safe-area-inset-right, 0px);");
    expect(/\.modal-back > \.modal-card,\s*body\[data-ventanas\] \.cuenta-lista \{[^}]*\}/.exec(hoja)?.[0]).toContain("padding: 0 var(--vn-der) 0 var(--vn-izq);");
    expect(/@media \(max-height: 480px\) and \(min-width: 700px\) \{\s*body\[data-ventanas\] \{([^}]*)\}/.exec(hoja)?.[1]).toContain("--vn-der: env(safe-area-inset-right, 0px);");
  });
});

describe("si la cara nueva llega con la persona ya sellando", () => {
  it("la ventana que tiene abierta queda como estaba, y las de después sí se visten", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    anotarSelloEnCurso(true);
    const d = ventanaDeEntrar(), antes = document.body.outerHTML;
    vestir();
    await vuelta();
    vi.advanceTimersByTime(20_000);
    expect(document.body.outerHTML).toBe(antes);
    d.cerrar();
    vi.advanceTimersByTime(MIRAR_EL_MOMENTO_MS);
    ventanaDeEntrar();
    await vuelta();
    expect(escena()).not.toBeNull();
  });

  it("si se deja de vestir mientras espera, no empieza después", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    anotarSelloEnCurso(true);
    const d = ventanaDeEntrar();
    vestir();
    dejar?.();
    d.cerrar();
    vi.advanceTimersByTime(MIRAR_EL_MOMENTO_MS * 2);
    expect(document.body.dataset.ventanas).toBeUndefined();
  });
});

describe("preparar el aparato", () => {
  function pantalla(cual: string): HTMLElement {
    const raiz = document.createElement("div");
    raiz.className = "cuenta-lista ll-aparato";
    raiz.dataset.pantalla = cual;
    raiz.innerHTML = '<div class="cl-barra"></div><div class="cl-cuerpo"><div class="cl-contenido"><div class="cl-cabeza"><h2 class="cl-titulo">Prepará este celular</h2></div></div></div><button class="cl-volver">Volver</button>';
    document.body.append(raiz);
    return raiz;
  }

  it("el dibujo sigue el paso: con la llave, esperándola, o que no salió", async () => {
    vestir();
    const raiz = pantalla("P0");
    await vuelta();
    expect(escena(raiz)?.dataset.vn).toBe("llave");
    expect(raiz.querySelector(".vn-llave")).not.toBeNull();
    for (const [paso, dibujo] of [["P2", "esperando"], ["F1", "no-salio"], ["P2b", "llave"], ["P0a", "cuenta"], ["buscar", "cuenta"], ["buscar-ayuda", "cuenta"], ["buscar-sin-conexion", "no-salio"], ["ya-no-usa-sin-conexion", "no-salio"]] as const) {
      raiz.dataset.pantalla = paso;
      await vuelta();
      expect(escena(raiz)?.dataset.vn, paso).toBe(dibujo);
      expect(raiz.querySelectorAll(".vn-escena")).toHaveLength(1);
    }
  });

  it("ES y EN siguen a la vista y cambian el idioma", async () => {
    conEstilos();
    vestir();
    const m = abrirPantalla({ p: "P0" }, { aparato: "compu", modo: "main", salidas: { pasarAPrueba: () => true, cerrarSesion: () => undefined }, montarGoogle: () => ({ titulo: null, sacar: () => undefined, repintar: () => undefined, reintentar: () => undefined }), alAccion: () => undefined, alVolver: () => undefined } as never);
    await vuelta();
    const [es, en] = [...document.querySelectorAll<HTMLButtonElement>(".cl-idioma")] as [HTMLButtonElement, HTMLButtonElement];
    for (let e: Element | null = en; e && e !== document.body; e = e.parentElement) expect(getComputedStyle(e).display, e.className).not.toBe("none");
    expect(es.getAttribute("aria-pressed")).toBe("true");
    en.click();
    await vi.waitFor(() => expect(document.querySelector('.cl-idioma[data-lang="en"]')?.getAttribute("aria-pressed")).toBe("true"));
    m.cerrar();
  });

  it("la barra guarda el lugar de la equis, y si no hay ancho lo que baja es el idioma", async () => {
    conEstilos();
    vestir();
    const barra = pantalla("P0").querySelector(".cl-barra") as Element;
    await vuelta();
    expect(getComputedStyle(barra).flexWrap).toBe("wrap");
    expect(getComputedStyle(barra).paddingRight).toBe("72px");
    expect(getComputedStyle(barra.querySelector(".vn-x") as Element).position).toBe("absolute");
  });

  it("un toque que no hizo la persona no cierra la pantalla, como en Volver", async () => {
    dejar = vestirVentanas({ cuenta: () => cuenta, enElMomento });
    const raiz = pantalla("P0"), oye = vi.fn();
    document.addEventListener("keydown", oye, true);
    await vuelta();
    raiz.querySelector<HTMLButtonElement>(".vn-x")?.click();
    document.removeEventListener("keydown", oye, true);
    expect(oye).not.toHaveBeenCalled();
  });

  it("la equis hace lo mismo que Escape, una sola vez, y el lector la dice Volver en los dos idiomas", async () => {
    vestir();
    const raiz = pantalla("P0"), escapes: string[] = [];
    const oir = (e: KeyboardEvent): void => void escapes.push(e.key);
    document.addEventListener("keydown", oir, true);
    await vuelta();
    const x = raiz.querySelector<HTMLButtonElement>(".vn-x");
    expect(x?.getAttribute("aria-label")).toBe("Volver");
    x?.click();
    document.removeEventListener("keydown", oir, true);
    expect(escapes).toEqual(["Escape"]);
    setLang("en");
    expect(x?.getAttribute("aria-label")).toBe("Back");
  });

  it("en el paso de la cuenta la equis está solo cuando se puede volver", async () => {
    vestir();
    const raiz = pantalla("");
    raiz.classList.remove("ll-aparato");
    const volver = raiz.querySelector<HTMLButtonElement>(".cl-volver") as HTMLButtonElement;
    volver.hidden = true;
    await vuelta();
    expect(raiz.querySelector<HTMLElement>(".vn-x")?.hidden).toBe(true);
    volver.hidden = false;
    await vuelta();
    expect(raiz.querySelector<HTMLElement>(".vn-x")?.hidden).toBe(false);
    expect(raiz.querySelectorAll(".vn-x")).toHaveLength(1);
  });
});

describe("el saludo al entrar", () => {
  const entrar = (toca: string): void => {
    document.getElementById(toca)?.click();
    ventanaDeEntrar();
  };
  const entro = (): void => void document.dispatchEvent(new Event("tinkazo:entro"));
  const saludo = (): HTMLElement | null => document.querySelector(".vn-saludo");

  it("te saluda con tu nombre y dura menos de dos segundos", async () => {
    vestir();
    entrar("abre");
    await vuelta();
    vi.useFakeTimers();
    entro();
    expect(saludo()?.querySelector(".vn-hola")?.textContent).toBe("HolaAnaPérez");
    expect(saludo()?.getAttribute("aria-hidden")).toBe("true");
    expect(SALUDA_MS + SE_VA_MS).toBeLessThan(2000);
    vi.advanceTimersByTime(SALUDA_MS + SE_VA_MS);
    expect(saludo()).toBeNull();
  });

  it("un toque o una tecla lo saltea", () => {
    vestir();
    entro();
    saludo()?.click();
    expect(saludo()).toBeNull();
    entro();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(saludo()).toBeNull();
  });

  it("la tecla que lo saltea no aprieta el botón que quedó debajo, tampoco si queda apretada", () => {
    vestir();
    const debajo = document.getElementById("abre") as HTMLElement, oye: string[] = [];
    const tecla = (tipo: string, o: KeyboardEventInit): boolean => debajo.dispatchEvent(new KeyboardEvent(tipo, { bubbles: true, cancelable: true, ...o }));
    for (const tipo of ["keydown", "keyup"]) debajo.addEventListener(tipo, () => oye.push(tipo));
    entro();
    expect(tecla("keydown", { key: "Enter" })).toBe(false);
    expect(saludo()).toBeNull();
    expect(tecla("keydown", { key: "Enter", repeat: true })).toBe(false);
    expect(tecla("keyup", { key: "Enter" })).toBe(false);
    expect(oye).toEqual([]);
    // La que sigue ya es para el botón, que ahora se ve.
    expect(tecla("keydown", { key: "Enter" })).toBe(true);
    expect(tecla("keyup", { key: "Enter" })).toBe(true);
    expect(oye).toEqual(["keydown", "keyup"]);
  });

  it("los atajos del navegador siguen de largo", () => {
    vestir();
    entro();
    expect(document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "r", ctrlKey: true, bubbles: true, cancelable: true }))).toBe(true);
    expect(saludo()).toBeNull();
  });

  it("nunca sale si la persona venía de tocar Sortear: ahí sigue lo suyo", async () => {
    vestir();
    entrar("btn-freeze");
    await vuelta();
    entro();
    expect(saludo()).toBeNull();
  });

  it("tampoco si la cara nueva llegó con la ventana de entrar ya abierta, ni si pasó por Más formas", async () => {
    // Lo último que se tocó con la cara nueva puesta no fue Sortear: lo de antes no cuenta.
    vestir();
    document.getElementById("abre")?.click();
    dejar?.();
    cuandoVanLasVentanas(async () => undefined, true);
    entrar("btn-freeze");
    document.getElementById("g")?.click();
    vestir();
    await vuelta();
    entro();
    expect(saludo()).toBeNull();
    document.querySelector(".modal-back")?.remove();
    // La próxima vez entra desde la cabecera: ahí sí.
    entrar("abre");
    await vuelta();
    entro();
    expect(saludo()).not.toBeNull();
  });

  it("con la pantalla que sigue ya abierta, el toque que lo saltea es del saludo y no de lo que tapa", async () => {
    vestir();
    entro();
    const m = abrirPantalla({ p: "P0" }, { aparato: "compu", modo: "main", salidas: { pasarAPrueba: () => true, cerrarSesion: () => undefined }, montarGoogle: () => ({ titulo: null, sacar: () => undefined, repintar: () => undefined, reintentar: () => undefined }), alAccion: () => undefined, alVolver: () => undefined } as never);
    await vuelta();
    expect(document.getElementById("abre")?.hasAttribute("inert")).toBe(true);
    expect(saludo()?.hasAttribute("inert")).toBe(false);
    saludo()?.click();
    expect(saludo()).toBeNull();
    m.cerrar();
    expect(document.getElementById("abre")?.hasAttribute("inert")).toBe(false);
  });

  it("el nombre entra como texto, aunque parezca código", () => {
    cuenta = { address: "tk:y", name: '<img src=x onerror="alert(1)"> Paz' };
    vestir();
    entro();
    expect(saludo()?.querySelector("img")).toBeNull();
    expect(saludo()?.querySelector("b")?.textContent).toBe("<img");
  });

  it("si nadie quedó adentro, no saluda a nadie", () => {
    cuenta = null;
    vestir();
    entro();
    expect(saludo()).toBeNull();
  });
});

describe("Mis sorteos", () => {
  const YO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
  const COMUN = { organizer: YO, count: 3, numWinners: 1, sealedAt: 1_000, names: ["Ana", "Beto", "Carla"] };
  const FILAS = [
    { ...COMUN, id: "3", listHash: "cc", round: 103, sealedAt: 3_000, prize: "Termo", winners: ["Beto"], drawTx: "a", proof: "https://tinkazo.app/verificar.html#rX" },
    { ...COMUN, id: "2", listHash: "bb", round: 102, sealedAt: 2_000, prize: "Turnos", numWinners: 3, winners: ["Carla", "Ana", "Beto"], drawTx: "a" },
    { ...COMUN, id: "1", listHash: "aa", round: 101, sealedAt: 1_000, prize: "Mochila" },
  ];
  async function lista(): Promise<HTMLElement> {
    localStorage.clear();
    const html = readFileSync(resolve(RAIZ, "index.html"), "utf8"), desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
    document.body.insertAdjacentHTML("beforeend", html.slice(desde, html.indexOf("</section>", desde) + 10));
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    const h = await import("../history");
    for (const f of FILAS) h.remember(f as never);
    h.renderHistory(YO);
    return document.getElementById("hist-list") as HTMLElement;
  }
  const titulos = (l: HTMLElement): (string | null)[] => [...l.querySelectorAll(".hist-card h3")].map((h) => h.textContent);
  afterEach(() => {
    ponerLaCaraDeMisSorteos(null);
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("sin la cara nueva las tarjetas son las de siempre, y con ella dicen lo mismo", async () => {
    const l = await lista(), antes = l.innerHTML, dice = titulos(l);
    expect(antes).not.toMatch(/\bvn-/);
    ponerLaCaraDeMisSorteos(CARA_DE_MIS_SORTEOS);
    expect(l.querySelectorAll(".vn-escena")).toHaveLength(3);
    expect([...titulos(l)].sort()).toEqual([...dice].sort());
    ponerLaCaraDeMisSorteos(null);
    expect(l.innerHTML).toBe(antes);
  });

  it("en el momento del sorteo no se vuelve a pintar: toma la cara nueva cuando termina", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const l = await lista(), tarjeta = l.querySelector(".hist-card");
    anotarSelloEnCurso(true);
    vestir();
    vi.advanceTimersByTime(MIRAR_EL_MOMENTO_MS * 2);
    expect(l.querySelector(".hist-card")).toBe(tarjeta);
    expect(l.querySelector(".vn-escena")).toBeNull();
    anotarSelloEnCurso(false);
    vi.advanceTimersByTime(MIRAR_EL_MOMENTO_MS);
    expect(l.querySelectorAll(".vn-escena")).toHaveLength(3);
  });

  it("lo que quedó sin terminar va primero, quien ganó va en dorado con su premio, y en Turnos no se muestra a nadie", async () => {
    const l = await lista();
    ponerLaCaraDeMisSorteos(CARA_DE_MIS_SORTEOS);
    const tarjetas = [...l.querySelectorAll<HTMLElement>(".hist-card")];
    const de = (premio: string): HTMLElement | undefined => tarjetas.find((c) => c.querySelector("h3")?.textContent === premio);
    expect(tarjetas[0]).toBe(de("Mochila"));
    expect(de("Mochila")?.classList.contains("vn-falta")).toBe(true);
    await vi.waitFor(() => expect(de("Termo")?.querySelectorAll(".vn-oro")).toHaveLength(1));
    expect(de("Turnos")?.querySelector(".vn-persona")).toBeNull();
    expect(de("Mochila")?.querySelector(".vn-persona")).toBeNull();
  });
});
