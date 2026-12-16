import { t } from "../i18n";

/**
 * Lo plegado del resultado (`#mas-resultado`, ver `plegarElResultado`). Más opciones (`#mas-opciones`), en la ficha, no se
 * abre solo: el premio y cuántos ganan están siempre a la vista, y lo que guarda no es parte de lo que se sella.
 */
export function initPlegables(): void {
  plegarElResultado();
}

/**
 * El resultado, con una sola acción principal y lo demás detrás de un pliegue: después del ganador queda Compartir con Otro
 * premio al lado (o Siguiente premio si quedan lugares de este sorteo) y una fila chica con En grande, Otro juego y WhatsApp.
 * Todo lo que se usa poco va en Más: usar otra lista, copiar el mensaje, el correo, pasar a Oficial, la historia y
 * contarnos qué mejorar.
 *
 * Los botones son los de siempre, con sus ids y sus manejadores: solo cambian de lugar, así que nada de lo que los
 * usa se entera. Se arma acá y no en `index.html` para no repetir el markup de controles que otro código ya escribe (el
 * href del correo, el texto de copiado) y que cada auditor busca por su id.
 */
function plegarElResultado(): void {
  const fila = document.getElementById("again-acciones");
  const otra = document.getElementById("btn-again-nueva");
  const copiar = document.getElementById("btn-copy");
  const correo = document.getElementById("btn-email");
  if (!fila || !otra || !copiar || !correo || document.getElementById("mas-resultado")) return;
  const det = document.createElement("details");
  det.className = "mas";
  det.id = "mas-resultado";
  const resumen = document.createElement("summary");
  resumen.dataset.i = "masResultado";
  resumen.textContent = t("masResultado");
  const botones = document.createElement("div");
  botones.className = "row";
  botones.append(otra, copiar, correo);
  const oficial = document.getElementById("btn-pasar-oficial");
  if (oficial) botones.append(oficial);
  det.append(resumen, botones);
  // La línea de Luma (dónde pegar el mensaje), las historias y la opinión, cada una con su propia lógica de cuándo va.
  // En la demostración no hay Más: la historia se queda a la vista, en su lugar.
  const demo = new URLSearchParams(location.search).has("demo");
  for (const id of demo ? [] : ["again-sigue", "lore-box", "leyenda-box", "feedback-fin"]) {
    const el = document.getElementById(id);
    if (el) det.append(el);
  }
  const whatsapp = document.getElementById("btn-whatsapp");
  const chicos = document.querySelector(".grande-row");
  if (whatsapp && chicos) chicos.append(whatsapp);
  // Al final de todo, debajo del QR.
  (document.querySelector("#winner-box .verify") ?? fila).after(det);
}
