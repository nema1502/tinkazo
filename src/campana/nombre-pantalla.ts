import { stripInvisibles } from "../invisibles";

const LARGO_DEL_NOMBRE = 30;

/** El nombre con que sale una persona en la pantalla del stand: la primera palabra y la inicial de la última. */
export function nombreParaLaPantalla(nombre: string | null | undefined): string | null {
  if (!nombre) return null;
  const palabras = stripInvisibles(nombre).trim().split(/\s+/u).filter((palabra) => palabra !== "");
  const primera = palabras[0];
  if (primera === undefined) return null;
  const ultima = palabras[palabras.length - 1] ?? primera;
  const inicial = Array.from(ultima)[0] ?? "";
  const corto = palabras.length === 1 ? primera : `${primera} ${inicial.toLocaleUpperCase()}.`;
  return Array.from(corto).slice(0, LARGO_DEL_NOMBRE).join("");
}
