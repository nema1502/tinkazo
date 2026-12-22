// Lo que hace falta alrededor de la gente para la foto: el lugar, la llama, la vela, el regalo, las gradas.
import * as THREE from "three";
import { Molde, type Pieza, type V3 } from "../../src/games/tres/gente/molde";
import { T, TONOS } from "../../src/games/tres/gente/colores";
import { franjas, Telar, type Franja } from "../../src/games/tres/gente/telar";

export const telar = new Telar();
const hexa = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
/** Una paleta para una cosa: los tonos que usa, por su nombre. */
export const paleta = (p: Partial<Record<string, number>>): number[] => Array.from({ length: TONOS }, (_, i) => (Object.entries(T).find(([, n]) => n === i)?.[0] ?? "") in p ? (p[Object.entries(T).find(([, n]) => n === i)![0]] as number) : 0xff00ff);

export function aMalla(p: Pieza, colores: number[], brillo = 0): THREE.Mesh {
  const L = telar.ancho, A = telar.alto, rgba = new Uint8Array(L * A * 4);
  telar.celdas.forEach((t, i) => rgba.set([...hexa(colores[t] ?? 0xff00ff), 255], i * 4));
  const tex = new THREE.DataTexture(rgba, L, A, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const g = new THREE.BufferGeometry(), uv = Float32Array.from(p.uv, (v, i) => v / 16 / (i % 2 ? A : L)), col = new Float32Array(p.n * 3);
  for (let i = 0; i < p.n; i++) col.fill((p.dato[i * 4 + 1] as number) / 255, i * 3, i * 3 + 3);
  g.setAttribute("position", new THREE.BufferAttribute(p.pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(p.nor, 4, true)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, color: new THREE.Color(1.18, 1.18, 1.18), emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.08 + brillo }));
  m.castShadow = m.receiveShadow = true;
  return m;
}
export const armar = (hacer: (m: Molde) => void): Pieza => { const m = new Molde(true); hacer(m); return m.cerrar([], []); };

const AGUAYO: readonly Franja[] = [[1, T.crema], [2, T.dos], [1, T.crema], ["triangulos", T.ropa, T.tres], [2, T.ropa], [1, T.crema], ["zigzag", T.dos, T.crema], [1, T.crema], [2, T.ropa], ["rombos", T.ropa, T.crema, T.tres], [2, T.ropa], [1, T.crema], [2, T.dos], [1, T.crema]];
export const ALTO_AGUAYO = AGUAYO.reduce((n, f) => n + (typeof f[0] === "number" ? f[0] : f[0] === "rombos" ? 5 : f[0] === "zigzag" ? 4 : 3), 0);
export const aguayo = (nombre: string, w: number, h = ALTO_AGUAYO) => telar.pano(`aguayo ${nombre}`, w, h, franjas(AGUAYO));

