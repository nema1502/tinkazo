import { t } from "../i18n";

/**
 * Lo plegado del resultado (`#mas-resultado`, ver `plegarElResultado`). Más opciones (`#mas-opciones`), en la ficha, no se
 * abre solo: el premio y cuántos ganan están siempre a la vista, y lo que guarda no es parte de lo que se sella.
 */
export function initPlegables(): void {
  plegarElResultado();
}

/**
 * El resultado, con una sola acción principal y lo demás detrás de un pliegue: después del ganador queda Otro sorteo con Compartir
 * al lado (o Siguiente premio si quedan lugares de este sorteo) y una fila chica con En grande, Otro juego y WhatsApp.
 * Todo lo que se usa poco va en Más, cada cosa como un botón con su ícono: usar otra lista, copiar el mensaje, el correo, ver el
 * registro, pasar a Oficial y opinar. La historia del nombre no va en la herramienta: vive en su página (historia.html), y un
 * párrafo sobre algo que no está pasando no se ofrece al terminar un sorteo.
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
  resumen.dataset.ico = "formas";
  resumen.dataset.i = "masResultado";
  resumen.textContent = t("masResultado");
  const botones = document.createElement("div");
  botones.className = "row";
  // Debajo de Cambiar lista, la línea que dice qué hace (issue 624).
  const dice = document.getElementById("again-nueva-dice");
  botones.append(otra, ...(dice ? [dice] : []), copiar, correo);
  // Ver el registro, el sello, el QR para ver en vivo, pasar a Oficial y opinar, cada uno con su lógica de cuándo se ve. En la demostración
  // no hay Más: la opinión y la historia se quedan a la vista, en su lugar.
  const demo = new URLSearchParams(location.search).has("demo");
  const registro = document.getElementById("btn-registro");
  const sello = document.getElementById("btn-sello");
  const enVivo = document.getElementById("btn-ver-en-vivo");
  const oficial = document.getElementById("btn-pasar-oficial");
  for (const el of [registro, sello, enVivo, oficial]) if (el) botones.append(el);
  if (!demo) opinarEnMas(botones);
  det.append(resumen, botones);
  // La línea de Luma (dónde pegar el mensaje), que sale solo con una lista que vino de Luma.
  const sigue = document.getElementById("again-sigue");
  if (sigue && !demo) det.append(sigue);
  const whatsapp = document.getElementById("btn-whatsapp");
  const chicos = document.querySelector(".grande-row");
  if (whatsapp && chicos) chicos.append(whatsapp);
  // Al final de todo, debajo del QR.
  (document.querySelector("#winner-box .verify") ?? fila).after(det);
}

/**
 * Opinar va al final de Más. En el ensayo, Más no se ve (ficha.css, con `data-ensayo`): ahí Opinar vuelve a su lugar de siempre,
 * debajo del resultado, para que la opinión del ejemplo tenga su entrada. El ensayo se prende después de armar el pliegue, así
 * que se lo mira cada vez que cambia.
 */
function opinarEnMas(fila: HTMLElement): void {
  const opinar = document.getElementById("feedback-fin");
  if (!opinar) return;
  const lugar = document.createComment("feedback-fin");
  opinar.before(lugar);
  const ubicar = (): void => {
    if (document.body.dataset.ensayo === "1") {
      if (opinar.parentElement === fila) lugar.after(opinar);
    } else if (opinar.parentElement !== fila) fila.append(opinar);
  };
  ubicar();
  if (typeof MutationObserver !== "undefined") new MutationObserver(ubicar).observe(document.body, { attributes: true, attributeFilter: ["data-ensayo"] });
}
