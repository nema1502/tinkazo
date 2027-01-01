import "./mundo.css";
import { getLang, t as frase } from "../../i18n";
import type { Clave } from "../../personajes/clave";
import { altoConBorde, grilla, medidas, nivelPara, type Gesto } from "../../personajes/figuras";
import { pintarFigura } from "../../personajes/lienzo";
import { retratoListo } from "../../personajes/retrato";
import { TONOS, TONOS_GANA } from "../../personajes/tonos";
import { esResultadoDeTurnos } from "../../modos/turnos";
import { descartar } from "../../otra-vez";
import { enStand } from "../../ensayo-modo";
import { clavesDeLasLineas } from "../../quien-es-quien";
import { showTranquilo } from "../../solo-mirar";
import { numeroDelPremio, type Game } from "../../state";
import { juegoBase } from "../ediciones";
import { cuantosSeNombran, envolver, nombresDelJuego } from "../nombres";
import { hashDe } from "../pixi/kit/azar";
import { rotuloDelPanel } from "../pixi/rotulo";
import { acomodar, cuantasEntran, encuadre, esBaja, pantallaDelMundo, ROTULO, rotulosDe, type Pantalla, type Rotulos } from "./acomodar";
import { alLlegarLaLlama, CAJA, CAJA_GANA, pedirImagen, pedirLlama, pintarEnLlama, sePinto } from "./en-llama";
import { imagenDelMundo } from "./imagenes";
import { seVen, seVenConDormidos, type ALaVista } from "./ronda";

/**
 * El mundo del juego sin WebGL: su imagen (sacada del mismo 3D) y las personas de la lista paradas adentro, con su personaje y
 * su nombre. No es otro juego: es el de siempre, contado con lo que este navegador puede dibujar. En la carrera cada quien va en su
 * llama (`en-llama.ts`), todas al trote: quien va adelante se adelanta, y quien sale se queda atrás.
 *
 * Todo es DOM y CSS. Solo se animan `transform` y `opacity`, y nada se crea en cada cuadro: `poner` se llama con lo que pasa
 * ahora y mueve lo que cambió. La capa va escondida para el lector de pantalla, que ya oye al relator.
 */
export interface LoQuePasa {
  siguen: readonly number[];
  adelante?: number | null;
  dudan?: readonly number[];
  sinContador?: boolean;
}

export interface Mundo {
  poner(p: LoQuePasa): void;
  /** La palabra que la sala grita junta, grande en la escena por un momento. */
  palabra(texto: string): void;
  coronar(): void;
  soltar(): void;
}

export interface OpcionesDelMundo {
  juego: string;
  nombres: readonly string[];
  ganadores: readonly number[];
  oscuro: boolean;
  semilla: number;
  /** En el juego donde quien sale no se va: el color que queda a sus pies (`Ronda.pinta`). */
  pinta?: (persona: number) => string;
  /** Quien sale se queda en su lugar, dormido (`Ronda.duermen`). */
  duermen?: boolean;
}

/** Cuántos nombres de un orden de turnos muestra el cartel. Los demás se cuentan, y la lista entera sale en el resultado. */
const TURNOS_EN_CARTEL = 5;

const nodo = <K extends keyof HTMLElementTagNameMap>(tag: K, clase: string, texto?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
};

/** El personaje de una persona en un lienzo propio de `lado` píxeles, con su muñeco si `munecos`. Se pinta a mano: no depende de que el navegador baje nada. */
function personaje(quien: Clave | null, lado: number, gana: boolean, oscuro: boolean, munecos: boolean, gesto?: Gesto): HTMLCanvasElement {
  const px = Math.max(20, Math.round(lado * Math.min(2, window.devicePixelRatio || 1)));
  const lienzo = nodo("canvas", "mundo-fig");
  lienzo.width = lienzo.height = px;
  const c = lienzo.getContext("2d");
  const r = c && munecos ? retratoListo(quien) : null;
  // La herramienta ya lo había hecho: el 3D anda en este aparato, y lo que no llegó fue el juego. En el podio deja el aire de los brazos.
  const mide = gana ? px * 0.8 : px, salio = c && r && sePinto(c, () => {
    c.imageSmoothingQuality = "high";
    c.drawImage(r, (px - mide) / 2, px - mide, mide, mide);
  });
  if (c && !salio) pintarFigura(c, grilla(quien, nivelPara(px, gesto), gesto), 0, 0, px, (gana ? TONOS_GANA : TONOS)[oscuro ? "oscuro" : "claro"]);
  return lienzo;
}

