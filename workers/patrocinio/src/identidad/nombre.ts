/**
 * El nombre que la persona escribe, como está en su documento: se revisa antes de abrir nada, porque cada revisión ocupa un lugar del mes.
 *
 * Pensado para un carnet boliviano y para los del resto: dos nombres y dos apellidos, tildes, eñes, diéresis, `D'Arruda`, `Peña-Rojas`,
 * `Ma. Elena`, `de la Quintana`. Va repartido en nombre y apellido, como lo pide la comparación, y se guarda tal cual se escribió (sin
 * espacios de más). Lo que no puede ser un nombre se contesta con cuál de los dos campos fue y por qué.
 */
export type CampoDelNombre = "nombre" | "apellido";
export type FallaDelNombre = { campo: CampoDelNombre; que: "falta" | "largo" | "correo" | "simbolos" };
export type NombreRevisado = { ok: true; nombre: string; apellido: string } | ({ ok: false } & FallaDelNombre);

/** Lo más largo de cada campo y de los dos juntos. */
export const LARGO_DE_CAMPO = 50;
export const LARGO_DEL_NOMBRE = 80;

/** Letras latinas, con una marca suelta como mucho cada una (la g con tilde nasal del guaraní no tiene letra propia). */
const LETRAS = "(?:\\p{Script=Latin}\\p{M}?)+";
/** Una palabra: letras, con apóstrofo o guion en el medio, y un punto al final si es una abreviatura. */
const PALABRA = `${LETRAS}(?:['-]${LETRAS})*\\.?`;
const CAMPO = new RegExp(`^${PALABRA}(?: ${PALABRA})*$`, "u");

/** Sin espacios de más, con las tildes en una sola letra y los apóstrofos y guiones de siempre. */
function prolijo(x: unknown): string {
  return typeof x === "string" ? x.slice(0, 1000).normalize("NFC").replace(/[\u2018\u2019\u02BC\u00B4`]/g, "'").replace(/[\u2010\u2011]/g, "-").replace(/\s+/g, " ").trim() : "";
}

function falla(texto: string): FallaDelNombre["que"] | null {
  if (texto === "") return "falta";
  if (texto.includes("@")) return "correo";
  if (texto.length > LARGO_DE_CAMPO) return "largo";
  return CAMPO.test(texto) ? null : "simbolos";
}

export function revisarNombre(nombre: unknown, apellido: unknown): NombreRevisado {
  const n = prolijo(nombre);
  const a = prolijo(apellido);
  for (const [campo, texto] of [["nombre", n], ["apellido", a]] as const) {
    const que = falla(texto);
    if (que) return { ok: false, campo, que };
  }
  if (n.length + a.length + 1 > LARGO_DEL_NOMBRE) return { ok: false, campo: n.length >= a.length ? "nombre" : "apellido", que: "largo" };
  return { ok: true, nombre: n, apellido: a };
}

/** Cómo quiere la persona que se vea su nombre. */
export const MANERAS = ["completo", "corto", "nada"] as const;
export type Manera = (typeof MANERAS)[number];
export const esManera = (x: unknown): x is Manera => MANERAS.includes(x as Manera);

/** Las palabras de un apellido que no lo empiezan: el corto de `de la Quintana` es la Q. */
const DE_ENLACE = new Set(["de", "del", "la", "las", "los", "el", "da", "das", "do", "dos", "di", "van", "von", "y", "e"]);

/** El nombre como lo ven los demás: entero, corto (`Ana R.`) o ninguno. */
export function comoSeVe(p: { nombre: string; apellido: string }, manera: Manera | null): string | null {
  if (manera === "completo") return `${p.nombre} ${p.apellido}`;
  if (manera !== "corto") return null;
  const primero = p.nombre.split(" ")[0] ?? p.nombre;
  const palabras = p.apellido.split(" ");
  const palabra = palabras.find((x) => !DE_ENLACE.has(x.toLowerCase())) ?? palabras[0] ?? "";
  // La primera letra con su marca, si la lleva suelta.
  const inicial = /^\p{L}\p{M}?/u.exec(palabra)?.[0] ?? "";
  return `${primero} ${inicial.toUpperCase()}.`;
}
