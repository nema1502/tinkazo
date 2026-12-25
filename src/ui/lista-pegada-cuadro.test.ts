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
    expect([$("lista-cuidado-texto").textContent, varias().hidden, varias().textContent]).toEqual(["Entra solo Ana.", false, "Son varias personas"]);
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
    expect(q(".imp-aparte b").textContent).toBe("Dejamos 3 aparte");
    // Una frase o un enlace no se suman de un toque: se marcan de a uno.
    expect(q<HTMLButtonElement>(".imp-aparte button").hidden).toBe(true);
    q<HTMLInputElement>('.imp-rows input[data-row="3"]').click();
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
    expect($("lista-cuidado-texto").textContent).toBe("Entra solo Ana.");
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

  it("si no se sabe si las columnas son personas se pregunta, y nadie queda afuera callado", async () => {
    await montar();
    pegar("Ana,Beto,Carla\nDani,Eva,Fito");
    expect(q(".imp-pide b").textContent).toBe("¿Son 6 personas?");
    expect([q(".imp-pide small").textContent, q('.imp-junta[value="no"] + span').textContent]).toEqual(["Ana, Beto, Carla, Dani…", "No, una por renglón"]);
    expect(usar().disabled).toBe(true);
    q<HTMLInputElement>('.imp-junta[value="otra"]').click();
    expect(document.querySelectorAll(".importer")).toHaveLength(1);
    expect(filas(true)).toEqual(["Ana", "Beto", "Carla", "Dani", "Eva", "Fito"]);
    // Se ve cómo queda, y con No se vuelve a las columnas.
    expect(q<HTMLInputElement>(".imp-junta:checked").value).toBe("otra");
    q<HTMLInputElement>('.imp-junta[value="no"]').click();
    expect(filas(true)).toEqual(["Ana", "Dani"]);
    q<HTMLInputElement>('.imp-junta[value="otra"]').click();
    usar().click();
    expect(lista()).toHaveLength(6);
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

  it("cancelar no cambia nada", async () => {
    await montar();
    escribir("Fito Soria");
    pegar(CHAT);
    q<HTMLButtonElement>(".imp-cancel").click();
    expect(lista()).toEqual(["Fito Soria"]);
  });
});

it("los textos van en los dos idiomas, cortos, sin signos prohibidos y el inglés en ASCII", async () => {
  const { textosDeListaPegada } = await import("./lista-pegada-textos");
  for (const l of ["es", "en"] as const) {
    const { motivo, aparte, sumar, sumarAnteriores, sonPersonas, soloAntes, aLaVista, ...resto } = textosDeListaPegada(l);
    for (const s of [...Object.values(motivo), ...Object.values(aLaVista), ...Object.values(resto), aparte(0), aparte(1), aparte(9), sumarAnteriores(1), sumarAnteriores(9), sonPersonas(6), soloAntes("Ana"), ...[true, false].flatMap((t) => [sumar(1, t), sumar(9, t)])]) {
      expect(s, s).toMatch(l === "en" ? /^[\x20-\x7e]+$/ : /./);
      expect(s, s).not.toMatch(/[;«»—·→]/u);
      expect(s.split(" ").length, s).toBeLessThanOrEqual(8);
    }
  }
});