/** Lo mismo, montado en su llama, para la carrera. `persona` es su puesto en la lista: de ahí salen el pelaje y la manta. */
function enSuLlama(quien: Clave | null, persona: number, alto: number, gana: boolean, oscuro: boolean, munecos: boolean): HTMLCanvasElement {
  const caja = gana ? CAJA_GANA : CAJA, px = Math.max(24, Math.round(alto * Math.min(2, window.devicePixelRatio || 1)));
  const lienzo = nodo("canvas", "mundo-fig");
  lienzo.height = px;
  lienzo.width = Math.round((px * caja.w) / caja.h);
  const c = lienzo.getContext("2d");
  if (!c) return lienzo;
  const r = munecos ? retratoListo(quien) : null, gesto = gana ? "gana" : undefined, tonos = (gana ? TONOS_GANA : TONOS)[oscuro ? "oscuro" : "claro"];
  pintarEnLlama(c, px, persona, (x, y, lado) => {
    if (r && sePinto(c, () => c.drawImage(r, x, y, lado, lado))) return;
    // Con los brazos en alto el cuadrado crece, y el cuerpo mide lo mismo.
    const nivel = nivelPara(lado), mide = (lado * altoConBorde(nivel, gesto)) / altoConBorde(nivel);
    pintarFigura(c, grilla(quien, nivel, gesto), x - (mide - lado) / 2, y - (mide - lado), mide, tonos);
  }, caja);
  return lienzo;
}

