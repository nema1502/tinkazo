import { playableGame } from "../state";
import { getLang } from "../idioma";
import type { Revision } from "../protocol/verificacion";
import { esLineaDePersona } from "../campana/forma-persona";
import { ES_CUENTA } from "../equipos/modelo";
import { isSecretSanta } from "../modos/amigo";
import { isTurnOrder } from "../modos/turnos";
import { escenas } from "./repeticion-enlace";

let jugando = false;

export function ofrecerRepeticion(caja: Element, r: Revision, show: unknown, premio: string): void {
  if (!show || !r.firmaOk || !r.firma || !r.semilla || (r.veredicto !== "verde" && r.veredicto !== "libre")) return;
  const n = r.nombres.length, k = r.ganadores.length;
  const plan = escenas(show, k, n);
  if (!plan.length || isSecretSanta(n, k, premio) || isTurnOrder(n, k, premio) ||
      r.nombres.some(x => esLineaDePersona(x) || ES_CUENTA.test(x))) return;

  // No empezar la primera escena si una posterior pediría sustituir el juego.
  for (const { juego, puestos } of plan) {
    if (playableGame(juego, n, undefined, puestos) !== juego) return;
  }
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "ghost";
  boton.dataset.repeticion = "";
  const es = getLang() === "es";
  boton.textContent = es ? "Repetición del show" : "Watch the replay";
  boton.title = es ? "El juego lo indica el enlace. No forma parte de la comprobación." : "The link suggests the game. It is not part of verification.";
  boton.onclick = async () => {
    if (jugando) return;
    jugando = boton.disabled = true;
    try {
      const { reproducir } = await import("./reproducir-show");
      if (boton.isConnected) await reproducir(r, plan, boton);
    } catch {
      boton.textContent = es ? "No se pudo repetir. Volver a intentar" : "Replay unavailable. Try again";
    } finally {
      jugando = boton.disabled = false;
      boton.focus({ preventScroll: true });
    }
  };
  caja.append(boton);
}
