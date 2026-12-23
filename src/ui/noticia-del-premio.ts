/**
 * Quien ganó un premio (`?premio=1`) y todavía no entró: la portada se lo dice, con qué cuenta entrar, y con el botón que la abre como
 * principal y único (el grande de siempre se esconde mientras tanto, igual que la bajada). La pone y la saca `premio-entrada.ts`.
 *
 * Vive aparte de la línea de `../ingreso/premio.ts` porque vale también sin el ingreso propio, y ese armado no puede llevar nada de él.
 */
import { onLangChange, t } from "../i18n";
import { alPintarLaPortada, getIdioma } from "../idiomas/portada";
import "./noticia-del-premio.css";

const ID_SIN = "in-gano";

/** Lo que se lee sin sesión. Sirve con y sin `cobrar=`: quien se anotó, y quien dio su cuenta para que le paguen. */
export const TEXTOS_DE_QUIEN_GANO = {
  es: { titulo: "Ganaste", linea: "Para recibir tu premio, entrá con la cuenta que usaste en el sorteo.", boton: "Recibir mi premio" },
  en: { titulo: "You won", linea: "To get your prize, sign in with the account you used for the draw.", boton: "Get my prize" },
  pt: { titulo: "Você ganhou", linea: "Para receber seu prêmio, entre com a conta que você usou no sorteio.", boton: "Receber meu prêmio" },
} as const;

/** La frase cuando la ventana del premio ya se abrió en esta página: no dice que falta recibirlo. */
const LINEA_DE_VUELTA = { es: "Para ver tu premio, entrá de nuevo con la cuenta del sorteo.", en: "To see your prize, sign in again with the account from the draw.", pt: "Para ver seu prêmio, entre de novo com a conta do sorteio." } as const;

let loVio = false;
let alRecibir: () => void = () => undefined;
let escuchando = false;

function pintarLaTarjeta(): void {
  const tarjeta = document.getElementById(ID_SIN);
  if (!tarjeta) return;
  const x = TEXTOS_DE_QUIEN_GANO[getIdioma()];
  const [titulo, linea, boton, terminos] = tarjeta.children as unknown as HTMLElement[];
  titulo!.textContent = x.titulo;
  linea!.textContent = loVio ? LINEA_DE_VUELTA[getIdioma()] : x.linea;
  boton!.textContent = x.boton;
  terminos!.innerHTML = t("entrarTerminos", terminos);
}

/**
 * Pone la noticia en la portada, una sola vez: debajo del título en la portada nueva y en el lugar del botón grande en la de siempre.
 * Sin portada, debajo de la cabecera. `recibir` corre en el mismo toque, así el navegador deja abrir la ventana.
 */
export function decirQueGano(recibir: () => void, yaLoVio = false): void {
  alRecibir = recibir;
  loVio = yaLoVio;
  if (document.getElementById(ID_SIN)) return pintarLaTarjeta();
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
