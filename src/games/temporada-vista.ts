/** Vista previa explícita. No consulta la fecha, ni persiste al salir de la página. */
export function temporadaForzada(busqueda = globalThis.location?.search ?? "") {
  const valor = new URLSearchParams(busqueda).get("temporada");
  return valor === "navidad" || valor === "ninguna" ? valor : undefined;
}
