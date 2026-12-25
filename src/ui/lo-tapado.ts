/**
 * Con el juego o quien ganó a pantalla completa, la página de atrás no existe para el teclado ni para el lector (`inert`). Con Tab se
 * llegaba a Detalles o a la cuenta, tapados por el juego, y un Enter ahí sacaba del sorteo en pleno sorteo (#593). Al cerrarse todo
 * vuelve como estaba: solo se suelta lo que se apagó acá.
 *
 * Nada de esto cambia lo que se ve ni frena al programa: un botón de la página que toca el código sigue andando.
 */

/**
 * Lo que tapa la página entera. Se cuelga del cuerpo, y el estadio, que ya está, se muestra con su estilo. La tarjeta que
 * se está yendo ya no tapa: le queda el fundido.
 */
const TAPAN = [".espera", ".game-card:not(.gc-fuera)", ".cortina", ".sala"];

/**
 * Lo que no se apaga: lo que tapa, lo que se lee en voz alta, la barra de lo que sigue, que ya cuida lo suyo (`siguiente.ts`), la
 * burbuja del video, que va encima de todo, y una ventana abierta encima, que es de quien la abrió.
 */
const QUEDA = [...TAPAN, ".game-card", "#stadium", "#siguiente", ".vd-burbuja", "[role=status]", "[role=alert]", "[aria-live]", "[role=dialog]", "[aria-modal=true]", "dialog", ".modal-back", "script", "style"].join(",");

/** Se llama una vez, con la herramienta armada. Devuelve cómo dejar de mirar. */
export function cuidarLoTapado(): () => void {
  const estadio = document.getElementById("stadium"), tapa = TAPAN.map((x) => `body > ${x}`).join(",");
  let apagados: HTMLElement[] | null = null;
  const soltar = (): void => {
    for (const e of apagados ?? []) e.removeAttribute("inert");
    apagados = null;
  };
  const mirar = (): void => {
    const tapada = estadio?.style.display === "block" || document.querySelector(tapa) !== null;
    if (!tapada) return soltar();
    // Lo que se abre después va encima: se apaga solo lo que ya estaba.
    if (apagados) return;
    apagados = [...document.body.children].filter((e): e is HTMLElement => e instanceof HTMLElement && !e.matches(QUEDA) && !e.hasAttribute("inert") && !e.querySelector("dialog[open]"));
    for (const e of apagados) e.setAttribute("inert", "");
  };
  const mo = new MutationObserver(mirar);
  mo.observe(document.body, { childList: true });
  if (estadio) mo.observe(estadio, { attributes: true, attributeFilter: ["style"] });
  // Quien cierra una de esas pantallas y devuelve el foco en el mismo instante avisa antes: en lo apagado el foco no cae.
  document.addEventListener("tinkazo:destapar", mirar);
  mirar();
  return () => {
    mo.disconnect();
    document.removeEventListener("tinkazo:destapar", mirar);
    soltar();
  };
}
