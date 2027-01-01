import { conLargo } from "../../dom";
import { getLang } from "../../i18n";
import type { Clave } from "../../personajes/clave";
import { copiaDelRetrato, retratoNitido } from "../../personajes/retrato";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { fondoConSuFoto } from "../../games/mundo/imagenes";
import type { Game } from "../../state";
import { acomodar } from "../mundo/acomodar";
import { animar, azar, dibujar, nodo, quieto, REBOTE } from "../mundo/piezas";
import { vanLosMunecos } from "./muneco";
import { ponerNoEsta, type NoEsta } from "./no-esta-en-la-tabla";
import { ts } from "./textos";

/**
 * La foto de la noche (#773): todos los que ganaron arriba del escenario, cada quien con su premio en alto y su nombre en el frente
 * de su bloque. El premio mayor va en el medio y más arriba, el mundo del juego atrás y el resto de la gente adelante, a oscuras.
 * Suben de a uno, a cada quien le cae su premio, dispara la cámara y se quedan bailando.
 *
 * Con más gente de la que entra arriba de bloques, la misma escena lleva una lista que se recorre. En un orden de turnos van en fila
 * y con su número, sin premio y sin el amarillo, que es de quien gana. El orden de la lista en la página es el de los premios: es el
 * que oye el lector. Dónde se para cada quien es solo cómo se ve.
 */
export interface Ganador {
  readonly nombre: string;
  readonly clave: Clave | null;
  readonly premio: string;
  /** Su lugar, contando desde cero. */
  readonly lugar: number;
  /** A quién reemplaza. */
  readonly enLugarDe?: string | undefined;
  /** Su puesto en la lista de este show. */
  readonly persona?: number;
}

/** El número que separa a dos que se llaman igual no queda solo en otro renglón: va con su última palabra. */
export function conSuNumero(nombre: string): (string | HTMLElement)[] {
  const partes = nombre.split(" ");
  if (partes.length < 3 || !/^\(?\d+\)?$/.test(partes[partes.length - 1] as string)) return [nombre];
  return [`${partes.slice(0, -2).join(" ")} `, nodo("i", "sg-junto", partes.slice(-2).join(" "))];
}

/**
 * Lo que mide de verdad una palabra, contado en letras como las que entran con `--largo`: la hoja da 145 partes del ancho para repartir entre las letras, y las mayúsculas
 * anchas de MOSQUERA piden más. Cero si acá no se puede medir.
 */
function letrasQueOcupa(lapiz: CanvasRenderingContext2D | null, palabra: string): number {
  if (!lapiz) return 0;
  lapiz.font = `900 100px ${getComputedStyle(document.body).getPropertyValue("--sg-letra") || "system-ui, sans-serif"}`;
  // Las letras van apenas más juntas (`letter-spacing` en show.css).
  return 1.455 * (lapiz.measureText(palabra).width / 100 - 0.015 * palabra.length);
}

/** Hasta cuántos van arriba de su bloque. Con más, la lista. */
const TOPE_DE_BLOQUES = 24;
/** Lo más angosta que es la pregunta de No está cuando sale arriba de un nombre: con menos, sus dos botones van en dos renglones y tapa más. En una pantalla que no llega, lo que hay (`show.css`). */
export const dePregunta = (): number => Math.min(320, innerWidth - 28);
/** Lo mínimo para que un nombre se lea y una cara se reconozca, en px. */
const ANCHO_MINIMO = 96, FIGURA_MINIMA = 76;

