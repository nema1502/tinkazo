import { getLang, t } from "../../i18n";
import { topeDeGanadores } from "../../stellar/config";
import { ganadoresPedidos, ponerGanadores } from "../ganadores";
import { crearMenuCentrado, renglonDeMenu } from "./menu-centrado";
import { leerRecientes, opciones, premiosDeLaReserva, premiosQueSalieron, primerLugarQueNoEntra, recortar, reponerLugares, sugeridos } from "../premios";

/**
 * Los premios de la herramienta por momentos (#626, tarea 5): ¿Qué se sortea? es un renglón por premio, en el orden en que
 * se sortean, y cada renglón es un ganador. Una sola tecla sella todos, hay una sola espera grande y después el show va
 * premio por premio (`deAUnoPorElSello` en `../draw.ts`), y cada ganador sale de la lista.
 *
 * Los renglones no guardan nada propio: **escriben en lo que ya existe**. La cantidad va al campo escondido `#nw`, el
 * primer premio al cuadro de siempre `#prize` y los demás a los campos de cada lugar (`#prize-lugares`), con
 * `reponerLugares`. Así el sello, el borrador, el resumen y el aviso de largo (`#prize-largo`) los leen como siempre, y
 * tres renglones sellan el mismo texto que Premios distintos con tres lugares. Si todos los renglones dicen lo mismo se
 * sella como el premio único de siempre, con tantos ganadores como renglones.
 *
 * El orden se cambia con Cambiar, un solo botón con palabra en cada renglón (Cambiar el premio 2, para el lector), que abre el
 * menú centrado con Subir, Bajar y Sacar, cada uno con su línea chica y apagado si no aplica (#626, parte 7). Anda con el dedo,
 * el mouse y el lector de pantalla del teléfono, y con el teclado Alt y las flechas de arriba y abajo sobre Cambiar mueven el
 * renglón sin abrir nada (el botón lo dice con `aria-keyshortcuts`). Las flechas solas hacen lo de siempre. Lo que frena (un
 * renglón vacío entre premios escritos, un premio que no entra en lo que se sella, más premios que personas o que lo que admite
 * la red) se dice antes del toque, debajo de Seguir (`frenoDeLasFilas`).
 *
 * Lo que decide qué se escribe vive arriba, sin página, para probarlo. Nada de esto decide quién gana.
 */

/** Lo que los renglones escriben en la página. */
export interface PlanDeLasFilas {
  /** Cuántos ganan: uno por renglón. Va a `#nw`. */
  ganadores: number;
  /** El premio del cuadro de siempre (`#prize`). */
  primero: string;
  /** Los premios del 2.º lugar en adelante (`#prize-lugares`). Vacíos cuando todos los renglones dicen lo mismo. */
  lugares: string[];
  /** Todos los renglones dicen lo mismo: se sella como un premio único. */
  iguales: boolean;
}

/** Un premio como se compara: sin espacios en las puntas ni repetidos adentro. */
const comparable = (s: string): string => s.trim().replace(/\s+/g, " ");

/** De los renglones a lo que se escribe en la página. Sin renglones es un premio sin escribir, como el cuadro vacío. */
export function planDeLasFilas(filas: readonly string[]): PlanDeLasFilas {
  const lista = filas.length > 0 ? filas : [""];
  const [primero = ""] = lista;
  const iguales = lista.every((f) => comparable(f) === comparable(primero));
  return {
    ganadores: lista.length,
    primero,
    lugares: lista.slice(1).map((f) => (iguales ? "" : f)),
    iguales,
  };
}

/**
 * Los renglones que corresponden a lo que ya está escrito en la página (un borrador, la demo, Volver): `cuantos` renglones.
 * Con los lugares del 2.º en adelante vacíos, todos se llevan el premio del cuadro de siempre, y así se muestra.
 */
export function filasDeLoEscrito(primero: string, resto: readonly string[], cuantos: number): string[] {
  const n = Math.max(1, Math.floor(Number.isFinite(cuantos) ? cuantos : 1));
  const otros = Array.from({ length: n - 1 }, (_, i) => resto[i] ?? "");
  if (otros.every((p) => p.trim() === "")) return Array.from({ length: n }, () => primero);
  return [primero, ...otros];
}

/** Cuántos renglones se pueden tener: uno por persona y nunca más que lo que admite la red. Al menos uno. */
export const topeDeFilas = (personas: number, red: number): number => Math.max(1, Math.min(personas, red));

