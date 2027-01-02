/**
 * Lo que le falta a un navegador de antes de 2022 (un iPhone con iOS anterior a 15.4, un Chrome anterior a 93). El armado baja la forma de escribir y
 * no agrega métodos, y la librería de Stellar usa estos en todo lo que arma: sin ellos la página no encuentra ni la cuenta.
 *
 * `arrancar.ts` lo importa antes que nada, porque las librerías los usan apenas se cargan. Donde ya están, no toca nada.
 */
function at<T>(this: ArrayLike<T>, donde: number): T | undefined {
  const i = Math.trunc(donde) || 0;
  return this[i < 0 ? this.length + i : i];
}

export function completar(): void {
  const poner = (en: object, nombre: string, value: unknown): void => {
    if (!(nombre in en)) Object.defineProperty(en, nombre, { value, writable: true, configurable: true });
  };
  // El segundo es el de todas las listas de bytes y de números.
  for (const en of [Array.prototype, Object.getPrototypeOf(Uint8Array.prototype) as object, String.prototype]) poner(en, "at", at);
  poner(Object, "hasOwn", (o: object, clave: PropertyKey): boolean => Object.prototype.hasOwnProperty.call(o, clave));
}

completar();