/** `enElMundo`: el podio está en 3D y acá va solo la lista, sin bloques (`podio.ts`). También la del celular (`juntos/mundo/gano.ts`). */
export function tablaDeGanadores(ganadores: readonly Ganador[], op: { turnos?: boolean; noEsta?: NoEsta; enElMundo?: boolean } = {}): HTMLOListElement {
  const enBloques = !op.turnos && !op.enElMundo && ganadores.length <= TOPE_DE_BLOQUES, lista = nodo("ol", `sg-tabla${op.turnos ? " sg-turnos" : enBloques ? " sg-bloques" : ""}`);
  // El orden importa: el lector dice el número de cada renglón.
  lista.setAttribute("role", "list");
  // Todos con su muñeco. Si a alguien le falta, el lugar de cada quien lo ocupa su premio hasta que llegan (`munecosEnLaTabla`).
  const munecos = vanLosMunecos(ganadores.map((g) => g.clave)), lapiz = document.createElement("canvas").getContext("2d");
  for (const [i, g] of ganadores.entries()) {
    const li = nodo("li"), figura = nodo("span", "sg-quien"), dice = nodo("div", "sg-dice");
    li.style.setProperty("--i", String(Math.min(i, 24)));
    li.style.setProperty("--d", `${(-azar() * 1.1).toFixed(2)}s`);
    // De qué lugar es este renglón: con quienes ganaron antes en la lista, no es su posición.
    li.dataset.k = String(g.lugar);
    // El 1 viene primero: es el mayor.
    if (!i) li.dataset.mayor = "";
    const muneco = munecos ? copiaDelRetrato(g.clave, retratoNitido(g.clave)) : null;
    if (muneco) figura.append(muneco);
    else figura.classList.add("sg-vacio");
    if (op.turnos) {
      const n = nodo("span", "sg-n", String(g.lugar + 1));
      n.setAttribute("aria-hidden", "true");
      li.append(n, figura);
      dice.append(nodo("span", "sr-only", ts("turno", { n: g.lugar + 1 })));
    } else {
      li.append(figura);
      // Sin un premio con nombre, un bloque vacío lleva un regalo, que se va cuando llega su muñeco.
      if (g.premio || (enBloques && !muneco)) {
        const cosa = nodo("span", `sg-cosa${g.premio ? "" : " sg-regalo"}`);
        dibujar(cosa, premioSvg(g.premio ? cualPremio(g.premio, getLang()) : "sorpresa"));
        (enBloques ? figura : li).append(cosa);
      }
    }
    // La clase de siempre: con ella los controles y la sala leen quiénes salieron.
    const suyo = nodo("b", "pantalla-nombre");
    suyo.append(...conSuNumero(g.nombre));
    dice.append(conLargo(suyo));
    // Lo que no se parte cuenta entero.
    const junto = suyo.querySelector(".sg-junto")?.textContent?.length ?? 0;
    if (junto > +suyo.style.getPropertyValue("--largo")) suyo.style.setProperty("--largo", String(junto));
    // Una palabra de letras anchas se partía con la letra que le toca a otra de su largo: esa cuenta lo que mide. Las demás quedan igual.
    const ocupa = Math.max(...[...suyo.childNodes].flatMap((x) => (x instanceof HTMLElement ? [x.textContent ?? ""] : (x.textContent ?? "").split(/\s/))).map((p) => letrasQueOcupa(lapiz, p)));
    if (ocupa > +suyo.style.getPropertyValue("--largo")) suyo.style.setProperty("--ocupa", ocupa.toFixed(2));
    if (g.premio && !op.turnos) dice.append(conLargo(nodo("span", "sg-premio", g.premio)));
    if (g.enLugarDe) dice.append(nodo("em", "", ts("enLugarDe", { nombre: g.enLugarDe })));
    li.append(dice);
    lista.append(li);
  }
  ponerNoEsta(lista, op.noEsta ?? null);
  // Tocar a alguien lo hace saltar, y con poco lugar muestra su No está.
  if (enBloques) lista.addEventListener("click", (e) => {
    const li = (e.target as Element).closest("li");
    if (!li || (e.target as Element).closest("button")) return;
    for (const x of lista.children) x.classList.toggle("sg-tocado", x === li && !x.classList.contains("sg-tocado"));
    void animar(li.querySelector(".sg-quien"), [{ transform: "none" }, { transform: "scale(1.08, .88)", offset: 0.2 }, { transform: "translateY(-14%) rotate(5deg)", offset: 0.55 }, { transform: "scale(1.06, .9)", offset: 0.85 }, { transform: "none" }], 520, { fill: "none" });
  });
  return lista;
}

/* --------------------------------------------------------------- el escenario */
const PAPELES = ["#ffd24d", "#fff6e9", "#ffd24d", "#ff5cb3", "#22cdbb", "#9b7bff", "#ff8b3d"];

