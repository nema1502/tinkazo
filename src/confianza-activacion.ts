/**
 * Adónde van las respuestas a la pregunta ¿Confiaste en el resultado? de verificar.html: el servicio de conteos de
 * `workers/enlaces`, publicado en c.tinkazo.app. Prendido desde el 30 de noviembre de 2026, independiente del
 * contador del embudo (`CONTADOR` en `contar.ts`), que se prende y se apaga aparte.
 *
 * Para apagarla: dejarlo vacío, y en el mismo cambio escribir un `tmTrust` y un `tmMore4` nuevos (es y en, en i18n.ts e
 * i18n-modo-oficial.ts, y su texto en terminos.html) con la fecha en que se apaga: que la pregunta se hizo desde el 30
 * de noviembre de 2026 hasta ese día, que ya no se hace y que los totales que ya se publicaron siguen públicos. No se
 * vuelve al texto de antes de prenderla: decía que se activaría y la vigencia del 11 de noviembre, y los dos dejaron de
 * ser ciertos. El `tmMore4` de `VIGENCIA` en src/alta-textos-con-cobro.ts (es y en), el que entra al prender la compra,
 * también nombra la pregunta: se escribe igual, con las dos fechas, en el mismo cambio. `tmQ4B` (i18n.ts, i18n-modo-oficial.ts y terminos.html) nombra la marca que la pregunta deja en
 * el navegador: sin pregunta, se saca de ahí. Vacío, la pregunta no aparece y no sale nada.
 */
export const SERVICIO_CONFIANZA: string = "https://c.tinkazo.app/v1/contar";
