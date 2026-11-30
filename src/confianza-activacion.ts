/**
 * Adónde van las respuestas a la pregunta ¿Confiaste en el resultado? de verificar.html: el servicio de conteos de
 * `workers/enlaces`, publicado en c.tinkazo.app. Prendido desde el 29 de noviembre de 2026, independiente del
 * contador del embudo (`CONTADOR` en `contar.ts`), que se prende y se apaga aparte.
 *
 * Para apagarla: dejarlo vacío, y en el mismo cambio devolver `tmTrust` y `tmMore4` (es y en, y su texto en
 * terminos.html) a lo que decían antes: que el servicio está apagado. `tmQ4B` (i18n.ts, i18n-modo-oficial.ts y
 * terminos.html) nombra la marca que la pregunta deja en el navegador: sin pregunta, se saca de ahí. Vacío, la pregunta no aparece y no sale nada.
 */
export const SERVICIO_CONFIANZA: string = "https://c.tinkazo.app/v1/contar";
