/**
 * Alguien entró a recibir su premio en este navegador. Si es quien volvió a lo suyo acá con su Google, el celular puede ser de otra persona:
 * queda anotado, para cerrar también esa cuenta cuando se vaya (`campana/celular-prestado.ts`). Quien se anotó en su propio celular no deja
 * nada anotado.
 *
 * Las claves son las de ese archivo, y una prueba las ata. No lo trae: compartido con la herramienta sería otro pedazo que la página del
 * celular nombra desde su entrada, que tiene un tope de peso.
 */
export function cobraEnEsteCelular(almacen: Pick<Storage, "getItem" | "setItem">, sala: string): void {
  const clave = `tinkazo.volvio.${sala}`;
  try {
    if ((almacen.getItem(clave) ?? "nadie") !== "nadie") almacen.setItem(`${clave}.cuenta`, "1");
  } catch {
    /* sin almacenamiento, tampoco quedó ninguna cuenta guardada */
  }
}
