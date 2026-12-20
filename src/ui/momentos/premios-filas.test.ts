// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../../i18n";
import { filaSinEscribir, filasDeLoEscrito, filasQueNoEntran, frenoDeLasFilas, moverFila, planDeLasFilas, topeDeFilas } from "./premios-filas";

/**
 * Los premios por momentos (#626, tarea 5): un renglón por premio, en orden, y cada renglón es un ganador. Los renglones
 * escriben en lo de siempre (`#prize`, `#prize-lugares` y `#nw`), así que el texto sellado es el mismo que da hoy Premios
 * distintos. Con la página de verdad (`index.html`), la lista, el premio y el contador de siempre, y sin red.
 */
const h = vi.hoisted(() => ({ tope: 300 }));
vi.mock("../../stellar/config", async (orig) => ({ ...(await orig<typeof import("../../stellar/config")>()), topeDeGanadores: () => h.tope }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;

const DIEZ = ["Ana Rojas", "Beto Mamani", "Carla Suarez", "Diego Flores", "Elena Condori", "Franco Ibanez", "Gina Vargas", "Hugo Apaza", "Ines Tapia", "Juan Choque"];

let momentos: typeof import("./momentos") | null = null;

/** Escribe la lista en el cuadro, como el teclado. */
function escribirLista(nombres: readonly string[]): void {
  const ta = $<HTMLTextAreaElement>("ta");
  ta.value = nombres.join("\n");
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  momentos?.refrescarMomentos();
}

/** La herramienta como la arma `main.ts`: la lista, el premio, el contador y, con la bandera, los momentos en los premios. */
async function montar(o: { bandera?: boolean; nombres?: readonly string[] } = {}) {
  const bandera = o.bandera ?? true;
  vi.resetModules();
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", "/#sortear");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  if (bandera) document.body.dataset.ficha = "momentos";
  (await import("../../i18n")).setLang("es");
  const p = await import("../participants");
  const pr = await import("../premios");
  const g = await import("../ganadores");
  p.bindParticipants();
  pr.montarPremios();
  g.montarGanadores();
  p.renderNames();
  escribirLista(o.nombres ?? DIEZ);
  if (bandera) {
    momentos = await import("./momentos");
    momentos.montarMomentos();
    momentos.irAlMomento("premios");
  }
  return { pr, g };
}

const freno = (): HTMLElement => $("momento-premios-freno");
const seguir = (): HTMLButtonElement => $<HTMLButtonElement>("momento-premios-seguir");

const filas = (): HTMLInputElement[] => [...document.querySelectorAll<HTMLInputElement>("#momento-premios-filas input")];

/** Escribe en un renglón, como el teclado. */
function escribirFila(i: number, texto: string): void {
  const f = filas()[i] as HTMLInputElement;
  f.value = texto;
  f.dispatchEvent(new Event("input", { bubbles: true }));
}

const otroPremio = (): void => $("momento-otro-premio").click();

/** Tres renglones: Termo, Gorra y Bici. */
function tresPremios(): void {
  escribirFila(0, "Termo");
  otroPremio();
  escribirFila(1, "Gorra");
  otroPremio();
  escribirFila(2, "Bici");
}

/** Cambiar del renglón `n` (desde 1): abre el menú centrado con Subir, Bajar y Sacar. */
const cambiar = (n: number): HTMLButtonElement => $<HTMLButtonElement>(`momento-premio-${n}-cambiar`);
const menuDelPremio = (): HTMLDialogElement => $<HTMLDialogElement>("momento-premio-menu");
/** Elige `op` (subir, bajar o sacar) en el menú de Cambiar del renglón `n`. */
function elegir(n: number, op: "subir" | "bajar" | "sacar"): void {
  cambiar(n).click();
  $(`momento-premio-op-${op}`).click();
}

const tecla = (el: HTMLElement, key: string, altKey = false): boolean => {
  return el.dispatchEvent(new KeyboardEvent("keydown", { key, altKey, bubbles: true, cancelable: true }));
};
/** Alt más una flecha: el atajo de Cambiar para mover el renglón sin abrir el menú. */
const conAlt = (el: HTMLElement, key: string): boolean => tecla(el, key, true);

beforeEach(() => {
  h.tope = 300;
  document.body.innerHTML = "";
});
afterEach(() => {
  momentos?.desmontarMomentos();
  momentos = null;
  delete document.body.dataset.ficha;
  document.body.innerHTML = "";
});

describe("lo que los renglones escriben, sin página", () => {
  it("cada renglón es un ganador, y el primero va al cuadro de siempre", () => {
    expect(planDeLasFilas(["Termo", "Gorra", "Bici"])).toEqual({ ganadores: 3, primero: "Termo", lugares: ["Gorra", "Bici"], iguales: false });
  });

  it("todos iguales son el premio único de siempre, con tantos ganadores como renglones", () => {
    expect(planDeLasFilas(["Vale", " Vale ", "Vale"])).toEqual({ ganadores: 3, primero: "Vale", lugares: ["", ""], iguales: true });
    expect(planDeLasFilas([])).toEqual({ ganadores: 1, primero: "", lugares: [], iguales: true });
  });

  it("lo escrito en la página vuelve a ser renglones", () => {
    expect(filasDeLoEscrito("Vale", [], 3)).toEqual(["Vale", "Vale", "Vale"]);
    expect(filasDeLoEscrito("Termo", ["Gorra", "Bici", "sobra"], 3)).toEqual(["Termo", "Gorra", "Bici"]);
    expect(filasDeLoEscrito("Termo", ["", "Bici"], 3)).toEqual(["Termo", "", "Bici"]);
    expect(filasDeLoEscrito("", [], 0)).toEqual([""]);
  });

  it("uno por persona y nunca más que la red", () => {
    expect(topeDeFilas(10, 32)).toBe(10);
    expect(topeDeFilas(500, 32)).toBe(32);
    expect(topeDeFilas(0, 32)).toBe(1);
  });

  it("mover cambia el orden, y fuera de la lista no hace nada", () => {
    expect(moverFila(["a", "b", "c"], 1, 0)).toEqual(["b", "a", "c"]);
    expect(moverFila(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moverFila(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
  });

  it("el renglón que no entra en lo que se sella es el primero que queda fuera, y con todos iguales son todos", () => {
    const largo = "🎁".repeat(41);
    expect(filasQueNoEntran(["Termo", largo, "Bici"], "es")).toEqual([1]);
    expect(filasQueNoEntran(["Termo", "Gorra"], "es")).toEqual([]);
    expect(filasQueNoEntran([largo, largo], "es")).toEqual([0, 1]);
  });

  it("un renglón vacío entre premios escritos frena, y todos vacíos es el sorteo sin premio de siempre", () => {
    expect(filaSinEscribir(["Bici", ""])).toBe(1);
    expect(filaSinEscribir(["", "Termo"])).toBe(0);
    expect(filaSinEscribir(["Bici", " ", ""])).toBe(1);
    expect(filaSinEscribir(["", "", ""])).toBeNull();
    expect(filaSinEscribir([""])).toBeNull();
    expect(filaSinEscribir(["Termo", "Gorra"])).toBeNull();
  });

  it("lo que frena, de lo más grave a lo menos: la cantidad, el largo y el renglón vacío", () => {
    const largo = "🎁".repeat(41);
    expect(frenoDeLasFilas(["a", "b", "c"], 2, 300, "es")).toEqual({ clave: "momFrenoPersonas", n: 2 });
    expect(frenoDeLasFilas(["a", "b", "c"], 10, 2, "es")).toEqual({ clave: "momFrenoRed", n: 2 });
    expect(frenoDeLasFilas(["Termo", largo, ""], 10, 300, "es")).toEqual({ clave: "momFrenoLargo", n: 2 });
    expect(frenoDeLasFilas(["Termo", "", "Bici"], 10, 300, "es")).toEqual({ clave: "momFrenoVacio", n: 2 });
    expect(frenoDeLasFilas(["Termo", "Gorra"], 10, 300, "es")).toBeNull();
    expect(frenoDeLasFilas([""], 10, 300, "es")).toBeNull();
  });
});

describe("¿Qué se sortea?, con la página de verdad", () => {
  it("tres renglones dan tres ganadores y el mismo texto sellado que hoy da Premios distintos", async () => {
    const { pr } = await montar();
    expect(filas().length).toBe(1);
    tresPremios();
    expect($<HTMLInputElement>("nw").value).toBe("3");
    const sellado = pr.premioActual();
    expect(sellado).toBe("1.er premio: Termo, 2.º premio: Gorra, 3.er premio: Bici");
    expect($("momento-premios-seguir").textContent).toBe("Seguir con 3 premios");

    // El camino de hoy, sin la bandera: Ganan 3, Premios distintos y un premio en cada lugar.
    momentos?.desmontarMomentos();
    momentos = null;
    const hoy = await montar({ bandera: false });
    $("nw-mas").click();
    $("nw-mas").click();
    $("btn-premios-lugar").click();
    const prize = $<HTMLInputElement>("prize");
    prize.value = "Termo";
    prize.dispatchEvent(new Event("input", { bubbles: true }));
    for (const [lugar, premio] of [[2, "Gorra"], [3, "Bici"]] as const) {
      const campo = document.querySelector<HTMLInputElement>(`#prize-lugares input[data-lugar="${lugar}"]`) as HTMLInputElement;
      campo.value = premio;
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    }
    expect(hoy.pr.premioActual()).toBe(sellado);
  });

  it("todos iguales dan el premio único de siempre", async () => {
    const { pr } = await montar();
    escribirFila(0, "Vale");
    otroPremio();
    otroPremio();
    expect(filas().map((f) => f.value)).toEqual(["Vale", "Vale", "Vale"]);
    expect($<HTMLInputElement>("nw").value).toBe("3");
    expect(pr.premioActual()).toBe("Vale");
    expect($<HTMLInputElement>("prize").value).toBe("Vale");
    expect([...document.querySelectorAll<HTMLInputElement>("#prize-lugares input")].every((i) => i.value === "")).toBe(true);
  });

  it("Otro premio trae el texto del anterior, ya marcado para cambiarlo", async () => {
    await montar();
    escribirFila(0, "Termo");
    otroPremio();
    const nuevo = filas()[1] as HTMLInputElement;
    expect(nuevo.value).toBe("Termo");
    expect(document.activeElement).toBe(nuevo);
    expect([nuevo.selectionStart, nuevo.selectionEnd]).toEqual([0, 5]);
  });

  it("cada renglón dice su lugar y lleva un solo botón con palabra, Cambiar, que abre Subir, Bajar y Sacar", async () => {
    const { pr } = await montar();
    tresPremios();
    expect(filas().map((f) => f.getAttribute("aria-label"))).toEqual(["Premio 1 de 3", "Premio 2 de 3", "Premio 3 de 3"]);
    // Un solo botón por renglón: nada de Subir, Bajar y Sacar sueltos.
    const li = filas()[1]?.closest("li") as HTMLElement;
    expect([...li.querySelectorAll("button")].map((b) => b.id)).toEqual(["momento-premio-2-cambiar"]);
    const boton = cambiar(2);
    expect(boton.textContent).toBe("Cambiar");
    expect(boton.getAttribute("aria-label")).toBe("Cambiar el premio 2");
    expect(boton.getAttribute("aria-haspopup")).toBe("dialog");
    expect(boton.getAttribute("aria-expanded")).toBe("false");
    boton.focus();
    boton.click();
    const menu = menuDelPremio();
    expect(menu.tagName).toBe("DIALOG");
    expect(menu.hasAttribute("open")).toBe(true);
    expect(boton.getAttribute("aria-expanded")).toBe("true");
    expect($("momento-premio-menu-t").textContent).toBe("Premio 2: Gorra");
    const ops = [...menu.querySelectorAll<HTMLButtonElement>(".momento-menu-ops > button")];
    expect(ops.map((b) => b.querySelector("b")?.textContent)).toEqual(["Subir", "Bajar", "Sacar"]);
    expect(ops.map((b) => b.querySelector("small")?.textContent)).toEqual(["Se sortea antes", "Se sortea después", "Lo podés deshacer"]);
    expect(ops.every((b) => !b.disabled)).toBe(true);
    expect(document.activeElement).toBe(ops[0]);
    // Escape cierra y el foco vuelve a Cambiar.
    ops[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(menu.hasAttribute("open")).toBe(false);
    expect(document.activeElement).toBe(boton);
    // En las puntas, lo que no aplica está apagado.
    cambiar(1).click();
    expect($<HTMLButtonElement>("momento-premio-op-subir").disabled).toBe(true);
    expect($<HTMLButtonElement>("momento-premio-op-bajar").disabled).toBe(false);
    expect(document.activeElement).toBe($("momento-premio-op-bajar"));
    $("momento-premio-menu-cerrar").click();
    cambiar(3).click();
    expect($<HTMLButtonElement>("momento-premio-op-bajar").disabled).toBe(true);
    $("momento-premio-op-sacar").click();
    expect(menu.hasAttribute("open")).toBe(false);
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Gorra"]);
    expect($<HTMLInputElement>("nw").value).toBe("2");
    expect(pr.premioActual()).toBe("1.er premio: Termo, 2.º premio: Gorra");
    // Con un solo renglón no hay nada que sacar ni mover: Cambiar no está.
    elegir(2, "sacar");
    expect(filas().length).toBe(1);
    expect(cambiar(1).hidden).toBe(true);
    // Los textos con número cambian con el idioma.
    (await import("../../i18n")).setLang("en");
    otroPremio();
    expect(cambiar(2).textContent).toBe("Change");
    expect(cambiar(2).getAttribute("aria-label")).toBe("Change prize 2");
  });

  it("más de 160 bytes en un renglón lo marca con aria-invalid y lo dice", async () => {
    await montar();
    tresPremios();
    escribirFila(1, "🎁".repeat(41));
    const [primero, segundo, tercero] = filas() as [HTMLInputElement, HTMLInputElement, HTMLInputElement];
    expect(segundo.getAttribute("aria-invalid")).toBe("true");
    expect(segundo.getAttribute("aria-describedby")).toBe("prize-largo");
    expect(primero.hasAttribute("aria-invalid")).toBe(false);
    expect(tercero.hasAttribute("aria-invalid")).toBe(false);
    const linea = $("prize-largo");
    expect(linea.hidden).toBe(false);
    expect(linea.textContent).toBe(T.es.prizeNoEntran(true));
    expect($("momento-premios").contains(linea)).toBe(true);
    escribirFila(1, "Gorra");
    expect((filas()[1] as HTMLInputElement).hasAttribute("aria-invalid")).toBe(false);
    expect(linea.hidden).toBe(true);
  });

  it("no hay más premios que personas: Otro premio se apaga y dice por qué", async () => {
    await montar({ nombres: DIEZ.slice(0, 3) });
    escribirFila(0, "Termo");
    otroPremio();
    otroPremio();
    expect(filas().length).toBe(3);
    const otro = $<HTMLButtonElement>("momento-otro-premio");
    expect(otro.disabled).toBe(true);
    expect($("momento-premios-tope").hidden).toBe(false);
    expect($("momento-premios-tope").textContent).toBe("Hay 3 personas");
    otro.click();
    expect(filas().length).toBe(3);
    expect($<HTMLInputElement>("nw").value).toBe("3");
  });

  it("ni más premios que los que admite la red", async () => {
    h.tope = 4;
    await montar();
    escribirFila(0, "Vale");
    for (let i = 0; i < 6; i++) otroPremio();
    expect(filas().length).toBe(4);
    expect($<HTMLButtonElement>("momento-otro-premio").disabled).toBe(true);
    expect($("momento-premios-tope").textContent).toBe("Hasta 4 premios");
    expect($<HTMLInputElement>("nw").value).toBe("4");
  });

  it("si la lista se achica por debajo de los premios, Seguir se apaga y dice debajo qué hacer", async () => {
    await montar({ nombres: DIEZ.slice(0, 3) });
    tresPremios();
    escribirLista(DIEZ.slice(0, 2));
    expect(seguir().disabled).toBe(true);
    expect(seguir().textContent).toBe("Seguir con 3 premios");
    expect(freno().hidden).toBe(false);
    expect(freno().textContent).toBe("Hay 2 personas. Sacá un premio para seguir");
    expect(seguir().getAttribute("aria-describedby")).toBe("momento-premios-freno");
    // La regla tampoco deja pasar: ni el adelante del navegador llega a todo listo.
    momentos?.irAlMomento("listo");
    expect(momentos?.momentoActual()).toBe("premios");
    elegir(3, "sacar");
    expect(seguir().disabled).toBe(false);
    // La región de lo que frena sigue en la página, vacía: así el lector anuncia cuando vuelve a decir algo.
    expect(freno().hidden).toBe(false);
    expect(freno().textContent).toBe("");
  });

  it("un premio que no entra frena Seguir antes del toque, y la regla no deja llegar a todo listo", async () => {
    await montar();
    tresPremios();
    expect(seguir().disabled).toBe(false);
    escribirFila(1, "🎁".repeat(41));
    expect(seguir().disabled).toBe(true);
    expect(freno().textContent).toBe("El premio 2 no entra. Acortalo para seguir");
    seguir().click();
    momentos?.irAlMomento("listo");
    expect(momentos?.momentoActual()).toBe("premios");
    escribirFila(1, "Gorra");
    expect(seguir().disabled).toBe(false);
    seguir().click();
    expect(momentos?.momentoActual()).toBe("listo");
  });

  it("si igual se toca Sellar con un premio que no entra, se vuelve a los premios con el foco en ese renglón", async () => {
    const { pr } = await montar();
    tresPremios();
    escribirFila(1, "🎁".repeat(41));
    momentos?.irAlMomento("lista");
    pr.mostrarQueNoEntran();
    expect(momentos?.momentoActual()).toBe("premios");
    expect(document.activeElement).toBe($("momento-premio-2"));
  });

  it("un renglón vacío entre premios escritos frena, y al volver no se rellena solo", async () => {
    await montar();
    escribirFila(0, "Bici");
    otroPremio();
    escribirFila(1, "");
    expect(seguir().disabled).toBe(true);
    expect(freno().textContent).toBe("Falta escribir el premio 2");
    momentos?.irAlMomento("lista");
    momentos?.irAlMomento("premios");
    expect(filas().map((f) => f.value)).toEqual(["Bici", ""]);
    escribirFila(1, "Termo");
    expect(seguir().disabled).toBe(false);
  });

  it("todos los renglones vacíos son el sorteo sin premio de siempre: no frena", async () => {
    await montar();
    otroPremio();
    expect(filas().map((f) => f.value)).toEqual(["", ""]);
    expect(seguir().disabled).toBe(false);
    expect(freno().hidden).toBe(false);
    expect(freno().textContent).toBe("");
  });

  it("con más ganadores pedidos que personas, se arman tantos renglones como personas, como ajustaba el contador", async () => {
    const { g } = await montar({ nombres: DIEZ.slice(0, 4) });
    momentos?.irAlMomento("lista");
    g.ponerGanadores(10);
    momentos?.irAlMomento("premios");
    expect(filas().length).toBe(4);
    expect(seguir().disabled).toBe(false);
  });

  it("con Alt y las flechas sobre Cambiar se reordena, con su anuncio, y el foco sigue al renglón", async () => {
    const { pr } = await montar();
    tresPremios();
    const boton = cambiar(2);
    boton.focus();
    // El atajo está dicho en el botón, para el lector de pantalla.
    expect(boton.getAttribute("aria-keyshortcuts")).toBe("Alt+ArrowUp Alt+ArrowDown");
    conAlt(boton, "ArrowUp");
    expect(filas().map((f) => f.value)).toEqual(["Gorra", "Termo", "Bici"]);
    expect(document.activeElement).toBe(cambiar(1));
    expect($("sig-aviso").textContent).toBe("Gorra, ahora premio 1 de 3");
    expect(pr.premioActual()).toBe("1.er premio: Gorra, 2.º premio: Termo, 3.er premio: Bici");
    // Arriba de todo no hay a dónde subir.
    conAlt(cambiar(1), "ArrowUp");
    expect(filas().map((f) => f.value)).toEqual(["Gorra", "Termo", "Bici"]);
    conAlt(cambiar(1), "ArrowDown");
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Gorra", "Bici"]);
    expect(document.activeElement).toBe(cambiar(2));
    expect($("sig-aviso").textContent).toBe("Gorra, ahora premio 2 de 3");
    // Las flechas no abren el menú.
    expect(menuDelPremio().hasAttribute("open")).toBe(false);
  });

  it("las flechas solas sobre Cambiar no mueven nada ni frenan el desplazamiento de la página", async () => {
    await montar();
    tresPremios();
    for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
      const siguio = tecla(cambiar(2), key);
      expect(siguio, key).toBe(true);
      expect(filas().map((f) => f.value)).toEqual(["Termo", "Gorra", "Bici"]);
    }
    // Alt con las flechas de los costados tampoco: el atajo es solo arriba y abajo.
    expect(conAlt(cambiar(2), "ArrowLeft")).toBe(true);
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Gorra", "Bici"]);
  });

  it("contra el borde, el mismo aviso se vuelve a decir: la región se vacía y se vuelve a escribir", async () => {
    await montar();
    tresPremios();
    conAlt(cambiar(1), "ArrowUp");
    expect($("sig-aviso").textContent).toBe("Termo ya es el premio 1");
    conAlt(cambiar(1), "ArrowUp");
    // Un texto igual no se anuncia: primero se vacía, y enseguida vuelve.
    expect($("sig-aviso").textContent).toBe("");
    await vi.waitFor(() => expect($("sig-aviso").textContent).toBe("Termo ya es el premio 1"));
    // Si otra cosa escribió mientras tanto, no se pisa.
    conAlt(cambiar(1), "ArrowUp");
    $("sig-aviso").textContent = "Otra cosa";
    await new Promise((r) => setTimeout(r, 250));
    expect($("sig-aviso").textContent).toBe("Otra cosa");
  });

  it("con las sugerencias abiertas, apretar un botón no las pliega antes del clic: nada se corre debajo del dedo", async () => {
    await montar();
    escribirFila(0, "Termo");
    otroPremio();
    escribirFila(1, "");
    otroPremio();
    elegir(3, "sacar");
    expect($("momento-premios-deshacer").hidden).toBe(false);
    const fila = filas()[1] as HTMLInputElement;
    fila.focus();
    const caja = $("momento-premio-sugeridos");
    expect(caja.hidden).toBe(false);
    const apretar = (el: HTMLElement): boolean => el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    for (const b of [cambiar(1), cambiar(2), $("momento-otro-premio"), $("momento-premios-deshacer"), seguir()]) {
      expect(apretar(b), b.id).toBe(false);
    }
    expect(caja.hidden).toBe(false);
    // El clic hace lo suyo: Agregar un premio suma el renglón y le pasa el foco.
    $("momento-otro-premio").click();
    expect(filas().length).toBe(3);
    // Sin sugerencias a la vista, apretar un botón es como siempre.
    escribirFila(2, "Bici");
    (filas()[2] as HTMLInputElement).focus();
    expect(caja.hidden).toBe(true);
    expect(apretar(cambiar(1))).toBe(true);
    // Apretar otro renglón le pasa el foco, como siempre.
    expect(apretar(filas()[0] as HTMLInputElement)).toBe(true);
  });

  it("lo que se sacó se dice en el idioma nuevo al cambiar de idioma", async () => {
    await montar();
    tresPremios();
    elegir(2, "sacar");
    expect($("momento-premios-sacado").textContent).toContain("Se sacó Gorra.");
    (await import("../../i18n")).setLang("en");
    expect($("momento-premios-sacado").querySelector("span")?.textContent).toBe("Gorra removed.");
    expect($("momento-premios-deshacer").textContent).toBe("Undo");
    otroPremio();
    escribirFila(2, "");
    elegir(3, "sacar");
    (await import("../../i18n")).setLang("es");
    expect($("momento-premios-sacado").querySelector("span")?.textContent).toBe("Se sacó el premio 3.");
  });

  it("con el dedo o el mouse: Subir y Bajar del menú mueven el renglón y el foco vuelve a su Cambiar", async () => {
    const { pr } = await montar();
    tresPremios();
    elegir(3, "subir");
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Bici", "Gorra"]);
    expect(menuDelPremio().hasAttribute("open")).toBe(false);
    expect(document.activeElement).toBe(cambiar(2));
    expect($("sig-aviso").textContent).toBe("Bici, ahora premio 2 de 3");
    elegir(1, "bajar");
    expect(filas().map((f) => f.value)).toEqual(["Bici", "Termo", "Gorra"]);
    expect(pr.premioActual()).toBe("1.er premio: Bici, 2.º premio: Termo, 3.er premio: Gorra");
    // Botones de 44 px o más, y nada que prometa arrastrar.
    const css = readFileSync(join(process.cwd(), "src/ficha.css"), "utf8");
    expect(css).toContain(".momento-fila-acciones > button { flex: none; min-width: 44px; min-height: 44px; }");
    expect(css).not.toMatch(/momento-fila[^{]*\{[^}]*cursor: grab/);
  });

  it("si un premio trae un dato de una persona, el aviso se ve en su propio renglón, también del 2 en adelante", async () => {
    await montar();
    tresPremios();
    escribirFila(1, "Llamar al 70012345");
    (await import("../premio-publico")).mirarPremio();
    await new Promise((r) => setTimeout(r, 0));
    const linea = $("momento-premio-2-publico");
    expect(linea.textContent).toBe(T.es.premioPublico("numero"));
    expect(linea.getAttribute("role")).toBe("status");
    expect((filas()[1] as HTMLInputElement).getAttribute("aria-describedby")).toBe("momento-premio-2-publico");
    expect($("momento-premio-1-publico").textContent).toBe("");
    expect((filas()[0] as HTMLInputElement).hasAttribute("aria-describedby")).toBe(false);
  });

  it("lo que reemplazan los renglones queda escondido: el cuadro de siempre, sus sugerencias y el contador", async () => {
    await montar();
    expect($("prize").closest<HTMLElement>(".premio-fila")?.hidden).toBe(true);
    expect($("prize-chips").hidden).toBe(true);
    expect($("ganadores-control").hidden).toBe(true);
    expect($("momento-premios").contains($("momento-premios-filas"))).toBe(true);
  });

  it("si otro código pone el premio (el borrador, la demo), los renglones lo siguen", async () => {
    const { pr, g } = await montar();
    g.ponerGanadores(2);
    pr.ponerPremio("1.er premio: Termo, 2.º premio: Gorra");
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Gorra"]);
  });

  it("sin la bandera no hay renglones y el premio y el contador quedan como siempre", async () => {
    await montar({ bandera: false });
    expect(document.getElementById("momento-premios-filas")).toBeNull();
    expect($("prize-chips").hidden).toBe(false);
    expect($("ganadores-control").hidden).toBe(false);
    expect($("prize").closest<HTMLElement>(".premio-fila")?.hidden).toBe(false);
  });

  it("Enter lleva al renglón que sigue, y en el último a Agregar un premio sin sumar renglones", async () => {
    await montar();
    tresPremios();
    const [primero, , tercero] = filas() as [HTMLInputElement, HTMLInputElement, HTMLInputElement];
    expect(filas().every((f) => f.getAttribute("enterkeyhint") === "next")).toBe(true);
    primero.focus();
    tecla(primero, "Enter");
    expect(document.activeElement).toBe(filas()[1]);
    tercero.focus();
    tecla(tercero, "Enter");
    expect(document.activeElement).toBe($("momento-otro-premio"));
    expect(filas().length).toBe(3);
    // El segundo Enter, ya en Agregar un premio, es el que lo suma (el botón lo toca como un clic).
    otroPremio();
    expect(filas().length).toBe(4);
  });

  it("Sacar no pregunta: dice qué se sacó, el foco va a Deshacer, y Deshacer lo devuelve a su lugar", async () => {
    const { pr } = await montar();
    escribirFila(0, "Bici");
    otroPremio();
    escribirFila(1, "Gorra");
    otroPremio();
    escribirFila(2, "Termo");
    elegir(2, "sacar");
    expect(filas().map((f) => f.value)).toEqual(["Bici", "Termo"]);
    const linea = $("momento-premios-sacado");
    expect(linea.getAttribute("role")).toBe("status");
    expect(linea.textContent).toContain("Se sacó Gorra.");
    const deshacer = $<HTMLButtonElement>("momento-premios-deshacer");
    expect(deshacer.hidden).toBe(false);
    expect(deshacer.textContent).toBe("Deshacer");
    expect(document.activeElement).toBe(deshacer);
    deshacer.click();
    expect(filas().map((f) => f.value)).toEqual(["Bici", "Gorra", "Termo"]);
    expect(document.activeElement).toBe(filas()[1]);
    expect($<HTMLInputElement>("nw").value).toBe("3");
    expect(pr.premioActual()).toBe("1.er premio: Bici, 2.º premio: Gorra, 3.er premio: Termo");
    expect(deshacer.hidden).toBe(true);
    // Un renglón vacío dice su número, y la línea se va con el próximo cambio en los premios.
    otroPremio();
    escribirFila(3, "");
    elegir(4, "sacar");
    expect(linea.textContent).toContain("Se sacó el premio 4.");
    escribirFila(0, "Bici grande");
    expect(deshacer.hidden).toBe(true);
    expect(linea.querySelector("span")?.textContent).toBe("");
  });

  it("el renglón vacío con el foco ofrece lo que se usó antes, marcado, y tocarlo lo escribe ahí sin sacarle el foco", async () => {
    localStorage.setItem("tinkazo.premios", JSON.stringify(["Mochila"]));
    await montar();
    // `montar` limpia el almacenamiento: se guarda de nuevo, antes del foco.
    localStorage.setItem("tinkazo.premios", JSON.stringify(["Mochila"]));
    const fila = filas()[0] as HTMLInputElement;
    expect(fila.placeholder).toBe("Por ejemplo, un termo");
    fila.focus();
    const caja = $("momento-premio-sugeridos");
    expect(caja.hidden).toBe(false);
    expect(fila.closest("li")?.contains(caja)).toBe(true);
    const usado = caja.querySelector<HTMLButtonElement>('button[data-premio="Mochila"]');
    expect(usado?.textContent).toContain("Lo usaste antes");
    // Las sugerencias de siempre también están.
    expect(caja.querySelector('button[data-premio="Termo"]')).not.toBeNull();
    usado?.click();
    expect(fila.value).toBe("Mochila");
    expect($<HTMLInputElement>("prize").value).toBe("Mochila");
    expect(document.activeElement).toBe(fila);
    expect(caja.hidden).toBe(true);
  });

  it("las sugerencias se alcanzan con el teclado: van justo después del renglón y no se van al pasar con Tab", async () => {
    await montar();
    otroPremio();
    const fila = filas()[1] as HTMLInputElement;
    fila.value = "";
    fila.dispatchEvent(new Event("input", { bubbles: true }));
    fila.focus();
    const caja = $("momento-premio-sugeridos");
    expect(caja.hidden).toBe(false);
    // Lo que sigue al renglón en el orden del Tab son las sugerencias, antes que Cambiar.
    expect(fila.nextElementSibling).toBe(caja);
    const [primera, segunda] = [...caja.querySelectorAll<HTMLButtonElement>("button[data-premio]")];
    expect(primera?.type).toBe("button");
    // Tab desde el renglón a la primera sugerencia, y de una sugerencia a la otra: siguen a la vista.
    fila.dispatchEvent(new FocusEvent("blur", { relatedTarget: primera ?? null }));
    expect(caja.hidden).toBe(false);
    primera?.dispatchEvent(new FocusEvent("blur", { relatedTarget: segunda ?? null }));
    expect(caja.hidden).toBe(false);
    // Enter o Espacio sobre un botón lo tocan: elegirla la escribe en ese renglón y el foco vuelve a él.
    segunda?.click();
    expect(fila.value).toBe(segunda?.dataset.premio);
    expect(document.activeElement).toBe(fila);
    expect(caja.hidden).toBe(true);
    // Al salir de las sugerencias a otra cosa, se van.
    fila.value = "";
    fila.dispatchEvent(new Event("input", { bubbles: true }));
    expect(caja.hidden).toBe(false);
    const ultima = [...caja.querySelectorAll<HTMLButtonElement>("button[data-premio]")].at(-1);
    ultima?.dispatchEvent(new FocusEvent("blur", { relatedTarget: cambiar(2) }));
    expect(caja.hidden).toBe(true);
  });

  it("con todos los renglones vacíos vale igual, y la tecla dice que va sin nombre, en los dos idiomas", async () => {
    await montar();
    expect(seguir().textContent).toBe("Seguir sin nombre de premio");
    otroPremio();
    otroPremio();
    expect(seguir().textContent).toBe("Seguir con 3 premios sin nombre");
    expect(seguir().disabled).toBe(false);
    (await import("../../i18n")).setLang("en");
    expect(seguir().textContent).toBe("Continue with 3 unnamed prizes");
    escribirFila(0, "Termo");
    expect(seguir().textContent).not.toContain("unnamed");
  });

  it("Agregar un premio con premios distintos entra vacío y frena hasta que se escriba: nunca un premio repetido sin mirar", async () => {
    await montar();
    escribirFila(0, "Bici");
    otroPremio();
    escribirFila(1, "Gorra");
    otroPremio();
    expect(filas().map((f) => f.value)).toEqual(["Bici", "Gorra", ""]);
    expect(seguir().disabled).toBe(true);
    expect(freno().textContent).toBe("Falta escribir el premio 3");
    // Con todos iguales sigue copiando: cinco vales son escribir Vale una vez.
    escribirFila(0, "Vale");
    escribirFila(1, "Vale");
    escribirFila(2, "Vale");
    otroPremio();
    expect(filas().map((f) => f.value)).toEqual(["Vale", "Vale", "Vale", "Vale"]);
  });

  it("Deshacer de un renglón sacado se olvida al volver a leer los premios de la página", async () => {
    await montar();
    tresPremios();
    elegir(2, "sacar");
    const deshacer = $<HTMLButtonElement>("momento-premios-deshacer");
    expect(deshacer.hidden).toBe(false);
    momentos?.irAlMomento("lista");
    momentos?.irAlMomento("premios");
    expect(deshacer.hidden).toBe(true);
    expect($("momento-premios-sacado").querySelector("span")?.textContent).toBe("");
  });

  it("Deshacer no pasa el tope: si ya no entra otro renglón, no lo suma y dice por qué", async () => {
    await montar();
    tresPremios();
    elegir(3, "sacar");
    expect(filas().length).toBe(2);
    // La red ahora admite dos (el tope cambió sin volver a leer los renglones).
    h.tope = 2;
    momentos?.refrescarMomentos();
    $<HTMLButtonElement>("momento-premios-deshacer").click();
    expect(filas().length).toBe(2);
    expect($<HTMLInputElement>("nw").value).toBe("2");
    expect($("sig-aviso").textContent).toBe("Hasta 2 premios");
  });

  it("en una pantalla angosta se ofrecen cinco sugerencias como mucho, y el teclado y el lector oyen las mismas que se ven", async () => {
    const antes = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("max-width: 899px"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
    try {
      localStorage.setItem("tinkazo.premios", JSON.stringify(["Mochila", "Taza", "Libro"]));
      await montar();
      localStorage.setItem("tinkazo.premios", JSON.stringify(["Mochila", "Taza", "Libro"]));
      (filas()[0] as HTMLInputElement).focus();
      const botones = [...$("momento-premio-sugeridos").querySelectorAll("button[data-premio]")];
      expect(botones.length).toBe(5);
      // Las que se usaron antes van primero, y entran.
      expect(botones.slice(0, 3).map((b) => (b as HTMLElement).dataset.premio)).toEqual(["Mochila", "Taza", "Libro"]);
    } finally {
      window.matchMedia = antes;
    }
    // Ya no las esconde una regla de la hoja de estilos.
    expect(readFileSync(join(process.cwd(), "src/ficha.css"), "utf8")).not.toContain("#momento-premio-sugeridos button:nth-child(n + 6)");
  });

  it("los textos nuevos están en los dos idiomas y siguen la forma de escribir de la casa", () => {
    const claves = [
      "momPremioPh", "momSeguirSinNombre", "momSeguirSinNombres", "momSacado", "momSacadoN",
      "momPremioFila", "momFilaMovida", "momFilaMovidaSola", "momOtroPremio", "momSacar", "momSeguirPremios", "momSeguirPremio", "momHayPersonas", "momHastaPremios",
      "momSubir", "momBajar", "momFrenoPersonas", "momCambiar", "momCambiarPremioAria", "momPremioMenuT", "momPremioMenuTN", "momSubirL", "momBajarL", "momSacarL", "momFrenoRed", "momFrenoVacio", "momFrenoLargo", "momSumados", "momSumadoUno", "momSumadosNinguno",
    ];
    for (const l of ["es", "en"] as const) {
      for (const clave of claves) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}.${clave}`).toBe("string");
        expect(texto as string, `${l}.${clave}`).not.toMatch(/[;«»·—–]/);
        if (l === "en") expect(texto as string, `${l}.${clave}`).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });
});
