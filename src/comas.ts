import { stripInvisibles } from "./invisibles";

/**
 * La coma de «Apellido, Nombre», antes de la lista canónica.
 *
 * La lista canónica toma de cada renglón lo que va antes de la primera coma (docs/protocolo.md §1). Con «Mamani Quispe,
 * Juan» y «Mamani Quispe, Rosa» eso deja a una sola persona. Pero lo que se junta se sella y se publica, y mirando el
 * texto no se puede saber: «Ana Quispe, Entregado» se escribe igual que un apellido y un nombre. Por eso acá nada se junta
 * solo. Esto encuentra los renglones por los que vale la pena preguntar y arma cómo quedarían, y la persona responde con
 * un toque (`ui/pregunta-comas.ts`).
 *
 * Es puro y liviano, sin pantalla ni textos: lo usan el cuadro, las salas, los celulares y el importador.
 */

const RENGLON = /\r?\n/;
/** La cuenta de un equipo con cupón: lo que se sella es la cuenta, y lo que siga a la coma no es su apellido. */
export const CUENTA = /^G[A-Z2-7]{55}$/;
/** Un renglón entero entre comillas, como guarda una planilla la celda que tiene una coma adentro. */
const ENTRE_COMILLAS = /^\s*"((?:[^"]|"")*)"\s*$/;

