// Los enlaces del pie de una página de lectura, para scripts/check-paginas.mjs: están todos y ninguno dos veces. Decide sin
// navegador. Su prueba es scripts/lib/enlaces-del-pie.test.mjs.
import { sinEmpresas } from "./entrada-empresas.mjs";

/**
 * Los enlaces al blog, uno por idioma: los pone el armado en el pie de todas (src/blog/en-el-build.ts), así que se cuentan aparte
 * de las páginas. Se ve el del idioma en que se lee la página. Una del blog lleva solo el suyo.
 */
export const HREFS_BLOG = ["/blog", "/en/blog"];

/** Cómo escribirnos, la opinión, el código, Instagram, LinkedIn y X: lo que lleva el pie además de las páginas y el blog. */
const DEMAS = 6;

/**
 * Cada página de `paginas` una vez, cada enlace de `blog` una vez y los seis de siempre. El de las empresas se mira aparte, porque se ve o no
 * según la bandera (lib/entrada-empresas.mjs).
 * @returns {{ ok: boolean, detalle: string }}
 */
export function evaluarEnlacesDelPie(enlaces, paginas, blog = HREFS_BLOG) {
  const veces = (h) => enlaces.filter((e) => e === h).length;
  const pedidos = [...paginas.map((p) => `/${p}.html`), ...blog];
  const faltan = pedidos.filter((h) => veces(h) === 0);
  if (faltan.length) return { ok: false, detalle: `falta ${faltan.join(", ")}` };
  const repetidos = [...new Set(enlaces)].filter((h) => veces(h) > 1);
  if (repetidos.length) return { ok: false, detalle: `está más de una vez: ${repetidos.join(", ")}` };
  const propios = sinEmpresas(enlaces);
  return { ok: propios.length === pedidos.length + DEMAS, detalle: `${propios.length} enlaces y ${enlaces.length - propios.length} a la campaña` };
}
