import { getLang } from "../../i18n";

/** Lo único que dicen las ventanas de la cara nueva por su cuenta: el saludo al entrar. Lo demás son las palabras de siempre. */
const HOLA = { es: "Hola", en: "Hi" } as const;

export const hola = (): string => HOLA[getLang() === "en" ? "en" : "es"];
