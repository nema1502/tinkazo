/**
 * Los personajes elegidos que se ven en esta pantalla, por la línea de cada persona en la lista: los lleva el enlace para mirar, y así los
 * celulares ven a los mismos. Salen de las claves con las que esta pantalla los dibuja (`quien-es-quien.ts`), así que da igual si los eligió quien
 * se anotó o quien organiza en Tu cuenta. Va aparte y sin nada más: quien no lo usa no baja el vestidor.
 */
import { paraMostrar } from "./equipos/etiquetas";
import type { Elegidos } from "./personajes-que-viajan";
import { SEPARADOR } from "./personajes/clave";
import { personaDeCadaLinea, quienEsQuien } from "./quien-es-quien";

/** Del otro lado, por el nombre de cada persona como se muestra: lo que pide `vestirALaLista` (`src/vestidor/registro.ts`). */
export function porSuNombre(elegidos: Readonly<Elegidos>, lineas: readonly string[]): Map<string, string> {
  const dicen = paraMostrar([...lineas]), persona = personaDeCadaLinea(dicen);
  return new Map(elegidos.map(([i, codigo]) => [persona(dicen[i] ?? ""), codigo]));
}

export function losElegidosDe(lineas: readonly string[]): (linea: string) => string | undefined {
  const dicen = paraMostrar([...lineas]), quien = quienEsQuien(dicen), de = new Map<string, string>(), van = new Set<string>();
  lineas.forEach((linea, i) => {
    const nombre = dicen[i] ?? "", persona = quien.persona(nombre), codigo = quien.clave(nombre)?.split(SEPARADOR)[2];
    // Con varias participaciones, una persona va una sola vez.
    if (codigo && !van.has(persona)) de.set(linea, codigo);
    van.add(persona);
  });
  return (linea) => de.get(linea);
}