/** Una llama de juguete, con el lomo a la altura `LOMO`, mirando a +z. */
export const LOMO = 27;
export function llama(): Pieza {
  const guarda = telar.pano("llama manta", 58, 26, franjas(AGUAYO, 0));
  return armar((m) => {
    const acostada = (f: () => void): void => m.en([0, 20.5, 0], [Math.PI / 2, 0, 0], f);
    acostada(() => m.vuelta([[-17, 5, 4.6, 1], [-14.5, 8, 7, 0.6], [-6, 9, 7.4, 0], [6, 9, 7.6, 0], [13, 8, 7, -0.4], [16.5, 4.6, 4.6, -1]], T.pelo, { bisel: 0.5, abajo: T.pelo, arriba: T.pelo }));
    // El lomo con su manta.
    acostada(() => m.vuelta([[-10, 9.6, 8], [0, 9.8, 8.3], [10, 9.6, 8.1]], (_, c) => (c > 1 && c < 5 ? T.pelo : guarda), { bisel: 0.5 }));
    for (const [x, z, a] of [[-5.4, 11.4, 0.05], [5.4, 11.4, -0.08], [-5.4, -11.6, -0.06], [5.4, -11.6, 0.08]] as const) m.en([x, 15.5, z], [a, 0, 0], () => {
      m.vuelta([[-14, 2.2, 2.2], [-8.4, 2.3, 2.4], [-6.6, 3.4, 3.6], [1.6, 4, 4.4]], T.pelo, { lados: 6, bisel: 0.5 });
      m.vuelta([[-15.5, 2.7, 3.1, 0.4], [-13, 2.4, 2.6]], T.peloOsc, { lados: 6, bisel: 0.5, abajo: T.peloOsc, arriba: T.peloOsc });
    });
    m.en([0, 22, 13], [0.2, 0, 0], () => {
      m.vuelta([[-3, 6.4, 5.8, -1], [6, 5.4, 5], [12, 4.9, 4.6], [18.6, 5, 4.8, 0.6]], T.pelo, { bisel: 0.45, arriba: T.pelo });
      m.vuelta([[5.2, 5.9, 5.5], [8.2, 5.8, 5.4]], T.dos, { bisel: 0.45 });
      m.bola([0, 5, 5.6], 1.9, 2, 1.9, T.tres);
    });
    m.en([0, 42.4, 18.6], [0.06, 0, 0], () => {
      m.vuelta([[-4.6, 4.4, 4.6, 0], [-1.6, 5.6, 6, 0.4], [2.6, 5.6, 5.8, 0], [6, 4, 4, -0.4]], T.pelo, { bisel: 0.42, abajo: T.pelo, arriba: T.peloLuz });
      m.vuelta([[-4.4, 2.6, 3, 7.4], [-2.6, 3.3, 3.6, 7.8], [0.4, 3.1, 3.2, 7], [1.6, 2.2, 2, 6]], T.crema, { bisel: 0.42, abajo: T.crema, arriba: T.crema });
      m.placa([[-1.3, -0.6], [1.3, -0.6], [0, -1.9]].reverse() as [number, number][], 10.6, 11.6, T.tinta, T.tinta);
      for (const s of [-1, 1]) {
        m.placa([[s * 3.8 - 0.9, 0.4], [s * 3.8 + 0.9, 0.4], [s * 3.8 + 0.9, 3], [s * 3.8 - 0.9, 3]], 5, 6.15, T.tinta, T.tinta);
        m.placa([[s * 3.8 - 0.7, 1.8], [s * 3.8 + 0.1, 1.8], [s * 3.8 + 0.1, 2.7], [s * 3.8 - 0.7, 2.7]], 5.6, 6.3, T.blanco, T.blanco);
        m.tira([[s * 2.8, 4.6, -0.6], [s * 3.8, 9.4, -0.8], [s * 3.2, 14, 0]], [[2.8, 2], [3.4, 2], [0.6, 0.5]], [1, 0, 0], T.pelo);
        m.bola([s * 5.6, 5, 0.4], 1.6, 1.7, 1.6, s > 0 ? T.dos : T.tres);
      }
      m.bola([0, 7, 1.4], 3.4, 2.6, 3, T.peloLuz);
    });
    m.bola([0, 25, -17.6], 3.4, 3.6, 3.6, T.peloLuz);
  });
}
export const PALETA_LLAMA = paleta({ pelo: 0xf3dfc4, peloOsc: 0x5a3a2c, peloLuz: 0xfff1dc, crema: 0xfff4e4, tinta: 0x1d1230, blanco: 0xffffff, ropa: 0xe93d9c, dos: 0x00a896, tres: 0xff7a1a });

export const vela = (): Pieza => armar((m) => {
  m.vuelta([[-3.4, 2.4, 2.4], [-2, 3.2, 3.2], [-1.4, 2.8, 2.8]], T.tres, { lados: 6, bisel: 0.5, abajo: T.tres, arriba: T.dosOsc });
  m.vuelta([[-1.6, 1.7, 1.7], [4.6, 1.6, 1.6], [5.2, 1.1, 1.1]], T.crema, { lados: 6, bisel: 0.5, arriba: T.crema });
});
export const llamita = (): Pieza => armar((m) => { m.vuelta([[5.2, 0.3, 0.3], [6.6, 1.2, 1.2], [8, 0.9, 0.9], [10, 0.1, 0.1]], T.boca, { lados: 6, bisel: 0.5 }); });

