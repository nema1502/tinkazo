/** Los personajes elegidos, como viajan al celular de quien mira. Va aparte y sin nada más: lo lee lo primero que baja. */

/** El lugar de cada persona en la lista, y el personaje que eligió (`src/vestidor/codigo.ts`). */
export type Elegidos = [lugar: number, codigo: string][];

/** Los que trae un contenido. Lo que no tiene la forma de un personaje se ignora: esa persona sale con el de su nombre. */
export const elegidosDe = (x: unknown, personas: number): Elegidos =>
  Array.isArray(x)
    ? x.filter((v): v is [number, string] => Array.isArray(v) && Number.isInteger(v[0]) && v[0] >= 0 && v[0] < personas && typeof v[1] === "string" && /^[12][0-9a-z]{1,32}$/.test(v[1])).map(([i, codigo]) => [i, codigo])
    : [];
