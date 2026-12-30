/**
 * Una parte que se adelanta no bajó, tampoco al repetirla (#854). Quien la pide lo dice acá, y la herramienta ofrece volver a cargar
 * (`mundo/volver-a-cargar.ts`). Va aparte para que la pantalla del show no traiga nada de eso: en el celular de quien mira no hay quien ofrezca.
 */
let ofrecer: ((falta: () => boolean) => void) | null = null;
export const alNoBajar = (f: (falta: () => boolean) => void): void => void (ofrecer = f);
/** `falta`: si todavía no está. Puede haber llegado mientras se esperaba el momento de ofrecer. */
export const noBajo = (falta: () => boolean): void => ofrecer?.(falta);
