/**
 * Quién dice si a esta persona ya se le abrieron los juegos que vienen con la cuenta verificada, y quién se los abre (#849).
 *
 * La fila (`fila.ts`) no sabe cómo se verifica una cuenta: `main.ts` le pasa quién lo sabe con `conectarLosDePremio`. Sin nadie conectado, los juegos
 * se pueden probar y nada más, y la fila no promete abrirlos. Es para mirar y no una cerradura: el juego solo cambia cómo se ve el sorteo, nunca quién gana.
 */
export interface QuienLosAbre {
  /** Lo último que se supo. Contesta en el acto, sin preguntarle a nadie. */
  tiene(): boolean;
  /** Si a esta persona `abrir` la lleva a algún lado. Sin decirlo, sí. */
  puede?(): boolean;
  /** Lo que va según cómo está la persona: entrar, verificar la cuenta o seguir esperando. */
  abrir(): unknown;
}

/** El aviso de que cambió lo que contesta `tiene`: la fila se vuelve a dibujar. */
export const CAMBIO_LA_CUENTA = "tinkazo:confirmado";

let quien: QuienLosAbre | null = null;

export function conectarLosDePremio(q: QuienLosAbre | null): void {
  quien = q;
  document.dispatchEvent(new Event(CAMBIO_LA_CUENTA));
}

export const tieneLosDePremio = (): boolean => quien?.tiene() ?? false;
/** Hay cómo abrirlos en este sitio, y a esta persona. */
export const sePuedenAbrir = (): boolean => quien !== null && (quien.puede?.() ?? true);
export async function abrirLosDePremio(): Promise<void> {
  await quien?.abrir();
}
