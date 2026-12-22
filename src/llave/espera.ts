/**
 * La línea de un toque de Sellar que llegó antes que lo de la llave: qué está pasando, si hace falta otro toque, o que se sella como
 * siempre. Va pegada debajo del botón, en su propio lugar: la línea de estado del sello (`#seal-status`) queda más abajo y en un
 * celular no se ve desde el botón.
 *
 * De la puerta, sin dependencias: la escriben `src/ui/freeze.ts`, cuando todavía no bajó nada, y `src/ui/llave-sello.ts`. Los textos
 * van acá por lo mismo: sin el módulo no hay de dónde leerlos. `espera.test.ts` los mira con las reglas de los demás.
 */

const ID = "llave-espera";

/** Las líneas: `revisando` mientras todavía no se sabe si a la persona se le ofrece algo, y `preparando` cuando sí. */
export type LineaDeLaEspera = "revisando" | "preparando" | "otraVez" | "comoSiempre";

export function textosDeLaEspera(): Record<LineaDeLaEspera, { es: string; en: string }> {
  return {
    revisando: { es: "Revisando tu cuenta. Un momento…", en: "Checking your account. One moment..." },
    preparando: { es: "Preparando tu desbloqueo. Un momento…", en: "Getting your unlock ready. One moment..." },
    otraVez: { es: "Ya está. Tocá Sellar otra vez.", en: "Ready. Tap Seal again." },
    comoSiempre: { es: "No pudimos preparar tu desbloqueo. Tocá Sellar y sellás como siempre.", en: "We couldn't get your unlock ready. Tap Seal to seal as usual." },
  };
}

/** Escribe la línea debajo del botón de sellar, o la saca con null. */
export function lineaDeLaEspera(cual: LineaDeLaEspera | null, idioma: "es" | "en"): void {
  let linea = document.getElementById(ID);
  if (cual === null) {
    linea?.remove();
    return;
  }
  const boton = document.getElementById("btn-freeze");
  if (!boton) return;
  if (!linea) {
    linea = document.createElement("p");
    linea.id = ID;
    linea.className = "txstatus";
    linea.setAttribute("role", "status");
    linea.style.display = "block";
    (boton.closest(".sellar-acciones") ?? boton).after(linea);
  }
  // Con el ingreso propio (#557), también si la línea la había puesto su tecla (`src/ingreso/tecla.ts`), que no la hace región viva.
  if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") linea.setAttribute("role", "status");
  // Ya no dice lo de la tecla: que nadie la saque ni la vuelva a escribir por su clave (`src/ingreso/tecla.ts`).
  delete linea.dataset.clave;
  linea.textContent = textosDeLaEspera()[cual][idioma];
}

/** Si la línea que se ve es esa. */
export const diceLaEspera = (cual: LineaDeLaEspera): boolean => {
  const texto = document.getElementById(ID)?.textContent;
  const t = textosDeLaEspera()[cual];
  return !!texto && (texto === t.es || texto === t.en);
};
