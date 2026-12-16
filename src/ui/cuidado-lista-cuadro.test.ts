// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * La lista cuida a cada persona (`participants.ts` + `cuidado-lista.ts`), con el markup de verdad de `index.html`: la
 * coma de Apellido, Nombre se pregunta con un toque, los nombres repetidos y los renglones muy cortos se dicen, y subir un archivo
 * encima de una lista escrita tiene vuelta. Con una lista limpia no sale nada nuevo.
 */

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const PADRON = "Mamani Quispe, Juan\nMamani Quispe, Rosa";

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const ta = (): HTMLTextAreaElement => $("ta") as HTMLTextAreaElement;
const sellar = (): HTMLButtonElement => $("btn-freeze") as HTMLButtonElement;
const cuenta = (): string => $("lista-cuenta").textContent ?? "";
const aviso = (): string => ($("csv-aviso").style.display === "none" ? "" : ($("csv-aviso").textContent ?? ""));
/** Lo que dice el aviso de debajo del cuadro, o vacío si no se ve. */
const cuidado = (): string => ($("lista-cuidado")?.hidden === false ? ($("lista-cuidado-texto").textContent ?? "") : "");

const boton = (cual: "si" | "no" | "ceros"): HTMLButtonElement => $(`lista-cuidado-${cual}`) as HTMLButtonElement;
const PREGUNTA = "¿Juan es parte del nombre? Ahora entra solo Mamani Quispe. Hay 2 renglones así.";

type Participantes = typeof import("./participants");

async function montar(busqueda = "/"): Promise<Participantes> {
  vi.resetModules();
  history.replaceState(null, "", busqueda);
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  const p = await import("./participants");
  const g = await import("./ganadores");
  const turnos = await import("./turnos");
  p.bindParticipants();
  g.montarGanadores();
  turnos.montarTurnos();
  p.renderNames();
  // jsdom no lo trae: sin él, lo pegado se escribe a mano en el cuadro.
  document.execCommand = () => false;
  vi.useFakeTimers();
  return p;
}

/** Escribir a mano: el cuadro con el foco, y el aviso que manda el navegador. */
const escribir = (valor: string): void => {
  ta().focus();
  ta().value = valor;
  ta().setSelectionRange(valor.length, valor.length);
  ta().dispatchEvent(new Event("input", { bubbles: true }));
};
/** Dejar de teclear, con el cuadro todavía con el foco. */
const dejarDeTeclear = (): void => void vi.advanceTimersByTime(2000);
/** Salir del cuadro. */
const salir = (): void => {
  ta().blur();
  vi.advanceTimersByTime(2000);
};
const pegar = (texto: string): void => {
  const e = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", { value: { getData: () => texto } });
  ta().dispatchEvent(e);
  // Sin nada que limpiar, lo escribe el navegador.
  if (!e.defaultPrevented) {
    ta().setRangeText(texto, ta().selectionStart, ta().selectionEnd, "end");
    ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
  }
};

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  history.replaceState(null, "", "/");
});

