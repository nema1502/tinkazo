/**
 * Lo que el piloto de entrar y Tu cuenta (#662) le suma al armazón de la llave (`pantalla.ts`) en las ofertas (A4 a A7): la llama de la
 * marca con su camino de dos paradas y su pose (`src/ui/llama-guia.ts`), el ícono de la llave de acceso en Crear y el festejo en Listo.
 * El camino es el mismo que empieza en la ventana de entrar: entrar es la primera parada y la llave, la segunda.
 *
 * La llama y el camino son decorativos. Para el lector de pantalla, el avance es una barra de progreso (Paso 2 de 2) y nada se anuncia
 * solo. Con menos movimiento, la llama queda quieta y sin papel picado (lo cuida `llama-guia.css`).
 */
import "./pantalla-cuenta.css";
import { acompanar, type PoseDeLlama } from "../ui/llama-guia";
import { esOfertaDelPiloto } from "./vista-cuenta";
import type { Pantalla } from "./vista";

/**
 * El ícono de la llave de acceso: el de passkey de Material Symbols, relleno (licencia Apache 2.0), la persona con su llave. Decorativo:
 * el nombre del botón es su texto.
 */
export const ICONO_LLAVE =
  '<svg class="ll-icono-llave" viewBox="0 -960 960 960" aria-hidden="true" focusable="false"><path fill="currentColor" d="M120-160v-112q0-34 17.5-62.5T184-378q62-31 126-46.5T440-440q20 0 40 1.5t40 4.5q-4 58 21 109.5t73 84.5v80H120ZM760-40l-60-60v-186q-44-13-72-49.5T600-420q0-58 41-99t99-41q58 0 99 41t41 99q0 45-25.5 80T790-290l50 50-60 60 60 60-80 80ZM440-480q-66 0-113-47t-47-113q0-66 47-113t113-47q66 0 113 47t47 113q0 66-47 113t-113 47Zm300 80q17 0 28.5-11.5T780-440q0-17-11.5-28.5T740-480q-17 0-28.5 11.5T700-440q0 17 11.5 28.5T740-400Z"/></svg>';

/** La pose y el lugar de la llama en cada oferta: en la segunda parada mientras falta, y en la bandera con el Listo. */
function lugarDe(p: Pantalla): { pose: PoseDeLlama; avance: number } {
  if (p.p === "P3" && p.revision === "listo") return { pose: "festeja", avance: 1 };
  if (p.p === "P2" || p.p === "P3") return { pose: "espera", avance: 0.4 };
  return { pose: "anima", avance: 0 };
}

/**
 * Pone (o saca) lo del piloto en la pantalla que se acaba de pintar: la clase, la llama en `contenido` y el ícono en la principal.
 * Devuelve si la pantalla es una oferta del piloto (entonces va sin Volver, sin Pasar a Prueba y sin Cerrar sesión).
 */
export function adornarConElPiloto(raiz: HTMLElement, contenido: HTMLElement, principal: HTMLButtonElement, p: Pantalla, piloto: boolean): boolean {
  const oferta = piloto && esOfertaDelPiloto(p);
  raiz.classList.toggle("ll-cuenta", oferta);
  if (!oferta) {
    acompanar(contenido, null);
    return false;
  }
  const { pose, avance } = lugarDe(p);
  // La línea de la pantalla ya está debajo del título: el globo no la repite.
  acompanar(contenido, { pose, linea: "", paso: 2, total: 2, avance });
  if (principal.dataset.accion === "preparar" && p.p === "P0" && !principal.querySelector(".ll-icono-llave")) principal.insertAdjacentHTML("afterbegin", ICONO_LLAVE);
  return true;
}
