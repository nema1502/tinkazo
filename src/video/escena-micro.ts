/**
 * El viaje en micro que llega: va en lugar del final del juego cuando el aparato no puede con el 3D. Son el mismo micro y los mismos
 * lugares de la espera (`src/ui/espera-viva/micro/`). Cada quien va en su ventanilla y se asoma con su nombre. No dice nada de quién
 * ganó: van en el orden de la lista.
 */

import type { Clave } from "../personajes/clave";
import { lienzoDeFigura } from "../personajes/lienzo";
import type { Dibujo } from "../premios-vivos/dibujos";
import { pintarPremio, premioListo } from "../premios-vivos/lienzo";
import { ALTO_MICRO, ANCHO_MICRO, BULTOS, carroceria, flecos, letrero, llama, LOGO_STELLAR, PINTURAS, rueda, RUEDAS, SUELO, TECHO, VENTANILLA, VOLANTE } from "../ui/espera-viva/micro/bus";
import type { Px } from "../ui/espera-viva/micro/dibujo";
import { ALTO, ANCHO, LUGAR, type Vivo } from "../ui/espera-viva/micro/lugares";
import { POR_MICRO, rutaDe } from "../ui/espera-viva/micro/ruta";
import { DURA, PULSO } from "./compas";
import { medirLugar, cartel, COLOR, entre01, escribir, lienzoNuevo, llega, medidor, mezcla, rebota, suave } from "./lienzo";
import { ponerMuneco, type Munecos } from "./munecos";
import { TEXTOS_DEL_VIDEO } from "./textos";
import type { Escena, Medida, Pincel, SorteoDelVideo } from "./tipos";

/** Lo mismo que dura el juego: va en su lugar. */
const SEGUNDOS = DURA.juego;
/** Cuántos micros pasan, como mucho: los que alcanzan a verse. */
const MICROS = 2;
/** Lo menos que dura un saludo, para que se lea el nombre. Los que no llegan a saludar van asomados. */
const SALUDO = 0.42;
/** Lo que corre cada plano, en cuadritos por segundo. */
const CORRE = { lejos: 8, medio: 34 };
/** El gorrito y la bufanda de cada llama. */
const ABRIGOS = [["#6c4ce0", "#ff5cb3"], ["#22cdbb", "#ff8b3d"], ["#ff5cb3", "#22cdbb"], ["#ff8b3d", "#6c4ce0"]] as const;
/** El aire que se le deja al micro arriba, para lo que lleva en el techo, en cuadritos. */
const ARRIBA = 10;

/** Qué se mira del viaje: el micro entero, la gente, las ruedas o los premios del techo, y cuánto más de cerca. */
export type MiraDelMicro = "todo" | "gente" | "ruedas" | "techo";
interface PlanoDelMicro {
  readonly desde: number;
  readonly mira: MiraDelMicro;
  readonly de: number;
  readonly a: number;
}
/** Los cortes, en golpes de la música. Con dos micros, la cámara vuelve a abrirse cuando pasa de uno al otro. */
const CORTES: Readonly<Record<1 | 2, readonly PlanoDelMicro[]>> = {
  1: [{ desde: 0, mira: "todo", de: 1, a: 1.06 }, { desde: 2, mira: "gente", de: 1.9, a: 2.1 }, { desde: 5, mira: "ruedas", de: 1.5, a: 1.6 }, { desde: 6, mira: "techo", de: 1.7, a: 1.95 }, { desde: 7, mira: "todo", de: 1.02, a: 1.14 }],
  2: [{ desde: 0, mira: "todo", de: 1, a: 1.06 }, { desde: 1, mira: "gente", de: 1.9, a: 2.05 }, { desde: 3, mira: "todo", de: 1.04, a: 1 }, { desde: 4, mira: "gente", de: 1.9, a: 2.05 }, { desde: 6, mira: "techo", de: 1.7, a: 1.95 }, { desde: 7, mira: "todo", de: 1.02, a: 1.14 }],
};
/** Qué se mira en el segundo `t`, cuánto más de cerca, y cuánto hace del corte. */
export function planoDelMicro(t: number, cuantos: number): { readonly mira: MiraDelMicro; readonly cerca: number; readonly hace: number } {
  const van = CORTES[cuantos > 1 ? 2 : 1], i = Math.max(0, van.filter((p) => t >= p.desde * PULSO - 1e-6).length - 1), p = van[i] as PlanoDelMicro, desde = p.desde * PULSO, hasta = (van[i + 1]?.desde ?? SEGUNDOS / PULSO) * PULSO;
  return { mira: p.mira, cerca: mezcla(p.de, p.a, (t - desde) / (hasta - desde)), hace: t - desde };
}