describe("el apellido primero, con una coma", () => {
  it("escrito a mano, se pregunta al salir del cuadro, y nada cambia hasta que se responde", async () => {
    const p = await montar();
    escribir(PADRON);
    expect(cuidado()).toBe("");
    salir();
    expect(cuidado()).toBe(PREGUNTA);
    expect([boton("si").hidden, boton("no").hidden, boton("ceros").hidden]).toEqual([false, false, true]);
    expect(ta().value).toBe(PADRON);
    boton("si").click();
    expect(ta().value).toBe("Mamani Quispe Juan\nMamani Quispe Rosa");
    expect(p.parseNames()).toEqual(["Mamani Quispe Juan", "Mamani Quispe Rosa"]);
    expect(cuenta()).toBe("Lista de 2 personas");
    expect(cuidado()).toBe("");
    expect([boton("si").hidden, boton("no").hidden]).toEqual([true, true]);
  });

  it("juntar pasa por el historial del cuadro: Ctrl+Z devuelve las comas", async () => {
    await montar();
    escribir(PADRON);
    salir();
    const ordenes: string[] = [];
    document.execCommand = (orden: string, _ui?: boolean, texto?: string): boolean => {
      ordenes.push(orden);
      ta().setRangeText(texto ?? "", ta().selectionStart, ta().selectionEnd, "end");
      ta().dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    };
    boton("si").click();
    expect(ordenes).toEqual(["insertText"]);
    expect(ta().value).toBe("Mamani Quispe Juan\nMamani Quispe Rosa");
  });

  it("dicho que no, el dato no pasa al nombre, no se publica y no se vuelve a preguntar por esos renglones", async () => {
    const p = await montar();
    const lista = "Ana Quispe, Entregado\nBeto Rojas, Listo\nCarla Flores, Yacuiba";
    escribir(lista);
    salir();
    expect(cuidado()).toBe("¿Entregado es parte del nombre? Ahora entra solo Ana Quispe. Hay 3 renglones así.");
    boton("no").click();
    expect(cuidado()).toBe("");
    expect(ta().value).toBe(lista);
    expect(p.parseNames()).toEqual(["Ana Quispe", "Beto Rojas", "Carla Flores"]);
    salir();
    expect(cuidado()).toBe("");
    // Uno nuevo se pregunta solo, y juntar no toca a los otros.
    escribir(`${lista}\nMamani, Juan`);
    salir();
    expect(cuidado()).toBe("¿Juan es parte del nombre? Ahora entra solo Mamani.");
    boton("si").click();
    expect(ta().value).toBe(`${lista}\nMamani Juan`);
  });

  it("una persona con dos datos que no son su nombre sigue siendo una, y se dice", async () => {
    const p = await montar();
    escribir("Ana Quispe, Entregado\nBeto Rojas, Listo\nAna Quispe, Nuevo");
    salir();
    boton("no").click();
    expect(p.parseNames()).toEqual(["Ana Quispe", "Beto Rojas"]);
    expect(cuidado()).toBe("Ana Quispe está en 2 renglones distintos y entra una sola vez. Si no es la misma persona, agregá una inicial.");
  });

  it("no se pregunta por el renglón que se está escribiendo", async () => {
    await montar();
    escribir("Ana Vargas\nBeto Flores\nMamani, Jua");
    dejarDeTeclear();
    expect(cuidado()).toBe("");
    salir();
    expect(cuidado()).toBe("¿Jua es parte del nombre? Ahora entra solo Mamani.");
  });

  it("al tocar Sellar la lista con alguien que quedaría afuera, la pregunta toma el foco", async () => {
    await montar();
    escribir(`${PADRON}\nBeto Rojas`);
    const { faltaResponderLasComas } = await import("./pregunta-comas");
    expect(faltaResponderLasComas()).toBe(true);
    expect(cuidado()).toBe(PREGUNTA);
    expect(document.activeElement).toBe($("lista-cuidado"));
    boton("no").click();
    expect(faltaResponderLasComas()).toBe(false);
  });

  it("cambiar cuántas veces participa alguien no borra a quien comparte el apellido: primero se responde", async () => {
    await montar("/?modo=varias");
    const lista = `${PADRON}\nBeto Rojas`;
    escribir(lista);
    ($("btn-varias") as HTMLButtonElement).click();
    const mas = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>(".varias-mas")];
    mas().at(-1)?.click();
    expect(ta().value).toBe(lista);
    expect(cuidado()).toBe(PREGUNTA);
    boton("si").click();
    mas()[0]?.click();
    expect(ta().value).toBe("Mamani Quispe Juan (1/2)\nMamani Quispe Juan (2/2)\nMamani Quispe Rosa\nBeto Rojas");
  });

  it("los números de una lista tampoco se usan hasta responder", async () => {
    await montar("/?modo=varias");
    const lista = `Ana Quispe, 2\n${PADRON}`;
    escribir(lista);
    ($("btn-part-si") as HTMLButtonElement).click();
    expect(ta().value).toBe(lista);
    boton("si").click();
    ($("btn-part-si") as HTMLButtonElement).click();
    expect(ta().value.split("\n")).toEqual(["Ana Quispe (1/2)", "Ana Quispe (2/2)", "Mamani Quispe Juan", "Mamani Quispe Rosa"]);
  });

  it("la lista entra igual pegada de una vez, de a un renglón o en un archivo", async () => {
    const todo = `Nora Rojas\nBeto Flores\nAna Vargas\n${PADRON}`;
    const entrar: Array<(p: Participantes) => void> = [
      () => pegar(todo),
      () => todo.split("\n").forEach((r) => pegar(ta().value ? `\n${r}` : r)),
      (p) => p.loadFile(todo, "curso.csv"),
      (p) => p.setList(todo),
    ];
    for (const como of entrar) {
      const p = await montar();
      como(p);
      salir();
      expect(ta().value).toBe(todo);
      expect(cuidado()).toBe(PREGUNTA);
      boton("si").click();
      expect(p.parseNames()).toEqual(["Nora Rojas", "Beto Flores", "Ana Vargas", "Mamani Quispe Juan", "Mamani Quispe Rosa"]);
    }
  });

  it("un padrón de treinta renglones con los mismos apellidos, pegado debajo de otro nombre, son treinta y una personas", async () => {
    const p = await montar();
    escribir("Nora Rojas");
    pegar(Array.from({ length: 30 }, (_, i) => `Mamani Quispe, Persona ${String.fromCharCode(65 + (i % 26))}${i < 26 ? "a" : "b"}`).join("\n"));
    expect(cuidado()).toBe("¿Persona Aa es parte del nombre? Ahora entra solo Mamani Quispe. Hay 30 renglones así.");
    boton("si").click();
    expect(p.parseNames()).toHaveLength(31);
    expect(ta().value).not.toContain(",");
  });

  it("un borrador guardado con comas vuelve igual, y se pregunta", async () => {
    sessionStorage.setItem("tinkazo.borrador", JSON.stringify({ texto: PADRON, premio: "", nw: 1 }));
    const p = await montar();
    p.reponerBorrador();
    expect(ta().value).toBe(PADRON);
    expect(aviso()).toBe("Recuperamos la lista que tenías en esta pestaña.");
    expect(cuidado()).toBe(PREGUNTA);
  });

  it("con un número antes de la coma, dice que el renglón no entra", async () => {
    await montar();
    escribir("Nora Rojas\n1, Ana Quispe");
    salir();
    expect(cuidado()).toBe("¿Ana Quispe es parte del nombre? Ahora ese renglón no entra.");
  });

  it("con un número después de la coma, la pregunta de siempre y el cuadro sin tocar", async () => {
    await montar();
    escribir("Ana Quispe, 3\nBeto Rojas, 2");
    expect($("participaciones-aviso").style.display).toBe("");
    salir();
    expect(ta().value).toBe("Ana Quispe, 3\nBeto Rojas, 2");
    expect(cuidado()).toBe("");
  });

  it("un correo o un teléfono después de la coma no pasan al nombre ni se pregunta por ellos", async () => {
    const p = await montar();
    const lista = "Ana Quispe, ana@example.org\nBeto Rojas, 70012345\nNora Flores, cel 700 12 345";
    escribir(lista);
    salir();
    expect(ta().value).toBe(lista);
    expect(p.parseNames()).toEqual(["Ana Quispe", "Beto Rojas", "Nora Flores"]);
    expect(cuidado()).toBe("");
  });

  it("al cambiar de idioma, la pregunta se vuelve a escribir", async () => {
    await montar();
    escribir(PADRON);
    salir();
    (await import("../i18n")).setLang("en");
    expect(cuidado()).toBe("Is Juan part of the name? Right now only Mamani Quispe goes in. 2 lines are like that.");
  });
});

