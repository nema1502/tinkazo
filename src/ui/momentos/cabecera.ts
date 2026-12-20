import { chooseLang, getLang, onLangChange, T, type Lang } from "../../i18n";

/**
 * La cabecera de la herramienta por momentos (#626, parte 6). Con la bandera, dentro de la herramienta la cabecera es una sola
 * fila: la llama, Mis sorteos, Más y la cara de la cuenta (src/ficha.css). Sortear no está: ahí ya se está sorteando, y su
 * enlace llevaba de vuelta a la lista en el último paso. Lo demás va en Más, con palabras y en este orden: Cómo se usa, Juegos,
 * Cómo funciona, el idioma y Para empresas (con las campañas abiertas).
 *
 * El idioma dice a cuál pasa, con el nombre que ese idioma tiene en sí mismo: English en español y Español en inglés.
 * Así lo encuentra también quien llegó al idioma que no lee. Al tocarlo pasa a ese, con lo mismo de siempre por detrás
 * (`chooseLang`, que lo recuerda). Cómo se usa ya lo pone `../menu.ts` en todas las páginas: con la bandera se ve en todos
 * los anchos. Sin la bandera no se toca nada.
 */

/** El otro idioma: al que lleva el renglón. */
const otro = (): Lang => (getLang() === "es" ? "en" : "es");

/**
 * El renglón dice el otro idioma con su propio nombre, y con `lang` para que el lector de pantalla lo pronuncie en ese idioma.
 * El nombre sale del diccionario de ese idioma: cada uno escribe el suyo.
 */
function pintarIdioma(b: HTMLButtonElement): void {
  const destino = otro();
  const nombre = String(T[destino].momIdiomaPropio);
  if (b.textContent !== nombre) b.textContent = nombre;
  b.lang = destino;
}

/** Ya se escucha el cambio de idioma (no se puede dejar de escuchar: se anota una sola vez). */
let conIdioma = false;

/** Arma lo que la cabecera necesita y devuelve cómo deshacerlo. Sin el menú Más en la página, no hace nada. */
export function montarCabecera(): () => void {
  const mas = document.querySelector<HTMLElement>("header .topnav .mas");
  const lista = mas?.querySelector<HTMLElement>(".mas-lista");
  const masBtn = mas?.querySelector<HTMLButtonElement>(".mas-btn");
  if (!mas || !lista || !masBtn || document.getElementById("momento-idioma")) return () => undefined;
  const idioma = document.createElement("button");
  idioma.type = "button";
  idioma.id = "momento-idioma";
  idioma.className = "mas-idioma";
  pintarIdioma(idioma);
  if (!conIdioma) {
    conIdioma = true;
    onLangChange(() => {
      const b = document.getElementById("momento-idioma");
      if (b instanceof HTMLButtonElement) pintarIdioma(b);
    });
  }
  // Antes de Para empresas, que va último.
  const empresas = lista.querySelector<HTMLElement>(":scope > a[data-campana-enlace]");
  if (empresas) empresas.before(idioma);
  else lista.append(idioma);
  // Solo dentro de la herramienta: en la portada y en Mis sorteos la cabecera es la de siempre, con su selector de idioma, y el
  // renglón quedaba suelto y sin forma (src/ficha.css le da la suya solo ahí).
  const enLaHerramienta = (): void => {
    const b = document.body.dataset;
    idioma.hidden = !(b.vista === "app" && b.tab === "nuevo");
  };
  enLaHerramienta();
  const mo = new MutationObserver(enLaHerramienta);
  mo.observe(document.body, { attributes: true, attributeFilter: ["data-vista", "data-tab"] });
  idioma.addEventListener("click", () => {
    chooseLang(otro());
    // Elegido, el menú se cierra y el foco vuelve a Más, como al cerrarlo con Escape.
    mas.classList.remove("abierto");
    masBtn.setAttribute("aria-expanded", "false");
    masBtn.focus({ preventScroll: true });
  });
  return () => {
    mo.disconnect();
    idioma.remove();
  };
}
