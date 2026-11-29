/**
 * Los textos del paso «Dejá tu cuenta lista» cuando se abre antes del primer sello oficial (`VITE_CUENTA_AL_SORTEO`,
 * `src/stellar/cuenta-al-sorteo.ts`). Con la variable apagada ninguna pantalla los muestra.
 *
 * Cada uno afirma solo lo que la pantalla sabe en ese momento (`vistaAPedido`, `src/ui/cuenta-lista-al-sorteo.ts`):
 * - `csTitulo`: la cuenta todavía no existe en la red, así que nunca selló un sorteo oficial;
 * - `csLinea`, `csBoton` y `csHaciendo`: lo que prepara la cuenta, que para la persona no cuesta nada;
 * - `csUltimo`: la primera parte ya está, falta la forma de recuperar la cuenta;
 * - `csBloqueoCel`, `csBloqueoCompu`, `csQueEsBloqueo`, `csMandameA`: las dos formas de recuperarla, con los mismos
 *   botones de siempre;
 * - `csListo`, `csTenes` y `csTenes1`: el final, con los sorteos que acaba de decir el servidor;
 * - `csAquiCel`, `csAquiCompu`, `csAquiLinea` y `csMandameElCodigo`: entrar con la cuenta ya lista en otro celular u
 *   otra compu;
 * - `csSinForma`: la cuenta quedó sin preparar en otro navegador.
 *
 * Llevan el prefijo `cs` y no `cl`: esas claves las fija en cantidad `cuenta-lista-textos.test.ts`. Las reglas de
 * escritura las comprueba `alta-textos-al-sorteo.test.ts`.
 */
export const TEXTOS_AL_SORTEO: { es: Record<string, string>; en: Record<string, string> } = {
  es: {
    csTitulo: "Antes de tu primer sorteo oficial",
    csLinea: "Preparamos tu cuenta una sola vez. No pagás nada.",
    csBoton: "Preparar mi cuenta",
    csHaciendo: "Preparando tu cuenta…",
    csUltimo: "Último paso",
    csBloqueoCel: "Usar el bloqueo de mi celular",
    csBloqueoCompu: "Usar el bloqueo de mi compu",
    csQueEsBloqueo: "¿Qué es el bloqueo?",
    csMandameA: "Mandame un código a {mail}",
    csListo: "Listo. Ya podés sortear.",
    csTenes: "Tenés {n} sorteos oficiales.",
    csTenes1: "Tenés 1 sorteo oficial.",
    csAquiCel: "Entrá en este celular",
    csAquiCompu: "Entrá en esta compu",
    csAquiLinea: "Te vamos a mandar un código a {mail}.",
    csMandameElCodigo: "Mandame el código",
    csSinForma: "Ahí preparás tu cuenta con tu primer sorteo oficial.",
  },
  en: {
    csTitulo: "Before your first Live draw",
    csLinea: "We set up your account once. You pay nothing.",
    csBoton: "Set up my account",
    csHaciendo: "Setting up your account…",
    csUltimo: "Last step",
    csBloqueoCel: "Use my phone's screen lock",
    csBloqueoCompu: "Use my computer's screen lock",
    csQueEsBloqueo: "What is the screen lock?",
    csMandameA: "Send me a code at {mail}",
    csListo: "Done. You can draw now.",
    csTenes: "You have {n} Live draws.",
    csTenes1: "You have 1 Live draw.",
    csAquiCel: "Sign in on this phone",
    csAquiCompu: "Sign in on this computer",
    csAquiLinea: "We'll send a code to {mail}.",
    csMandameElCodigo: "Send me the code",
    csSinForma: "Your first Live draw there sets up your account.",
  },
};
