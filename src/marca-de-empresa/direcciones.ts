/** A dónde llevan las salidas de Tu marca, con el idioma y el tema que la persona tenía puestos en la dirección de donde viene. */

export const DIRECCION_DE_CREAR = "/crear-campana.html";
export const DIRECCION_DE_SORTEAR = "/#sortear";

/** `desde` es la consulta de la página de donde se sale. Lo que no es un idioma ni un tema que el sitio conozca no se pasa. */
export function conIdiomaYTema(a: string, desde: string): string {
  const consulta = new URLSearchParams(desde), va = new URLSearchParams(), [ruta = "/", ancla] = a.split("#");
  const idioma = consulta.get("lang"), tema = consulta.get("theme");
  if (idioma === "es" || idioma === "en") va.set("lang", idioma);
  if (tema === "light" || tema === "dark") va.set("theme", tema);
  const lleva = va.toString();
  return `${ruta}${lleva ? `?${lleva}` : ""}${ancla ? `#${ancla}` : ""}`;
}
