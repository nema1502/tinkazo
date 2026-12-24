import { onLangChange } from "./idioma";
import type { pintarLaPlata } from "./plata-de-la-pagina";

/**
 * Lo que cuesta retirar, mandar un premio, una campaña de empresa y la inscripción en tu evento, en las páginas de lectura: si la
 * página lo dice, y qué se ve mientras baja. Va aparte y chico a propósito: lo importa `pagina.ts`, que importan casi todas las
 * páginas, incluida la del celular de quien se anota (`participar.ts`), que no puede cargar nada de lo que se cobra
 * (`campana/evento-paridad.test.ts`). Lo que pone los números (`plata-de-la-pagina.ts`) se baja con `import()` solo donde hace falta,
 * como lo de la compra (`cobro-en-la-pagina.ts`).
 */

/** Los textos con números de los bloques ya abiertos, y los que cambian de clave cuando algo se cobra. */
const TEXTOS = "[data-retiro] [data-i],[data-comision] [data-i],[data-evento] [data-i],[data-i-con-comision],[data-i-con-evento]";

/** ¿La página trae alguno de esos bloques, en su molde o ya abierto? Si no, no se baja nada. */
export const cargaLaPlata = (doc: Pick<Document, "querySelector">): boolean =>
  doc.querySelector(`[data-con-retiro],[data-con-comision],[data-con-evento],${TEXTOS}`) !== null;

/**
 * Pone los números cuando el módulo llega y después de cada cambio de idioma. La página armada ya trae sus textos con los números
 * en los dos idiomas (`numeros-en-las-paginas-build.ts`) y se leen bien desde el principio. Si alguno viniera con su marcador, ese
 * queda como se sirvió hasta que el módulo llegue, y para siempre si no llega: nadie ve un marcador a medio llenar. Va antes del
 * primer `setLang`.
 */
export function ponerLaPlata(doc: Document, baja: Promise<{ pintarLaPlata: typeof pintarLaPlata } | undefined>): void {
  const servidos = [...doc.querySelectorAll<HTMLElement>(TEXTOS)].map((el) => [el, el.textContent] as const);
  let modulo: Awaited<typeof baja>;
  onLangChange(() => {
    if (modulo) modulo.pintarLaPlata(doc);
    else for (const [el, servido] of servidos) if (/\{\w+\}/.test(el.textContent ?? "")) el.textContent = servido;
  });
  void baja.then((m) => {
    modulo = m;
    m?.pintarLaPlata(doc);
  });
}
