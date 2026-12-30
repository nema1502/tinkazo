import { bytesToHex, roundTime } from "../protocol/quicknet";
import { listHash } from "../protocol/canonical";
import { horaDeLaRonda } from "../reloj-de-la-ronda";
import { app } from "../state";
import { ARCHIVOS_DE_LISTA, textoDelArchivo } from "./archivo-de-lista";
import { abrirDialogo, botonPrincipal, type Dialogo } from "./dialogo";
import { quedanSinMostrar } from "./draw";
import type { Entry } from "./history";
import { premioSellado } from "./juego-por-premio";
import { comoSeSello } from "./lugares-de-meta";
import { ordenDeMuestra } from "./orden-de-premios";
import { parseNames } from "./participants";
import { buscarLaSellada } from "./rebuild";
import { pudoIrDeAUno } from "./sorteo-empezado";
import { tx } from "./sorteo-empezado-textos";
import { preguntarSiLoVieron, preguntarSiVieronEstos } from "./ya-lo-vieron";

/**
 * Seguir acá un sorteo que se empezó en otro aparato con la misma cuenta (#744): se acabó la batería de la compu y se sigue desde el
 * celular. Los nombres no se publican nunca, así que se trae la misma lista por donde siempre se trae la gente: pegada, de un archivo o de
 * Luma. Se compara en este aparato con la que se selló (`buscarLaSellada`, que prueba las formas en que ese archivo pudo quedar sellado) y nada
 * sale de acá. Este aparato no sabe qué premios vio la sala: con varios se dice cuál sigue, en un toque.
 */

const esLaMisma = (fila: Entry, names: readonly string[]): boolean => names.length === fila.count && bytesToHex(listHash([...names])) === fila.listHash;

/** La última que se comparó y era: si no se pudo seguir (sin internet), al volver a tocar no se pide otra vez. */
let traida: readonly string[] = [];

/** `seguir`: con la lista y cuántos premios ya se vieron. `ocupada`: en la pantalla hay otro sorteo sin terminar. */
export function seguirDesdeAca(fila: Entry, seguir: (names: string[], vistos: number) => void, ocupada: () => void): void {
  if ((app.frozen && !app.drawn) || quedanSinMostrar()) return ocupada();
  const enLaPagina = app.frozen ? [] : parseNames(), names = [fila.names ?? [], traida, enLaPagina].find((l) => esLaMisma(fila, l));
  if (names && !hayQueElegir(fila)) return seguir([...names], 0);
  const dlg = abrirDialogo({ titulo: tx("seguirAca"), onCerrar: () => (cerrada = true) });
  let cerrada = false;
  const tener = (l: string[]): void => {
    traida = l;
    if (hayQueElegir(fila)) return elegirCualSigue(dlg, fila, (vistos) => seguir(l, vistos));
    dlg.cerrar();
    seguir(l, 0);
  };
  if (names) tener([...names]);
  else pedirLaLista(dlg, fila, tener, () => cerrada);
}

/** Con varios premios de a uno y el número ya nacido, la sala pudo haber visto alguno. */
const hayQueElegir = (fila: Entry): boolean => pudoIrDeAUno(fila) && roundTime(fila.round) <= horaDeLaRonda();

