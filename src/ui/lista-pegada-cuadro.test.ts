// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Pegar la lista como la tengas (#593), con el cuadro, la ventana de importar y los avisos de verdad: entra igual por todos los caminos. */
const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const ta = (): HTMLTextAreaElement => $("ta") as HTMLTextAreaElement;
const lista = (): string[] => ta().value.split("\n").filter((r) => r.trim());
const q = <E extends HTMLElement>(sel: string): E => document.querySelector(sel) as E;
const usar = (): HTMLButtonElement => q<HTMLButtonElement>(".importer .imp-use");
const filas = (marcadas: boolean): string[] => [...document.querySelectorAll<HTMLElement>(".imp-rows li:not(.imp-group)")].filter((li) => li.querySelector("input")?.checked === marcadas).map((li) => li.querySelector(".n")?.textContent ?? "");
const deshacer = (): HTMLButtonElement => $("lista-cuidado-deshacer") as HTMLButtonElement;

type Participantes = typeof import("./participants");
async function montar(): Promise<Participantes> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  (await import("../i18n")).setLang("es");
  const p = await import("./participants");
  // La ventana baja aparte: acá ya está.
  await import("./importer");
  (await import("./ganadores")).montarGanadores();
  p.bindParticipants();
  p.renderNames();
  document.execCommand = () => false;
  Element.prototype.scrollIntoView = () => undefined;
  vi.useFakeTimers();
  return p;
}
const pegar = (texto: string): void => {
  const e = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", { value: { getData: () => texto } });
  ta().dispatchEvent(e);
  if (e.defaultPrevented) return;
  ta().setRangeText(texto, ta().selectionStart, ta().selectionEnd, "end");
  ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
};
const escribir = (valor: string, cursor = valor.length): void => {
  ta().focus();
  ta().value = valor;
  ta().setSelectionRange(cursor, cursor);
  ta().dispatchEvent(new Event("input", { bubbles: true }));
};
const conElBoton = async (texto: string): Promise<void> => {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: async () => texto } });
  $("btn-pegar").click();
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const CINCO = "Ana, Beto, Carla, Dani y Eva", LOS_CINCO = ["Ana", "Beto", "Carla", "Dani", "Eva"];
const CHAT = "[10:21, 24/12/2026] Ana Paz: yo quiero\n[10:22, 24/12/2026] Beto Luna: yo también\n[10:25, 24/12/2026] +591 700 12345: anotame";
const PAGINA = "Bienvenidos a la feria del barrio\nAna Paz\nBeto Luna\nLeer más\nhttps://example.org/feria";

describe("los nombres en un renglón entran directo, sin ventana", () => {
  it.each<[string, (p: Participantes) => void | Promise<void>]>([
    ["Ctrl+V", () => pegar(CINCO)],
    ["el botón Pegar", () => conElBoton(CINCO)],
    ["un archivo", (p) => p.loadFile(CINCO, "gente.txt")],
  ])("con %s", async (_como, entrar) => {
    await entrar(await montar());
    vi.advanceTimersByTime(2000);
    expect(q(".importer")).toBeNull();
    expect(lista()).toEqual(LOS_CINCO);
    expect(($("btn-freeze") as HTMLButtonElement).disabled).toBe(false);
    expect($("lista-cuidado-texto").textContent).toBe("");
  });

  it("debajo de quienes ya están, sin pegarse al último", async () => {
    await montar();
    escribir("Fito Soria\nGabi Mora");
    pegar("Ana; Beto; Carla");
    expect(lista()).toEqual(["Fito Soria", "Gabi Mora", "Ana", "Beto", "Carla"]);
    // Delante de alguien, tampoco.
    ta().setSelectionRange(0, 0);
    pegar("Dani, Eva, Hugo");
    expect(lista().slice(0, 4)).toEqual(["Dani", "Eva", "Hugo", "Fito Soria"]);
  });

  it("el encabezado de una columna pegada debajo no entra", async () => {
    await montar();
    escribir("Fito Soria\n");
    pegar("Participantes\nAna\nBeto");
    expect(lista()).toEqual(["Fito Soria", "Ana", "Beto"]);
    expect($("csv-aviso").textContent).toContain("Participantes");
  });
});

it("quien viene en la frase del saludo se ve en la ventana, sin marcar, y se suma con un toque", async () => {
  await montar();
  pegar("Buenas, para el sorteo somos Wayra, Beto, Carla");
  const fila = (n: string): HTMLInputElement | null | undefined => [...document.querySelectorAll<HTMLElement>(".imp-rows label, .imp-rows li")].find((r) => r.querySelector(".n")?.textContent === n)?.querySelector("input");
  expect(["Buenas, para el sorteo somos Wayra", "Wayra", "Beto", "Carla"].map((n) => fila(n)?.checked)).toEqual([false, false, true, true]);
  fila("Wayra")?.click();
  usar().click();
  expect(lista().sort()).toEqual(["Beto", "Carla", "Wayra"]);
});

it("dos con el mismo nombre y otro correo entran los dos", async () => {
  await montar();
  pegar("Ana Paz <ana@example.org>\nAna Paz <ap@example.org>\nBeto Luna <beto@example.org>");
  expect(lista()).toEqual(["Ana Paz <ana@example.org>", "Ana Paz <ap@example.org>", "Beto Luna"]);
});

describe("escritos a mano en un renglón", () => {
  const varias = (): HTMLButtonElement => $("lista-cuidado-varias") as HTMLButtonElement;

  it("la lista no cambia sola al salir del cuadro: se separan con un toque, y se puede deshacer", async () => {
    const p = await montar();
    escribir("Fito\nAna, Beto, Carla\nDani");
    ta().blur();
    // El toque que sigue puede ser el de sellar: se sella lo que se ve.
    expect(p.parseNames()).toEqual(["Fito", "Ana", "Dani"]);
    vi.advanceTimersByTime(2000);
    expect(ta().value).toBe("Fito\nAna, Beto, Carla\nDani");
    expect([$("lista-cuidado-texto").textContent, varias().hidden, varias().textContent]).toEqual(["Entra solo Ana. Quedan 2 afuera.", false, "Son varias personas"]);
    varias().click();
    expect(p.parseNames()).toEqual(["Fito", "Ana", "Beto", "Carla", "Dani"]);
    expect([varias().hidden, varias().textContent, deshacer().hidden]).toEqual([true, "", false]);
    deshacer().click();
    expect(ta().value).toBe("Fito\nAna, Beto, Carla\nDani");
  });

  it("con una sola coma se pregunta como siempre, y también se puede decir que son varias personas", async () => {
    await montar();
    escribir("Mamani Quispe, Juan\nMamani Quispe, Rosa");
    ta().blur();
    vi.advanceTimersByTime(1000);
    expect(ta().value).toBe("Mamani Quispe, Juan\nMamani Quispe, Rosa");
    expect($("lista-cuidado-texto").textContent).toBe("¿Es Mamani Quispe Juan?");
    // El apellido no es otra persona: separarlos no se ofrece.
    expect([varias().hidden, varias().textContent]).toEqual([true, ""]);
    pegar("");
    escribir("Ana, Beto");
    ta().blur();
    vi.advanceTimersByTime(1000);
    varias().click();
    expect(lista()).toEqual(["Ana", "Beto"]);
  });

  it("al lado de Son varias personas, el No dice quién queda", async () => {
    await montar();
    escribir("Dani, Eva");
    ta().blur();
    vi.advanceTimersByTime(1000);
    expect([$("lista-cuidado-texto").textContent, varias().hidden, $("lista-cuidado-no").textContent]).toEqual(["¿Es Dani Eva?", false, "Solo Dani"]);
    escribir("Mamani, Juan");
    ta().blur();
    vi.advanceTimersByTime(1000);
    expect([varias().hidden, $("lista-cuidado-no").textContent]).toEqual([true, "No"]);
  });

  it("los correos separados por comas se separan de verdad", async () => {
    await montar();
    escribir("ana@example.org, beto@example.org, carla@example.org");
    ta().blur();
    vi.advanceTimersByTime(1000);
    expect(varias().hidden).toBe(false);
    varias().click();
    expect(lista()).toEqual(["ana@example.org", "beto@example.org", "carla@example.org"]);
  });

  it("sin comas también se ofrece, si todo es un renglón con tres o más", async () => {
    await montar();
    escribir("Ana; Beto; Carla");
    ta().blur();
    vi.advanceTimersByTime(1000);
    expect([$("lista-cuidado").hidden, varias().hidden]).toEqual([false, false]);
    varias().click();
    expect(lista()).toEqual(["Ana", "Beto", "Carla"]);
  });

  it("una sola «Apellido, Nombre» pegada no son dos personas: se pregunta", async () => {
    const p = await montar();
    pegar("Mamani, Juan");
    vi.advanceTimersByTime(1000);
    expect(q(".importer")).toBeNull();
    expect(p.parseNames()).toEqual(["Mamani"]);
    expect($("lista-cuidado-texto").textContent).toBe("¿Es Mamani Juan?");
  });
});

