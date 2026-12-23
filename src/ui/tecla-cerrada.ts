/**
 * La tecla de sellar con la cuenta de quien ya salió en otra pestaña (#718). Esa cuenta sigue en esta página solo para terminar lo que
 * quedó (guardar un sorteo, un pago), y con ella no se sella otra lista. Se sabe al armar la lista, así que se dice ahí y no en el
 * toque, quizá con la sala mirando (`docs/ux.md`, principio 9): la tecla lleva a guardar el sorteo que falta, y la línea de abajo
 * cuenta por qué y qué sigue. Cuando no queda nada, la cuenta sale sola y la tecla vuelve a la de siempre, que pide entrar. Si ese sorteo
 * no se puede guardar ahora, un botón debajo de la línea deja seguir sin guardarlo: queda en Mis sorteos de quien lo hizo.
 *
 * Solo detrás del literal de `VITE_INGRESO_PROPIO`: lo pinta `refreshFreezeLabel` (`freeze.ts`).
 */
import { t } from "../i18n";
import { anunciar, describirLaTeclaCon, tocoSellar } from "../ingreso/tecla";
import { textoDelIngreso } from "../ingreso/textos";
import { sinGrabar } from "../ensayo-modo";
import { app } from "../state";
import { diceLoQueFalta } from "./boton-de-sellar";
import { laCuentaEstaTapada, tocaronLaCuentaQueSalio } from "./cuenta-tapada";
import { botonQueGuarda, hayAlgoPorGuardar, seGrabaAlgo, sePuedeSeguirSinGuardar, seguirSinGuardar } from "./grabacion-en-curso";

const LINEA = "cuenta-cerrada-linea";
const SEGUIR = "cuenta-cerrada-seguir";
const MOMENTO = "cerrada";

/** Ya se dijo a quien usa un lector de pantalla que se puede seguir sin guardar: el botón vuelve en cada reintento, y se dice una vez. */
let salidaDicha = false;

/**
 * Se está armando una lista con esa cuenta. Con un toque de Sellar en marcha o la lista ya sellada no cambia nada. El ensayo, el stand y
 * la demo no graban nada ni usan la cuenta: la tecla es la de siempre.
 */
const alArmarla = (): boolean => laCuentaEstaTapada() && !app.frozen && !tocoSellar() && !sinGrabar();

/** Las teclas que ya miran su toque: el elemento es siempre el mismo en la página. */
const conToque = new WeakSet<HTMLElement>();

/** Escribe la tecla y su línea si la cuenta de la página es la de quien ya salió. Si no, saca la línea. */
export function pintarLaTeclaCerrada(btn: HTMLElement | null, cuenta: string | undefined, idioma: "es" | "en"): void {
  if (!btn) return;
  const antes = document.getElementById(LINEA);
  if (!alArmarla()) {
    salidaDicha = false;
    if (!antes) return;
    antes.remove();
    document.getElementById(SEGUIR)?.remove();
    describirLaTeclaCon(btn, LINEA, false);
    return;
  }
  const grabando = seGrabaAlgo();
  const guardar = !grabando && hayAlgoPorGuardar(cuenta);
  const noSePudo = guardar && sePuedeSeguirSinGuardar(cuenta);
  const texto = textoDelIngreso(noSePudo ? "inCerradaNoSePudo" : guardar ? "inCerradaGuardar" : "inCerradaEspera", idioma);
  const linea = antes ?? document.createElement("p");
  if (!antes) {
    linea.id = LINEA;
    linea.className = "txstatus";
    linea.style.display = "block";
    // Despegada del canto de la tecla.
    linea.style.marginTop = "14px";
    (btn.closest(".sellar-acciones") ?? btn).after(linea);
    describirLaTeclaCon(btn, LINEA, true);
    anunciar(texto);
  }
  if (linea.textContent !== texto) linea.textContent = texto;
  ponerSeguirSinGuardarlo(btn, linea, noSePudo ? cuenta : null, idioma);
  // Faltan nombres, la red pide otra cosa o la llave se está revisando: la tecla sigue diciendo eso, y la línea ya avisa.
  if (diceLoQueFalta(btn) || btn.classList.contains("red-accion") || btn.dataset.llave === "revisando") return;
  // Apagada por la lista (alguien dos veces en un Amigo secreto, un orden que no cabe): no promete algo que su toque no hace. Sigue
  // diciendo lo suyo, y el sorteo de antes se guarda desde su aviso.
  if ((btn as HTMLButtonElement).disabled) {
    if (diceLoDeAntes(btn)) delete btn.dataset.momento;
    return;
  }
  btn.dataset.momento = MOMENTO;
  btn.textContent = guardar || grabando ? textoDelIngreso(grabando ? "inTeclaGuardandoAnterior" : "inTeclaGuardarAnterior", idioma) : t("cuentaSinCerrar");
  if (conToque.has(btn)) return;
  conToque.add(btn);
  // En la captura: hace lo que dice, antes que las preguntas de la lista que se iba a sellar (`main.ts`).
  btn.addEventListener("click", alTocar, true);
}

/** La tecla habla de lo que quedó de la cuenta de quien ya salió, y no de sellar: nada de la lista que se arma la frena. */
export const diceLoDeAntes = (btn: HTMLElement): boolean => btn.dataset.momento === MOMENTO;

/** El botón de seguir sin guardar el sorteo, debajo de la línea. Con `cuenta` en `null` se saca. */
function ponerSeguirSinGuardarlo(btn: HTMLElement, linea: HTMLElement, cuenta: string | undefined | null, idioma: "es" | "en"): void {
  const antes = document.getElementById(SEGUIR);
  if (cuenta === null) {
    antes?.remove();
    return;
  }
  const seguir = antes ?? document.createElement("button");
  seguir.textContent = textoDelIngreso("inSeguirSinGuardar", idioma);
  if (antes) return;
  seguir.id = SEGUIR;
  (seguir as HTMLButtonElement).type = "button";
  seguir.className = "ghost mini";
  seguir.style.display = "block";
  seguir.style.margin = "10px 0";
  seguir.addEventListener("click", () => {
    // El botón se va con lo que ofrecía: el foco pasa a la tecla, que pide entrar apenas sale la cuenta.
    btn.focus({ preventScroll: true });
    seguirSinGuardar(cuenta);
  });
  linea.after(seguir);
  // Es una salida nueva: quien usa un lector de pantalla se entera, aunque la línea ya estuviera.
  if (!salidaDicha) anunciar(linea.textContent ?? "");
  salidaDicha = true;
}

/**
 * El toque de la tecla: guarda el sorteo de antes de esa cuenta con el botón de su aviso, que queda a la vista. Sin un aviso que lo guarde,
 * dice qué pasa.
 */
function alTocar(ev: Event): void {
  const btn = ev.currentTarget as HTMLElement;
  if (!diceLoDeAntes(btn) || diceLoQueFalta(btn) || btn.classList.contains("red-accion") || !alArmarla()) return;
  ev.preventDefault();
  ev.stopImmediatePropagation();
  const guarda = botonQueGuarda();
  if (!guarda) {
    tocaronLaCuentaQueSalio();
    return;
  }
  guarda.scrollIntoView({ block: "center" });
  guarda.focus({ preventScroll: true });
  guarda.click();
}
