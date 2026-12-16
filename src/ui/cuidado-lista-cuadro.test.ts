// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * La lista cuida a cada persona (`participants.ts` + `cuidado-lista.ts`), con el markup de verdad de `index.html`: el
 * apellido con coma no junta a dos personas, los nombres repetidos y los renglones muy cortos se dicen, y subir un archivo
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
  it("escrito a mano, cada renglón es una persona desde la primera tecla, sin tocar lo que se está escribiendo", async () => {
    const p = await montar();
    escribir(PADRON);
    expect(p.parseNames()).toEqual(["Mamani Quispe Juan", "Mamani Quispe Rosa"]);
    expect(cuenta()).toBe("Lista de 2 personas");
    expect(sellar().disabled).toBe(false);
    ta().setSelectionRange(5, 5);
    dejarDeTeclear();
    expect(ta().value).toBe(PADRON);
    expect(ta().selectionStart).toBe(5);
  });

  it("al salir del cuadro, la coma pasa a ser un espacio a la vista, y se dice", async () => {
    await montar();
    escribir(PADRON);
    salir();
    expect(ta().value).toBe("Mamani Quispe Juan\nMamani Quispe Rosa");
    expect(cuidado()).toBe("Cambiamos 2 comas por espacios, como en Mamani Quispe Juan.");
    salir();
    expect(ta().value).toBe("Mamani Quispe Juan\nMamani Quispe Rosa");
  });

  it("si vuelve al cuadro enseguida, no se le cambia nada mientras escribe", async () => {
    await montar();
    escribir(PADRON);
    ta().blur();
    ta().focus();
    vi.advanceTimersByTime(2000);
    expect(ta().value).toBe(PADRON);
  });

  it("un padrón de treinta renglones con los mismos apellidos, pegado debajo de otro nombre, son treinta y una personas", async () => {
    const p = await montar();
    escribir("Nora Rojas");
    pegar(Array.from({ length: 30 }, (_, i) => `Mamani Quispe, Persona ${String.fromCharCode(65 + (i % 26))}${i < 26 ? "a" : "b"}`).join("\n"));
    expect(p.parseNames()).toHaveLength(31);
    expect(ta().value).not.toContain(",");
    expect(aviso()).toBe("Cambiamos 30 comas por espacios, como en Mamani Quispe Persona Aa.");
    expect(aviso()).not.toContain("repetidos");
  });

  it("en un archivo con algunas comas, también", async () => {
    const p = await montar();
    p.loadFile(`Nora Rojas\nBeto Flores\nAna Vargas\n${PADRON}`, "curso.csv");
    expect(p.parseNames()).toEqual(["Nora Rojas", "Beto Flores", "Ana Vargas", "Mamani Quispe Juan", "Mamani Quispe Rosa"]);
    expect(aviso()).toContain("Cambiamos 2 comas por espacios");
  });

  it("un borrador guardado con comas vuelve con las dos personas, y se dice", async () => {
    sessionStorage.setItem("tinkazo.borrador", JSON.stringify({ texto: PADRON, premio: "", nw: 1 }));
    const p = await montar();
    p.reponerBorrador();
    expect(ta().value).toBe("Mamani Quispe Juan\nMamani Quispe Rosa");
    expect(aviso()).toContain("Recuperamos la lista que tenías en esta pestaña.");
    expect(aviso()).toContain("Cambiamos 2 comas por espacios");
  });

  it("con un número después de la coma, la pregunta de siempre y el cuadro sin tocar", async () => {
    await montar();
    escribir("Ana Quispe, 3\nBeto Rojas, 2");
    expect($("participaciones-aviso").style.display).toBe("");
    salir();
    expect(ta().value).toBe("Ana Quispe, 3\nBeto Rojas, 2");
    expect(cuidado()).toBe("");
  });

  it("un correo o un teléfono después de la coma no pasan al nombre", async () => {
    const p = await montar();
    const lista = "Ana Quispe, ana@example.org\nBeto Rojas, 70012345\nNora Flores, cel 700 12 345";
    escribir(lista);
    salir();
    expect(ta().value).toBe(lista);
    expect(p.parseNames()).toEqual(["Ana Quispe", "Beto Rojas", "Nora Flores"]);
    expect(cuidado()).toBe("");
  });

  it("el panel de varias participaciones encuentra a la persona aunque el cuadro todavía tenga la coma", async () => {
    await montar("/?modo=varias");
    escribir(PADRON);
    ($("btn-varias") as HTMLButtonElement).click();
    const mas = [...document.querySelectorAll<HTMLButtonElement>(".varias-mas")];
    expect(mas.map((b) => b.dataset.persona)).toEqual(["Mamani Quispe Juan", "Mamani Quispe Rosa"]);
    mas[0]?.click();
    expect(ta().value).toBe("Mamani Quispe Juan (1/2)\nMamani Quispe Juan (2/2)\nMamani Quispe Rosa");
  });
});