/** Un regalo con su cinta y su moño; la base en y = 0. */
export const regalo = (lado = 17): Pieza => armar((m) => {
  const c = lado / 2, papel = telar.pano("regalo", 18, 15, (x, y) => ((x + y * 2) % 8 === 0 && y % 2 === 0 ? T.ropaDet : T.ropa)), tapa = telar.pano("regalo tapa", 72, 4, franjas([[1, T.crema], ["triangulos", T.dos, T.crema]]));
  m.vuelta([[0, c - 0.4, c - 0.4], [12.4, c, c]], papel, { bisel: 0.06, abajo: T.ropaOsc });
  m.vuelta([[12, c + 0.9, c + 0.9], [16, c + 0.9, c + 0.9]], tapa, { bisel: 0.06, abajo: T.dosOsc, arriba: T.dos });
  for (const [ry] of [[0], [Math.PI / 2], [Math.PI], [-Math.PI / 2]] as const) m.en([0, 0, 0], [0, ry, 0], () => m.placa([[-1.7, 0], [1.7, 0], [1.7, 16.3], [-1.7, 16.3]], c, c + 1.3, T.tres, T.tres));
  m.placa([[-1.7, 0]] as never, 0, 0, T.tres, T.tres);
  for (const ry of [0, Math.PI / 2]) m.en([0, 16.1, 0], [-Math.PI / 2, 0, ry], () => m.placa([[-1.7, -c], [1.7, -c], [1.7, c], [-1.7, c]], -0.2, 0.5, T.tres, T.tres));
  for (const s of [-1, 1]) m.tira([[0, 16.6, 0], [s * 4.4, 20.4, 0.6], [s * 7.4, 19, 0.4], [s * 4, 16.8, 0.2], [0, 16.8, 0]], [[2, 1.4], [4.2, 2], [4, 2], [3, 1.6], [1.4, 1]], [0, 0, 1], T.tres);
  m.bola([0, 17.6, 0], 2.1, 1.9, 2.1, T.tres);
});
export const PALETA_REGALO = paleta({ ropa: 0xe93d9c, ropaDet: 0xffb3dc, ropaOsc: 0xa82472, dos: 0x6c4ce0, dosOsc: 0x46309a, tres: 0x17c3b2, crema: 0xfff4e4 });

/** Un banderín de tela en su palito; se agarra a la altura 0. */
export const banderin = (): Pieza => armar((m) => {
  const tela = telar.pano("banderin", 18, 13, (x, y) => (y < 1 || y > 11 || x > 16 ? T.crema : Math.abs(((x + 1) % 8) - 4) + Math.abs(y - 6) < 4 ? (Math.abs(((x + 1) % 8) - 4) + Math.abs(y - 6) < 2 ? T.tres : T.crema) : T.ropa));
  m.vuelta([[-7, 0.6, 0.6], [22, 0.6, 0.6]], T.crema, { lados: 4, abajo: T.crema, arriba: T.crema });
  m.bola([0, 22.6, 0], 1.3, 1.3, 1.3, T.tres);
  const f = (x: number): V3[] => [[x, 9, Math.sin(x * 0.3) * 1.3], [x, 21, Math.sin(x * 0.3 + 0.5) * 1.3]], c = [0.4, 6, 12, 17.6].map(f);
  for (let i = 0; i < 3; i++) { const [a, d] = c[i]!, [b, e] = c[i + 1]!, u = i * 6, w = u + 6; m.cuadro(a!, b!, e!, d!, tela, [u, 13, w, 13, w, 0, u, 0]); m.cuadro(b!, a!, d!, e!, tela, [w, 13, u, 13, u, 0, w, 0]); }
});