function pintarEn(c: Pincel, px: readonly Px[], celda: number, x0 = 0, y0 = 0): void {
  for (const [x, y, w, h, color] of px) {
    c.fillStyle = color;
    c.fillRect(Math.round((x + x0) * celda), Math.round((y + y0) * celda), Math.round(w * celda), Math.round(h * celda));
  }
}
function pintar(px: readonly Px[], ancho: number, alto: number, celda: number, arriba = 0): HTMLCanvasElement {
  const { lienzo, c } = lienzoNuevo(ancho * celda, (alto + arriba) * celda);
  pintarEn(c, px, celda, 0, arriba);
  return lienzo;
}

/** El logo oficial de Stellar, tal como sale de su archivo. Si no baja, su cartel no va vacío: va sin logo y sin nada escrito. */
async function logoDeStellar(): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.src = "/terceros/stellar/stellar-logo-blanco-511x128.webp";
  return img.decode().then(() => img, () => null);
}

/** Lo que se mueve en un lugar, dibujado en su segundo `t` como lo mueve la espera con su hoja de estilos (`micro.css`). */
function pintarVivo(c: Pincel, v: Vivo, cuadros: readonly HTMLCanvasElement[], x0: number, y0: number, e: number, t: number, ancho: number): void {
  const va = t + (v.va ?? 0), k = (va % v.dura) / v.dura, ola = Math.sin(k * Math.PI * 2), hace = (que: string): boolean => v.clase.split(" ").includes(que);
  const caja = cuadros[hace("aletea") ? Math.floor(t / 0.18) % cuadros.length : 0];
  if (!caja) return;
  const w = v.ancho * e, h = v.alto * e, cruza = hace("cruza") || hace("vuelve"), paso = hace("vuelve") ? 1 - k : k;
  c.save();
  c.translate(Math.round(cruza ? mezcla(-124 * e, ancho + 12 * e, paso) : x0 + v.x * e), Math.round(y0 + v.y * e));
  if (hace("prende")) c.globalAlpha = k < 0.05 ? k / 0.05 : k < 0.12 ? 1 : entre01(1 - (k - 0.12) / 0.1);
  else if (hace("haz")) {
    const abre = (1 - Math.cos(k * Math.PI * 2)) / 2, desde = hace("derecha") ? 0 : w;
    c.globalAlpha = abre;
    c.translate(desde, 0);
    c.scale(abre, 1);
    c.translate(-desde, 0);
  } else if (hace("mece")) {
    c.translate(w / 2, 0);
    c.rotate((ola * 9 * Math.PI) / 180);
    c.translate(-w / 2, 0);
  } else if (hace("flota")) c.translate(0, Math.round((1 + ola) * 0.75 * e));
  else if (hace("flamea")) c.scale(1, 0.95 + 0.05 * ola);
  c.drawImage(caja, 0, 0, w, h);
  c.restore();
}

