/**
 * El viaje en micro que llega: va en lugar del final del juego cuando el aparato no puede con el 3D. Son el mismo micro y los mismos
 * lugares de la espera (`src/ui/espera-viva/micro/`). Cada quien va en su ventanilla y se asoma con su nombre. No dice nada de quién
 * ganó: van en el orden de la lista.
 */

import type { Clave } from "../personajes/clave";
import { lienzoDeFigura } from "../personajes/lienzo";
import type { Dibujo } from "../premios-vivos/dibujos";
import { ALTO_MICRO, ANCHO_MICRO, CARTEL, SUELO, TECHO, VENTANILLA } from "../ui/espera-viva/micro/bus";
import { ALTO, ANCHO, CABLE, filaDe, fotoDe, hojaDe, LUGAR, SALE, siluetaDe, type Vivo } from "../ui/espera-viva/micro/lugares";
import { LETRERO } from "../ui/espera-viva/micro/medidas";
import { POR_MICRO, rutaDe, type LugarId } from "../ui/espera-viva/micro/ruta";
import { DURA, PULSO } from "./compas";
import { medirLugar, cartel, COLOR, entre01, escribir, lienzoNuevo, llega, medidor, mezcla, rebota, suave } from "./lienzo";
import { bajar, FINO, hacerMicros } from "./micros";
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
/** Lo que mide cada quien en su ventanilla, y cuánto le queda abajo del marco, en unidades del micro: como en la espera. */
const GENTE = { lado: VENTANILLA.ancho * 0.96, abajo: VENTANILLA.alto * 0.2 };
/** El lado de quien va sentado y el de quien se asoma, en píxeles con la cámara de lejos. Se hacen más finos (`FINO`), para cuando se acerca. */
const SENTADA = 76, ASOMADA = 95;
/** Lo que dura un aleteo entero, como en `micro.css`. */
const ALETEO = 0.62;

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
  1: [{ desde: 0, mira: "todo", de: 1, a: 1.06 }, { desde: 2, mira: "gente", de: 1.5, a: 1.62 }, { desde: 5, mira: "ruedas", de: 1.5, a: 1.6 }, { desde: 6, mira: "techo", de: 1.7, a: 1.95 }, { desde: 7, mira: "todo", de: 1.02, a: 1.14 }],
  2: [{ desde: 0, mira: "todo", de: 1, a: 1.06 }, { desde: 1, mira: "gente", de: 1.5, a: 1.6 }, { desde: 3, mira: "todo", de: 1.04, a: 1 }, { desde: 4, mira: "gente", de: 1.5, a: 1.6 }, { desde: 6, mira: "techo", de: 1.7, a: 1.95 }, { desde: 7, mira: "todo", de: 1.02, a: 1.14 }],
};
/** Qué se mira en el segundo `t`, cuánto más de cerca, y cuánto hace del corte. */
export function planoDelMicro(t: number, cuantos: number): { readonly mira: MiraDelMicro; readonly cerca: number; readonly hace: number } {
  const van = CORTES[cuantos > 1 ? 2 : 1], i = Math.max(0, van.filter((p) => t >= p.desde * PULSO - 1e-6).length - 1), p = van[i] as PlanoDelMicro, desde = p.desde * PULSO, hasta = (van[i + 1]?.desde ?? SEGUNDOS / PULSO) * PULSO;
  return { mira: p.mira, cerca: mezcla(p.de, p.a, (t - desde) / (hasta - desde)), hace: t - desde };
}

/* ------------------------------------------------------------------ el lugar */

