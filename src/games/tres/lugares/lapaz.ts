/** La Paz: la cordillera nevada de noche, la ladera de casas de ladrillo con sus ventanas prendidas, los edificios de colores y el teleférico. */
import { TAU } from "../gente/malla";
import { azar, Maqueta, onda } from "./maqueta";
import { farol, nevado, tejas, ventana } from "./piezas";
import type { LugarEnMaqueta } from "./lugares";

const LADRILLO = [0xd07a55, 0xc06a4a, 0xdb8c66, 0xb35f45, 0xe39f79] as const, PINTADA = [0x4fc3bd, 0xf08fb8, 0x8fa4f2, 0xf3c7a2] as const, CALAMINA = [0x9fb0dc, 0x86c2b4, 0xd98a86] as const;

/** Una casa de la ladera, de ladrillo o pintada, con lo que lleva en el techo. `frente` es el `z` de su pared. */
function casa(m: Maqueta, x: number, y: number, frente: number, w: number, h: number, s: () => number): void {
  const pintada = s() < 0.2, pared = pintada ? PINTADA[Math.floor(s() * 4)]! : LADRILLO[Math.floor(s() * 5)]!, d = 5;
  m.de(pared, { brillo: 0.5 }).bloque([x, y + h / 2 - 5, frente - d], [w / 2 - 0.25, h / 2 + 5, d], 0.8, 2);
  // Las losas de hormigón, que se ven entre piso y piso.
  if (!pintada) { m.de(0xcdbfc8, { brillo: 0.4 }); for (let b = 0; b < h - 2; b += 7) m.bloque([x, y + b + 0.2, frente - d], [w / 2, 0.5, d + 0.25], 0.3, 1); }
  const techo = s(), alto = y + h;
  if (techo < 0.3) tejas(m, x, alto - 0.4, frente + 0.7, w + 0.8, 7, 3.2, CALAMINA[Math.floor(s() * 3)]!, 0xc6d0ee, { cada: 1.7, hiladas: 1, grueso: 0.3 });
  else {
    m.de(pintada ? 0xfff0dc : 0xd9a98c, { brillo: 0.4 }).bloque([x, alto + 0.3, frente - d], [w / 2 + 0.2, 0.75, d + 0.45], 0.45, 1);
    if (techo > 0.72) m.de(s() < 0.5 ? 0x4a86e0 : 0x3a3560).tubo([[x + w * 0.2, alto + 0.8, frente - 5, 1.7], [x + w * 0.2, alto + 3.2, frente - 5, 1.7], [x + w * 0.2, alto + 4.6, frente - 5, 1.6]], 12, 7, 1, 0.12);
  }
  const n = Math.max(1, Math.floor((w - 1.6) / 5.2)), pisos = Math.max(1, Math.floor((h - 1.6) / 7));
  for (let p = 0; p < pisos; p++) for (let i = 0; i < n; i++) ventana(m, x + (i - (n - 1) / 2) * 5, y + 4.1 + p * 7, frente + 0.1, 2.9, 3.5, { luz: s() < 0.62 ? 0.75 + s() * 0.6 : 0, marco: pintada ? 0xfff0dc : 0xe9d5c6, vidrio: 0x2c2f5e, cruz: s() < 0.6 });
}

/** Un edificio de los de El Alto: colores fuertes, vidrios en arco y figuras en ángulo. */
function cholet(m: Maqueta, x: number, y: number, z: number, w: number, h: number, [a, b, c]: readonly [number, number, number]): void {
  const d = 6, pisos = Math.round((h - 6) / 9.5);
  m.de(a, { brillo: 0.9 }).bloque([x, y + h / 2 - 6, z - d], [w / 2, h / 2 + 6, d], 1.4, 3);
  for (let p = 0; p < pisos; p++) {
    const by = y + 3 + p * 9.5;
    m.de(b, { brillo: 0.9 }).bloque([x, by + 8.4, z - d], [w / 2 + 0.7, 0.75, d + 0.9], 0.6, 2);
    for (const l of [-1, 0, 1]) {
      const cx = x + l * w * 0.31, ancho = w * 0.115;
      m.de(c, { brillo: 0.9 }).tubo([[cx, by, z + 0.2, ancho + 0.9], [cx, by + 3, z + 0.2, ancho + 0.9], [cx, by + 7.6, z + 0.2, ancho + 0.9]], 16, 12, 0.22, 0.3);
      m.de(0xffab60, { prende: 1.05, brillo: 0.6 }).tubo([[cx, by + 0.7, z + 0.9, ancho], [cx, by + 3, z + 0.9, ancho], [cx, by + 6.8, z + 0.9, ancho]], 16, 12, 0.16, 0.3);
      m.de(c, { brillo: 0.9 }).bloque([cx, by + 3.6, z + 1.35], [0.25, 3, 0.2], 0.1, 1).bloque([cx, by + 3.1, z + 1.35], [ancho, 0.25, 0.2], 0.1, 1);
    }
    // Los rombos que van entre las ventanas.
    for (const l of [-1, 1]) m.grupo(() => { m.de(b, { brillo: 0.9 }).bloque([0, 0, 0], [1.25, 1.25, 0.6], 0.3, 1); m.de(c, { brillo: 0.9 }).bloque([0, 0, 0.45], [0.62, 0.62, 0.5], 0.2, 1); }, x + l * w * 0.155, by + 4, z + 0.2, [0, 0, 45]);
  }
  // Arriba, la casa del dueño, con su techo a dos aguas y en escalones.
  for (let i = 0; i < 3; i++) m.de([b, a, c][i]!, { brillo: 0.9 }).bloque([x, y + h + 1 + i * 2.4, z - d], [w * (0.42 - i * 0.11), 1.5, d - 0.6], 0.7, 2);
  m.de(0xffab60, { prende: 1.2 }).bola([x, y + h + 3, z - 0.4], [2, 2, 0.8], 14, 8);
}

