// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Lo que ya entraba bien entra igual (#593). La referencia son las listas de ejemplo de las pruebas y de los vectores del repositorio,
 * más las que un cambio partía o apartaba de más, con quiénes entraban antes de que se entendiera cualquier cosa pegada. Salió de
 * correr esto mismo sobre la versión anterior: si una cambia, se está dejando afuera a alguien o sumando a quien no es. Lo único que ya
 * no es igual son los asteriscos de la negrita de un mensaje, que antes quedaban pegados al nombre (`lista-pegada-dibujos.test.ts`).
 */
interface Caso {
  texto: string;
  /** Lo que decía la ventana de importar, o null si entraba directo. */
  ventana: string | null;
  entran: string[];
}
const casos = JSON.parse(readFileSync(join(process.cwd(), "src/ui/__referencia__/listas-de-siempre.json"), "utf8")) as Caso[];
const EN_CADA_UNA = 25;

let p: typeof import("./participants");
const ta = (): HTMLTextAreaElement => document.getElementById("ta") as HTMLTextAreaElement;

beforeAll(async () => {
  document.body.innerHTML = new DOMParser().parseFromString(readFileSync(join(process.cwd(), "index.html"), "utf8"), "text/html").body.innerHTML;
  (await import("../i18n")).setLang("es");
  p = await import("./participants");
  // La ventana baja aparte: acá ya está.
  await import("./importer");
  (await import("./ganadores")).montarGanadores();
  p.bindParticipants();
  document.execCommand = () => false;
  Element.prototype.scrollIntoView = () => undefined;
  vi.useFakeTimers();
}, 60_000);
afterAll(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

function vaciar(): void {
  ta().value = "";
  ta().setSelectionRange(0, 0);
  ta().dispatchEvent(new Event("input", { bubbles: true }));
}
function pegar(texto: string): void {
  const e = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", { value: { getData: () => texto } });
  ta().dispatchEvent(e);
  if (e.defaultPrevented) return;
  ta().value = texto;
  ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
}
/** Quiénes entran, diciendo que no a lo que pregunta la ventana si sale, y qué decía ella. */
function entran(): Omit<Caso, "texto"> {
  const ventana = document.querySelector(".importer");
  if (!ventana) return { ventana: null, entran: p.parseNames() };
  const dice = ventana.querySelector(".imp-title .note")?.textContent ?? "otra ventana";
  ventana.querySelector<HTMLInputElement>('.imp-junta[value="no"]')?.click();
  document.querySelector<HTMLButtonElement>(".importer .imp-use")?.click();
  return { ventana: dice, entran: p.parseNames() };
}

describe("lo que ya entraba bien entra igual", () => {
  it.each(Array.from({ length: Math.ceil(casos.length / EN_CADA_UNA) }, (_, i) => [i * EN_CADA_UNA + 1]))("desde la lista %i, pegada y en un archivo", (desde) => {
    for (const { texto, ...antes } of casos.slice(desde - 1, desde - 1 + EN_CADA_UNA)) {
      vaciar();
      pegar(texto);
      expect(entran(), `pegada: ${JSON.stringify(texto)}`).toEqual(antes);
      vaciar();
      p.loadFile(texto, "lista.csv");
      expect(entran(), `en un archivo: ${JSON.stringify(texto)}`).toEqual(antes);
    }
  });
});
