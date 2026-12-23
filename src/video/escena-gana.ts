/**
 * El final: quien ganó levanta su premio, su nombre entra letra por letra y abajo queda el QR para comprobarlo. Con varios, van
 * todos juntos, cada quien con lo suyo.
 */

import type { Clave } from "../personajes/clave";
import { medidas } from "../personajes/figuras";
import { lienzoDeFigura, lugarEnLienzo } from "../personajes/lienzo";
import { TONOS_GANA } from "../personajes/tonos";
import type { Dibujo } from "../premios-vivos/dibujos";
import { LADO } from "../premios-vivos/grilla";
import { pintarPremio } from "../premios-vivos/lienzo";
import { nombresParaGanar, RENGLON } from "./letra";
import { cartel, COLOR, entre01, escribir, llamita, llega, marca, medidor, medirLugar, mezcla, papelitos, parrafo, pintarFondo, premioSuelto, rebota, suave } from "./lienzo";
import { CUERPO, pararMuneco, type Munecos } from "./munecos";
import { gente } from "./publico";
import { TEXTOS_DEL_VIDEO } from "./textos";
import type { Escena, Medida, Pincel, SorteoDelVideo } from "./tipos";

const SEGUNDOS = 5;
/** Cuántos entran con su figura. El resto se cuenta. */
export const CABEN = 8;
/** Dónde empieza el cartel de quien ganó, en vertical, antes de hacerle lugar al QR. */
const PISO = 716;
/** Cuándo cae el premio en las manos, y cuándo entra el QR. */
const ATAJA = 0.26;
const QR_EN = 1.7;

export interface QrDelVideo {
  readonly canvas: HTMLCanvasElement;
}

/** Quien ganó con su premio, apoyado en `piso` y centrado en `x`, con sus celdas de `u` píxeles. `t` corre desde que aparece. */
type Dibujante = (c: Pincel, x: number, piso: number, u: number, t: number) => void;

/** El marco de quien levanta los brazos, y lo que le esconde el cartel: al bailar sube y baja sin despegarse. */
const MARCO = medidas("grande", "gana"), HUNDE = 4;

/** `desde`: de cuántas celdas de alto cae su premio. Es la misma figura que en la herramienta y en la foto, con sus mismos brazos. */
function ganador(cara: Clave | null, dibujo: Dibujo, desde: number, munecos: Munecos | null): Dibujante {
  return (c, x, piso, u, t) => {
    // Quieta, cada celda mide píxeles enteros. Mientras cambia de tamaño se achica la que sigue.
    const celda = Math.ceil(u - 0.01), e = (u / celda) * mezcla(0.6, 1, rebota(t / 0.26)), llego = entre01(t / ATAJA);
    const ritmo = (t - 0.7) * 6.4, baila = t > 0.7 ? Math.round(Math.sin(ritmo) * 1.4) : 0, brinca = t > 0.7 ? Math.round(Math.abs(Math.sin(ritmo)) * 2) : 0;
    const cede = t >= ATAJA && t < ATAJA + 0.2 ? Math.round(Math.sin(((t - ATAJA) / 0.2) * Math.PI) * 2) : 0, lado = (MARCO.alto + 1) * celda;
    // Las manos suben a encontrarse con el premio.
    const muneco = munecos?.gana(cara, ritmo / (4 * Math.PI));
    const persona = muneco ? null : lienzoDeFigura(cara, lado, { nivel: "grande", gesto: { sube: mezcla(0.3, 1, suave(llego)), brillo: true }, tonos: TONOS_GANA.oscuro });
    const L = lugarEnLienzo("grande", -lado / 2, -lado, lado), suyo = (LADO + 2) * Math.floor(L.lado / LADO), aire = (suyo - L.lado) / 2;
    c.save();
    c.translate(Math.round(x + baila * u), Math.round(piso + (HUNDE - brinca + cede) * u));
    c.scale(e, e);
    c.drawImage(premioSuelto(dibujo, suyo, t % 2.1 > 1.85 ? "cerrados" : "abiertos"), Math.round(L.x - aire), Math.round(L.y - aire - (1 - llego * llego) * desde * celda));
    if (persona) c.drawImage(persona, Math.round(-lado / 2), -lado);
    else if (muneco) {
      // Sus manos quedan justo debajo del premio, y los pies, detrás del cartel.
      const pisa = HUNDE * celda;
      c.shadowColor = "rgba(255,198,41,.72)";
      c.shadowBlur = 5 * celda;
      pararMuneco(c, muneco, 0, -pisa, (-(L.y + L.lado) - pisa) / CUERPO.manos);
      c.shadowBlur = 0;
    }
    c.restore();
  };
}

