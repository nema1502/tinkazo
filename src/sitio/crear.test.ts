// @vitest-environment jsdom
/** Armar una campaña con la cara nueva: la página armada, la ventana del premio y lo que no cambia sin ella. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { caraDelCreador, ponerCaraDelCreador } from "../campana/crear/cara";
import { HORAS_DEL_COMIENZO, crearArmadorDeEmpresa } from "../campana/crear/de-empresa";
import { formularioInicial, type FormularioDeCampana } from "../campana/crear/estado";
import { montarCreador, type Creador, type DepsDelCreador } from "../campana/crear/panel";
import { TEXTOS_CAMPANA } from "../campana/textos";
import { TEXTOS_CREAR_CAMPANA } from "../campana/textos-crear";
import { T } from "../i18n";
import { cascada } from "../ui/ventanas/cascada-prueba";
import { paginaNueva } from "./en-el-build";
import { TEXTOS_SITIO } from "./textos";

const hoja = readFileSync("src/sitio/crear.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const dice = (k: string): string => String(TEXTOS_CREAR_CAMPANA.es[k] ?? TEXTOS_CAMPANA.es[k] ?? T.es[k as keyof typeof T.es] ?? k);
const abiertos: Creador[] = [];
const guardado: string[] = [];

/** El creador de verdad, con lo de afuera de mentira. `enMano`: el premio se escribe y se entrega en el evento. */
function creador(cambios: Partial<FormularioDeCampana> = {}, enMano = false, mas: Partial<DepsDelCreador> = {}): HTMLElement {
  const raiz = document.createElement("div"), f = { ...formularioInicial("America/La_Paz", "abcd"), nombre: "Alcancía Andina", paso: 2 as const, visitado: 2 as const, ...cambios };
  document.body.append(raiz);
  const almacen = { getItem: () => JSON.stringify(f), setItem: (_k: string, v: string) => void guardado.push(v), removeItem: () => undefined } as unknown as Storage;
  const nada = (): void => undefined;
  const deps: DepsDelCreador = {
    tx: dice, dic: (_l, k) => dice(k), idioma: () => "es", ahora: () => Date.UTC(2026, 11, 20, 15), zona: "America/La_Paz", almacen, demo: false, sufijo: () => "abcd",
    achicar: async () => null, leerArchivo: async () => "", validar: async () => ({ ok: true }) as never, descargar: nada, compartir: null, costo: () => null, origen: "https://tinkazo.app", tema: null,
    modo: { nueva: enMano ? "personas-en-mano" : "personas-dolares", archivoConDolares: true },
    cuadro: nada, esperar: (f2) => { f2(); return nada; }, escala: () => nada, ...mas,
  };
  abiertos.push(montarCreador(raiz, deps));
  return raiz;
}
const $ = <E extends HTMLElement = HTMLElement>(q: string): E => {
  const e = document.querySelector<E>(q);
  if (!e) throw new Error(`no está ${q}`);
  return e;
};
const ventana = (): HTMLDialogElement => $<HTMLDialogElement>("#cr-ventana");

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.open = false; };
  Element.prototype.scrollIntoView = () => undefined;
  guardado.length = 0;
  vi.resetModules();
});
afterEach(() => {
  for (const c of abiertos.splice(0)) c.desmontar();
  ponerCaraDelCreador(null);
  document.body.innerHTML = "";
});
/** Prende la cara. El módulo se registra al cargar, y acá se carga una vez por prueba. */
async function prender(): Promise<void> {
  vi.doMock("../campana/crear/cara", () => ({ ponerCaraDelCreador, caraDelCreador, ponerRecorridoDelCreador: () => undefined }));
  const { usarTextos } = await import("../idioma");
  usarTextos({ es: { ...T.es, ...TEXTOS_SITIO.es }, en: { ...T.en, ...TEXTOS_SITIO.en } });
  await import("./crear");
}