describe("los nombres repetidos", () => {
  it("escritos a mano, se dicen cuando se deja de teclear y no antes", async () => {
    await montar();
    escribir("Ana\nBeto\nAna\n");
    expect(cuidado()).toBe("");
    dejarDeTeclear();
    expect(cuidado()).toBe("Un nombre estaba dos veces igual: entra una sola vez.");
    escribir("Ana\nBeto\nAna Flores");
    expect(cuidado()).toBe("");
  });

  it("un nombre a medio escribir que coincide con otro no se avisa: ese renglón espera a que se salga de él", async () => {
    await montar();
    escribir("Ana\nBeto\nAna");
    dejarDeTeclear();
    expect(cuidado()).toBe("");
    salir();
    expect(cuidado()).toBe("Un nombre estaba dos veces igual: entra una sola vez.");
  });

  it("no dice que estaban iguales si no lo estaban: dos contactos distintos con el mismo nombre", async () => {
    await montar();
    escribir("Ana, ana.uno@example.org\nBeto\nAna, ana.dos@example.org");
    salir();
    expect(cuidado()).toBe("Ana está en 2 renglones distintos y entra una sola vez. Si no es la misma persona, agregá una inicial.");
    expect(cuidado()).not.toContain("igual:");
  });

  it("una persona con dos estados entra una sola vez, sin publicar el estado, y se dice", async () => {
    const p = await montar();
    const lista = "Ana Quispe, Confirmada\nBeto Rojas, Pagado\nAna Quispe, Pendiente";
    escribir(lista);
    salir();
    expect(p.parseNames()).toEqual(["Ana Quispe", "Beto Rojas"]);
    expect(ta().value).toBe(lista);
    expect(cuidado()).toBe("Ana Quispe está en 2 renglones distintos y entra una sola vez. Si no es la misma persona, agregá una inicial.");
  });

  it("lo que queda detrás de la coma se dice, para que nadie crea que entra", async () => {
    await montar();
    escribir("Ana Quispe, La Paz\nBeto Rojas, Oruro\nCarla Flores");
    salir();
    expect(cuidado()).toBe("De 2 renglones entra solo lo que va antes de la coma, como Ana Quispe.");
  });

  it("mientras se sigue escribiendo, el aviso que ya está no cambia con cada tecla: espera a que se deje de teclear", async () => {
    await montar();
    escribir("Ana\nBeto\nAna\n");
    dejarDeTeclear();
    const antes = cuidado();
    expect(antes).not.toBe("");
    escribir("Ana\nBeto\nAna\nBeto\n");
    expect(cuidado()).toBe(antes);
    dejarDeTeclear();
    expect(cuidado()).toBe("2 nombres estaban repetidos igual: cada uno entra una sola vez.");
  });

  it("con la pregunta por la coma y con repetidos, una cosa por vez", async () => {
    const p = await montar();
    p.setList(`${PADRON}\nAna\nAna`);
    expect(cuidado()).toBe(PREGUNTA);
    boton("si").click();
    expect(cuidado()).toBe("Un nombre estaba dos veces igual: entra una sola vez.");
  });

  it("un renglón con varias comas dice qué es lo único que entra", async () => {
    await montar();
    escribir("Ana, Nora, Beto\nCarla Flores");
    salir();
    expect(cuidado()).toBe("Un renglón tiene varias comas: entra solo Ana. Dejá un nombre por renglón.");
    expect(ta().value).toBe("Ana, Nora, Beto\nCarla Flores");
  });
});