/** Hasta cuántos del resto de la gente van adelante, y en un celular. */
export const ADELANTE = 60, ADELANTE_CHICO = 26;

/** Lo de atrás y lo de adelante: el mundo del juego, los rayos, las luces que barren, los papelitos y la gente a oscuras. A quien le falta su muñeco no se lo ve: devuelve con qué sumar a los que llegaron. */
export function vestirLaNoche(raiz: HTMLElement, op: { juego: Game; otros: readonly (Clave | null)[]; turnos: boolean; muneco: (clave: Clave | null, lado: number) => HTMLCanvasElement | null }): () => void {
  const atras = nodo("div", "sg-noche"), mundo = nodo("div", "sg-mundo"), chico = innerWidth < 700;
  atras.setAttribute("aria-hidden", "true");
  // La foto grande del juego y, si no llegó a bajar, la que ya trajo la tarjeta.
  mundo.style.backgroundImage = fondoConSuFoto(op.juego, true);
  atras.append(mundo);
  if (!op.turnos) atras.append(nodo("div", "sg-rayos"), nodo("div", "sg-halo"));
  atras.append(...["1", "2", "3"].map((n) => nodo("i", `sg-luz sg-luz-${n}`)));
  if (!quieto()) for (let i = 0; i < (chico ? 34 : 70); i++) {
    const p = nodo("i", "sg-papel"), mide = (): string => `${8 + Math.round(azar() * 9)}px`;
    p.style.cssText = `left:${(azar() * 100).toFixed(1)}%;width:${mide()};height:${mide()};background:${PAPELES[i % PAPELES.length]};--s:${(2.8 + azar() * 3).toFixed(2)}s;--r:${(2.1 + azar() * 3).toFixed(2)}s;--dx:${Math.round(azar() * 60 - 30)}px`;
    atras.append(p);
  }
  const gente = nodo("div", "sg-gente"), otros = op.otros.slice(0, chico ? ADELANTE_CHICO : ADELANTE);
  const lugar: ((llega: boolean) => void)[] = [];
  gente.setAttribute("aria-hidden", "true");
  const { celda, lugares } = acomodar(otros.length, innerWidth + 24, chico ? 74 : innerHeight * 0.13, 2.4);
  otros.forEach((clave, i) => {
    const l = lugares[i], f = nodo("i");
    if (!l) return;
    f.style.cssText = `left:${l.x - celda * 10}px;top:${l.y - celda * 18}px;width:${celda * 36}px;height:${celda * 36}px;--o:${(0.3 + (l.x / innerWidth) * 1.2).toFixed(2)}s`;
    // A oscuras: el dorado es de quien ganó.
    lugar.push((llega) => {
      const muneco = f.firstChild ? null : op.muneco(clave, celda * 21);
      if (!muneco) return;
      f.append(muneco);
      if (llega) void animar(muneco, [{ opacity: 0 }, { opacity: 1 }], 300);
    });
    gente.append(f);
  });
  for (const poner of lugar) poner(false);
  raiz.prepend(atras);
  raiz.append(gente);
  return () => lugar.forEach((poner) => poner(true));
}

/* ------------------------------------------------------- dónde va cada quien */
/** Cuántas filas dejan a cada quien lo más grande posible, y cuánto mide su figura. Con `angosto`, el ancho que piden sus palabras, si hace falta van en una fila más. */
export function filasDeLaFoto(n: number, W: number, H: number, letrero: number, angosto = 0): { filas: number; ancho: number; alto: number; figura: number } {
  let mejor = { filas: 1, ancho: 0, alto: H, figura: 0 };
  for (let filas = 1; filas <= 4; filas++) {
    if (filas > 1 && n < filas * 2) break;
    // Quien se lleva el premio mayor es un poco más grande, y su fila le hace lugar.
    const ancho = Math.min(W / (Math.ceil(n / filas) + 0.2), W < 700 ? 230 : 330), alto = H / filas, figura = Math.min(ancho * 1.42, (alto - letrero) / 1.12);
    if (figura > mejor.figura * 1.06 || (mejor.ancho < angosto && figura >= FIGURA_MINIMA)) mejor = { filas, ancho, alto, figura };
  }
  return mejor;
}

