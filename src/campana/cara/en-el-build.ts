/**
 * La cara nueva de las páginas de quien participa (`participar.html` y `lista.html`), al armar (`VITE_ANOTARSE_NUEVO=1`, #773).
 *
 * Entra en lugar de la de siempre y no además: con la variable, unos pocos imports de esas dos páginas salen de esta carpeta. La
 * hoja de la herramienta, que es lo que más pesa, deja de bajar. Qué pantalla se pinta, cuándo se consulta y qué se le pide a la
 * persona lo sigue decidiendo el código de siempre, sin una condición distinta.
 *
 * Sin la variable no se usa nada de esto: ningún archivo de afuera importa esta carpeta, y el sitio sale igual que antes. Sin imports
 * de la página: lo lee `vite.config.ts`.
 */

type Entorno = Readonly<Record<string, string | undefined>>;

export const caraNuevaEnElArmado = (env: Entorno): boolean => env.VITE_ANOTARSE_NUEVO === "1";

/** Lo que frena el armado: un valor que no es 1 ni 0. */
export const problemasDeLaCaraNueva = (env: Entorno): string[] =>
  ["", "0", "1"].includes(env.VITE_ANOTARSE_NUEVO ?? "") ? [] : ["VITE_ANOTARSE_NUEVO va en 1 o en 0."];

const AQUI = "src/campana/cara";

/** Quién importa qué, y de dónde sale con la cara nueva. Las rutas van desde la raíz del repositorio. */
export const EN_LUGAR_DE: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "src/participar.ts": {
    "./pagina": `${AQUI}/pagina.ts`,
    "./campana/campana.css": `${AQUI}/celular.css`,
    "./campana/celular": `${AQUI}/celular.ts`,
  },
  "src/campana/vista-previa.ts": { "./celular": `${AQUI}/celular.ts` },
  "src/campana/celular.ts": { "./festejo": `${AQUI}/festejo.ts` },
  "src/lista.ts": { "./pagina": `${AQUI}/pagina-lista.ts` },
};

/** De dónde sale un import con la cara nueva, o null si es el de siempre. */
export function enLugarDe(quien: string | undefined, pedido: string, raiz: string): string | null {
  const base = `${raiz.split("\\").join("/")}/`;
  const archivo = (quien ?? "").split("\\").join("/").replace(/\?.*$/, "");
  if (!archivo.startsWith(base)) return null;
  const otro = EN_LUGAR_DE[archivo.slice(base.length)]?.[pedido];
  return otro ? base + otro : null;
}

/** Cambia lo que va de `desde` a `hasta`, los dos incluidos. Si alguno falta, el armado frena: la página de siempre cambió. */
function cambiarTramo(html: string, desde: string, hasta: string, por: string): string {
  const i = html.indexOf(desde), j = html.indexOf(hasta, i);
  if (i < 0 || j < 0) throw new Error(`La cara nueva no encontró ${desde} en la página.`);
  return html.slice(0, i) + por + html.slice(j + hasta.length);
}

/** El cuerpo de la lista para buscarse: los mismos lugares y los mismos textos, en otro orden. */
const CUERPO_DE_LA_LISTA = `<main class="lst">
  <section class="hero">
    <span class="sticker" data-i="salaT">La lista, antes de sellar</span>
    <h1 id="l-count">…</h1>
    <p class="lead" data-i="listaNota">Esta es la lista que se va a sellar. Buscate: si falta alguien o hay repetidos, avisale a quien organiza antes del sello. Cuando se selle, la huella del sorteo tiene que empezar con estas letras.</p>
  </section>
  <section id="l-error" class="lst-error" style="display:none"><p data-i="listaError">Este enlace no trae una lista.</p><a class="primary" href="/como-funciona.html" data-i="navComo">Cómo funciona</a></section>
  <section id="l-ok" style="display:none">
    <div class="lst-premio" id="l-premio-row" style="display:none"><span data-i="listaPremio">Se sortea:</span> <b id="l-premio"></b></div>
    <p class="lst-huella"><span data-i="listaHuellaL">Huella de esta lista:</span> <b class="mono" id="l-huella"></b></p>
    <div class="lst-busca">
      <label for="l-buscar" data-i="buscateL">¿Estás en la lista?</label>
      <input id="l-buscar" type="search" autocomplete="off" placeholder="Escribí tu nombre" data-i-ph="buscatePh" />
      <p class="buscar-out" id="l-buscar-out" role="status" aria-live="polite"></p>
      <button class="primary" id="l-avisar" type="button" data-i="listaAvisar" hidden>Avisar que no estoy</button>
      <p class="l-avisar-a-mano" id="l-avisar-a-mano" role="status"></p>
    </div>
    <ol class="lista-nombres" id="l-lista"></ol>
  </section>
</main>`;

/** El HTML de una de las dos páginas con la cara nueva. Cualquier otra vuelve igual. */
export function paginaConLaCara(html: string, archivo: string): string {
  const nombre = archivo.split("\\").join("/").split("/").pop();
  if (nombre !== "participar.html" && nombre !== "lista.html") return html;
  // El menú del sitio en el celular de quien participa nunca se mostró, y en la lista no lleva a nada que esa persona busque.
  const sinMenu = cambiarTramo(html, '<nav class="topnav"', "</nav>", "").replace("<html ", '<html data-cara="1" ');
  return nombre === "lista.html" ? cambiarTramo(sinMenu, "<main>", "</main>", CUERPO_DE_LA_LISTA) : sinMenu;
}
