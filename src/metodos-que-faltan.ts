/**
 * Los métodos que un navegador viejo no trae y que el sorteo necesita para comprobarse desde el celular: `hasOwn` y `at` (Safari
 * antes de 15.4, Chrome antes de 93). Los llaman las librerías de las huellas y de Stellar, que no son nuestras: sin ellos el botón
 * Comprobar no abre. Lo que el navegador ya trae no se toca. No alcanza para leer el enlace comprimido del comprobante de una campaña,
 * que pide Safari 16.4, Chrome 103 o Firefox 113: ahí la ventana lo dice y manda el enlace a otro aparato (`campana/comprobar.ts`).
 *
 * Las demás páginas los reciben del vigía de la carga (`vigia-de-carga.js`), que la del celular no lleva por su peso. Se importa
 * desde `campana/comprobar-abrir.ts`, que corre antes de bajar nada de eso. Va en una sola orden, sin nombres de afuera:
 * `scripts/check-compatibilidad.mjs` la corre suelta para saber qué deja puesto.
 */
for (const [donde, nombre, value] of [
  [Object, "hasOwn", (o: object, clave: PropertyKey) => Object.prototype.hasOwnProperty.call(o, clave)],
  ...[Array.prototype, String.prototype, Object.getPrototypeOf(Uint8Array.prototype) as object].map((donde) => [
    donde,
    "at",
    function (this: ArrayLike<unknown>, i: number) {
      const n = Math.trunc(i) || 0;
      return this[n < 0 ? this.length + n : n];
    },
  ] as const),
] as const) {
  if (!(nombre in donde)) Object.defineProperty(donde, nombre, { value, writable: true, configurable: true });
}
export {};
