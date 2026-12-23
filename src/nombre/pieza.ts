/** Cómo se escribe una dirección con nombre en la pantalla: `tinkazo.app/` y el nombre, con la letra más grande que entre (`nombre.css`). */
const conTexto = (etiqueta: "span" | "b", texto: string, clase = ""): HTMLElement => {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  e.textContent = texto;
  return e;
};

/** La dirección partida en dos: si no entra en un renglón, el nombre baja entero al de abajo. Se escribe a mano: entra como texto. */
export function piezaDeDireccion(dir: string, origen: string = location.origin): HTMLElement {
  const sitio = `${new URL(origen).host}/`;
  // El largo del renglón más largo cuando se parte: con la letra a la mitad del tamaño entraría igual, pero no se leería.
  const letras = sitio.length + dir.length > 26 ? Math.max(sitio.length, dir.length) : sitio.length + dir.length;
  const pieza = conTexto("span", "", "nom-dir");
  pieza.style.setProperty("--letras", String(Math.max(letras, 10)));
  pieza.append(conTexto("span", sitio), conTexto("b", dir));
  return pieza;
}

/** La placa con la dirección que ya abre: Entrá en, y la dirección. Sin `entra`, la dirección sola. */
export function placaDe(dir: string, entra: string): HTMLElement {
  const placa = document.createElement("p");
  placa.className = "nom-placa";
  if (entra) placa.append(conTexto("span", entra, "nom-entra"));
  placa.append(piezaDeDireccion(dir));
  return placa;
}