/** Un pedazo de la hoja del lugar (`hojas.ts`), en unidades de la tira, a `e` píxeles cada una y desde la fila `arriba` de su caja. */
function pedazo(foto: HTMLImageElement, [columna, fila, ancho, alto]: readonly [number, number, number, number], e: number, arriba = 0): HTMLCanvasElement {
  const { lienzo, c } = lienzoNuevo(Math.round(ancho * e), Math.round((arriba + alto) * e)), k = foto.naturalWidth / ANCHO;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  c.drawImage(foto, columna * k, fila * k, ancho * k, alto * k, 0, arriba * e, ancho * e, alto * e);
  return lienzo;
}
/** Un plano entero. Si la imagen del lugar no bajó va su silueta, como en la espera. */
function plano(id: LugarId, cual: "lejos" | "medio", foto: HTMLImageElement | null, e: number): HTMLCanvasElement {
  const [fila, desde] = hojaDe(id)[cual];
  if (foto) return pedazo(foto, [0, fila, ANCHO, ALTO - desde], e, desde);
  const { lienzo, c } = lienzoNuevo(ANCHO * e, ALTO * e), { colores, trazo } = siluetaDe(id, cual), tono = c.createLinearGradient(0, 0, 0, ALTO);
  colores.forEach((color, i) => tono.addColorStop((i + 0.5) / colores.length, color));
  c.scale(e, e);
  c.fillStyle = tono;
  c.fill(new Path2D(trazo));
  return lienzo;
}
/** La luz del faro: angosta donde nace y ancha donde llega. */
function haz(ancho: number, alto: number, derecha: boolean): HTMLCanvasElement {
  const { lienzo, c } = lienzoNuevo(ancho, alto), nace = derecha ? 0 : ancho, llegaA = ancho - nace, luz = c.createLinearGradient(nace, 0, llegaA, 0);
  luz.addColorStop(0, "rgba(255,240,200,.72)");
  luz.addColorStop(1, "rgba(255,240,200,0)");
  c.fillStyle = luz;
  c.beginPath();
  c.moveTo(nace, alto * 0.45);
  c.lineTo(nace, alto * 0.55);
  c.lineTo(llegaA, alto);
  c.lineTo(llegaA, 0);
  c.fill();
  return lienzo;
}
/** Los cuadros de algo que se mueve, y lo que mide. Sin la imagen no va: es un detalle. */
function cuadrosDe(id: LugarId, v: Vivo, foto: HTMLImageElement | null, e: number): { v: Vivo; ancho: number; alto: number; cuadros: HTMLCanvasElement[] } {
  const enLaHoja = v.cosa ? hojaDe(id).cosas[v.cosa] : undefined;
  if (!enLaHoja) return { v, ancho: v.ancho ?? 0, alto: v.alto ?? 0, cuadros: [haz((v.ancho ?? 0) * e, (v.alto ?? 0) * e, v.clase.includes("derecha"))] };
  const [columna, fila, ancho, alto, cuantos] = enLaHoja;
  return { v, ancho, alto, cuadros: foto ? Array.from({ length: cuantos }, (_, i) => pedazo(foto, [columna + i * (ancho + 1), fila, ancho, alto], e)) : [] };
}

