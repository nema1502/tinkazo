// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La lista por momentos (#626, tarea 4) con la lista de verdad (`participants.ts`) y el markup de `index.html`: la acción
 * principal y las secundarias siguen a los nombres del cuadro, Veces por persona se llama así junto a Agregar más, y Agregar
 * un nombre sigue haciendo lo de siempre desde su renglón. Con `?modo=varias`, como las pruebas de las participaciones.
 */
const h = vi.hoisted(() => ({ tope: 300 }));
vi.mock("../../stellar/config", async (orig) => ({ ...(await orig<typeof import("../../stellar/config")>()), topeDeGanadores: () => h.tope }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const ta = (): HTMLTextAreaElement => $<HTMLTextAreaElement>("ta");
const seVe = (id: string): boolean => $(id).closest("[hidden]") === null;

let momentos: typeof import("./momentos") | null = null;

const escribir = (valor: string): void => {
  ta().value = valor;
  ta().dispatchEvent(new Event("input", { bubbles: true }));
  momentos?.refrescarMomentos();
};

/** La herramienta con la bandera de los momentos: la lista, Cuántos ganan y después los momentos, como `main.ts`. */
async function montar(): Promise<typeof import("../participants")> {
  vi.resetModules();
  sessionStorage.clear();
  history.replaceState(null, "", "/?modo=varias");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  document.body.dataset.ficha = "momentos";
  const p = await import("../participants");
  const g = await import("../ganadores");
  p.bindParticipants();
  g.montarGanadores();
  p.renderNames();
  momentos = await import("./momentos");
  momentos.montarMomentos();
  return p;
}

beforeEach(() => {
  document.body.innerHTML = "";
});
afterEach(() => {
  momentos?.desmontarMomentos();
  momentos = null;
  delete document.body.dataset.ficha;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const DIEZ = ["Ana Quispe", "Beto Rojas", "Carla Suarez", "Diego Flores", "Elena Condori", "Franco Ibanez", "Gina Vargas", "Hugo Apaza", "Ines Tapia", "Juan Choque"];

/** Una pantalla táctil: el foco en un cuadro de texto abriría el teclado. Con lo que tiene copiado el portapapeles. */
function comoUnCelular(copiado: string): void {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("coarse"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: () => Promise.resolve(copiado) } });
  Element.prototype.scrollIntoView = () => undefined;
}

describe("la lista por momentos, con la lista de verdad", () => {
  it("sin nombres Pegar lista es la de color, y con dos nombres pasa a Seguir y Agregar más", async () => {
    await montar();
    expect($("btn-pegar").classList.contains("primary")).toBe(true);
    expect(seVe("btn-pegar")).toBe(true);
    expect(seVe("momento-lista-seguir")).toBe(false);
    escribir("Ana Quispe\nBeto Rojas");
    expect(seVe("btn-pegar")).toBe(false);
    expect(seVe("momento-agregar")).toBe(true);
    expect(seVe("momento-lista-seguir")).toBe(true);
    expect($<HTMLButtonElement>("momento-lista-seguir").disabled).toBe(false);
    escribir("");
    expect(seVe("btn-pegar")).toBe(true);
    expect($("btn-pegar").classList.contains("primary")).toBe(true);
    expect(seVe("momento-lista-seguir")).toBe(false);
  });

  it("Veces por persona se llama así junto a Agregar más, y abre el panel de siempre", async () => {
    await montar();
    escribir("Ana Quispe\nBeto Rojas\nCarla Suarez");
    const varias = $<HTMLButtonElement>("btn-varias");
    expect(varias.hidden).toBe(false);
    expect(varias.textContent).toBe("Veces por persona");
    expect($("momento-lista").contains(varias)).toBe(true);
    varias.click();
    expect($("varias-panel").hidden).toBe(false);
  });

  it("Escribir otro se ve desde el primer nombre y baja de renglón como siempre", async () => {
    await montar();
    expect(seVe("btn-otro-nombre")).toBe(false);
    escribir("Ana Quispe");
    const otro = $<HTMLButtonElement>("btn-otro-nombre");
    expect(seVe("btn-otro-nombre")).toBe(true);
    expect(otro.textContent).toBe("Escribir otro");
    expect(otro.getAttribute("aria-label")).toBe("Escribir otro nombre");
    otro.click();
    expect(ta().value).toBe("Ana Quispe\n");
    expect(document.activeElement).toBe(ta());
  });

  it("Agregar más suma, nunca pisa: un archivo con nombres ya cargados se agrega al final, sin repetir, y lo dice", async () => {
    const p = await montar();
    escribir("Ana Quispe\nBeto Rojas");
    p.loadFile("Carla Suarez\nAna Quispe\nDiego Flores", "otra.txt");
    expect(ta().value).toBe("Ana Quispe\nBeto Rojas\nCarla Suarez\nDiego Flores");
    expect($("csv-aviso").textContent).toBe("Se sumaron 2 nombres");
    p.loadFile("Beto Rojas", "otra.txt");
    expect(ta().value).toBe("Ana Quispe\nBeto Rojas\nCarla Suarez\nDiego Flores");
    expect($("csv-aviso").textContent).toBe("Esos nombres ya estaban en la lista");
    p.loadFile("Elena Condori", "otra.txt");
    expect($("csv-aviso").textContent).toBe("Se sumó 1 nombre");
  });

  it("con la lista vacía, el archivo es la lista", async () => {
    const p = await montar();
    p.loadFile("Carla Suarez\nDiego Flores", "otra.txt");
    expect(ta().value).toBe("Carla Suarez\nDiego Flores");
  });

  it("sin la bandera, un archivo reemplaza la lista como siempre", async () => {
    const p = await montar();
    momentos?.desmontarMomentos();
    momentos = null;
    escribir("Ana Quispe\nBeto Rojas");
    p.loadFile("Carla Suarez\nDiego Flores", "otra.txt");
    expect(ta().value).toBe("Carla Suarez\nDiego Flores");
  });

  it("con Veces por persona abierto, Seguir no compite con su Listo, y salir de la lista lo cierra", async () => {
    await montar();
    escribir("Ana Quispe\nBeto Rojas\nCarla Suarez");
    $("btn-varias").click();
    expect($("varias-panel").hidden).toBe(false);
    expect(momentos?.botonDelMomento()).toBeNull();
    momentos?.irAlMomento("mesa");
    expect(momentos?.momentoActual()).toBe("mesa");
    expect($("varias-panel").hidden).toBe(true);
    expect($("btn-varias").getAttribute("aria-expanded")).toBe("false");
  });

  it("en el celular, pegar una lista limpia con Pegar lista salta solo a la mesa: el foco va a su título y se dice una vez", async () => {
    comoUnCelular(DIEZ.join("\n"));
    await montar();
    const pegar = $("btn-pegar");
    pegar.focus();
    pegar.click();
    await vi.waitFor(() => expect(momentos?.momentoActual()).toBe("mesa"));
    expect(document.activeElement).toBe($("momento-mesa-t"));
    expect(location.hash).toBe("#mesa");
    const aviso = $("sig-aviso");
    expect(aviso.textContent).toBe("Entraron 10 nombres. Tu sorteo");
    aviso.textContent = "";
    momentos?.refrescarMomentos();
    expect(aviso.textContent).toBe("");
  });

  it("en el celular, después del salto solo Sellar no responde un momento: el segundo toque sobre el mismo lugar no sella", async () => {
    let ahora = 1_000;
    vi.spyOn(performance, "now").mockImplementation(() => ahora);
    comoUnCelular(DIEZ.join("\n"));
    await montar();
    $("btn-pegar").click();
    await vi.waitFor(() => expect(momentos?.momentoActual()).toBe("mesa"));
    const tecla = $("btn-freeze");
    const sellos = vi.fn();
    tecla.addEventListener("click", sellos);
    // El dedo que tocó Pegar lista vuelve a tocar: cae en Sellar, en el mismo lugar. Con Enter llega igual, como un click.
    ahora += 300;
    tecla.click();
    tecla.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }));
    expect(sellos).not.toHaveBeenCalled();
    ahora += 400;
    tecla.click();
    expect(sellos).toHaveBeenCalledTimes(1);
  });

  it("con Seguir la persona eligió ir a la mesa: Sellar responde enseguida", async () => {
    vi.spyOn(performance, "now").mockImplementation(() => 1_000);
    await montar();
    escribir("Ana Quispe\nBeto Rojas");
    $("momento-lista-seguir").click();
    expect(momentos?.momentoActual()).toBe("mesa");
    const sellos = vi.fn();
    $("btn-freeze").addEventListener("click", sellos);
    $("btn-freeze").click();
    expect(sellos).toHaveBeenCalledTimes(1);
  });

  it("en el celular, una lista escrita a mano se queda en la hoja, con Seguir con 2 personas", async () => {
    await montar();
    escribir("Ana Quispe\nBeto Rojas");
    expect(momentos?.momentoActual()).toBe("lista");
    expect($("momento-lista-seguir").textContent).toBe("Seguir con 2 personas");
    expect(seVe("momento-lista-seguir")).toBe(true);
    $("momento-lista-seguir").click();
    expect(momentos?.momentoActual()).toBe("mesa");
  });

  it("con un solo nombre, Pegar lista sigue siendo la de color: la mesa todavía no está", async () => {
    await montar();
    escribir("Ana Quispe");
    expect(seVe("btn-pegar")).toBe(true);
    expect($("btn-pegar").classList.contains("primary")).toBe(true);
    expect(seVe("momento-lista-seguir")).toBe(false);
    expect($("momento-lista-t").textContent).toBe("1 persona");
  });

  it("si el foco quedó en Desde Luma o un archivo (la ventana de importar lo devuelve ahí), con la lista cargada pasa a Seguir", async () => {
    const p = await montar();
    const subir = $("momento-subir");
    subir.focus();
    p.loadFile(DIEZ.join("\n"), "lista.txt");
    momentos?.refrescarMomentos();
    expect(seVe("momento-subir")).toBe(false);
    expect(document.activeElement).toBe($("momento-lista-seguir"));
  });

  it("un archivo que se suma a una lista con nombres no dice dos veces lo que entró: ya lo dice su aviso", async () => {
    const p = await montar();
    escribir("Ana Quispe\nBeto Rojas");
    $("csv").dispatchEvent(new Event("change", { bubbles: true }));
    p.loadFile("Carla Suarez\nDiego Flores", "otra.txt");
    momentos?.refrescarMomentos();
    expect($("csv-aviso").textContent).toBe("Se sumaron 2 nombres");
    expect($("sig-aviso").textContent).toBe("");
  });

  it("Veces por persona: el panel se titula como su botón, en los dos idiomas", async () => {
    await montar();
    escribir("Ana Quispe\nBeto Rojas\nCarla Suarez");
    $("btn-varias").click();
    expect($("varias-titulo").textContent).toBe("Veces por persona");
    const i18n = await import("../../i18n");
    i18n.setLang("en");
    escribir("Ana Quispe\nBeto Rojas\nCarla Suarez\nDiego Flores");
    expect($("varias-titulo").textContent).toBe("Entries per person");
    expect($("btn-varias").textContent).toBe("Entries per person");
    i18n.setLang("es");
  });

  it("sin la bandera, Participaciones sigue llamándose como siempre", async () => {
    vi.resetModules();
    sessionStorage.clear();
    history.replaceState(null, "", "/?modo=varias");
    document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
    const p = await import("../participants");
    const g = await import("../ganadores");
    p.bindParticipants();
    g.montarGanadores();
    ta().value = "Ana Quispe\nBeto Rojas";
    ta().dispatchEvent(new Event("input", { bubbles: true }));
    expect($("btn-varias").textContent).toBe("Participaciones");
  });
});
