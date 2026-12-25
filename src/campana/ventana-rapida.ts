/**
 * Si la página mira el resultado cada pocos segundos (la ventana rápida) cuando la lista está sellada y la sala dice la ronda.
 * Sin imports.
 *
 * Está ENCENDIDA, en las campañas de cuentas (`conectar.ts`) y en las de personas (`conectar-persona.ts`). En los primeros 150
 * segundos de la ventana cada celular pregunta cada 8 segundos, con un azar de 20 %, y se entera menos de 10 segundos después de
 * que la sala tiene el resultado. Después afloja a cada 15, y a los diez minutos vuelve a lo de siempre (`empieza-ritmo.ts`).
 *
 * Lo que le cuesta a la sala: con 300 celulares son unos 37 pedidos por segundo (hasta 57 en el peor segundo, simulados contra
 * la sala en una máquina de pruebas), y mientras no hay resultado llegan TODOS a su objeto. La caché de borde de 2 segundos
 * (`workers/sala/src/cache.ts`) no los cubre, porque el `sin-resultado` no se guarda nunca: solo cubre el resultado cuando ya
 * existe. En una campaña de personas, además, cada celular que lo ve hace una consulta propia con su llave, que tampoco sale de
 * la caché.
 *
 * Con este valor en `false` la cuenta regresiva funciona igual (usa la ronda y la hora de la sala), pero la página sigue con la
 * consulta propia de siempre, cada 24 a 36 segundos, y se entera del resultado con ella.
 */
export const VENTANA_RAPIDA_ENCENDIDA: boolean = true;