function pedirLaLista(dlg: Dialogo, fila: Entry, tener: (names: string[]) => void, cerrada: () => boolean): void {
  const linea = document.createElement("p"), dice = document.createElement("p"), pista = document.createElement("p"), cuadro = document.createElement("textarea"), elegir = document.createElement("button"), archivo = document.createElement("input");
  linea.textContent = tx("traer", { n: fila.count });
  cuadro.className = "rearmar-ta";
  cuadro.rows = 6;
  cuadro.spellcheck = false;
  cuadro.setAttribute("aria-label", tx("cuadro"));
  cuadro.hidden = true;
  elegir.type = "button";
  elegir.className = "mini rearmar-archivo";
  elegir.dataset.ico = "archivo";
  elegir.textContent = tx("archivo");
  archivo.type = "file";
  archivo.accept = ARCHIVOS_DE_LISTA;
  archivo.hidden = true;
  dice.className = "note seguir-motivo";
  dice.setAttribute("role", "alert");
  // Con la gente anotada desde su celular lo sellado no son nombres, y la fila no dice si fue así: se avisa antes de que la busque.
  pista.className = "note";
  pista.textContent = tx("deInscripcion");
  const principal = botonPrincipal(tx("pegar"));
  dlg.cuerpo.append(linea, pista, cuadro, elegir, archivo, dice);
  dlg.pie.append(principal);

  let comparando = false;
  const comparar = async (texto: string, deArchivo: boolean): Promise<void> => {
    if (comparando || !texto.trim()) return;
    comparando = true;
    dice.textContent = "";
    try {
      const r = await buscarLaSellada(fila, texto, deArchivo, () => (dice.textContent = tx("buscando")), cerrada);
      if (cerrada()) return;
      if (r.ok) return tener(r.names);
      dice.textContent = r.motivo === "cantidad" ? tx("noEsCuantos", { m: fila.count, n: r.cuantos }) : tx("noEs");
    } catch (e) {
      console.warn("[tinkazo] la lista no se pudo comparar", e);
      dice.textContent = tx("noSeLee");
    } finally {
      comparando = false;
    }
  };
  /** Sin permiso para leer lo copiado, se pega a mano en el cuadro. */
  const aMano = (): void => {
    cuadro.hidden = false;
    principal.textContent = tx("usar");
    cuadro.focus();
  };
  principal.addEventListener("click", () => {
    if (!cuadro.hidden) return void comparar(cuadro.value, false);
    if (!navigator.clipboard?.readText) return aMano();
    navigator.clipboard.readText().then((s) => (s.trim() ? comparar(s, false) : aMano()), aMano);
  });
  cuadro.addEventListener("paste", () => setTimeout(() => void comparar(cuadro.value, false)));
  elegir.addEventListener("click", () => archivo.click());
  archivo.addEventListener("change", () => {
    const f = archivo.files?.[0];
    if (!f) return;
    void f.arrayBuffer().then((b) => textoDelArchivo(new Uint8Array(b))).catch(() => null).then((texto) => {
      // Se puede volver a elegir el mismo, ya corregido.
      archivo.value = "";
      if (texto === null) dice.textContent = tx("noSeLee");
      else return comparar(texto, true);
    });
  });
  principal.focus();
}

/**
 * Los premios en el orden en que salen: el que se toca es el que sigue, y los de antes ya se vieron. Eso no se deshace y puede ser un toque
 * sin querer, así que se pregunta antes, con volver a elegir como lo principal. Ya salieron todos no es un premio: va aparte, en el pie.
 */
function elegirCualSigue(dlg: Dialogo, fila: Entry, seguir: (vistos: number) => void): void {
  const titulo = dlg.card.querySelector(".dlg-h");
  if (titulo) titulo.textContent = tx("cual");
  dlg.cuerpo.replaceChildren();
  dlg.pie.replaceChildren();
  const caja = document.createElement("div");
  caja.className = "seguir-cual";
  const otraVez = (): void => elegirCualSigue(abrirDialogo({ titulo: tx("cual") }), fila, seguir), nombres: string[] = [];
  const opcion = (dice: string, vistos: number): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "mini";
    b.dataset.vistos = String(vistos);
    b.textContent = dice;
    b.addEventListener("click", () => {
      dlg.cerrar();
      if (vistos === 0) seguir(0);
      else if (vistos === fila.numWinners) preguntarSiLoVieron(vistos, () => seguir(vistos), otraVez);
      else preguntarSiVieronEstos(nombres.slice(0, vistos), nombres[vistos] ?? "", () => seguir(vistos), otraVez);
    });
    return b;
  };
  // El número es el del premio, como en toda la herramienta: el mayor es el 1 y sale al final. La fila que trajo la cadena dice los premios
  // como se sellaron, como su tarjeta.
  const comoVan = <R>(hacer: () => R): R => (fila.fromChain ? comoSeSello(hacer) : hacer());
  comoVan(() => ordenDeMuestra(fila.numWinners, fila.prize).forEach((lugar) => {
    const premio = premioSellado(fila.prize, lugar);
    nombres.push(premio ? `${lugar + 1}. ${premio}` : tx("premioN", { n: lugar + 1 }));
  }));
  caja.append(...nombres.map(opcion));
  const todos = opcion(tx("todos"), fila.numWinners);
  todos.className = "ghost";
  dlg.cuerpo.append(caja);
  dlg.pie.append(todos);
  caja.querySelector("button")?.focus();
}
