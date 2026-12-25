import type { Lang } from "../idioma";

/**
 * El mensaje con que quien ganó le avisa a quien organiza que su cuenta no llegó sola (`cobro.ts`). Lleva la cuenta entera, y quien organiza
 * lo pega como llegó en Mandar (`mandar-usdc.ts`), que lo reconoce por estas mismas palabras.
 */
export const AVISO_DE_QUIEN_GANO: Record<Lang, string> = {
  es: "Hola, gané en el sorteo y mi cuenta no te llegó sola. Es {cuenta}. ¿Me mandás el premio ahí?",
  en: "Hi, I won in the draw and my account didn't reach you by itself. It is {cuenta}. Can you send the prize there?",
};