export async function escenaDelMicro(s: SorteoDelVideo, m: Medida, caras: readonly (Clave | null)[], cortos: readonly string[], dibujos: readonly Dibujo[], munecos: Munecos | null = null): Promise<Escena> {
  const lugar = LUGAR[rutaDe(s.ronda.round)[0] ?? "uyuni"], vertical = m.alto > m.ancho, textos = TEXTOS_DEL_VIDEO[s.idioma];
  const u = 5, e = vertical ? 8 : 5, calle = vertical ? 960 : 596, pasoDeMicro = (ANCHO_MICRO + 8) * u, seVen = m.ancho / e;
  const cuantos = Math.min(MICROS, Math.max(1, Math.ceil(s.participantes.length / POR_MICRO))), stellar = await logoDeStellar();
  // Lo que hay que ver de cada plano queda al medio a la mitad del viaje.
  const planos = ([["lejos", lugar.focoLejos], ["medio", lugar.foco]] as const).map(([capa, foco]) => ({ capa, desde: foco - seVen / 2 - CORRE[capa] * SEGUNDOS * 0.5, lienzo: pintar(lugar[capa](), ANCHO, ALTO, e) }));
  const vivos = lugar.vivos().map((v) => ({ v, cuadros: v.cuadros.map((px) => pintar(px, v.ancho, v.alto, e)) })), hilos = [...new Set(vivos.flatMap(({ v }) => (v.clase.includes("cable") ? [v.y] : [])))];
  const ruedas = pintar(rueda(), 38, 19, u);
  const pintarLlama = (c: Pincel, i: number, x: number, y: number): void => {
    const [gorro, bufanda] = ABRIGOS[i % ABRIGOS.length] ?? ABRIGOS[0];
    pintarEn(c, llama(gorro, bufanda), u, x, y);
  };
  // Los premios del techo. Si la imagen de alguno llega con el video empezado, los micros se vuelven a pintar con ella.
  const carga = [...new Set(dibujos)].slice(0, TECHO.cuantos), llegaron = (): number => carga.filter(premioListo).length;
  let pintados = llegaron();
  const armar = (i: number): { caja: HTMLCanvasElement; cortina: HTMLCanvasElement } => {
    const color = PINTURAS[i % PINTURAS.length] as (typeof PINTURAS)[number], { lienzo: caja, c } = lienzoNuevo(ANCHO_MICRO * u, (ALTO_MICRO + ARRIBA) * u);
    // Los premios van al medio del techo, y los bultos completan.
    const desde = Math.floor((TECHO.cuantos - carga.length) / 2), lado = 18 * Math.floor((TECHO.lado * u) / 16);
    for (let j = 0; j < TECHO.cuantos; j++) {
      const premio = carga[j - desde], x = TECHO.x + j * TECHO.paso, y = TECHO.y + ARRIBA;
      if (premio) pintarPremio(c, premio, x * u + (TECHO.lado * u - lado) / 2, (y + TECHO.lado + 1) * u - lado, lado);
      else pintarEn(c, (BULTOS[(i + j) % BULTOS.length] ?? (() => []))(), u, x, y);
    }
    // La carga va por detrás de la chapa y del letrero.
    pintarEn(c, [...carroceria(color, null), ...letrero(lugar.nombre)], u, 0, ARRIBA);
    if (stellar) {
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
      c.drawImage(stellar, LOGO_STELLAR.x * u, (LOGO_STELLAR.y + ARRIBA) * u, LOGO_STELLAR.ancho * u, LOGO_STELLAR.alto * u);
      c.imageSmoothingEnabled = false;
    }
    c.save();
    c.beginPath();
    c.rect(VOLANTE.x * u, (VOLANTE.y + ARRIBA) * u, VOLANTE.ancho * u, VOLANTE.alto * u);
    c.clip();
    pintarLlama(c, i, VOLANTE.x - 2, VOLANTE.y + ARRIBA);
    c.restore();
    return { caja, cortina: pintar(flecos(color.cortina), ANCHO_MICRO, ALTO_MICRO, u) };
  };
  let micros = Array.from({ length: cuantos }, (_, i) => armar(i));
  const deCadaUno = new Map<number, HTMLCanvasElement>();
  const cara = (n: number): HTMLCanvasElement => {
    const muneco = munecos?.cara(caras[n] ?? null);
    if (!muneco) return lienzoDeFigura(caras[n] ?? null, 19 * u, { nivel: "chico" });
    let suya = deCadaUno.get(n);
    if (!suya) {
      const { lienzo, c } = lienzoNuevo(19 * u, 19 * u);
      ponerMuneco(c, muneco, 0, 0, 19 * u);
      deCadaUno.set(n, (suya = lienzo));
    }
    return suya;
  };

  return {
    segundos: SEGUNDOS,
    dibujar(c, t) {
      if (llegaron() !== pintados) {
        pintados = llegaron();
        for (const x of micros) x.caja.width = x.caja.height = x.cortina.width = x.cortina.height = 0;
        micros = micros.map((_, i) => armar(i));
      }
      // La cámara va de un micro al otro. El último se queda: la foto es con la gente en las ventanillas.
      const cadaUno = (SEGUNDOS - 0.9) / cuantos, va = Math.min(cuantos - 1, Math.floor(t / cadaUno)), dentro = t - va * cadaUno;
      const paso = va + (va < cuantos - 1 ? suave((dentro - cadaUno + 0.45) / 0.45) : 0), entra = (1 - llega(t / 0.7)) * -m.ancho * 0.9;
      const y = calle - (ALTO_MICRO - 9) * u, x0 = m.ancho / 2 - (ANCHO_MICRO * u) / 2;
      // Quienes saludan en cada micro, de a uno: la cámara los sigue.
      const cabe = Math.max(1, Math.floor((cadaUno - 0.8) / SALUDO)), saluda = Math.max(1, Math.min(cabe, POR_MICRO, s.participantes.length - va * POR_MICRO));
      // Los cortes: de lejos, la gente, las ruedas, el techo. Cada uno entra con un empujón y no se sale de lo dibujado.
      const { mira, cerca: agranda, hace } = planoDelMicro(t, cuantos), z = agranda * (hace < 0.2 && t > PULSO ? 1 + 0.08 * (1 - hace / 0.2) ** 2 : 1), dejaVer = (que: number, todo: number): number => Math.max(todo / (2 * z), Math.min(todo - todo / (2 * z), que));
      const fx = dejaVer(mira === "gente" ? x0 + (VENTANILLA.x + VENTANILLA.paso * (0.4 + Math.max(0, Math.min(saluda - 1, ((dentro - 0.35) * saluda) / (cadaUno - 0.8))))) * u : m.ancho / 2, m.ancho), fy = dejaVer(y + (mira === "gente" ? VENTANILLA.y + VENTANILLA.alto * 0.2 : mira === "ruedas" ? SUELO - 14 : mira === "techo" ? TECHO.y + 8 : ALTO_MICRO / 2) * u, m.alto);
      const globos: (() => void)[] = [];
      c.save();
      if (mira !== "todo" || z > 1) {
        c.translate(m.ancho / 2, m.alto / 2);
        c.scale(z, z);
        c.translate(-fx, -fy);
      }
      const cielo = c.createLinearGradient(0, 0, 0, calle);
      for (const [donde, color] of lugar.cielo) cielo.addColorStop(donde / 100, color);
      c.fillStyle = cielo;
      c.fillRect(0, 0, m.ancho, calle);
      const arriba = calle - ALTO * e;
      for (const { capa, desde, lienzo } of planos) {
        const corre = (((desde + t * CORRE[capa]) % ANCHO) + ANCHO) % ANCHO;
        for (let x = Math.round(-corre * e); x < m.ancho; x += lienzo.width) {
          c.drawImage(lienzo, x, arriba);
          for (const { v, cuadros } of vivos) if (v.capa === capa) pintarVivo(c, v, cuadros, x, arriba, e, t, m.ancho);
        }
        c.fillStyle = COLOR.noche;
        if (capa === "lejos") for (const y of hilos) c.fillRect(0, Math.round(arriba + y * e), m.ancho, 3);
      }
      for (const { v, cuadros } of vivos) if (v.capa === "aire") pintarVivo(c, v, cuadros, 0, arriba, e, t, m.ancho);
      const [cerca, lejos, raya] = lugar.calle, piso = c.createLinearGradient(0, calle, 0, m.alto);
      piso.addColorStop(0, cerca);
      piso.addColorStop(1, lejos);
      c.fillStyle = piso;
      c.fillRect(0, calle, m.ancho, m.alto - calle);

      const seVe = micros.map((x, i) => ({ ...x, i, x: Math.round(x0 + (i - paso) * pasoDeMicro + entra) })).filter(({ x }) => x < m.ancho && x > -ANCHO_MICRO * u);
      if (lugar.espejo) for (const { caja, x } of seVe) {
        // El suelo es agua quieta: el micro se refleja.
        c.save();
        c.globalAlpha = 0.34;
        c.translate(x, y + (ALTO_MICRO - 1) * u);
        c.scale(1, -1);
        c.drawImage(caja, 0, -ALTO_MICRO * u - ARRIBA * u);
        c.restore();
      } else {
        c.fillStyle = "rgba(10,6,20,.28)";
        c.fillRect(0, calle, m.ancho, u * 2);
        c.fillStyle = raya;
        for (let x = -((t * 620) % 200); x < m.ancho; x += 200) c.fillRect(Math.round(x), calle + 17 * u, 100, u * 2);
      }
      for (const { caja, cortina, i, x } of seVe) {
        const salta = Math.round(t * 11 + i * 3) % 5 === 0 ? -u : 0;
        c.fillStyle = "rgba(10,6,20,.42)";
        c.fillRect(x + 6 * u, y + (ALTO_MICRO - 3) * u, 114 * u, u * 2);
        c.drawImage(caja, x, y - ARRIBA * u + salta);
        const asientos = Array.from({ length: POR_MICRO }, (_, v) => i * POR_MICRO + v), saludan = asientos.filter((n) => n < s.participantes.length).slice(0, cabe);
        const turno = i === va ? Math.floor((dentro - 0.35) / ((cadaUno - 0.8) / Math.max(1, saludan.length))) : -1;
        const asomada = saludan[turno];
        for (const n of asientos) {
          if (n === asomada) continue;
          const v = n % POR_MICRO, dx = x + (VENTANILLA.x + v * VENTANILLA.paso) * u, dy = y + VENTANILLA.y * u + salta, baja = Math.round(t * 2.2 + n) % 3 ? 0 : u;
          c.save();
          c.beginPath();
          c.rect(dx, dy, VENTANILLA.ancho * u, VENTANILLA.alto * u);
          c.clip();
          c.translate(dx, dy + baja);
          // En los asientos libres va una llama.
          if (n < s.participantes.length) c.drawImage(cara(n), -2 * u, -2 * u);
          else pintarLlama(c, n, 0, 1);
          c.restore();
        }
        c.drawImage(cortina, x, y + salta);
        for (const donde of RUEDAS) c.drawImage(ruedas, (Math.floor(t * 12) % 2) * 19 * u, 0, 19 * u, 19 * u, x + (donde - 9) * u, y + (SUELO - 9) * u, 19 * u, 19 * u);
        if (asomada === undefined) continue;
        const v = asomada % POR_MICRO, nace = rebota((dentro - 0.35 - turno * ((cadaUno - 0.8) / saludan.length)) / 0.18);
        const lado = 19 * u, dx = x + (VENTANILLA.x + v * VENTANILLA.paso - 2) * u, dy = y + (VENTANILLA.y + VENTANILLA.alto) * u + salta - Math.round(lado * nace);
        c.save();
        c.beginPath();
        c.rect(dx - 8 * u, 0, lado + 16 * u, y + (VENTANILLA.y + VENTANILLA.alto) * u + salta);
        c.clip();
        c.drawImage(cara(asomada), dx, dy);
        c.restore();
        // El globo se escribe después, siempre del mismo tamaño, si la cabeza se ve.
        const gx = (dx + lado / 2 - fx) * z + m.ancho / 2, gy = (dy - 14 - fy) * z + m.alto / 2;
        if (mira !== "ruedas" && mira !== "techo" && gx > 0 && gx < m.ancho) globos.push(() => globo(c, textos.hola(cortos[asomada] ?? ""), gx, Math.max(m.arriba + 200, gy), m, nace));
      }
      c.restore();
      for (const g of globos) g();
      const { px, lineas } = medirLugar(c, lugar.nombre, { ancho: m.ancho - 112, max: vertical ? 104 : 84, renglones: 1 });
      escribir(c, lineas[0] ?? "", 56, m.arriba + px * mezcla(0.4, 0.86, llega(t / 0.35)), px, { borde: COLOR.noche });
    },
    soltar() {
      for (const l of [...planos.map((p) => p.lienzo), ...vivos.flatMap((v) => v.cuadros), ...micros.flatMap((x) => [x.caja, x.cortina]), ruedas]) l.width = l.height = 0;
    },
  };
}

/** El globo con el saludo, que nunca se sale de los costados. */
function globo(c: Pincel, texto: string, x: number, y: number, m: Medida, nace: number): void {
  const { px, lineas } = medirLugar(c, texto, { ancho: m.ancho - 140, max: 38, renglones: 1 });
  const ancho = Math.ceil(medidor(c)(lineas[0] ?? "") * px) + 44, alto = px + 32, x0 = Math.max(24, Math.min(m.ancho - 24 - ancho, x - ancho / 2));
  c.save();
  c.globalAlpha = entre01(nace * 1.4);
  c.fillStyle = COLOR.crema;
  c.beginPath();
  c.moveTo(x - 14, y - 2);
  c.lineTo(x + 14, y - 2);
  c.lineTo(x, y + 14);
  c.fill();
  cartel(c, x0, y - alto, ancho, alto, COLOR.crema, COLOR.crema, 18, 0);
  escribir(c, lineas[0] ?? "", x0 + 22, y - alto / 2 + px * 0.36, px, { color: COLOR.tinta });
  c.restore();
}
