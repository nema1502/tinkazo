import { T, getLang, onLangChange } from "../i18n";
import { nombreDePersona } from "../participaciones";
import { modesVisible } from "../modos/bandera";
import { sinGrabar } from "../ensayo-modo";
import { network } from "../stellar/config";

/**
 * Quien ganó no vuelve a entrar sin querer (issue 624).
 *
 * En un evento de prueba, después del primer premio, el segundo sorteo se selló con la lista entera, con quien ya había
 * ganado adentro. Este módulo recuerda quiénes ganaron en los sorteos de esta pestaña (lo anota el resultado al cerrarse,
 * `showAgain` en `draw.ts`, y suma: el segundo premio no borra a quien ganó el primero) y, mientras la lista se arma, una
 * línea junto al cuadro dice si alguno de ellos está en la lista, con la acción para sacarlo. La línea sale antes del toque de
 * Sellar y nunca después: con la lista cerrada no se ve (docs/ux.md, principio 9). No frena el sello: puede ser a propósito.
 *
 * Lo anotado vive en `sessionStorage`, como el borrador: una recarga o el viaje a Google no lo pierden. Es de una red y de
 * una cuenta: quien ganó un ensayo en Prueba no se señala en Oficial, ni quien ganó con otra cuenta. De cada persona se sabe
 * en qué sorteos ganó: Devolver a la lista olvida solo lo de ese sello, y quien ganó uno de antes sigue anotado. Vence a las
 * doce horas de su último premio (`VENCE_MS`), o al cerrar la pestaña: la página suele quedar abierta de un evento al otro,
 * y un nombre igual en otro evento no es la misma persona. La demo, el ensayo y el stand no anotan a nadie.
 */

/** Donde queda lo anotado en esta pestaña, seguido de la red y la cuenta. */
const CLAVE = "tinkazo.ya-ganaron";

/** La cuenta con que se sortea ahora. La pone `draw.ts` (`cuentaParaYaGanaron`): sin ella, la de nadie. */
let cuentaDeAhora: () => string | null = () => null;

/** Cuánto vale lo anotado desde el último premio de esa persona: un evento largo entra entero, y el de otro día no. */
export const VENCE_MS = 12 * 60 * 60 * 1000;

/** De cada persona anotada: cómo se la dice, en qué sorteos ganó y cuándo ganó por última vez. */
interface Anotado {
  dicho: string;
  sellos: string[];
  cuando: number;
}

/** Lo anotado de la red y la cuenta de ahora: de cada persona, la clave con que se la busca en la lista y lo que se sabe. */
let recien: { clave: string; mapa: Map<string, Anotado> } | null = null;

/** Lo último que se pintó, para repintar con el idioma. */
let ultimo: { nombres: readonly string[]; cerrada: boolean } | null = null;

/** Quién da la cuenta de ahora. Lo anotado se vuelve a leer con la clave que corresponda. */
export function cuentaParaYaGanaron(cuenta: () => string | null): void {
  cuentaDeAhora = cuenta;
  recien = null;
}

/** La clave de lo anotado: la red (Prueba u Oficial) y la cuenta. */
function claveDeAhora(): string {
  return `${CLAVE}:${network.name}:${cuentaDeAhora() ?? ""}`;
}

/** Una fila guardada: la clave, cómo se la dice, sus sorteos y cuándo. Una de antes, sin sorteos ni hora, vale desde ahora. */
function leerFila(fila: unknown, ahora: number): [string, Anotado] | null {
  if (!Array.isArray(fila) || typeof fila[0] !== "string" || typeof fila[1] !== "string" || !fila[0]) return null;
  const sellos = Array.isArray(fila[2]) ? fila[2].filter((s): s is string => typeof s === "string") : [];
  const cuando = typeof fila[3] === "number" && Number.isFinite(fila[3]) ? fila[3] : ahora;
  return [fila[0], { dicho: fila[1], sellos, cuando }];
}

