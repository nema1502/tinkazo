import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry,
  InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, SphereGeometry, type Material, type Texture,
} from "three";
import { hash } from "./ids";
import { Basura, type Motor3D } from "./motor";
import { armarCielo } from "./wheel-3d-cielo";
import { HORAS, luzAOscuras, luzDeLaHora, mezcla, type Lampara } from "./wheel-3d-hora";
import { alLejos, armarLoLejano } from "./wheel-3d-lejos";
import { crearOla, prendido, turnoDe } from "./wheel-3d-ola";
import { LIBRE_DE_LA_RUEDA, pisoDe, seVe, type Plano, type Tribuna } from "./wheel-3d-plano";
import { armarPuesto, telaDeAguayo, type Colores } from "./wheel-3d-puestos";
import { Taller, entre, lugar, texturaPiedra, type LuzEn, type Punto } from "./wheel-3d-taller";

/**
 * La kermés donde está la ruleta: una plaza de La Paz con el Illimani nevado al fondo, las laderas llenas de casas, las cabinas del
 * teleférico cruzando despacio, los puestos de api con pastel y de peluches con sus toldos, los focos colgados y los banderines.
 *
 * Todo está dos veces, a oscuras y prendido, y la ola (`wheel-3d-ola.ts`) lleva de uno al otro, de la rueda a los cerros.
 *
 * Es solo el lugar: no sabe nada del sorteo. Se arma una vez para la forma de la pantalla (`Plano`), con las dos luces ya calculadas en
 * cada vértice (`wheel-3d-taller.ts`), y se mueve con la hora. Las gradas van aparte: si se suma alguien, la plaza queda como está.
 * Medido en radios de la rueda.
 */

export interface OpcionesKermes {
  oscuro: boolean;
  /** Los colores de la casa: los toldos, los banderines y las telas. */
  acentos: readonly number[];
  madera: Texture | null;
  brillo: Texture | null;
}

export interface Kermes {
  readonly grupo: Group;
  readonly luz: LuzEn;
  /** Cambia las gradas por las de otra cantidad de gente. */
  gradas(tribuna: Tribuna): void;
  /** Un cuadro: la hora, cuánta ciudad está prendida (de 0 a 1), dónde está la cámara y cuánto mide un radio en la escena. */
  mover(t: number, prendida: number, camara: readonly [number, number, number], k: number): void;
  soltar(): void;
}

export interface ComoSePrende {
  /** Trae los dos colores en cada vértice: la ola la hace el sombreador. */
  ola?: boolean;
  /** En qué parte de la ola le toca. Sin decirlo, sale de la distancia de cada vértice, o es el de los puestos. */
  turno?: number;
  /** De qué color se tiñe con la ciudad a oscuras, si no trae los dos colores. */
  aOscuras?: number;
}
/** Un material de la kermés, que se prende con la ola. */
export type CrearMaterial = (extra: ConstructorParameters<typeof MeshBasicMaterial>[0], como?: ComoSePrende) => MeshBasicMaterial;

/** Un cable que cuelga de `a` a `b`, con `cae` de panza: dónde pasa a la parte `u` del camino. */
const cuelga = (a: Punto, b: Punto, cae: number, u: number): Punto => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - cae * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u];
const parte = (v: number): number => ((v % 1) + 1) % 1;
const COLOR_FOCO = [0xffdf9e, 0xffc77a, 0xffe9c2, 0xffb58a] as const;

/**
 * Arma la kermés de a partes: en cada `yield` se puede dibujar un cuadro y seguir después. De una sola vez tarda más de lo que dura un
 * cuadro, y la pantalla se quedaba quieta. Si se la deja por la mitad (`return`), suelta lo que ya tenía.
 */
export function* armarKermes(motor: Motor3D, p: Plano, tribuna: Tribuna, o: OpcionesKermes): Generator<void, Kermes> {
  const B = new Basura(), G = new Basura();
  let entera = false;
  try {
    const kermes = yield* porPartes(motor, p, tribuna, o, B, G);
    entera = true;
    return kermes;
  } finally {
    if (!entera) for (const x of [B, G]) x.vaciar();
  }
}