/** Los dibujos y las comillas de un apodo no dicen si algo es un nombre. */
const ADORNOS = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f"“”]/gu;
/** Palabras de letras, con los signos que llevan los nombres: el punto, en una inicial o al final («J.C.», «Jr.»). Puede cerrar con un número entre paréntesis. */
const COMO_NOMBRE = /^(?:\p{L}\.)*\p{L}[\p{L}\p{M}'’`´-]*\.?(?:\s+(?:\p{L}\.)*\p{L}[\p{L}\p{M}'’`´-]*\.?)*(?:\s*\(\d{1,2}\))?$/u;

/** Por estas palabras no se pregunta: lo que dice una columna de estado o de marcas, entero. Que falte alguna solo cuesta una pregunta de más. */
const ESTADO = new Set(
  ("si no yes true false x ok presente ausente falto asistio pago pagado pagada pendiente confirmado confirmada aprobado aprobada " +
    "rechazado rechazada cancelado cancelada inscrito inscrita registrado registrada llego debe activo activa invitado invitada " +
    "approved confirmed declined cancelled paid unpaid registered pending attended absent present going guest vip general staff").split(" "),
);
/** Ciudades y países que suelen venir en esa columna. Los que además son un nombre de pila no están. */
const LUGAR = new Set([
  "santa cruz", "santa cruz de la sierra", "cochabamba", "oruro", "potosi", "sucre", "tarija", "cobija", "beni", "pando", "chuquisaca",
  "montero", "quillacollo", "sacaba", "warnes", "bolivia", "peru", "chile", "argentina", "brasil", "paraguay", "uruguay", "lima", "santiago de chile", "buenos aires",
]);
/** La primera palabra de un grupo, un lugar de estudio o de trabajo, un cargo o un rótulo. */
const GRUPO = new Set(
  ("colegio escuela universidad instituto facultad carrera unidad empresa banco grupo equipo curso paralelo turno mesa silla fila area " +
    "departamento depto seccion sucursal oficina region ciudad barrio zona calle avenida av pasaje gerencia gerente ventas sistemas contabilidad " +
    "marketing administracion finanzas logistica director directora profesor profesora docente estudiante alumno alumna contador contadora " +
    "ingeniero ingeniera abogado abogada secretario secretaria vendedor vendedora asistente encargado encargada jefe jefa cliente socio socia " +
    "miembro voluntario voluntaria arroba correo email cel celular tel telefono ci dni carnet instagram facebook " +
    "team group school university company class department sales manager student teacher engineer member volunteer customer phone").split(" "),
);
/** Con estas no empieza un nombre de pila, pero sí «La Paz», «El Alto», «de la sucursal» o «soy de acá». */
const ARRANQUE = new Set("de del la las lo los el en con sin por para soy of the from at with".split(" "));

/** Para comparar: sin invisibles, tildes, mayúsculas ni espacios de más. */
const clave = (s: string): string => stripInvisibles(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Más larga que esto, una palabra es un código o una cuenta. */
const PALABRA_MAX = 25;

/** Lo que acompaña a un apellido, ¿puede ser un nombre? Hasta cuatro palabras de letras que no digan otra cosa. */
export function pareceNombre(crudo: string): boolean {
  const s = stripInvisibles(crudo).replace(ADORNOS, " ").replace(/\s+/g, " ").trim();
  if (!COMO_NOMBRE.test(s)) return false;
  const k = clave(s).replace(/\.$/, "");
  const palabras = k.split(" ").map((p) => p.replace(/\.$/, ""));
  const primera = palabras[0] ?? "";
  // Una inicial con su punto («X.») es de un nombre, aunque la letra sola sea una marca.
  return palabras.length <= 4 && palabras.every((p) => p.length <= PALABRA_MAX) && (/^\p{L}\.$/u.test(s) || !ESTADO.has(k)) && !LUGAR.has(k) && !GRUPO.has(primera) && !ARRANQUE.has(primera);
}

/** Las dos partes de un renglón con una sola coma, o null. Las comas del final son celdas vacías de una planilla: no separan nada. */
function partir(renglon: string): [string, string] | null {
  const celda = ENTRE_COMILLAS.exec(renglon)?.[1]?.replace(/""/g, '"') ?? renglon;
  const partes = celda.replace(/[\s,]+$/, "").split(",");
  const antes = (partes[0] ?? "").trim();
  return partes.length === 2 && antes ? [antes, stripInvisibles(partes[1] ?? "").trim()] : null;
}

export interface PorJuntar {
  /** El texto con esas comas cambiadas por un espacio. Sin ninguna, es exactamente el que entró. */
  texto: string;
  /** Los renglones que cambiarían, tal como están. */
  renglones: string[];
  /** Un renglón de ejemplo: lo que entra hoy y lo que queda afuera. Primero uno que comparte lo de antes con otro renglón. */
  antes: string;
  despues: string;
}

/**
 * Los renglones que pueden ser «Apellido, Nombre»: una sola coma, seguida de algo que se lee como un nombre. Un número
 * sigue siendo cuántas veces participa, y un renglón con dos comas o más no se adivina. `omitir`: por cuáles no hay que
 * preguntar, y quedan como están.
 */
export function comasPorJuntar(texto: string, omitir?: (renglon: string) => boolean): PorJuntar {
  const salida: PorJuntar = { texto, renglones: [], antes: "", despues: "" };
  if (!texto.includes(",")) return salida;
  const todos = texto.split(RENGLON);
  const veces = new Map<string, number>();
  for (const r of todos) {
    const antes = (partir(r)?.[0] ?? r.split(",")[0] ?? "").trim();
    veces.set(antes, (veces.get(antes) ?? 0) + 1);
  }
  let ejemplo: [string, string] | null = null;
  for (const [i, r] of todos.entries()) {
    const p = r.includes(",") ? partir(r) : null;
    if (!p || CUENTA.test(p[0]) || !pareceNombre(p[1]) || omitir?.(r)) continue;
    salida.renglones.push(r);
    todos[i] = p.join(" ");
    if (!ejemplo || ((veces.get(ejemplo[0]) ?? 0) < 2 && (veces.get(p[0]) ?? 0) > 1)) ejemplo = p;
  }
  if (!ejemplo) return salida;
  [salida.antes, salida.despues] = ejemplo;
  salida.texto = todos.join("\n");
  return salida;
}

/**
 * El nombre que alguien escribió en su celular, como va a la lista: sin ninguna coma. Ahí no hay a quién preguntarle: cada
 * celular es una persona que escribió su propio nombre, y si lo de después se lee como un nombre, es suyo. Lo demás, un
 * número también, no pasa a la lista. Depende solo de ese nombre y nunca de los otros: la pantalla y cada celular usan esta
 * misma función y llegan a la misma lista.
 */
export function nombreDeSala(nombre: string): string {
  if (!nombre.includes(",")) return nombre;
  const uno = (comasPorJuntar(nombre).texto.split(",")[0] ?? "").replace(/\s+/g, " ").trim();
  return uno.length >= 2 ? uno : nombre.replace(/[\s,]+/g, " ").trim();
}
