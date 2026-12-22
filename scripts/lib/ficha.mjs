/**
 * Los auditores con `--ficha momentos`: miran la herramienta por momentos (`src/ui/momentos/`), que está detrás de
 * `?ficha=momentos`, sin cambiar lo que miran por defecto. El parámetro se suma a cada página que abre el auditor, con el mismo
 * mecanismo de `TINKAZO_EXTRA` (`browser.mjs`).
 */

/** El valor de `--ficha` que se entiende. */
const FICHAS = ["momentos"];

/**
 * Lee `--ficha` de los argumentos y lo deja puesto para todas las páginas. Devuelve si se miran los momentos. Con otro valor corta:
 * un auditor que mira otra cosa que la pedida da un verde que engaña.
 */
export function pedirFicha(args, entorno = process.env) {
  const i = args.indexOf("--ficha");
  if (i < 0) return false;
  const ficha = args[i + 1] ?? "";
  if (!FICHAS.includes(ficha)) throw new Error(`No existe la ficha ${ficha || "(vacía)"}. Están: ${FICHAS.join(", ")}`);
  const extra = `ficha=${ficha}`;
  entorno.TINKAZO_EXTRA = entorno.TINKAZO_EXTRA ? `${entorno.TINKAZO_EXTRA}&${extra}` : extra;
  return true;
}

/**
 * Suma los parámetros a una dirección con `?`, antes de su ancla: después de `#` ya no son parámetros, y puestos ahí la página los
 * ignoraba callada. Sin parámetros en la dirección no se toca, como siempre: un `?` después del `#` es del ancla y no cuenta.
 */
export function conParametros(url, extra) {
  const i = url.indexOf("#");
  const base = i < 0 ? url : url.slice(0, i);
  if (!extra || !base.includes("?")) return url;
  return `${base}&${extra}${url.slice(base.length)}`;
}

/** Corre en la página: en el celular la lista cargada se queda en la hoja, y Seguir lleva a la mesa, donde está la tecla. */
export const A_LA_MESA_JS = "(() => { const s = document.getElementById('momento-lista-seguir'); if (s && s.checkVisibility()) s.click(); return true; })()";

/** Corre en la página: abre Cómo se usa como lo abre una persona con los momentos, desde la cabecera o desde Más. */
export const ABRIR_COMO_SE_USA_JS = "(() => { const a = [...document.querySelectorAll('a[href=\"/#como-se-usa\"]')]; (a.find((x) => x.checkVisibility()) ?? a[0]).click(); return true; })()";
