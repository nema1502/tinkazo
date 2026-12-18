// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { MAX_WINNERS } from "../protocol/select";
import { ATAJOS, acotar, atajosHasta } from "./ganadores";

/**
 * Cuántos ganan: el contador con botones y atajos (`ganadores.ts`) y su lugar en `index.html`.
 *
 * El markup es el de verdad: se saca de `index.html` el control que va junto a Sellar la lista y se prueba sin navegador.
 */

const h = vi.hoisted(() => ({ tope: 300 }));
vi.mock("../stellar/config", async (orig) => ({ ...(await orig<typeof import("../stellar/config")>()), topeDeGanadores: () => h.tope }));

// La raíz del proyecto: con jsdom `import.meta.url` no es una URL de archivo.
const html = readFileSync(join(process.cwd(), "index.html"), "utf8");
const control = (): string => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.getElementById("ganadores-control")?.outerHTML ?? "";
};

const campo = (): HTMLInputElement => document.getElementById("nw") as HTMLInputElement;
const nota = (): HTMLElement => document.getElementById("nw-nota") as HTMLElement;
const chip = (n: number): HTMLButtonElement => document.querySelector(`#nw-atajos button[data-n="${n}"]`) as HTMLButtonElement;
/** Pone un valor por código, como hacen el borrador y los auditores, y avisa con `input`. */
const escribir = (valor: string): void => {
  campo().value = valor;
  campo().dispatchEvent(new Event("input", { bubbles: true }));
};
const salir = (): void => {
  campo().dispatchEvent(new Event("change", { bubbles: true }));
};