describe("la página armada", () => {
  const original = readFileSync(resolve("crear-campana.html"), "utf8"), es = { ...T.es, ...TEXTOS_SITIO.es };
  const doc = new DOMParser().parseFromString(paginaNueva("crear-campana.html", original, { VITE_SITIO_NUEVO: "1" }, es) ?? "", "text/html");

  it("conserva todo lo que busca el código que arma la campaña, y la cara llega antes que él", () => {
    for (const id of ["ccp", "ccp-aviso", "cmp-ejemplo", "l-btn"]) expect(doc.getElementById(id), id).not.toBeNull();
    expect(doc.getElementById("cmp-ejemplo")?.hidden).toBe(true);
    expect([...doc.querySelectorAll("script[src]")].map((s) => s.getAttribute("src"))).toEqual(["/src/sitio/crear.ts", "/src/crear-campana.ts"]);
  });

  it("no trae la hoja de siempre", () => {
    expect([...doc.querySelectorAll("link[rel=stylesheet]")].map((l) => l.getAttribute("href"))).not.toContain("/src/styles.css");
  });
});

describe("sin la cara nueva", () => {
  it("nadie la puso, y el paso del premio es el de siempre: los montos a la vista y ninguna ventana", () => {
    expect(caraDelCreador()).toBeNull();
    const raiz = creador();
    expect(raiz.querySelector(".ccp-cuerpo > #ccp-monto")).not.toBeNull();
    expect(raiz.querySelector("dialog, .cr-escena, #cr-elegir, [data-paso]")).toBeNull();
  });
});

