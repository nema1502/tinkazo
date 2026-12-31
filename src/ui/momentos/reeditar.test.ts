// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ImportResult } from "../importer-estado";

/**
 * Volver a editar la selección de un archivo importado (Editar selección, `#csv-edit`) con la herramienta por momentos: lo que
 * esa carga había sumado se cambia por la selección nueva, así destildar a alguien lo saca de la lista, y nunca se borran los
 * nombres que había antes del archivo ni los que se escribieron a mano (#626, partes 7 y 8). La ventana de importar se cambia
 * por una de mentira que devuelve la selección que la prueba elige: lo que se mira es qué queda en el cuadro.
 */
const h = vi.hoisted(() => ({ elegir: null as ((r: ImportResult) => void) | null }));
vi.mock("../importer-estado", async (orig) => ({
  ...(await orig<typeof import("../importer-estado")>()),
  abrirVentana: (_s: unknown, alElegir: (r: ImportResult) => void) => {
    h.elegir = alElegir;
  },
}));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const ta = (): HTMLTextAreaElement => $<HTMLTextAreaElement>("ta");

let momentos: typeof import("./momentos") | null = null;

/** La ventana de importar de mentira devuelve esos nombres, como si se hubieran elegido y aplicado. */
function elegirEnLaVentana(names: string[]): void {
  const alElegir = h.elegir;
  expect(alElegir).not.toBeNull();
  alElegir?.(seleccion(names));
}

/** Lo que devuelve la ventana de importar con esos nombres elegidos. */
const seleccion = (names: string[]): ImportResult => ({ names, picked: names.length, total: 3, mode: "other", hand: 0, source: null, skipped: 0, invisibles: 0 });

it("el título de Luma se propone recién al confirmar y se retira al cambiar de lista", async () => {
  const p = await montar(false);
  const propuestas: string[] = [];
  const alProponer = (e: Event) => propuestas.push((e as CustomEvent<string>).detail);
  document.addEventListener("tinkazo:propuesta-luma", alProponer);
  try {
    const { parseTable } = await import("../csv");
    const { detectSource } = await import("../quienes-entran");
    const archivo = "name,guest_id,checked_in_at,event_name\nAna,1,10:00,Feria Sur\nBeto,2,10:01,Feria Sur";
    const source = detectSource(parseTable(archivo)!);
    expect(source).toBe("luma");
    expect(detectSource(parseTable(archivo.replace("checked_in_at", "hora"))!)).toBeNull();
    p.loadFile(archivo, "privado.csv");
    expect(propuestas).toEqual([]);
    h.elegir?.({ ...seleccion(["Ana", "Beto"]), source });
    expect(propuestas).toEqual(["Feria Sur"]);
    p.setList("Otra lista");
    expect(propuestas).toEqual(["Feria Sur", ""]);
  } finally {
    document.removeEventListener("tinkazo:propuesta-luma", alProponer);
  }
});

/** La herramienta, con o sin la bandera de los momentos, y una lista escrita a mano. */
async function montar(bandera: boolean): Promise<typeof import("../participants")> {
  vi.resetModules();
  h.elegir = null;
  sessionStorage.clear();
  history.replaceState(null, "", "/#sortear");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  if (bandera) document.body.dataset.ficha = "momentos";
  (await import("../../i18n")).setLang("es");
  const p = await import("../participants");
  p.bindParticipants();
  p.renderNames();
  if (bandera) {
    momentos = await import("./momentos");
    momentos.montarMomentos();
  }
  ta().value = "Ana Quispe\nBeto Rojas";
  ta().dispatchEvent(new Event("input", { bubbles: true }));
  return p;
}

/** Un archivo de dos columnas abre la ventana de importar; la prueba elige qué nombres trae. */
function importar(p: typeof import("../participants"), names: string[]): void {
  p.loadFile("nombre,correo\nAna Quispe,ana@example.org\nCarla Suarez,carla@example.org\nDiego Flores,diego@example.org", "invitados.csv");
  elegirEnLaVentana(names);
}

/** Editar selección vuelve a abrir la ventana con el mismo archivo; la prueba elige otra vez. */
function reeditar(names: string[]): void {
  h.elegir = null;
  $("csv-edit").click();
  elegirEnLaVentana(names);
}

afterEach(() => {
  momentos?.desmontarMomentos();
  momentos = null;
  delete document.body.dataset.ficha;
  document.body.innerHTML = "";
});