/** Los renglones con uno cambiado de lugar. Fuera de la lista, quedan como estaban. */
export function moverFila<T>(filas: readonly T[], de: number, a: number): T[] {
  if (de === a || de < 0 || a < 0 || de >= filas.length || a >= filas.length) return [...filas];
  const out = [...filas];
  const [fila] = out.splice(de, 1);
  out.splice(a, 0, fila as T);
  return out;
}

/**
 * Los renglones (contando desde 0) que no entran en lo que se sella (160 bytes). Con premios distintos, el primero que
 * queda fuera. Con todos iguales es un solo texto: si no entra, no entra ninguno.
 */
export function filasQueNoEntran(filas: readonly string[], lang: "es" | "en"): number[] {
  const plan = planDeLasFilas(filas);
  const fuera = primerLugarQueNoEntra([plan.primero, ...plan.lugares], lang);
  if (fuera === null) return [];
  return plan.iguales ? filas.map((_, i) => i) : [fuera - 1];
}

/**
 * El primer renglón vacío (desde 0) cuando hay otros escritos, o `null`. Un renglón vacío entre premios escritos no se sella:
 * lo que se sella filtra los lugares vacíos, y la pantalla prometería algo distinto de lo que queda sellado. Si todos están
 * vacíos es el sorteo sin premio de siempre, con tantos ganadores como renglones, y vale.
 */
export function filaSinEscribir(filas: readonly string[]): number | null {
  if (filas.length < 2 || filas.every((f) => f.trim() === "")) return null;
  const i = filas.findIndex((f) => f.trim() === "");
  return i < 0 ? null : i;
}

/** Lo que frena en los premios: la clave del texto que lo dice y su número. */
export interface FrenoDeLasFilas {
  clave: "momFrenoPersonas" | "momFrenoRed" | "momFrenoLargo" | "momFrenoVacio";
  n: number;
}

/**
 * Lo que no deja seguir desde los premios, de lo más grave a lo menos: más renglones que personas o que lo que admite la red,
 * un premio que no entra en lo que se sella y un renglón vacío entre premios escritos. `null` si nada frena. Con menos de dos
 * personas no se llega a los premios: eso lo frena la lista.
 */
export function frenoDeLasFilas(filas: readonly string[], personas: number, red: number, lang: "es" | "en"): FrenoDeLasFilas | null {
  if (personas >= 2 && filas.length > topeDeFilas(personas, red)) return red < personas ? { clave: "momFrenoRed", n: red } : { clave: "momFrenoPersonas", n: personas };
  const [fuera] = filasQueNoEntran(filas, lang);
  if (fuera !== undefined) return { clave: "momFrenoLargo", n: fuera + 1 };
  const vacia = filaSinEscribir(filas);
  if (vacia !== null) return { clave: "momFrenoVacio", n: vacia + 1 };
  return null;
}

/* ---------------------------------------------------------------- pantalla */

/** Lo que el momento de los premios le pide a los renglones. */
export interface FilasDePremios {
  /**
   * Vuelve a leer los premios de la página (al llegar al momento, o si otro código los cambió). No escribe nada. Con las
   * personas de la lista, no arma más renglones que ellas: lo pedido de más queda donde estaba, como hace el contador.
   */
  cargar(personas?: number): void;
  /** Pinta los renglones y Otro premio según cuántas personas hay. */
  pintar(personas: number): void;
  /** Cuántos renglones hay. */
  cuantas(): number;
  /** Lo escrito en cada renglón, en orden: para el resumen de todo listo y para lo que dice Seguir. */
  textos(): string[];
  /** Lo que no deja seguir, ya escrito para la pantalla, o `null`. */
  freno(personas: number): string | null;
}

const campo = (id: string): HTMLInputElement | null => {
  const el = document.getElementById(id);
  return el instanceof HTMLInputElement ? el : null;
};

const llenar = (clave: string, datos: Record<string, string | number>): string =>
  Object.entries(datos).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), t(clave));

/** Lo que dice la página cuando no se pueden sumar más renglones: cuántas personas hay, o hasta dónde llega la red. */
function textoDelTope(personas: number): string {
  const red = topeDeGanadores();
  return red < personas ? llenar("momHastaPremios", { n: red }) : llenar("momHayPersonas", { n: personas });
}