export function escenaDeQuienGano(s: SorteoDelVideo, m: Medida, caras: readonly (Clave | null)[], dibujos: readonly Dibujo[], qr: QrDelVideo | null, munecos: Munecos | null = null): Escena {
  const vertical = m.alto > m.ancho, textos = TEXTOS_DEL_VIDEO[s.idioma], van = s.ganaron.slice(0, CABEN), uno = van.length === 1;
  const nombres = nombresParaGanar(s.participantes, van.map((g) => g.persona)), cielo = dibujos[0] === "usdc";
  const fondo = { noche: cielo ? COLOR.cielo : COLOR.noche, luz: cielo ? COLOR.luzDelCielo : COLOR.amarillo, estrellas: cielo };
  // Con uno solo, la gente está detrás, a los dos costados. Con varios, abajo de todos.
  const tribuna = uno ? (vertical ? { x: 0, ancho: m.ancho, arriba: PISO - 256, abajo: PISO, medio: 196 } : { x: 0, ancho: 620, arriba: 470, abajo: m.alto, medio: 210 }) : vertical ? { x: 0, ancho: m.ancho, arriba: 1130, abajo: m.alto } : { x: 0, ancho: 780, arriba: 560, abajo: m.alto };
  const publico = gente(caras, tribuna, vertical || uno ? 6 : 5, s.ganaron.map((g) => g.persona), munecos);
  const columnas = van.length <= 3 ? van.length : van.length === 4 ? 2 : Math.ceil(van.length / 2), filas = Math.ceil(van.length / Math.max(1, columnas));
  const zona = vertical ? { x: 24, y: 264, ancho: m.ancho - 48, alto: 540 } : { x: 24, y: 120, ancho: 800, alto: 560 };
  const cadaX = zona.ancho / columnas, cadaY = zona.alto / filas, letra = Math.min(52, cadaX * 0.2, cadaY * 0.12), deNombre = letra * 2.2 + 12;
  const talla = uno ? (vertical ? 7 : 6) : Math.max(1, Math.floor(Math.min(cadaX / (MARCO.ancho * 0.93), (cadaY - deNombre) / (MARCO.alto - 2))));
  const figuras = van.map((g, i) => ganador(caras[g.persona] ?? null, dibujos[i] ?? "sorpresa", uno ? 60 : i < columnas ? 24 : 10, munecos));

  /** El renglón de arriba del nombre: Ganó, su premio en chico y cómo se llama. */
  const premio = (c: Pincel, x: number, y: number, px: number, ancho: number): void => {
    const g = van[0], base = y + px * 0.8;
    escribir(c, textos.gano, x, base, px, { color: COLOR.tinta });
    if (!g?.premio.trim()) return;
    const x1 = x + medidor(c)(textos.gano) * px + px * 0.35, lado = Math.round(px * 1.35);
    pintarPremio(c, dibujos[0] ?? "sorpresa", x1, y - px * 0.22, lado);
    const n = medirLugar(c, g.premio.trim(), { ancho: ancho - (x1 - x) - lado - px * 0.3, max: px, renglones: 2, alto: px * 1.5 }), alto = n.lineas.length * n.px * RENGLON;
    parrafo(c, n, x1 + lado + px * 0.3, n.lineas.length > 1 ? y + px * 0.45 - alto / 2 : base - n.px * 0.8 * RENGLON, { color: COLOR.tinta });
  };

  /** Comprobalo vos, la marca y el QR. `k` va de 0 a 1 mientras entra. En un lugar angosto va el QR debajo de lo escrito. */
  const comprobar = (c: Pincel, x: number, y: number, ancho: number, k: number): void => {
    if (k <= 0) return;
    const alto = 234, angosto = ancho < 500, lado = qr ? qr.canvas.width : 0, libre = ancho - (qr && !angosto ? alto + 28 : 0);
    c.save();
    c.translate(0, Math.round((1 - llega(k)) * 260));
    c.globalAlpha = entre01(k * 3);
    const titulo = medirLugar(c, textos.comprobalo, { ancho: libre, max: 58, renglones: 2 }), fin = parrafo(c, titulo, x, y + 2, { borde: fondo.noche });
    const n = medirLugar(c, qr ? textos.apunta : textos.enElSitio, { ancho: libre, max: 28, renglones: 1 }, 700);
    escribir(c, n.lineas[0] ?? "", x, fin + 32, n.px, { color: COLOR.gris, peso: 700, borde: fondo.noche });
    const [qx, qy] = angosto ? [x, fin + 56] : [x + ancho - alto, y];
    if (qr) {
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.roundRect(qx, qy, alto, alto, 22);
      c.fill();
      c.drawImage(qr.canvas, Math.round(qx + (alto - lado) / 2), Math.round(qy + (alto - lado) / 2));
    }
    // La marca y si fue Oficial o Prueba, siempre: si no entra, las dos se achican.
    const pie = angosto ? qy + alto + 78 : y + alto, sello = s.oficial ? textos.oficial : textos.prueba, w = medidor(c)(sello) * 24 + 28, deMarca = 74 + medidor(c)("TINKAZO") * 32 + 14;
    c.translate(x, pie);
    c.scale(Math.min(1, libre / (deMarca + w)), Math.min(1, libre / (deMarca + w)));
    llamita(c, 2, -60, 54);
    marca(c, 74, -22, 32);
    c.fillStyle = s.oficial ? COLOR.turquesa : COLOR.naranja;
    c.beginPath();
    c.roundRect(deMarca, -52, w, 38, 10);
    c.fill();
    escribir(c, sello, deMarca + 14, -25, 24, { color: COLOR.tinta });
    c.restore();
  };

  const conUno = (c: Pincel, t: number): void => {
    const nombre = nombres[0] ?? "", letras = Math.max(1, ((t - 0.12) / 0.5) * nombre.length);
    // Primero el nombre lo ocupa todo, y después hace lugar para el QR.
    const k = vertical ? suave((t - QR_EN + 0.15) / 0.4) : 0, u = vertical ? mezcla(talla, 5, k) : talla;
    const piso = vertical ? mezcla(PISO, 574, k) : m.alto, x = vertical ? 0 : 640, ancho = vertical ? m.ancho : m.ancho - 640 - 40;
    const cx = vertical ? m.ancho / 2 : 310, deY = vertical ? piso : 72, margen = vertical ? 48 : 36;
    publico(c, t, 0, vertical ? piso - PISO : 0);
    figuras[0]?.(c, cx, piso, u, t);
    const alto = vertical ? mezcla(344, 230, k) : 330, px = vertical ? mezcla(46, 34, k) : 42;
    if (vertical) {
      c.fillStyle = COLOR.canto;
      c.fillRect(0, piso, ancho, alto + 14);
      c.fillStyle = COLOR.amarillo;
      c.fillRect(0, piso, ancho, alto);
    } else {
      cartel(c, x, deY, ancho, alto, COLOR.amarillo, COLOR.canto);
    }
    premio(c, x + margen, deY + mezcla(26, 18, k), px, ancho - 2 * margen);
    const arriba = deY + mezcla(26, 18, k) + px * 1.24, cabe = { ancho: ancho - 2 * margen, renglones: 2 };
    const grande = medirLugar(c, nombre, { ...cabe, max: 230, alto: (vertical ? 344 : 330) - 100 });
    // Al achicarse conserva sus renglones, así ninguna palabra salta de lugar.
    const chico = Math.min(grande.px, 150, 158 / (grande.lineas.length * RENGLON)), lineas = { px: mezcla(grande.px, chico, k), lineas: grande.lineas };
    const sobra = deY + alto - 14 - arriba - lineas.lineas.length * lineas.px * RENGLON;
    parrafo(c, lineas, x + margen, arriba + Math.max(0, sobra / 2), { color: COLOR.tinta }, letras);
  };

  const conVarios = (c: Pincel, t: number): void => {
    publico(c, t, 0);
    const deMas = s.ganaron.length - van.length, x = vertical ? m.ancho / 2 : 56, y = vertical ? m.arriba + 62 : 96;
    const mas = deMas > 0 ? textos.yMas(deMas) : "", mide = medidor(c)(textos.ganaron) * 78 + (mas ? 22 + medidor(c)(mas) * 40 : 0), e = Math.min(1, (vertical ? m.ancho - 48 : 780) / mide);
    const x0 = vertical ? x - (mide * e) / 2 : x;
    escribir(c, textos.ganaron, x0, y, 78 * e, { color: COLOR.amarillo, borde: fondo.noche });
    if (mas) escribir(c, mas, x0 + (medidor(c)(textos.ganaron) * 78 + 22) * e, y, 40 * e, { borde: fondo.noche });
    // Todos los nombres del mismo tamaño: ninguno pesa más que otro.
    const letraDeTodos = Math.min(...nombres.map((n) => medirLugar(c, n, { ancho: cadaX - 24, max: letra, renglones: 2 }).px)), carteles = nombres.map((n) => medirLugar(c, n, { ancho: cadaX - 24, max: letraDeTodos, renglones: 2 }));
    const altoCartel = Math.max(...carteles.map((n) => n.lineas.length)) * letraDeTodos * RENGLON + 12;
    van.forEach((_, i) => {
      const f = Math.floor(i / columnas), enFila = Math.min(columnas, van.length - f * columnas), cx = zona.x + zona.ancho / 2 + ((i % columnas) - (enFila - 1) / 2) * cadaX;
      const altoFigura = MARCO.alto * talla, sobra = Math.max(0, cadaY - altoFigura - deNombre), piso = Math.round(zona.y + f * cadaY + sobra / 2 + altoFigura), suyo = t - i * 0.12;
      if (suyo < 0) return;
      figuras[i]?.(c, cx, piso, talla, suyo);
      const n = carteles[i], w = cadaX - 8;
      cartel(c, cx - w / 2, piso, w, altoCartel, COLOR.amarillo, COLOR.canto, 14, 6);
      if (n) parrafo(c, n, cx, piso + (altoCartel - n.lineas.length * n.px * RENGLON) / 2, { color: COLOR.tinta, al: "center" }, Math.max(1, (suyo / 0.4) * (nombres[i]?.length ?? 0)));
    });
  };

  return {
    segundos: SEGUNDOS,
    dibujar(c, t) {
      const cx = vertical ? m.ancho / 2 : uno ? 310 : zona.x + zona.ancho / 2, cy = vertical ? 400 : 320;
      pintarFondo(c, m, { ...fondo, x: cx, y: cy }, t);
      const [qx, qy, qAncho] = vertical ? [40, 826, m.ancho - 80] : uno ? [660, 442, 580] : [870, 150, 370];
      papelitos(c, m, t, { x: cx, y: cy + 60 }, t > QR_EN ? { x: qx, y: qy, ancho: qAncho, alto: vertical || uno ? 234 : 470 } : undefined);
      (uno ? conUno : conVarios)(c, t);
      // Recién cuando el cartel le hizo lugar.
      const k = (t - QR_EN - (vertical && uno ? 0.2 : 0)) / 0.35;
      comprobar(c, qx, qy, qAncho, k);
      // El golpe: un destello corto que deja ver a quien ganó.
      if (t < 0.16) {
        c.globalAlpha = 0.85 * (1 - llega(t / 0.16));
        c.fillStyle = "#fff6e9";
        c.fillRect(0, 0, m.ancho, m.alto);
        c.globalAlpha = 1;
      }
    },
  };
}