/** Del medio hacia afuera: la primera persona al medio, la segunda a la izquierda y la tercera a la derecha, como en el podio en 3D y en el video. */
export function delMedioHaciaAfuera<T>(todos: readonly T[]): T[] {
  const salen: T[] = [];
  todos.forEach((x, i) => (i % 2 ? salen.unshift(x) : salen.push(x)));
  return salen;
}

/**
 * La letra más chica que se lee desde lejos cuando ganan `cuantos`. Con siete o más, en la compu y en el proyector es más grande: con la
 * de siempre, desde el fondo de la sala no se leía quién ganó.
 */
export const pisoDeLaLista = (cuantos: number): number => (innerWidth < 700 ? 18 : Math.max(18, Math.round(innerHeight * (cuantos > 6 && innerWidth > innerHeight ? 0.036 : 0.026))));

/** Una palabra larga que no entra por muy poco va arriba de su bloque con la letra apenas más chica, hasta un 10 %, antes que perder el podio. */
const laQueEntra = (letra: number, maxima: number): number => (maxima < letra && Math.floor(maxima) >= letra * 0.9 ? Math.floor(maxima) : letra);

/** Acomoda la tabla en su lugar. Devuelve cuánto dura la entrada, si es la primera vez. */
export function acomodarLaTabla(lista: HTMLOListElement): void {
  const chico = innerWidth < 700, W = lista.clientWidth, H = lista.clientHeight, lis = [...lista.children] as HTMLElement[];
  const masAlto = (): number => Math.max(...lis.map((li) => (li.querySelector(".sg-dice") as HTMLElement).offsetHeight));
  const letra = (px: number): void => lista.style.setProperty("--l", `${px}px`);
  const piso = pisoDeLaLista(0), lejos = lista.classList.contains("sg-turnos") ? 0 : pisoDeLaLista(lis.length);
  lista.style.removeProperty("--sg-nombre");
  lista.classList.remove("sg-apretada", "sg-dos", "sg-hay-mas");
  if (lista.classList.contains("sg-bloques") && W > 0) {
    lista.classList.remove("sg-en-lista");
    // Se arma una vez con lo que ocuparía el letrero, se mide el de verdad y se acomoda con eso.
    // Desde el fondo de una sala se lee con 16 px, y en un celular, en la mano, con 12: cada letra pide .73 de eso.
    const largo = (de: string): number => Math.max(...([...lista.querySelectorAll(de)] as HTMLElement[]).map((x) => +x.style.getPropertyValue("--largo"))), pide = largo("b, .sg-premio") * (chico ? 8.8 : 11.7);
    // Si son muchos, en las filas que hagan falta para que la letra se lea desde el fondo, también la de un nombre largo, que sale del
    // ancho de su bloque (`145cqi` en show.css).
    const muchos = lejos > piso, conSuLetra = largo("b") / 1.45 + 0.6, tope = muchos ? laQueEntra(lejos, (filasDeLaFoto(lis.length, W, H, 90, Infinity).ancho * 0.94) / conSuLetra) : Math.min(30, innerHeight * 0.027), angosto = Math.max(pide, muchos ? tope / 0.17 : 0, muchos ? (tope * conSuLetra) / 0.94 : 0);
    let q = filasDeLaFoto(lis.length, W, H, 90, angosto);
    // En una pantalla parada cada quien tiene poco ancho: con la letra según el alto, los nombres se partían a la mitad.
    letra(chico ? 17 : Math.round(Math.max(18, Math.min(tope, q.ancho * 0.17))));
    lista.classList.toggle("sg-varias-filas", q.filas > 1 || chico);
    const mayor = lis.length > 1 && new Set(lis.map((li) => li.querySelector(".sg-premio")?.textContent ?? "")).size > 1 ? lis.find((li) => li.dataset.mayor !== undefined) : undefined;
    // El mayor va más grande si hay una sola fila: con varias tapaba lo que se llevó el de al lado.
    const crece = (): number => (q.filas > 1 ? 1 : 1.12);
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      for (const li of lis) {
        li.style.width = `${Math.floor(q.ancho * (li === mayor ? crece() : 0.94))}px`;
        li.style.setProperty("--alto", "auto");
      }
      q = filasDeLaFoto(lis.length, W, H, masAlto(), angosto);
    }
    const letrero = masAlto();
    // Si la palabra más larga no entra en su bloque ni con esa letra, la lista: un nombre partido se lee como otro.
    if (angosto < q.ancho && q.ancho >= ANCHO_MINIMO && q.figura >= FIGURA_MINIMA) {
      // El premio mayor, en la fila de atrás y al medio. Las filas de adelante llevan a los que sobran, y la de atrás uno si con eso es impar.
      const enOrden = mayor ? [mayor, ...lis.filter((li) => li !== mayor)] : lis, base = Math.floor(lis.length / q.filas), sobran = lis.length % q.filas, unoAtras = mayor && base % 2 === 0 && sobran ? 1 : 0;
      let desde = 0;
      for (let fila = 0; fila < q.filas; fila++) {
        const van = base + (fila < unoAtras || fila >= q.filas - sobran + unoAtras ? 1 : 0), puestos = delMedioHaciaAfuera(enOrden.slice(desde, desde + van)), medio = puestos.indexOf(enOrden[desde] as HTMLElement);
        desde += van;
        puestos.forEach((li, i) => {
          const esMayor = li === mayor, lejos = Math.abs(i - medio), sube = q.filas > 1 ? letrero + (esMayor ? 14 : 0) : Math.max(letrero, Math.min(H - q.figura * 1.14, H * (chico ? 0.36 : 0.3)) - lejos * H * 0.045);
          li.classList.toggle("sg-mayor", esMayor);
          const x = Math.round(W / 2 + (i - (van - 1) / 2) * q.ancho), mitad = Math.max(dePregunta(), q.ancho * (esMayor ? crece() : 0.94)) / 2;
          li.style.left = `${x}px`;
          // Quien está en la punta tiene poco lugar al costado: su pregunta se corre hacia adentro y entra entera.
          li.style.setProperty("--corre", `${Math.round(Math.max(0, mitad - x) || Math.min(0, W - mitad - x))}px`);
          li.style.bottom = `${Math.round((q.filas - 1 - fila) * q.alto)}px`;
          li.style.zIndex = String(2 + fila * 3 + (esMayor ? 1 : 0));
          li.style.setProperty("--alto", `${Math.round(sube)}px`);
          li.style.setProperty("--fg", `${Math.round(q.figura * (esMayor ? crece() : 1))}px`);
        });
      }
      return;
    }
    lista.classList.add("sg-en-lista");
    for (const li of lis) for (const p of ["left", "bottom", "width", "z-index", "--alto", "--fg", "--corre"]) li.style.removeProperty(p);
  }
  const sobra = (): boolean => lista.scrollHeight > lista.clientHeight + 1, entra = (px: number): boolean => (letra(px), !sobra());
  const suelta = letraDeLaTabla(Math.round(Math.min(innerHeight * 0.045, innerWidth * 0.055)), piso, entra);
  letra(suelta);
  // Con muchos, los renglones van más juntos antes que con una letra que desde el fondo no se lee.
  if (suelta < lejos) {
    lista.classList.add("sg-apretada");
    letra(letraDeLaTabla(lejos, suelta, entra));
  }
  // Diez nombres largos en un celular: renglones más bajos antes que esconder a alguien abajo.
  if (sobra()) lista.classList.add("sg-apretada");
  if (sobra()) letra(letraDeLaTabla(suelta, 16, entra));
  // En un celular chico, de a dos por renglón. Con el zoom al 200 % no: quedaba una letra por renglón.
  if (sobra() && innerWidth > 260 && (chico || innerHeight <= 520)) {
    const solos = lista.scrollHeight;
    lista.classList.add("sg-dos");
    // Con premios de nombre largo de a dos ocupan más: ahí van de a uno. Y si igual hay que correrla, también cuando un nombre pasa de tres renglones.
    lista.classList.toggle("sg-dos", lista.scrollHeight <= solos && !(sobra() && lis.some((li) => (li.querySelector("b") as HTMLElement).offsetHeight > 53)));
  }
  // Si ni así entra, se recorre: achicar la letra no sirvió de nada. Y se nota que hay más abajo.
  if (sobra()) {
    letra(piso);
    lista.classList.add("sg-hay-mas");
  }
  // En el celular crece solo el nombre, no la figura ni el premio. Si ya se recorre, no alargar la lista.
  const actual = parseFloat(lista.style.getPropertyValue("--l"));
  if (chico && lis.length > 6 && lejos && actual < 22) {
    const alto = Math.max(lista.clientHeight + 1, lista.scrollHeight);
    const nombre = (px: number): void => lista.style.setProperty("--sg-nombre", `${px}px`);
    const mayor = letraDeLaTabla(22, actual, (px) => (nombre(px), lista.scrollHeight <= alto));
    if (mayor > actual) nombre(mayor);
    else lista.style.removeProperty("--sg-nombre");
  }
}