describe("los nombres repetidos", () => {
  it("escritos a mano, se dicen cuando se deja de teclear y no antes", async () => {
    await montar();
    escribir("Ana\nBeto\nAna");
    expect(cuidado()).toBe("");
    dejarDeTeclear();
    expect(cuidado()).toBe("Un nombre estaba dos veces igual: entra una sola vez.");
    escribir("Ana\nBeto\nAna Flores");
    expect(cuidado()).toBe("");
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
    escribir("Ana\nBeto\nAna");
    dejarDeTeclear();
    const antes = cuidado();
    escribir("Ana\nBeto\nAna\nBeto");
    expect(cuidado()).toBe(antes);
    dejarDeTeclear();
    expect(cuidado()).toBe("2 nombres estaban repetidos igual: cada uno entra una sola vez.");
  });

  it("un borrador con comas y con repetidos dice las dos cosas", async () => {
    sessionStorage.setItem("tinkazo.borrador", JSON.stringify({ texto: `${PADRON}\nAna\nAna`, premio: "", nw: 1 }));
    const p = await montar();
    p.reponerBorrador();
    expect(aviso()).toContain("Cambiamos 2 comas por espacios");
    expect(cuidado()).toBe("Un nombre estaba dos veces igual: entra una sola vez.");
  });

  it("una lista puesta por la página con comas y con repetidos, también", async () => {
    const p = await montar();
    p.setList(`${PADRON}\nAna\nAna`);
    expect(aviso()).toContain("Cambiamos 2 comas por espacios");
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
  it("pegadas en el cuadro vacío, la ventana propone las dos juntas", async () => {
    const p = await montar();
    pegar(PADRON);
    const columna = document.querySelector<HTMLSelectElement>(".imp-col");
    expect(columna?.selectedOptions[0]?.textContent).toBe("Columnas 1 y 2 juntas");
    document.querySelector<HTMLButtonElement>(".imp-use")?.click();
    expect(p.parseNames()).toEqual(["Mamani Quispe Juan", "Mamani Quispe Rosa"]);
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
    dejarDeTeclear();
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
        D.pegComas(1, "Rojas Ana"), D.pegComas(3, "Rojas Ana"), D.pegDistintos("Ana", 2, 0), D.pegDistintos("Ana", 2, 1), D.pegDistintos("Ana", 2, 3),
        D.pegVariasComas(1, "Ana"), D.pegVariasComas(2, "Ana"), D.pegTrasComa(1, "Ana"), D.pegTrasComa(2, "Ana"), D.pegCortas(1, "A", true), D.pegCortas(9, "1, 2", false),
        D.pegCeros, D.pegCero, D.impColumna, D.impJuntas, D.premioPublico,
      ].map(String);
      for (const s of textos) {
        expect(s, s).not.toMatch(/[;«»—·!¡→]/u);
        expect(s, s).not.toMatch(/undefined/);
        if (l === "en") expect(s, s).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });
});
