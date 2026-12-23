/**
 * Los auditores con `--ficha`: qué cara de la herramienta miran, sin cambiar lo que miran por defecto. El parámetro se suma a cada
 * página que abre el auditor, con el mismo mecanismo de `TINKAZO_EXTRA` (`browser.mjs`).
 *
 *  - `--ficha momentos`: la herramienta por momentos (`src/ui/momentos/`), detrás de `?ficha=momentos`.
 *  - `--ficha mundo`: la pantalla del mundo (`src/ui/mundo/`, #773), detrás de `?mundo=1` o del sitio armado con `VITE_MUNDO=1`.
 *
 * Un sitio armado con `VITE_MUNDO=1` abre siempre el mundo: las caras de antes se miran en uno armado sin esa variable.
 */

/** Los valores de `--ficha` que se entienden, y lo que cada uno suma a la dirección. */
const FICHAS = { momentos: "ficha=momentos", mundo: "mundo=1" };

/** La cara pedida con `--ficha`, o `""` si no se pidió ninguna. Con otro valor corta: un auditor que mira otra cosa que la pedida da un verde que engaña. */
export function fichaPedida(args) {
  const i = args.indexOf("--ficha");
  if (i < 0) return "";
  const ficha = args[i + 1] ?? "";
  if (!Object.hasOwn(FICHAS, ficha)) throw new Error(`No existe la ficha ${ficha || "(vacía)"}. Están: ${Object.keys(FICHAS).join(", ")}`);
  return ficha;
}

/**
 * Lee `--ficha` de los argumentos y lo deja puesto para todas las páginas. Devuelve si se miran los momentos. `caras` son las que ese
 * auditor sabe mirar: con otra corta, por lo mismo. El mundo lo dice quien lo mira.
 */
export function pedirFicha(args, entorno = process.env, caras = ["momentos"]) {
  const ficha = fichaPedida(args);
  if (!ficha) return false;
  if (!caras.includes(ficha)) throw new Error(`Este auditor no mira la ficha ${ficha}. Mira: ${caras.join(", ")}`);
  const extra = FICHAS[ficha];
  entorno.TINKAZO_EXTRA = entorno.TINKAZO_EXTRA ? `${entorno.TINKAZO_EXTRA}&${extra}` : extra;
  return ficha === "momentos";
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
