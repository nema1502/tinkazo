/**
 * La lista de ejemplo del sitio: la de `?demo=`, la de probar sin cuenta y la de la escena fija (`?pose=`). Está escrita solo acá.
 * No importa nada ni lee la página, así también la leen los guiones de `scripts/`.
 */
export const SAMPLE = [
  "María Quispe", "Jorge Mamani", "Mariel Valdivia", "Carlos Choque", "Yalile Valdivia", "Diego Rojas",
  "Elena Condori", "Pablo Gutiérrez", "Sofía Aguilar", "Rodrigo Peña", "Valeria Torrez", "Miguel Arce",
  "Camila Suárez", "Andrés Villca", "Paola Mendoza", "Franco Ibáñez", "Daniela Cruz", "Óscar Limachi",
];

/**
 * La lista de ejemplo de antes del 23 de diciembre de 2026, la misma de `docs/vectors.json`. No se cambia: con ella hay enlaces
 * compartidos y sellos hechos, y tienen que seguir reconociéndose como ejemplo.
 */
export const EJEMPLO_DE_ANTES: readonly string[] = [
  "María Quispe", "Jorge Mamani", "Lucía Flores", "Carlos Choque", "Ana Vargas", "Diego Rojas",
  "Elena Condori", "Pablo Gutiérrez", "Sofía Aguilar", "Rodrigo Peña", "Valeria Torrez", "Miguel Arce",
  "Camila Suárez", "Andrés Villca", "Paola Mendoza", "Franco Ibáñez", "Daniela Cruz", "Óscar Limachi",
];

/**
 * Las huellas de las dos, la de ahora y la de antes. La lista de ejemplo la sella cualquiera que prueba el sitio, así que verla
 * repetida no dice nada. Si la lista cambia, acá se suma su huella y la anterior queda (`ejemplo.test.ts`), y también en
 * `docs/cuentas-internas.json`, para que los números públicos la descuenten.
 */
export const HUELLAS_DE_EJEMPLO: ReadonlySet<string> = new Set([
  "3b4c16c4c931ae8b17a9d5c6aa65b780757877cac10ac8d059b8f962e9e87a23",
  "32e2099c7a8dde7b6892523dc7d3e34ac06a972fd67f142186c58dced51a21ef",
]);
