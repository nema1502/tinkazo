/**
 * Quien ganó un premio (`?premio=1`) y ya está adentro con el ingreso propio (#557): su premio llega a la cuenta del proveedor, que es
 * la que tiene dirección, y no a la sesión propia. La página no se queda callada: una línea debajo de la cabecera lo dice, con el botón
 * que abre esa cuenta (la misma puerta que la tecla, `abrir-proveedor`). Es una línea, no una ventana: no tapa nada ni se abre sola
 * otra cosa. Cuando llega la cuenta del proveedor (`premio-entrada.ts`) se va.
 *
 * Sin sesión, la misma noticia va en la portada: ganó, con qué cuenta entrar, y el botón que la abre como principal y único (el grande de
 * siempre se esconde mientras tanto, igual que la bajada).
 */
import { getLang } from "../i18n";
import { hacerDeLaTecla } from "./tecla";
import { textoDelIngreso } from "./textos";
import { onLangChange, t } from "../i18n";
import { alPintarLaPortada, getIdioma } from "../idiomas/portada";
import "./premio.css";

const ID = "in-premio";
const ID_SIN = "in-gano";

/** Lo que se lee sin sesión. Sirve con y sin `cobrar=`: quien se anotó, y quien dio su cuenta para que le paguen. */
export const TEXTOS_DE_QUIEN_GANO = {
  es: { titulo: "Ganaste", linea: "Para recibir tu premio, entrá con la cuenta que usaste en el sorteo.", boton: "Recibir mi premio" },
  en: { titulo: "You won", linea: "To get your prize, sign in with the account you used for the draw.", boton: "Get my prize" },
  pt: { titulo: "Você ganhou", linea: "Para receber seu prêmio, entre com a conta que você usou no sorteio.", boton: "Receber meu prêmio" },
} as const;

let alRecibir: () => void = () => undefined;
let escuchando = false;

function pintarLaTarjeta(): void {
  const tarjeta = document.getElementById(ID_SIN);
  if (!tarjeta) return;
  const x = TEXTOS_DE_QUIEN_GANO[getIdioma()];
  const [titulo, linea, boton, terminos] = tarjeta.children as unknown as HTMLElement[];
  titulo!.textContent = x.titulo;
  linea!.textContent = x.linea;
  boton!.textContent = x.boton;
  terminos!.innerHTML = t("entrarTerminos", terminos);
}

/**
 * Pone la noticia en la portada, una sola vez: debajo del título en la portada nueva y en el lugar del botón grande en la de siempre.
 * Sin portada, debajo de la cabecera. `recibir` corre en el mismo toque, así el navegador deja abrir la ventana.
 */
export function decirQueGano(recibir: () => void): void {
  alRecibir = recibir;
  if (document.getElementById(ID_SIN)) return;
  sacarLaLineaDelPremio();
  const tarjeta = document.createElement("div");
  tarjeta.id = ID_SIN;
  tarjeta.className = "in-gano";
  tarjeta.setAttribute("role", "status");
  const titulo = document.createElement("h2");
  const linea = document.createElement("p");
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "primary cta s-tecla";
  boton.addEventListener("click", () => alRecibir());
  // Entrar por este botón acepta los términos, como por el grande: su línea va con él.
  const terminos = document.createElement("p");
  terminos.className = "in-gano-terminos";
  tarjeta.append(titulo, linea, boton, terminos);
  const bajada = document.querySelector(".s-hero .s-bajada");
  const botones = document.querySelector(".hero-portada .hero-ctas, .s-hero .hero-ctas");
  if (bajada) bajada.after(tarjeta);
  else if (botones) botones.before(tarjeta);
  else (document.querySelector("header") ?? document.body.firstElementChild)?.after(tarjeta);
  tarjeta.closest(".s-hero, .hero-portada")?.classList.add("con-premio");
  pintarLaTarjeta();
  if (escuchando) return;
  escuchando = true;
  onLangChange(pintarLaTarjeta);
  alPintarLaPortada(pintarLaTarjeta);
}

/** Saca la noticia y devuelve la portada como estaba. */
export function sacarLoDeQuienGano(): void {
  const tarjeta = document.getElementById(ID_SIN);
  tarjeta?.closest(".con-premio")?.classList.remove("con-premio");
  tarjeta?.remove();
}

/** Pone la línea, una sola vez. */
export function decirDondeLlegaElPremio(): void {
  sacarLoDeQuienGano();
  if (document.getElementById(ID)) return;
  const idioma = getLang() === "en" ? "en" : "es";
  const linea = document.createElement("p");
  linea.id = ID;
  linea.className = "note in-premio";
  linea.setAttribute("role", "status");
  linea.append(`${textoDelIngreso("inPremioConTuCuenta", idioma)} `);
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "mini";
  boton.textContent = textoDelIngreso("inAbrirTuCuenta", idioma);
  boton.addEventListener("click", () => hacerDeLaTecla("abrir-proveedor"));
  linea.append(boton);
  const cabecera = document.querySelector("header");
  if (cabecera) cabecera.after(linea);
  else document.body.prepend(linea);
}

/** Saca la línea: ya está la cuenta del proveedor. */
export function sacarLaLineaDelPremio(): void {
  document.getElementById(ID)?.remove();
}
