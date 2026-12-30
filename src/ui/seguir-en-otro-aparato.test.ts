// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listHash } from "../protocol/canonical";
import { bytesToHex, roundAt } from "../protocol/quicknet";
import type { Entry } from "./history";
import { TEXTOS_DEL_EMPEZADO as T } from "./sorteo-empezado-textos";

/** Seguir en otro aparato un sorteo empezado (#744): se trae la misma lista, se compara acá y, con varios premios, se dice cuál sigue. */
const h = vi.hoisted(() => ({ enLaPagina: [] as string[], faltan: false }));
vi.mock("./draw", () => ({ quedanSinMostrar: () => h.faltan }));
vi.mock("./participants", () => ({ parseNames: () => h.enLaPagina }));

const LISTA = ["Ana Rojas", "Beto Mamani", "Nora Quispe"];
const HACE_UN_RATO = roundAt(Date.now() / 1000 - 600), EN_UN_RATO = roundAt(Date.now() / 1000 + 600);
const fila = (mas: Partial<Entry> = {}): Entry => ({ organizer: "GAAA", listHash: bytesToHex(listHash(LISTA)), count: 3, numWinners: 2, round: HACE_UN_RATO, sealedAt: 1, prize: "1.er premio: Bici, 2.º premio: Termo", id: "9", fromChain: true, ...mas });
const ventana = (): HTMLElement => document.querySelector(".dlg-card") as HTMLElement;
const dice = (): string => ventana().querySelector("[role=alert]")?.textContent ?? "";
const principal = (): HTMLButtonElement => ventana().querySelector(".dlg-main") as HTMLButtonElement;
const copiado = (texto: string | null): void => void Object.defineProperty(navigator, "clipboard", { configurable: true, value: texto === null ? undefined : { readText: async () => texto } });
const opciones = (): string[] => [...ventana().querySelectorAll("[data-vistos]")].map((b) => b.textContent ?? "");
const seguir = vi.fn(), ocupada = vi.fn();

async function abrir(f: Entry): Promise<void> {
  (await import("./seguir-en-otro-aparato")).seguirDesdeAca(f, seguir, ocupada);
}
beforeEach(async () => {
  document.body.innerHTML = "";
  vi.resetModules();
  h.enLaPagina = [];
  h.faltan = false;
  seguir.mockReset();
  ocupada.mockReset();
  (await import("../i18n")).setLang("es");
  (await import("../state")).app.frozen = null;
});