describe("el contador en index.html", () => {
  beforeEach(() => {
    document.body.innerHTML = control();
  });

  it("se maneja con menos y más, nunca escribiendo un número, y conserva el tope del protocolo", () => {
    expect(campo().tagName).toBe("INPUT");
    expect(campo().type).toBe("hidden");
    expect(document.querySelector("#ganadores-control input:not([type='hidden'])")).toBeNull();
    expect(document.querySelector("select#nw")).toBeNull();
    expect(campo().min).toBe("1");
    expect(campo().max).toBe(String(MAX_WINNERS));
    expect(campo().value).toBe("1");
    expect(document.getElementById("nw-valor")?.textContent).toBe("1");
    for (const id of ["nw-menos", "nw-mas"]) {
      const b = document.getElementById(id) as HTMLButtonElement;
      expect(b.type).toBe("button");
      expect(b.getAttribute("data-i-aria")).toBe(id === "nw-menos" ? "winnersMenos" : "winnersMas");
    }
    // El rótulo nombra también al grupo de botones para el lector de pantalla.
    expect(document.querySelector('label[for="nw"]')?.getAttribute("data-i")).toBe("winnersUno");
    expect(document.querySelector(".nw-contador")?.getAttribute("data-i-aria")).toBe("winnersGrupo");
  });

  it("está fuera del pliegue, y hasta la única acción principal solo hay lo que se va a sellar", () => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const ganadores = doc.getElementById("ganadores-control") as HTMLElement;
    const sellar = doc.getElementById("btn-freeze") as HTMLButtonElement;
    expect(doc.getElementById("mas-opciones")?.contains(ganadores)).toBe(false);
    const entre: string[] = [];
    // Después de cuántos ganan, la escena del juego (un dibujo), Más opciones, cerrado, y la tecla. Arriba de ella, lo que sale
    // solo si algo falla o hay que decidirlo, y nace escondido.
    const tecla = doc.getElementById("tecla") as HTMLElement;
    const hasta: string[] = [];
    for (let e = ganadores.nextElementSibling; e && e !== tecla; e = e.nextElementSibling) hasta.push(e.id);
    expect(hasta).toEqual(["ficha-escena", "mas-opciones"]);
    expect(doc.getElementById("ficha-escena")?.getAttribute("aria-hidden")).toBe("true");
    expect(doc.getElementById("mas-opciones")?.hasAttribute("open")).toBe(false);
    for (let e = tecla.firstElementChild; e && e !== sellar.parentElement; e = e.nextElementSibling) {
      const linea = (e.matches(".tecla-cupo") ? e.firstElementChild : e) as HTMLElement;
      entre.push(linea.id);
      expect(linea.style.display, linea.id).toBe("none");
    }
    expect(entre).toEqual(["seal-status", "red-estado", "sellar-modo", "cupo-linea", "sellar-resumen"]);
    // Y debajo no hay nada a la vista: solo lo que nace escondido, con display none o con hidden (la línea de los términos).
    for (let e = sellar.parentElement?.nextElementSibling; e; e = e.nextElementSibling) {
      const el = e as HTMLElement;
      expect(el.hidden || el.style.display === "none", e.id).toBe(true);
    }
    expect(sellar.parentElement?.querySelectorAll(".primary")).toHaveLength(1);
    expect(sellar.classList.contains("primary")).toBe(true);
  });

  it("trae los atajos de lo común: 3, 5 y 10, en ese orden, escondidos de entrada, y ninguno pasa del tope", () => {
    const enHtml = [...document.querySelectorAll<HTMLButtonElement>("#nw-atajos button")].map((b) => Number(b.dataset.n));
    expect(enHtml).toEqual([...ATAJOS]);
    expect(ATAJOS).toEqual([3, 5, 10]);
    expect(Math.max(...enHtml)).toBeLessThanOrEqual(MAX_WINNERS);
    for (const b of document.querySelectorAll<HTMLButtonElement>("#nw-atajos button")) {
      expect(b.type).toBe("button");
      expect(b.textContent).toBe(b.dataset.n);
    }
    // Quien sortea uno no los ve nunca.
    expect((document.getElementById("nw-atajos") as HTMLElement).hidden).toBe(true);
    expect(chip(5).getAttribute("aria-pressed")).toBe("false");
  });

  it("los botones, los atajos y el aviso tienen texto en español y en inglés", () => {
    const aria = document.getElementById("nw-atajos")?.getAttribute("data-i-aria") ?? "";
    for (const l of ["es", "en"] as const) {
      expect(typeof T[l][aria], `${l}.${aria}`).toBe("string");
      expect(typeof T[l].winnersMenos, `${l}.winnersMenos`).toBe("string");
      expect(typeof T[l].winnersMas, `${l}.winnersMas`).toBe("string");
      expect(T[l].winnersTope, `${l}.winnersTope`).toContain("{n}");
    }
    expect(nota().hidden).toBe(true);
  });
});