/** Lo que se mueve en un lugar, dibujado en su segundo `t` como lo mueve la espera con su hoja de estilos (`micro.css`). */
function pintarVivo(c: Pincel, { v, ancho: anchoDe, alto: altoDe, cuadros }: ReturnType<typeof cuadrosDe>, x0: number, y0: number, e: number, t: number, ancho: number, fila = 0): void {
  const va = t + (v.va ?? 0), k = (va % v.dura) / v.dura, ola = Math.sin(k * Math.PI * 2), hace = (que: string): boolean => v.clase.split(" ").includes(que);
  const caja = cuadros[hace("aletea") ? Math.floor((t / ALETEO) * cuadros.length) % cuadros.length : 0];
  if (!caja) return;
  const w = anchoDe * e, h = altoDe * e, cruza = hace("cruza") || hace("vuelve"), paso = hace("vuelve") ? 1 - k : k;
  c.save();
  // Gira y se estira: es una imagen, y va suave. El resto del video va con los bordes duros.
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  c.translate(Math.round(x0 + v.x * e + (cruza ? mezcla(SALE * e, ancho + (12 + fila) * e, paso) : 0)), Math.round(y0 + v.y * e));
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
  const id = rutaDe(s.ronda.round)[0] ?? "uyuni", lugar = LUGAR[id], vertical = m.alto > m.ancho, textos = TEXTOS_DEL_VIDEO[s.idioma];
  const u = 5, e = vertical ? 8 : 5, calle = vertical ? 960 : 596, pasoDeMicro = (ANCHO_MICRO + (vertical ? 8 : 26)) * u, seVen = m.ancho / e;
  const cuantos = Math.min(MICROS, Math.max(1, Math.ceil(s.participantes.length / POR_MICRO))), [micros, foto] = await Promise.all([hacerMicros(cuantos, lugar.nombre, dibujos, u), bajar(fotoDe(id, true))]);
  // De un micro al otro hay lo justo para que el cartel del que sigue no asome cortado por el borde.
  // Lo que hay que ver de cada plano queda al medio a la mitad del viaje.
  const planos = ([["lejos", lugar.focoLejos], ["medio", lugar.foco]] as const).map(([capa, foco]) => ({ capa, desde: foco - seVen / 2 - CORRE[capa] * SEGUNDOS * 0.5, lienzo: plano(id, capa, foto, e) }));
  const vivos = lugar.vivos().map((v) => cuadrosDe(id, v, foto, e)), fila = filaDe(lugar.vivos()), hilos = [...new Set(vivos.flatMap(({ v }) => (v.clase.includes("cable") ? [v.y + CABLE] : [])))];
  const deCadaUno = new Map<string, HTMLCanvasElement>();
  const cara = (n: number, lado: number): HTMLCanvasElement => {
    const muneco = munecos?.cara(caras[n] ?? null);
    if (!muneco) return lienzoDeFigura(caras[n] ?? null, lado * FINO, { nivel: "chico" });
    let suya = deCadaUno.get(`${n}|${lado}`);
    if (!suya) {
      const { lienzo, c } = lienzoNuevo(lado * FINO, lado * FINO);
      ponerMuneco(c, muneco, 0, 0, lado * FINO);
      deCadaUno.set(`${n}|${lado}`, (suya = lienzo));
    }
    return suya;
  };
  /** Cada quien en su ventanilla del micro `i`, con la punta del micro en `x, y`. Quien se asoma va aparte. */
  const sentar = (c: Pincel, i: number, x: number, y: number, t: number, asomada?: number): void => {
    for (let v = 0; v < POR_MICRO; v++) {
      const n = i * POR_MICRO + v;
      if (n === asomada || n >= s.participantes.length) continue;
      const dx = x + (VENTANILLA.x + v * VENTANILLA.paso) * u, dy = y + VENTANILLA.y * u, baja = (1 + Math.sin(t * 2.6 + n * 1.7)) * 0.3 * u;
      c.save();
      c.beginPath();
      c.rect(dx, dy, VENTANILLA.ancho * u, VENTANILLA.alto * u);
      c.clip();
      c.drawImage(cara(n, SENTADA), Math.round(dx - ((GENTE.lado - VENTANILLA.ancho) / 2) * u), Math.round(dy + (VENTANILLA.alto + GENTE.abajo - GENTE.lado) * u + baja), SENTADA, SENTADA);
      c.restore();
    }
  };

  return {
    segundos: SEGUNDOS,
    dibujar(c, t) {
      micros.alDia();
      // La cámara va de un micro al otro. El último se queda: la foto es con la gente en las ventanillas.
      const cadaUno = (SEGUNDOS - 0.9) / cuantos, va = Math.min(cuantos - 1, Math.floor(t / cadaUno)), dentro = t - va * cadaUno;
      const paso = va + (va < cuantos - 1 ? suave((dentro - cadaUno + 0.45) / 0.45) : 0), entra = (1 - llega(t / 0.7)) * -m.ancho * 0.9;
      const y = calle - (ALTO_MICRO - 9) * u, x0 = m.ancho / 2 - (ANCHO_MICRO * u) / 2;
      // Quienes saludan en cada micro, de a uno: la cámara los sigue.
      const cabe = Math.max(1, Math.floor((cadaUno - 0.8) / SALUDO)), saluda = Math.max(1, Math.min(cabe, POR_MICRO, s.participantes.length - va * POR_MICRO));
      // Los cortes: de lejos, la gente, las ruedas, el techo. Cada uno entra con un empujón y no se sale de lo dibujado.
      const { mira, cerca: agranda, hace } = planoDelMicro(t, cuantos), z = agranda * (hace < 0.2 && t > PULSO ? 1 + 0.08 * (1 - hace / 0.2) ** 2 : 1), dejaVer = (que: number, todo: number): number => Math.max(todo / (2 * z), Math.min(todo - todo / (2 * z), que));
      // Entre la gente el cartel de Stellar entra siempre entero: es su logo oficial y no se corta.
      const conCartel = (que: number): number => Math.max(x0 + (CARTEL.x + CARTEL.ancho + 1) * u - m.ancho / (2 * z), Math.min(x0 + (CARTEL.x - 1) * u + m.ancho / (2 * z), que));
      const fx = dejaVer(mira === "gente" ? conCartel(x0 + (VENTANILLA.x + VENTANILLA.paso * (0.4 + Math.max(0, Math.min(saluda - 1, ((dentro - 0.35) * saluda) / (cadaUno - 0.8))))) * u) : m.ancho / 2, m.ancho), fy = dejaVer(y + (mira === "gente" ? VENTANILLA.y + VENTANILLA.alto * 0.2 : mira === "ruedas" ? SUELO - 14 : mira === "techo" ? TECHO.y + 8 : ALTO_MICRO / 2) * u, m.alto);
      const globos: (() => void)[] = [];
      c.save();
      // De cerca todo va suave: son imágenes, y el resto del video va con los bordes duros.
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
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
          for (const vivo of vivos) if (vivo.v.capa === capa) pintarVivo(c, vivo, x, arriba, e, t, m.ancho);
        }
        c.fillStyle = "#6f68ad";
        if (capa === "lejos") for (const y of hilos) c.fillRect(0, Math.round(arriba + y * e), m.ancho, 3);
      }
      for (const vivo of vivos) if (vivo.v.capa === "aire") pintarVivo(c, vivo, 0, arriba, e, t, m.ancho, fila);
      const [cerca, lejos, raya] = lugar.calle, piso = c.createLinearGradient(0, calle, 0, m.alto);
      piso.addColorStop(0, cerca);
      piso.addColorStop(1, lejos);
      c.fillStyle = piso;
      c.fillRect(0, calle, m.ancho, m.alto - calle);

      const seVe = micros.capas.map(([atras, delante, enElAgua], i) => ({ atras, delante, enElAgua, i, x: Math.round(x0 + (i - paso) * pasoDeMicro + entra) })).filter(({ x }) => x < m.ancho && x > -ANCHO_MICRO * u);
      if (lugar.espejo) {
        // La orilla se funde con el agua: no se ve dónde termina la imagen del lugar.
        const orilla = c.createLinearGradient(0, calle - 26 * e, 0, calle);
        orilla.addColorStop(0, `${cerca}00`);
        orilla.addColorStop(1, cerca);
        c.fillStyle = orilla;
        c.fillRect(0, calle - 26 * e, m.ancho, 26 * e);
      }
      if (lugar.espejo) for (const { atras, enElAgua, i, x } of seVe) {
        // El suelo es agua quieta: se reflejan el micro y su gente.
        c.save();
        c.globalAlpha = 0.34;
        c.translate(x, y + (ALTO_MICRO - 1) * u);
        c.scale(1, -1);
        micros.poner(c, atras, 0, -ALTO_MICRO * u);
        sentar(c, i, 0, -ALTO_MICRO * u, t);
        micros.poner(c, enElAgua, 0, -ALTO_MICRO * u);
        micros.ruedas(c, 0, -ALTO_MICRO * u, t);
        c.restore();
      } else {
        c.fillStyle = "rgba(10,6,20,.28)";
        c.fillRect(0, calle, m.ancho, u * 2);
        c.fillStyle = raya;
        for (let x = -((t * 620) % 200); x < m.ancho; x += 200) c.fillRect(Math.round(x), calle + 17 * u, 100, u * 2);
      }
      for (const { atras, delante, i, x } of seVe) {
        const salta = Math.round((Math.sin(t * 9 + i * 2) - 1) * 0.35 * u);
        // La sombra se apaga hacia los bordes, como en la espera.
        c.save();
        c.translate(x + 63 * u, y + (ALTO_MICRO - 1) * u);
        c.scale(1, 0.055);
        const sombra = c.createRadialGradient(0, 0, 0, 0, 0, 66 * u);
        for (const [donde, cuanto] of [[0, 0.5], [0.62, 0.36], [1, 0]] as const) sombra.addColorStop(donde, `rgba(20,10,32,${cuanto})`);
        c.fillStyle = sombra;
        c.fillRect(-66 * u, -66 * u, 132 * u, 132 * u);
        c.restore();
        micros.poner(c, atras, x, y + salta);
        const asientos = Array.from({ length: POR_MICRO }, (_, v) => i * POR_MICRO + v), saludan = asientos.filter((n) => n < s.participantes.length).slice(0, cabe);
        const turno = i === va ? Math.floor((dentro - 0.35) / ((cadaUno - 0.8) / Math.max(1, saludan.length))) : -1;
        const asomada = saludan[turno];
        sentar(c, i, x, y + salta, t, asomada);
        micros.poner(c, delante, x, y + salta);
        micros.stellar(c, i, x, y + salta);
        micros.ruedas(c, x, y, t);
        if (asomada === undefined) continue;
        const v = asomada % POR_MICRO, nace = rebota((dentro - 0.35 - turno * ((cadaUno - 0.8) / saludan.length)) / 0.18);
        const lado = ASOMADA, dx = Math.round(x + (VENTANILLA.x + v * VENTANILLA.paso + (VENTANILLA.ancho - lado / u) / 2) * u), dy = y + (VENTANILLA.y + VENTANILLA.alto) * u + salta - Math.round(lado * nace);
        c.save();
        c.beginPath();
        c.rect(dx - 8 * u, 0, lado + 16 * u, y + (VENTANILLA.y + VENTANILLA.alto) * u + salta);
        c.clip();
        c.drawImage(cara(asomada, lado), dx, Math.round(dy), lado, lado);
        c.restore();
        // El globo se escribe después, siempre del mismo tamaño, si la cabeza se ve. El letrero del destino, donde lo deja la cámara.
        const enAncho = (que: number): number => (que - fx) * z + m.ancho / 2, enAlto = (que: number): number => (que - fy) * z + m.alto / 2;
        const gx = enAncho(dx + lado / 2), gy = enAlto(dy - 14), letrero = { desde: enAncho(x + (LETRERO.x - 2) * u), hasta: enAncho(x + (LETRERO.x + LETRERO.ancho + 2) * u), arriba: enAlto(y + salta) };
        if (mira !== "ruedas" && mira !== "techo" && gx > 0 && gx < m.ancho) globos.push(() => globo(c, textos.hola(cortos[asomada] ?? ""), gx, gy, m, nace, letrero));
      }
      c.restore();
      for (const g of globos) g();
      const { px, lineas } = medirLugar(c, lugar.nombre, { ancho: m.ancho - 112, max: vertical ? 104 : 84, renglones: 1 });
      escribir(c, lineas[0] ?? "", 56, m.arriba + px * mezcla(0.4, 0.86, llega(t / 0.35)), px, { borde: COLOR.noche });
    },
    soltar() {
      for (const l of [...planos.map((p) => p.lienzo), ...vivos.flatMap((v) => v.cuadros)]) l.width = l.height = 0;
      micros.soltar();
    },
  };
}

