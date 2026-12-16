import { registrarVistaPrevia, tieneCaptura, type VistaPreviaJuego } from "./espera";
import { SELECTOR } from "./recomendar";

export type ControlPrevia = ReturnType<VistaPreviaJuego["montar"]>;
export interface EscenasPrevias {
  montar(game: string, canvas: HTMLCanvasElement): ControlPrevia;
}

/**
 * Registro liviano para el panel de elección (#116). No importa motores, audio ni imágenes.
 * Las escenas de los juegos del selector viajan juntas en un trozo pequeño, recién al montar la primera tarjeta visible.
 * `espera.ts` conserva la captura hasta `listo`, cuenta los segundos desde ahí y la restaura si la descarga o el
 * dibujo fallan. Un juego que sale del selector deja de registrarse, y su escena sale del trozo.
 */
export function registrarVistasPrevias(cargar: () => Promise<EscenasPrevias> = () => import("../games/previas/escenas")): void {
  for (const game of SELECTOR) {
    if (!tieneCaptura(game)) continue;
    registrarVistaPrevia({
      game,
      segundos: 8,
      montar(canvas) {
        let control: ControlPrevia | undefined;
        let stopped = false;
        let paused = false;
        const listo = cargar().then((escenas) => {
          // Una descarga no se puede cancelar, pero cerrar o vencer impide montar su respuesta tardía.
          if (stopped) return;
          control = escenas.montar(game, canvas);
          if (paused) control.pausar();
        });
        return {
          listo,
          parar() {
            if (stopped) return;
            stopped = true;
            control?.parar();
          },
          pausar() { paused = true; control?.pausar(); },
          reanudar() { paused = false; if (!stopped) control?.reanudar(); },
        };
      },
    });
  }
}
