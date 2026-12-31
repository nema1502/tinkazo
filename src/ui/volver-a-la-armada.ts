import { $ } from "../dom";
import { ponerEtiquetas } from "../equipos/etiquetas";
import { t } from "../i18n";
import { app } from "../state";
import { type Apartada, conSusNombres, loQueVaConElla, reponerLoQueVaConElla } from "./apartadas";
import { olvidarComoSalenLeido } from "./como-salen";
import { olvidarJuegosDeLosPremios } from "./juego-por-premio";
import { apartarLaLista, sacarDeLasApartadas } from "./lista-apartada";
import { BORRADOR, dejarEnElBoton, guardarBorrador, listaBloqueada, reponerBorrador } from "./participants";
import { ponerPremio, vaciarLugares } from "./premios";
import { ponerModoTurnos } from "./turnos";

/**
 * Volver a la lista que se estaba armando cuando se retomó un sorteo (#744), con el mismo botón de Recuperar la lista (`participants.ts`):
 * dice cuál es y, después de tocarlo, trae otra vez a quienes dejó el sorteo, por si fue sin querer.
 */
const boton = (): HTMLElement => $("btn-recuperar");

function rotular(clave: "recuperarLista" | "recuperarArmada"): void {
  const b = document.getElementById("btn-recuperar");
  if (!b || b.dataset.i === clave) return;
  b.dataset.i = clave;
  b.textContent = t(clave);
}

/** La lista del cuadro como está ahora, con todo lo que se sella con ella. */
export function comoEsta(texto: string): Apartada {
  const lista = conSusNombres(texto);
  guardarBorrador();
  try {
    const b = JSON.parse(sessionStorage.getItem(BORRADOR) ?? "null") as object | null;
    // El juego, también si nadie lo eligió a mano: el otro sorteo pone el suyo.
    if (b) return { ...lista, borrador: JSON.stringify({ juego: { juego: app.game, aMano: false, anterior: null }, ...b }), con: loQueVaConElla() };
  } catch {
    /* sin almacenamiento vuelve sola, con sus nombres */
  }
  return lista;
}

/** El borrador vuelve a la pestaña y de ahí al cuadro, que está vacío. Los juegos de sus premios y cómo salen se leen otra vez. */
export function ponerElBorrador(borrador: string): void {
  try {
    sessionStorage.setItem(BORRADOR, borrador);
  } catch {
    return;
  }
  olvidarJuegosDeLosPremios();
  olvidarComoSalenLeido();
  reponerBorrador();
}

/** Lo que se sella con esa lista, en lugar de lo que dejó la otra. */
function ponerLoSuyo({ borrador, con = {} }: Apartada): void {
  if (borrador === undefined) return;
  reponerLoQueVaConElla(con, true);
  ponerModoTurnos(false);
  ponerPremio("");
  vaciarLugares();
  $<HTMLTextAreaElement>("ta").value = "";
  ponerElBorrador(borrador);
}

/** Quienes dejó el sorteo, si se volvió a la lista que se estaba armando. */
let deVuelta: Apartada | null = null;
export const seDeshaceLaVuelta = (): boolean => deVuelta !== null;

/** El cuadro quedó libre después de ese sorteo (`lista-apartada.ts`): la que se estaba armando queda a un toque. */
export function ofrecerLaArmada(texto: string): void {
  // Si ya ofrece otra, esa va primero.
  if (listaBloqueada() || boton().style.display !== "none") return;
  dejarEnElBoton(texto);
  // No es la del sorteo que se deja: el botón dice cuál. Al ponerse otra lista vuelve a su nombre de siempre (`soltarLaVuelta`).
  rotular("recuperarArmada");
  boton().style.display = "";
}

/** Se tocó el botón, y `texto` está por volver al cuadro. Devuelve lo que se hace cuando ya volvió: poner lo suyo y dejar a un toque la que había. */
export function alVolver(texto: string): () => void {
  const armada = boton().dataset.i === "recuperarArmada", vuelve = deVuelta;
  const habia = armada || vuelve ? comoEsta($<HTMLTextAreaElement>("ta").value) : null;
  if (vuelve) ponerEtiquetas(new Map(vuelve.nombres), vuelve.de);
  const esta = vuelve ?? sacarDeLasApartadas(texto);
  return () => {
    if (esta) ponerLoSuyo(esta);
    if (!habia?.texto.trim()) return;
    dejarEnElBoton(habia.texto);
    boton().style.display = "";
    if (armada) {
      deVuelta = habia;
      return;
    }
    apartarLaLista(habia);
    rotular("recuperarArmada");
  };
}

/** Se puso otra lista: el botón ya no ofrece nada de esto. */
export function soltarLaVuelta(): void {
  deVuelta = null;
  rotular("recuperarLista");
}