/** El globo con el saludo, que nunca se sale de los costados. Donde taparía el letrero del destino se corre de él, como en la espera. */
function globo(c: Pincel, texto: string, x: number, sale: number, m: Medida, nace: number, letrero: { desde: number; hasta: number; arriba: number }): void {
  const { px, lineas } = medirLugar(c, texto, { ancho: m.ancho - 140, max: 38, renglones: 1 });
  const ancho = Math.ceil(medidor(c)(lineas[0] ?? "") * px) + 44, alto = px + 32, piso = m.arriba + 200;
  let x0 = Math.max(24, Math.min(m.ancho - 24 - ancho, x - ancho / 2)), y = Math.max(piso, sale);
  if (x0 < letrero.hasta && x0 + ancho > letrero.desde && y > letrero.arriba - 14) {
    // Va por encima. Con la cámara de cerca puede no entrar sin tapar el nombre del lugar: ahí se corre al costado, con la punta sobre quien saluda.
    const alLado = x < (letrero.desde + letrero.hasta) / 2 ? letrero.desde - 8 - ancho : letrero.hasta + 8;
    if (letrero.arriba - 14 >= piso) y = letrero.arriba - 14;
    else if (alLado >= 24 && alLado + ancho <= m.ancho - 24 && x >= alLado + 30 && x <= alLado + ancho - 30) x0 = alLado;
    else y = Math.max(m.arriba + alto, letrero.arriba - 14);
  }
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
