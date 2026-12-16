/**
 * El día desde el que la página avisa sola cuando algo falla (AAAA-MM-DD): desde él valen los términos que lo cuentan.
 * `alta-textos-con-cobro.ts` arma con él la vigencia de los términos con la compra, y `terminos.test.ts` obliga a que digan
 * el mismo día los textos escritos a mano: `tmErrores` y `tmMore4` de `src/i18n.ts`, `tmMore4` de `src/i18n-modo-oficial.ts`
 * y los dos en `terminos.html`. El día que sale el sitio se cambia acá y en esos textos, y la prueba dice cuál falta.
 */
export const FECHA_DEL_AVISO_DE_ERRORES: string = "2026-12-16";