describe("un chat y el texto de una página se ven antes de sumarlos", () => {
  it.each<[string, (p: Participantes) => void | Promise<void>]>([
    ["Ctrl+V", () => pegar(CHAT)],
    ["el botón Pegar", () => conElBoton(CHAT)],
    ["un archivo", (p) => p.loadFile(CHAT, "chat.txt")],
  ])("un chat, con %s: las personas marcadas y el teléfono aparte", async (_como, entrar) => {
    await entrar(await montar());
    expect(ta().value).toBe("");
    expect([filas(true), filas(false)]).toEqual([["Ana Paz", "Beto Luna"], ["+591 700 12345"]]);
    expect(q(".importer .imp-head .kicker").textContent).toBe("De un chat");
    expect(q(".imp-rows li.off .imp-was").textContent).toBe("teléfono");
    expect(document.activeElement).toBe(usar());
    expect(usar().textContent).toBe("Usar estos 2 nombres");
    usar().click();
    expect(lista()).toEqual(["Ana Paz", "Beto Luna"]);
  });

  it("lo que no parece un nombre queda al final, sin marcar, con cuántos son, y se marca de a uno", async () => {
    await montar();
    pegar(PAGINA);
    expect([filas(true), filas(false)]).toEqual([["Ana Paz", "Beto Luna"], ["Bienvenidos a la feria del barrio", "Leer más", "https://example.org/feria"]]);
    // Con pocos y sin nada para sumar de un toque, el aviso de arriba repetía lo que se lee abajo. Con una lista larga sí se dice.
    expect(q(".imp-aparte").hidden).toBe(true);
    expect([...document.querySelectorAll(".imp-rows .imp-group")].map((g) => g.textContent)).toEqual(["Aparte"]);
    // Una frase o un enlace no se suman de un toque: se marcan de a uno. Y no son nadie: sin su muñeco hasta que se los marca.
    expect(q<HTMLButtonElement>(".imp-aparte button").hidden).toBe(true);
    const deFrase = (): string[] => [...document.querySelectorAll<HTMLElement>(".imp-frase.off")].map((li) => li.querySelector(".n")?.textContent ?? "");
    expect(deFrase()).toEqual(["Bienvenidos a la feria del barrio", "Leer más", "https://example.org/feria"]);
    q<HTMLInputElement>('.imp-rows input[data-row="3"]').click();
    expect(deFrase()).toEqual(["Bienvenidos a la feria del barrio", "https://example.org/feria"]);
    usar().click();
    expect(lista()).toEqual(["Ana Paz", "Beto Luna", "Leer más"]);
  });

  it("un toque suma a los teléfonos y a quien escribió, nunca un premio, y dice que el número se va a ver", async () => {
    await montar();
    pegar(`${CHAT}\n[10:26, 24/12/2026] +591 700 54321: Premios:\n1. Licuadora\n2. Plancha`);
    const boton = q<HTMLButtonElement>(".imp-aparte button");
    expect([boton.textContent, q(".imp-need").textContent]).toEqual(["Sumar los 2 teléfonos", ""]);
    boton.click();
    expect(filas(false)).toEqual(["Licuadora", "Plancha"]);
    expect([boton.textContent, usar().textContent, q(".imp-need").textContent]).toEqual(["Dejar aparte", "Usar estos 4 nombres", "Todos van a ver el número completo."]);
    boton.click();
    expect(filas(true)).toEqual(["Ana Paz", "Beto Luna"]);
    expect(q(".imp-need").textContent).toBe("");
  });

  it("los correos de una página no se suman de un toque, y marcar uno dice que se va a ver", async () => {
    await montar();
    pegar("Ana Paz\nana@example.org\nBeto Luna\nbeto@example.org");
    expect([filas(true), q<HTMLButtonElement>(".imp-aparte button").hidden]).toEqual([["Ana Paz", "Beto Luna"], true]);
    q<HTMLInputElement>('.imp-rows input[data-row="1"]').click();
    expect(q(".imp-need").textContent).toBe("Todos van a ver el correo completo.");
  });

  it("los nombres con comas de un texto con algo de más llegan enteros al cuadro, que pregunta", async () => {
    const p = await montar();
    pegar("Ver más\nAna, Beto, Carla\nDani\nFito");
    const aLaVista: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { aLaVista.push(this.id); };
    usar().click();
    vi.advanceTimersByTime(1000);
    expect(aLaVista).toContain("lista-cuidado");
    expect(lista()).toEqual(["Ana, Beto, Carla", "Dani", "Fito"]);
    expect($("lista-cuidado-texto").textContent).toBe("Entra solo Ana. Quedan 2 afuera.");
    q<HTMLButtonElement>("#lista-cuidado-varias").click();
    expect(p.parseNames()).toEqual(["Ana", "Beto", "Carla", "Dani", "Fito"]);
  });

  it("con gente ya cargada, dos con el mismo apellido entran los dos y se pregunta", async () => {
    const p = await montar();
    escribir("Fito Soria");
    pegar("Ver más\nMamani, Juan\nMamani, Rosa");
    usar().click();
    vi.advanceTimersByTime(1000);
    expect(lista()).toEqual(["Fito Soria", "Mamani, Juan", "Mamani, Rosa"]);
    $("lista-cuidado-si").click();
    expect(p.parseNames()).toEqual(["Fito Soria", "Mamani Juan", "Mamani Rosa"]);
    // Volver a editar esa selección los sumaría otra vez.
    expect($("csv-pick").style.display).toBe("none");
  });

  it("los repetidos se preguntan a la vista, fuera de Ajustes, también en el celular", async () => {
    await montar();
    vi.stubGlobal("CSS", { escape: (s: string) => s });
    vi.stubGlobal("matchMedia", (m: string) => ({ matches: m.includes("max-width"), addEventListener: () => undefined, removeEventListener: () => undefined }));
    try {
      pegar("Nombre,Curso\nAna Paz,A\nAna Paz,B\nBeto Luna,A");
      expect(q<HTMLDetailsElement>(".imp-mas").open).toBe(false);
      const pregunta = q(".imp-rep");
      expect([pregunta.hidden, pregunta.closest("details")]).toEqual([false, null]);
      q<HTMLInputElement>('.imp-rep .imp-dup[value="num"]').click();
      expect(usar().textContent).toBe("Usar estos 3 nombres");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lo que quedó dice de dónde vino: de lo que pegaste o del archivo", async () => {
    const p = await montar();
    pegar(CHAT);
    usar().click();
    expect($("csv-note").textContent).toBe("De lo que pegaste: 2 de 3");
    p.loadFile(CHAT, "chat.txt");
    usar().click();
    expect($("csv-note").textContent).toBe("Del archivo: 2 de 3");
  });

  it("si se cancela lo pegado, Editar selección sigue siendo de lo anterior", async () => {
    const p = await montar();
    p.loadFile("Nombre,Curso\nAna Paz,A\nBeto Luna,B\nCarla Roca,A", "curso.csv");
    usar().click();
    expect(lista()).toEqual(["Ana Paz", "Beto Luna", "Carla Roca"]);
    pegar("[10:21, 24/12/2026] Dani Flores: yo\n[10:22, 24/12/2026] Eva Vega: yo");
    q<HTMLButtonElement>(".imp-cancel").click();
    expect($("csv-pick").style.display).toBe("");
    $("csv-edit").click();
    expect(filas(true)).toEqual(["Ana Paz", "Beto Luna", "Carla Roca"]);
    q<HTMLInputElement>('.imp-rows input[data-row="1"]').click();
    usar().click();
    expect(lista()).toEqual(["Ana Paz", "Carla Roca"]);
  });

  it("con gente ya cargada se suma, y se puede volver a la lista de antes", async () => {
    const p = await montar();
    escribir("Fito Soria\nAna Paz");
    pegar(PAGINA);
    usar().click();
    expect(lista()).toEqual(["Fito Soria", "Ana Paz", "Beto Luna"]);
    expect($("csv-aviso").textContent).toContain("Se sumó 1 nombre");
    expect(p.recuperarLaPisada()).toBe(true);
    expect(lista()).toEqual(["Fito Soria", "Ana Paz"]);
  });

  it("al sumarse a una lista, el botón dice cuántos se le suman, y es lo que después dice el aviso", async () => {
    const p = await montar();
    pegar(CHAT);
    expect(usar().textContent).toBe("Usar estos 2 nombres");
    q<HTMLButtonElement>(".imp-cancel").click();
    escribir("Fito Soria\nAna Paz\nGabi");
    pegar(CHAT);
    expect(usar().textContent).toBe("Sumar 1 nombre");
    q<HTMLButtonElement>(".imp-aparte button").click();
    expect(usar().textContent).toBe("Sumar 2 nombres");
    usar().click();
    expect($("csv-aviso").textContent).toContain("Se sumaron 2 nombres");
    expect(p.parseNames()).toHaveLength(5);
    // Al volver a editar la selección ya no suma: cambia lo que trajo.
    $("csv-edit").click();
    expect(usar().textContent).toBe("Usar estos 3 nombres");
    q<HTMLButtonElement>(".imp-cancel").click();
    // Con toda la lista marcada, lo pegado queda en su lugar.
    ta().setSelectionRange(0, ta().value.length);
    pegar(CHAT);
    expect(usar().textContent).toBe("Usar estos 2 nombres");
  });

  it("si todos ya están, el botón lo dice, y no promete que quedan solo esos", async () => {
    const p = await montar();
    escribir("Fito Soria\nAna Paz\nBeto Luna");
    pegar(CHAT);
    expect(usar().textContent).toBe("Ya en tu lista");
    // Sin nadie marcado no hay a quién buscar en la lista.
    for (const caja of document.querySelectorAll<HTMLInputElement>(".imp-rows input:checked")) caja.click();
    expect([usar().textContent, usar().disabled]).toEqual(["Usar estos 0 nombres", true]);
    for (const caja of document.querySelectorAll<HTMLInputElement>('.imp-rows input[data-row="0"], .imp-rows input[data-row="1"]')) caja.click();
    expect(usar().textContent).toBe("Ya en tu lista");
    usar().click();
    expect(p.parseNames()).toEqual(["Fito Soria", "Ana Paz", "Beto Luna"]);
  });

  it("quien se llama igual antes de la coma se suma, aunque falte responder por ella", async () => {
    await montar();
    escribir("Mamani, Juan\nFito Soria");
    pegar("Leer más\nMamani, Rosa\nhttps://example.org/feria");
    expect(usar().textContent).toBe("Sumar 1 nombre");
    usar().click();
    expect(lista()).toEqual(["Mamani, Juan", "Fito Soria", "Mamani, Rosa"]);
  });

  it("sin ningún filtro, quien se desmarca a mano se cuenta como eso", async () => {
    const p = await montar();
    p.loadFile("Nombre,Curso\nAna Paz,A\nBeto Luna,B\nCarla Roca,A\nDani Flores,A", "curso.csv");
    q<HTMLInputElement>('.imp-rows input[data-row="0"]').click();
    expect(q(".imp-out li").textContent).toBe("1 desmarcado a mano");
    const filtro = q<HTMLSelectElement>(".imp-filter");
    filtro.value = "0";
    filtro.dispatchEvent(new Event("change"));
    q<HTMLInputElement>('.imp-rows input[data-row="2"]').click();
    expect([...document.querySelectorAll(".imp-out li")].map((li) => li.textContent)).toEqual(["1 desmarcado a mano", "1 que no pasa el filtro"]);
  });

  it("si no se sabe si las columnas son personas se pregunta, y nadie queda afuera callado", async () => {
    await montar();
    pegar("Ana,Beto,Carla\nDani,Eva,Fito");
    expect(q(".imp-pide b").textContent).toBe("¿Son 6 personas?");
    expect([q(".imp-pide small").textContent, q('.imp-junta[value="no"] + span').textContent]).toEqual(["Ana, Beto, Carla, Dani…", "No, son 2"]);
    expect(usar().disabled).toBe(true);
    q<HTMLInputElement>('.imp-junta[value="otra"]').click();
    expect(document.querySelectorAll(".importer")).toHaveLength(1);
    // Los dos botones siguen siendo los grandes de la pregunta (importer.css).
    expect(q(".importer").classList.contains("imp-personas")).toBe(true);
    expect(filas(true)).toEqual(["Ana", "Beto", "Carla", "Dani", "Eva", "Fito"]);
    // Se ve cómo queda, y con No se vuelve a las columnas.
    expect(q<HTMLInputElement>(".imp-junta:checked").value).toBe("otra");
    q<HTMLInputElement>('.imp-junta[value="no"]').click();
    expect(filas(true)).toEqual(["Ana", "Dani"]);
    q<HTMLInputElement>('.imp-junta[value="otra"]').click();
    usar().click();
    expect(lista()).toHaveLength(6);
  });

  it("Todos cuenta a los que entran, sin la fila del total ni la del título", async () => {
    await montar();
    pegar("Feria del barrio,,\nNombre,Correo,Estado\nAna Paz,ana@example.org,approved\nBeto Luna,beto@example.org,approved\nCarla Roca,carla@example.org,pending\nTotal,3,");
    const cuantos = (id: string): string => q(`.imp-opt:has(input[value="${id}"]) em`).textContent ?? "";
    expect(filas(false)).toEqual(expect.arrayContaining(["Total", "Feria del barrio"]));
    expect([cuantos("all"), cuantos("approved")]).toEqual(["3", "2"]);
    q<HTMLInputElement>('.imp-opt input[value="all"]').click();
    expect(filas(true)).toEqual(["Ana Paz", "Beto Luna", "Carla Roca"]);
    expect(usar().textContent).toBe("Usar estos 3 nombres");
  });

  it("con dos columnas de nombres, la segunda también puede ser otra persona", async () => {
    await montar();
    pegar("Ana, Beto\nCarla, Dani");
    expect(usar().disabled).toBe(true);
    q<HTMLInputElement>('.imp-junta[value="otra"]').click();
    usar().click();
    expect(lista()).toEqual(["Ana", "Beto", "Carla", "Dani"]);
  });

  it("un padrón con tres columnas de nombres sigue siendo una tabla si se dice que no", async () => {
    await montar();
    pegar("Mamani,Quispe,Juan\nRojas,Paz,Ana");
    q<HTMLInputElement>('.imp-junta[value="no"]').click();
    expect(usar().disabled).toBe(false);
    expect(q<HTMLInputElement>(".imp-junta:checked").value).toBe("no");
  });

  it("de unos equipos con su gente se pregunta entre quiénes se sortea, y nada se saca callado", async () => {
    const texto = "Los Tigres: Ana Paz, Beto Luna\nLos Pumas: Carla Roca, Dani Flores";
    const p = await montar();
    pegar(texto);
    expect([q(".imp-pide b").textContent, usar().disabled]).toEqual(["¿Son 4 personas?", true]);
    q<HTMLInputElement>('.imp-junta[value="no"]').click();
    usar().click();
    expect(p.parseNames()).toEqual(["Los Tigres", "Los Pumas"]);
    escribir("");
    pegar(texto);
    q<HTMLInputElement>('.imp-junta[value="otra"]').click();
    expect([filas(true), filas(false)]).toEqual([["Ana Paz", "Beto Luna", "Carla Roca", "Dani Flores"], ["Los Tigres", "Los Pumas"]]);
    usar().click();
    expect(p.parseNames()).toEqual(["Ana Paz", "Beto Luna", "Carla Roca", "Dani Flores"]);
  });

  it("una sola persona alcanza para sumarla, y sin nadie marcado dice qué falta", async () => {
    await montar();
    pegar("Leer más\nAna Paz");
    expect(usar().disabled).toBe(false);
    q<HTMLButtonElement>(".imp-off").click();
    expect(usar().disabled).toBe(true);
    expect(q(".imp-need").textContent).toBe("Marcá al menos uno.");
  });

  it("la primera persona no se toma por el encabezado de la segunda", async () => {
    const p = await montar();
    pegar("Ana, ana@example.org\nBeto, 70012345");
    expect(q(".importer")).toBeNull();
    expect(p.parseNames()).toEqual(["Ana", "Beto"]);
    escribir("");
    pegar("Ana\tana@example.org\nBeto\t70012345");
    expect(usar().disabled).toBe(true);
  });

  it("al sumar los teléfonos la cuenta de lo que quedó aparte baja, y sin nadie lo dice", async () => {
    await montar();
    pegar(CHAT);
    const [cuenta, boton] = [q(".imp-aparte b"), q<HTMLButtonElement>(".imp-aparte button")];
    expect(cuenta.textContent).toBe("Dejamos 1 aparte");
    boton.click();
    expect([cuenta.textContent, boton.textContent]).toEqual(["Ya no queda nadie aparte", "Dejar aparte"]);
    boton.click();
    expect(cuenta.textContent).toBe("Dejamos 1 aparte");
  });

  it("quien estaba en una copia anterior de la lista tiene su propio toque, y dos con el mismo nombre se preguntan", async () => {
    await montar();
    vi.stubGlobal("CSS", { escape: (s: string) => s });
    const lista = (hora: number, quien: string, nombres: string[]): string => `[10:2${hora}, 24/12/2026] ${quien}: Participantes\n${nombres.map((n, i) => `${i + 1}. ${n}`).join("\n")}`;
    pegar([lista(1, "Fito", ["Ana Paz", "Beto Luna", "Ana Paz"]), lista(2, "Fito", ["Ana Paz", "Beto Luna", "Ana Paz", "Carla Roca"]), lista(3, "Fito", ["Ana Paz", "Beto Luna", "Ana Paz", "Dani Flores"])].join("\n"));
    expect([filas(true), filas(false)]).toEqual([["Ana Paz", "Beto Luna", "Ana Paz", "Dani Flores"], ["Carla Roca", "Fito"]]);
    const boton = q<HTMLButtonElement>(".imp-anteriores");
    expect(boton.textContent).toBe("Sumar a quien estaba antes");
    boton.click();
    expect([filas(false), boton.textContent]).toEqual([["Fito"], "Dejar aparte"]);
    q<HTMLInputElement>('.imp-rep .imp-dup[value="num"]').click();
    expect(usar().textContent).toBe("Usar estos 5 nombres");
    vi.unstubAllGlobals();
  });

  it("los renglones de nombres con distinta cantidad van al cuadro, y con un toque entran todos", async () => {
    for (const entrar of [(x: string, _p: Participantes) => pegar(x), (x: string, p: Participantes) => p.loadFile(x, "gente.txt")]) {
      const p = await montar(), aLaVista: string[] = [];
      Element.prototype.scrollIntoView = function (this: Element) { aLaVista.push(this.id); };
      entrar("Ana Paz, Beto Rojas, Eva Vega\nCarla, Dani\nFito, Gabi", p);
      vi.advanceTimersByTime(1000);
      expect(q(".importer")).toBeNull();
      expect($("lista-cuidado").hidden).toBe(false);
      expect(aLaVista).toContain("lista-cuidado");
      $("lista-cuidado-varias").click();
      expect(p.parseNames()).toEqual(["Ana Paz", "Beto Rojas", "Eva Vega", "Carla", "Dani", "Fito", "Gabi"]);
    }
  });

  it("una planilla sin encabezado con un renglón de más se ve en la ventana, con los nombres y el resto aparte", async () => {
    await montar();
    pegar("1, Ana Paz\n2, Beto Luna\nTotal: 2");
    expect([filas(true), filas(false), q(".imp-aparte b").textContent]).toEqual([["Ana Paz", "Beto Luna"], ["Total: 2"], "Dejamos 1 aparte"]);
    usar().click();
    expect(lista()).toEqual(["Ana Paz", "Beto Luna"]);
  });

  it.each(["Dani\t3\nEva\t2", "Dani;3\nEva;2", '"Dani",3\n"Eva",2'])("con gente cargada, una planilla no entra cruda: %s", async (tabla) => {
    const p = await montar();
    escribir("Fito Soria");
    pegar(tabla);
    if (q(".importer")) usar().click();
    expect(p.parseNames()).toEqual(["Fito Soria", "Dani", "Eva"]);
    expect(ta().value).not.toMatch(/[\t;"]/);
  });

  it("con gente cargada, un renglón que empieza con alguien que ya está no se pierde", async () => {
    const p = await montar();
    escribir("Ana");
    pegar("Ver más\nAna, Beto, Carla\nDani, Eva");
    usar().click();
    vi.advanceTimersByTime(1000);
    expect(lista()).toEqual(["Ana", "Ana, Beto, Carla", "Dani, Eva"]);
    $("lista-cuidado-varias").click();
    expect(p.parseNames()).toEqual(["Ana", "Beto", "Carla", "Dani", "Eva"]);
  });

  it("lo pegado entra con sus minúsculas aunque traiga un renglón de más, y el arreglo se ofrece", async () => {
    await montar();
    pegar("ana paz\nBETO LUNA\ncarla\netc");
    expect(filas(true)).toEqual(["ana paz", "BETO LUNA", "carla"]);
    expect(q<HTMLInputElement>(".imp-case").checked).toBe(false);
    usar().click();
    expect(lista()).toEqual(["ana paz", "BETO LUNA", "carla"]);
  });

  it("quien ya estaba en la lista se nombra al sumar lo pegado", async () => {
    await montar();
    escribir("Fito Soria\nAna Paz");
    pegar(PAGINA);
    usar().click();
    expect($("csv-aviso").textContent).toBe("Se sumó 1 nombre. Ana Paz se repite: entra una vez.");
  });

  it("al volver a editar la selección, quien ya vino en esa carga no se dice repetido", async () => {
    await montar();
    escribir("Fito Soria\nGabi Mora");
    pegar("Leer más\nAna Paz\nBeto Luna\nCarla Roca");
    q<HTMLInputElement>('.imp-rows input[data-row="3"]').click();
    usar().click();
    $("csv-edit").click();
    q<HTMLInputElement>('.imp-rows input[data-row="3"]').click();
    usar().click();
    expect(lista()).toEqual(["Fito Soria", "Gabi Mora", "Ana Paz", "Beto Luna", "Carla Roca"]);
    expect($("csv-aviso").textContent).toBe("Se sumó 1 nombre");
  });

  it("con muchos nombres, lo que quedó aparte se dice arriba: el grupo está fuera de la vista", async () => {
    await montar();
    pegar(`Leer más\n${"ABCDEFGHIJKLM".split("").map((l) => `Ana ${l}${l.toLowerCase()}`).join("\n")}`);
    expect([q(".imp-aparte").hidden, q(".imp-aparte b").textContent]).toEqual([false, "Dejamos 1 aparte"]);
  });

  it("en el celular, al volver a editar con un filtro de Otro se ve cuál es", async () => {
    const p = await montar();
    vi.stubGlobal("matchMedia", (m: string) => ({ matches: m.includes("max-width"), addEventListener: () => undefined, removeEventListener: () => undefined }));
    try {
      p.loadFile("Nombre,Curso\nAna Paz,A\nBeto Luna,B\nCarla Roca,A\nDani Flores,A", "curso.csv");
      expect(q<HTMLDetailsElement>(".imp-mas").open).toBe(false);
      const filtro = q<HTMLSelectElement>(".imp-filter");
      filtro.value = "0";
      filtro.dispatchEvent(new Event("change"));
      usar().click();
      $("csv-edit").click();
      expect([q<HTMLDetailsElement>(".imp-mas").open, q<HTMLSelectElement>(".imp-filter").value]).toEqual([true, "0"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("un apellido con «de la» se pregunta igual, con el cuadro vacío y con gente cargada", async () => {
    const DE_LA = "de la Cruz, Juan\nde la Paz, Ana\nde la Cruz, Rosa";
    const p = await montar();
    pegar(DE_LA);
    expect([q(".imp-pide").textContent !== "", usar().disabled]).toEqual([true, true]);
    q<HTMLInputElement>('.imp-junta[value="si"]').click();
    usar().click();
    expect(p.parseNames()).toEqual(["de la Cruz Juan", "de la Paz Ana", "de la Cruz Rosa"]);
    escribir("Fito Soria");
    pegar(`${DE_LA}\nLos Tigres, 5to`);
    vi.advanceTimersByTime(1000);
    expect(q(".importer")).toBeNull();
    $("lista-cuidado-si").click();
    expect(p.parseNames()).toEqual(["Fito Soria", "de la Cruz Juan", "de la Paz Ana", "de la Cruz Rosa", "Los Tigres"]);
  });

  it("«1. Paz, Ana», numerado, se pregunta como sin números", async () => {
    await montar();
    pegar("1. Paz, Ana\n2. Rojas, Beto\n3. Vega, Eva");
    expect(usar().disabled).toBe(true);
    q<HTMLInputElement>('.imp-junta[value="si"]').click();
    expect(filas(true)).toEqual(["Paz Ana", "Rojas Beto", "Vega Eva"]);
  });

  it("una planilla con el nombre y el apellido, o con el equipo adelante, y un total abajo: se eligen las columnas", async () => {
    const p = await montar();
    pegar("1,Ana,Paz\n2,Beto,Ruiz\n3,Carla,Soto\n4,Dani,Vega\nTotal: 4");
    q<HTMLInputElement>('.imp-junta[value="si"]').click();
    expect([filas(true), filas(false)]).toEqual([["Ana Paz", "Beto Ruiz", "Carla Soto", "Dani Vega"], ["Total: 4"]]);
    q<HTMLInputElement>('.imp-junta[value="otra"]').click();
    // Cada celda de nombres, sin los números de la primera columna.
    expect([filas(true).length, filas(false)]).toEqual([8, ["Total: 4"]]);
    q<HTMLButtonElement>(".imp-cancel").click();
    pegar("Blanco,Ana Paz\nBlanco,Beto Ruiz\nBlanco,Carla Soto\nBlanco,Dani Vega\nTotal: 4");
    q<HTMLInputElement>('.imp-junta[value="no"]').click();
    usar().click();
    expect(p.parseNames()).toEqual(["Ana Paz", "Beto Ruiz", "Carla Soto", "Dani Vega"]);
  });

  it.each(["Participantes Juan Pérez, María López", "Participantes: Juan Pérez, María López"])("%s: el encabezado no se lleva a la gente", async (texto) => {
    const p = await montar();
    pegar(texto);
    vi.advanceTimersByTime(1000);
    expect($("lista-cuidado-varias").hidden).toBe(false);
    $("lista-cuidado-varias").click();
    expect(p.parseNames()).toEqual(["Juan Pérez", "María López"]);
  });

  it("cancelar no cambia nada", async () => {
    await montar();
    escribir("Fito Soria");
    pegar(CHAT);
    q<HTMLButtonElement>(".imp-cancel").click();
    expect(lista()).toEqual(["Fito Soria"]);
  });
});

describe("con varias personas en un renglón, Sellar pregunta antes de dejar a alguien afuera", () => {
  const DESPAREJOS = "Ana Paz, Beto Luna, Carla Roca, Dani Flores\nEva Vega, Fito Soria, Gabi Mora";
  const frena = async (): Promise<boolean> => (await import("./pregunta-comas")).faltaResponderLasComas();
  const botones = (): string[] => [...document.querySelectorAll<HTMLButtonElement>("#lista-cuidado button")].filter((b) => !b.hidden).map((b) => b.textContent ?? "");

  it("dice cuántos entran y cuántos no, y con un toque entran todos", async () => {
    const p = await montar();
    pegar(DESPAREJOS);
    vi.advanceTimersByTime(1000);
    expect([$("lista-cuidado-texto").textContent, botones()]).toEqual(["Entran 2. Quedan 5 afuera.", ["Solo los primeros", "Son varias personas"]]);
    expect(await frena()).toBe(true);
    expect(document.activeElement).toBe($("lista-cuidado"));
    $("lista-cuidado-varias").click();
    expect(p.parseNames()).toHaveLength(7);
    expect([await frena(), deshacer().hidden]).toEqual([false, false]);
  });

  it("si se dice que entran solo los primeros, no se pregunta más y se puede sellar", async () => {
    const p = await montar();
    pegar(DESPAREJOS);
    vi.advanceTimersByTime(1000);
    $("lista-cuidado-no").click();
    expect([await frena(), $("lista-cuidado-varias").hidden, $("lista-cuidado-no").hidden]).toEqual([false, true, true]);
    expect(p.parseNames()).toEqual(["Ana Paz", "Eva Vega"]);
  });

  it("los datos de una sola persona, un apellido con su Jr. y una cantidad no frenan", async () => {
    await montar();
    for (const texto of ["Ana Paz, Equipo Rojo, Capitana\nBeto", "Ana Paz, Capitana, La Paz\nBeto", "Rojas, Mateo, Jr.\nBeto", "Ana Paz, Ventas, 3\nBeto", "Ana Paz, Caja, ana@example.org\nBeto"]) {
      escribir(texto);
      expect(await frena(), texto).toBe(false);
    }
  });

  it("dos personas con una sola coma también se preguntan antes de sellar, y un apellido con su nombre no frena", async () => {
    const p = await montar();
    escribir("Ana Paz\nEva Luna, Fito Mamani\nCarla Roca");
    expect(await frena()).toBe(true);
    expect(botones()).toContain("Son varias personas");
    $("lista-cuidado-varias").click();
    expect(p.parseNames()).toEqual(["Ana Paz", "Eva Luna", "Fito Mamani", "Carla Roca"]);
    for (const texto of ["Ana Paz\nMamani Quispe, Juan Carlos", "Ana Paz\nEva Luna, Entregado", "Ana Paz\nEva Luna, La Paz", "Ana Paz\nEva Luna, Beto"]) {
      escribir(texto);
      expect(await frena(), texto).toBe(false);
    }
  });

  it("un renglón muy corto no esconde la pregunta que frena", async () => {
    await montar();
    escribir("X\nAna, Beto, Carla\nDani");
    ta().blur();
    vi.advanceTimersByTime(1000);
    expect($("lista-cuidado-texto").textContent).toBe("Entra solo Ana. Quedan 2 afuera.");
    $("lista-cuidado-varias").click();
    expect($("lista-cuidado-texto").textContent).toBe("X no entra: es muy corto.");
  });

  it("con alguien que no se lee como un nombre tampoco se pierde nadie", async () => {
    for (const [texto, cuantos] of [["Ana Paz, Beto Rojas, Eva Vega\nCarla, Dani\nFito, La Chela", 7], ["Ana, Beto, Carla\nDani, Eva\nFito, Gabi (5to B)", 7], ['Ana, Beto, Carla\nDani, Eva\nFito, Gabi "Chino"', 7]] as const) {
      const p = await montar();
      pegar(texto);
      vi.advanceTimersByTime(1000);
      expect(q(".importer"), texto).toBeNull();
      expect(await frena(), texto).toBe(true);
      $("lista-cuidado-varias").click();
      expect(p.parseNames(), texto).toHaveLength(cuantos);
    }
  });
});

it("los textos van en los dos idiomas, cortos, sin signos prohibidos y el inglés en ASCII", async () => {
  const { textosDeListaPegada } = await import("./lista-pegada-textos"), { textosDeLaVentana } = await import("./importer-textos");
  for (const l of ["es", "en"] as const) {
    const { motivo, aparte, sumar, sumarAnteriores, sonPersonas, noSon, quedan, soloAntes, sacamos, aLaVista, ...otros } = { ...textosDeListaPegada(l), ...textosDeLaVentana(l) };
    // Los de una planilla (`imp`) son los de siempre, y los de lo que no bajó (`noA`) dicen qué hacer: explican más, y su largo no se mide.
    const escritos = Object.entries(otros).filter((e): e is [string, string] => typeof e[1] === "string"), resto = escritos.filter(([k]) => !/^(?:imp|noA)/.test(k)).map(([, s]) => s);
    expect(resto.length).toBeGreaterThan(8);
    for (const [k, s] of escritos) {
      expect(s, k).toMatch(l === "en" ? /^[\x20-\x7e]+$/ : /./);
      expect(s, k).not.toMatch(/[;«»—·→]/u);
    }
    for (const s of [...Object.values(motivo), ...Object.values(aLaVista), ...resto, aparte(0), aparte(1), aparte(9), sumarAnteriores(1), sumarAnteriores(9), sonPersonas(6), noSon(1), noSon(2), quedan("Ana", 1, 2), quedan("Ana", 1, 1), quedan("", 2, 5), soloAntes("Ana"), sacamos("Total"), ...[true, false].flatMap((t) => [sumar(1, t), sumar(9, t)])]) {
      expect(s, s).toMatch(l === "en" ? /^[\x20-\x7e]+$/ : /./);
      expect(s, s).not.toMatch(/[;«»—·→]/u);
      expect(s.split(" ").length, s).toBeLessThanOrEqual(8);
    }
  }
});

describe("lo que se ve debajo del cuadro", () => {
  it("un renglón que puede ser una empresa dice cómo entra, al lado del botón que lo separa", async () => {
    await montar();
    pegar("Flores - Paz - Asociados");
    vi.advanceTimersByTime(2000);
    expect($("lista-cuidado-texto").textContent).toBe("Entra como 1 persona.");
    expect($("lista-cuidado-varias").hidden).toBe(false);
    $("lista-cuidado-varias").click();
    expect(lista()).toEqual(["Flores", "Paz", "Asociados"]);
  });

  it("al sumar, quien se distingue por su dibujo entra, y la marca de quien no va se sigue viendo", async () => {
    const p = await montar();
    escribir("Ana Paz\nBeto\n");
    pegar("Ana Paz 🌸\nCarla 🎉\nDani ❌");
    expect(p.parseNames()).toEqual(["Ana Paz", "Beto", "Ana Paz 🌸", "Carla", "Dani ❌"]);
  });

  it("tocar Sortear sin responder se nota aunque la pregunta ya esté a la vista", async () => {
    await montar();
    const seMovio = vi.fn();
    $("lista-cuidado").animate = seMovio;
    pegar("Ana Paz, Beto Rojas, Eva Vega\nCarla, Dani");
    vi.advanceTimersByTime(2000);
    const { faltaResponderLasComas } = await import("./pregunta-comas");
    expect(faltaResponderLasComas()).toBe(true);
    expect(seMovio).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.id).toBe("lista-cuidado");
  });

  it.each([["Asistentes Carlos Medinaceli", "Asistentes", ["Carlos Medinaceli"]], ["Alumnos Simón Bolívar, Juana Azurduy, Carlos Medinaceli", "Alumnos", ["Simón Bolívar", "Juana Azurduy", "Carlos Medinaceli"]]])("%s: si se saca la primera palabra, se dice", async (texto, palabra, van) => {
    for (const entrar of [(): void => pegar(texto), (p: Participantes): void => p.loadFile(texto, "gente.txt")]) {
      const p = await montar();
      entrar(p);
      expect(p.parseNames()).toEqual(van);
      expect($("csv-aviso").textContent).toContain(`Sacamos ${palabra}.`);
      // Lo que se pega después no lo vuelve a decir.
      p.loadFile("1. Fito\n2. Gina", "gente.txt");
      expect($("csv-aviso").textContent).not.toContain(`Sacamos ${palabra}`);
    }
  });

  it("si la ventana todavía no bajó, se abre al llegar, y con la lista ya sellada no", async () => {
    for (const abre of [true, false]) {
      vi.resetModules();
      const { abrirVentana } = await import("./importer-estado");
      const { parseTable } = await import("./csv");
      document.body.innerHTML = "";
      abrirVentana({ table: parseTable("Nombre,Curso\nAna,5\nBeto,6")!, fileName: "gente.csv" }, () => undefined, () => abre);
      expect(q(".importer")).toBeNull();
      await import("./importer");
      for (let i = 0; i < 5; i++) await Promise.resolve();
      expect(q(".importer") !== null).toBe(abre);
    }
  });

  describe("mientras la ventana baja", () => {
    const TABLA = "Nombre\tCurso\nAna Paz\t5to B\nBeto Luna\t6to A";
    const turno = async (): Promise<void> => {
      for (let i = 0; i < 20; i++) await Promise.resolve();
    };
    /** La herramienta con la ventana todavía en camino: llega, o falla, cuando la prueba lo dice. */
    async function conLaVentanaEnCamino(): Promise<{ p: Participantes; llega: () => Promise<void>; falla: () => Promise<void> }> {
      let si = (): void => undefined, no = (): void => undefined;
      vi.doMock("../carga-con-salida", () => ({
        conSusEstilos: (carga: Promise<unknown>) => carga,
        conSalida: (carga: Promise<unknown>, bien: (m: unknown) => void, mal: () => void) => {
          si = () => void carga.then(bien);
          no = mal;
          return new Promise(() => undefined);
        },
      }));
      const p = await montar();
      // Bajó con montar(): se olvida, como si todavía no hubiera llegado.
      (await import("./importer-estado")).ponerVentana(null);
      return { p, llega: async () => (si(), await turno()), falla: async () => (no(), await turno()) };
    }
    afterEach(() => vi.doUnmock("../carga-con-salida"));

    it("se dice, y Sellar no sigue sin la gente recién pegada", async () => {
      const { p, llega } = await conLaVentanaEnCamino();
      const { faltaResponderLasComas, hayComasPorResponder } = await import("./pregunta-comas"), { esperaLaVentana } = await import("./importer-estado");
      escribir("Carla Roca\nDani Vaca\n");
      expect(faltaResponderLasComas()).toBe(false);
      pegar(TABLA);
      expect($("lista-cuidado").hidden).toBe(false);
      expect($("lista-cuidado-texto").textContent).toBe("Abriendo tu lista.");
      expect(["si", "no", "varias", "deshacer"].every((b) => $(`lista-cuidado-${b}`).hidden)).toBe(true);
      expect(faltaResponderLasComas()).toBe(true);
      expect(document.activeElement?.id).toBe("lista-cuidado");
      // Nadie quedó afuera todavía: el celular no dice que falta confirmar a alguien (mundo/mundo.ts).
      expect(hayComasPorResponder()).toBe(false);
      // La misma otra vez no deja a nadie afuera, y con otra se dice que la de antes no entró: no abre dos, vale lo último.
      pegar(TABLA);
      expect($("lista-cuidado-texto").textContent).toBe("Abriendo tu lista.");
      pegar("Nombre\tCurso\nEva Paz\t5to B\nFito Luna\t6to A");
      expect($("lista-cuidado-texto").textContent).toBe("Abriendo la última lista.");
      await llega();
      expect(document.querySelectorAll(".importer")).toHaveLength(1);
      expect(filas(true)).toEqual(["Eva Paz", "Fito Luna"]);
      expect(esperaLaVentana()).toBe(false);
      usar().click();
      expect(p.parseNames()).toEqual(["Carla Roca", "Dani Vaca", "Eva Paz", "Fito Luna"]);
      // Cerrada la ventana, se puede volver a pegar la que quedó afuera: recién ahí se pide, y se va al pegarla.
      expect($("lista-cuidado").hidden).toBe(false);
      expect($("lista-cuidado-texto").textContent).toBe("Falta la lista anterior. Volvé a pegarla.");
      expect(faltaResponderLasComas()).toBe(false);
      pegar(TABLA);
      expect($("lista-cuidado-texto").textContent).toBe("Abriendo tu lista.");
      await llega();
      expect(document.querySelectorAll(".importer")).toHaveLength(1);
      expect($("lista-cuidado-texto").textContent).toBe("");
    });

    it("lo que se escribió mientras bajaba no se pisa: lo elegido se le suma, también al volver a editarlo", async () => {
      const { p, llega } = await conLaVentanaEnCamino();
      pegar(`${TABLA}\nEva Paz\t5to B`);
      escribir("Carla Roca\nDani Vaca");
      await llega();
      expect(usar().textContent).toBe("Sumar 3 nombres");
      usar().click();
      expect(p.parseNames()).toEqual(["Carla Roca", "Dani Vaca", "Ana Paz", "Beto Luna", "Eva Paz"]);
      $("csv-edit").click();
      await llega();
      q<HTMLInputElement>('.imp-rows input[data-row="1"]').click();
      usar().click();
      expect(p.parseNames()).toEqual(["Carla Roca", "Dani Vaca", "Ana Paz", "Eva Paz"]);
    });

    it("la lista que quedó afuera se pide también si se cancela la ventana, y deja de pedirse al escribir", async () => {
      const { llega } = await conLaVentanaEnCamino();
      pegar(TABLA);
      pegar("Nombre\tCurso\nEva Paz\t5to B\nFito Luna\t6to A");
      await llega();
      q<HTMLButtonElement>(".imp-cancel").click();
      expect($("lista-cuidado-texto").textContent).toBe("Falta la lista anterior. Volvé a pegarla.");
      ta().value = "Ana Paz";
      ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
      vi.advanceTimersByTime(2000);
      expect($("lista-cuidado-texto").textContent).toBe("");
    });

    it("si no baja, se dice que la lista no entró, y no se habla de la cuenta", async () => {
      const { p, falla } = await conLaVentanaEnCamino();
      const { faltaResponderLasComas } = await import("./pregunta-comas");
      escribir("Carla Roca\nDani Vaca");
      p.loadFile(TABLA, "gente.csv");
      expect(faltaResponderLasComas()).toBe(true);
      await falla();
      expect(faltaResponderLasComas()).toBe(false);
      expect(q(".cl-no-cargo p").textContent).toBe("No se pudo abrir tu lista. Revisá tu internet, volvé a cargar la página y probá de nuevo.");
      expect(q(".cl-no-cargo [data-accion=recargar]")).not.toBeNull();
      expect(p.parseNames()).toEqual(["Carla Roca", "Dani Vaca"]);
      // Se puede sortear sin esa gente, y el aviso no queda encima de la espera del sorteo.
      p.cerrarLista(true);
      expect(q(".cl-no-cargo")).toBeNull();
    });

    it("si tarda demasiado, Sellar deja de esperar, se dice, y si llega después no abre nada", async () => {
      const { p, llega } = await conLaVentanaEnCamino();
      const { faltaResponderLasComas } = await import("./pregunta-comas"), { TOPE_DE_LA_VENTANA_MS } = await import("./importer-estado");
      escribir("Carla Roca\nDani Vaca");
      p.loadFile(TABLA, "gente.csv");
      vi.advanceTimersByTime(TOPE_DE_LA_VENTANA_MS - 1);
      expect(faltaResponderLasComas()).toBe(true);
      vi.advanceTimersByTime(1);
      expect(faltaResponderLasComas()).toBe(false);
      expect(q(".cl-no-cargo p").textContent).toContain("No se pudo abrir tu lista.");
      expect($("lista-cuidado-texto").textContent).toBe("");
      await llega();
      expect(q(".importer")).toBeNull();
    });

    it("la segunda lista espera el tiempo entero, y no lo que le quedaba a la primera", async () => {
      const { p } = await conLaVentanaEnCamino();
      const { TOPE_DE_LA_VENTANA_MS, esperaLaVentana } = await import("./importer-estado");
      p.loadFile(TABLA, "gente.csv");
      vi.advanceTimersByTime(TOPE_DE_LA_VENTANA_MS - 1);
      p.loadFile("Nombre\tCurso\nEva Paz\t5to B\nFito Luna\t6to A", "otra.csv");
      vi.advanceTimersByTime(TOPE_DE_LA_VENTANA_MS - 1);
      expect(esperaLaVentana()).toBe(true);
      expect(q(".cl-no-cargo")).toBeNull();
      vi.advanceTimersByTime(1);
      expect(esperaLaVentana()).toBe(false);
      expect(q(".cl-no-cargo p").textContent).toContain("No se pudo abrir tu lista.");
      // La que se pegue después empieza de nuevo: no hay otra afuera.
      p.loadFile(TABLA, "gente.csv");
      expect($("lista-cuidado-texto").textContent).toBe("Abriendo tu lista.");
    });

    it("si llega a tiempo, el tope no dice nada después", async () => {
      const { p, llega } = await conLaVentanaEnCamino();
      const { TOPE_DE_LA_VENTANA_MS } = await import("./importer-estado");
      p.loadFile(TABLA, "gente.csv");
      await llega();
      vi.advanceTimersByTime(TOPE_DE_LA_VENTANA_MS * 2);
      expect(q(".importer")).not.toBeNull();
      expect(q(".cl-no-cargo")).toBeNull();
    });

    it("con la lista ya cerrada no aparece nada, llegue o falle", async () => {
      for (const como of ["llega", "falla"] as const) {
        const m = await conLaVentanaEnCamino();
        m.p.loadFile(TABLA, "gente.csv");
        m.p.cerrarLista(true);
        await m[como]();
        expect(q(".importer, .cl-no-cargo"), como).toBeNull();
      }
    });
  });

  it("la lista que dejó preparada un asistente entra tal cual, sin la ventana: es la que se va a sellar", async () => {
    const { FOR_THE_SITE, asTheSiteReads } = await import("../../packages/mcp/src/lists");
    for (const texto of ["Ana Paz\nBeto Luna\nCarla", "Ana 🌸\nBeto Luna\nCarla", "Ana Paz <ana@example.org>\nBeto Luna\nCarla", "*Ana Paz*\nBeto Luna", "Saludos\nAna Paz\nBeto Luna\nLeer más", "Ana Paz (1/2)\nAna Paz (2/2)\nBeto Luna", "+591 700 12345\n+591 700 12346"]) {
      const p = await montar();
      p.loadFile(texto, `${FOR_THE_SITE}-a-mug (1).txt`);
      expect(q(".importer"), texto).toBeNull();
      expect(p.parseNames(), texto).toEqual(texto.split("\n"));
      expect(asTheSiteReads(texto), texto).toEqual(texto.split("\n"));
    }
  });

  it("una planilla sin encabezado, con una celda que falta, abre la ventana. En un .txt son personas", async () => {
    const padron = "Ana,Paz,Luna\nBeto,Rojas\nCarla,Soto,Vega";
    const p = await montar();
    p.loadFile(padron, "padron.csv");
    expect(q(".importer")).not.toBeNull();
    const otra = await montar();
    otra.loadFile(padron, "gente.txt");
    expect(q(".importer")).toBeNull();
    expect($("lista-cuidado-varias").hidden).toBe(false);
  });

  it("los teléfonos de una lista de contactos quedan aparte, sin un botón que los publique de a todos", async () => {
    const p = await montar();
    p.loadFile("Ana Paz\n70012345\nBeto Luna\n70012346", "gente.txt");
    expect(filas(true)).toEqual(["Ana Paz", "Beto Luna"]);
    expect([...document.querySelectorAll<HTMLButtonElement>(".importer .imp-aparte button")].filter((b) => !b.hidden)).toHaveLength(0);
    usar().click();
    expect(p.parseNames()).toEqual(["Ana Paz", "Beto Luna"]);
  });

  it("una sola fila con su número adelante abre la ventana con el nombre, y no entra el número", async () => {
    const p = await montar();
    p.loadFile("12, Ana Paz, 5to B", "gente.csv");
    expect(filas(true)).toEqual(["Ana Paz"]);
    usar().click();
    expect(p.parseNames()).toEqual(["Ana Paz"]);
  });

  it("con dibujos o sin nada entre los nombres se avisa, y separados entran limpios", async () => {
    for (const [texto, van] of [["Ana 🎉 Wayra 🔥 Inti", ["Ana", "Wayra", "Inti"]], ["Ana Beto Carla Dani Eva Gina Hugo", ["Ana", "Beto", "Carla", "Dani", "Eva", "Gina", "Hugo"]], ["Ana. Beto. Carla.", ["Ana", "Beto", "Carla"]]] as const) {
      const p = await montar();
      pegar(texto);
      vi.advanceTimersByTime(2000);
      expect($("lista-cuidado-texto").textContent, texto).toBe("Entra como 1 persona.");
      $("lista-cuidado-varias").click();
      expect(p.parseNames(), texto).toEqual(van);
    }
  });

  it("con los colores del sistema, donde no hay fondo, el círculo de la opción elegida se ve", () => {
    const estilos = readFileSync(join(process.cwd(), "src/ui/importer.css"), "utf8");
    expect(estilos.slice(estilos.indexOf("(forced-colors: active)"))).toMatch(/^\(forced-colors: active\) \{ body [^{]*\.imp-opt input \{ position: static; opacity: 1; \}/);
  });

  it("con un nombre en cada celda, hasta responder solo se ve la pregunta", async () => {
    await montar();
    pegar("Ana Paz\tBeto Luna\tCarla Soria\nDani\tEva\tFito");
    expect(q(".importer").classList.contains("imp-pregunta")).toBe(true);
    q<HTMLInputElement>('.imp-junta[value="otra"]').click();
    expect(q(".importer").classList.contains("imp-pregunta")).toBe(false);
    usar().click();
    expect(lista()).toHaveLength(6);
  });
});
