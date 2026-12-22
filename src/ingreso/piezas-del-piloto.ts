/**
 * Lo que el piloto de entrar y Tu cuenta (#662) le suma al ingreso: sus textos, la ventana de entrar con el correo y la llama, la fila de
 * la llave en Tu cuenta y sus estilos. Se baja junto, en un solo trozo, solo con la marca del piloto (`piloto-bajado.ts`): nadie lo
 * importa sin `import()`, y quien abre la herramienta sin la marca no baja nada de esto (lo cuida `piloto-aparte.test.ts`).
 */
import "./ventana-cuenta.css";

export { abrirElCorreo, botonDeLaBilletera, botonDePrueba, botonDelCorreo, llamaDeEntrar } from "./ventana-cuenta";
export { textoDeLaCuenta, textoDelIngresoConPiloto } from "./textos-cuenta";
export { filaDeLaLlave, filaDeLosDolares } from "./cuenta-llave";