/** Lo anotado de la red y la cuenta de ahora, leído una vez por clave y sin lo vencido. Lo que no se puede leer no se repone. */
function anotados(): Map<string, Anotado> {
  const clave = claveDeAhora();
  const ahora = Date.now();
  if (recien?.clave !== clave) {
    const mapa = new Map<string, Anotado>();
    try {
      const guardado: unknown = JSON.parse(sessionStorage.getItem(clave) ?? "[]");
      if (Array.isArray(guardado)) {
        for (const fila of guardado) {
          const leida = leerFila(fila, ahora);
          if (leida) mapa.set(leida[0], leida[1]);
        }
      }
    } catch {
      /* sin almacenamiento o con algo dañado: se empieza sin nadie anotado */
    }
    recien = { clave, mapa };
  }
  const mapa = recien.mapa;
  let vencio = false;
  for (const [k, a] of mapa) {
    if (ahora - a.cuando <= VENCE_MS) continue;
    mapa.delete(k);
    vencio = true;
  }
  if (vencio) guardar();
  return mapa;
}

/** Escribe lo anotado en esta pestaña, bajo su red y su cuenta. */
function guardar(): void {
  if (!recien) return;
  try {
    const filas = [...recien.mapa].map(([k, a]) => [k, a.dicho, a.sellos, a.cuando]);
    if (filas.length) sessionStorage.setItem(recien.clave, JSON.stringify(filas));
    else sessionStorage.removeItem(recien.clave);
  } catch {
    /* sin almacenamiento, vale mientras la página siga abierta */
  }
}

/**
 * Cómo se busca a la persona de un renglón, como se sella: lo que va antes de la primera coma, recortado (protocolo §1).
 * Con los modos a la vista, sin la marca de sus participaciones (Ana (2/3) es Ana). Sin ellos, la línea entera, como sale
 * en el sorteo (`sinLasPersonasQueSalieron` saca solo el renglón que salió). Se decide una vez por recorrido, no por nombre.
 */
function buscador(): (renglon: string) => string {
  const porPersona = modesVisible();
  return (renglon) => {
    const base = (renglon.split(",")[0] ?? "").trim();
    return porPersona ? nombreDePersona(base) : base;
  };
}

/**
 * Suma a quienes ganaron en el sorteo que acaba de terminar, cada uno con su nombre en la lista y cómo se lo dice. `sello`
 * dice qué sorteo fue (`selloDeAhora`, draw.ts): anotar dos veces el mismo no suma nada. La demo, el ensayo y el stand no
 * anotan a nadie: ahí quien salió no ganó nada.
 */
export function anotarQuienesGanaron(ganaron: ReadonlyArray<readonly [nombre: string, dicho: string]>, sello = ""): void {
  if (sinGrabar() || !ganaron.length) return;
  const mapa = anotados();
  const clave = buscador();
  const ahora = Date.now();
  let cambio = false;
  for (const [nombre, dicho] of ganaron) {
    const k = clave(nombre);
    if (!k) continue;
    const antes = mapa.get(k);
    const sellos = antes?.sellos ?? [];
    if (antes?.dicho === dicho && (!sello || sellos.includes(sello))) continue;
    mapa.set(k, { dicho, sellos: sello && !sellos.includes(sello) ? [...sellos, sello] : sellos, cuando: ahora });
    cambio = true;
  }
  if (cambio) guardar();
}

/**
 * Ya no hay a quién señalar. Con nombres, solo a esas personas: quien organiza las devolvió a la lista a propósito, o el
 * resultado no valió. Con `sello`, solo lo que ganaron en ese sorteo: quien ganó también otro sigue anotado. Sin nombres,
 * a nadie de esta red y esta cuenta.
 */
export function olvidarQuienesGanaron(nombres?: readonly string[], sello?: string): void {
  const mapa = anotados();
  if (!mapa.size) return;
  const clave = buscador();
  if (!nombres) mapa.clear();
  for (const n of nombres ?? []) {
    const k = clave(n);
    const anotado = mapa.get(k);
    if (!anotado) continue;
    const quedan = sello === undefined ? [] : anotado.sellos.filter((s) => s !== sello);
    if (quedan.length) mapa.set(k, { ...anotado, sellos: quedan });
    else mapa.delete(k);
  }
  guardar();
}

