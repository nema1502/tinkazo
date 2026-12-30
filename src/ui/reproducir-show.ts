import "./reproducir-show.css";
import type { Revision } from "../protocol/verificacion";
import type { escenas } from "./repeticion-enlace";
import { forceMotion, playableGame, setLugarDelShow, setNumerosDelShow, setShowJunto } from "../state";
import { getLang } from "../idioma";
import { soundLabel, toggleSound } from "../sound";
import { skipGame } from "../games/overlay";
import { usePixi } from "../games/engine";
import { conTope, TOPE_DEL_3D } from "../games/tope-del-3d";
import { showSinGanadores } from "./show-sin-ganadores";

function montar(boton: HTMLElement): () => void {
  const marca = document.createElement("span");
  marca.id = "sec-draw";
  boton.before(marca);
  const estadio = document.createElement("div");
  estadio.id = "stadium";
  estadio.className = "stadium st-vivo";
  const es = getLang() === "es";
  estadio.innerHTML = `<canvas id="race-canvas"></canvas>
    <div class="st-top">
      <span class="st-brand">${es ? "Repetición" : "Replay"}</span>
      <span id="st-round" class="st-round mono"></span>
      <div class="st-actions"><button id="st-sound"></button><button id="st-skip">${es ? "Saltar" : "Skip"}</button></div>
    </div>
    <div class="commentary" id="commentary" role="status"></div>
    <p class="sr-only" id="commentary-sr" role="status"></p>`;
  document.body.append(estadio);
  soundLabel();
  estadio.querySelector("#st-sound")?.addEventListener("click", toggleSound);
  estadio.querySelector("#st-skip")?.addEventListener("click", skipGame);
  return () => { estadio.remove(); marca.remove(); };
}

// Nunca vuelve a sortear ni toma la lista, la semilla o quién ganó de la indicación.
export async function reproducir(r: Revision, plan: ReturnType<typeof escenas>, boton: HTMLElement): Promise<void> {
  if (!r.firma || !r.semilla) return;
  const beacon = { round: r.ronda, signature: r.firma, randomness: r.semilla };
  const vistos: number[] = [];
  const desmontar = montar(boton);
  forceMotion(true);
  try {
    for (const { juego, puestos } of plan) {
      const winners = puestos.map(k => r.ganadores[k]!);
      const anteriores = vistos.map(k => r.ganadores[k]!);
      const sin = showSinGanadores(r.nombres, winners, anteriores);
      const solo = puestos.length === 1 && r.ganadores.length > 1;
      const numeros = puestos.map(k => k + 1);
      const rueda = solo && juego === "wheel";
      const lista = rueda ? { names: [...r.nombres], winners } : sin;
      if (sin.names.length < 2 || playableGame(juego, lista.names.length, lista.names, lista.winners) !== juego) throw new Error("scene");
      setLugarDelShow(solo ? { lugar: numeros[0]!, total: r.ganadores.length, anteriores, lugares: vistos.map(k => k + 1) } : null);
      setNumerosDelShow(solo || vistos.length ? numeros : null);
      setShowJunto(!solo && vistos.length ? { ganan: winners.length, juegan: sin.names.length } : null);
      // El motor resuelve al montar; el siguiente premio espera al cierre de la escena.
      let fin!: () => void;
      const cerrado = new Promise<void>(resolve => { fin = resolve; });
      const pixi = usePixi(true) && await conTope(import("../games/pixi"), TOPE_DEL_3D, null);
      if (!pixi || !await pixi.playPixi(juego, lista.names, lista.winners, beacon, fin)) {
        await (await import("../games/mundo")).mundoShow(juego, sin.names, sin.winners, beacon, fin);
      }
      await cerrado;
      vistos.push(...puestos);
    }
  } finally {
    forceMotion(false);
    setLugarDelShow(null);
    setNumerosDelShow(null);
    setShowJunto(null);
    desmontar();
  }
}
