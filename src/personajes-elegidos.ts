/**
 * El personaje que eligió quien está en una línea de la lista, si eligió. Lo dice la pantalla de una campaña (`vestidor/en-la-pantalla.ts`) y lo
 * lee quien arma el enlace para mirar. Va aparte y sin nada más, como `lista-cerrada.ts`: quien no lo usa no baja el vestidor.
 */
let de: (linea: string) => string | undefined = () => undefined;

export function contarLosElegidos(cual: (linea: string) => string | undefined): void {
  de = cual;
}

export const personajeElegido = (linea: string): string | undefined => de(linea);
