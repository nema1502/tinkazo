import { chooseLang, getLang, onLangChange, T, t, type Lang } from "../../i18n";

/**
 * La cabecera de la herramienta por momentos (#626). Con la bandera, dentro de la herramienta la cabecera es una sola fila en todos
 * los anchos (src/ficha.css):
 *
 * - En la compu, a la izquierda la llama con Sortear marcada y Mis sorteos, y a la derecha Cómo se usa y el otro idioma, a la vista,
 *   Más y la cuenta. Entre 900 y 1100 px, Cómo se usa entra en Más.
 * - En el celular, la llama, Mis sorteos, Más y la cara de la cuenta. Sortear no está: ahí ya se está sorteando.
 *
 * Más trae, cada cosa con su ícono: Cómo se usa y el idioma (donde no están a la vista), Juegos, Cómo funciona, Precios y Para
 * empresas (con las campañas abiertas). La marca de Prueba u Oficial no va acá: vive en su ficha, junto a la tecla (`fichas.ts`).
 *
 * El idioma dice a cuál pasa: en Más con el nombre que ese idioma tiene en sí mismo (English, Español), así lo encuentra también
 * quien llegó al idioma que no lee, y en la fila con sus dos letras. Al tocarlo pasa a ese, con lo mismo de siempre por detrás
 * (`chooseLang`, que lo recuerda). Cómo se usa ya lo pone `../menu.ts` en Más. Fuera de la herramienta, y sin la bandera, no se
 * toca nada: los dibujos de la mesa bajan con ella.
 */

/** El otro idioma: al que lleva el renglón. */
const otro = (): Lang => (getLang() === "es" ? "en" : "es");

/**
 * El renglón dice el otro idioma con su propio nombre, y con `lang` para que el lector de pantalla lo pronuncie en ese idioma.
 * El nombre sale del diccionario de ese idioma: cada uno escribe el suyo. Con `corto`, a la vista van las dos letras.
 */
function pintarIdioma(b: HTMLButtonElement): void {
  const destino = otro();
  const nombre = String(T[destino].momIdiomaPropio);
  const dice = b.dataset.corto === "1" ? destino.toUpperCase() : nombre;
  if (b.textContent !== dice) b.textContent = dice;
  if (b.dataset.corto === "1") b.setAttribute("aria-label", `${dice}, ${nombre}`);
  b.lang = destino;
}

const IDIOMAS = ["momento-idioma", "momento-idioma-fila"] as const;

/** Ya se escucha el cambio de idioma (no se puede dejar de escuchar: se anota una sola vez). */
let conIdioma = false;

/** El dibujo de cada página de Más y de la fila. */
const DIBUJOS: ReadonlyArray<readonly [selector: string, ico: string]> = [
  ['.mas-lista > a[href="/#como-se-usa"]', "ayuda"],
  ['.mas-lista > a[href="/juegos.html"]', "juego"],
  ['.mas-lista > a[href="/como-funciona.html"]', "info"],
  [".mas-lista > a[data-campana-enlace]", "edificio"],
  [':scope > a[href="/#mis-sorteos"]', "historial"],
];

/** Arma lo que la cabecera necesita y devuelve cómo deshacerlo. Sin el menú Más en la página, no hace nada. */
export function montarCabecera(): () => void {
  const nav = document.querySelector<HTMLElement>("header .topnav");
  const mas = nav?.querySelector<HTMLElement>(".mas");
  const lista = mas?.querySelector<HTMLElement>(".mas-lista");
  const masBtn = mas?.querySelector<HTMLButtonElement>(".mas-btn");
  if (!nav || !mas || !lista || !masBtn || document.getElementById("momento-idioma")) return () => undefined;
  const crearIdioma = (id: string, corto: boolean): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.id = id;
    b.className = corto ? "momento-cab-fila momento-cab-idioma" : "mas-idioma";
    if (corto) b.dataset.corto = "1";
    pintarIdioma(b);
    return b;
  };
  const enlace = (id: string, href: string, clave: string, clase: string): HTMLAnchorElement => {
    const a = document.createElement("a");
    a.id = id;
    a.href = href;
    a.className = clase;
    a.dataset.i = clave;
    a.textContent = t(clave);
    return a;
  };
  const idioma = crearIdioma("momento-idioma", false);
  const enLaFila = crearIdioma("momento-idioma-fila", true);
  const como = enlace("momento-como-fila", "/#como-se-usa", "navComoUsa", "momento-cab-fila momento-cab-como");
  const precios = enlace("momento-precios", "/precios.html", "navPrecios", "");
  if (!conIdioma) {
    conIdioma = true;
    onLangChange(() => {
      for (const id of IDIOMAS) {
        const b = document.getElementById(id);
        if (b instanceof HTMLButtonElement) pintarIdioma(b);
      }
    });
  }
  // Antes de Para empresas, que va último.
  const empresas = lista.querySelector<HTMLElement>(":scope > a[data-campana-enlace]");
  if (empresas) empresas.before(precios, idioma);
  else lista.append(precios, idioma);
  mas.before(como, enLaFila);
  const propios = [idioma, enLaFila, como, precios];
  const dibujos: Array<readonly [HTMLElement, string]> = [
    ...DIBUJOS.flatMap(([selector, ico]) => [...nav.querySelectorAll<HTMLElement>(selector)].map((el) => [el, ico] as const)),
    [idioma, "idioma"],
    [enLaFila, "idioma"],
    [como, "ayuda"],
    [precios, "billete"],
    [masBtn, "formas"],
  ];
  // Solo dentro de la herramienta: en la portada y en Mis sorteos la cabecera es la de siempre, con su selector de idioma. Los
  // dibujos también: la hoja que los trae baja con la herramienta.
  const enLaHerramienta = (): void => {
    const b = document.body.dataset;
    const si = b.vista === "app" && b.tab === "nuevo";
    for (const el of propios) el.hidden = !si;
    for (const [el, ico] of dibujos) {
      if (si) el.dataset.ico = ico;
      else delete el.dataset.ico;
    }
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
  enLaFila.addEventListener("click", () => chooseLang(otro()));
  return () => {
    mo.disconnect();
    for (const el of propios) el.remove();
    for (const [el] of dibujos) delete el.dataset.ico;
  };
}
