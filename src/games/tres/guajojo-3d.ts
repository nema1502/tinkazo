import { type BufferGeometry, CylinderGeometry, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, Vector3 } from "three";
import { PERFIL_BASE } from "./camara";
import { SombrasDeContacto } from "./escena";
import { Instancias } from "./figuras";
import type { Distancia } from "./gente/gente";
import { armarAgua, crearEstelas, crearOndas, geoFlor, geoVictoria, type Agua, type Laminas } from "./guajojo-3d-agua";
import { armarAve, geoPluma, type Ave } from "./guajojo-3d-ave";
import { armarGente, clavesDeLaGente, ladosDe, type Gente, type PersonaPuesta } from "./guajojo-3d-gente";
import { crearLuces, materialDeAire, materialDelMonte, texturaDeRuido } from "./guajojo-3d-luz";
import { ALTO_AVE, HUNDIDO, ID_AVE, K, NADIE, Noche, PISO, camaraDe, dondeMira, esOtraForma, ordenDeLlegada, orillaDe, plazaDe, saltar, seguirDespues, suave, tamanoDelAve, vueloDe, type Donde, type EntradaGuajojo, type Forma, type Plaza, type Salto } from "./guajojo-3d-mapa";
import { armarMonte, type Monte } from "./guajojo-3d-monte";
import { crearSueno, type Sueno } from "./guajojo-3d-sueno";
import { Brillos, Llamas } from "./guajojo-3d-velas";
import { hash, sinAzarDeTres } from "./ids";
import { Basura, definir3D } from "./motor";
import type { ConFiesta } from "./fiesta";
import type { Fabrica3D, Lanzador, Vista3D } from "./tipos";

export type { EntradaGuajojo, PersonaG } from "./guajojo-3d-mapa";

/**
 * El Guajojó en 3D: la noche en vela, en el curichi (src/games/tres/README.md; el plan y el 2D, en `pixi/guajojo*.ts`).
 *
 * Una laguna quieta en el monte del oriente, con luna: el ave en la punta de su tronco (`guajojo-3d-ave.ts`), el agua que refleja la
 * luna, el ave y cada vela, con sus hojas de victoria (`guajojo-3d-agua.ts`), el monte alrededor (`guajojo-3d-monte.ts`), la gente
 * con su vela (`guajojo-3d-gente.ts`) y lo que tapa a quien se duerme (`guajojo-3d-sueno.ts`), todo con la misma luz.
 *
 * No decide nada: el 2D dice en qué momento va la noche (`pixi/guajojo-entrada.ts`), a quién se le apagó la vela y hace cuánto, cuánto abre los ojos el ave y a
 * quién mira. En qué hoja está cada uno sale de eso (`guajojo-3d-mapa.ts`).
 *
 * Sin azar: todo es función de la hora y de un hash del lugar. Nada de esto sabe quién gana antes de que amanezca: el 2D lo dice
 * recién ahí, cuando ya no queda nadie más en vela.
 */

const c01 = (v: number): number => Math.max(0, Math.min(1, v));

const ORO = 0xffb45a, LUCIERNAGA = 0xc8ff6a, OJOS = 0xffc22e, PLUMA = 0xffcf5a;
/** Cuántas luciérnagas andan sueltas, y cuántas vienen a tapar a cada quien. */
const SUELTAS = 54, POR_MANTA = 12;

/** Dónde sigue la fiesta: adelante de todas las hojas, mirando a la sala. Atrás quedan la gente, el ave con las alas abiertas y el sol. */
const FIESTA = { z: 12.8, alto: 2.1 } as const;

/** El cono de la mirada: denso al medio y nada en los bordes. */
const HAZ_V = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying float vS;
varying vec3 vW;
void main() {
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  vW = (modelMatrix * vec4(position, 1.0)).xyz / uK;
  vN = normalize(normalMatrix * normal);
  vV = normalize(-p.xyz);
  vS = uv.y;
  gl_Position = projectionMatrix * p;
}`;
const HAZ_F = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying float vS;
varying vec3 vW;
uniform float uHaz, uTam;
void main() {
  float medio = pow(abs(dot(normalize(vN), normalize(vV))), 2.4);
  // La luz va hacia adelante: donde se la vería pasar por delante del pecho del ave, se deshace. Tampoco le ensucia la pupila.
  vec3 ojo = cameraPosition / uK;
  vec2 q = (ojo + (vW - ojo) * (ojo.z / max(0.1, ojo.z - vW.z))).xy / uTam;
  float pecho = smoothstep(0.86, 1.4, length((q - vec2(0.0, 2.5)) / vec2(1.4, 2.4)));
  gl_FragColor = vec4(vec3(1.0, 0.72, 0.2) * uHaz * medio * pecho * (0.35 + 0.65 * vS) * smoothstep(0.0, 0.2, vS) * smoothstep(1.0, 0.78, vS), 1.0);
}`;