export function crearMundo(donde: HTMLElement, o: OpcionesDelMundo): Mundo {
  const formas = nombresDelJuego(o.nombres);
  /** El mismo personaje que esta persona tiene en la lista y en el resultado. */
  const quienes = clavesDeLasLineas(o.nombres);
  /** Van todos con su muñeco, o todos con su figura: con unos sí y otros no, alguien se destaca antes de que nadie gane. */
  const munecos = quienes.some((k) => k !== null) && quienes.every((k) => k === null || Boolean(retratoListo(k)?.width));
  /** Solo la carrera de llamas: los demás juegos quedan como siempre. */
  const enLlamas = juegoBase(o.juego as Game) === "race";
  const capa = nodo("div", `mundo-show${o.oscuro ? "" : " mundo-dia"}${enLlamas ? " mundo-llamas" : ""}${showTranquilo() ? " mundo-tranquilo" : ""}`);
  capa.setAttribute("aria-hidden", "true");
  const fondo = nodo("img", "mundo-fondo");
  fondo.alt = "";
  // Si la imagen no llega, queda el cielo del CSS: la ronda se entiende igual. Y si llega más tarde, entra.
  for (const [que, seVe] of [["error", "hidden"], ["load", ""]] as const) fondo.addEventListener(que, () => (fondo.style.visibility = seVe));
  pedirImagen(imagenDelMundo(o.juego, o.oscuro), fondo);
  const piso = nodo("div", "mundo-piso"), gente = nodo("div", "mundo-gente"), cuenta = nodo("div", "mundo-cuenta");
  const quedan = nodo("span", ""), numero = nodo("b", "");
  cuenta.append(quedan, numero);
  /** En la carrera, la foto y las rayas del piso que pasan: la cámara las mueve juntas (`encuadre`). */
  const pista = enLlamas ? nodo("div", "mundo-pista") : null;
  pista?.append(fondo, nodo("i", "mundo-suelo"), nodo("i", "mundo-suelo mundo-cerca"));
  capa.append(pista ?? fondo, piso, gente, cuenta);
  donde.append(capa);

  const personas = new Map<number, { caja: HTMLDivElement; cuerpo: HTMLDivElement; nombre: HTMLElement; talla: string; seFue: number }>();
  const medidor = document.createElement("canvas").getContext("2d");
  let antes = "";
  let ultimo: LoQuePasa = { siguen: o.nombres.map((_, i) => i) };
  let coronado = false;
  /** A quiénes se ve, si no entran todos (`seVen`): se vuelve a elegir solo si cambia quiénes siguen o cuántos entran. */
  let elegidos: { siguen: readonly number[]; caben: number; ven: number[] } | null = null;
  const losQueSeVen = (siguen: readonly number[], caben: number): number[] => {
    if (elegidos?.siguen !== siguen || elegidos.caben !== caben) elegidos = { siguen, caben, ven: seVen(siguen, caben, o.semilla) };
    return elegidos.ven;
  };
  /** De quienes ya salieron, a quiénes se ve en los lugares que sobran. También se guarda: ordenar la lista entera en cada cuadro es caro justo donde no hay WebGL. */
  let salidos: { siguen: readonly number[]; sobran: number; ven: number[] } | null = null;
  const losQueQuedaron = (siguen: readonly number[], sobran: number): number[] => {
    if (!o.pinta || sobran <= 0) return [];
    if (salidos?.siguen !== siguen || salidos.sobran !== sobran) {
      const sigue = new Set(siguen), estaba = (i: number): boolean => personas.get(i)?.seFue === 0;
      const salieron = o.nombres.map((_, i) => i).filter((i) => !sigue.has(i)), yaSeVen = salieron.filter(estaba);
      // Primero quienes ya están a la vista, también quien acaba de salir: se queda y suma su color. Los lugares que falten, por `seVen`.
      const ven = yaSeVen.length < sobran ? [...yaSeVen, ...seVen(salieron.filter((i) => !estaba(i)), sobran - yaSeVen.length, o.semilla)] : seVen(yaSeVen, sobran, o.semilla);
      salidos = { siguen, sobran, ven };
    }
    return salidos.ven;
  };
  /** Lo mismo, donde quien sale se queda dormido: depende también de quiénes se veían. */
  let dormida: ({ siguen: readonly number[]; caben: number } & ALaVista) | null = null;
  const conLosDormidos = (siguen: readonly number[], caben: number): readonly number[] => {
    const igual = dormida !== null && dormida.caben === caben && (dormida.siguen === siguen || (dormida.siguen.length === siguen.length && siguen.every((i, k) => dormida?.siguen[k] === i)));
    if (!dormida || !igual) dormida = { siguen, caben, ...seVenConDormidos(o.nombres.length, siguen, caben, o.semilla, dormida) };
    return dormida.ven;
  };

  // La de esta capa y no la del estadio: en el celular de quien mira, abajo queda su nombre, y nadie corre detrás de él.
  const pantalla = (): Pantalla => pantallaDelMundo(capa.clientWidth || innerWidth, capa.clientHeight || innerHeight);

  const LETRA_MEDIDA = 20;
  /** El ancho de un texto con la letra de los nombres, en letras. */
  const enLetras = (s: string): number => {
    if (!medidor) return 0;
    medidor.font = `800 ${LETRA_MEDIDA}px system-ui, sans-serif`;
    return medidor.measureText(s).width / LETRA_MEDIDA;
  };
  /** Lo que piden los nombres de estas personas: con ninguno cortado y ninguno debajo de la fila de adelante. */
  const rotulos = (quienes: readonly number[]): Rotulos =>
    medidor ? rotulosDe(quienes.map((i) => formas[i] ?? ""), enLetras, (s, ancho) => envolver(s, ancho, enLetras)) : ROTULO;
  const deTodos = rotulos(o.nombres.map((_, i) => i));

  function crear(i: number): { caja: HTMLDivElement; cuerpo: HTMLDivElement; nombre: HTMLElement; talla: string; seFue: number } {
    const caja = nodo("div", "mundo-p mundo-entra"), cuerpo = nodo("div", "mundo-cuerpo"), nombre = nodo("b", "mundo-nombre");
    // Cada persona respira a su hora: sale de su puesto, no de quién es.
    const suyo = hashDe(o.semilla, i);
    if (enLlamas) {
      // Al trote, cada llama con su paso. Van en doceavos del trote, así las que hay se mueven todas en los mismos cuadros.
      caja.style.setProperty("--paso", `${(-Math.floor(12 * suyo) / 24).toFixed(3)}s`);
      caja.style.setProperty("--corrida", `${Math.round(10 * hashDe(o.semilla, 400 + i) - 5)}%`);
      caja.append(nodo("i", "mundo-polvo"));
    } else cuerpo.style.animationDelay = `${(-3 * suyo).toFixed(2)}s`;
    caja.append(nodo("i", "mundo-sombra"), cuerpo, nombre);
    gente.append(caja);
    const p = { caja, cuerpo, nombre, talla: "", seFue: 0 };
    personas.set(i, p);
    return p;
  }

  /** El nombre en los renglones que hagan falta. */
  function rotular(e: HTMLElement, texto: string, ancho: number, letra: number): void {
    e.style.fontSize = `${letra}px`;
    if (!medidor) {
      e.textContent = texto;
      return;
    }
    e.textContent = envolver(texto, ancho / letra - 0.7, enLetras).join("\n");
  }

  function poner(p: LoQuePasa): void {
    ultimo = p;
    if (coronado) return;
    const s = pantalla();
    const caben = cuantasEntran(s, deTodos), ven = o.duermen ? conLosDormidos(p.siguen, caben) : losQueSeVen(p.siguen, caben);
    // Donde quien sale se queda, los lugares que sobran son para ellos: la escena termina más llena de color, no más vacía.
    const quedaron = losQueQuedaron(p.siguen, caben - ven.length);
    const visibles = quedaron.length ? [...ven, ...quedaron].sort((a, b) => a - b) : ven;
    const llave = `${s.w}x${s.h}|${p.siguen.length}|${visibles.join(",")}|${p.adelante ?? ""}|${(p.dudan ?? []).join(",")}|${p.sinContador ? 1 : 0}`;
    if (llave === antes) return;
    antes = llave;
    capa.classList.toggle("mundo-baja", esBaja(s.h));
    quedan.textContent = frase(p.siguen.length === 1 ? "marcadorQueda" : "marcadorQuedan");
    numero.textContent = String(p.siguen.length);
    cuenta.classList.toggle("mundo-callada", p.sinContador === true);
    // En la última recta nadie trastabilla: las que quedan corren más fuerte, todas igual.
    if (enLlamas) capa.classList.toggle("mundo-pique", (p.dudan?.length ?? 0) >= p.siguen.length);
    const f = acomodar(visibles.length, s, rotulos(visibles));
    if (pista) {
      const c = encuadre(s, f.lugares[0]?.y ?? s.h);
      pista.style.transform = `translateY(${(-c.baja).toFixed(1)}px) scale(${c.cerca.toFixed(3)})`;
    }
    const estan = new Set(visibles), sigue = new Set(p.siguen), dudan = new Set(p.dudan ?? []);
    for (const [i, q] of personas) {
      if (estan.has(i) || q.seFue) continue;
      // Mientras se va, ya no es quien va adelante.
      q.caja.classList.remove("mundo-va");
      // Quien duerme se apaga en su lugar: ni salta ni se cae.
      if (o.duermen) q.caja.classList.toggle("mundo-duerme", !sigue.has(i));
      q.caja.classList.add("mundo-sale");
      // Se queda atrás de todos: no tapa a quien sigue corriendo.
      if (enLlamas) q.caja.style.zIndex = "0";
      q.seFue = window.setTimeout(() => {
        q.caja.remove();
        personas.delete(i);
      }, 700);
    }
    visibles.forEach((i, k) => {
      const l = f.lugares[k];
      if (!l) return;
      const q = personas.get(i) ?? crear(i);
      if (q.seFue) {
        clearTimeout(q.seFue);
        q.seFue = 0;
        q.caja.classList.remove("mundo-sale");
      }
      const lado = Math.round(l.lado);
      // El ancho del lugar también cambia los renglones del nombre.
      const talla = `${lado}|${Math.round(f.ancho)}`;
      if (q.talla !== talla) {
        q.talla = talla;
        q.cuerpo.replaceChildren(enLlamas ? enSuLlama(quienes[i] ?? null, i, lado, false, o.oscuro, munecos) : personaje(quienes[i] ?? null, lado, false, o.oscuro, munecos));
        q.cuerpo.style.width = `${Math.round(enLlamas ? (lado * CAJA.w) / CAJA.h : lado)}px`;
        q.cuerpo.style.height = `${lado}px`;
        if (enLlamas) q.caja.style.setProperty("--lado", `${lado}px`);
        rotular(q.nombre, formas[i] ?? "", f.ancho, f.letra);
      }
      q.caja.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px)`;
      // En la carrera saltan: la fila de atrás va encima, así ninguna cabeza tapa un nombre. En su fila, quien va adelante va encima.
      q.caja.style.zIndex = String(enLlamas ? Math.max(1, 2900 - Math.round(l.y)) + (p.adelante === i ? 1 : 0) : Math.round(l.y));
      q.caja.classList.toggle("mundo-duda", dudan.has(i));
      q.caja.classList.toggle("mundo-va", p.adelante === i);
      if (o.duermen) q.caja.classList.toggle("mundo-duerme", !sigue.has(i));
      if (o.pinta) {
        q.caja.style.setProperty("--pinta", o.pinta(i));
        q.caja.classList.toggle("mundo-pinto", !sigue.has(i));
      }
    });
  }

  let dicha: HTMLElement | null = null;
  function palabra(texto: string): void {
    if (coronado) return;
    dicha?.remove();
    const p = nodo("b", "mundo-palabra", texto.toLocaleUpperCase(getLang()));
    p.addEventListener("animationend", () => p.remove());
    capa.append(p);
    dicha = p;
  }

  function coronar(): void {
    if (coronado) return;
    // Donde quien sale se queda, la última salida se cuenta recién con el golpe, también si se saltó: queda dormida, o con su color, en su lugar.
    if (o.duermen || o.pinta) poner({ ...ultimo, siguen: o.ganadores, adelante: null, dudan: [] });
    coronado = true;
    dicha?.remove();
    capa.classList.add("mundo-gano");
    donde.classList.add("mundo-corona");
    const s = pantalla();
    const ganadores = o.ganadores.filter((i) => o.nombres[i]);
    const ganan = ganadores.map((i) => o.nombres[i] as string);
    if (o.pinta && ganadores.length) {
      // Con el golpe, el piso entero toma los colores de quienes ganaron.
      const c = ganadores.slice(0, 3).map(o.pinta);
      piso.style.setProperty("--gana", [...c, c.at(-1)].join(", "));
      piso.classList.add("mundo-piso-pinto");
    }
    const podio = nodo("div", "mundo-podio"), rayos = nodo("div", "mundo-rayos"), figuras = nodo("div", "mundo-figuras"), cartel = nodo("div", "mundo-cartel");
    const nombra = esResultadoDeTurnos() ? Math.min(TURNOS_EN_CARTEL, ganan.length) : cuantosSeNombran(ganan.length), aLaVista = ganan.slice(0, nombra);
    // El festejo levanta los brazos: su cuadro trae aire alrededor, y el cuerpo tiene que medir lo mismo que sin él.
    const aire = medidas("grande", "gana").alto / medidas("grande").alto;
    const lado = Math.min(s.h * (nombra > 4 && s.h < 480 ? 0.12 : ganan.length > 1 ? 0.24 : 0.34), (s.w * (ganan.length > 1 ? 0.8 : 0.88)) / Math.max(1, aLaVista.length)) * aire;
    // En la carrera, quien ganó festeja arriba de su misma llama.
    const alto = Math.min(s.h * (nombra > 4 && s.h < 480 ? 0.2 : ganan.length > 1 ? 0.32 : 0.46), (s.w * 0.94 * CAJA_GANA.h) / CAJA_GANA.w / Math.max(1, aLaVista.length));
    ganadores.slice(0, nombra).forEach((i) => figuras.append(enLlamas ? enSuLlama(quienes[i] ?? null, i, alto, true, o.oscuro, munecos) : personaje(quienes[i] ?? null, lado, true, o.oscuro, munecos, "gana")));
    for (const f of figuras.children) {
      const e = f as HTMLElement;
      e.style.width = `${Math.round(enLlamas ? (alto * CAJA_GANA.w) / CAJA_GANA.h : lado)}px`;
      e.style.height = `${Math.round(enLlamas ? alto : lado)}px`;
      // Lo que sobra a los costados se encima con el de al lado, no con su figura.
      if (aLaVista.length > 1 && !enLlamas) e.style.margin = `0 ${Math.round((-lado * (1 - 1 / aire)) / 3)}px`;
    }
    cartel.append(nodo("span", "mundo-gana", rotuloDelPanel(getLang(), ganan.length, { stand: enStand(), turnos: esResultadoDeTurnos() })));
    aLaVista.forEach((n, i) => cartel.append(nodo("b", ganan.length > 1 ? "mundo-uno-de-varios" : "mundo-ganador", ganan.length > 1 ? `${numeroDelPremio(i)}. ${n}` : n)));
    if (ganan.length > nombra) cartel.append(nodo("span", "mundo-mas", `+${ganan.length - nombra}`));
    // Con más de cuatro, acostado, van en dos columnas: la primera entera y después la otra.
    if (nombra > 4) {
      cartel.classList.add("mundo-muchos");
      cartel.style.setProperty("--renglones", String(Math.ceil((nombra - 1) / 2)));
    }
    podio.append(figuras, cartel);
    const papel = nodo("div", "mundo-papel");
    for (let i = 0; i < 28; i++) {
      const c = nodo("i", "");
      c.style.left = `${(hashDe(o.semilla, 900 + i) * 100).toFixed(1)}%`;
      c.style.animationDelay = `${(-2.6 * hashDe(o.semilla, 950 + i)).toFixed(2)}s`;
      c.dataset.color = String(i % 5);
      papel.append(c);
    }
    capa.append(rayos, papel, podio);
    entrarElPodio();
  }

  /** Quien ganó entra entero en su lugar, con nombres largos y en una pantalla chica también. */
  function entrarElPodio(): void {
    const podio = capa.querySelector<HTMLElement>(".mundo-podio");
    if (!podio) return;
    const pide = [...podio.children].reduce((alto, e) => alto + (e as HTMLElement).offsetHeight, 0);
    podio.style.transform = pide > podio.clientHeight && podio.clientHeight > 0 ? `scale(${(podio.clientHeight / pide).toFixed(3)})` : "";
  }

  const alCambiar = (): void => {
    antes = "";
    for (const q of personas.values()) q.talla = "";
    poner(ultimo);
    entrarElPodio();
  };
  // La imagen de la llama ya se pidió antes (`precargarImagen`). Si llega recién ahora, se vuelve a pintar a todos con ella.
  const sinEsperar = enLlamas ? alLlegarLaLlama(alCambiar) : null;
  addEventListener("resize", alCambiar);
  // Lo que la página deja libre debajo del juego creció, o se achicó.
  addEventListener("tinkazo:reserva", alCambiar);
  return {
    poner,
    palabra,
    coronar,
    soltar() {
      sinEsperar?.();
      removeEventListener("resize", alCambiar);
      removeEventListener("tinkazo:reserva", alCambiar);
      for (const q of personas.values()) clearTimeout(q.seFue);
      personas.clear();
      donde.classList.remove("mundo-corona");
      capa.remove();
      // El fondo que no bajó ya no se pide, y no deja esta escena guardada.
      descartar();
    },
  };
}

/** Baja la imagen del mundo antes de que haga falta. En la carrera, también la llama: la chica ahora, y la grande para cuando quedan pocos. */
export function precargarImagen(juego: string, oscuro: boolean): void {
  new Image().src = imagenDelMundo(juego, oscuro);
  if (juegoBase(juego as Game) === "race") for (const tamano of ["chica", "grande"] as const) pedirLlama(tamano);
}
