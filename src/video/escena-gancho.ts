/**
 * El gancho: el premio cae hacia la cámara en cámara lenta, pega en el piso y todo tiembla. Encima, una palabra por golpe:
 * ¿Quién se lo lleva? Desde el primer cuadro, que es la miniatura en un chat, ya se lee la pregunta y se ve el premio.
 */

import { Mesh, PerspectiveCamera } from "three";
import type { Clave } from "../personajes/clave";
import type { Dibujo } from "../premios-vivos/dibujos";
import { DURA, PALABRAS_EN, PEGA } from "./compas";
import { conCuerpo, contorno, etiqueta, golpeDeLetra } from "./letrero";
import { azar, COLOR, entre01, escribir, medirLugar, mezcla, suave } from "./lienzo";
import { armarArena, armarGente, armarGolpe, encuadrar, tela, temblor, type LugarDeLaGente, type Plato } from "./plato";
import { TEXTOS_DEL_VIDEO } from "./textos";
import type { Escena, Medida, Pincel, SorteoDelVideo } from "./tipos";
import { cuerpoDelPremio } from "./voxel";

/** Cuántos premios caen, como mucho, y cuándo pega cada uno: el del medio, con el golpe. */
const CAEN = [PEGA, PEGA - 0.25, PEGA + 0.12] as const;
/** Lo que falta de la caída, de 1 a 0: casi flota y al final se desploma. */
const falta = (k: number): number => 1 - (0.34 * k + 0.66 * k ** 7);

