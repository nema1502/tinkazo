/**
 * Lo que se imprime para la mesa y para la puerta, con la cara nueva (`docs/kit-organizador.md`). Las tarjetas de la mesa son las de
 * siempre, con la letra y el QR más grandes, y la hoja de la puerta es una de ellas a página entera. El QR es el mismo archivo, sin
 * tocar, con su aire alrededor. Todo es negro sobre blanco: sale bien en una impresora a la que le queda poca tinta.
 */
import "./kit-de-lejos.css";

/** El botón y la hoja de la puerta, al lado de los de las tarjetas. Los dos idiomas van adentro, como en el resto de la guía. */
export function ponerLaHojaDeLaPuerta(imprimir: (modo: string) => void): void {
  const tarjetas = document.querySelector<HTMLButtonElement>('[data-kit-print="cards"]'), hoja = document.querySelector(".kit-card-sheet"), tarjeta = hoja?.querySelector(".kit-card");
  if (!tarjetas || !hoja || !tarjeta || document.querySelector(".kit-puerta")) return;
  // La marca que piden las reglas del papel: esta página sigue con su cuerpo de siempre.
  document.body.classList.add("kit-lejos");
  const puerta = tarjeta.cloneNode(true) as HTMLElement;
  puerta.className = "kit-puerta";
  hoja.after(puerta);

  const boton = document.createElement("button");
  boton.type = "button";
  boton.dataset.kitPrint = "door";
  for (const [idioma, dice] of [["es", "Imprimir para la puerta"], ["en", "Print for the door"]] as const) {
    const s = document.createElement("span");
    s.lang = idioma;
    s.className = `kit-back-${idioma}`;
    s.textContent = dice;
    boton.append(s);
  }
  boton.addEventListener("click", () => imprimir("door"));
  tarjetas.after(boton);
}