describe("el premio en dólares", () => {
  beforeEach(prender);

  it("se elige en su ventana, y al elegir se cierra y cada persona que gana tiene el suyo", () => {
    creador();
    expect(ventana().open).toBe(false);
    expect($("#cr-elegir").textContent).toBe("Elegir el premio");
    $("#cr-elegir").click();
    expect(ventana().open).toBe(true);
    $("#ccp-monto-40").click();
    expect(ventana().open).toBe(false);
    expect($("#cr-elegir").textContent).toContain("40 dólares digitales");
    expect(document.activeElement?.id).toBe("cr-elegir");
    $("#ccp-ganan-mas").click();
    $("#ccp-ganan-mas").click();
    expect(document.querySelectorAll(".cr-ganan .s-alza")).toHaveLength(3);
    expect(JSON.parse(guardado.at(-1) ?? "{}")).toMatchObject({ monto: 40, ganan: 3 });
  });

  it("Otro sigue en la misma ventana, con su contador, y Listo la cierra", () => {
    creador({ monto: 20 });
    $("#cr-elegir").click();
    $("#ccp-otro").click();
    expect(ventana().open).toBe(true);
    expect(ventana().contains($("#ccp-otro-mas"))).toBe(true);
    $("#ccp-otro-mas").click();
    expect(ventana().open).toBe(true);
    $(".cr-listo").click();
    expect(ventana().open).toBe(false);
    expect(document.activeElement?.id).toBe("cr-elegir");
  });

  it("seguir sin premio abre la ventana donde se elige, y no pasa de paso", () => {
    creador();
    $("#ccp-seguir").click();
    expect(ventana().open).toBe(true);
    expect($("#ccp-titulo").textContent).toBe("El premio");
    // La ventana tapa la barra: el motivo se lee y se oye en ella.
    const falta = ventana().querySelector<HTMLElement>('[role="alert"]');
    expect(falta?.textContent).toBe("Elegí cuánto se lleva cada persona.");
    // Con el teclado se sigue desde un monto, y no desde el renglón que los junta.
    expect(document.activeElement?.matches(".ccp-montos > button.ccp-monto")).toBe(true);
    $(".cr-listo").click();
    $("#cr-elegir").click();
    expect(falta?.textContent).toBe("");
  });

  it("Otro y cada toque de + dejan la ventana donde estaba, aunque el botón no tenga el foco, y el contador a la vista", async () => {
    const vistos: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { vistos.push(this.className); };
    creador({ monto: 20 });
    $("#cr-elegir").click();
    // En el iPhone tocar un botón no le da el foco.
    (document.activeElement as HTMLElement).blur();
    $(".cr-v-cuerpo").scrollTop = 130;
    $("#ccp-otro").click();
    await Promise.resolve();
    expect($(".cr-v-cuerpo").scrollTop).toBe(130);
    expect(vistos).toContain("ccp-otro-fila");
    $(".cr-v-cuerpo").scrollTop = 180;
    const antes = $(".cr-v-cuerpo");
    $("#ccp-otro-mas").click();
    await Promise.resolve();
    expect($(".cr-v-cuerpo")).not.toBe(antes);
    expect($(".cr-v-cuerpo").scrollTop).toBe(180);
  });

  it("en el último paso el total va antes que el dibujo de quienes ganan", () => {
    creador({ paso: 6, visitado: 6, monto: 40, ganan: 3 });
    const gente = $(".cr-ganan"), total = $(".ccp-resumen .ccp-total");
    expect(gente.querySelectorAll(".s-alza")).toHaveLength(3);
    expect(total.compareDocumentPosition(gente) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("al cambiar de paso se empieza arriba, y al tocar algo del mismo paso no se mueve", () => {
    creador({ monto: 20 });
    const seccion = $(".ccp-paso"), columna = $(".ccp-col");
    seccion.scrollTop = columna.scrollTop = 90;
    $("#ccp-ganan-mas").click();
    expect([seccion.scrollTop, columna.scrollTop]).toEqual([90, 90]);
    $("#ccp-seguir").click();
    expect(seccion.dataset.paso).toBe("3");
    expect([seccion.scrollTop, columna.scrollTop]).toEqual([0, 0]);
  });

  it("todos los montos de siempre siguen, con el mismo nombre", () => {
    creador();
    expect([...ventana().querySelectorAll(".ccp-monto")].map((b) => b.textContent)).toEqual(["5", "10", "20", "40", "50", "100", "200", "Otro"]);
  });
});

describe("lo que una empresa entiende al entrar", () => {
  beforeEach(prender);
  afterEach(() => vi.unstubAllEnvs());
  it("el primer paso dice qué es, pegado al título y antes de lo que se llena, y los otros no lo repiten", () => {
    creador({ paso: 1 });
    expect($(".ccp-que-es").textContent).toBe("Tu gente se anota gratis con tu QR y el sorteo sale con tu marca.");
    expect($("#ccp-titulo").nextElementSibling).toBe($(".ccp-que-es"));
    expect($(".ccp-que-es").nextElementSibling).toBe($(".ccp-cuerpo"));
    document.body.innerHTML = "";
    creador();
    expect(document.querySelector(".ccp-que-es")).toBeNull();
  });

  it("donde se elige el premio dice que son dólares digitales y qué es uno", () => {
    creador();
    expect($("#cr-ventana-t").textContent).toBe("Cada persona que gana se lleva, en dólares digitales");
    expect($(".ccp-dolar").textContent).toBe("Un dólar digital equivale a un dólar. Quien gana lo recibe en su cuenta de Tinkazo.");
    $("#ccp-monto-40").click();
    expect($("#cr-elegir").textContent).toContain("Cada persona que gana se lleva40 dólares digitales");
  });

  it("quien quiere sortear un producto tiene a dónde ir, y con el premio en mano a un toque no hace falta", () => {
    creador();
    const enlace = $<HTMLAnchorElement>("#ccp-producto");
    expect(enlace.textContent).toBe("¿Sorteás un producto, una licencia o un curso? Usá tu lista.");
    expect(enlace.getAttribute("href")).toBe("/sorteo-para-eventos.html");
    expect(readFileSync(resolve("sorteo-para-eventos.html"), "utf8")).toContain("<main");
    document.body.innerHTML = "";
    creador({}, false, { pasarDeModo: { aEnMano: "/crear-campana.html?identidad=persona", aDolares: "/crear-campana.html" } });
    expect(document.querySelector("#ccp-producto")).toBeNull();
    expect(document.querySelectorAll("#ccp-pasar-modo")).toHaveLength(1);
  });
});

describe("el premio en mano", () => {
  beforeEach(prender);

  it("se toca un dibujo y queda escrito, y también se puede escribir otro", () => {
    creador({}, true);
    $("#cr-elegir").click();
    const mochila = [...document.querySelectorAll<HTMLButtonElement>(".cr-cosa")].find((b) => b.textContent === "Mochila");
    mochila?.click();
    expect(ventana().open).toBe(false);
    expect($<HTMLInputElement>("#ccp-premio-mano").value).toBe("Mochila");
    expect(JSON.parse(guardado.at(-1) ?? "{}").premioEnMano).toBe("Mochila");
    // Los dólares digitales no se entregan en mano.
    expect([...document.querySelectorAll(".cr-cosa")].map((b) => b.textContent)).not.toContain("USDC");
  });

  it("con los montos de un toque de una empresa, Otro premio abre derecho los dibujados", () => {
    creador({}, true, { empresa: { crear: crearArmadorDeEmpresa, comienzo: HORAS_DEL_COMIENZO } });
    expect(ventana().open).toBe(false);
    $("#ccp-mano-otro").click();
    expect(ventana().open).toBe(true);
    [...document.querySelectorAll<HTMLButtonElement>(".cr-cosa")].find((b) => b.textContent === "Mochila")?.click();
    expect(ventana().open).toBe(false);
    expect($<HTMLInputElement>("#ccp-premio-mano").value).toBe("Mochila");
    expect($("#ccp-premio-mano").closest("[hidden]")).toBeNull();
  });
});

describe("la ventana de los premios", () => {
  beforeEach(prender);
  const marcadas = (): string[] => [...document.querySelectorAll('.cr-cosa[aria-pressed="true"]')].map((b) => b.textContent ?? "");

  it("en mano, al volver a abrirla está marcado lo que dice el campo ahora", () => {
    creador({}, true);
    $("#cr-elegir").click();
    expect(marcadas()).toEqual([]);
    [...document.querySelectorAll<HTMLButtonElement>(".cr-cosa")].find((b) => b.textContent === "Mochila")?.click();
    $("#cr-elegir").click();
    expect(marcadas()).toEqual(["Mochila"]);
    expect(document.activeElement?.textContent).toBe("Mochila");
    $(".cr-listo").click();
    // Y si después se escribe otra cosa, ya no queda ninguno.
    const campo = $<HTMLInputElement>("#ccp-premio-mano");
    campo.value = "Una torta";
    campo.dispatchEvent(new Event("input", { bubbles: true }));
    $("#cr-elegir").click();
    expect(marcadas()).toEqual([]);
  });

  it("en un navegador sin ventanas propias también se abre y se cierra", () => {
    const p = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
    delete p.showModal;
    delete p.close;
    const abre = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "open");
    // Ahí el elemento es uno cualquiera: no hay `open`, solo el atributo.
    Object.defineProperty(HTMLDialogElement.prototype, "open", { configurable: true, get: () => undefined });
    try {
      creador({ monto: 20 });
      expect(ventana().hasAttribute("open")).toBe(false);
      $("#cr-elegir").click();
      expect(ventana().hasAttribute("open")).toBe(true);
      $(".cr-listo").click();
      expect(ventana().hasAttribute("open")).toBe(false);
    } finally {
      if (abre) Object.defineProperty(HTMLDialogElement.prototype, "open", abre);
    }
    expect(hoja).toContain(".cr-ventana:not([open]) { display: none; }");
  });
});

describe("la hoja", () => {
  it("en Las bases, en la compu, el cartel con la marca va al costado, y en el celular el lugar es del texto", async () => {
    await prender();
    creador({ nombre: "Café del Prado", paso: 5, visitado: 5, monto: 40 });
    const paso = document.querySelector('[data-paso="5"]') as HTMLElement;
    expect(paso.querySelector(".cr-marca")?.textContent).toContain("Café del Prado");
    expect(paso.querySelector(".cr-marca")?.getAttribute("aria-hidden")).toBe("true");
    // Va después del texto: en la página sigue siendo lo primero.
    expect(paso.querySelector(".ccp-cuerpo")?.lastElementChild?.classList.contains("cr-marca")).toBe(true);
    expect(hoja).toContain('.s-crear [data-paso="5"] .cr-marca { display: none; }');
    const compu = hoja.slice(hoja.indexOf('.s-crear [data-paso="5"] .cr-marca { display: none; }'));
    expect(compu).toMatch(/@media \(min-width: 1200px\) and \(min-height: 521px\) \{\s*\.s-crear \[data-paso="5"\] \.ccp-cuerpo \{ position: relative; padding-right:/);
  });

  it.each([521, 600, 720, 768, 900, 1080, 2160])("en Las bases el cartel entra en su lugar, al costado del texto, también con la marca más larga y con logo (%i de alto)", async (alto) => {
    await prender();
    creador({ nombre: "Cooperativa Multiactiva de la Zona Norte", paso: 5, visitado: 5, monto: 40 }).classList.add("s-crear");
    const paso = document.querySelector('[data-paso="5"]') as HTMLElement, letrero = paso.querySelector(".cr-letrero") as HTMLElement, lleva = paso.querySelector<HTMLElement>(".s-lleva") as HTMLElement;
    letrero.append(document.createElement("img"));
    for (const ancho of [1200, 1366, 1920, 3840]) {
      const mira = cascada(["src/sitio/piezas.css", "src/sitio/crear.css"], { ancho, alto }), px = (e: Element, que: string): number => Number.parseFloat(mira(e, que) ?? "");
      const marca = paso.querySelector(".cr-marca") as HTMLElement, [, chico, svh, grande] = (/^clamp\((\d+)px, (\d+)svh, (\d+)px\)$/.exec(mira(marca, "width") ?? "") ?? []).map(Number) as number[];
      const mide = Math.min(Number(grande), Math.max(Number(chico), (Number(svh) * alto) / 100));
      // El centro del cartel, desde el borde de la figura: donde va el premio, y ahí adentro lo suyo.
      const centro = (mide * (Number.parseFloat(lleva.style.left) + (Number.parseFloat(lleva.style.width) * px(letrero, "left")) / 100)) / 100;
      const tope = Number(/([\d.]+)px/.exec(mira(letrero, "max-width") ?? "")?.[1]), img = letrero.querySelector("img") as Element, aire = 2 * Number.parseFloat(mira(letrero, "padding-inline") ?? "18");
      expect(tope).toBeGreaterThan(0);
      expect(px(img, "max-width") + aire).toBeLessThanOrEqual(tope);
      // Desde la derecha: el cartel empieza después de donde termina el texto, y no se sale por el otro lado.
      expect(px(marca, "right") + mide - centro + tope / 2, `${ancho}`).toBeLessThanOrEqual(px(paso.querySelector(".ccp-cuerpo") as Element, "padding-right") - 8);
      expect(px(marca, "right") + mide - centro - tope / 2, `${ancho}`).toBeGreaterThanOrEqual(0);
    }
  });

  it("la página mide lo que se ve: la barra con Seguir no queda debajo de la del navegador", () => {
    // `body.sitio` pide 100vh de alto mínimo, que en el celular es más que lo visible, y acá la página no se corre.
    expect(readFileSync("src/sitio/base.css", "utf8")).toMatch(/body\.sitio \{[^}]*min-height: 100vh/);
    expect(hoja).toMatch(/\.s-crear \{[^}]*height: 100dvh; overflow: hidden;/);
    expect(hoja).toMatch(/body\.sitio\.s-crear \{ min-height: 0; \}/);
  });

  it("con poco alto se corre la columna entera, y la barra queda abajo sin comerse el resumen", () => {
    // Va después de la hoja de la compu, que tiene el mismo peso: un celular acostado puede medir más de 900 de ancho.
    const bajo = hoja.slice(hoja.lastIndexOf("@media (max-height: 520px) {"));
    expect(hoja.indexOf(bajo)).toBeGreaterThan(hoja.lastIndexOf("@media (min-width: 900px)"));
    expect(bajo).toMatch(/\.ccp-col \{ overflow: hidden auto;/);
    expect(bajo).toMatch(/\.ccp-paso \{ flex: 1 0 auto; overflow: visible; \}/);
    expect(bajo).toMatch(/\.ccp-accion \{ position: sticky; bottom: 0;/);
    // Sin el cartel, el paso de la marca no le guarda su columna: los colores quedaban de 18 px.
    expect(bajo).toMatch(/\[data-paso="1"\] \.ccp-cuerpo \{ display: flex; \}/);
  });

  it("con la cinta de versión nueva adentro de la cabecera, los pasos bajan lo que ella mide", () => {
    expect(hoja).toMatch(/--cr-arriba: calc\([^;]*var\(--cinta-cabecera-alto, 0px\)/);
    expect(hoja).toMatch(/\.s-crear main \{[^}]*padding-top: var\(--cr-arriba\)/);
  });

  it("Escribinos y Quitar se ven como botones sin pasarles por encima", () => {
    const como = /\.s-crear :is\(\.ccp-correo, \.ccp-logo \.ccp-enlace, \.ccp-fila \.ccp-enlace\) \{([^}]*)\}/.exec(hoja)?.[1] ?? "";
    expect(como).toContain("background: var(--s-boton)");
    expect(como).toContain("box-shadow: 0 4px 0 var(--s-canto-boton)");
  });

  it("en el celular, Ver cómo queda va encima de la cabecera: Volver se ve y se toca", () => {
    const nivel = (donde: string, cual: RegExp): number => Number(/z-index: (\d+)/.exec(cual.exec(donde)?.[1] ?? "")?.[1] ?? NaN);
    const cabecera = nivel(readFileSync("src/sitio/marco.css", "utf8"), /\.s-cab \{([^}]*)\}/);
    expect(cabecera).toBeGreaterThan(0);
    expect(nivel(hoja, /\.ccp-vista\.ccp-vista-abierta \{([^}]*)\}/)).toBeGreaterThan(cabecera);
    // Antes de que se abra con todo atrás apagado (en un navegador viejo), la ventana de los premios tampoco queda debajo.
    expect(nivel(hoja, /\.cr-ventana \{([^}]*)\}/)).toBeGreaterThan(cabecera);
    // Y ninguno de los que la contienen abre un nivel propio, que la dejaría debajo igual.
    for (const caja of [/\.s-crear \.ccp \{([^}]*)\}/, /\.s-crear main \{([^}]*)\}/]) {
      expect(caja.exec(hoja)?.[1]).toContain("position: relative");
      expect(caja.exec(hoja)?.[1]).not.toMatch(/z-index|transform|filter|isolation|opacity/);
    }
  });

  it("los puntos de la espera de Compartir la foto se ven: esta página no trae la hoja de siempre", () => {
    expect(readFileSync("src/ui/pantalla-compartir.ts", "utf8")).toContain('class="cortina-puntos"');
    expect(hoja).toMatch(/\.cortina-puntos \{ display: flex;/);
    const punto = /\.cortina-puntos i \{([^}]*)\}/.exec(hoja)?.[1] ?? "";
    expect(punto).toMatch(/width: \d+px; height: \d+px;.*background: var\(--ink\)/);
    // La animación también está en esta hoja.
    expect(hoja).toContain(`@keyframes ${/animation: (\S+)/.exec(punto)?.[1]} {`);
  });

  it("en la compu, Ver cómo queda y Volver no están: el celular de la gente ya se ve al lado", () => {
    const compu = hoja.slice(hoja.indexOf("@media (min-width: 900px) {"));
    const esconde = compu.indexOf(".s-crear .ccp-ver-vista, .s-crear .ccp-volver { display: none; }");
    expect(esconde).toBeGreaterThan(0);
    // Mismo peso que la que los muestra, así que tiene que ir después, y nadie los vuelve a mostrar.
    expect(compu.slice(esconde + 70)).not.toMatch(/ccp-(?:ver-vista|volver|secundario)[^{}]*\{[^}]*display/);
    expect(hoja.slice(0, hoja.indexOf(compu))).toMatch(/\.s-crear \.ccp-secundario,[^{]*\{\s*display: inline-flex/);
  });
});

describe("la marca", () => {
  beforeEach(prender);

  it("el cartel dice el nombre mientras se escribe, siempre como texto", () => {
    creador({ paso: 1, nombre: "" });
    expect($(".cr-letrero").textContent).toBe("Tu marca");
    const campo = $<HTMLInputElement>("#ccp-nombre");
    campo.value = "<b>Café</b>";
    campo.dispatchEvent(new Event("input"));
    expect($(".cr-letrero").textContent).toBe("<b>Café</b>");
    expect($(".cr-letrero").querySelector("b")).toBeNull();
  });
});