describe("un Amigo secreto con dos nombres escritos exactamente igual", () => {
  it("no se sella y lo explica con el mismo texto que ya usa para los parecidos", async () => {
    await montar("/?modo=turnos");
    const turnos = await import("./turnos");
    turnos.ponerModoAmigo(true);
    escribir("Nora\nBeto\nNora\nCarla");
    expect(sellar().disabled).toBe(true);
    expect($("sellar-resumen").textContent).toBe("Nora está dos veces. Si son dos personas, agregá una inicial.");
    expect(turnos.amigoRepetidoEnElCuadro()).toBe("Nora");
    dejarDeTeclear();
    // No se contradice con otro aviso que diga que entra una sola vez.
    expect(cuidado()).toBe("");
    escribir("Nora\nBeto\nNora P\nCarla");
    expect(sellar().disabled).toBe(false);
  });

  it("pegada, el aviso de arriba tampoco dice que entra una sola vez", async () => {
    await montar("/?modo=turnos");
    (await import("./turnos")).ponerModoAmigo(true);
    pegar("Nora\nBeto\nNora\nCarla");
    expect(aviso()).toBe("");
    expect(sellar().disabled).toBe(true);
  });
});

describe("los renglones de un solo carácter", () => {
  const CIEN = Array.from({ length: 100 }, (_, i) => String(i + 1)).join("\n");

  it("del 1 al 100: dice que nueve no entran, y un toque los escribe como 01, 02 y 03", async () => {
    const p = await montar();
    pegar(CIEN);
    expect(p.parseNames()).toHaveLength(91);
    expect(cuidado()).toBe("9 renglones son muy cortos y no entran: 1, 2, 3 y 6 más.");
    const boton = $("lista-cuidado-ceros") as HTMLButtonElement;
    expect(boton.hidden).toBe(false);
    expect(boton.textContent).toBe("Escribirlos como 01, 02 y 03");
    boton.click();
    expect(p.parseNames()).toHaveLength(100);
    expect(ta().value.split("\n").slice(0, 11)).toEqual(["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11"]);
    expect(cuidado()).toBe("");
  });

  it("con un espacio al final de cada número, la lista no se vacía creyendo que es una numeración", async () => {
    const p = await montar();
    pegar("1 \n2 \n10 \n11 ");
    expect(p.parseNames()).toEqual(["10", "11"]);
    expect(cuidado()).toContain("2 renglones son muy cortos");
  });

  it("un archivo con los números del 1 al 9 entra al cuadro en vez de decir que no trae nombres", async () => {
    const p = await montar();
    p.loadFile("1\n2\n3\n4\n5\n6\n7\n8\n9", "mesas.txt");
    expect(cuidado()).toContain("9 renglones son muy cortos");
    ($("lista-cuidado-ceros") as HTMLButtonElement).click();
    expect(p.parseNames()).toHaveLength(9);
  });

  it("una letra suelta se dice, sin ofrecer los ceros", async () => {
    await montar();
    escribir("A\nBeto\nCarla");
    dejarDeTeclear();
    expect(cuidado()).toBe("Un renglón es muy corto y no entra: A. Escribí el nombre completo.");
    expect($("lista-cuidado-ceros").hidden).toBe(true);
  });

  it("la primera letra del nombre que se está escribiendo no se avisa", async () => {
    await montar();
    escribir("Beto\nCarla\nA");
    dejarDeTeclear();
    expect(cuidado()).toBe("");
  });

  it("tampoco se avisa el renglón que se está escribiendo si ya había otro corto", async () => {
    await montar();
    escribir("B\nCarla\nNora\nA");
    dejarDeTeclear();
    expect(cuidado()).toBe("Un renglón es muy corto y no entra: B. Escribí el nombre completo.");
    salir();
    expect(cuidado()).toContain("2 renglones son muy cortos y no entran: B y A.");
  });

  it("al escribir los ceros, el cursor sigue donde estaba y la nota de arriba no se va", async () => {
    await montar();
    pegar("1\n2\nAna Quispe\nBeto Rojas\nAna Quispe");
    const nota = aviso();
    expect(nota).toContain("dos veces igual");
    ta().setSelectionRange(7, 7);
    ($("lista-cuidado-ceros") as HTMLButtonElement).click();
    expect(ta().value).toBe("01\n02\nAna Quispe\nBeto Rojas\nAna Quispe");
    expect(ta().selectionStart).toBe(9);
    expect(aviso()).toBe(nota);
  });
});

