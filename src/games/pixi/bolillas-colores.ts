/**
 * Cómo se llama el color de cada vidrio de Bolillas, para el relator: en el mismo orden que los doce de `bolillas-arte.ts`
 * (`coloresCanica`). Va aparte porque el plan, que arma lo que se dice, no puede importar el arte.
 */
export const COLOR_DEL_VIDRIO: Readonly<Record<"es" | "en", readonly string[]>> = {
  es: ["fucsia", "turquesa", "limón", "azul", "naranja", "violeta", "verde", "rojo", "celeste", "rosa", "miel", "blanco"],
  en: ["magenta", "teal", "lime", "blue", "orange", "purple", "green", "red", "sky blue", "pink", "honey", "white"],
};
