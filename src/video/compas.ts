/** El compás del video: todo corte y todo golpe cae en un pulso de la música. En segundos. */

/** Un golpe de la música: 120 por minuto, quince cuadros justos. */
export const PULSO = 0.5;

/** Lo que dura cada escena, en pulsos enteros. */
export const DURA = { gancho: 4 * PULSO, gente: 5 * PULSO, juego: 9 * PULSO, foto: 3 * PULSO, gana: 10 * PULSO } as const;

/** Cuándo pega el premio en el piso, desde que empieza el gancho. */
export const PEGA = 2 * PULSO;
/** Cuándo pega cada palabra del gancho. */
export const PALABRAS_EN = [0, PULSO, PEGA] as const;

/** Las caras que entran solas y enteras, y desde cuándo entran todas juntas. Desde que empieza su escena. */
export const CARAS_EN = [0, PULSO, 2 * PULSO, 2.5 * PULSO] as const;
export const TODOS_EN = 3 * PULSO;
/** Cuándo pega el número de cuántos son. */
export const CUANTOS_EN = 4 * PULSO;

/** En la foto de llegada, de cuándo a cuándo la barre la raya de luz. Al final está el golpe. */
export const BARRE = [PULSO, 3 * PULSO] as const;

/** Desde el golpe: cuándo cae parado quien ganó, cuándo termina de caer su nombre y cuándo entra el QR. */
export const CAE_PARADO = PULSO;
export const NOMBRE_EN = 2 * PULSO;
export const QR_EN = 6 * PULSO;
/** Con varios premios: cuándo entra la lista de lo que ganó cada uno, con todos ya parados en el podio. Queda dos segundos, para leerla. */
export const LISTA_EN = 2 * PULSO;
/** Si no hace falta la lista, el podio sigue y la cámara corta a otro lado en estos golpes. */
export const TOMAS_DEL_PODIO = [0, 2 * PULSO, 4 * PULSO] as const;
/** Cuándo cae parado cada uno. Uno solo tiene su golpe. Con varios llegan de a uno, y el último justo antes de que se corte a otra cosa. `i`, en qué orden cae. */
export const caeEn = (i: number, cuantos: number): number => (cuantos === 1 ? CAE_PARADO : PULSO / 2 + (i * PULSO) / Math.max(2, cuantos - 1));
/** El remate: tinkazo.app pega otra vez, saltan todos y vuelven los papelitos. */
export const REMATE_EN = 8 * PULSO;