describe("subir un archivo encima de una lista escrita", () => {
  it("deja a la vista Recuperar la lista anterior, y la trae de vuelta", async () => {
    const p = await montar();
    escribir("Ana\nBeto\nCarla");
    p.loadFile("Nora Rojas\nDiego Flores", "otra.csv");
    expect(p.parseNames()).toEqual(["Nora Rojas", "Diego Flores"]);
    expect($("btn-recuperar").style.display).toBe("");
    expect(p.recuperarLaPisada()).toBe(true);
    expect(ta().value).toBe("Ana\nBeto\nCarla");
    expect($("btn-recuperar").style.display).toBe("none");
    // Sin nada pisado, la lista del sorteo anterior sigue siendo de `draw.ts`.
    expect(p.recuperarLaPisada()).toBe(false);
  });

  it("desde la ventana de importar, también", async () => {
    const p = await montar();
    escribir("Ana\nBeto\nCarla");
    p.loadFile("Nombre,Correo\nNora Rojas,nora@example.org\nDiego Flores,diego@example.org", "otra.csv");
    document.querySelector<HTMLButtonElement>(".imp-use")?.click();
    expect(p.parseNames()).toEqual(["Nora Rojas", "Diego Flores"]);
    expect($("btn-recuperar").style.display).toBe("");
    // Editar la selección del mismo archivo no pierde la lista de antes.
    ($("csv-edit") as HTMLButtonElement).click();
    document.querySelector<HTMLButtonElement>(".imp-use")?.click();
    expect(p.recuperarLaPisada()).toBe(true);
    expect(ta().value).toBe("Ana\nBeto\nCarla");
  });

  it("con el cuadro vacío, o con el mismo archivo otra vez, no hay nada que recuperar", async () => {
    const p = await montar();
    p.loadFile("Nora Rojas\nDiego Flores", "otra.csv");
    expect($("btn-recuperar").style.display).toBe("none");
    p.loadFile("Nora Rojas\nDiego Flores", "otra.csv");
    expect($("btn-recuperar").style.display).toBe("none");
  });

  it("el botón de la página prueba primero con la lista pisada", () => {
    const main = readFileSync(join(process.cwd(), "src/main.ts"), "utf8");
    expect(main).toContain("if (!recuperarLaPisada()) recuperarLista();");
  });
});

