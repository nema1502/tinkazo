/**
 * Lo que el piloto de entrar y Tu cuenta (#662) le suma al módulo de la llave: sus textos, las vistas de las ofertas (A4 a A7) y lo que
 * las adorna (la llama, el ícono de la llave de acceso y sus estilos). Se baja junto, en un solo trozo, solo con la marca del piloto
 * (`piloto-bajado.ts`): el módulo de la llave no lo importa sin `import()` (lo cuida `src/ingreso/piloto-aparte.test.ts`).
 */
export { adornarConElPiloto } from "./pantalla-cuenta";
export { palabrasDelFalloAlGuardar, vistaDelPiloto } from "./vista-cuenta";
export { textoDeLaLlaveConPiloto, textoDeLaLlaveCuenta } from "./textos-cuenta";