/** Un cajón de madera con un almohadón tejido: el asiento queda en `alto`. */
export const cajon = (alto: number): Pieza => armar((m) => {
  const tablas = telar.pano("tablas", 80, 10, (x, y) => (y % 5 === 0 ? T.peloOsc : (x * 7 + (y / 5 | 0) * 13) % 41 === 0 ? T.peloOsc : T.pelo));
  m.vuelta([[0, 10, 8.4], [alto - 2.4, 10, 8.4]], tablas, { bisel: 0.06, arriba: T.pelo });
  m.vuelta([[alto - 2.6, 9.8, 8.2], [alto - 1.4, 10.8, 9.2], [alto, 9.6, 8]], telar.pano("almohadon", 76, 5, franjas([[1, T.crema], ["triangulos", T.dos, T.crema], [1, T.tres]])), { bisel: 0.16, arriba: T.dos, abajo: T.dosOsc });
});
export const PALETA_CAJON = paleta({ pelo: 0xb9794a, peloOsc: 0x7a4a2c, crema: 0xfff4e4, dos: 0xe93d9c, dosOsc: 0xa82472, tres: 0x00a896 });

/* ------------------------------------------------------------------------------------------------ el lugar */
export interface Lugar { escena: THREE.Scene; sol: THREE.DirectionalLight; hemi: THREE.HemisphereLight }
export const azar = (i: number, k = 0): number => { const v = Math.sin(i * 127.1 + k * 311.7 + 74.7) * 43758.5453; return v - Math.floor(v); };
const mezcla = (a: number, b: number, k: number): THREE.Color => new THREE.Color(a).lerp(new THREE.Color(b), k);
const CIELO = {
  tarde: { alto: [0x2f2766, 0x6a4688, 0xc05f86, 0xff9a62, 0xffc98e], hemi: [0xcfd4ff, 0x6a5a58, 1.35], sol: [0xffe2b8, 1.9], piso: 0x9b7fb4, bruma: 0xf3a47c, cerros: [[0xb0688f, 0x8a5486], [0x8c5490, 0x68427e], [0x64417f, 0x4a3370]], nieve: [0xfff0e2, 0xd9aebf], astro: 0xfff1e6 },
  noche: { alto: [0x080b26, 0x131a48, 0x232b66, 0x39438a, 0x5560ab], hemi: [0x9fb0ff, 0x4a4258, 1.5], sol: [0xcfd4ff, 1.9], piso: 0x4c549c, bruma: 0x4b559e, cerros: [[0x4a549c, 0x363f80], [0x363f82, 0x272e64], [0x252c60, 0x1a2048]], nieve: [0xdfe6ff, 0x98a4de], astro: 0xf7f8ff },
} as const;
function luces(escena: THREE.Scene, hemi: readonly [number, number, number], sol: readonly [number, number], alcance: number, desde: [number, number, number] = [-60, 90, 70]): Lugar {
  const h = new THREE.HemisphereLight(...hemi), s = new THREE.DirectionalLight(...sol);
  s.position.set(...desde); s.castShadow = true; s.shadow.mapSize.set(4096, 4096); s.shadow.bias = -0.0008; s.shadow.normalBias = 0.02;
  Object.assign(s.shadow.camera, { left: -alcance, right: alcance, top: alcance, bottom: -alcance, near: 1, far: 400 }); s.shadow.camera.updateProjectionMatrix(); escena.add(h, s, s.target);
  return { escena, sol: s, hemi: h };
}
/** Un cerro de pocas caras: la ladera que mira al sol, la que no, un filo entre las dos y la nieve arriba. */
function cerro(x: number, z: number, alto: number, ancho: number, [luz, sombra]: readonly [number, number], bruma: number, nieve: readonly [number, number] | null, n: number): THREE.Mesh {
  const v: number[] = [], c: number[] = [], filo = (azar(n, 1) - 0.35) * ancho * 0.3, pinta = (y: number, tono: number): THREE.Color => mezcla(bruma, tono, Math.min(1, 0.12 + y / alto * 1.25));
  const tri = (ps: [number, number][], tono: number, d = 0): void => { for (const [a, b] of ps) { v.push(x + a, b, z + d); const k = pinta(b, tono); c.push(k.r, k.g, k.b); } };
  const c1: [number, number] = [0, alto], b0: [number, number] = [-ancho, -6], b1: [number, number] = [filo, -6], b2: [number, number] = [ancho * (0.9 + azar(n, 2) * 0.3), -6], m1: [number, number] = [-ancho * (0.42 + azar(n, 3) * 0.12), alto * (0.44 + azar(n, 4) * 0.14)], m2: [number, number] = [ancho * (0.4 + azar(n, 5) * 0.14), alto * (0.4 + azar(n, 6) * 0.16)], claro = mezcla(luz, bruma, 0.22).getHex(), medio = mezcla(luz, sombra, 0.45).getHex();
  tri([b0, b1, m1], luz); tri([m1, b1, c1], claro); tri([b1, b2, m2], sombra); tri([b1, m2, c1], medio);
  if (nieve) { const t = 0.7, L = (p: [number, number], k: number): [number, number] => [p[0] * k, alto + (p[1] - alto) * k], s = 1 - t; tri([L(m1, s * 1.9), [filo * s * 0.7, alto * (t - 0.02)], c1], nieve[0], 0.4); tri([L(m1, s * 1.9), [L(m1, s * 1.9)[0] * 0.5, alto * (t - 0.13)], [filo * s * 0.7, alto * (t - 0.02)]], nieve[0], 0.4); tri([[filo * s * 0.7, alto * (t - 0.02)], L(m2, s * 1.7), c1], nieve[1], 0.4); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
}
export function lugar(hora: keyof typeof CIELO, { alcance = 34, astro = [-10, 6] as readonly [number, number], alto = 1 } = {}): Lugar {
  const P = CIELO[hora], escena = new THREE.Scene(), L = luces(escena, P.hemi as unknown as [number, number, number], P.sol as unknown as [number, number], alcance, [-76, 80, 72]);
  const g = new THREE.SphereGeometry(900, 48, 60), pos = g.getAttribute("position"), col: number[] = [], c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) { const k = Math.max(0, Math.min(0.999, pos.getY(i) / 900 / 0.34)) ** 0.85, f = (1 - k) * 4, j = Math.min(3, Math.floor(f)); c.setHex(P.alto[j]!).lerp(new THREE.Color(P.alto[j + 1]!), f - j); col.push(c.r, c.g, c.b); }
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); escena.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
  // El sol o la luna, entre los cerros.
  const disco = new THREE.Mesh(new THREE.CircleGeometry(hora === "noche" ? 11 : 15, 40), new THREE.MeshBasicMaterial({ color: P.astro, fog: false })); disco.position.set(astro[0] * 10, astro[1] * 10, -560);
  const halo = resplandor(hora === "noche" ? 0x9fb0ff : 0xffd9c0, hora === "noche" ? 0.5 : 0.7); if (hora === "tarde") halo.material.blending = THREE.NormalBlending; halo.scale.setScalar(hora === "noche" ? 120 : 190); halo.position.copy(disco.position).setZ(-559); escena.add(disco, halo);
  // El Illimani al fondo, con sus tres picos, y dos cordones más cerca.
  const pon = (x: number, z: number, a: number, w: number, capa: number, n: number, nieve = false): void => void escena.add(cerro(x, z, a * alto, w, P.cerros[capa]!, P.bruma, nieve ? P.nieve : null, n));
  for (const [i, [x, a, w]] of ([[-26, 58, 62], [22, 70, 66], [66, 54, 58]] as const).entries()) pon(x - 95, -500 + i * 3, a, w, 0, i + 1, true);
  for (let i = 0; i < 9; i++) pon(-260 + i * 66 + azar(i, 9) * 24, -400 + i * 1.5, 20 + azar(i, 8) * 20, 50 + azar(i, 7) * 22, 1, i + 20);
  for (let i = 0; i < 11; i++) pon(-240 + i * 48 + azar(i, 19) * 22, -300 + i * 1.5, 8 + azar(i, 18) * 10, 38 + azar(i, 17) * 16, 2, i + 40);
  if (hora === "noche") { const e: number[] = []; for (let i = 0; i < 240; i++) { const a = (azar(i, 30) - 0.5) * 1.5, h = 0.09 + azar(i, 31) * 0.4; e.push(Math.sin(a) * 800 * Math.cos(h), Math.sin(h) * 800, -Math.cos(a) * 800 * Math.cos(h)); } const eg = new THREE.BufferGeometry(); eg.setAttribute("position", new THREE.Float32BufferAttribute(e, 3)); escena.add(new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffffff, size: 4, sizeAttenuation: false, transparent: true, opacity: 0.85, fog: false }))); }
  const suelo = new THREE.Mesh(new THREE.CircleGeometry(700, 64), new THREE.MeshLambertMaterial({ color: P.piso })); suelo.rotation.x = -Math.PI / 2; suelo.receiveShadow = true; escena.add(suelo); escena.fog = new THREE.Fog(P.bruma, 95, 420);
  return L;
}
/** Un fondo liso de estudio, sin horizonte: el piso es solo la sombra. */
export function estudio(arriba: number, abajo: number, alcance = 20, sombra = 0.34): Lugar {
  const escena = new THREE.Scene(), L = luces(escena, [0xdcdcff, 0x8a7468, 1.45], [0xffecd0, 1.95], alcance), c = document.createElement("canvas"); c.width = 4; c.height = 512;
  const x = c.getContext("2d")!, g = x.createLinearGradient(0, 0, 0, 512), hx = (n: number): string => `#${n.toString(16).padStart(6, "0")}`; g.addColorStop(0, hx(arriba)); g.addColorStop(1, hx(abajo)); x.fillStyle = g; x.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; escena.background = t;
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ color: 0x2b1a55, opacity: sombra })); suelo.rotation.x = -Math.PI / 2; suelo.receiveShadow = true; escena.add(suelo);
  return L;
}
export function resplandor(color: number, fuerza = 1, dureza = 2): THREE.Sprite {
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d")!, g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, `rgba(255,255,255,${(1 - i / 10) ** dureza})`);
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color, opacity: fuerza, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
}
/** La sombra pegada a los pies, que en el juego también está: apoya a cada uno en el piso. */
export function pisada(x: number, y: number, z: number, r = 1.5): THREE.Mesh {
  const s = resplandor(0x150a2c, 0.62, 1.4), m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 1.5), new THREE.MeshBasicMaterial({ color: 0x150a2c, alphaMap: null, map: s.material.map, transparent: true, opacity: 0.6, depthWrite: false, fog: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 1; return m;
}
/** Una estrellita de cuatro puntas, en cuadritos. */
export function chispa(color: number, lado: number): THREE.Sprite {
  const c = document.createElement("canvas"); c.width = c.height = 11; const x = c.getContext("2d")!; x.fillStyle = "#fff"; for (let i = 0; i < 11; i++) { const g = i === 5 ? 1 : Math.abs(i - 5) < 2 ? 0 : 0; x.fillRect(5, i, 1, 1); x.fillRect(i, 5, 1, 1); if (Math.abs(i - 5) === 1) { x.fillRect(4, i, 3, 1); } void g; }
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color, transparent: true, depthWrite: false, fog: false })); s.scale.setScalar(lado); return s;
}
/** Un aguayo grande tendido en el piso, con las celdas más largas que anchas: visto casi al ras, se leen parejas. */
export function alfombra(ancho: number, z0: number, z1: number): THREE.Mesh {
  const F: readonly Franja[] = [[1, T.crema], [1, T.dos], [1, T.crema], [1, T.ropa], ["rombos", T.ropa, T.crema, T.tres], [1, T.ropa], [1, T.crema], [1, T.gorro], [1, T.crema]];
  const alto = F.reduce((n, f) => n + (typeof f[0] === "number" ? f[0] : f[0] === "rombos" ? 5 : f[0] === "zigzag" ? 4 : 3), 0), t = telar.pano("alfombra", 160, alto, (x, y) => franjas(F)(x, y));
  const m = aMalla(armar((q) => q.placa([[-ancho / 2, 0], [ancho / 2, 0], [ancho / 2, z1 - z0], [-ancho / 2, z1 - z0]], 0, 0.06, t, T.crema)), paleta({ ropa: 0xc92f84, dos: 0x553bb8, tres: 0xec7428, gorro: 0x0a8f83, crema: 0xf6e2cc })); m.rotation.x = -Math.PI / 2; m.position.z = z1; m.castShadow = false; return m;
}
