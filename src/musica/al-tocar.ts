import { alCambiarElSonido, isMuted, yaTocaron } from "../sound";

/**
 * La vista de quien mira desde su celular está abierta. El aviso de un enlace roto no cuenta, y tampoco lo que queda al cerrarla: ahí no
 * hay sorteo que acompañar ni botón con que apagar la música. El aviso de un Amigo secreto, que no se ve en vivo, igual.
 */
export const seEstaMirando = (): boolean => document.querySelector(".espera.espectador:not(.espectador-roto, .espectador-amigo, .participante)") !== null;

/**
 * Trae la música que acompaña (`acompanar.ts`, #852) con el primer toque en la herramienta: antes el navegador no la deja sonar, y así
 * no le pesa a la portada. Con el sonido apagado no baja nada, y si se prende después, baja ahí.
 *
 * El módulo ya está para entonces: baja al abrirse la herramienta, con la página quieta. Quien vuelve con su lista guardada puede tocar
 * Sortear de primera, y lo que faltara bajar lo esperaba en pleno sorteo. Si ya tocó algo para entrar, también se graba ahí: así no
 * queda para el toque de Sortear. A quien mira no se le adelanta.
 */
export function acompanarAlTocar(toca: () => boolean = () => document.body.dataset.vista === "app", op: { mira?: boolean } = {}): void {
  const gestos = ["pointerup", "keydown"] as const;
  let pedida = false;
  const pedir = (): void => {
    if (pedida || isMuted() || !toca()) return;
    pedida = true;
    for (const g of gestos) removeEventListener(g, pedir, true);
    document.removeEventListener("tinkazo:show", siYaToco);
    abre.disconnect();
    soltar();
    import("./acompanar").then((m) => m.acompanar(op)).catch(() => {
      // No bajó: el próximo toque lo vuelve a pedir, y los juegos suenan como siempre.
      pedida = false;
      escuchar();
    });
  };
  // Quien tocó mientras la página bajaba no tiene que tocar otra vez: con el sorteo empieza igual.
  const siYaToco = (): void => void (yaTocaron() && pedir());
  let soltar = (): void => undefined;
  const escuchar = (): void => {
    for (const g of gestos) addEventListener(g, pedir, { capture: true, passive: true });
    document.addEventListener("tinkazo:show", siYaToco);
    soltar = alCambiarElSonido(pedir);
  };
  let adelantado = false;
  const adelantar = (): void => {
    if (adelantado || pedida || op.mira || isMuted() || !toca()) return;
    adelantado = true;
    // Sin señal no pasa nada: el toque lo pide otra vez.
    conLaPaginaQuieta(() => {
      if (yaTocaron()) pedir();
      else if (!pedida) void import("./acompanar").catch(() => undefined);
    });
  };
  const abre = new MutationObserver(adelantar);
  abre.observe(document.body, { attributes: true, attributeFilter: ["data-vista"] });
  escuchar();
  siYaToco();
  adelantar();
}

const conLaPaginaQuieta = (f: () => void): void => void (typeof requestIdleCallback === "function" ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 1500));

/**
 * La música de cada página, según el enlace con que se abrió.
 *
 * Quien mira el sorteo desde su celular (`#espectador=`) lo oye igual que en la sala, desde su primer toque: quien gana se escucha
 * siempre, también lejos del parlante. Tiene el botón del sonido a la vista, y si lo apagó antes sigue apagado. Si el botón no baja, queda
 * el juego con su sonido y nada más. La noche en vivo (`#juntos=`) es para toda la sala junta y nace callada (`juntos/celular.ts`). A
 * quien se anota o juega desde su celular no le suena nada: su pantalla no tiene dónde apagarlo.
 */
export function laMusicaDeLaPagina(enlace: string, conMundo: boolean, elBoton: () => Promise<{ sonidoAMano: () => void }> = () => import("../ui/sonido-a-mano")): void {
  if (enlace.startsWith("#participante=")) return;
  if (enlace.startsWith("#juntos=")) return acompanarAlTocar(seEstaMirando, { mira: true });
  if (!enlace.startsWith("#espectador=")) return acompanarAlTocar();
  if (!conMundo) return;
  elBoton().then((m) => {
    m.sonidoAMano();
    acompanarAlTocar(seEstaMirando, { mira: true });
  }).catch(() => undefined);
}