/** La torre del teleférico: un caño gordo con sus dos brazos, uno para cada cable. */
function torre(m: Maqueta, x: number, y: number, z: number, hasta: number): void {
  m.de(0xe9ecff).tubo([[x, y, z, 2.7], [x, (y + hasta) / 2, z, 2.1], [x, hasta, z, 1.7]], 16, 10, 1, 0.03);
  for (const b of [hasta - 1.5, hasta - 18.5]) {
    m.de(0xf0444f).bloque([x, b, z], [7, 1, 1.4], 0.9, 2);
    for (const l of [-1, 1]) m.de(0x3a3560).tubo([[x + l * 3.4 - 2.6, b + 1.5, z + 1, 0.85], [x + l * 3.4, b + 1.9, z + 1, 0.95], [x + l * 3.4 + 2.6, b + 1.5, z + 1, 0.85]], 9, 6);
  }
}

export const lapaz: LugarEnMaqueta = {
  luz: {
    lejos: { cielo: [0xb3aeff, 1.7], suelo: [0xd08ad0, 1.6], sol: [0xffe3e6, 2.1], desde: [-95, 75, 60], blando: 0.05, aire: { tono: 0xa07ad8, de: -20, a: -100, poco: 0.1, mucho: 0.24 } },
    medio: { cielo: [0xb0a6ff, 1.75], suelo: [0xb070b8, 1.3], sol: [0xffd2cc, 1.75], desde: [-80, 90, 95], halo: { ancho: 2.4, cuanto: 0.42 }, aire: { tono: 0x8a66cc, de: -10, a: -120, mucho: 0.26 } },
  },
  lejos() {
    const m = new Maqueta(), s = azar(21), M = [0x6e6ad6, 0x7f76de, 0x6a5cc4] as const, N = 0xf4f3ff;
    // Las estrellas, chicas y gordas.
    for (let i = 0; i < 46; i++) m.de(s() < 0.5 ? 0xfff0dc : 0xc6c2ff, { prende: 1.6 }).bola([s(0, 320), s(66, 118) - 30, -120], s() < 0.2 ? 0.75 : 0.42, 7, 5);
    for (const [x, w, h, n, q, z] of [[30, 124, 66, 0.42, 3, -90], [116, 136, 82, 0.5, 7, -96], [206, 140, 76, 0.46, 12, -94], [288, 124, 70, 0.44, 19, -92]] as const) nevado(m, x, z, w, h, M[0], N, n, q);
    for (const [x, w, h, n, q, z] of [[72, 100, 54, 0.36, 5, -58], [160, 108, 60, 0.38, 9, -62], [248, 104, 56, 0.36, 14, -58], [324, 96, 50, 0.34, 23, -56]] as const) nevado(m, x, z, w, h, M[1], N, n, q);
    m.de(M[2], { brillo: 0.4 }).terreno((x, z) => 26 + onda(x, 3, 1) * 5 + onda(x, 7) * 2 + (z + 20) * 0.35, -44, 20, 128, 8);
    return m;
  },
  medio() {
    const m = new Maqueta(), s = azar(9), t = (): number => s(), filas = 5, FILA = 12.6;
    const piso = (x: number, z: number): number => Math.max(0, -z * (0.66 + 0.1 * onda(x, 1, 1.9) + 0.06 * onda(x, 2, 0.4)));
    m.de(0x8a4f58, { brillo: 0.3 }).terreno((x, z) => piso(x, z) - 1, -66, 8, 128, 12);
    for (let f = filas; f >= 0; f--) {
      const z = -f * FILA - 2;
      for (let x = s(0, 6), desde = x; x < desde + 320 - 6; ) {
        const w = Math.min(s(13, 21), desde + 320 - x), cx = x + w / 2, hueco = ([2, 3].includes(f) && Math.abs(cx - 150) < 24) || (f === 3 && Math.abs(cx - 290) < 20) || (f === 2 && Math.abs(cx - 40) < 18);
        if (!hueco && w > 8) casa(m, cx, piso(cx, z), z, w, s(10.5, 18.5), t);
        x += w + (s() < 0.25 ? 2.4 : 0.3);
      }
    }
    cholet(m, 150, piso(150, -28), -27, 35, 43, [0xf2478f, 0x26c2b4, 0xfff0dc]);
    cholet(m, 290, piso(290, -40), -39, 28, 25, [0x22b8c8, 0xff8b3d, 0xfff0dc]);
    cholet(m, 40, piso(40, -27), -26, 26, 34, [0x7a5cf0, 0xff8b3d, 0xfff0dc]);
    for (const x of [96, 214]) torre(m, x, piso(x, -58), -58, 95);
    for (let i = 0; i < 9; i++) { const f = 1 + (i * 3) % 4, x = 14 + i * 35.5, z = -f * FILA + 4.4; farol(m, x, piso(x, z), z, 9, 0x3a3560, { prende: 1.8 }); }
    // Los árboles de la plaza, abajo.
    for (let i = 0; i < 12; i++) { const x = i * 26.7 + s(0, 9), a = s(0, TAU); m.de(i % 2 ? 0x3f8f6a : 0x4fa678, { brillo: 0.5 }).bola([x, 4 + s(0, 2), 3], [4.6 + Math.sin(a), 4.8, 4], 14, 9); }
    return m;
  },
};