/** La vista, sobre un motor ya armado. Sale aparte para probarla sin placa de video. */
export const fabricaGuajojo: Fabrica3D<EntradaGuajojo> = (motor, o) => {
  const B = motor.basura, escena = motor.escena, luces = crearLuces(K), claro = o.tema === "claro";
  luces.uRuido.value = B.add(texturaDeRuido());
  // La gente es de vinilo y toma las luces de siempre: el cielo, y la luna que le dibuja el borde.
  const cielo = new HemisphereLight(0xffffff, 0xffffff, 2), luna = new DirectionalLight(0xffffff, 1.6);
  escena.add(cielo, luna, luna.target);

  const ave: Ave = armarAve(luces, B);
  escena.add(ave.grupo);

  /* ----- lo que depende de la forma de la pantalla: el monte, las hojas y dónde va cada quien */
  const fijoBasura = new Basura();
  let fijo: Group | null = null, monte: Monte | null = null, agua: Agua | null = null, plaza: Plaza | null = null, noche: Noche | null = null, hojas: Instancias | null = null;
  /** Hacia qué lado se acuesta cada quien. */
  let lados: readonly number[] | null = null;
  let puesto: Forma | null = null, anterior: Forma | null = null, nivelPuesto = "";
  const flores: { x: number; z: number; r: number; medio: boolean }[] = [];
  let ramo: Instancias | null = null, deFlotar: readonly [BufferGeometry, BufferGeometry, BufferGeometry, BufferGeometry] | null = null;
  /** Lo que mide el palo entero con el ave en esta pantalla, en metros. */
  let altoAve = ALTO_AVE;
  const armarFijo = (aspecto: number, ancho: number, e: EntradaGuajojo): void => {
    altoAve = ALTO_AVE * tamanoDelAve(aspecto);
    ave.grupo.position.y = -HUNDIDO * tamanoDelAve(aspecto) * K;
    ave.grupo.scale.setScalar(altoAve * K);
    if (fijo) escena.remove(fijo);
    fijoBasura.vaciar();
    fijo = new Group();
    monte = armarMonte(fijo, ancho, K, o.tema, luces, fijoBasura);
    agua = armarAgua(fijo, luces, monte.delCielo, o.tema, K, fijoBasura);
    plaza = plazaDe(ordenDeLlegada(e.llegada, e.corrida), aspecto, e.cantos);
    noche = new Noche(plaza, e.cantos, (lados ??= ladosDe(clavesDeLaGente(e.nombres, e.gente.length))));
    const P = plaza, matHoja = fijoBasura.add(materialDelMonte(luces, { borde: 0.7, tapa: 0.6, dosCaras: true, propia: 1.3 }));
    deFlotar = [geoVictoria(), geoVictoria(true), geoFlor(), geoFlor(true)];
    for (const x of deFlotar) fijoBasura.add(x);
    hojas = new Instancias(deFlotar[0], matHoja, P.hojas.length + P.pie.length + 2, fijoBasura);
    hojas.malla.name = "hojas";
    hojas.malla.renderOrder = -6;
    // Las flores, entre hoja y hoja. La grande espera cerrada detrás de la hoja del medio: se abre cuando amanece.
    flores.length = 0;
    flores.push({ x: 0, z: P.medio.z, r: Math.max(1.05 * P.F, 1.1), medio: true });
    P.hojas.forEach((h, j) => {
      if (hash(j, 811) < Math.min(0.24, 5 / P.hojas.length) && Math.abs(h.x) > 0.8 * P.F) flores.push({ x: h.x + (hash(j, 812) < 0.5 ? -1 : 1) * 0.62 * P.F, z: h.z - 0.5 * P.F, r: (0.2 + 0.08 * hash(j, 813)) * Math.max(0.7, P.F), medio: false });
    });
    ramo = new Instancias(deFlotar[2], fijoBasura.add(materialDelMonte(luces, { borde: 1.1, tapa: 0.4, dosCaras: true, propia: 1.4 })), flores.length, fijoBasura);
    ramo.malla.renderOrder = -5;
    ramo.malla.name = "flores";
    fijo.add(hojas.malla, ramo.malla);
    escena.add(fijo);
    nivelPuesto = "";
  };

  /* ----- la gente y todo lo que brilla */
  let gente: Gente | null = null, detalle = "", sombras: SombrasDeContacto | null = null, llamas: Llamas | null = null, brillos: Brillos | null = null, charcos: Brillos | null = null, estelas: Laminas | null = null, ondas: Laminas | null = null, sueno: Sueno | null = null, plumas: InstancedMesh | null = null;
  const carga: number[] = [];
  /** Quiénes siguen en vela en este cuadro, y dónde va cada quien en el plan. */
  let sigue: boolean[] = [], enElPlan: number[] = [];
  let donde: Donde[] = [], cabezas: { x: number; y: number; z: number; pie: number; giro: number; alto: number }[] = [];
  /** Los muñecos, con el detalle que aguanta el equipo. Si la calidad baja en el medio del juego se arman de nuevo, más livianos y todos igual. */
  const armarMunecos = (e: EntradaGuajojo): void => {
    const n = e.gente.length, justo = motor.ajustes.nivel === "baja" || motor.ajustes.nivel === "minima";
    const distancia: Distancia = n <= 16 && !justo ? "cerca" : n <= (justo ? 6 : 64) ? "lejos" : "muylejos";
    if (detalle === `${distancia}|${justo}`) return;
    detalle = `${distancia}|${justo}`;
    gente?.soltar();
    gente = armarGente(escena, clavesDeLaGente(e.nombres, n), distancia, B, justo);
  };
  const armarLaGente = (e: EntradaGuajojo): void => {
    const n = e.gente.length;
    sombras = new SombrasDeContacto(motor, n, 0.42);
    llamas = new Llamas(escena, luces, B, n);
    brillos = new Brillos(luces, B, n * 3 + SUELTAS * 2 + Math.min(620, n * POR_MANTA) + 80);
    charcos = new Brillos(luces, B, n + 6, true);
    brillos.malla.renderOrder = 5;
    charcos.malla.renderOrder = 1;
    estelas = crearEstelas(luces, B, n + 8);
    ondas = crearOndas(luces, B, 2 * n + 6);
    sueno = crearSueno(luces, B, n);
    // Las plumas de oro no existen hasta que caen: arriba de todo, sin que nada las tape.
    plumas = new InstancedMesh(B.add(geoPluma()), B.add(materialDelMonte(luces, { borde: 1.6, tapa: 0, dosCaras: true, propia: 2.6 })), n);
    plumas.frustumCulled = false;
    plumas.count = 0;
    const suyas = plumas;
    B.add({ dispose: () => suyas.dispose() });
    escena.add(brillos.malla, charcos.malla, estelas.malla, ondas.malla, sueno.mantas.malla, sueno.humos.malla, sueno.zetas.malla, plumas);
    donde = e.gente.map(() => ({ x: 0, z: 0, sube: 0, aire: -1, cayo: -1 }));
    cabezas = e.gente.map(() => ({ x: 0, y: 0, z: 0, pie: 0, giro: 0, alto: 1 }));
    sigue = e.gente.map(() => true);
    enElPlan = e.gente.map(() => 0);
  };

  /* ----- la mirada: una luz por ojo */
  const uTam = { value: 1 }, hazGeo = B.add(new CylinderGeometry(0.16, 1, 1, 28, 6, true));
  // Cada uno con su material: cuando mira para un costado, el ojo de ese lado alumbra más.
  const haces = [-1, 1].map(() => {
    const uHaz = { value: 0 }, h = new Mesh(hazGeo, B.add(materialDeAire(luces, { uHaz, uTam }, HAZ_V, HAZ_F, true)));
    h.renderOrder = 3;
    h.frustumCulled = false;
    escena.add(h);
    return { h, uHaz };
  });

  /* ----- para no crear nada en cada cuadro */
  const vOjo = new Vector3(), vMira = new Vector3(), vArriba = new Vector3(0, 1, 0), v = new Vector3(), dLuna = new Vector3(), dSol = new Vector3(), corona = new Vector3(), m = new Matrix4(), nudo: Donde = { x: 0, z: 0, sube: 0, aire: -1, cayo: -1 };
  const puesta: PersonaPuesta = { x: 0, y: 0, z: 0, alto: 1, giro: 0, aire: -1, cabecea: 0, sueno: 0, duerme: 0, festeja: 0, gana: 0, luz: 0, penumbra: 0 };
  /** Donde no se lo ve: a quien se lleva la fiesta lo dibuja ella. */
  const ido: PersonaPuesta = { ...puesta, y: -999 * K, alto: K };
  const haciaDonde = (az: number, el: number, en: Vector3): Vector3 => en.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  /** Los saltos que no son del canto: el de quien gana a la hoja del medio, cuando amanece. */
  const alMedio = { de: { x: 0, z: 0 }, a: { x: 0, z: 0 }, desde: 0.1, hasta: 0.6, alto: 0.1 } satisfies { -readonly [k in keyof Salto]: Salto[k] };

  /** El último cuadro, y a quiénes se llevó la fiesta: desde ahí los dibuja ella. */
  let ultima: { e: EntradaGuajojo; aspecto: number } | null = null, balsa = 0;
  const idos = new Set<number>();
  /** Pone todo en su lugar para lo que dice `e`, mirado desde `ojo`, en metros. */
  const acomodar = (e: EntradaGuajojo, ojo: { x: number; y: number; z: number }, aspecto: number): void => {
    const G = gente!, S = sombras!, luz = brillos!, piso = charcos!, L = llamas!, M = monte!, P = plaza!, C = noche!, E = estelas!, O = ondas!, Z = sueno!, H = hojas!, pl = plumas!;
    const mo = e.momento, tau = mo.tau, justo = motor.ajustes.sombras === "no", n = Math.min(G.n, e.gente.length), F = P.F;
    let enVela = 0;
    for (let i = 0; i < n; i++) {
      const p = e.gente[i]!;
      enElPlan[i] = p.x;
      if ((sigue[i] = p.hace < 0)) enVela++;
    }
    luces.uT.value = e.t % 600;

    /* ----- la hora, la luna que baja y el sol */
    const alba = e.alba, golpe = tau < 0 ? 1 : 1 - 0.25 * suave(tau / 0.25) + 0.25 * suave((tau - 1) / 1), V = vueloDe(mo.alba);
    // En la fiesta la cámara está más cerca: el ave planea un poco más abajo, para que se la vea entera.
    V.y -= 1.0 * balsa * suave((tau - 1) / 2);
    const fuerza = (1 - 0.75 * e.oscuro) * golpe;
    M.hora(alba, tau >= 0 ? suave(tau / 2.4) : 0.25 * suave((alba - 0.25) / 0.3), fuerza);
    const elLuna = Math.atan((altoAve * (0.735 - HUNDIDO / ALTO_AVE) - ojo.y) / ojo.z) - 0.05 * mo.va - 0.1 * alba, radio = aspecto < 0.92 ? 0.2 : 0.205;
    haciaDonde(-Math.atan(ojo.x / ojo.z) + 0.035, elLuna, dLuna);
    haciaDonde(0, (tau >= 0 ? 0.2 * suave(tau / 2.4) : 0) - 0.07, dSol);
    M.cielo([ojo.x * K, ojo.y * K, ojo.z * K], dLuna, radio, dSol);
    // La gente de vinilo, con la misma luz que el monte.
    cielo.color.copy(luces.uCielo.value);
    cielo.groundColor.copy(luces.uPiso.value).lerp(luces.uCielo.value, 0.25);
    cielo.intensity = claro ? 3.6 : 4.6;
    luna.color.copy(luces.uRelleno.value);
    luna.intensity = claro ? 2.6 : 2.4;
    luna.position.set(-0.45, 0.7, 0.75).multiplyScalar(100);

    /* ----- dónde está cada quien, y adónde mira el ave */
    for (let i = 0; i < n; i++) C.donde(i, Math.min(e.cantos, e.canto.cual), e.canto.va, donde[i]!);
    const mirada = e.mira !== null && e.ojos > 0.02 && mo.alba < 0 ? dondeMira(e.mira, enElPlan, donde, sigue, 5, 5) : null;

    /* ----- las hojas del agua: se mecen, y se hunden un poco cuando alguien cae */
    const corona1 = Math.max(1.46, 1.6 / F), abre = suave((mo.alba - 0.2) / 1.6), alza = Math.max(0.95 * F, 0.9) * suave((e.alMedio - 0.6) / 0.4), nh = P.hojas.length, mece = (j: number): number => 0.012 * Math.sin(e.t * 0.9 + 6.28 * hash(j, 821));
    // Las que nadie pisa son más chicas y dejan ver el agua. La que espera a alguien se abre mientras viene en el aire.
    for (let j = 0; j < nh + P.pie.length; j++) carga[j] = 0;
    C.ocupadas(Math.min(e.cantos - 1, e.canto.cual), e.canto.va, (h, cuanto) => (carga[h] = Math.max(carga[h] ?? 0, cuanto)));
    for (let j = 0; j < nh + P.pie.length; j++) {
      const h = j < nh ? P.hojas[j]! : P.pie[j - nh]!, r = P.hoja * K * (j < nh ? 1 : Math.max(1.12, 1.0 / F)) * (0.42 + 0.22 * hash(j, 822) + (0.58 - 0.2 * hash(j, 822)) * (carga[j] ?? 0));
      H.poner(j, h.x * K, (0.022 + mece(j)) * K, h.z * K, r, 1.15 * r, r, 6.28 * hash(j, 823));
    }
    // La hoja grande del medio: cuando amanece su flor se abre y la levanta.
    H.poner(nh + P.pie.length, P.medio.x * K, (0.02 + alza) * K, P.medio.z * K, 1.06 * corona1 * P.hoja * K, 1.16 * corona1 * P.hoja * K, 1.06 * corona1 * P.hoja * K, 0.4);
    // La hoja que sube del agua para la fiesta de quien ganó.
    if (balsa > 0) H.poner(nh + P.pie.length + 1, 0, (0.05 - 1.2 * (1 - balsa)) * K, FIESTA.z * K, 0.86 * FIESTA.alto * K, 0.5 * FIESTA.alto * K, 0.86 * FIESTA.alto * K, 0.12);
    H.usar(nh + P.pie.length + (balsa > 0 ? 2 : 1));
    H.fin();
    
    flores.forEach((f, j) => {
      const a = f.medio ? 0.42 + 0.58 * abre : 0.9 + 0.1 * Math.sin(e.t * 0.4 + j), r = f.r * K;
      ramo!.poner(j, f.x * K, (0.03 + (f.medio ? 0.72 * alza : 0)) * K, f.z * K, r * a, r * (f.medio ? 1.15 - 0.15 * abre : 1), r * a, j * 1.7);
    });
    ramo!.usar(flores.length);
    ramo!.fin();

    /* ----- la gente */
    const junta = 1 / Math.sqrt(1 + Math.max(0, n - 14) / 26), dia = 1 - 0.4 * alba;
    luz.empezar();
    piso.empezar();
    E.empezar();
    O.empezar();
    Z.empezar();
    // Cuando quedan los últimos crecen un poco, todos igual: con mucha gente las hojas son chicas y a ellos se los tiene que ver.
    const pocos = enVela <= P.pie.length || mo.alba >= 0, estrella = pocos ? Math.max(1.3, 1.2 / F) : 1.1;
    let fx = 0, fz = 0, fuegos = 0, np = 0;
    const deNoche = suave((e.t - 1) / 2) * (mo.alba < 0 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const p = e.gente[i]!, d = puesta, w = donde[i]!, toca = p.pluma > NADIE;
      if (idos.has(i)) {
        G.poner(i, ido, e.t);
        S.poner(i, 0, 0, 0, 0, -999 * K);
        L.poner(i, 0, -999 * K, 0, 0, 0);
        continue;
      }
      let sube = w.sube;
      // Quien gana salta a la hoja grande del medio cuando ya no queda nadie más en vela.
      if (i === e.ganador) {
        alMedio.de.x = w.x;
        alMedio.de.z = w.z;
        alMedio.a = P.medio;
        saltar(alMedio, e.alMedio, nudo);
        Object.assign(w, nudo);
        sube = w.sube + alza / F;
      }
      const dormida = p.hace >= 0 ? c01(p.hace / 0.8) : 0, duerme = dormida * (1 - p.festeja);
      const recibe = toca ? c01((p.pluma + 0.25) / 0.25) : 0, crece = 1 + (estrella - 1) * suave(mo.casi) * (p.hace < 0 ? 1 : 0) + (i === e.ganador ? (corona1 - estrella) * suave(e.alMedio) : 0);
      d.x = w.x * K;
      d.z = w.z * K;
      d.y = (PISO + mece(i) + sube * F) * K;
      d.alto = F * crece * K;
      // Miran a la sala, cada quien un poco hacia el medio.
      d.giro = -0.05 * w.x + (hash(i, 9) - 0.5) * 0.3 + 0.05 * Math.sin(e.t * 0.9 + i);
      d.aire = w.aire;
      d.cabecea = p.cabecea * (1 - dormida);
      d.sueno = deNoche * (w.aire >= 0 ? 0 : 1) * (1 - dormida);
      d.duerme = duerme;
      d.festeja = toca ? 0 : p.festeja;
      d.gana = recibe;
      const lejosDeLaMirada = mirada ? Math.hypot(w.x - mirada.x, w.z - mirada.z) / (1.5 * F) : 9, miran = mirada && p.hace < 0 ? e.ojos * Math.exp(-lejosDeLaMirada * lejosDeLaMirada) : 0;
      const tiembla = 0.94 + 0.06 * Math.sin(e.t * 8.3 + i * 2.4);
      // Todas las velas alumbran lo mismo. Quien duerme queda con la luz de sus luciérnagas.
      d.luz = (p.vela * 0.8 * tiembla + 0.5 * miran + 0.16 * duerme + 0.3 * recibe) * (claro ? 0.6 : 1) * dia;
      d.penumbra = 0.42 * duerme * (1 - alba);
      G.poner(i, d, e.t);
      const A = d.alto, f = G.mecha(i, v), lado = G.lado(i);
      L.poner(i, f.x, f.y, f.z, A, p.vela * (0.6 + 0.4 * junta));
      if (p.vela > 0.01) {
        fx += w.x;
        fz += w.z;
        fuegos++;
        luz.poner(f.x, f.y + 0.09 * A, f.z + 0.02 * A, 0.52 * A, ORO, 0.4 * junta * dia * tiembla * p.vela);
        if (!justo) piso.poner(d.x, (PISO + 0.05) * K, d.z + 0.2 * A, 0.78 * A, ORO, 0.3 * junta * dia * tiembla * p.vela);
        // El reflejo: donde se vería la llama si el agua fuera un espejo, y de ahí para abajo.
        E.poner(f.x, -f.y - 0.75 * A, f.z, 0.5 * A, 2.3 * A, 1, 0, ORO, 1.1 * junta * dia * tiembla * p.vela, i * 1.9);
      }
      S.poner(i, d.x + lado * 0.05 * A * duerme, d.z, (0.2 + 0.2 * duerme) * A, (0.13 + 0.05 * duerme) * A, (PISO + 0.012) * K);

      /* quien se durmió: el humo, las luciérnagas que llegan, la manta y la z */
      if (p.hace >= 0) {
        if (p.hace < 3) Z.humos.poner(f.x, f.y, f.z, 0.5 * A, 1.25 * A, 1, 0, claro ? 0xf2e6ee : 0xb9cbe6, p.hace, i * 1.3);
        const tapa = suave((p.hace - 0.55) / 1.2) * (1 - suave((p.festeja - 0.05) / 0.3)), mx = d.x + lado * 0.23 * A, my = d.y + 0.02 * A;
        if (tapa > 0.01) {
          Z.mantas.poner(mx, my, d.z + 0.07 * A, 0.62 * A, 0.45 * A, 0.8 * A, lado > 0 ? 0 : Math.PI, e.colores[i] ?? LUCIERNAGA, tapa, hash(i, 831));
          luz.poner(mx, my + 0.24 * A, d.z + 0.1 * A, 0.72 * A, 0x9fdc58, 0.2 * tapa * junta * dia * (0.88 + 0.12 * Math.sin(e.t * 1.5 + 40 * hash(i, 831))), 0.5 * A);
          E.poner(mx, -1.0 * A, d.z, 1.1 * A, 1.3 * A, 1, 0, 0x7fc048, 0.34 * tapa * junta * dia, i * 2.3);
        }
        const cuantas = Math.max(2, Math.round((n <= 50 ? POR_MANTA : n <= 100 ? 6 : 3) * (0.4 + 0.6 * motor.ajustes.particulas))), va = p.festeja > 0 && tau >= 0;
        if (p.hace < 2.2 || va) for (let q = 0; q < cuantas; q++) {
          // Vienen de todos lados y se posan. Cuando amanece suben todas juntas.
          const h1 = hash(i * 17 + q, 841), h2 = hash(i * 17 + q, 842), k = va ? suave((tau - 0.12 - 0.5 * h1) / 1.6) : 1 - suave((p.hace - 0.1 - 0.5 * h1) / 1.1), ang = 6.28 * h2 + (va ? 1.5 : 2.6) * k, r = (0.3 + (va ? 1.1 : 2.2) * k) * A;
          const fuerte = va ? Math.sin(Math.PI * c01((tau - 0.1 - 0.5 * h1) / 2.8)) : c01(p.hace / 0.3) * (1 - suave((p.hace - 1.6) / 0.6));
          if (fuerte > 0.02) luz.poner(mx + Math.cos(ang) * r, my + (0.3 + 0.2 * h1 + (va ? 3.4 : 1.3) * k) * A, d.z + Math.sin(ang) * r * 0.6, 0.085 * Math.max(0.6, F) * K, LUCIERNAGA, 1.5 * fuerte);
        }
        // Una sola z por persona, que sube despacio.
        if (p.hace > 1 && n <= 64) {
          const u = (e.t * 0.27 + hash(i, 851)) % 1, ve = Math.sin(Math.PI * u) * suave((p.hace - 1) / 0.6) * (1 - suave(p.festeja / 0.2)) * 0.95;
          if (ve > 0.02) Z.zetas.poner(d.x - lado * (0.3 + 0.08 * Math.sin(u * 7 + i)) * A, d.y + (0.42 + 0.66 * u) * A, d.z + 0.3 * A, (0.11 + 0.12 * u) * A, (0.11 + 0.12 * u) * A, 1, 0, 0xdff2ff, ve, 0);
        }
      }
      /* las ondas de quien salta */
      if (w.cayo >= 0 && w.cayo < 0.34) O.poner(d.x, 0.012 * K, d.z, 1.9 * A, 1, 1.9 * A, 0, claro ? 0xffe2c0 : 0x9fc8ea, w.cayo / 0.34, 0.5 * junta);

      /* la pluma de oro que cae en sus manos */
      if (toca && p.pluma > -1.5 && mo.alba >= 0) {
        G.manos(i, m);
        const baja = Math.min(1.5, Math.max(0.2, mo.alba - p.pluma)), q = c01((p.pluma + baja) / baja), falta = 1 - q, primera = i === e.ganador, l = (primera ? 0.95 : 0.66) * A, brilla = 0.4 + 0.6 * suave(1 - Math.abs(p.pluma) / 0.5);
        const x = m.elements[12]!, y = m.elements[13]!, z = m.elements[14]!, vaiven = Math.sin(p.pluma * 4.2 + i) * falta;
        const px = x + vaiven * 0.9 * A, py = y + falta * 2.9 * A, pz = z + 0.04 * A;
        const gira = vaiven * 1.0 + 0.07 * Math.sin(e.t * 2.2), cs = Math.cos(gira), sn = Math.sin(gira), vuelta = Math.cos(p.pluma > 0 ? 0.25 * Math.sin(e.t * 1.4) : p.pluma * 5), a1 = l * Math.max(0.25, Math.abs(vuelta));
        m.set(a1 * cs, -l * sn, 0, px, a1 * sn, l * cs, 0, py, 0, 0, l, pz, 0, 0, 0, 1);
        pl.setMatrixAt(np++, m);
        luz.poner(px - 0.5 * l * sn, py + 0.5 * l * cs, pz - 0.3 * A, (primera ? 1.5 : 0.9) * A, PLUMA, (primera ? 0.17 : 0.15) * brilla * q);
        if (p.pluma > 0) for (let k = 0; k < (primera ? 16 : 7); k++) {
          // El oro que salta cuando la recibe.
          const u = (p.pluma * 0.55 + hash(k + i * 7, 861)) % 1, an = 6.28 * hash(k + i * 7, 862) + u * 1.6, r = (0.3 + 1.5 * u) * A * (0.5 + 0.5 * hash(k, 863));
          luz.poner(px + Math.cos(an) * r, y + (0.1 + 1.7 * u) * A * (0.5 + 0.7 * hash(k, 864)), pz + Math.sin(an) * r * 0.4, 0.07 * A, PLUMA, 1.7 * Math.sin(Math.PI * u) * c01(p.pluma * 4));
        }
        if (p.pluma > 0 && p.pluma < 1.6) O.poner(d.x, 0.014 * K, d.z, 4.2 * A, 1, 4.2 * A, 0, PLUMA, p.pluma / 1.6, 0.9);
      }

      const q = cabezas[i]!;
      q.giro = d.giro;
      q.alto = d.alto;
      q.x = d.x - lado * 0.22 * A * duerme;
      q.pie = d.y;
      // La ficha va sobre la coronilla. Quien recibe su pluma tiene los brazos arriba, y su nombre queda más alto que la pluma.
      q.y = d.y + (duerme > 0.5 ? 0.66 : 1.13 + (recibe > 0 ? 0.95 : 0)) * A;
      q.z = d.z;
    }
    S.usar(n);
    S.fin();
    G.fin();
    L.fin();
    pl.count = np;
    pl.instanceMatrix.needsUpdate = true;
    // El calor de todas las velas juntas, que se acerca al ave con ellas.
    if (fuegos) luces.uFuego.value.set((fx / fuegos) * 0.7, 0.9, fz / fuegos);
    luces.uCalor.value.setHex(ORO).multiplyScalar((claro ? 0.8 : 1.35) * (0.95 + 0.05 * Math.sin(e.t * 6.1)) * (1 - 0.4 * alba) * (0.35 + 0.65 * Math.min(1, fuegos / 6)));

    /* ----- el ave, su mirada y su reflejo */
    const ojos = Math.max(e.ojos, 0.95 * suave(mo.alba / 0.35));
    ave.poner(e.t, ojos, e.pupila, e.canta, mo.alba >= 0 ? V : undefined);
    agua!.poner(Math.max(e.canta, 0.8 * suave(mo.alba / 0.6)), ojos, V);
    ave.corona(corona).multiplyScalar(altoAve * K).add(ave.grupo.position);
    uTam.value = altoAve / ALTO_AVE;
    [-1, 1].forEach((l, q) => {
      ave.ojo(l, vOjo).multiplyScalar(altoAve * K).add(ave.grupo.position);
      if (ojos > 0.02) luz.poner(vOjo.x, vOjo.y, vOjo.z + 0.2 * K, 1.5 * K, OJOS, 0.42 * ojos * (mo.alba >= 0 ? 0.4 : 1), 1.5 * K);
      const { h, uHaz } = haces[q]!;
      h.visible = !!mirada;
      if (!mirada) return;
      // Los dos se abren hacia los costados de su cuerpo. Si mira lejos para un lado, alumbra el ojo de ese lado.
      const lejos = Math.abs(mirada.x);
      uHaz.value = 0.5 * e.ojos * (Math.sign(mirada.x) === l ? 1 : 1 - suave((lejos - 0.9) / 1.4));
      const sx = (mirada.x + l * Math.max(0, 2.3 - lejos)) * K, sz = mirada.z * K, y = 0.35 * F * K;
      vMira.set(vOjo.x - sx, vOjo.y - y, vOjo.z - sz);
      const largo = vMira.length(), w = 0.62 * Math.max(0.8, F) * K;
      h.position.set((vOjo.x + sx) / 2, (vOjo.y + y) / 2, (vOjo.z + sz) / 2);
      h.quaternion.setFromUnitVectors(vArriba, vMira.normalize());
      h.scale.set(w, largo, w);
    });
    if (mirada) piso.poner(mirada.x * K, (PISO + 0.07) * K, mirada.z * K, 1.25 * Math.max(0.9, F) * K, OJOS, 0.55 * e.ojos, 0.95 * Math.max(0.9, F) * K);

    /* ----- las luciérnagas sueltas: se prenden y se apagan, se juntan y se separan sin apuro */
    const nb = Math.round(SUELTAS * (0.35 + 0.65 * motor.ajustes.particulas)), sube = tau >= 0 ? suave(tau / 2.6) : 0;
    for (let i = 0; i < nb; i++) {
      const z = 13 - 22 * hash(i, 61), lados = 1.9 + 0.34 * (19 - z), x = (hash(i, 62) - 0.5) * 2 * lados * Math.min(1.1, aspecto) + 0.6 * Math.sin(e.t * 0.31 + i * 2) + 0.2 * Math.sin(e.t * 0.83 + i);
      const y = 0.25 + 3.4 * Math.pow(hash(i, 63), 1.7) + 0.3 * Math.sin(e.t * 0.47 + i * 1.7) + sube * (2 + 5 * hash(i, 65));
      const pulso = Math.pow(Math.max(0, Math.sin(e.t * (0.7 + 0.8 * hash(i, 64)) + i * 3)), 1.6) * (1 - 0.6 * alba) * (claro ? 0.8 : 1);
      // Ninguna le pasa por la cara al ave.
      if (Math.abs(x) < 2.6 && y > 2.6 && z < 5) continue;
      luz.poner(x * K, y * K, z * K, 0.24 * K, LUCIERNAGA, 0.45 * pulso);
      luz.poner(x * K, y * K, z * K, 0.05 * K, 0xffffd0, 2.2 * pulso);
    }
    luz.fin();
    piso.fin();
    E.fin();
    O.fin();
    Z.fin();
  };

  const vista: Vista3D<EntradaGuajojo> & ConFiesta = {
    frame(e) {
      const zw = e.zona ? Math.max(1, e.zona.x1 - e.zona.x0) : e.w, zh = e.zona ? Math.max(1, e.zona.y1 - e.zona.y0) : e.h, aspecto = zw / Math.max(1, zh), ancho = e.zona ? Math.max(aspecto, e.w / zh) : aspecto;
      // Mientras alguien estira la ventana se espera a que la suelte. En la carta (con `zona`) puede venir un cuadro solo, y no se espera.
      const forma: Forma = { aspecto, ancho }, quieta = !!e.zona || !anterior || (anterior.aspecto === aspecto && anterior.ancho === ancho);
      anterior = forma;
      if (!puesto || (quieta && esOtraForma(forma, puesto))) {
        puesto = forma;
        sinAzarDeTres(() => armarFijo(aspecto, ancho, e));
      }
      if (!sombras) sinAzarDeTres(() => armarLaGente(e));
      const M = monte!, C = noche!;
      if (motor.auditoria) {
        // Lo que dibujó el cuadro anterior: llamadas y triángulos (las mide el auditor de rendimiento).
        const a = motor.auditoria as unknown as Record<string, number>;
        a.llamadas = motor.renderer.info.render.calls;
        a.triangulos = motor.renderer.info.render.triangles;
        a.maxLlamadas = Math.max(a.maxLlamadas ?? 0, a.llamadas);
      }
      if (nivelPuesto !== motor.ajustes.nivel) {
        nivelPuesto = motor.ajustes.nivel;
        sinAzarDeTres(() => armarMunecos(e));
        M.calidad(motor.ajustes.nivel);
        const justo = motor.ajustes.sombras === "no";
        ave.justo(justo);
        agua!.justa(justo);
        hojas!.malla.geometry = deFlotar![justo ? 1 : 0];
        ramo!.malla.geometry = deFlotar![justo ? 3 : 2];
      }
      const cam = camaraDe(e.momento, aspecto);
      C.contar(Math.min(e.cantos - 1, e.canto.cual), (c) => e.gente.map((p) => p.salio >= 0 && p.salio < c));
      motor.cuadro(e, PERFIL_BASE, (_m, pose) => {
        pose.pos = [cam.x * K, cam.y * K, cam.z * K];
        pose.mira = [0.35 * cam.x * K, cam.mira * K, 0];
        pose.fov = cam.fov;
        pose.giro = 0;
        if (e.zona) {
          // En la carta, la escena entera entra en la parte libre: la pantalla es más grande que lo que se encuadra.
          const alto = 1.12 * zh, fw = (alto * e.w) / Math.max(1, e.h);
          motor.camara.setViewOffset(fw, alto, fw / 2 - (e.zona.x0 + e.zona.x1) / 2, 0.06 * zh - e.zona.y0, e.w, e.h);
        } else motor.camara.clearViewOffset();
        ultima = { e, aspecto };
        acomodar(e, cam, aspecto);
        if (motor.auditoria) {
          motor.auditoria.puestos.length = 0;
          for (let i = 0; i < donde.length; i++) motor.auditoria.puestos.push({ persona: i, x: donde[i]!.x, z: donde[i]!.z });
        }
      });
    },
    pantallaDe(id) {
      if (id === ID_AVE) return motor.pantalla([corona.x, corona.y, corona.z], [corona.x, corona.y - 0.34 * altoAve * K, corona.z]);
      const c = cabezas[id];
      return c ? motor.pantalla([c.x, c.y, c.z], [c.x, c.pie, c.z]) : null;
    },
    destruir() {
      fijoBasura.vaciar();
    },
    conSuGente: true,
    fiesta: ({ ganadores }) => ({
      lugar: { x: 0, y: 0.11 * K, z: FIESTA.z * K, giro: 0, alto: FIESTA.alto * K },
      ancho: 2 * 0.8 * orillaDe(ultima?.aspecto ?? 1.78, FIESTA.z) * K,
      elevacion: 0.05,
      sinTarima: ganadores.length === 1,
      // La pluma de oro, como en un sombrero: la del primer premio es la más larga.
      obsequio: (k) => {
        const cosa = new Group(), pluma = new Mesh(plumas!.geometry, plumas!.material);
        pluma.scale.setScalar(k === 0 ? 30 : 21);
        pluma.position.set(7, 9, 2);
        pluma.rotation.set(-0.2, 0, -0.42);
        cosa.add(pluma);
        return { cosa, donde: "cabeza" as const };
      },
      gente: {
        donde: (i) => {
          const c = cabezas[i];
          return c ? { x: c.x, y: c.pie, z: c.z, giro: c.giro, alto: c.alto } : null;
        },
        sacar: (i) => void idos.add(i),
      },
      // El juego ya terminó y el mundo sigue: se despiertan, suben las luciérnagas, sale el sol y el ave vuela.
      pintar(tau) {
        if (!ultima) return;
        balsa = suave(tau / 0.55);
        seguirDespues(ultima.e, tau);
        const c = motor.camara.position;
        acomodar(ultima.e, { x: c.x / K, y: c.y / K, z: c.z / K }, ultima.aspecto);
      },
    }),
  };
  return vista;
};

export const montaje = definir3D(fabricaGuajojo);

/** Lo que `registro.ts` busca: el Guajojó aparece en 3D sin editar ningún otro archivo compartido. */
export const lanzador3D = async (): Promise<Lanzador> => {
  const m = await import("../pixi/guajojo");
  return (names, winners, beacon, done) => m.guajojoPixi3D(montaje)(names, winners, beacon, done);
};