/** Suben de a uno, del último premio al mayor, a cada quien le cae el suyo y al final dispara la cámara. */
export function subirAlEscenario(raiz: HTMLElement, lista: HTMLOListElement): void {
  const suben = lista.matches(".sg-bloques:not(.sg-en-lista)") && !quieto() ? ([...lista.children] as HTMLElement[]).reverse() : [];
  if (!suben.length) return;
  const cada = Math.min(210, 1500 / suben.length), W = lista.clientWidth || 1, H = innerHeight;
  let fin = 0;
  suben.forEach((li, i) => {
    const ultimo = i === suben.length - 1 && suben.length > 1, t = 200 + i * cada + (ultimo ? 380 : 0), lado = (parseFloat(li.style.left) - W / 2) / W;
    void animar(li.querySelector(".sg-dice"), [{ transform: "translateY(130%)" }, { transform: "translateY(-5%)", offset: 0.75 }, { transform: "none" }], 380, { delay: Math.max(0, t - 180) });
    void animar(li.querySelector(".sg-quien"), [{ transform: `translate(${lado * 260}px, ${H * 0.55}px) scale(.8)`, opacity: 0 }, { transform: `translate(${lado * 90}px, -${ultimo ? 80 : 44}px) scale(.95, 1.08)`, opacity: 1, offset: 0.6 }, { transform: "scale(1.1, .84)", opacity: 1, offset: 0.84 }, { transform: "none", opacity: 1 }], ultimo ? 680 : 520, { delay: t, easing: "ease-out" });
    void animar(li.querySelector(".sg-cosa"), [{ transform: `translateY(-${H * 0.75}px) rotate(-220deg)` }, { transform: "translateY(8%) scale(1.16, .8)", offset: 0.74 }, { transform: "translateY(-8%) scale(.95, 1.07)", offset: 0.88 }, { transform: "none" }], 480, { delay: t + (ultimo ? 560 : 420), easing: "cubic-bezier(.5,0,.7,1)" });
    fin = t + (ultimo ? 1040 : 900);
  });
  const disparo = nodo("div", "sg-disparo");
  raiz.append(disparo);
  void animar(disparo, [{ opacity: 0 }, { opacity: 0.9, offset: 0.12 }, { opacity: 0 }], 620, { delay: fin, fill: "none", easing: "ease-out" }).then(() => disparo.remove());
  void animar(lista, [{ transform: "scale(1.04)" }, { transform: "none" }], 420, { delay: fin, fill: "none", easing: REBOTE });
}

/**
 * La letra más grande con que la tabla entra entera en su lugar, entre `piso` y `tope`. `cabe` prueba una letra. Si ni con el piso
 * entra, la tabla se recorre con el dedo.
 */
export function letraDeLaTabla(tope: number, piso: number, cabe: (px: number) => boolean): number {
  if (cabe(tope)) return tope;
  let a = piso, b = tope;
  while (b - a > 1) {
    const m = Math.floor((a + b) / 2);
    if (cabe(m)) a = m;
    else b = m;
  }
  return a;
}