export function escenaDelGancho(s: SorteoDelVideo, p: Plato, caras: readonly (Clave | null)[], dibujos: readonly Dibujo[]): Escena {
  const m = p.medida, vertical = m.alto > m.ancho, textos = TEXTOS_DEL_VIDEO[s.idioma], camara = new PerspectiveCamera();
  const arena = armarArena(p, { cenit: "#0d0822", medio: "#2b1459", horizonte: "#c23a83", piso: "#6c4ce0", haces: [COLOR.lila, COLOR.magenta, COLOR.turquesa] });
  const varios = dibujos.length > 1, u = varios ? 5.4 : 6.6, premios = dibujos.slice(0, 3).map((d, i) => {
    const malla = new Mesh(p.guardar(cuerpoDelPremio(d)), tela(p));
    malla.scale.setScalar(u * (i ? 0.72 : 1));
    malla.castShadow = true;
    arena.escena.add(malla);
    return { malla, x: [0, -66, 66][i] ?? 0, z: [36, -14, -14][i] ?? 0, en: CAEN[i] ?? PEGA };
  });
  // Atrás, tres filas mirando para acá. Adelante, de espaldas y a contraluz, los que están mirando lo mismo que vos.
  const lugares: LugarDeLaGente[] = [];
  const columnas = vertical ? 7 : 13;
  for (let f = 0; f < 3; f++) for (let i = 0; i < columnas; i++) lugares.push({ x: (i - (columnas - 1) / 2) * 42 + (f % 2) * 21, y: f * 17, z: -96 - f * 34, talla: 0.78, tono: ["#ffffff", "#c4b4e8", "#8a78bd"][f] ?? "#ffffff" });
  const publico = armarGente(p, caras, lugares), delante = armarGente(p, [], Array.from({ length: vertical ? 5 : 9 }, (_, i) => ({ x: (i - (vertical ? 2 : 4)) * (vertical ? 34 : 38), y: vertical ? -8 : -14, z: 178 + (i % 2) * 14, talla: 0.52, tono: "#33225e", deEspaldas: true })));
  const golpe = armarGolpe(p, COLOR.lila);
  arena.escena.add(publico.grupo, delante.grupo, golpe.grupo);
  const nombres = [...new Set(s.ganaron.map((g) => g.premio.trim()).filter(Boolean))], premio = s.ganaron.length > 1 ? textos.premios(s.ganaron.length) : nombres[0] ?? "";
  const palabras = textos.quien(s.ganaron.length);

  return {
    segundos: DURA.gancho,
    dibujar(c, t) {
      const pego = t - PEGA, tras = Math.max(0, pego);
      arena.mover(t, pego > 0 ? 1 : 0.35 + 0.3 * t);
      arena.contra.intensity = 90_000 * (pego > 0 ? 1 + 3 * Math.exp(-7 * tras) : 0.7);
      premios.forEach(({ malla, x, z, en }, i) => {
        const k = entre01(t / en), y = 205 * falta(k), d = t - en, rebote = d > 0 ? 22 * Math.exp(-4.2 * d) * Math.abs(Math.sin(d * 9)) : 0, baila = d > 0.45 ? Math.abs(Math.sin(d * Math.PI * 2)) * 7 : 0;
        const aplasta = d > 0 ? 0.3 * Math.exp(-9 * d) * Math.cos(d * 27) : -0.08 * k;
        malla.position.set(x * (1 + 0.25 * (1 - k)), y + rebote + baila, mezcla(z + 62, z, k));
        // Gira despacio en el aire y cae de frente. Después se menea.
        malla.rotation.set((1 - k) * 0.35, (1 - k) * (i % 2 ? 0.9 : -0.62) + Math.sin(k * Math.PI) * 0.5 + (d > 0 ? Math.sin(d * 6.3) * 0.32 : 0), (1 - k) * (i % 2 ? -0.5 : 0.42));
        const e = u * (i ? 0.72 : 1);
        malla.scale.set(e * (1 + aplasta * 0.7), e * (1 - aplasta), e * (1 + aplasta * 0.7));
      });
      golpe.mover(0, 36, pego / 0.62);
      publico.mover(t, PEGA);
      delante.mover(t + 3, PEGA + 3, 0.6);
      // La cámara cae con el premio, que queda siempre debajo de la pregunta: lo que sube es el mundo. Al final, el piso.
      const [a, b] = temblor(pego, 9, 0.5), entra = suave(t / PEGA), sigue = tras / (DURA.gancho - PEGA), alza = premios[0]?.malla.position.y ?? 0, mide = 16 * u, cerca = mezcla(0.82, 1, entra) + 0.07 * suave(sigue);
      const en = vertical ? { x: varios ? 30 : 110, y: 628, ancho: varios ? 660 : 500, alto: 372 } : { x: 70, y: 180, ancho: 560, alto: 400 };
      encuadrar(camara, m, { mira: [0, mide / 2 + alza * (pego > 0 ? 0.25 : 1), 36], ancho: (varios ? 190 : mide) / cerca, alto: mide / cerca, en, lente: 42, gira: pego > 0 ? mezcla(-7, 12, sigue) : mezcla(16, -7, entra), sube: pego > 0 ? mezcla(7, 13, sigue) : mezcla(-16, 7, entra), cae: pego > 0 ? mezcla(2, -2, sigue) : mezcla(-7, 2, entra), tiembla: [a, b] });
      p.pintar(c, arena.escena, camara, 0.55);
      if (pego < 0) velocidad(c, m, t, suave(t / PEGA));
      if (pego > 0 && pego < 0.12) {
        c.globalAlpha = 0.5 * (1 - pego / 0.12);
        c.fillStyle = "#fff6e9";
        c.fillRect(0, 0, m.ancho, m.alto);
        c.globalAlpha = 1;
      }
      const ancho = vertical ? m.ancho - 70 : 620, cx = vertical ? m.ancho / 2 : 930, arriba = vertical ? m.arriba + 52 : 130;
      const px = Math.min(...palabras.map((x) => medirLugar(c, x, { ancho, max: vertical ? 136 : 150, renglones: 1 }).px));
      if (s.evento.trim()) {
        const n = medirLugar(c, s.evento.trim(), { ancho: vertical ? 620 : 600, max: vertical ? 40 : 38, renglones: 1 }, 800);
        escribir(c, n.lineas[0] ?? "", cx, arriba - 14, n.px, { al: "center", peso: 800, color: COLOR.luzDelCielo, borde: COLOR.noche });
      }
      palabras.forEach((texto, i) => {
        const y = arriba + (i + 0.82) * px * (vertical ? 0.97 : 1.04) + a * 0.5, suyo = t - (PALABRAS_EN[i] ?? 0), giro = [-0.035, 0.025, -0.03][i] ?? 0;
        if (suyo < 0) contorno(c, texto, cx, y, px, 0.5, giro);
        // La primera ya está puesta en el primer cuadro: es la miniatura.
        else if (i === 0 && suyo < 0.02) conCuerpo(c, texto, cx, y, px, {});
        else golpeDeLetra(c, texto, cx, y, px, i ? suyo : suyo + 0.1, { giro, ...(i === 2 && { color: COLOR.crema, canto: COLOR.magenta }) });
      });
      if (premio) {
        const n = medirLugar(c, premio, { ancho: vertical ? 560 : 460, max: 50, renglones: 1 });
        etiqueta(c, n.lineas[0] ?? "", vertical ? m.ancho / 2 : 380, vertical ? m.alto - m.abajo - 32 : m.alto - 80, n.px, t - PEGA - 0.12, { color: COLOR.turquesa, tinta: COLOR.tinta, giro: 0.02 });
      }
    },
  };
}

/** Las rayas que pasan para arriba mientras el premio cae. Afuera de todo: no tapan ni la pregunta ni el premio. */
function velocidad(c: Pincel, m: Medida, t: number, fuerza: number): void {
  c.save();
  c.globalCompositeOperation = "lighter";
  c.fillStyle = COLOR.lila;
  for (let i = 0; i < 26; i++) {
    const lado = i % 2 ? 1 : -1, x = m.ancho / 2 + lado * m.ancho * (0.3 + 0.2 * azar(i, 31)), largo = 90 + 240 * azar(i, 32) * fuerza, y = m.alto + largo - ((azar(i, 33) * (m.alto + 2 * largo) + t * (500 + 1900 * fuerza)) % (m.alto + 2 * largo));
    c.globalAlpha = (0.08 + 0.26 * fuerza) * azar(i, 34);
    c.fillRect(Math.round(x), Math.round(y - largo), 3 + Math.round(4 * azar(i, 35)), Math.round(largo));
  }
  c.restore();
}