describe("dos columnas de nombres sin encabezado", () => {
  const q = <E extends HTMLElement>(sel: string): E => document.querySelector(sel) as E;
  const responder = (valor: "si" | "no"): void => q<HTMLInputElement>(`.imp-junta[value="${valor}"]`).click();
  const usar = (): HTMLButtonElement => q<HTMLButtonElement>(".imp-use");

  it("la ventana no elige por su cuenta: pregunta si van juntas, y Usar espera la respuesta", async () => {
    const p = await montar();
    pegar("Mamani Quispe, Juan\nMamani Quispe, Rosa\nRojas, Juan");
    expect(usar().disabled).toBe(true);
    expect(q(".imp-need").textContent).toMatch(/^Falta decir si la columna [12] es parte del nombre\.$/);
    expect(document.querySelector(".imp-junta:checked")).toBeNull();
    expect(document.querySelector(".imp-dup")).toBeNull();
    responder("si");
    expect(q<HTMLSelectElement>(".imp-col").selectedOptions[0]?.textContent).toBe("Columnas 1 y 2 juntas");
    expect(q<HTMLInputElement>(".imp-junta:checked").value).toBe("si");
    usar().click();
    expect(p.parseNames()).toEqual(["Mamani Quispe Juan", "Mamani Quispe Rosa", "Rojas Juan"]);
  });

  it("quien trae un solo nombre, sin nada en la otra columna, entra igual", async () => {
    const p = await montar();
    pegar(`Nora Rojas\n${PADRON}`);
    responder("si");
    usar().click();
    expect(p.parseNames()).toEqual(["Nora Rojas", "Mamani Quispe Juan", "Mamani Quispe Rosa"]);
  });

  it("dicho que no, entra solo el nombre y el otro dato no se publica", async () => {
    const p = await montar();
    pegar("Ana Quispe, Entregado\nBeto Rojas, Listo\nAna Quispe, Listo");
    responder("si");
    responder("no");
    expect(q<HTMLInputElement>(".imp-junta:checked").value).toBe("no");
    expect(q(".imp-need").textContent).toBe("");
    q<HTMLSelectElement>(".imp-col").value = "0";
    q(".imp-col").dispatchEvent(new Event("change", { bubbles: true }));
    usar().click();
    expect(p.parseNames()).toEqual(["Ana Quispe", "Beto Rojas"]);
  });

  it("la lista que no trae esas dos columnas no pregunta nada", async () => {
    await montar();
    pegar("Ana Quispe,ana@example.org\nBeto Rojas,beto@example.org");
    expect(document.querySelector(".imp-junta")).toBeNull();
    expect(usar().disabled).toBe(false);
  });
});

