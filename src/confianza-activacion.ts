/**
 * El día en que se prende la pregunta ¿Confiaste en el resultado? (AAAA-MM-DD): desde él valen los términos que la
 * nombran. Es el único lugar del código donde vive: `alta-textos-con-cobro.ts` arma con él la vigencia de los términos
 * con la compra, y las pruebas (`confianza-fecha.test.ts`) obligan a que los textos escritos a mano digan el mismo día.
 * Esos textos son, en español y en inglés:
 *
 * - `tmTrust` y `tmMore4` de `src/i18n.ts`, y `tmMore4` de `src/i18n-modo-oficial.ts`.
 * - `tmTrust` y `tmMore4` de `terminos.html`, que repite el texto en español.
 * - la fecha de `terminos.html` en `public/sitemap.xml`, que pone `node scripts/fechas-del-mapa.mjs`.
 * - las menciones del día en `workers/enlaces/README.md`.
 *
 * El día de prenderla se cambia esta fecha y esos textos, y la prueba dice cuál falta.
 */
export const FECHA_DE_LA_PREGUNTA: string = "2026-12-16";

/**
 * Adónde van las respuestas a la pregunta ¿Confiaste en el resultado? de verificar.html: el servicio de conteos de
 * `workers/enlaces`, publicado en c.tinkazo.app. Prendido desde `FECHA_DE_LA_PREGUNTA`, independiente del
 * contador del embudo (`CONTADOR` en `contar.ts`), que se prende y se apaga aparte.
 *
 * Para apagarla: dejarlo vacío, y en el mismo cambio escribir un `tmTrust` y un `tmMore4` nuevos (es y en, en i18n.ts e
 * i18n-modo-oficial.ts, y su texto en terminos.html) con la fecha en que se apaga: que la pregunta se hizo desde
 * `FECHA_DE_LA_PREGUNTA` hasta ese día, que ya no se hace y que los totales que ya se publicaron siguen públicos. No se
 * vuelve al texto de antes de prenderla: decía que se activaría y la vigencia del 11 de noviembre, y los dos dejaron de
 * ser ciertos. La vigencia que arma `vigenciaDeLosTerminos` en src/alta-textos-con-cobro.ts, la que entra al prender la
 * compra, también nombra la pregunta: se escribe igual, con las dos fechas, en el mismo cambio. `tmQ4B` (i18n.ts,
 * i18n-modo-oficial.ts y terminos.html) nombra la marca que la pregunta deja en el navegador: sin pregunta, se saca de
 * ahí. Vacío, la pregunta no aparece y no sale nada.
 */
export const SERVICIO_CONFIANZA: string = "https://c.tinkazo.app/v1/contar";