describe("seguir desde acá", () => {
  // El número es el del premio en toda la herramienta: el mayor es el 1 y sale al final.
  it("con la lista copiada, un toque la trae, y otro dice qué premio sigue", async () => {
    copiado(`${LISTA.join("\n")}\n`);
    await abrir(fila());
    expect(ventana().textContent).toContain("Traé la misma lista, la de 3 nombres.");
    // Con la gente anotada desde su celular no hay una lista que traer: se dice antes de que la busque.
    expect(ventana().textContent).toContain(T.es.deInscripcion);
    expect(principal().textContent).toBe("Pegar la lista");
    principal().click();
    await vi.waitFor(() => expect(opciones()).toEqual(["2. Termo", "1. Bici", "Ya salieron todos"]));
    expect(seguir).not.toHaveBeenCalled();
    ventana().querySelector<HTMLElement>('[data-vistos="0"]')?.click();
    expect(seguir).toHaveBeenCalledWith(LISTA, 0);
    expect(ventana()).toBeNull();
  });

  it("si no es la misma lo dice, con cuántos nombres tenía la sellada, y se puede traer otra", async () => {
    copiado("Ana Rojas\nBeto Mamani");
    await abrir(fila());
    principal().click();
    await vi.waitFor(() => expect(dice()).toBe("No es la misma lista. La del sorteo tiene 3 nombres y esta 2."));
    copiado("Beto Mamani\nAna Rojas\nNora Quispe");
    principal().click();
    await vi.waitFor(() => expect(dice()).toBe(T.es.noEs));
    expect(seguir).not.toHaveBeenCalled();
    copiado(LISTA.join("\n"));
    principal().click();
    await vi.waitFor(() => expect(opciones()).toHaveLength(3));
  });

  it("sin permiso para leer lo copiado, se pega en un cuadro", async () => {
    copiado(null);
    await abrir(fila({ numWinners: 1, prize: "Termo" }));
    principal().click();
    const cuadro = ventana().querySelector("textarea") as HTMLTextAreaElement;
    expect([cuadro.hidden, document.activeElement === cuadro, principal().textContent]).toEqual([false, true, "Seguir con esta lista"]);
    cuadro.value = LISTA.join("\n");
    principal().click();
    // Con un solo premio no hay qué elegir.
    await vi.waitFor(() => expect(seguir).toHaveBeenCalledWith(LISTA, 0));
  });

  it("con el archivo de Luma encuentra a quienes entraron, sin preguntar", async () => {
    copiado(null);
    await abrir(fila({ numWinners: 1, prize: "Termo" }));
    const archivo = ventana().querySelector<HTMLInputElement>("input[type=file]") as HTMLInputElement;
    const csv = ["name,email,approval_status,checked_in_at", "Ana Rojas,a@example.org,approved,2026-12-20T20:00:00Z", "Eva Choque,e@example.org,approved,", "Beto Mamani,b@example.org,approved,2026-12-20T20:01:00Z", "Nora Quispe,n@example.org,approved,2026-12-20T20:02:00Z"].join("\n");
    const bytes = new TextEncoder().encode(csv);
    Object.defineProperty(archivo, "files", { configurable: true, value: [{ arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }] });
    archivo.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(seguir).toHaveBeenCalledWith(LISTA, 0));
  });

  it("si la lista ya está en la página no la pide, y si el número todavía no nació no pregunta nada", async () => {
    h.enLaPagina = LISTA;
    await abrir(fila({ round: EN_UN_RATO }));
    expect(seguir).toHaveBeenCalledWith(LISTA, 0);
    expect(ventana()).toBeNull();
    await abrir(fila());
    expect(opciones()).toHaveLength(3);
  });

  it("con premios iguales también pregunta: pudieron salir de a uno", async () => {
    h.enLaPagina = LISTA;
    await abrir(fila({ prize: "Llavero" }));
    expect(opciones()).toEqual(["1. Llavero", "2. Llavero", "Ya salieron todos"]);
    ventana().querySelector<HTMLElement>(".acct-x")?.click();
    await abrir(fila({ prize: "" }));
    expect(opciones()).toEqual(["Premio 1", "Premio 2", "Ya salieron todos"]);
  });

  it("saltar un premio pregunta si la sala vio los de antes, y lo principal es elegir otra vez", async () => {
    h.enLaPagina = LISTA;
    await abrir(fila({ numWinners: 3, prize: "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo" }));
    ventana().querySelector<HTMLElement>('[data-vistos="2"]')?.click();
    expect(ventana().querySelector(".dlg-h")?.textContent).toBe(T.es.vieronEstos);
    expect([...ventana().querySelectorAll(".dlg-cuerpo p")].map((p) => p.textContent)).toEqual(["3. Termo", "2. Polera", T.es.sinSuJuego]);
    expect(seguir).not.toHaveBeenCalled();
    expect(principal().textContent).toBe(T.es.noElegir);
    principal().click();
    expect(opciones()).toEqual(["3. Termo", "2. Polera", "1. Bici", "Ya salieron todos"]);
    ventana().querySelector<HTMLElement>('[data-vistos="1"]')?.click();
    expect(ventana().querySelector(".dlg-h")?.textContent).toBe(T.es.vieronEste);
    // Con uno solo no se habla de varios.
    expect(ventana().querySelector(".dlg-cuerpo")?.textContent).toBe("3. TermoSi seguís, su juego ya no sale.");
    const si = ventana().querySelector<HTMLElement>("[data-si-se-vio]");
    expect(si?.textContent).toBe("Sí, seguir con 2. Polera");
    si?.click();
    expect(seguir.mock.calls).toEqual([[LISTA, 1]]);
    expect(ventana()).toBeNull();
  });

  it("Ya salieron todos va aparte de los premios y pregunta antes de mostrar a quienes ganaron", async () => {
    h.enLaPagina = LISTA;
    await abrir(fila());
    const todos = (): HTMLElement | null => ventana().querySelector('.dlg-pie [data-vistos="2"]');
    expect(ventana().querySelectorAll(".seguir-cual [data-vistos]")).toHaveLength(2);
    todos()?.click();
    expect(ventana().querySelector(".dlg-h")?.textContent).toBe(T.es.vieronTodos);
    principal().click();
    expect(opciones()).toHaveLength(3);
    // Cerrar la pregunta no muestra nada.
    todos()?.click();
    ventana().querySelector<HTMLElement>(".acct-x")?.click();
    expect([seguir.mock.calls.length, ventana()]).toEqual([0, null]);
    await abrir(fila());
    todos()?.click();
    ventana().querySelector<HTMLElement>("[data-si-se-vio]")?.click();
    expect(seguir.mock.calls).toEqual([[LISTA, 2]]);
  });

  it("si no se pudo seguir y se vuelve a tocar, la lista ya traída no se pide otra vez", async () => {
    copiado(LISTA.join("\n"));
    await abrir(fila());
    principal().click();
    await vi.waitFor(() => expect(opciones()).toHaveLength(3));
    ventana().querySelector<HTMLElement>('[data-vistos="0"]')?.click();
    await abrir(fila());
    expect(opciones()).toHaveLength(3);
  });

  it("con premios por mostrar de otro sorteo lo dice antes de pedir nada", async () => {
    h.faltan = true;
    await abrir(fila());
    expect(ocupada).toHaveBeenCalledTimes(1);
    expect(ventana()).toBeNull();
  });

  it("con otro sorteo en pantalla no abre nada", async () => {
    (await import("../state")).app.frozen = { names: ["Otra", "Lista"], listHash: "00".repeat(32), ts: 1, at: "", prize: "", round: 1 };
    await abrir(fila());
    expect(ocupada).toHaveBeenCalledTimes(1);
    expect(ventana()).toBeNull();
  });
});

describe("los textos", () => {
  it("los dos idiomas, los mismos huecos, sin palabras técnicas ni signos que no van, el inglés en ASCII y el español en voseo", () => {
    const claves = Object.keys(T.es) as (keyof typeof T.es)[], huecos = (t: string): string[] => [...t.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();
    expect(Object.keys(T.en)).toEqual(claves);
    for (const k of claves) {
      expect(huecos(T.en[k]), k).toEqual(huecos(T.es[k]));
      expect(T.en[k], k).toMatch(/^[\x20-\x7e]+$/u);
      for (const t of [T.es[k], T.en[k]]) expect(t, k).not.toMatch(/[;«»"“”—–·→←↑↓]|\b(firma|red|hash|huella|contrato|contract|signature|network|raffle|ticket|rifa)\b/iu);
      expect(T.es[k], k).not.toMatch(/\b(confirma|elige|prueba|espera|puedes|tienes|intenta|vuelve|pega|termina)\b/iu);
    }
  });
});
