import { stripInvisibles } from "./invisibles";
import { canonicalList } from "./protocol/canonical";

/**
 * La coma de «Apellido, Nombre», antes de la lista canónica.
 *
 * La lista canónica toma de cada renglón lo que va antes de la primera coma (docs/protocolo.md §1). Con «Mamani Quispe,
 * Juan» y «Mamani Quispe, Rosa» eso deja a una sola persona, y por eso la coma pasa acá a ser un espacio. Pero lo que se
 * junta se sella y se publica: solo se junta lo que se lee como un nombre. Un estado, un grupo, una ciudad, un cargo, un
 * documento o un usuario se quedan detrás de la coma, que es donde siempre quedaron afuera.
 *
 * Es puro y liviano, sin pantalla ni textos: lo usan el cuadro, el sello, las salas, los celulares y el importador.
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

/** Lo que dice una columna de estado o de marcas, entero: son letras, pero no es el nombre de nadie. */
const ESTADO = new Set(
  ("si no yes true false x ok f m presente ausente falto asistio pago pagado pagada pendiente confirmado confirmada aprobado aprobada " +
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

/** Lo que acompaña a un apellido, ¿se lee como un nombre? Hasta cuatro palabras de letras que no digan otra cosa. */
export function pareceNombre(crudo: string): boolean {
  const s = stripInvisibles(crudo).replace(ADORNOS, " ").replace(/\s+/g, " ").trim();
  if (!COMO_NOMBRE.test(s)) return false;
  const k = clave(s).replace(/\.$/, "");
  const palabras = k.split(" ").map((p) => p.replace(/\.$/, ""));
  const primera = palabras[0] ?? "";
  return palabras.length <= 4 && palabras.every((p) => p.length <= PALABRA_MAX) && !ESTADO.has(k) && !LUGAR.has(k) && !GRUPO.has(primera) && !ARRANQUE.has(primera);
}

/**
 * Pares de «lo de antes» y «lo de después»: ¿lo de después son grupos? Unos pocos valores que se repiten entre personas
 * distintas (Aymaras, Quechuas) son una columna, no nombres de pila. Si lo que se repite es lo de antes, son hermanos.
 */
export function sonGrupos(pares: ReadonlyArray<readonly [string, string]>): boolean {
  const unicos = new Map(pares.map(([a, b]) => [clave(a), clave(b)] as const).map((p) => [p.join("\n"), p]));
  const antes = new Set([...unicos.values()].map(([a]) => a)).size;
  const despues = new Set([...unicos.values()].map(([, b]) => b)).size;
  return unicos.size >= 3 && despues * 2 <= unicos.size && antes >= unicos.size * 0.8;
}

/** «Ana Quispe, anaq»: una sola palabra en minúsculas detrás de un nombre y un apellido bien escritos es un usuario. */
const esUsuario = (antes: string, despues: string): boolean =>
  /^\p{Lu}\S*(?:\s+\p{Lu}\S*)+$/u.test(antes) && antes !== antes.toUpperCase() && /^\S+$/.test(despues) && despues === despues.toLowerCase();

/** Las dos partes de un renglón con una sola coma, o null. Las comas del final son celdas vacías de una planilla: no separan nada. */
function partir(renglon: string): [string, string] | null {
  const celda = ENTRE_COMILLAS.exec(renglon)?.[1]?.replace(/""/g, '"') ?? renglon;
  const partes = celda.replace(/[\s,]+$/, "").split(",");
  const antes = (partes[0] ?? "").trim();
  return partes.length === 2 && antes ? [antes, stripInvisibles(partes[1] ?? "").trim()] : null;
}

export interface ComasArregladas {
  texto: string;
  /** Cuántos renglones cambiaron. Con cero, el texto es exactamente el que entró. */
  n: number;
  /** El primero que cambió, como quedó. */
  ejemplo: string;
}

/**
 * Cambia por un espacio la coma de «Apellido, Nombre»: la única coma del renglón, seguida de algo que se lee como un
 * nombre. Un número sigue siendo cuántas veces participa, y lo que no es un nombre se queda detrás de la coma. Un renglón
 * con dos comas o más no se adivina. Tampoco se junta cuando quien va antes de la coma ya está en otro renglón solo o con
 * un número, y lo de después es uno solo: es la misma persona con otro dato. Pasarlo dos veces da lo mismo.
 */
export function arreglarComas(texto: string): ComasArregladas {
  const igual = { texto, n: 0, ejemplo: "" };
  if (!texto.includes(",")) return igual;
  const renglones = texto.split(RENGLON);
  const pares = renglones.map((r) => {
    const p = r.includes(",") ? partir(r) : null;
    return p && !CUENTA.test(p[0]) && pareceNombre(p[1]) ? p : null;
  });
  const candidatos = pares.filter((p) => p !== null);
  if (!candidatos.length || sonGrupos(candidatos)) return igual;
  const nombres = new Map<string, Set<string>>();
  for (const [a, d] of candidatos) nombres.set(a, (nombres.get(a) ?? new Set<string>()).add(d));
  const yaEsta = new Set(renglones.filter((_, i) => !pares[i]).map((r) => (r.split(",")[0] ?? "").trim()));
  let n = 0;
  let ejemplo = "";
  const salida = renglones.map((r, i) => {
    const p = pares[i];
    if (!p || (nombres.get(p[0])?.size === 1 && (yaEsta.has(p[0]) || esUsuario(p[0], p[1])))) return r;
    n++;
    const nuevo = p.join(" ");
    ejemplo ||= nuevo;
    return nuevo;
  });
  return n ? { texto: salida.join("\n"), n, ejemplo } : igual;
}

/** La lista que se cuenta y se sella con ese texto en el cuadro: la canónica, con las comas ya arregladas. */
export const leerLista = (texto: string): string[] => canonicalList(arreglarComas(texto).texto);

/**
 * El nombre que alguien escribió en su celular, como va a la lista: sin ninguna coma. Cada celular es una persona, así que
 * lo que quede detrás de la coma no es otro dato de la lista ni cuántas veces participa. La pantalla y los celulares usan
 * esta misma función: si no, cada uno llegaría a una lista distinta.
 */
export function nombreDeSala(nombre: string): string {
  if (!nombre.includes(",")) return nombre;
  const uno = (arreglarComas(nombre).texto.split(",")[0] ?? "").replace(/\s+/g, " ").trim();
  return uno.length >= 2 ? uno : nombre.replace(/[\s,]+/g, " ").trim();
}
