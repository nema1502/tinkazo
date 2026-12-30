// @vitest-environment jsdom
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang, t } from "../../i18n";
import { anotarSelloEnCurso, enElMomento } from "../../ingreso/tecla";
import { abrirPantalla } from "../../llave/pantalla";
import { clave } from "../../personajes/clave";
import { todoQuieto } from "../../prueba-todo-quieto";
import { MIRAR_EL_MOMENTO_MS } from "../al-salir-del-momento";
import { abrirDialogo, botonPrincipal } from "../dialogo";
import { taparLaCuenta } from "../cuenta-tapada";
import { crearGentio } from "../show/gentio";
import { alguien } from "./dibujos";
import { caraDeMisSorteos, cuandoVanLasVentanas, ponerLaCaraDeMisSorteos } from "./enganche";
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

/** Una ventana de las que se visten: la de cargar un cupón. */
function unaVentana(): ReturnType<typeof abrirDialogo> {
  const d = abrirDialogo({ titulo: t("canjeTitle") });
  d.cuerpo.insertAdjacentHTML("beforeend", '<p>Una línea</p><button id="g">Usar</button>');
  return d;
}

/** La ventana de entrar, que trae su propio escenario (`src/ingreso/escena/ventana.ts`). */
function ventanaDeEntrar(): { e: HTMLElement; cerrar: () => void } {
  const e = document.createElement("div");
  e.className = "ent-velo in-ventana";
  e.innerHTML = '<div class="ent-vt"><button id="g">Google</button></div>';
  document.body.append(e);
  return { e, cerrar: () => e.remove() };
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
    // El momento del sorteo lo dice la página: con la lista sellada, desde el toque de Sellar (en cualquier armado) y con el ingreso propio.
    expect(readFileSync(resolve(RAIZ, "src/main.ts"), "utf8")).toMatch(/enPlenoSorteo = \(\): boolean => app\.frozen !== null \|\| seTocoSellar\(\) \|\| hayToqueQueEspera\(\) \|\| \(\(import\.meta\.env\.VITE_INGRESO_PROPIO [^\n]*&& enElMomento\(\)\);/);
    expect(readFileSync(resolve(RAIZ, "src/main.ts"), "utf8")).toMatch(/if \(conMundo \|\| document\.querySelector\("\.s-portada"\)\) \{[^}]*cuandoVanLasVentanas\(\(\) => import\("\.\/ui\/ventanas\/vestir"\)/);
  });
});