function* porPartes(motor: Motor3D, p: Plano, tribuna: Tribuna, o: OpcionesKermes, B: Basura, G: Basura): Generator<void, Kermes> {
  const H = HORAS[o.oscuro ? "oscuro" : "claro"], noche = o.oscuro, suelo = pisoDe(p, tribuna);
  const grupo = new Group();
  const [magenta = 0xe93d9c, naranja = 0xff7a1a, teal = 0x00a896, , violeta = 0x6c4ce0] = o.acentos;
  const colores: Colores = { magenta, naranja, teal, violeta, crema: 0xf8ecd2, madera: H.madera, noche };
  const { crema } = colores;
  const cable = noche ? 0x2a1c38 : 0x5a4636;

  const ola = crearOla(), DE_LOS_PUESTOS = turnoDe(4.5);
  /** Lo que no trae los dos colores en el vértice: con qué se tiñe a oscuras y cuándo le toca. */
  const tenidos: { m: MeshBasicMaterial; turno: number; prendido: Color; aOscuras: Color }[] = [];
  const mat: CrearMaterial = (extra, como = {}) => {
    const m = B.add(new MeshBasicMaterial({ fog: false, ...extra }));
    if (como.ola) return ola.vestir(m, como.turno);
    tenidos.push({ m, turno: como.turno ?? DE_LOS_PUESTOS, prendido: m.color.clone(), aOscuras: m.color.clone().multiply(new Color(como.aOscuras ?? (noche ? 0x3f4a86 : 0x8592c4))) });
    return m;
  };

  /* --------------------------------------------------------------------- la luz */
  const lamparas: Lampara[] = [];
  const luz = luzDeLaHora(H, lamparas), aOscuras = luzAOscuras(H);
  const fondoZ = p.alta ? -5.2 : -4.5, v = seVe(p, fondoZ), ANCHO = p.alta ? 2.5 : 2.7;
  const izq = Math.min(-LIBRE_DE_LA_RUEDA - 1.25, v.x0 + (p.alta ? 0.35 : 1.45)), der = Math.max(LIBRE_DE_LA_RUEDA + 1.25, v.x1 - (p.alta ? 0.35 : 1.45));
  if (noche) {
    for (const x of [izq, der]) lamparas.push({ p: [x, suelo + 1.95, fondoZ + 0.35], c: [1.9, 1.12, 0.52], r: 1.15 });
    // Los focos colgados, de a tramos, y el resplandor de la rueda en el piso.
    for (const s of [-1, 1]) lamparas.push({ p: [2.1 * s, 1.35, -1.6], c: [0.95, 0.6, 0.32], r: 1.9 }, { p: [5 * s, 1.2, -8], c: [0.9, 0.55, 0.3], r: 2 });
    lamparas.push({ p: [0, suelo + 1.3, 1.1], c: [1.25, 0.8, 0.46], r: 1.6 });
  }

  const liso = new Taller(luz, aOscuras), tabla = new Taller(luz, aOscuras);
  const listo = (t: Taller, w: number, h: number, d: number, x: number, y: number, z: number, color: number): void => void t.pieza(new BoxGeometry(w, h, d), color, { en: lugar(x, y, z) });
  const palo = (t: Taller, a: Punto, b: Punto, g: number, color: number): void => void t.pieza(new CylinderGeometry(0.5, 0.5, 1, 6), color, { en: entre(a, b, g), suave: true });

  /* --------------------------------------------------------------------- los puestos */
  const focos: { p: Punto; color: number; r: number }[] = [];
  const humo: Punto[] = [];
  const globos: { p: Punto; r: number; color: number }[] = [];
  const raizGlobos: Punto = [der - ANCHO / 2 - 0.12, suelo + 1.05, fondoZ + 0.72];
  for (let i = 0; i < 9; i++) globos.push({ p: [raizGlobos[0] + (i ? 0.24 * Math.cos(i * 2.4) : 0), suelo + 2.05 + 0.2 * Math.floor(i / 3) + 0.1 * hash(i, 581), raizGlobos[2] + 0.16 * Math.sin(i * 2.4)], r: 0.17, color: [magenta, 0xffb03a, teal, 0xff6b6b, violeta][i % 5] ?? magenta });
  const alSalir = { foco: (q: Punto) => void focos.push({ p: q, color: 0xffd9a0, r: 0.055 }), humo: (q: Punto) => void humo.push(q), taza: (q: Punto, r: number, color: number) => void globos.push({ p: q, r, color }) };
  armarPuesto(liso, tabla, colores, { x: izq, z: fondoZ, suelo, ancho: ANCHO, toldo: magenta, que: "api" }, alSalir);
  yield;
  armarPuesto(liso, tabla, colores, { x: der, z: fondoZ, suelo, ancho: ANCHO, toldo: teal, que: "premios" }, alSalir);
  yield;
  // Otros puestos más atrás, con sus toldos.
  const atras = seVe(p, -9.5), filaDeAtras = p.alta ? [0.2, 0.5, 0.8] : [0.1, 0.3, 0.5, 0.7, 0.9];
  for (const [i, u] of filaDeAtras.entries()) {
    armarPuesto(liso, tabla, colores, { x: atras.x0 + (atras.x1 - atras.x0) * u, z: -9.6 - (i % 2) * 0.9, suelo, ancho: 2.1, toldo: [0x3568c9, naranja, 0x3568c9, violeta, naranja][i] ?? naranja, que: "fondo" }, alSalir);
    yield;
  }

  yield;

  /* ------------------------------------------------------------ el sostén de la rueda */
  // La tarima donde está plantada, las dos patas en A, el travesaño, el puntal de atrás y el eje.
  const ZP = -0.46, abre = p.alta ? 1.12 : 0.98, pie = suelo + 0.1, yT = suelo + (0.1 - suelo) * 0.3;
  listo(tabla, 2.6, 0.1, 1.5, 0, suelo + 0.05, -0.62, mezcla(H.madera, 0x4a2a16, 0.12));
  telaDeAguayo(liso, colores, -1.28, 1.28, suelo + 0.012, suelo + 0.09, 0.136);
  for (const s of [-1, 1]) {
    tabla.pieza(new BoxGeometry(1, 1, 1), H.madera, { en: entre([s * abre, pie, ZP], [s * 0.02, 0.1, ZP], 0.13, 0.11), veta: "y" });
    listo(tabla, 0.34, 0.09, 0.4, s * abre, pie + 0.045, ZP, mezcla(H.madera, 0x2a140a, 0.3));
    for (const dy of [0.28, 0.08]) liso.pieza(new SphereGeometry(0.026, 6, 5), 0xcfa552, { en: lugar(s * (abre - 0.06), pie + dy, ZP + 0.06), suave: true });
  }
  listo(tabla, abre * 1.5, 0.09, 0.08, 0, yT, ZP + 0.02, H.madera);
  tabla.pieza(new BoxGeometry(1, 1, 1), mezcla(H.madera, 0x2a140a, 0.25), { en: entre([0, pie, -1.25], [0, 0, ZP - 0.05], 0.1), veta: "y" });
  liso.pieza(new CylinderGeometry(0.075, 0.075, 0.34, 12), 0x5a5560, { en: lugar(0, 0, -0.36, Math.PI / 2), suave: true });

  yield;

  /* ------------------------------------------------------------ los focos colgados y los banderines */
  const cumbre: Punto = p.alta ? [0, 2.75, -1.1] : [0, 2.25, -1.1], e1 = seVe(p, -3.4), e2 = seVe(p, -7);
  const puntas: Punto[] = p.alta
    ? [[e1.x0 - 0.12, 1.5, -3.4], [e1.x1 + 0.12, 1.5, -3.4], [e2.x0 + 0.5, 2.1, -7], [e2.x1 - 0.5, 2.1, -7]]
    : [[e1.x0 + 0.25, 0.95, -3.4], [e1.x1 - 0.25, 0.95, -3.4], [e2.x0 + 1.5, 1.55, -7], [e2.x1 - 1.5, 1.55, -7]];
  const [p0, p1, p2, p3] = puntas as [Punto, Punto, Punto, Punto];
  const cables: [Punto, Punto, number][] = [...puntas.map((q): [Punto, Punto, number] => [cumbre, q, 0.36]), [p0, p2, 0.28], [p1, p3, 0.28], [p2, p3, 0.5]];
  const alambre = (q: Punto, r: Punto, g: number): void => void liso.cuadro([q[0], q[1] - g, q[2]], [r[0], r[1] - g, r[2]], [r[0], r[1] + g, r[2]], [q[0], q[1] + g, q[2]], cable, true);
  for (const q of puntas) {
    palo(tabla, [q[0], suelo, q[2]], [q[0], q[1] + 0.06, q[2]], 0.09, H.madera);
    liso.pieza(new SphereGeometry(0.075, 8, 6), 0xcfa552, { en: lugar(q[0], q[1] + 0.1, q[2]), suave: true });
  }
  for (const [a, b, cae] of cables) {
    const n = Math.max(6, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.42)), TR = n * 2;
    for (let i = 0; i < TR; i++) alambre(cuelga(a, b, cae, i / TR), cuelga(a, b, cae, (i + 1) / TR), 0.008);
    for (let i = 1; i < n; i++) {
      const q = cuelga(a, b, cae, i / n);
      liso.cuadro([q[0] - 0.014, q[1] - 0.045, q[2]], [q[0] + 0.014, q[1] - 0.045, q[2]], [q[0] + 0.014, q[1], q[2]], [q[0] - 0.014, q[1], q[2]], 0x33241f, true);
      focos.push({ p: [q[0], q[1] - 0.075, q[2]], color: COLOR_FOCO[i % 4] ?? 0xffdf9e, r: 0.042 });
    }
    yield;
  }
  const justo = motor.ajustes.nivel === "baja" || motor.ajustes.nivel === "minima";
  for (const f of focos) liso.pieza(new IcosahedronGeometry(f.r * (justo ? 1.08 : 1), justo ? 0 : 1), noche ? f.color : 0xffe9b0, { en: lugar(...f.p, 0, 0, 0, 1, 1.25, 1), brilla: true, suave: true });
  // Los banderines, de papel, cada uno en su lugar del cable: se mecen con el aire.
  const tiras: [Punto, Punto, number, number][] = p.alta
    ? [[[e1.x0 - 0.2, 1.95, -2.6], [e1.x1 + 0.2, 1.95, -2.6], 0.42, 13], [[atras.x0, 2.6, -8.4], [atras.x1, 2.6, -8.4], 0.6, 15]]
    : [[[e1.x0 - 0.4, 1.5, -2.9], [e1.x1 + 0.4, 1.5, -2.9], 0.5, 26], [[atras.x0, 1.7, -8.6], [atras.x1, 1.7, -8.6], 0.8, 30]];
  const banderines: { p: Punto; k: number; color: number }[] = [];
  for (const [a, b, cae, n] of tiras) for (let i = 0; i < n; i++) {
    banderines.push({ p: cuelga(a, b, cae, (i + 0.5) / n), k: ((b[0] - a[0]) / n) * 0.86, color: [magenta, 0xffb03a, teal, crema, violeta, naranja][i % 6] ?? magenta });
    alambre(cuelga(a, b, cae, i / n), cuelga(a, b, cae, (i + 1) / n), 0.01);
  }

  yield;

  /* --------------------------------------------------------------- el piso de la plaza */
  {
    // Adelante de todo va una sola hilera larga: en la fiesta la cámara se aleja, más en un celular parado o con muchos que ganan, y se
    // veía dónde terminaba el empedrado. Ahí no llega la luz de ninguna lámpara, así que alcanza con una. La que más pide llega a 34.
    const lados = seVe(p, -14), x0 = Math.min(-9, lados.x0 - 1), x1 = Math.max(9, lados.x1 + 1), z0 = -15, z1 = 7, FRENTE = 40, NX = 40, NZ = 35;
    const pos: number[] = [], col: number[] = [], sin: number[] = [], uv: number[] = [], idx: number[] = [];
    const c = new Color(), q = new Color(), base = new Color(H.piso), br = new Color(H.bruma), brumaSinLuz = new Color(H.aOscuras.bruma);
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const x = x0 + ((x1 - x0) * i) / NX, z = j ? z1 + (z0 - z1) * Math.pow((j - 1) / (NZ - 1), 1.35) : FRENTE;
      c.copy(base).multiply(luz(x, suelo, z, 0, 1, 0, q));
      // Debajo de la rueda y de los puestos, la sombra.
      let s = 0.62 * Math.exp(-(Math.pow(x / 1.25, 2) + Math.pow((z + 0.55) / 0.75, 2)));
      for (const e of [izq, der]) s = Math.max(s, 0.45 * Math.exp(-(Math.pow((x - e) / 1.3, 4) + Math.pow((z - fondoZ) / 0.8, 2))));
      const lejos = Math.max(0, Math.min(1, (-z - 5) / 12)) * 0.55;
      c.multiplyScalar(1 - s).lerp(br, lejos);
      pos.push(x, suelo, z);
      col.push(c.r, c.g, c.b);
      c.copy(base).multiply(aOscuras(x, suelo, z, 0, 1, 0, q)).multiplyScalar(1 - s).lerp(brumaSinLuz, lejos);
      sin.push(c.r, c.g, c.b);
      uv.push(x * 0.62, z * 0.62);
      if (i < NX && j < NZ) {
        const k = j * (NX + 1) + i;
        idx.push(k, k + 1, k + NX + 1, k + 1, k + NX + 2, k + NX + 1);
      }
    }
    const g = B.add(new BufferGeometry());
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new Float32BufferAttribute(col, 3));
    g.setAttribute("apagada", new Float32BufferAttribute(sin, 3));
    g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const mapa = texturaPiedra(B);
    if (mapa) mapa.anisotropy = 4;
    grupo.add(new Mesh(g, mat({ vertexColors: true, map: mapa }, { ola: true })));
  }

  yield;

  // Los árboles de la plaza, adelante de las laderas.
  for (let i = 0; i < 9; i++) {
    const s = seVe(p, -13.4), x = s.x0 - 0.6 + ((s.x1 - s.x0 + 1.2) * (i + 0.25 + 0.5 * hash(i, 551))) / 9, z = -13.2 - 1.1 * hash(i, 552), r = 0.85 + 0.4 * hash(i, 553), verde = mezcla(H.arbol, H.bruma, 0.18);
    palo(liso, [x, suelo, z], [x, suelo + r * 1.3, z], 0.17, noche ? 0x4a3448 : 0x7a5a40);
    for (const [dx, dy, k] of [[0, 1.75, 1], [-0.6, 1.35, 0.72], [0.62, 1.4, 0.7]] as const) liso.pieza(new IcosahedronGeometry(r * k, 1), verde, { en: lugar(x + dx * r, suelo + dy * r, z + 0.1 * dx) });
  }

  const poner = (t: Taller, m: Material, conUv = false): void => {
    const me = new Mesh(t.geometria(B, conUv), m);
    me.frustumCulled = false;
    grupo.add(me);
  };
  const deLiso = mat({ vertexColors: true, side: DoubleSide }, { ola: true }), deTabla = mat({ vertexColors: true, map: o.madera }, { ola: true });
  poner(liso, deLiso);
  poner(tabla, deTabla, true);

  yield;

  /* ------------------------------------------------------------ la tribuna y las vallas */
  let deLasGradas: Mesh[] = [];
  const soltarGradas = (): void => {
    for (const m of deLasGradas) m.removeFromParent();
    G.vaciar();
  };
  const gradas = (con: Tribuna): void => {
    soltarGradas();
    const telas = new Taller(luz, aOscuras), tablas = new Taller(luz, aOscuras);
    for (const e of con.escalones) listo(tablas, e.ancho, e.arriba - suelo - 0.004, e.hondo, e.x, (e.arriba + suelo) / 2 - 0.004, e.z, mezcla(H.madera, 0x4a2a16, 0.2));
    // La baranda de cada fila, baja para que se les vea la ropa, con su cinta de aguayo. El foquito de cada una va en su palito.
    for (const q of con.vallas) {
      const n = Math.max(1, Math.round((q.x1 - q.x0) / 0.8));
      for (let i = 0; i <= n; i++) listo(tablas, 0.045, q.alto, 0.045, q.x0 + ((q.x1 - q.x0) * i) / n, q.y + q.alto / 2, q.z, H.madera);
      listo(tablas, q.x1 - q.x0 + 0.08, 0.035, 0.06, (q.x0 + q.x1) / 2, q.y + q.alto, q.z, H.madera);
      telaDeAguayo(telas, colores, q.x0 + 0.02, q.x1 - 0.02, q.y + q.alto * 0.3, q.y + q.alto * 0.86, q.z + 0.026);
    }
    for (const q of con.focos) palo(tablas, [q.x, q.desde, q.z], [q.x, q.y - 0.05 * (con.paradas[0]?.alto ?? 1), q.z], 0.022, H.madera);
    deLasGradas = con.vallas.length ? [new Mesh(telas.geometria(G), deLiso), new Mesh(tablas.geometria(G, true), deTabla)] : [];
    for (const m of deLasGradas) {
      m.frustumCulled = false;
      grupo.add(m);
    }
  };
  gradas(tribuna);
  yield;
  const { ladera, luces: lucesLejos } = armarLoLejano(p, H, noche);
  poner(ladera, mat({ vertexColors: true, side: DoubleSide }, { ola: true }));
  yield;
  const cielo = armarCielo(motor, B, p, H, noche, o.brillo, mat);
  grupo.add(cielo.grupo);

  // La sombra de la rueda sobre su tarima, blanda y pegada a las tablas.
  const sombra = new Mesh(B.add(new PlaneGeometry(2.5, 1.25)), mat({ color: 0x000000, map: o.brillo, transparent: true, opacity: noche ? 0.8 : 0.62, depthWrite: false }, { aOscuras: 0xffffff }));
  sombra.rotation.x = -Math.PI / 2;
  sombra.position.set(0, pie + 0.004, -0.5);
  sombra.renderOrder = 1;
  grupo.add(sombra);

  yield;

  /* --------------------------------------------------------------- los resplandores */
  const resplandor = (lista: readonly { p: Punto; r: number; color: number }[], fuerza: number, opacity: number): MeshBasicMaterial => {
    const pos: number[] = [], col: number[] = [], uv: number[] = [], c = new Color();
    for (const { p: q, r, color } of lista) {
      c.setHex(color).multiplyScalar(fuerza);
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) {
        pos.push(q[0] + dx * r, q[1] + dy * r, q[2] + 0.03);
        uv.push((dx + 1) / 2, (dy + 1) / 2);
        col.push(c.r, c.g, c.b);
      }
    }
    const g = B.add(new BufferGeometry());
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new Float32BufferAttribute(col, 3));
    // Apagado no suma nada.
    g.setAttribute("apagada", new Float32BufferAttribute(new Float32Array(col.length), 3));
    g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    const m = mat({ map: o.brillo, vertexColors: true, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false }, { ola: true }), me = new Mesh(g, m);
    me.renderOrder = 3;
    me.frustumCulled = false;
    grupo.add(me);
    return m;
  };
  // Quietos: ninguna luz titila. Los focos, las ventanas de los cerros y el calor de adentro de cada puesto van en una sola malla.
  resplandor([
    ...focos.map((f) => ({ p: f.p, r: f.r * 5.4, color: mezcla(0x000000, noche ? 0xff8a34 : 0xffb040, noche ? 0.62 : 0.5) })),
    ...lucesLejos,
    ...(noche ? [izq, der].map((x) => ({ p: [x, suelo + 1.55, fondoZ + 0.5] as const, r: 1.7, color: mezcla(0x000000, 0xff8a3a, 0.5) })) : []),
  ], 1, 0.85);

  yield;

  /* --------------------------------------------------------------- lo que se mueve */
  const d = new Object3D(), tono = new Color(), claro = new Color();
  const instancias = (g: BufferGeometry, m: Material, n: number, orden = 0): InstancedMesh => {
    const im = new InstancedMesh(B.add(g), m, Math.max(1, n));
    im.count = n;
    im.frustumCulled = false;
    im.renderOrder = orden;
    B.add({ dispose: () => im.dispose() });
    grupo.add(im);
    return im;
  };
  const geoBandera = new BufferGeometry();
  geoBandera.setAttribute("position", new Float32BufferAttribute([-0.5, 0, 0, 0, -1.02, 0, 0.5, 0, 0], 3));
  const telas = instancias(geoBandera, mat({ side: DoubleSide }), banderines.length);
  banderines.forEach((b, i) => telas.setColorAt(i, tono.setHex(b.color).multiply(luz(b.p[0], b.p[1], b.p[2], 0, 0.1, 1, claro))));
  // Los globos y las tazas: bolas con su brillo pintado.
  const geoGlobo = new SphereGeometry(1, 14, 10), cg: number[] = [], pg = geoGlobo.getAttribute("position");
  for (let i = 0; i < pg.count; i++) {
    const x = pg.getX(i), y = pg.getY(i), z = pg.getZ(i), s = 0.66 + 0.34 * (0.5 + 0.5 * y) + 0.14 * z + 1.4 * Math.pow(Math.max(0, -0.42 * x + 0.6 * y + 0.68 * z), 14);
    cg.push(s, s, s);
  }
  geoGlobo.setAttribute("color", new Float32BufferAttribute(cg, 3));
  const bolas = instancias(geoGlobo, mat({ vertexColors: true }), globos.length);
  globos.forEach((g, i) => bolas.setColorAt(i, tono.setHex(g.color).multiply(luz(g.p[0], g.p[1], g.p[2], 0, 0.2, 0.9, claro)).multiplyScalar(noche ? 1.25 : 1)));
  const hilos = instancias(new PlaneGeometry(0.008, 1), mat({ color: noche ? 0xcbb6d8 : 0x8a7a6a }), 9);
  // Las cabinas del teleférico, colgadas de su cable.
  const semi = alLejos(p).semi + 3, teleY = (u: number): Punto => alLejos(p).en(-semi + 2 * semi * u, p.alta ? 9.9 : 7.6 - 0.02 * (-semi + 2 * semi * u), 34);
  {
    const t = new Taller(luz), c = new Color(noche ? 0x2c2350 : 0x6c7788), sin = new Color(H.aOscuras.silueta);
    for (let i = 0; i < 12; i++) {
      const a = teleY(i / 12), b = teleY((i + 1) / 12);
      t.crudo([a[0], a[1] - 0.025, a[2]], [b[0], b[1] - 0.025, b[2]], [b[0], b[1] + 0.025, b[2]], [a[0], a[1] + 0.025, a[2]], c, sin);
    }
    poner(t, mat({ vertexColors: true, side: DoubleSide }, { ola: true }));
  }
  const cabina = new Taller((_x, _y, _z, nx, ny, nz, s) => s.setScalar(noche ? 0.72 + 0.2 * nz + 0.1 * ny : 0.78 + 0.14 * nz + 0.16 * ny - 0.08 * nx));
  cabina.pieza(new BoxGeometry(1, 0.42, 0.8), 0xffffff, { en: lugar(0, -1.15, 0) });
  cabina.pieza(new BoxGeometry(0.94, 0.42, 0.76), noche ? 0x343052 : 0x51708c, { en: lugar(0, -0.75, 0) });
  cabina.pieza(new BoxGeometry(1, 0.14, 0.8), 0xffffff, { en: lugar(0, -0.48, 0) });
  for (const x of [-0.47, 0, 0.47]) cabina.pieza(new BoxGeometry(0.06, 0.44, 0.8), 0xffffff, { en: lugar(x, -0.75, 0) });
  cabina.pieza(new BoxGeometry(0.07, 0.5, 0.07), 0x777788, { en: lugar(0, -0.2, 0) });
  const CABINAS = p.alta ? 2 : 4, cabinas = instancias(cabina.geometria(B), mat({ vertexColors: true }, { turno: turnoDe(34) }), CABINAS);
  for (let i = 0; i < CABINAS; i++) cabinas.setColorAt(i, tono.setHex([0xe8473f, 0xffc23a, 0x2fae6a, 0x4a8fe8][i % 4] ?? 0xe8473f));
  // El vapor del api.
  const VAPOR = 7, vapor = instancias(new PlaneGeometry(1, 1), mat({ map: o.brillo, color: 0xfff2ff, transparent: true, opacity: noche ? 0.2 : 0.34, depthWrite: false }), humo.length * VAPOR, 4);

  let puesta = -1;
  return {
    grupo,
    luz,
    gradas,
    mover(t, prendida, camara, k) {
      if (prendida !== puesta) {
        puesta = prendida;
        ola.poner(prendida);
        for (const q of tenidos) q.m.color.copy(q.aOscuras).lerp(q.prendido, prendido(prendida, q.turno));
      }
      cielo.mover(t, camara, k, prendido(prendida, 0.9));
      const llevar = (im: InstancedMesh, i: number): void => {
        d.updateMatrix();
        im.setMatrixAt(i, d.matrix);
      };
      d.rotation.order = "XYZ";
      banderines.forEach((b, i) => {
        d.position.set(b.p[0], b.p[1] - 0.01, b.p[2]);
        d.rotation.set(0.22 * Math.sin(t * 1.5 - b.p[0] * 0.9) + 0.1 * Math.sin(t * 3.1 + i * 1.7), 0, 0.05 * Math.sin(t * 1.2 + i));
        d.scale.set(b.k, b.k * 1.15, 1);
        llevar(telas, i);
      });
      globos.forEach((g, i) => {
        const racimo = i < 9, va = racimo ? 0.05 * Math.sin(t * 0.9) + 0.02 * Math.sin(t * 1.7 + i) : 0.012 * Math.sin(t * 1.4 + i);
        d.position.set(g.p[0] + va, g.p[1] + (racimo ? 0.02 * Math.sin(t * 1.1 + i) : 0), g.p[2]);
        d.rotation.set(0, 0, 0);
        d.scale.set(g.r, g.r * (racimo ? 1.16 : 1), g.r);
        llevar(bolas, i);
        if (!racimo) return;
        const [x0, y0, z0] = raizGlobos, x1 = d.position.x, y1 = d.position.y - g.r;
        d.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + g.p[2]) / 2);
        d.rotation.set(0, 0, -Math.atan2(x1 - x0, y1 - y0));
        d.scale.set(1, Math.hypot(x1 - x0, y1 - y0), 1);
        llevar(hilos, i);
      });
      for (let i = 0; i < CABINAS; i++) {
        d.position.set(...teleY(parte(t * 0.006 + (i + 0.3) / CABINAS)));
        d.rotation.set(0, 0, 0.03 * Math.sin(t * 0.8 + i * 2));
        d.scale.setScalar(p.alta ? 0.8 : 0.95);
        llevar(cabinas, i);
      }
      d.rotation.set(0, 0, 0);
      humo.forEach((h, j) => {
        for (let i = 0; i < VAPOR; i++) {
          const u = parte(t * 0.22 + i / VAPOR);
          d.position.set(h[0] + 0.09 * Math.sin(t * 0.9 + i * 2 + u * 3) + 0.1 * u, h[1] + u * 0.85, h[2] + 0.02 * i);
          d.scale.setScalar(Math.max(1e-4, (0.12 + 0.34 * u) * Math.min(1, u * 5) * Math.min(1, (1 - u) * 3)));
          llevar(vapor, j * VAPOR + i);
        }
      });
      for (const im of [telas, bolas, hilos, cabinas, vapor]) im.instanceMatrix.needsUpdate = true;
    },
    soltar() {
      grupo.removeFromParent();
      soltarGradas();
      B.vaciar();
    },
  };
}