/** El id de la línea que dice que un premio trae un dato de una persona (`../premio-publico.ts`), la de siempre y la del renglón. */
const lineaPublicaDeSiempre = (lugar: number): string => `prize-publico-${lugar}`;
const lineaPublicaDelRenglon = (lugar: number): string => `momento-premio-${lugar}-publico`;

/**
 * Arma los renglones dentro de la sección de los premios, antes de `antesDe` (el campo del premio de siempre), y esconde lo
 * que reemplazan: el cuadro de siempre con sus sugerencias y el contador de cuántos ganan. El aviso de largo y el de pagar
 * el premio quedan a la vista, debajo. Todo lo que cambia en piezas que ya existían queda anotado en `deshacer`.
 */
export function armarLasFilas(antesDe: HTMLElement, deshacer: Array<() => void>): FilasDePremios {
  let filas: string[] = [""];
  /** Los renglones mismos están escribiendo en la página: su aviso no los vuelve a leer. */
  let escribiendo = false;
  /** Cuántas personas hay en la lista, de la última vez que se pintó. */
  let personasAhora = 0;

  const lista = document.createElement("ol");
  lista.className = "momento-filas";
  lista.id = "momento-premios-filas";
  const ops = document.createElement("div");
  ops.className = "momento-filas-ops";
  const otro = document.createElement("button");
  otro.type = "button";
  otro.className = "ghost";
  otro.id = "momento-otro-premio";
  otro.dataset.ico = "mas";
  otro.dataset.i = "momOtroPremio";
  otro.textContent = t("momOtroPremio");
  const tope = document.createElement("p");
  tope.className = "note";
  tope.id = "momento-premios-tope";
  tope.setAttribute("role", "status");
  tope.hidden = true;
  ops.append(otro, tope);
  // Lo que se sacó, con Deshacer, debajo de los renglones: queda hasta el próximo cambio en los premios, sin reloj, así también
  // llega a leerlo quien usa lector de pantalla. La región está desde el principio, vacía, para que el lector la anuncie.
  const sacado = document.createElement("p");
  sacado.className = "note momento-sacado";
  sacado.id = "momento-premios-sacado";
  sacado.setAttribute("role", "status");
  const sacadoTexto = document.createElement("span");
  const deshacerSacar = document.createElement("button");
  deshacerSacar.type = "button";
  deshacerSacar.className = "ghost";
  deshacerSacar.id = "momento-premios-deshacer";
  deshacerSacar.dataset.i = "standDeshacer";
  deshacerSacar.textContent = t("standDeshacer");
  deshacerSacar.hidden = true;
  sacado.append(sacadoTexto, deshacerSacar);
  /** El renglón que se sacó y dónde estaba, mientras se pueda deshacer. */
  let ultimoSacado: { i: number; valor: string } | null = null;
  // Las sugerencias y los premios que ya se usaron, justo después del renglón vacío que tiene el foco (como el cuadro de siempre):
  // son lo que sigue con Tab, antes de Cambiar, así se alcanzan con el teclado.
  const sugeridas = document.createElement("div");
  sugeridas.className = "momento-sugeridos";
  sugeridas.id = "momento-premio-sugeridos";
  sugeridas.setAttribute("role", "group");
  sugeridas.hidden = true;
  // El menú de Cambiar: uno solo para todos los renglones, con Subir, Bajar y Sacar (`menu-centrado.ts`).
  /** El renglón (desde 0) cuyo Cambiar abrió el menú. */
  let filaDelMenu: number | null = null;
  const menu = crearMenuCentrado("momento-premio-menu", "momCambiar", () => {
    filaDelMenu = null;
  });
  const opSubir = renglonDeMenu("momento-premio-op-subir", "momSubir", "momSubirL");
  const opBajar = renglonDeMenu("momento-premio-op-bajar", "momBajar", "momBajarL");
  const opSacar = renglonDeMenu("momento-premio-op-sacar", "momSacar", "momSacarL");
  menu.ops.append(opSubir.boton, opBajar.boton, opSacar.boton);
  antesDe.before(lista, sacado, ops, menu.menu);

  // Lo que los renglones reemplazan: el cuadro de siempre con sus sugerencias y el contador. Siguen ahí, escondidos.
  const ocultos = [antesDe.querySelector<HTMLElement>(".premio-fila"), document.getElementById("prize-chips"), document.getElementById("ganadores-control")];
  for (const el of ocultos) {
    if (!el || el.hidden) continue;
    el.hidden = true;
    deshacer.push(() => {
      el.hidden = false;
    });
  }
  deshacer.push(() => {
    menu.cerrar();
    lista.remove();
    sacado.remove();
    ops.remove();
    menu.menu.remove();
  });

  const bloqueados = (): boolean => campo("nw")?.disabled === true || campo("prize")?.disabled === true;
  const entradas = (): HTMLInputElement[] => [...lista.querySelectorAll<HTMLInputElement>("input[data-fila]")];
  const cambiares = (): HTMLButtonElement[] => [...lista.querySelectorAll<HTMLButtonElement>("button.momento-fila-cambiar")];

  /** Escribe los renglones en la página: `#nw`, `#prize` y los campos de cada lugar, con los avisos de siempre. */
  function escribir(): void {
    const nw = campo("nw");
    const prize = campo("prize");
    if (!nw || !prize || bloqueados()) return;
    const plan = planDeLasFilas(filas);
    escribiendo = true;
    try {
      prize.value = recortar(plan.primero);
      if (ganadoresPedidos() !== plan.ganadores) {
        ponerGanadores(plan.ganadores);
        // Lo escuchan el contador (que acota a la red), los campos de cada lugar, el borrador, el resumen y los momentos.
        nw.dispatchEvent(new Event("change", { bubbles: true }));
      }
      reponerLugares(plan.lugares);
      // Como si se hubiera escrito en el cuadro: el borrador, el resumen y la barra de lo que sigue lo siguen.
      prize.dispatchEvent(new Event("input", { bubbles: true }));
      prize.dispatchEvent(new CustomEvent("tinkazo:premio"));
    } finally {
      escribiendo = false;
    }
    marcar();
  }

  /**
   * Lo que cada renglón le dice al lector de pantalla además de su nombre: si no entra en lo que se sella (queda marcado y
   * apunta a `#prize-largo`) y si trae un dato de una persona (apunta a su propia línea, copiada de la de siempre).
   */
  function marcar(): void {
    copiarAvisosPublicos();
    const fuera = new Set(filasQueNoEntran(filas, getLang()));
    entradas().forEach((input, i) => {
      if (fuera.has(i)) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
      const publica = document.getElementById(lineaPublicaDelRenglon(i + 1));
      const describe = [fuera.has(i) ? "prize-largo" : "", publica?.textContent ? publica.id : ""].filter(Boolean).join(" ");
      if (describe) input.setAttribute("aria-describedby", describe);
      else input.removeAttribute("aria-describedby");
    });
  }

  /**
   * La línea de que el premio lo ven todos (`../premio-publico.ts`) vive debajo del cuadro de siempre y de cada campo por lugar,
   * que los renglones esconden. Cada renglón lleva la suya, con el mismo texto: así se ve aunque el dato esté en el premio 2.
   */
  function copiarAvisosPublicos(): void {
    entradas().forEach((_, i) => {
      const linea = document.getElementById(lineaPublicaDelRenglon(i + 1));
      const texto = document.getElementById(lineaPublicaDeSiempre(i + 1))?.textContent ?? "";
      if (linea && linea.textContent !== texto) linea.textContent = texto;
    });
  }

  /** Los nombres de cada renglón, que dicen su lugar: cambian al mover, sacar, sumar o cambiar de idioma. */
  function rotular(): void {
    const total = filas.length;
    const apagado = bloqueados();
    entradas().forEach((input, i) => {
      input.setAttribute("aria-label", llenar("momPremioFila", { n: i + 1, total }));
      input.placeholder = t("momPremioPh");
    });
    // Con un solo renglón no hay nada que mover ni sacar: Cambiar no está. El nombre empieza con la palabra que se ve.
    for (const b of cambiares()) {
      b.textContent = t("momCambiar");
      b.setAttribute("aria-label", llenar("momCambiarPremioAria", { n: Number(b.dataset.fila) + 1 }));
      b.hidden = total < 2;
      b.disabled = apagado;
    }
    if (menu.abierto()) pintarMenu();
    // Lo que se sacó, en el idioma de ahora: Deshacer cambia con su clave, y la frase se vuelve a escribir.
    if (ultimoSacado !== null) escribirSacado(ultimoSacado);
  }

  /** El menú de Cambiar dice de qué renglón es, y apaga lo que no aplica: arriba de todo no se sube, abajo de todo no se baja. */
  function pintarMenu(): void {
    const i = filaDelMenu;
    if (i === null) return;
    const premio = comparable(filas[i] ?? "");
    delete menu.titulo.dataset.i;
    menu.titulo.textContent = premio ? llenar("momPremioMenuT", { n: i + 1, premio }) : llenar("momPremioMenuTN", { n: i + 1 });
    const apagado = bloqueados();
    opSubir.boton.disabled = apagado || i === 0;
    opBajar.boton.disabled = apagado || i >= filas.length - 1;
    opSacar.boton.disabled = apagado || filas.length < 2;
  }

  const botonDelRenglon = (clase: string, id: string, i: number, apagado: boolean): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `ghost ${clase}`;
    b.id = id;
    b.dataset.fila = String(i);
    b.disabled = apagado;
    return b;
  };

  /** Vuelve a armar los renglones desde `filas`. */
  function dibujar(): void {
    const apagado = bloqueados();
    lista.replaceChildren(
      ...filas.map((valor, i) => {
        const li = document.createElement("li");
        li.className = "momento-fila";
        // El número del lugar, a la vista. El lector de pantalla ya lo oye en el nombre del campo (Premio 1 de 3).
        const numero = document.createElement("span");
        numero.className = "momento-fila-n";
        numero.setAttribute("aria-hidden", "true");
        numero.textContent = String(i + 1);
        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 60;
        input.autocomplete = "off";
        input.id = `momento-premio-${i + 1}`;
        input.dataset.fila = String(i);
        // Enter lleva al renglón que sigue, como en la lista: el teclado del celular lo dice.
        input.setAttribute("enterkeyhint", "next");
        input.value = valor;
        input.disabled = apagado;
        // Cambiar, un solo botón con su palabra: abre el menú con Subir, Bajar y Sacar.
        const acciones = document.createElement("div");
        acciones.className = "momento-fila-acciones";
        const cambiar = botonDelRenglon("momento-fila-cambiar", `momento-premio-${i + 1}-cambiar`, i, apagado);
        cambiar.setAttribute("aria-haspopup", "dialog");
        cambiar.setAttribute("aria-expanded", "false");
        cambiar.setAttribute("aria-controls", "momento-premio-menu");
        cambiar.setAttribute("aria-keyshortcuts", "Alt+ArrowUp Alt+ArrowDown");
        acciones.append(cambiar);
        // La línea de que el premio lo ven todos: está desde el principio, vacía, para que el lector anuncie cuando cambia.
        const publica = document.createElement("p");
        publica.id = lineaPublicaDelRenglon(i + 1);
        publica.className = "note aviso-premio momento-fila-publico";
        publica.dataset.ico = "info";
        publica.setAttribute("role", "status");
        li.append(numero, input, acciones, publica);
        return li;
      }),
    );
    rotular();
    marcar();
  }

  /** Anuncia, una vez, dónde quedó el renglón movido. */
  function anunciar(i: number): void {
    const aviso = document.getElementById("sig-aviso");
    if (!aviso) return;
    const premio = comparable(filas[i] ?? "");
    const datos = { premio, n: i + 1, total: filas.length };
    aviso.textContent = premio ? llenar("momFilaMovida", datos) : llenar("momFilaMovidaSola", datos);
  }

  /**
   * Las flechas contra el borde no mueven nada: se dice que el renglón ya está arriba de todo o abajo de todo, así el teclado
   * sabe lo mismo que el menú, que apaga Subir y Bajar en las puntas.
   */
  function avisarElBorde(i: number, paso: -1 | 1): void {
    const aviso = document.getElementById("sig-aviso");
    if (!aviso) return;
    const premio = comparable(filas[i] ?? "");
    const clave = paso < 0 ? (premio ? "momFilaYaPrimera" : "momFilaYaPrimeraSola") : premio ? "momFilaYaUltima" : "momFilaYaUltimaSola";
    const texto = llenar(clave, { premio });
    if (aviso.textContent !== texto) {
      aviso.textContent = texto;
      return;
    }
    // La región no vuelve a decir un texto que no cambió: se vacía y se escribe otra vez un rato después, si nadie escribió otra
    // cosa mientras tanto.
    aviso.textContent = "";
    setTimeout(() => {
      if (aviso.textContent === "") aviso.textContent = texto;
    }, 100);
  }

  /** Mueve un renglón un lugar (`paso`: -1 sube, 1 baja), lo escribe y lo anuncia. El foco sigue al renglón, en su Cambiar. */
  function mover(de: number, paso: -1 | 1): void {
    const a = de + paso;
    if (!(de in filas) || bloqueados()) return;
    if (!(a in filas)) {
      avisarElBorde(de, paso);
      return;
    }
    filas = moverFila(filas, de, a);
    olvidarSacado();
    dibujar();
    escribir();
    document.getElementById(`momento-premio-${a + 1}-cambiar`)?.focus();
    anunciar(a);
  }

  /** Saca un renglón, sin ventana para confirmar: se dice qué se sacó y el foco va a Deshacer (en el celular no abre el teclado). */
  function sacar(i: number): void {
    if (!(i in filas) || filas.length < 2 || bloqueados()) return;
    const valor = filas[i] ?? "";
    filas = filas.filter((_, k) => k !== i);
    dibujar();
    escribir();
    pintarElTope(personasAhora);
    anotarSacado(i, valor);
  }

  // Cada renglón del menú cierra el menú (el foco vuelve a Cambiar) y después hace lo suyo, que lleva el foco a donde sigue.
  const conLaFila = (hacer: (i: number) => void) => (): void => {
    const i = filaDelMenu;
    menu.cerrar();
    if (i !== null) hacer(i);
  };
  opSubir.boton.addEventListener("click", conLaFila((i) => mover(i, -1)));
  opBajar.boton.addEventListener("click", conLaFila((i) => mover(i, 1)));
  opSacar.boton.addEventListener("click", conLaFila(sacar));

  /** Lo que se sacó deja de poder deshacerse: hubo otro cambio en los premios. */
  function olvidarSacado(): void {
    ultimoSacado = null;
    if (sacadoTexto.textContent !== "") sacadoTexto.textContent = "";
    deshacerSacar.hidden = true;
  }

  /** Dice qué se sacó, con Deshacer, y le pasa el foco: así en el celular no se abre el teclado. */
  function anotarSacado(i: number, valor: string): void {
    ultimoSacado = { i, valor };
    escribirSacado(ultimoSacado);
    deshacerSacar.hidden = false;
    deshacerSacar.focus();
  }

  /** La frase de lo que se sacó, en el idioma de ahora. */
  function escribirSacado(s: { i: number; valor: string }): void {
    const premio = comparable(s.valor);
    const texto = premio ? llenar("momSacado", { premio }) : llenar("momSacadoN", { n: s.i + 1 });
    if (sacadoTexto.textContent !== texto) sacadoTexto.textContent = texto;
  }

  deshacerSacar.addEventListener("click", () => {
    const s = ultimoSacado;
    if (!s || bloqueados()) return;
    // Si ya no entra otro renglón (cambió el tope desde que se sacó), no se suma: se dice por qué, como lo dice Agregar un premio.
    if (filas.length >= topeDeFilas(personasAhora, topeDeGanadores())) {
      const aviso = document.getElementById("sig-aviso");
      if (aviso) aviso.textContent = textoDelTope(personasAhora);
      return;
    }
    const lugar = Math.min(Math.max(0, s.i), filas.length);
    filas = [...filas.slice(0, lugar), s.valor, ...filas.slice(lugar)];
    olvidarSacado();
    dibujar();
    escribir();
    pintarElTope(personasAhora);
    entradas()[lugar]?.focus();
  });

  /** Las sugerencias del renglón vacío con el foco: los premios que se usaron antes, primero, y después los de siempre. */
  function sugerir(input: HTMLInputElement | null): void {
    if (input === null || input.value.trim() !== "" || input.disabled) {
      sugeridas.hidden = true;
      return;
    }
    const salieron = new Set(premiosQueSalieron().map((p) => comparable(p).toLocaleLowerCase()));
    // En una pantalla angosta, cinco como mucho, como las del cuadro de siempre: más filas empujaban Seguir fuera de la vista. Se
    // cortan acá y no con la hoja de estilos, así el teclado y el lector de pantalla alcanzan las mismas que se ven.
    const angosta = typeof matchMedia === "function" && matchMedia("(max-width: 899px)").matches;
    const todas = opciones(sugeridos(), leerRecientes());
    sugeridas.setAttribute("aria-label", t("momPremios"));
    sugeridas.replaceChildren(
      ...(angosta ? todas.slice(0, 5) : todas).map((o) => {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.premio = o.texto;
        const ya = salieron.has(comparable(o.texto).toLocaleLowerCase());
        if (o.reciente) b.classList.add("reciente");
        if (ya) b.classList.add("salio");
        const marcas = [o.reciente ? t("prizeRecent") : "", ya ? t("prizeUsed") : ""].filter(Boolean).join(", ");
        if (marcas) b.title = marcas;
        if (o.reciente) {
          const signo = document.createElement("span");
          signo.setAttribute("aria-hidden", "true");
          signo.textContent = "↺ ";
          b.append(signo);
        }
        b.append(o.texto);
        if (marcas) {
          const dice = document.createElement("span");
          dice.className = "sr-only";
          dice.textContent = ` (${marcas})`;
          b.append(dice);
        }
        return b;
      }),
    );
    if (input.nextElementSibling !== sugeridas) input.after(sugeridas);
    sugeridas.hidden = sugeridas.childElementCount === 0;
  }

  // Tocar una sugerencia no le saca el foco al renglón: si se lo sacara, se irían antes de recibir el toque.
  sugeridas.addEventListener("mousedown", (e) => e.preventDefault());
  // Lo mismo con cualquier otro botón del momento (Cambiar, Agregar un premio, Deshacer, Seguir) mientras las sugerencias se ven:
  // si el renglón perdiera el foco al apretar, se plegarían y el botón se correría debajo del dedo antes de soltar, y el toque no
  // llegaría. El clic hace lo suyo y lleva el foco a donde sigue. Sin sugerencias a la vista, apretar es como siempre.
  const alApretar = (e: MouseEvent): void => {
    if (sugeridas.hidden || e.button !== 0) return;
    const b = (e.target as Element | null)?.closest("button");
    if (b && !sugeridas.contains(b)) e.preventDefault();
  };
  const zona = antesDe.closest<HTMLElement>("section") ?? antesDe.parentElement;
  zona?.addEventListener("mousedown", alApretar);
  deshacer.push(() => zona?.removeEventListener("mousedown", alApretar));
  sugeridas.addEventListener("click", (e) => {
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>("button[data-premio]");
    const input = sugeridas.closest("li")?.querySelector<HTMLInputElement>("input[data-fila]");
    if (!b || !input || input.disabled) return;
    const i = Number(input.dataset.fila);
    if (!(i in filas)) return;
    input.value = recortar(b.dataset.premio ?? "");
    filas[i] = input.value;
    olvidarSacado();
    escribir();
    sugerir(null);
    // El foco queda en el renglón, nunca en un botón escondido.
    input.focus();
  });

  // En la fase de captura: el foco no sube, pero pasa por la lista antes de llegar al renglón.
  lista.addEventListener(
    "focus",
    (e) => {
      const input = e.target;
      if (input instanceof HTMLInputElement && input.dataset.fila !== undefined) sugerir(input);
    },
    true,
  );
  lista.addEventListener(
    "blur",
    (e) => {
      const destino = (e as FocusEvent).relatedTarget;
      if (!(destino instanceof Node) || !sugeridas.contains(destino)) sugerir(null);
    },
    true,
  );

  lista.addEventListener("input", (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || input.dataset.fila === undefined) return;
    const i = Number(input.dataset.fila);
    if (!(i in filas)) return;
    filas[i] = recortar(input.value);
    olvidarSacado();
    escribir();
    sugerir(input);
  });

  lista.addEventListener("click", (e) => {
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>("button.momento-fila-cambiar");
    if (!b || b.disabled || filas.length < 2) return;
    const i = Number(b.dataset.fila);
    if (!(i in filas)) return;
    filaDelMenu = i;
    pintarMenu();
    menu.abrir(b);
  });

  // Enter en un premio lleva al renglón que sigue y, en el último, a Agregar un premio. Un solo Enter nunca suma un renglón,
  // que sería un ganador de más: el segundo Enter, ya en Agregar un premio, es el que lo suma.
  lista.addEventListener("keydown", (e) => {
    const input = e.target;
    if (e.key !== "Enter" || !(input instanceof HTMLInputElement) || input.dataset.fila === undefined || e.isComposing) return;
    e.preventDefault();
    const i = Number(input.dataset.fila);
    const siguiente = entradas()[i + 1];
    if (siguiente) siguiente.focus();
    else if (!otro.disabled) otro.focus();
  });

  // Alt y las flechas de arriba y abajo sobre Cambiar mueven el renglón sin abrir el menú (`aria-keyshortcuts` lo dice). Las
  // flechas solas no se tocan: siguen moviendo la página, como en cualquier otro botón.
  lista.addEventListener("keydown", (e) => {
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>("button.momento-fila-cambiar");
    if (!b || bloqueados() || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const paso = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (paso === 0) return;
    e.preventDefault();
    mover(Number(b.dataset.fila), paso);
  });

  otro.addEventListener("click", () => {
    if (otro.disabled || bloqueados() || filas.length >= topeDeFilas(personasAhora, topeDeGanadores())) return;
    // Con todos los renglones iguales, el nuevo trae ese texto, ya marcado: cinco vales iguales son escribir Vale una vez. Con
    // premios distintos entra vacío, y lo que frena lo pide antes de Seguir: nunca un premio repetido sin mirar.
    const ultima = filas[filas.length - 1] ?? "";
    const iguales = filas.every((f) => comparable(f) === comparable(ultima));
    filas = [...filas, iguales ? ultima : ""];
    olvidarSacado();
    dibujar();
    escribir();
    pintarElTope(personasAhora);
    const nuevo = entradas()[filas.length - 1];
    nuevo?.focus();
    nuevo?.select();
  });

  // La demo, el borrador o el modo de turnos ponen otro premio por código (`ponerPremio`): los renglones lo siguen.
  const alPremio = (): void => {
    if (!escribiendo) cargar();
  };
  campo("prize")?.addEventListener("tinkazo:premio", alPremio);
  deshacer.push(() => campo("prize")?.removeEventListener("tinkazo:premio", alPremio));

  // La línea de que el premio lo ven todos se escribe un rato después de dejar de escribir (`mirarPremioPronto`): cada vez que
  // cambia una de las de siempre, el renglón copia la suya.
  const vigiaPublica = new MutationObserver(() => marcar());
  for (const raiz of [antesDe, document.getElementById("prize-lugares")]) {
    if (raiz) vigiaPublica.observe(raiz, { childList: true, subtree: true, characterData: true });
  }
  deshacer.push(() => vigiaPublica.disconnect());

  function pintarElTope(personas: number): void {
    const limite = topeDeFilas(personas, topeDeGanadores());
    // Con menos de dos personas no se llega a este momento: no hay nada que decir.
    const lleno = personas >= 2 && filas.length >= limite;
    otro.disabled = lleno || bloqueados();
    const texto = lleno ? textoDelTope(personas) : "";
    if (tope.textContent !== texto) tope.textContent = texto;
    tope.hidden = !lleno;
  }

  /** Lo escrito en la página es lo que escribieron los renglones de ahora: volver a leerlo no cambiaría nada. */
  function coincideConLaPagina(): boolean {
    const plan = planDeLasFilas(filas);
    const reserva = premiosDeLaReserva();
    return (
      recortar(plan.primero) === (campo("prize")?.value ?? "") &&
      plan.ganadores === ganadoresPedidos() &&
      plan.lugares.every((v, i) => recortar(v) === (reserva[i] ?? ""))
    );
  }

  function cargar(personas = personasAhora): void {
    // Los renglones se vuelven a leer: lo que se sacó antes ya no es de esta lista (otro sorteo, o menos personas).
    olvidarSacado();
    // Si la página dice lo mismo que los renglones de ahora, quedan tal cual: un renglón que se dejó vacío no se rellena solo
    // con el primero al volver.
    const pedidos = ganadoresPedidos();
    const cuantos = personas >= 2 ? Math.min(pedidos, topeDeFilas(personas, topeDeGanadores())) : pedidos;
    if (!(coincideConLaPagina() && filas.length <= cuantos)) {
      const prize = campo("prize");
      filas = filasDeLoEscrito(prize?.value ?? "", premiosDeLaReserva(), cuantos);
    }
    dibujar();
    pintarElTope(personas);
  }

  cargar();
  return {
    cargar,
    pintar(personas: number): void {
      personasAhora = personas;
      const apagado = bloqueados();
      for (const el of lista.querySelectorAll<HTMLInputElement | HTMLButtonElement>("input, button")) el.disabled = apagado;
      otro.textContent = t("momOtroPremio");
      rotular();
      marcar();
      pintarElTope(personas);
    },
    cuantas: () => filas.length,
    textos: () => [...filas],
    freno(personas: number): string | null {
      const f = frenoDeLasFilas(filas, personas, topeDeGanadores(), getLang());
      return f ? llenar(f.clave, { n: f.n }) : null;
    },
  };
}