describe("volver a editar la selección de un archivo, por momentos", () => {
  it("si la primera carga no sumó a nadie (ya estaban todos), editarla no borra los nombres que había", async () => {
    const p = await montar(true);
    importar(p, ["Ana Quispe"]);
    expect(ta().value).toBe("Ana Quispe\nBeto Rojas");
    reeditar(["Ana Quispe", "Carla Suarez"]);
    expect(ta().value.split("\n")).toEqual(["Ana Quispe", "Beto Rojas", "Carla Suarez"]);
  });

  it("si la primera carga sumó, editarla suma lo nuevo y deja lo de antes, como Traer más nombres", async () => {
    const p = await montar(true);
    importar(p, ["Carla Suarez"]);
    expect(ta().value.split("\n")).toEqual(["Ana Quispe", "Beto Rojas", "Carla Suarez"]);
    reeditar(["Carla Suarez", "Diego Flores"]);
    expect(ta().value.split("\n")).toEqual(["Ana Quispe", "Beto Rojas", "Carla Suarez", "Diego Flores"]);
    // Recuperar la lista anterior sigue devolviendo la de antes del archivo.
    expect(p.recuperarLaPisada()).toBe(true);
    expect(ta().value).toBe("Ana Quispe\nBeto Rojas");
  });

  it("lo que se escribió a mano después de la primera carga tampoco se pierde", async () => {
    const p = await montar(true);
    importar(p, ["Carla Suarez"]);
    ta().value = `${ta().value}\nElena Condori`;
    ta().dispatchEvent(new Event("input", { bubbles: true }));
    reeditar(["Carla Suarez", "Diego Flores"]);
    expect(ta().value.split("\n")).toEqual(["Ana Quispe", "Beto Rojas", "Carla Suarez", "Elena Condori", "Diego Flores"]);
  });

  it("destildar a alguien en la ventana lo saca de la lista, y quien estaba antes del archivo o se escribió a mano queda", async () => {
    const p = await montar(true);
    importar(p, ["Carla Suarez", "Diego Flores"]);
    expect(ta().value.split("\n")).toEqual(["Ana Quispe", "Beto Rojas", "Carla Suarez", "Diego Flores"]);
    ta().value = `${ta().value}\nElena Condori`;
    ta().dispatchEvent(new Event("input", { bubbles: true }));
    // Ana también viene en el archivo, pero ya estaba antes: destildarla no la saca, no la trajo esta carga.
    // Quien sigue elegido queda en su lugar.
    reeditar(["Diego Flores"]);
    expect(ta().value.split("\n")).toEqual(["Ana Quispe", "Beto Rojas", "Diego Flores", "Elena Condori"]);
    expect($("csv-aviso").textContent).toContain("Se sacó 1 nombre");
    // Y volver a tildarla la trae otra vez.
    reeditar(["Carla Suarez", "Diego Flores"]);
    expect(ta().value.split("\n")).toEqual(["Ana Quispe", "Beto Rojas", "Diego Flores", "Elena Condori", "Carla Suarez"]);
  });

  it("después de Cambiar la lista, un archivo que reemplaza la lista y se vuelve a editar saca a quien se destilda (#624 con #626)", async () => {
    const p = await montar(true);
    // El cuadro quedó como lo dejó Cambiar la lista: lo que llegue con dos nombres o más lo reemplaza.
    (await import("../lista-nueva")).quedoDeCambiarLaLista({ cuadro: ta().value, apartar: () => undefined, recuperar: () => undefined });
    importar(p, ["Carla Suarez", "Diego Flores"]);
    expect(ta().value.split("\n")).toEqual(["Carla Suarez", "Diego Flores"]);
    reeditar(["Diego Flores"]);
    expect(ta().value.split("\n")).toEqual(["Diego Flores"]);
  });

  it("un número suelto que trajo el archivo también sale al destildarlo, aunque ya tenga su cero, y se cuenta", async () => {
    const p = await montar(true);
    ta().value = "Ana Quispe\nBeto Rojas\n7";
    ta().dispatchEvent(new Event("input", { bubbles: true }));
    importar(p, ["Carla Suarez", "4", "5", "7"]);
    // El 7 ya estaba en la hoja: no lo trajo esta carga.
    expect(ta().value.split("\n")).toEqual(["Ana Quispe", "Beto Rojas", "7", "Carla Suarez", "4", "5"]);
    reeditar(["Carla Suarez", "5"]);
    expect(ta().value.split("\n")).toEqual(["Ana Quispe", "Beto Rojas", "7", "Carla Suarez", "5"]);
    expect($("csv-aviso").textContent).toContain("Se sacó 1 nombre");
    ta().value = ta().value.replace("\n5", "\n05");
    ta().dispatchEvent(new Event("input", { bubbles: true }));
    reeditar(["Carla Suarez"]);
    expect(ta().value.split("\n")).toEqual(["Ana Quispe", "Beto Rojas", "7", "Carla Suarez"]);
  });

  it("con la lista vacía, un número suelto del archivo también sale al destildarlo", async () => {
    const p = await montar(true);
    ta().value = "";
    ta().dispatchEvent(new Event("input", { bubbles: true }));
    importar(p, ["Carla Suarez", "Diego Flores", "4"]);
    expect(ta().value).toBe("Carla Suarez\nDiego Flores\n4");
    reeditar(["Carla Suarez", "Diego Flores"]);
    expect(ta().value).toBe("Carla Suarez\nDiego Flores");
  });

  it("con la lista vacía, la primera carga es el archivo, y editar la selección también puede sacar", async () => {
    const p = await montar(true);
    ta().value = "";
    ta().dispatchEvent(new Event("input", { bubbles: true }));
    importar(p, ["Carla Suarez", "Diego Flores"]);
    expect(ta().value).toBe("Carla Suarez\nDiego Flores");
    reeditar(["Carla Suarez"]);
    expect(ta().value).toBe("Carla Suarez");
  });

  it("con la lista vacía, editar la selección no ofrece Recuperar la lista anterior: no había ninguna", async () => {
    const p = await montar(true);
    ta().value = "";
    ta().dispatchEvent(new Event("input", { bubbles: true }));
    importar(p, ["Carla Suarez", "Diego Flores"]);
    expect($("btn-recuperar").style.display).toBe("none");
    reeditar(["Carla Suarez"]);
    expect(ta().value).toBe("Carla Suarez");
    expect($("btn-recuperar").style.display).toBe("none");
    expect(p.recuperarLaPisada()).toBe(false);
    expect(ta().value).toBe("Carla Suarez");
  });

  it("sin la bandera, el archivo reemplaza la lista como siempre, también al editar la selección", async () => {
    const p = await montar(false);
    importar(p, ["Carla Suarez"]);
    expect(ta().value).toBe("Carla Suarez");
    reeditar(["Carla Suarez", "Diego Flores"]);
    expect(ta().value).toBe("Carla Suarez\nDiego Flores");
    expect(p.recuperarLaPisada()).toBe(true);
    expect(ta().value).toBe("Ana Quispe\nBeto Rojas");
  });
});
