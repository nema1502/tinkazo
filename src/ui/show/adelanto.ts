import { leerOtra } from "../../personajes/piezas";

/**
 * Los dibujos de la gente van comprimidos, y leerlos cuesta una sola vez. La herramienta usa los chicos, así que los grandes se leían
 * recién con el primero que hacía falta: el de quien ganó, justo en el golpe. Acá se leen antes, de a uno y soltando la página entre
 * uno y otro, para que nada se trabe.
 */
export function adelantarLosDibujos(despues: (f: () => void) => unknown = setTimeout): void {
  despues(() => {
    if (leerOtra()) adelantarLosDibujos(despues);
  });
}