/** Quiénes de la lista ya ganaron en esta pestaña, como se los dice, sin repetidos y en el orden de la lista. */
export function ganaronYEstan(nombres: readonly string[]): string[] {
  const mapa = anotados();
  // Sin nadie anotado no se recorre la lista: con 2000 nombres, cada tecla lo pagaría.
  if (!mapa.size) return [];
  const clave = buscador();
  const vistos = new Set<string>();
  const estan: string[] = [];
  for (const n of nombres) {
    const k = clave(n);
    const dicho = mapa.get(k)?.dicho;
    if (dicho === undefined || vistos.has(k)) continue;
    vistos.add(k);
    estan.push(dicho);
  }
  return estan;
}

/** El texto del cuadro sin los renglones de quienes ya ganaron. Los demás renglones quedan tal cual. */
export function sinQuienesGanaron(texto: string): string {
  const mapa = anotados();
  if (!mapa.size) return texto;
  const clave = buscador();
  return texto
    .split(/\r?\n/)
    .filter((renglon) => !mapa.has(clave(renglon)))
    .join("\n");
}

/** Pone o quita la línea en la descripción de Sellar, sin tocar lo demás que la describe (`sellar-resumen`). */
function describirSellar(con: boolean): void {
  const tecla = document.getElementById("btn-freeze");
  if (!tecla) return;
  const ids = (tecla.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((id) => id && id !== "ya-ganaron-texto");
  if (con) ids.push("ya-ganaron-texto");
  if (ids.length) tecla.setAttribute("aria-describedby", ids.join(" "));
  else tecla.removeAttribute("aria-describedby");
}

/**
 * La línea de junto al cuadro. La pinta `renderNames` (participants.ts) cada vez que cambia la lista. `callada`: la lista
 * se está sellando o ya se selló, es una ronda de stand, un orden de turnos, un Amigo secreto o una lista de campaña, y
 * entonces no se ve. Mientras se ve, también la oye quien llega a Sellar con el lector de pantalla.
 *
 * `soloQuitar`: se está tecleando. La línea no aparece ni cambia a mitad de un nombre (no mueve lo de abajo ni la lee el
 * lector de pantalla un tecleo antes de irse): solo se va si ya no vale. Aparece al dejar de teclear, como los otros avisos.
 */
export function pintarYaGanaron(nombres: readonly string[], callada: boolean, soloQuitar = false): void {
  ultimo = { nombres, cerrada: callada };
  const caja = document.getElementById("ya-ganaron");
  const texto = document.getElementById("ya-ganaron-texto");
  if (!caja || !texto) return;
  const L = T[getLang()];
  const estan = callada ? [] : ganaronYEstan(nombres);
  let dice = estan.length ? L.yaGanaronEnLista(estan) : "";
  const aLaVista = caja.style.display === "none" ? "" : (texto.textContent ?? "");
  if (soloQuitar && dice !== aLaVista) dice = "";
  if (texto.textContent !== dice) texto.textContent = dice;
  caja.style.display = dice ? "" : "none";
  describirSellar(!!dice);
  // Sacar de la lista dice a quiénes saca, empezando con lo que se lee en el botón.
  const sacar = document.getElementById("ya-ganaron-sacar");
  if (sacar) {
    if (dice) sacar.setAttribute("aria-label", L.sacarA(estan));
    else sacar.removeAttribute("aria-label");
  }
  // Lo que se dijo al sacar a alguien ya no vale cuando la línea vuelve o la lista se cierra.
  const dicho = document.getElementById("ya-ganaron-dicho");
  if (dicho && (dice || callada) && dicho.textContent) dicho.textContent = "";
}

/**
 * Al tocar Sacar de la lista: el lector de pantalla oye a quiénes se sacó, porque el foco salta. `porQue`: si Sellar quedó
 * apagado, lo que dice por qué no se puede sellar, para que se sepa cómo seguir.
 */
export function anunciarQueSalieron(dichos: readonly string[], porQue = ""): void {
  const dicho = document.getElementById("ya-ganaron-dicho");
  if (!dicho) return;
  const salieron = dichos.length ? T[getLang()].yaGanaronSalieron([...dichos]) : "";
  dicho.textContent = [salieron, porQue.trim()].filter(Boolean).join(" ");
}

onLangChange(() => {
  if (ultimo) pintarYaGanaron(ultimo.nombres, ultimo.cerrada);
});