describe("cuándo bajan", () => {
  it("de afuera de su carpeta y de la llave no traen nada que no baje ya con la página o con el mundo", () => {
    const ya = new Set([...loQueBaja("src/main.ts"), ...loQueBaja("src/ui/mundo/mundo.ts")]), traen = [...loQueBaja("src/ui/ventanas/vestir.ts")];
    expect(traen).toContain("src/ui/momentos/lo-que-queda.ts");
    expect(traen.filter((f) => !/^src\/(?:ui\/ventanas|iconos-vivos)\//.test(f) && !ya.has(f))).toEqual([]);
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
    const d = unaVentana(), dice = seOye(d.card), foco = document.activeElement;
    await vuelta();
    expect(escena(d.cuerpo)?.dataset.vn).toBe("cupon");
    expect(escena()?.getAttribute("aria-hidden")).toBe("true");
    expect(seOye(d.card)).toBe(dice);
    expect(document.activeElement).toBe(foco);
    expect(document.getElementById("g")).not.toBeNull();
    d.cerrar();
    expect(document.querySelector(".modal-back")).toBeNull();
  });

  it("cargar la cuenta de prueba lleva tu personaje y la equis de todas, que hace lo mismo que Más tarde", async () => {
    vestir();
    const luego = vi.fn();
    document.body.insertAdjacentHTML("beforeend", '<div class="modal-back"><div class="modal-card login"><div class="fund"><h3>Cargar</h3><button class="mini solid">Cargar</button></div><button class="mini" id="luego">Más tarde</button></div></div>');
    document.getElementById("luego")?.addEventListener("click", luego);
    await vuelta();
    const card = document.querySelector(".modal-card") as HTMLElement, equis = card.querySelector<HTMLElement>(".vn-x");
    expect(card.querySelector(".fund > .vn-escena")).not.toBeNull();
    expect(equis?.getAttribute("aria-label")).toBe(t("salaCerrar"));
    expect(card.querySelectorAll(".vn-x")).toHaveLength(1);
    equis?.click();
    expect(luego).toHaveBeenCalledTimes(1);
  });

  it("al abrir algo plegado, el dibujo se queda como estaba y no corre lo que se tocó", async () => {
    vestir();
    const d = unaVentana();
    d.cuerpo.insertAdjacentHTML("beforeend", "<details><summary>Más</summary></details>");
    await vuelta();
    expect(escena()?.style.flex).toBe("");
    d.cuerpo.querySelector("p")?.click();
    expect(escena()?.style.flex).toBe("");
    d.cuerpo.querySelector("summary")?.click();
    expect(escena()?.style.flex).toMatch(/^0 0 \d+px$/);
    d.cerrar();
  });

  it("si la ventana se vuelve a pintar el dibujo vuelve, y siempre hay uno solo", async () => {
    vestir();
    const d = unaVentana();
    await vuelta();
    for (let i = 0; i < 3; i++) {
      d.cuerpo.innerHTML = `<p>Vuelta ${i}</p>`;
      await vuelta();
      expect(document.querySelectorAll(".vn-escena")).toHaveLength(1);
    }
  });

  it("una que ya estaba abierta cuando llegó la cara nueva también se viste", async () => {
    const d = abrirDialogo({ titulo: "Tu cuenta" });
    d.cuerpo.classList.add("in-cuenta");
    vestir();
    await vuelta();
    expect(escena()).not.toBeNull();
  });

  it("la de entrar no: trae su propio escenario. Si la cara nueva llega con ella abierta, espera a que se cierre", async () => {
    const d = ventanaDeEntrar(), antes = d.e.outerHTML;
    vestir();
    await vuelta();
    expect(document.body.dataset.ventanas).toBeUndefined();
    d.cerrar();
    await vuelta();
    expect(document.body.dataset.ventanas).toBeDefined();
    const otra = ventanaDeEntrar();
    await vuelta();
    expect(otra.e.outerHTML).toBe(antes);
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

  it("en la Tu cuenta del ingreso propio, que lo dice en grande, no se repite cuántos quedan (#854)", async () => {
    leQuedan.n = 3;
    vestir();
    const d = abrirDialogo({ titulo: "Tu cuenta" });
    d.cuerpo.classList.add("in-cuenta");
    await vuelta();
    expect(escena()).not.toBeNull();
    expect(document.querySelector(".vn-quedan")).toBeNull();
  });

  it("los pasos de adentro de Tu cuenta llevan lo suyo: los dólares y la llave", async () => {
    vestir();
    const d = abrirDialogo({ titulo: "Tu cuenta" });
    d.cuerpo.classList.add("in-cuenta");
    const vista = async (cual: string): Promise<string | undefined> => {
      d.cuerpo.dataset.vista = cual;
      d.cuerpo.replaceChildren(document.createElement("p"));
      await vuelta();
      expect(document.querySelectorAll(".vn-escena")).toHaveLength(1);
      return escena()?.dataset.vn;
    };
    expect(await vista("inicio")).toBe("yo");
    expect(await vista("plata")).toBe("plata");
    expect(await vista("aparatos")).toBe("llave");
    expect(await vista("inicio")).toBe("yo");
  });

  it("en Tu cuenta, los sorteos que quedan siguen a lo que pasa con la ventana abierta", async () => {
    leQuedan.n = 3;
    vestir();
    const d = abrirDialogo({ titulo: "Tu cuenta" });
    d.cuerpo.innerHTML = '<div class="acct-face"></div>';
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

  it("Tu cuenta no se corre al volver a pintarse, y tu personaje no entra otra vez", async () => {
    vestir();
    const back = document.createElement("div"), cuerpo = (): HTMLElement => back.querySelector(".acct-body") as HTMLElement;
    // Como lo hace Tu cuenta: arma la tarjeta entera otra vez y vuelve a donde iba, antes de que esté el dibujo.
    const pintar = (iba: number): void => {
      (back.firstElementChild as HTMLElement).innerHTML = '<div class="acct-head"><span class="acct-face"></span></div><div class="acct-body"><p>Algo</p></div>';
      cuerpo().scrollTop = iba;
    };
    back.className = "modal-back acct-back";
    back.innerHTML = '<div class="modal-card acct-card"></div>';
    pintar(0);
    document.body.append(back);
    await vuelta();
    expect(escena()?.dataset.ya).toBeUndefined();
    cuerpo().scrollTop = 420;
    cuerpo().dispatchEvent(new Event("scroll"));
    // Sin el dibujo hay menos para recorrer, y el navegador lo recorta.
    pintar(270);
    await vuelta();
    expect(cuerpo().scrollTop).toBe(420);
    expect(escena()?.dataset.ya).toBe("");
    // Quien volvió arriba se queda arriba.
    cuerpo().scrollTop = 0;
    cuerpo().dispatchEvent(new Event("scroll"));
    pintar(0);
    await vuelta();
    expect(cuerpo().scrollTop).toBe(0);
  });

  it("otra pantalla en la misma ventana empieza arriba: cargar la cuenta de prueba no toma por dónde iba Entrar", async () => {
    vestir();
    document.body.insertAdjacentHTML("beforeend", '<div class="modal-back"><div class="modal-card login"><div class="login-body"><p>Formas</p></div></div></div>');
    await vuelta();
    const card = document.querySelector(".modal-card") as HTMLElement, lista = card.querySelector(".login-body") as HTMLElement;
    lista.scrollTop = 200;
    lista.dispatchEvent(new Event("scroll"));
    card.innerHTML = '<div class="fund"><h3>Cargar</h3></div><button class="mini">Más tarde</button>';
    await vuelta();
    expect(card.querySelector(".vn-escena")).not.toBeNull();
    expect(card.querySelector(".fund")?.scrollTop).toBe(0);
    // Y al volver a la lista tampoco queda por la mitad.
    card.innerHTML = '<div class="login-body"><p>Formas</p></div>';
    await vuelta();
    expect(card.querySelector(".login-body")?.scrollTop).toBe(0);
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
    const d = unaVentana(), antes = document.body.outerHTML;
    vestir();
    await vuelta();
    vi.advanceTimersByTime(20_000);
    expect(document.body.outerHTML).toBe(antes);
    d.cerrar();
    vi.advanceTimersByTime(MIRAR_EL_MOMENTO_MS);
    expect(document.body.dataset.ventanas).toBeUndefined();
    anotarSelloEnCurso(false);
    vi.advanceTimersByTime(MIRAR_EL_MOMENTO_MS);
    unaVentana();
    await vuelta();
    expect(escena()).not.toBeNull();
  });

  it("tampoco cambia nada si no hay una ventana abierta: puede estar a la vista el código para mirar o Jugar en celulares", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    anotarSelloEnCurso(true);
    document.body.insertAdjacentHTML("beforeend", '<div class="ji-capa"><button class="primary">Sellar</button></div>');
    vestir();
    await vuelta();
    vi.advanceTimersByTime(MIRAR_EL_MOMENTO_MS * 3);
    expect(document.body.dataset.ventanas).toBeUndefined();
    anotarSelloEnCurso(false);
    vi.advanceTimersByTime(MIRAR_EL_MOMENTO_MS);
    expect(document.body.dataset.ventanas).toBe("dia");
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
    expect(raiz.querySelector(".vn-llave image")?.getAttribute("href")).toMatch(/^\/iconos\/llave\.webp\?v=\w+$/);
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
    history.replaceState(history.state, "", "/?theme=dark&lang=es");
    en.click();
    await vi.waitFor(() => expect(document.querySelector('.cl-idioma[data-lang="en"]')?.getAttribute("aria-pressed")).toBe("true"));
    // La dirección deja de pedir el de antes: al recargar no vuelve.
    expect(location.search).toBe("?theme=dark");
    history.replaceState(history.state, "", "/");
    m.cerrar();
  });

  it("con la equis a la vista, el teclado da la vuelta entera y nunca cae en Volver, que no se ve", async () => {
    conEstilos();
    vestir();
    const m = abrirPantalla({ p: "P0" }, { aparato: "compu", modo: "main", salidas: { pasarAPrueba: () => true, cerrarSesion: () => undefined }, montarGoogle: () => ({ titulo: null, sacar: () => undefined, repintar: () => undefined, reintentar: () => undefined }), alAccion: () => undefined, alVolver: () => undefined } as never);
    await vuelta();
    const volver = m.raiz.querySelector<HTMLElement>(".cl-volver") as HTMLElement;
    expect([volver.hidden, getComputedStyle(volver).display]).toEqual([false, "none"]);
    const primero = m.raiz.querySelector<HTMLElement>(".cl-idioma") as HTMLElement;
    const tab = (shiftKey: boolean): boolean => (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true }));
    primero.focus();
    expect(tab(true)).toBe(false);
    const ultimo = document.activeElement as HTMLElement;
    expect(ultimo).not.toBe(primero);
    expect(ultimo).not.toBe(volver);
    expect(ultimo.closest("[hidden]")).toBeNull();
    expect(tab(false)).toBe(false);
    expect(document.activeElement).toBe(primero);
    m.cerrar();
  });

  it("en el paso de la cuenta, con la cuenta lista, tampoco", async () => {
    const { abrirCuentaLista } = await import("../cuenta-lista");
    conEstilos();
    vestir();
    const si = async (): Promise<boolean> => true, nada = async (): Promise<void> => undefined;
    const lista = { activacion: "lista", proteccion: "lista", correoConfirmado: true, tieneLlaves: false, unicoNavegador: false, correoDeLaCuenta: null } as const;
    void abrirCuentaLista({ estadoOficial: async () => lista, activarCuenta: async () => "activada", alCambiarLaCuenta: () => () => undefined, sesionViva: () => true, confirmarAparatoConDesbloqueo: si, mandarCodigoParaEsteAparato: nada, confirmarCodigoParaEsteAparato: si, protegerConPasskey: si, mandarCodigoDeProteccion: nada, confirmarCodigoDeProteccion: si } as never, { cerrarSesion: nada, pasarAPrueba: () => undefined, puedePasarAPrueba: () => true, entrarDeNuevo: () => undefined } as never, { para: "sello", celular: true, inicial: lista, acceso: "libre" } as never);
    await vi.waitFor(() => expect(document.querySelector<HTMLElement>(".cuenta-lista .vn-x")?.hidden).toBe(false));
    const raiz = document.querySelector(".cuenta-lista") as HTMLElement, volver = raiz.querySelector<HTMLElement>(".cl-volver") as HTMLElement;
    expect(volver.hidden).toBe(false);
    const tab = (shiftKey: boolean): boolean => (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true }));
    const primero = raiz.querySelector<HTMLElement>(".cl-idioma") as HTMLElement;
    primero.focus();
    expect(tab(true)).toBe(false);
    expect(document.activeElement).not.toBe(primero);
    expect(document.activeElement).not.toBe(volver);
    expect(tab(false)).toBe(false);
    expect(document.activeElement).toBe(primero);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });

  it("sin la equis, con el zoom al 200 % el idioma también baja de renglón y no se corta", () => {
    conEstilos();
    document.body.dataset.ventanas = "dia";
    expect(getComputedStyle(pantalla("P0").querySelector(".cl-barra") as Element).flexWrap).toBe("wrap");
    delete document.body.dataset.ventanas;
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
  /** El recibimiento baja aparte: ya bajó, como cuando la ventana de entrar estuvo abierta, y sale en la vuelta que sigue. */
  const entro = async (): Promise<void> => {
    document.dispatchEvent(new Event("tinkazo:entro"));
    await import("./saludo");
    await vuelta();
  };
  const saludo = (): HTMLElement | null => document.querySelector(".vn-saludo");

  it("te saluda con tu nombre y dura menos de dos segundos", async () => {
    vestir();
    entrar("abre");
    await vuelta();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await entro();
    expect(saludo()?.querySelector(".ent-hola")?.textContent).toBe("¡Hola,Ana!");
    expect(saludo()?.querySelector(".ent-tuyo .fig")).not.toBeNull();
    expect(saludo()?.getAttribute("aria-hidden")).toBe("true");
    expect(SALUDA_MS + SE_VA_MS).toBeLessThan(2000);
    vi.advanceTimersByTime(SALUDA_MS + SE_VA_MS);
    expect(saludo()).toBeNull();
  });

  it("al irse no deja relojes andando, ni si lo saltean ni si llega otro encima", async () => {
    vestir();
    entrar("abre");
    await vuelta();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await entro();
    const deUno = vi.getTimerCount();
    expect(deUno).toBeGreaterThan(0);
    // Otro encima: el de antes se va con el suyo.
    await entro();
    expect(document.querySelectorAll(".vn-saludo")).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(deUno);
    saludo()?.click();
    // Lo que la página repasa después de cualquier toque es en la vuelta que sigue.
    vi.advanceTimersByTime(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("si algo lo saca de la página antes de que termine, su reloj no busca a dónde saltar", async () => {
    vestir();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await entro();
    saludo()?.remove();
    // Solo lo que busca el saludo: la página sigue viva y otros también buscan cosas suyas mientras tanto.
    const busca = vi.spyOn(document, "querySelector"), aDonde = (): string[] => busca.mock.calls.map(([q]) => q).filter((q) => /\.vn-(persona|cara)\b/.test(q));
    vi.advanceTimersByTime(SALUDA_MS + SE_VA_MS);
    expect(aDonde()).toEqual([]);
  });

  it("un toque o una tecla lo saltea", async () => {
    vestir();
    await entro();
    saludo()?.click();
    expect(saludo()).toBeNull();
    await entro();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(saludo()).toBeNull();
  });

  it("la tecla que lo saltea no aprieta el botón que quedó debajo, tampoco si queda apretada", async () => {
    vestir();
    const debajo = document.getElementById("abre") as HTMLElement, oye: string[] = [];
    const tecla = (tipo: string, o: KeyboardEventInit): boolean => debajo.dispatchEvent(new KeyboardEvent(tipo, { bubbles: true, cancelable: true, ...o }));
    for (const tipo of ["keydown", "keyup"]) debajo.addEventListener(tipo, () => oye.push(tipo));
    await entro();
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

  it("los atajos del navegador siguen de largo", async () => {
    vestir();
    await entro();
    expect(document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "r", ctrlKey: true, bubbles: true, cancelable: true }))).toBe(true);
    expect(saludo()).toBeNull();
  });

  it("nunca sale si la persona venía de tocar Sortear: ahí sigue lo suyo", async () => {
    vestir();
    entrar("btn-freeze");
    await vuelta();
    await entro();
    expect(saludo()).toBeNull();
  });

  it("tampoco si la cara nueva llegó con la ventana de entrar ya abierta, ni si tocó algo adentro o en un aviso", async () => {
    // Lo último que se tocó con la cara nueva puesta no fue Sortear: lo de antes no cuenta.
    vestir();
    document.getElementById("abre")?.click();
    dejar?.();
    cuandoVanLasVentanas(async () => undefined, true);
    entrar("btn-freeze");
    document.getElementById("g")?.click();
    vestir();
    await vuelta();
    await entro();
    expect(saludo()).toBeNull();
    document.querySelector(".ent-velo")?.remove();
    await vuelta();
    // Internet lento: la tecla, el aviso de que tarda con su botón, y la ventana. Sigue viniendo de Sortear.
    document.getElementById("btn-freeze")?.click();
    document.body.insertAdjacentHTML("beforeend", '<div class="wallet-notice bad"><button id="recargar">Probar de nuevo</button></div>');
    entrar("recargar");
    await vuelta();
    await entro();
    expect(saludo()).toBeNull();
    document.querySelector(".ent-velo")?.remove();
    // La próxima vez entra desde la cabecera: ahí sí.
    entrar("abre");
    await vuelta();
    await entro();
    expect(saludo()).not.toBeNull();
  });

  it.each([["se cierra y después se avisa", true], ["se avisa y después se cierra", false]])("si la cara nueva llegó con la ventana de entrar ya abierta, saluda igual: %s en el mismo turno", async (_, antes) => {
    cuandoVanLasVentanas(async () => undefined, true);
    document.getElementById("abre")?.click();
    const v = ventanaDeEntrar();
    vestir();
    await vuelta();
    // Mientras está ahí no cambia nada a su alrededor.
    expect(document.body.dataset.ventanas).toBeUndefined();
    if (antes) v.cerrar();
    document.dispatchEvent(new Event("tinkazo:entro"));
    v.cerrar();
    await import("./saludo");
    await vuelta();
    await vuelta();
    expect(document.querySelectorAll(".vn-saludo")).toHaveLength(1);
    expect(saludo()?.querySelector(".ent-hola")?.textContent).toBe("¡Hola,Ana!");
    expect(document.body.dataset.ventanas).toBeDefined();
  });

  it.each(["la persona venía de tocar Sortear", "ya empezó un sorteo cuando se cierra", "la ventana se cerró sin entrar"])("llegó con la ventana ya abierta, y %s: no saluda, ni después", async (caso) => {
    cuandoVanLasVentanas(async () => undefined, true);
    document.getElementById(caso.includes("Sortear") ? "btn-freeze" : "abre")?.click();
    const v = ventanaDeEntrar();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vestir();
    if (!caso.includes("sin entrar")) document.dispatchEvent(new Event("tinkazo:entro"));
    if (caso.includes("sorteo")) anotarSelloEnCurso(true);
    v.cerrar();
    await vuelta();
    anotarSelloEnCurso(false);
    vi.advanceTimersByTime(MIRAR_EL_MOMENTO_MS);
    await import("./saludo");
    await vuelta();
    expect(document.body.dataset.ventanas).toBeDefined();
    expect(saludo()).toBeNull();
  });

  it("con la pantalla que sigue ya abierta, el toque que lo saltea es del saludo y no de lo que tapa", async () => {
    vestir();
    await entro();
    const m = abrirPantalla({ p: "P0" }, { aparato: "compu", modo: "main", salidas: { pasarAPrueba: () => true, cerrarSesion: () => undefined }, montarGoogle: () => ({ titulo: null, sacar: () => undefined, repintar: () => undefined, reintentar: () => undefined }), alAccion: () => undefined, alVolver: () => undefined } as never);
    await vuelta();
    expect(document.getElementById("abre")?.hasAttribute("inert")).toBe(true);
    expect(saludo()?.hasAttribute("inert")).toBe(false);
    saludo()?.click();
    expect(saludo()).toBeNull();
    m.cerrar();
    expect(document.getElementById("abre")?.hasAttribute("inert")).toBe(false);
  });

  it("el nombre entra como texto, aunque parezca código", async () => {
    cuenta = { address: "tk:y", name: '<img src=x onerror="alert(1)"> Paz' };
    vestir();
    await entro();
    expect(saludo()?.querySelector("[onerror]")).toBeNull();
    expect(saludo()?.querySelector(".ent-hola b")?.textContent).toBe("<img!");
  });

  it("sin nombre saluda igual, y con un sorteo en marcha no sale", async () => {
    cuenta = { address: "GABC" };
    vestir();
    await entro();
    expect(saludo()?.querySelector(".ent-hola")?.textContent).toBe("¡Hola!");
    saludo()?.click();
    anotarSelloEnCurso(true);
    await entro();
    expect(saludo()).toBeNull();
  });

  it("si nadie quedó adentro, no saluda a nadie", async () => {
    cuenta = null;
    vestir();
    await entro();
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
    // Lo que sale a buscar tarda en bajar la primera vez. Si llegaba en la prueba siguiente, volvía a dibujar las tarjetas que esa miraba.
    await todoQuieto();
    return document.getElementById("hist-list") as HTMLElement;
  }
  const titulos = (l: HTMLElement): (string | null)[] => [...l.querySelectorAll(".hist-card h3")].map((h) => h.textContent);
  afterEach(async () => {
    await todoQuieto();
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
    // Lo que baja por primera vez se espera acá, con el tiempo de la prueba: el gancho del final tiene menos.
    await todoQuieto();
  });

  it("si lo guardado no coincide con lo que se vio, el dibujo no festeja a nadie", async () => {
    const l = await lista(), h = await import("../history");
    h.remember({ ...FILAS[0], noCoincide: true } as never);
    ponerLaCaraDeMisSorteos(CARA_DE_MIS_SORTEOS);
    h.renderHistory(YO);
    const termo = [...l.querySelectorAll(".hist-card")].find((c) => c.querySelector("h3")?.textContent === "Termo");
    expect(termo?.querySelector('[role="alert"]')).not.toBeNull();
    expect(termo?.querySelector(".vn-escena")).not.toBeNull();
    expect(termo?.querySelector(".vn-persona, .vn-oro")).toBeNull();
  });

  it("sin sorteos todavía, está tu personaje, y cambia con la cuenta", async () => {
    await lista();
    document.body.insertAdjacentHTML("beforeend", '<section id="hist-vacio"><div class="body"><p id="hist-ninguno" role="status">Todavía no hay sorteos.</p></div></section>');
    const cuerpo = document.querySelector("#hist-vacio > .body") as HTMLElement, dice = seOye(cuerpo), figura = (): string | undefined => cuerpo.querySelector(".fig")?.outerHTML;
    vestir();
    const ana = figura();
    expect(ana).toBeDefined();
    expect(seOye(cuerpo)).toBe(dice);
    cuenta = { address: "tk:z", name: "Beto Rojas" };
    document.getElementById("wallet-box")?.append(document.createElement("i"));
    await vuelta();
    const beto = figura();
    expect(beto).not.toBe(ana);
    expect(cuerpo.querySelectorAll(".vn-escena")).toHaveLength(1);
    // Beto salió en otra pestaña y esta termina lo suyo: su figura ya no se muestra (#718).
    taparLaCuenta(true);
    document.getElementById("wallet-box")?.append(document.createElement("i"));
    await vuelta();
    expect(cuerpo.querySelectorAll(".vn-escena")).toHaveLength(1);
    expect(figura()).not.toBe(beto);
    taparLaCuenta(false);
    dejar?.();
    expect(cuerpo.querySelector(".vn-escena")).toBeNull();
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
    // Lo de las tarjetas baja aparte, apenas están las ventanas (#854).
    await vi.dynamicImportSettled();
    expect(l.querySelectorAll(".vn-escena")).toHaveLength(3);
  });

  it("en la portada no se pide lo de las tarjetas, y al entrar a la herramienta sí", async () => {
    await lista();
    document.body.dataset.vista = "portada";
    try {
      vestir();
      await vi.dynamicImportSettled();
      await vuelta();
      expect(caraDeMisSorteos()).toBeNull();
      document.body.dataset.vista = "app";
      await vi.waitFor(() => expect(caraDeMisSorteos()).toBe(CARA_DE_MIS_SORTEOS));
    } finally {
      delete document.body.dataset.vista;
    }
  });

  it("con el foco en un botón de la lista, la cara nueva espera a que la persona salga de ella", async () => {
    const l = await lista(), boton = l.querySelector("button") as HTMLButtonElement;
    boton.focus();
    ponerLaCaraDeMisSorteos(CARA_DE_MIS_SORTEOS);
    expect([boton.isConnected, document.activeElement === boton, l.querySelector(".vn-escena")]).toEqual([true, true, null]);
    // De un botón a otro de la lista, sigue esperando.
    ([...l.querySelectorAll("button")].at(-1) as HTMLButtonElement).focus();
    await new Promise((r) => setTimeout(r));
    expect(l.querySelector(".vn-escena")).toBeNull();
    document.getElementById("abre")?.focus();
    await vi.waitFor(() => expect(l.querySelectorAll(".vn-escena")).toHaveLength(3));
  });

  it("si lo de las tarjetas llega con un sorteo empezado, espera a que termine", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const l = await lista();
    vestir();
    anotarSelloEnCurso(true);
    await vi.dynamicImportSettled();
    vi.advanceTimersByTime(MIRAR_EL_MOMENTO_MS * 2);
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

  /** En una lista, a quien se parecería a otra persona le toca otra figura, que no es la de su nombre a secas. */
  const GENTE = Array.from({ length: 30 }, (_, i) => `Persona ${i + 1}`);
  const enElShow = (nombres: readonly string[], linea: string): string | null => crearGentio(nombres).clave(linea);
  const enLaTarjeta = (c: ParentNode | null | undefined): (string | undefined)[] => [...(c?.querySelectorAll<HTMLElement>(".vn-oro") ?? [])].map((p) => p.dataset.vnDe);
  async function conGanadores(names: string[], winners: string[], sin: "con su lista" | "sin su lista" = "con su lista"): Promise<HTMLElement> {
    document.getElementById("sec-history")?.remove();
    const l = await lista(), h = await import("../history");
    ponerLaCaraDeMisSorteos(CARA_DE_MIS_SORTEOS);
    h.remember({ ...COMUN, id: "9", listHash: `z${names.length}${winners.length}`, round: 109, sealedAt: 9_000, prize: "Bici", ...(sin === "con su lista" ? { names } : { names: undefined }), count: names.length, winners, numWinners: winners.length, drawTx: "a" } as never);
    h.renderHistory(YO);
    return [...l.querySelectorAll<HTMLElement>(".hist-card")].find((c) => c.querySelector("h3")?.textContent === "Bici") as HTMLElement;
  }

  it("quien ganó es la misma persona que en el show", async () => {
    const quienes = [GENTE[12] as string, GENTE[0] as string], c = await conGanadores(GENTE, quienes);
    await vi.waitFor(() => expect(enLaTarjeta(c)).toEqual(quienes.map((n) => enElShow(GENTE, n))));
  });

  it("con varias participaciones va una vez, y es la del show. Sin la lista guardada, la de su nombre", async () => {
    const lineas = ["Ana (1/3)", "Ana (2/3)", "Ana (3/3)", "Beto"], c = await conGanadores(lineas, ["Ana (1/3)", "Ana (2/3)"]);
    await vi.waitFor(() => expect(enLaTarjeta(c)).toEqual([enElShow(lineas, "Ana (1/3)")]));
    expect(c.querySelector<HTMLElement>(".vn-escena")?.dataset.cuantos).toBe("1");
    expect(enLaTarjeta(await conGanadores(lineas, ["Ana (1/3)", "Ana (2/3)", "Beto"], "sin su lista"))).toEqual([clave("Ana"), clave("Beto")]);
  });

  it("la figura se busca en la lista recién al ver la tarjeta, y al volver a pintar ya está", async () => {
    const miran: { ver: (e: Element) => void; que: Set<Element> }[] = [];
    vi.stubGlobal("IntersectionObserver", class {
      private que = new Set<Element>();
      constructor(f: (van: { isIntersecting: boolean; target: Element }[], este: unknown) => void) {
        miran.push({ que: this.que, ver: (target) => f([{ isIntersecting: true, target }], this) });
      }
      observe(e: Element): void { this.que.add(e); }
      unobserve(e: Element): void { this.que.delete(e); }
      disconnect(): void { this.que.clear(); }
    });
    const gente = GENTE.map((n) => `${n} Rojas`), gano = gente[4] as string, c = await conGanadores(gente, [gano]), dibujo = escena(c) as HTMLElement;
    expect(enLaTarjeta(c)).toEqual([]);
    expect(dibujo.dataset.cuantos).toBe("1");
    // Solo la de la lista de ahora sigue esperando: las de antes de volver a pintar se soltaron.
    const esperan = await vi.waitFor(() => {
      const van = miran.filter((m) => m.que.has(dibujo));
      expect(van).toHaveLength(1);
      return van;
    });
    esperan[0]?.ver(dibujo);
    await vi.waitFor(() => expect(dibujo.dataset.falta).toBeUndefined());
    expect(enLaTarjeta(c)).toEqual([enElShow(gente, gano)]);
    const h = await import("../history");
    h.renderHistory(YO);
    expect(enLaTarjeta(document.getElementById("hist-list"))).toContain(enElShow(gente, gano));
  });
});
