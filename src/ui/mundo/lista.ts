import { etiquetaDe } from "../../equipos/etiquetas";
import { modesVisible } from "../../modos/bandera";
import { contar, nombreDePersona } from "../../participaciones";
import { clavesDeLista } from "../../personajes/lista";
import { clave, type Clave } from "../../personajes/clave";
import { canonicalList } from "../../protocol/canonical";
import { listaBloqueada, loadFile, parseNames, setList } from "../participants";
import { parseTable } from "../csv";

/**
 * La gente de la lista, como la muestra el mundo (#773): una por persona, con cuántas veces juega. No guarda nada: lee el cuadro de
 * siempre (`#ta`) y lo que se cambia desde acá se escribe ahí, por los mismos caminos que si lo escribiera la persona.
 */
export interface Persona {
  /** El nombre con que está en la lista, sin el número de cada vez. */
  nombre: string;
  /** Lo que se muestra: el nombre, o el de su equipo. */
  dice: string;
  veces: number;
  /** Lo que decide su dibujo. */
  clave: Clave | null;
}

export const cuadro = (): HTMLTextAreaElement | null => {
  const ta = document.getElementById("ta");
  return ta instanceof HTMLTextAreaElement ? ta : null;
};

/** ¿Se puede tocar la lista? No mientras se sella, ni en el ejemplo, ni cuando la puso una campaña. */
export const sePuedeCambiar = (): boolean => {
  const ta = cuadro();
  return ta !== null && !ta.disabled && !ta.readOnly && !listaBloqueada();
};

/**
 * Hasta cuántas personas se cuida que no haya dos iguales: hace falta mirar la lista entera, y con miles cada nombre que entra se
 * hacía esperar. Con más, dos iguales no se notan y cada quien tiene la figura de su nombre.
 */
const SIN_REPETIR = 300;
const clavesDe = (nombres: readonly string[]): (Clave | null)[] => (nombres.length > SIN_REPETIR ? nombres.map((n) => clave(n)) : clavesDeLista(nombres));

let guardadas: { de: string; personas: Persona[] } = { de: "", personas: [] };

export function leerPersonas(): Persona[] {
  const renglones = parseNames();
  const varias = modesVisible() && contar(renglones, true).personas !== renglones.length;
  const veces = new Map<string, number>();
  for (const r of renglones) {
    const nombre = varias ? nombreDePersona(r) : r;
    veces.set(nombre, (veces.get(nombre) ?? 0) + 1);
  }
  const dicen = [...veces].map(([nombre, n]) => ({ nombre, dice: etiquetaDe(nombre), veces: n }));
  const de = dicen.map((p) => `${p.nombre}\n${p.dice}\n${p.veces}`).join("\n");
  if (de !== guardadas.de || guardadas.personas.length !== dicen.length) {
    const claves = clavesDe(dicen.map((p) => p.dice));
    guardadas = { de, personas: dicen.map((p, i) => ({ ...p, clave: claves[i] ?? null })) };
  }
  return guardadas.personas;
}

/** El dibujo que va a tener quien se está escribiendo, con la gente que ya está. */
export const claveDeQuienLlega = (nombre: string): Clave | null => clavesDe([...guardadas.personas.map((p) => p.dice), nombre])[guardadas.personas.length] ?? null;

/** Suma a alguien al final. Devuelve `false` si no es un nombre que entre en la lista, y `"ya"` si ya estaba. */
export function sumarPersona(escrito: string): boolean | "ya" {
  const ta = cuadro();
  const [nombre] = canonicalList(escrito);
  if (!ta || !nombre || !sePuedeCambiar()) return false;
  if (leerPersonas().some((p) => p.nombre === nombre)) return "ya";
  const antes = ta.value.trimEnd();
  setList(antes ? `${antes}\n${nombre}` : nombre, false, true);
  return true;
}

/** Saca a alguien, con todas sus veces. Devuelve la lista de antes, para poder volver. */
export function sacarPersona(nombre: string): string | null {
  const ta = cuadro();
  if (!ta || !sePuedeCambiar()) return null;
  const antes = ta.value;
  const queda = antes.split(/\r?\n/).filter((renglon) => {
    const [leido] = canonicalList(renglon);
    return leido === undefined || (leido !== nombre && nombreDePersona(leido) !== nombre);
  });
  setList(queda.join("\n"), false, true);
  return antes;
}

/** Pega un texto por el mismo camino que un pegado en el cuadro: la limpieza, la tabla y los avisos son los de siempre. */
export function pegarTexto(texto: string): void {
  const ta = cuadro();
  if (!ta || !texto.trim() || !sePuedeCambiar()) return;
  if (ta.value.trim()) {
    // Con gente ya cargada, una planilla también se ofrece en la ventana de importar, y se suma.
    if ((parseTable(texto)?.columns.length ?? 0) > 1) return loadFile(texto, "");
    if (!ta.value.endsWith("\n")) ta.value += "\n";
  }
  ta.setSelectionRange(ta.value.length, ta.value.length);
  const datos = new DataTransfer();
  datos.setData("text/plain", texto);
  const pegado = new ClipboardEvent("paste", { clipboardData: datos, bubbles: true, cancelable: true });
  if (!ta.dispatchEvent(pegado)) return;
  // Sin nada que limpiar, el navegador lo escribiría solo: acá se escribe y se avisa igual.
  ta.setRangeText(texto, ta.value.length, ta.value.length, "end");
  ta.dispatchEvent(new InputEvent("input", { inputType: "insertFromPaste", bubbles: true }));
}