describe("una lista limpia", () => {
  it.each([
    ["escrita", (): void => escribir("Ana Quispe\nBeto Mamani\nCarla Flores")],
    ["pegada", (): void => pegar("Ana Quispe\nBeto Mamani\nCarla Flores")],
  ])("%s no muestra ningún aviso, botón ni pregunta", async (_como, poner) => {
    await montar();
    poner();
    dejarDeTeclear();
    salir();
    expect(ta().value).toBe("Ana Quispe\nBeto Mamani\nCarla Flores");
    expect(cuidado()).toBe("");
    expect(aviso()).toBe("");
    expect($("btn-recuperar").style.display).toBe("none");
    expect($("participaciones-aviso").style.display).toBe("none");
    expect(sellar().disabled).toBe(false);
  });

  it("con la lista cerrada no queda ningún aviso ni se toca el cuadro", async () => {
    const p = await montar();
    escribir("Ana\nBeto\nAna");
    salir();
    expect(cuidado()).not.toBe("");
    p.cerrarLista(true);
    expect(cuidado()).toBe("");
  });
});

describe("el premio queda a la vista de todos", () => {
  it("lo dice una línea debajo del campo, en los dos idiomas, atada al campo", async () => {
    await montar();
    const linea = $("prize-publico");
    expect(linea.textContent).toBe("El premio queda a la vista de todos. No pongas nombres ni direcciones.");
    expect(linea.dataset.i).toBe("premioPublico");
    expect($("prize").compareDocumentPosition(linea) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect($("prize").getAttribute("aria-describedby")).toBe("prize-publico");
    expect(T.en.premioPublico).toBe("Everyone can see the prize. Don't write names or addresses.");
  });
});

describe("los textos nuevos", () => {
  it("van en los dos idiomas, sin signos prohibidos, y el inglés en ASCII", () => {
    for (const l of ["es", "en"] as const) {
      const D = T[l];
      const textos = [
        D.pegPregunta(1, "Rojas", "Ana"), D.pegPregunta(3, "Rojas", "Ana"), D.pegPregunta(1, "", "Ana"), D.pegDistintos("Ana", 2, 0), D.pegDistintos("Ana", 2, 1), D.pegDistintos("Ana", 2, 3),
        D.pegVariasComas(1, "Ana"), D.pegVariasComas(2, "Ana"), D.pegTrasComa(1, "Ana"), D.pegTrasComa(2, "Ana"), D.pegCortas(1, "A", true), D.pegCortas(9, "1, 2", false),
        D.pegCeros, D.pegCero, D.pegSi, D.pegNo, D.impColumna, D.impJuntas, D.impJuntar, D.impFaltaJuntar, D.premioPublico,
      ].map(String);
      for (const s of textos) {
        expect(s, s).not.toMatch(/[;«»—·!¡→]/u);
        expect(s, s).not.toMatch(/undefined/);
        if (l === "en") expect(s, s).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });
});
