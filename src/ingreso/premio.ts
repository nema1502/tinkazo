/**
 * Quien ganó un premio (`?premio=1`) y ya está adentro con el ingreso propio (#557): su premio llega a la cuenta del proveedor, que es
 * la que tiene dirección, y no a la sesión propia. La página no se queda callada: una línea debajo de la cabecera lo dice, con el botón
 * que abre esa cuenta (la misma puerta que la tecla, `abrir-proveedor`). Es una línea, no una ventana: no tapa nada ni se abre sola
 * otra cosa. Cuando llega la cuenta del proveedor (`premio-entrada.ts`) se va.
 */
import { getLang } from "../i18n";
import { hacerDeLaTecla } from "./tecla";
import { reescribirAlBajar, textoConPiloto } from "./piloto-bajado";

const ID = "in-premio";

/** Pone la línea, una sola vez. */
export function decirDondeLlegaElPremio(): void {
  if (document.getElementById(ID)) return;
  const idioma = getLang() === "en" ? "en" : "es";
  const linea = document.createElement("p");
  linea.id = ID;
  linea.className = "note in-premio";
  linea.setAttribute("role", "status");
  const texto = document.createTextNode("");
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "mini";
  const escribir = (): void => {
    texto.data = `${textoConPiloto("inPremioConTuCuenta", idioma)} `;
    boton.textContent = textoConPiloto("inAbrirTuCuenta", idioma);
  };
  escribir();
  // Con la marca del piloto y lo suyo todavía bajando, dice lo de siempre y se vuelve a escribir al llegar.
  reescribirAlBajar(() => {
    if (linea.isConnected) escribir();
  });
  boton.addEventListener("click", () => hacerDeLaTecla("abrir-proveedor"));
  linea.append(texto, boton);
  const cabecera = document.querySelector("header");
  if (cabecera) cabecera.after(linea);
  else document.body.prepend(linea);
}

/** Saca la línea: ya está la cuenta del proveedor. */
export function sacarLaLineaDelPremio(): void {
  document.getElementById(ID)?.remove();
}