describe("acotar: el número que queda", () => {
  it("un entero entre 1 y el tope, venga lo que venga del campo", () => {
    expect(acotar("7")).toBe(7);
    expect(acotar(" 12 ")).toBe(12);
    expect(acotar("100")).toBe(100);
    expect(acotar("301")).toBe(MAX_WINNERS);
    expect(acotar("5000")).toBe(MAX_WINNERS);
    expect(acotar("1e2")).toBe(100);
    expect(acotar("3.7")).toBe(3);
    expect(acotar("0")).toBe(1);
    expect(acotar("-4")).toBe(1);
    expect(acotar("")).toBe(1);
    expect(acotar("abc")).toBe(1);
    expect(acotar(null)).toBe(1);
    expect(acotar(undefined)).toBe(1);
    expect(acotar(Number.NaN)).toBe(1);
    expect(acotar(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it("con un tope propio, el de la red", () => {
    expect(acotar("50", 32)).toBe(32);
    expect(acotar("32", 32)).toBe(32);
    expect(acotar("33", 32)).toBe(32);
    expect(acotar("9", 5)).toBe(5);
    expect(acotar("9", 0)).toBe(1);
  });

  it("los atajos que caben en un tope", () => {
    expect(atajosHasta(300)).toEqual([3, 5, 10]);
    expect(atajosHasta(32)).toEqual([3, 5, 10]);
    expect(atajosHasta(4)).toEqual([3]);
    expect(atajosHasta(1)).toEqual([]);
  });
});

describe("montado en la página", () => {
  beforeEach(() => {
    vi.resetModules();
    document.body.innerHTML = control();
    h.tope = 300;
  });

  const montar = async (): Promise<typeof import("./ganadores")> => {
    const m = await import("./ganadores");
    m.montarGanadores();
    return m;
  };

  it("pone los límites de la red en el campo", async () => {
    h.tope = 32;
    await montar();
    expect(campo().min).toBe("1");
    expect(campo().max).toBe("32");
  });

  it("con el tope de 300: 300 se queda, 301 baja a 300 y dice por qué", async () => {
    await montar();
    escribir("300");
    expect(campo().value).toBe("300");
    expect(nota().hidden).toBe(true);
    escribir("301");
    expect(campo().value).toBe("300");
    expect(nota().hidden).toBe(false);
    expect(nota().textContent).toBe("Hasta 300 ganadores por sorteo.");
    // Y en cuanto vuelve a un número que entra, el aviso se va.
    escribir("40");
    expect(campo().value).toBe("40");
    expect(nota().hidden).toBe(true);
    expect(nota().textContent).toBe("");
  });

  it("con el tope de 32 (el contrato de testnet de hoy): 33 baja a 32, nunca se ofrece más de lo que la red admite", async () => {
    h.tope = 32;
    await montar();
    escribir("33");
    expect(campo().value).toBe("32");
    expect(nota().textContent).toBe("Hasta 32 ganadores por sorteo.");
    escribir("80");
    expect(campo().value).toBe("32");
    escribir("32");
    expect(campo().value).toBe("32");
    expect(nota().hidden).toBe(true);
  });

  it("un valor vacío puesto por código vuelve a 1 al confirmarse", async () => {
    await montar();
    escribir("");
    expect(campo().value).toBe("");
    salir();
    expect(campo().value).toBe("1");
    expect(document.getElementById("nw-valor")?.textContent).toBe("1");
  });

  it("al confirmar un valor por código queda un entero válido", async () => {
    await montar();
    for (const [escrito, queda] of [["0", "1"], ["-3", "1"], ["4.6", "4"]] as const) {
      escribir(escrito);
      salir();
      expect(campo().value, escrito).toBe(queda);
    }
  });

  it("menos y más cambian de a uno, muestran el número y avisan con change", async () => {
    await montar();
    const menos = document.getElementById("nw-menos") as HTMLButtonElement;
    const mas = document.getElementById("nw-mas") as HTMLButtonElement;
    const avisos = vi.fn();
    campo().addEventListener("change", avisos);
    expect(menos.disabled).toBe(true);
    mas.click();
    expect(campo().value).toBe("2");
    expect(document.getElementById("nw-valor")?.textContent).toBe("2");
    expect(menos.disabled).toBe(false);
    expect(avisos).toHaveBeenCalledTimes(1);
    mas.click();
    expect(campo().value).toBe("3");
    menos.click();
    expect(campo().value).toBe("2");
    menos.click();
    expect(campo().value).toBe("1");
    expect(menos.disabled).toBe(true);
    expect(avisos).toHaveBeenCalledTimes(4);
  });

  it("los atajos salen después del primer toque en más, y no se van al volver a uno", async () => {
    await montar();
    const grupo = document.getElementById("nw-atajos") as HTMLElement;
    expect(grupo.hidden).toBe(true);
    (document.getElementById("nw-mas") as HTMLButtonElement).click();
    expect(grupo.hidden).toBe(false);
    (document.getElementById("nw-menos") as HTMLButtonElement).click();
    expect(campo().value).toBe("1");
    expect(grupo.hidden).toBe(false);
  });

  it("dice Gana 1 y Ganan 3, en los dos idiomas", async () => {
    const { setLang } = await import("../i18n");
    setLang("es");
    const m = await montar();
    const rotulo = document.getElementById("nw-etiqueta") as HTMLElement;
    expect(rotulo.textContent).toBe("Gana");
    m.ponerGanadores(3);
    expect(rotulo.textContent).toBe("Ganan");
    setLang("en");
    expect(rotulo.textContent).toBe("winners");
    m.ponerGanadores(1);
    expect(rotulo.textContent).toBe("winner");
    setLang("es");
  });

  it("más se apaga en el tope de la red y los atajos siguen eligiendo de un toque", async () => {
    h.tope = 4;
    const m = await montar();
    const mas = document.getElementById("nw-mas") as HTMLButtonElement;
    m.ponerGanadores(4);
    expect(mas.disabled).toBe(true);
    expect(document.getElementById("nw-valor")?.textContent).toBe("4");
    mas.click();
    expect(campo().value).toBe("4");
    // 5 y 10 no entran en el tope: no se ofrecen.
    expect(chip(5).hidden).toBe(true);
    expect(chip(10).hidden).toBe(true);
    chip(3).click();
    expect(mas.disabled).toBe(false);
    expect(campo().value).toBe("3");
    expect(chip(3).getAttribute("aria-pressed")).toBe("true");
    expect(chip(5).getAttribute("aria-pressed")).toBe("false");
  });

  it("un valor sin atajo desmarca los que no coinciden", async () => {
    await montar();
    escribir("5");
    expect(chip(5).getAttribute("aria-pressed")).toBe("true");
    escribir("6");
    for (const n of ATAJOS) expect(chip(n).getAttribute("aria-pressed"), `atajo ${n}`).toBe("false");
  });

  it("los atajos que pasan del tope de la red se esconden", async () => {
    h.tope = 4;
    await montar();
    expect(chip(3).hidden).toBe(false);
    expect(chip(5).hidden).toBe(true);
    expect(chip(10).hidden).toBe(true);
  });

  it("ganadoresPedidos lee el campo ya acotado, y sin campo (la página de verificar) es 1", async () => {
    const m = await montar();
    escribir("7");
    expect(m.ganadoresPedidos()).toBe(7);
    campo().value = "";
    expect(m.ganadoresPedidos()).toBe(1);
    document.body.innerHTML = "";
    expect(m.ganadoresPedidos()).toBe(1);
  });

  it("un sorteo ya sellado con más de lo que la red ofrece se lee tal cual: el tope al leer es el del protocolo", async () => {
    h.tope = 32;
    const m = await montar();
    m.ponerGanadores(80);
    expect(campo().value).toBe("80");
    expect(m.ganadoresPedidos()).toBe(80);
    m.ponerGanadores(500);
    expect(campo().value).toBe(String(MAX_WINNERS));
    m.ponerGanadores(0);
    expect(campo().value).toBe("1");
  });

  it("con la lista cerrada se bloquean el contador y los atajos", async () => {
    const m = await montar();
    const mas = document.getElementById("nw-mas") as HTMLButtonElement;
    m.bloquearGanadores(true);
    expect(campo().disabled).toBe(true);
    expect(mas.disabled).toBe(true);
    for (const n of ATAJOS) expect(chip(n).disabled, `atajo ${n}`).toBe(true);
    mas.click();
    chip(5).click();
    expect(campo().value).toBe("1");
    m.bloquearGanadores(false);
    expect(campo().disabled).toBe(false);
    expect(mas.disabled).toBe(false);
    mas.click();
    expect(campo().value).toBe("2");
    chip(5).click();
    expect(campo().value).toBe("5");
  });

  it("montarlo dos veces no duplica los avisos", async () => {
    const m = await montar();
    m.montarGanadores();
    const avisos = vi.fn();
    campo().addEventListener("change", avisos);
    chip(3).click();
    expect(avisos).toHaveBeenCalledTimes(1);
  });
});

describe("el contador en el modo stand", () => {
  beforeEach(() => {
    vi.resetModules();
    document.body.innerHTML = control();
    h.tope = 32;
  });

  const control_ = (): HTMLElement => document.getElementById("ganadores-control") as HTMLElement;
  const rotulo = (): HTMLElement => document.getElementById("nw-etiqueta") as HTMLElement;
  const atajos_ = (): HTMLElement => document.getElementById("nw-atajos") as HTMLElement;
  const valor = (): string => document.getElementById("nw-valor")?.textContent ?? "";
  const menos = (): HTMLButtonElement => document.getElementById("nw-menos") as HTMLButtonElement;
  const mas = (): HTMLButtonElement => document.getElementById("nw-mas") as HTMLButtonElement;
  const visibles = (): number[] => [...document.querySelectorAll<HTMLButtonElement>("#nw-atajos button")].filter((b) => !b.hidden).map((b) => Number(b.dataset.n));

  /** El stand como lo arma `montar` de `stand.ts`: el contador prendido y la lista con `lineas` nombres. */
  const entrar = async (lineas: number): Promise<{ m: typeof import("./ganadores"); i18n: typeof import("../i18n") }> => {
    const [m, i18n] = await Promise.all([import("./ganadores"), import("../i18n")]);
    i18n.setLang("es");
    m.montarGanadores();
    m.ponerContadorDelStand();
    m.lineasDeLaLista(lineas);
    return { m, i18n };
  };

  it("dice Sale 1 y Salen 3, también el aria de los atajos, y arranca en 1", async () => {
    const { i18n } = await entrar(8);
    expect(rotulo().dataset.i).toBe("standSaleUno");
    expect(rotulo().textContent).toBe("Sale");
    expect(atajos_().dataset.iAria).toBe("standSalenAtajos");
    expect(atajos_().getAttribute("aria-label")).toBe("Atajos para cuántos salen");
    expect(campo().value).toBe("1");
    expect(valor()).toBe("1");
    i18n.setLang("en");
    expect(rotulo().textContent).toBe("picked");
    expect(atajos_().getAttribute("aria-label")).toBe("Shortcuts for how many are picked");
    // Ni el rótulo ni el aria del stand hablan de ganar.
    for (const l of ["es", "en"] as const) {
      for (const k of ["standSalen", "standSalenAtajos"]) {
        expect(T[l][k] as string, `${l}.${k}`).not.toMatch(/gan|win|premio|prize|sell|seal/i);
      }
    }
  });

  it("solo se ve cuando se puede empezar la ronda: con menos de dos nombres no hay un control que no se pueda usar", async () => {
    const { m } = await entrar(0);
    expect(control_().hidden).toBe(true);
    m.lineasDeLaLista(1);
    expect(control_().hidden).toBe(true);
    m.lineasDeLaLista(2);
    expect(control_().hidden).toBe(false);
    m.lineasDeLaLista(1);
    expect(control_().hidden).toBe(true);
  });

  it("el tope es la lista de la ronda: con 3 nombres no se ofrece 5 ni 10, y más se apaga en 3", async () => {
    const { m } = await entrar(3);
    expect(visibles()).toEqual([3]);
    m.ponerGanadores(3);
    expect(rotulo().dataset.i).toBe("standSalen");
    expect(mas().disabled).toBe(true);
    m.lineasDeLaLista(8);
    expect(visibles()).toEqual([3, 5]);
    expect(mas().disabled).toBe(false);
  });

  it("nunca pasa del tope de la red: con el de la red en 4 y diez nombres el tope es 4", async () => {
    h.tope = 4;
    const { m } = await entrar(10);
    expect(visibles()).toEqual([3]);
    m.ponerGanadores(4);
    expect(valor()).toBe("4");
    expect(mas().disabled).toBe(true);
    mas().click();
    expect(campo().value).toBe("4");
  });

  it("lo pedido se respeta en cada ronda: con la lista más corta muestra y saca las que hay, y al crecer vuelve a lo pedido", async () => {
    const { m } = await entrar(8);
    chip(3).click();
    expect(campo().value).toBe("3");
    m.lineasDeLaLista(2);
    expect(valor()).toBe("2");
    expect(campo().value).toBe("3");
    expect(mas().disabled).toBe(true);
    // Otra ronda pasa un instante por la lista vacía: lo pedido no se pierde.
    m.lineasDeLaLista(0);
    m.lineasDeLaLista(8);
    expect(valor()).toBe("3");
    expect(campo().value).toBe("3");
    expect(chip(3).getAttribute("aria-pressed")).toBe("true");
  });

  it("menos desde una cantidad recortada baja de lo que se ve, no de lo pedido", async () => {
    const { m } = await entrar(8);
    m.ponerGanadores(5);
    m.lineasDeLaLista(2);
    expect(valor()).toBe("2");
    menos().click();
    expect(campo().value).toBe("1");
    expect(valor()).toBe("1");
  });

  it("más y los atajos suben hasta la lista y avisan con change", async () => {
    await entrar(3);
    const avisos = vi.fn();
    campo().addEventListener("change", avisos);
    mas().click();
    mas().click();
    expect(campo().value).toBe("3");
    expect(avisos).toHaveBeenCalledTimes(2);
    // Con el tope en la lista, más ya no hace nada.
    expect(mas().disabled).toBe(true);
    mas().click();
    expect(campo().value).toBe("3");
    expect(avisos).toHaveBeenCalledTimes(2);
    menos().click();
    expect(campo().value).toBe("2");
    chip(3).click();
    expect(campo().value).toBe("3");
    expect(chip(3).getAttribute("aria-pressed")).toBe("true");
  });

  it("el aviso del tope de la red no aparece nunca en el stand", async () => {
    await entrar(8);
    escribir("400");
    expect(nota().hidden).toBe(true);
    expect(nota().textContent).toBe("");
    salir();
    expect(nota().hidden).toBe(true);
  });

  it("con la ronda en marcha (lista cerrada) queda a la vista pero apagado, y se libera con Otra ronda", async () => {
    const { m } = await entrar(8);
    chip(3).click();
    m.bloquearGanadores(true);
    expect(control_().hidden).toBe(false);
    expect(mas().disabled).toBe(true);
    for (const n of ATAJOS) expect(chip(n).disabled, `atajo ${n}`).toBe(true);
    chip(5).click();
    expect(campo().value).toBe("3");
    m.bloquearGanadores(false);
    expect(mas().disabled).toBe(false);
    expect(valor()).toBe("3");
  });

  it("prenderlo otra vez no vuelve la cantidad a 1", async () => {
    const { m } = await entrar(8);
    chip(5).click();
    m.ponerContadorDelStand();
    expect(campo().value).toBe("5");
  });

  it("fuera del stand el control no se esconde, y con una lista que se puede sortear el tope es la lista", async () => {
    const m = await import("./ganadores");
    m.montarGanadores();
    // Sin lista todavía, la cantidad se elige igual, con el tope de la red.
    m.lineasDeLaLista(0);
    expect(control_().hidden).toBe(false);
    expect(rotulo().dataset.i).toBe("winnersUno");
    mas().click();
    mas().click();
    mas().click();
    expect(campo().value).toBe("4");
    expect(visibles()).toEqual([3, 5, 10]);
    // Con tres nombres no se ofrecen cuatro ganadores: el contador muestra tres, más se apaga y lo pedido no se pierde.
    m.lineasDeLaLista(3);
    expect(valor()).toBe("3");
    expect(mas().disabled).toBe(true);
    expect(visibles()).toEqual([3]);
    expect(campo().value).toBe("4");
    m.lineasDeLaLista(25);
    expect(valor()).toBe("4");
    // El aviso del tope de siempre sigue andando fuera del stand.
    escribir("400");
    expect(nota().hidden).toBe(false);
  });
});
