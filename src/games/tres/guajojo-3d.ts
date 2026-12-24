import { type BufferGeometry, CylinderGeometry, DirectionalLight, DynamicDrawUsage, Group, HemisphereLight, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from "three";
import { PERFIL_BASE } from "./camara";
import { SombrasDeContacto } from "./escena";
import { Instancias } from "./figuras";
import { armarAgua, crearEstelas, crearOndas, geoFlor, geoPlato, geoVictoria, type Agua, type Laminas } from "./guajojo-3d-agua";
import { armarAve, geoPluma, type Ave } from "./guajojo-3d-ave";
import { armarPublico, clavesDeLaGente, ladosDe, type PersonaPuesta, type Publico } from "./guajojo-3d-gente";
import { crearLuces, materialDeAire, materialDelMonte, texturaDeRuido } from "./guajojo-3d-luz";
import { ALTO_AVE, CABEZA_ACOSTADA, CARA_AVE, CORONILLA, CORONILLA_DORMIDA, DE_PIE, HUNDIDO, ID_AVE, K, LUNA_PARADA, NADIE, Noche, PISO, VUELTA_FIESTA, camaraDe, deOro, dondeMira, esOtraForma, esParada, frenteDe, haciaLaPantalla, hojaDeFiesta, loMasJunto, lugarParaRayos, mece, ordenDeLlegada, orillaDe, plazaDe, saltar, saltoAlMedio, seguirDespues, suave, tamanoDelAve, vueloDe, vueloDeFiesta, type Donde, type EntradaGuajojo, type Forma, type Plaza, type Salto, type Vuelo } from "./guajojo-3d-mapa";
import { armarMonte, type Monte } from "./guajojo-3d-monte";
import { crearSueno, type Sueno } from "./guajojo-3d-sueno";
import { Brillos, Llamas } from "./guajojo-3d-velas";
import { enElVideo } from "../para-el-video";
import { hash, sinAzarDeTres } from "./ids";
import { Basura, definir3D } from "./motor";
import type { ConFiesta } from "./fiesta";
import { ALTO_DE_ALGUIEN } from "./fiesta/pasos";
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

const LOS_DOS = [-1, 1] as const;
/** Cuántas luces salen de los ojos como mucho: dos por rayo, y las dos anchas de cuando la mirada pasea. */
const HACES = 2 * lugarParaRayos().length + 2;
const c01 = (v: number): number => Math.max(0, Math.min(1, v));

const ORO = 0xffb45a, SOPLA = 0xcfe6ff, LUCIERNAGA = 0xc8ff6a, OJOS = 0xffc22e, PLUMA = 0xffcf5a;
/** Cuántas luciérnagas andan sueltas, y cuántas vienen a tapar a cada quien. */
const SUELTAS = 54, POR_MANTA = 12;

/** Cuánto de la vuelta para mirar a quien le tocó la da el cuerpo. */
const CON_EL_CUERPO = 0.55;
/** Desde cuántos píxeles de alto vale la pena moldear a alguien de cerca (`gente/README.md`). */
const CERCA_PX = 150;
/** Hasta cuántas personas van todas con el muñeco de vinilo. Con más, todas con el liviano, y al final cambian juntas las que quedan en vela. */
const DE_VINILO = 150, LOS_ULTIMOS = 12;
/** Con más hojas que estas van con menos caras, y con cientos, con las menos posibles: miden unos pocos píxeles. */
const HOJAS_FINAS = 60, HOJAS_CHICAS = 160;
/**
 * En un equipo justo y con más gente que `SE_AHORRA`, cuántas velas tienen su resplandor y su reflejo: van salteadas, y cuando quedan pocas
 * los tienen todas. La llama y la luz en la cara las tiene siempre cada quien.
 */
const SE_AHORRA = 64, LUCES = 90;

/** Cuánto de cada cuadro se usa para ir contando los saltos del canto que viene: una parte de lo que tarda, entre lo menos y lo más, en milisegundos. */
const CONTANDO = { parte: 0.15, menos: 3, mas: 8 } as const;

/** Dónde sigue la fiesta: adelante de todas las hojas, mirando a la sala. Atrás quedan la gente, el ave con las alas abiertas y el sol. */
const FIESTA = { z: 12.8, alto: 2.1 } as const;

/** El cono de la mirada: denso al medio y nada en los bordes. `dato` dice cuánto alumbra y por dónde baja el soplo. */
const HAZ_V = /* glsl */ `
attribute vec2 dato;
varying vec3 vN;
varying vec3 vV;
varying vec2 vS;
varying vec2 vD;
varying vec3 vW;
void main() {
  mat3 gira = mat3(instanceMatrix);
  vec4 q = instanceMatrix * vec4(position, 1.0), p = modelViewMatrix * q;
  vW = (modelMatrix * q).xyz / uK;
  // Se estira más de largo que de ancho: la normal se corrige con lo que mide cada eje.
  vN = normalize(normalMatrix * (gira * (normal / vec3(dot(gira[0], gira[0]), dot(gira[1], gira[1]), dot(gira[2], gira[2])))));
  vV = normalize(-p.xyz);
  vS = uv;
  vD = dato;
  gl_Position = projectionMatrix * p;
}`;
const HAZ_F = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec2 vS;
varying vec2 vD;
varying vec3 vW;
uniform float uTam;
void main() {
  float medio = pow(abs(dot(normalize(vN), normalize(vV))), 2.4);
  // La luz va hacia adelante: donde se la vería pasar por delante del pecho del ave, se deshace. Tampoco le ensucia la pupila.
  vec3 ojo = cameraPosition / uK;
  vec2 q = (ojo + (vW - ojo) * (ojo.z / max(0.1, ojo.z - vW.z))).xy / uTam;
  float pecho = smoothstep(0.86, 1.4, length((q - vec2(0.0, 2.5)) / vec2(1.4, 2.4)));
  vec3 luz = vec3(1.0, 0.72, 0.2) * vD.x * (0.35 + 0.65 * vS.y);
  // El soplo: una bocanada blanca que baja girando por el rayo.
  float lejos = (vS.y - 1.0 + vD.y) * 5.0;
  luz += vec3(0.62, 0.82, 1.0) * step(0.0, vD.y) * 1.5 * exp(-lejos * lejos) * (0.55 + 0.45 * sin(vS.x * 18.85 + vS.y * 26.0 - uT * 24.0));
  gl_FragColor = vec4(luz * medio * pecho * smoothstep(0.0, 0.2, vS.y) * smoothstep(1.0, 0.78, vS.y), 1.0);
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
  /** El monte y el agua de una forma de pantalla, con lo suyo para soltarlo. Al girar el celular el de antes queda hasta que el nuevo está. */
  interface Fijo { readonly grupo: Group; readonly monte: Monte; readonly agua: Agua; readonly basura: Basura }
  let fijo: Fijo | null = null, nuevo: Fijo | null = null, plaza: Plaza | null = null, noche: Noche | null = null, hojas: Instancias | null = null;
  const lugaresBasura = new Basura();
  /** Quién es cada quien, con qué nombres se armó, y hacia qué lado se acuesta. */
  let claves: ReturnType<typeof clavesDeLaGente> = [], nombresPuestos: readonly string[] | null = null, lados: readonly number[] = [];
  /** El salto de quien gana a la hoja del medio: se arma una vez, cuando se sabe por dónde pasa sin tocar a nadie. */
  let alMedio: Salto | null = null;
  let puesto: Forma | null = null, anterior: Forma | null = null, nivelPuesto = "";
  /** La hoja de la fiesta, con el material de las otras. Se moldea con la gente, para que el golpe no espere nada. */
  let laBalsa: Instancias | null = null, mideLaBalsa = hojaDeFiesta([]);
  const armarBalsa = (): void => {
    laBalsa = new Instancias(B.add(geoVictoria(false, true)), matHoja, 1, B);
    laBalsa.malla.name = "hoja de la fiesta";
    laBalsa.malla.renderOrder = -6;
    escena.add(laBalsa.malla);
  };
  const flores: { x: number; z: number; r: number; medio: boolean }[] = [];
  let ramo: Instancias | null = null;
  /** Lo que flota, con la forma que le toca a este equipo. Cada una se moldea la primera vez que se usa. */
  const hechas = new Map<string, BufferGeometry>();
  const deFlotar = (cual: "fina" | "justa" | "plato" | "platito" | "flor" | "flor justa"): BufferGeometry => {
    let g = hechas.get(cual);
    if (!g) hechas.set(cual, (g = B.add(cual === "plato" ? geoPlato() : cual === "platito" ? geoPlato(6) : cual === "fina" || cual === "justa" ? geoVictoria(cual === "justa") : geoFlor(cual === "flor justa"))));
    return g;
  };
  const matHoja = B.add(materialDelMonte(luces, { borde: 0.7, tapa: 0.6, dosCaras: true, propia: 1.3 })), matFlor = B.add(materialDelMonte(luces, { borde: 1.1, tapa: 0.4, dosCaras: true, propia: 1.4 }));
  /** Lo que mide el palo entero con el ave en esta pantalla, en metros. */
  let altoAve = ALTO_AVE;
  const soltarFijo = (f: Fijo | null): void => {
    if (!f) return;
    escena.remove(f.grupo);
    f.basura.vaciar();
  };
  /** Empieza el monte y el agua de esta pantalla. El primero se ve desde que hay cielo, y los que siguen, recién enteros. */
  const armarFijo = (ancho: number): void => {
    soltarFijo(nuevo);
    const grupo = new Group(), basura = new Basura(), monte = armarMonte(grupo, ancho, K, o.tema, luces, basura, true), agua = armarAgua(grupo, luces, monte.delCielo, o.tema, K, basura);
    nuevo = { grupo, monte, agua, basura };
    faltaMonte = true;
    if (!fijo) ponerFijo();
  };
  const ponerFijo = (): void => {
    const antes = fijo;
    fijo = nuevo;
    nuevo = null;
    if (fijo) escena.add(fijo.grupo);
    soltarFijo(antes);
    nivelPuesto = "";
  };
  /** Dónde va cada quien en esta pantalla: es una cuenta, y cambia en el acto. */
  const armarLugares = (aspecto: number, e: EntradaGuajojo): void => {
    altoAve = ALTO_AVE * tamanoDelAve(aspecto);
    ave.grupo.position.y = -HUNDIDO * tamanoDelAve(aspecto) * K;
    ave.grupo.scale.setScalar(altoAve * K);
    if (hojas) escena.remove(hojas.malla, ramo!.malla);
    lugaresBasura.vaciar();
    plaza = plazaDe(ordenDeLlegada(e.llegada, e.corrida), aspecto, e.cantos);
    e.noche = noche = new Noche(plaza, e.cantos, lados);
    alMedio = null;
    cuadro = 0;
    const P = plaza;
    hojas = new Instancias(deFlotar("plato"), matHoja, P.hojas.length + P.pie.length + 1, lugaresBasura);
    hojas.malla.name = "hojas";
    hojas.malla.renderOrder = -6;
    // Cada hoja tiene su tamaño y su giro, siempre los mismos.
    deHoja = Float32Array.from({ length: 3 * (P.hojas.length + P.pie.length) }, (_, k) => { const j = Math.floor(k / 3); return k % 3 === 0 ? hash(j, 822) : k % 3 === 1 ? Math.cos(6.28 * hash(j, 823)) : Math.sin(6.28 * hash(j, 823)); });
    cargada = new Float32Array(P.hojas.length + P.pie.length);
    // Las flores, entre hoja y hoja. La grande espera cerrada detrás de la hoja del medio: se abre cuando amanece.
    flores.length = 0;
    flores.push({ x: 0, z: P.medio.z, r: Math.max(1.05 * P.F, 1.1), medio: true });
    P.hojas.forEach((h, j) => {
      if (hash(j, 811) < Math.min(0.24, 5 / P.hojas.length) && Math.abs(h.x) > 0.8 * P.F) flores.push({ x: h.x + (hash(j, 812) < 0.5 ? -1 : 1) * 0.62 * P.F, z: h.z - 0.5 * P.F, r: (0.2 + 0.08 * hash(j, 813)) * Math.max(0.7, P.F), medio: false });
    });
    ramo = new Instancias(deFlotar("flor justa"), matFlor, flores.length, lugaresBasura);
    ramo.malla.renderOrder = -5;
    ramo.malla.name = "flores";
    escena.add(hojas.malla, ramo.malla);
    nivelPuesto = "";
  };
  /** Cuántos cuadros van desde que cambió quién va dónde. */
  let deHoja = new Float32Array(0), cargada = new Float32Array(0), faltaMonte = false, cuadro = 0, hora = 0;
  /** Por dónde iba el canto en el último cuadro. */
  const ultimoCanto = { cual: -1, va: -1 };

  /* ----- la gente y todo lo que brilla */
  /** La gente, y la que la va a reemplazar si cambió algún nombre: se arma aparte, y hasta que está entera se ve la de antes. */
  let gente: Publico | null = null, otra: { gente: Publico; grupo: Group; lados: readonly number[] } | null = null, sombras: SombrasDeContacto | null = null, llamas: Llamas | null = null, brillos: Brillos | null = null, charcos: Brillos | null = null, estelas: Laminas | null = null, ondas: Laminas | null = null, sueno: Sueno | null = null, plumas: InstancedMesh | null = null;
  const carga: number[] = [];
  /** Quiénes siguen en vela en este cuadro, y dónde va cada quien en el plan. */
  let sigue: boolean[] = [], enElPlan: number[] = [];
  let donde: Donde[] = [], cabezas: { x: number; y: number; z: number; pie: number; giro: number; alto: number; enPie: { x: number; y: number; pie: number } }[] = [];
  const enApuros = (): boolean => motor.ajustes.nivel === "baja" || motor.ajustes.nivel === "minima";
  /** Quién es quién en `e`. La misma lista no se mira dos veces. */
  const reconocer = (e: EntradaGuajojo): void => {
    nombresPuestos = e.nombres;
    claves = clavesDeLaGente(e.nombres, e.gente.length);
  };
  const soltarOtra = (): void => {
    otra?.gente.soltar();
    otra = null;
  };
  /** Con otros nombres cambia la gente y nada más. La de antes sigue a la vista, y lo que ya estaba moldeado se usa otra vez. */
  const armarMunecos = (): void => {
    soltarOtra();
    const grupo = new Group();
    otra = { gente: armarPublico(grupo, claves, luces), grupo, lados: ladosDe(claves) };
  };
  const cambiarDeGente = (e: EntradaGuajojo): void => {
    const antes = gente;
    cuadro = 0;
    ({ gente, lados } = otra!);
    escena.add(otra!.grupo);
    otra = null;
    antes?.soltar();
    e.noche = noche = new Noche(plaza!, e.cantos, lados);
  };
  /** Lo que mide en la carta alguien de la fila de adelante, en píxeles de la placa. */
  const altoEnLaCarta = (e: EntradaGuajojo): number => {
    const alto = e.zona ? e.zona.y1 - e.zona.y0 : e.h, c = camaraDe(e.momento, puesto?.aspecto ?? 1.4);
    return ((plaza?.F ?? 1.5) * alto * motor.ajustes.pixelRatio) / (2 * Math.tan(c.fov / 2) * (c.z - 7));
  };
  /**
   * Quiénes van con el muñeco de vinilo y con qué detalle. En un equipo justo nadie: van todos con el liviano, que está armado desde el
   * principio, así ese cambio no cuesta nada. Con cientos o miles tampoco, hasta que quedan los últimos y ya lo sabe toda la sala: ahí
   * cambian todos los que siguen en vela, a la vez, y nada dice quién va a ganar.
   */
  const pedirMunecos = (e: EntradaGuajojo): void => {
    const n = e.gente.length, G = otra?.gente ?? gente!;
    G.cuidar(enApuros());
    if (enApuros()) return G.acercar([], "lejos");
    if (n <= DE_VINILO) {
      const chica = !!e.zona && altoEnLaCarta(e) < CERCA_PX, entera = motor.ajustes.nivel === "alta";
      return G.acercar(e.gente.map((_, i) => i), n <= 16 && entera && !chica ? "cerca" : n <= (entera ? 64 : 24) ? "lejos" : "muylejos");
    }
    if (losUltimos.length) return G.acercar(losUltimos, "lejos");
    const quedan = e.gente.flatMap((p, i) => (p.hace < 0 ? [i] : []));
    if (quedan.length <= LOS_ULTIMOS) G.acercar((losUltimos = quedan), "lejos");
  };
  let losUltimos: number[] = [];
  const armarLaGente = (e: EntradaGuajojo): void => {
    const n = e.gente.length;
    armarBalsa();
    sombras = new SombrasDeContacto(motor, n, 0.42);
    llamas = new Llamas(escena, luces, B, n);
    brillos = new Brillos(luces, B, n * 3 + SUELTAS * 2 + Math.min(620, n * POR_MANTA) + 80);
    charcos = new Brillos(luces, B, 2 * n + 6, true);
    brillos.malla.renderOrder = 5;
    charcos.malla.renderOrder = 1;
    estelas = crearEstelas(luces, B, n + 8);
    ondas = crearOndas(luces, B, Math.min(2 * n + 6, 500));
    sueno = crearSueno(luces, B, n);
    // Las plumas de oro no existen hasta que caen: arriba de todo, sin que nada las tape.
    plumas = new InstancedMesh(B.add(geoPluma()), B.add(materialDelMonte(luces, { borde: 1.6, tapa: 0, dosCaras: true, propia: 2.6 })), n);
    plumas.frustumCulled = false;
    plumas.count = 0;
    plumas.name = "plumas";
    const suyas = plumas;
    B.add({ dispose: () => suyas.dispose() });
    brillos.malla.name = "resplandores";
    estelas.malla.name = "estelas";
    escena.add(brillos.malla, charcos.malla, estelas.malla, ondas.malla, sueno.mantas.malla, sueno.humos.malla, sueno.zetas.malla, plumas);
    donde = e.gente.map(() => ({ x: 0, z: 0, sube: 0, aire: -1, cayo: -1 }));
    cabezas = e.gente.map(() => ({ x: 0, y: 0, z: 0, pie: 0, giro: 0, alto: 1, enPie: { x: 0, y: 0, pie: 0 } }));
    sigue = e.gente.map(() => true);
    enElPlan = e.gente.map(() => 0);
  };

  /* ----- la mirada: mientras pasa, una luz por ojo. Clavada, un rayo para cada quien */
  const uTam = { value: 1 }, hazGeo = B.add(new CylinderGeometry(0.16, 1, 1, 28, 6, true)), haces = new InstancedMesh(hazGeo, B.add(materialDeAire(luces, { uTam }, HAZ_V, HAZ_F, true)), HACES), delHaz = new InstancedBufferAttribute(new Float32Array(2 * HACES), 2);
  hazGeo.setAttribute("dato", delHaz);
  haces.instanceMatrix.setUsage(DynamicDrawUsage);
  delHaz.setUsage(DynamicDrawUsage);
  haces.renderOrder = 3;
  haces.frustumCulled = false;
  haces.count = 0;
  haces.name = "rayos";
  B.add({ dispose: () => haces.dispose() });
  escena.add(haces);

  /* ----- para no crear nada en cada cuadro */
  const vOjo = new Vector3(), vMira = new Vector3(), vArriba = new Vector3(0, 1, 0), v = new Vector3(), dLuna = new Vector3(), dSol = new Vector3(), corona = new Vector3(), vHaz = new Vector3(), qHaz = new Quaternion(), m = new Matrix4(), nudo: Donde = { x: 0, z: 0, sube: 0, aire: -1, cayo: -1 };
  const puesta: PersonaPuesta = { x: 0, y: 0, z: 0, alto: 1, giro: 0, aire: -1, cabecea: 0, susto: 0, alivio: 0, busca: 0, alerta: false, sueno: 0, duerme: 0, festeja: 0, gana: 0, luz: 0, penumbra: 0 };
  /** Donde no se lo ve: a quien se lleva la fiesta lo dibuja ella. */
  const ido: PersonaPuesta = { ...puesta, y: -999 * K, alto: K };
  const haciaDonde = (az: number, el: number, en: Vector3): Vector3 => en.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  /** En su rama, con las alas abiertas y un poco inclinada hacia la gente. */
  const enSuRama: Vuelo = { x: 0, y: 0, z: 0, alas: 0, aleteo: 0, ladea: 0, acuesta: 0, giro: 0, largo: 1, alza: 0, posada: true };
  /**
   * De la vela apagada a dormir en su hoja, de 0 a 1: se queda un instante sin entender, se desploma, rebota y queda. Más rápido que
   * acostarse: tiene que verse de lejos y de reojo.
   */
  const desplome = (hace: number): number => {
    if (hace <= 0.1) return 0;
    const u = (hace - 0.1) / 0.42;
    return u < 1 ? u * u : u < 1.5 ? 1 - 0.13 * Math.sin((Math.PI * (u - 1)) / 0.5) : 1;
  };
  /** De dónde sale la pluma: el pecho del ave a esa hora del amanecer, en unidades del 3D. */
  const pechoDelAve = (alba: number, aspecto: number, en: Vector3): Vector3 => {
    const v = vueloDe(alba, aspecto), tam = altoAve / ALTO_AVE;
    return en.set(v.x * tam * K, ((0.45 * ALTO_AVE - HUNDIDO + v.y) * tam) * K, (v.z * tam + 0.9) * K);
  };

  /** Hace cuánto quedan tan pocos en vela: desde que se durmió quien hacía de más, que es la persona número `sobran` contando desde la última. */
  const recientes: number[] = [];
  const haceQueQuedan = (e: EntradaGuajojo, n: number, sobran: number): number => {
    recientes.length = 0;
    for (let i = 0; i < n; i++) {
      const h = e.gente[i]!.hace;
      if (h >= 0 && (recientes.length <= sobran || h < recientes[sobran]!)) {
        recientes.push(h);
        recientes.sort((a, b) => a - b);
        if (recientes.length > sobran + 1) recientes.pop();
      }
    }
    return recientes[sobran] ?? 9;
  };
  /** Hasta cuánto crecen los que quedan en vela, contra lo que miden. */
  const hastaDonde = (enVela: number, F: number): number => {
    const quiere = Math.max(Math.min(1.3, 1.95 / F), 1.2 / F);
    if (enVela <= plaza!.pie.length || enVela > 40) return quiere;
    return Math.min(quiere, Math.max(Math.min(1.3, quiere), (1.9 * loMasJunto(donde, sigue)) / F));
  };

  /** Cuánto da vuelta la cabeza alguien para mirar a quien le tocó: a quien tiene más cerca de los que tienen un rayo encima. */
  const haciaQuien = (e: EntradaGuajojo, i: number, rayos: number, giro: number): number => {
    const w = donde[i]!;
    let cerca = Infinity, hacia = 0;
    for (let k = 0; k < rayos; k++) {
      const o = donde[e.rayos[k]!.i]!, lejos = Math.hypot(o.x - w.x, o.z - w.z);
      if (lejos < cerca && lejos > 0.01) {
        cerca = lejos;
        hacia = Math.max(-0.95, Math.min(0.95, Math.atan2(o.x - w.x, o.z - w.z) - giro));
      }
    }
    return hacia;
  };

  /** Cuántos cuadros lleva todo armado esperando que empiece el juego, y cuánto se iluminó el monte, de 0 a 1. */
  let esperando = 0, iluminado = 0;
  /** Cuándo se contó por última vez un rato de los saltos que vienen. */
  let contado = performance.now();
  /** Qué tan adelante está la gente cuando amanece: con pocos, la cámara la baja (`camaraDe`). */
  let frente = Infinity;
  /** El último cuadro, y a quiénes se llevó la fiesta: desde ahí los dibuja ella. */
  let ultima: { e: EntradaGuajojo; aspecto: number } | null = null, balsa = 0, festejaSola = false;
  const idos = new Set<number>();
  /** Pone todo en su lugar para lo que dice `e`, mirado desde `ojo`, en metros. */
  const acomodar = (e: EntradaGuajojo, ojo: { x: number; y: number; z: number }, aspecto: number): void => {
    const G = gente!, S = sombras!, luz = brillos!, piso = charcos!, L = llamas!, M = fijo!.monte, P = plaza!, C = noche!, E = estelas!, O = ondas!, Z = sueno!, H = hojas!, pl = plumas!;
    const mo = e.momento, tau = mo.tau, justo = motor.ajustes.sombras === "no", n = Math.min(G.n, e.gente.length), F = P.F;
    let enVela = 0;
    for (let i = 0; i < n; i++) {
      const p = e.gente[i]!;
      enElPlan[i] = p.x;
      if ((sigue[i] = p.hace < 0)) enVela++;
    }
    luces.uT.value = e.t % 600;

    /* ----- la hora, la luna que baja y el sol */
    const alba = e.alba, golpe = tau < 0 ? 1 : 1 - 0.25 * suave(tau / 0.25) + 0.25 * suave((tau - 1) / 1), V = balsa > 0 && festejaSola && esParada(aspecto) ? vueloDeFiesta(vueloDe(mo.alba, aspecto), tau, aspecto, FIESTA.z) : vueloDe(mo.alba, aspecto);
    // La luz del monte sube despacio al empezar, desde las velas: mientras, termina de crecer lo que se está armando. Lo que ya se iluminó no se apaga.
    iluminado = Math.max(iluminado, suave(e.t / 0.9), suave(esperando / 54));
    const fuerza = (1 - 0.75 * e.oscuro) * golpe * (e.zona ? 1 : 0.12 + 0.88 * iluminado);
    M.hora(alba, tau >= 0 ? suave(tau / 2.4) : 0.25 * suave((alba - 0.25) / 0.3), fuerza);
    const elLuna = Math.atan((altoAve * (0.735 - HUNDIDO / ALTO_AVE) - ojo.y) / ojo.z) - 0.05 * mo.va - 0.1 * alba, parada = esParada(aspecto), cam = parada ? camaraDe(mo, aspecto, frente) : null, radio = cam ? Math.atan(2 * LUNA_PARADA.radio * Math.tan(cam.fov / 2)) : 0.205;
    // De noche baja un poco con cada canto. En el celular parado no puede bajar detrás del ave, porque ahí está el contador: va arriba a la derecha.
    if (cam) dLuna.copy(haciaLaPantalla(cam, aspecto, LUNA_PARADA.x, LUNA_PARADA.y + 0.004 * mo.va + 0.05 * alba) as Vector3);
    else haciaDonde(-Math.atan(ojo.x / ojo.z) + 0.035, elLuna, dLuna);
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
    // Quien duerme no se mueve de su hoja, y en el silencio no salta nadie: lo que ya se contó no se cuenta otra vez.
    const canto = Math.min(e.cantos, e.canto.cual), mismoCanto = cuadro > 0 && canto === ultimoCanto.cual, enSilencio = mismoCanto && e.canto.va === ultimoCanto.va && mo.alba < 0;
    if (!enSilencio) for (let i = 0; i < n; i++) if (!mismoCanto || e.gente[i]!.hace < 0) C.donde(i, canto, e.canto.va, donde[i]!);
    ultimoCanto.cual = canto;
    ultimoCanto.va = e.canto.va;
    // La pasada va de quien está en una punta a quien está en la otra: con poca gente se iba al agua vacía, y afuera de la pantalla.
    let alcance = 0.6 * F;
    for (let i = 0; i < n; i++) if (sigue[i]) alcance = Math.max(alcance, Math.abs(donde[i]!.x) + 0.2 * F);
    const mirada = e.mira !== null && e.ojos > 0.02 && mo.alba < 0 ? dondeMira(Math.max(-1, Math.min(1, e.mira)), enElPlan, donde, sigue, alcance, 5) : null, rayos = mirada ? e.cuantosRayos : 0, alerta = !!mirada && e.ojos > 0.3;
    // A quién miran los demás: a quien le toca, mientras le toca.
    let foco = 0;
    for (let i = 0; i < n; i++) foco = Math.max(foco, e.gente[i]!.clavada);

    /* ----- las hojas del agua: se mecen, y se hunden un poco cuando alguien cae */
    const oro = deOro(F, aspecto), corona1 = oro.crece, abre = suave((mo.alba - 0.2) / 1.6), alza = oro.alza * suave((e.alMedio - 0.6) / 0.4), nh = P.hojas.length, enHojas = H.malla.instanceMatrix.array as Float32Array;
    // Las que nadie pisa son más chicas y dejan ver el agua. La que espera a alguien se abre mientras viene en el aire.
    if (!enSilencio) {
      for (let j = 0; j < nh + P.pie.length; j++) carga[j] = 0;
      C.ocupadas(Math.min(e.cantos - 1, e.canto.cual), e.canto.va, (h, cuanto) => (carga[h] = Math.max(carga[h] ?? 0, cuanto)));
    }
    const ahorra = enApuros() && n > SE_AHORRA;
    for (let j = 0; j < nh + P.pie.length; j++) {
      // En un equipo justo, a la hoja que no cambió se la mece uno de cada cuatro cuadros.
      if (ahorra && cuadro > 0 && carga[j] === cargada[j] && (j + cuadro) % 4) continue;
      cargada[j] = carga[j] ?? 0;
      const h = j < nh ? P.hojas[j]! : P.pie[j - nh]!, q = deHoja[3 * j]!, r = P.hoja * K * (j < nh ? 1 : Math.max(1.12, 1.0 / F)) * (0.42 + 0.22 * q + (0.58 - 0.2 * q) * (carga[j] ?? 0)), a = 16 * j, cs = deHoja[3 * j + 1]! * r, sn = deHoja[3 * j + 2]! * r;
      // Con miles de hojas, escribirlas a mano es la mitad del cuadro.
      enHojas[a] = enHojas[a + 10] = cs;
      enHojas[a + 2] = -sn;
      enHojas[a + 8] = sn;
      enHojas[a + 5] = 1.15 * r;
      enHojas[a + 12] = h.x * K;
      enHojas[a + 13] = (0.022 + mece(j, e.t)) * K;
      enHojas[a + 14] = h.z * K;
      enHojas[a + 15] = 1;
    }
    // La hoja grande del medio: cuando amanece su flor se abre y la levanta.
    H.poner(nh + P.pie.length, P.medio.x * K, (0.02 + alza) * K, P.medio.z * K, 1.06 * corona1 * P.hoja * K, 1.16 * corona1 * P.hoja * K, 1.06 * corona1 * P.hoja * K, 0.4);
    H.usar(nh + P.pie.length + 1);
    H.fin();
    // La hoja que sube del agua para la fiesta de quien ganó.
    if (balsa > 0 && laBalsa) {
      const A = FIESTA.alto * K;
      laBalsa.poner(0, 0, (0.05 - 1.2 * (1 - balsa)) * K, FIESTA.z * K - mideLaBalsa.atras * A, mideLaBalsa.x * A, 0.5 * A, mideLaBalsa.z * A);
      laBalsa.usar(1);
      laBalsa.fin();
    }

    flores.forEach((f, j) => {
      const a = f.medio ? 0.42 + 0.58 * abre : 0.9 + 0.1 * Math.sin(e.t * 0.4 + j), r = f.r * K;
      ramo!.poner(j, f.x * K, (0.03 + (f.medio ? 0.72 * alza : 0)) * K, f.z * K, r * a, r * (f.medio ? 1.15 - 0.15 * abre : 1), r * a, j * 1.7);
    });
    ramo!.usar(flores.length);
    ramo!.fin();

    /* ----- la gente */
    const junta = 1 / Math.sqrt(1 + Math.max(0, (ahorra ? LUCES : n) - 14) / 26), dia = 1 - 0.4 * alba;
    luz.empezar();
    piso.empezar();
    E.empezar();
    O.empezar();
    Z.empezar();
    // Cuando quedan los últimos crecen un poco, todos igual: con mucha gente las hojas son chicas y a ellos se los tiene que ver.
    // Crecen de a poco, desde que quedaron pocos o desde que amanece. Con más premios que lugares al pie del ave cada quien sigue en su hoja, y
    // crece hasta donde entra sin tocar a quien tiene al lado.
    const crecen = Math.max(enVela <= P.pie.length ? suave(haceQueQuedan(e, n, P.pie.length - enVela) / 0.8) : 0, suave(mo.alba / 0.8)), estrella = crecen > 0 ? 1.1 + (hastaDonde(enVela, F) - 1.1) * crecen : 1.1;
    const sola = enVela === 1;
    let fx = 0, fz = 0, fuegos = 0, np = 0;
    const turnos = cuadro > 0 && !G.deVinilo && !balsa && (ahorra || (n > 300 && mo.alba < 0 && !mo.casi)), cada = ahorra ? 6 : 3;
    const alumbra = (i: number, hay: number): boolean => !ahorra || hash(i, 871) * hay < LUCES;
    cuadro++;
    const deNoche = suave((e.t - 1) / 2) * (mo.alba < 0 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const p = e.gente[i]!, d = puesta, w = donde[i]!, toca = p.pluma > NADIE;
      if (idos.has(i)) {
        G.poner(i, ido, e.t);
        S.poner(i, 0, 0, 0, 0, -999 * K);
        L.poner(i, 0, -999 * K, 0, 0, 0);
        continue;
      }
      // De a cientos, a quien está quieto se lo vuelve a poner uno de cada tres cuadros: mecerse en el agua no pide más. En un equipo justo,
      // uno de cada seis, y de a miles quien salta va un cuadro sí y uno no.
      const espera = w.aire < 0 && !(w.cayo >= 0 && w.cayo < 0.13) && !p.cabecea && !p.clavada && !p.festeja && !toca && (p.hace < 0 ? p.vela >= 1 && !mo.casi && mo.alba < 0 : p.hace > 4);
      const quieta = turnos && (espera ? (i + cuadro) % cada !== 0 : ahorra && n > 300 && w.aire >= 0 && (i + cuadro) % 2 !== 0);
      if (quieta && !alumbra(i, p.hace < 0 ? enVela : n - enVela) && !(w.cayo >= 0 && w.cayo < 0.34)) {
        // Queda como estaba: de quien duerme se repite su manta, y nada más.
        const q = cabezas[i]!, lado = G.lado(i);
        if (p.hace >= 0) Z.mantas.poner(q.x + lado * (CABEZA_ACOSTADA + 0.23) * q.alto, q.pie + 0.02 * q.alto, q.z + 0.07 * q.alto, 0.62 * q.alto, 0.45 * q.alto, 0.8 * q.alto, lado > 0 ? 0 : Math.PI, e.colores[i] ?? LUCIERNAGA, 1, hash(i, 831));
        else {
          fx += w.x;
          fz += w.z;
          fuegos++;
        }
        continue;
      }
      let sube = w.sube;
      // Quien gana salta a la hoja grande del medio cuando ya no queda nadie más en vela.
      if (i === e.ganador) {
        alMedio ??= saltoAlMedio(w, P.medio, F, F * corona1, donde.flatMap((o, j) => {
          const q = e.gente[j];
          // Quien duerme se puede ir despertando, y quien recibe su pluma tiene los brazos arriba.
          return j === i || !q ? [] : [{ x: o.x, z: o.z, alto: F * (q.hace >= 0 ? 0.8 : q.pluma > NADIE ? 1.4 * estrella : 1.15 * estrella) }];
        }));
        saltar(alMedio, e.alMedio, nudo);
        Object.assign(w, nudo);
        sube = w.sube + alza / F;
      }
      const dormida = p.hace >= 0 ? desplome(p.hace) : 0, clavada = p.hace < 0 ? p.clavada : 0, duerme = dormida * (1 - p.festeja);
      const recibe = toca ? c01((p.pluma + 0.25) / 0.25) : 0, crece = 1 + (estrella - 1) * suave(mo.casi) * (p.hace < 0 ? 1 : 0) + (i === e.ganador ? (corona1 - estrella) * suave(e.alMedio) : 0);
      d.x = w.x * K;
      d.z = w.z * K;
      // Del susto pega un saltito. Cuando la mirada la suelta no: ahí suspira.
      d.y = (PISO + mece(i, e.t) + sube * F + (p.alivio > 0 ? 0 : 0.3 * F * Math.sin(Math.PI * Math.min(1, clavada * 1.02)))) * K;
      d.alto = F * crece * K;
      // Miran a la sala, cada quien un poco hacia el medio.
      d.giro = -0.05 * w.x + (hash(i, 9) - 0.5) * 0.3 + 0.05 * Math.sin(e.t * 0.9 + i);
      d.aire = w.aire;
      d.cabecea = p.cabecea * (1 - dormida);
      d.susto = p.hace < 0 ? p.susto : 0;
      d.alivio = p.hace < 0 ? p.alivio : 0;
      d.alerta = alerta && p.hace < 0;
      d.busca = d.alerta && foco > 0 ? haciaQuien(e, i, rayos, d.giro) * foco * (1 - clavada) : 0;
      // Más de la mitad la da el cuerpo, que gira igual en todos los equipos y con mucha gente. Lo que falta, la cabeza.
      d.giro += CON_EL_CUERPO * d.busca;
      d.busca *= 1 - CON_EL_CUERPO;
      // Con los ojos del ave abiertos a nadie se le escapa un bostezo.
      d.sueno = alerta ? 0 : deNoche * (w.aire >= 0 ? 0 : 1) * (1 - dormida);
      d.duerme = duerme;
      d.festeja = toca ? 0 : p.festeja;
      d.gana = recibe;
      const lejosDeLaMirada = mirada ? Math.hypot(w.x - mirada.x, w.z - mirada.z) / (1.5 * F) : 9, miran = mirada && p.hace < 0 ? e.ojos * Math.exp(-lejosDeLaMirada * lejosDeLaMirada) : 0;
      const tiembla = 0.94 + 0.06 * Math.sin(e.t * 8.3 + i * 2.4);
      // Todas las velas alumbran lo mismo. Quien duerme queda con la luz de sus luciérnagas.
      d.luz = (p.vela * 0.8 * tiembla + 0.5 * Math.max(miran * (1 - foco), 1.3 * p.clavada) + 0.1 * duerme + 0.3 * recibe) * (claro ? 0.6 : 1) * dia;
      d.penumbra = 0.62 * duerme * (1 - alba);
      if (!quieta) G.poner(i, d, e.t);
      const A = d.alto, f = G.mecha(i, v), lado = G.lado(i), arde = p.vela * (0.6 + 0.4 * junta);
      if (!quieta) L.poner(i, f.x, f.y, f.z, A, arde);
      p.brilla = arde + d.luz;
      if (p.vela > 0.01) {
        fx += w.x;
        fz += w.z;
        fuegos++;
      }
      if (p.vela > 0.01 && alumbra(i, enVela)) {
        luz.poner(f.x, f.y + 0.09 * A, f.z + 0.02 * A, 0.52 * A, ORO, 0.4 * junta * dia * tiembla * p.vela);
        if (!justo) piso.poner(d.x, (PISO + 0.05) * K, d.z + 0.2 * A, 0.78 * A, ORO, 0.3 * junta * dia * tiembla * p.vela);
        // El reflejo: donde se vería la llama si el agua fuera un espejo, y de ahí para abajo.
        E.poner(f.x, -f.y - 0.75 * A, f.z, 0.5 * A, 2.3 * A, 1, 0, ORO, 1.1 * junta * dia * tiembla * p.vela, i * 1.9);
      }
      if (!quieta && !justo) S.poner(i, d.x + lado * 0.05 * A * duerme, d.z, (0.2 + 0.2 * duerme) * A, (0.13 + 0.05 * duerme) * A, (PISO + 0.012) * K);

      // La hoja de quien tiene la mirada encima, iluminada: con muchos a la vez, se sabe quiénes son de un vistazo.
      if (p.clavada > 0.01) piso.poner(d.x, (PISO + 0.07) * K, d.z + 0.08 * A, 1.15 * A, OJOS, 0.95 * p.clavada, 0.9 * A);
      // El aro del color de su ficha: se sabe de quién es cada nombre aunque haya varios.
      if (p.aro > 0.01) O.poner(d.x, (PISO + 0.16) * K, d.z, 1.15 * P.hoja * K, 1, 1.15 * P.hoja * K, 0, p.marca, -1, 1.7 * p.aro);

      /* quien se durmió: el humo, las luciérnagas que llegan, la manta y la z */
      if (p.hace >= 0) {
        if (p.hace < 0.55) {
          // El soplo llega: el agua se riza y las chispas de la vela salen volando.
          O.poner(d.x, 0.013 * K, d.z, 3.4 * A, 1, 3.4 * A, 0, SOPLA, p.hace / 0.55, 0.9);
          if (n <= 200) for (let q = 0; q < 6; q++) {
            const u = p.hace / 0.55, a = 6.28 * hash(i * 7 + q, 881), lejos = (0.25 + 0.75 * hash(i * 7 + q, 882)) * Math.sqrt(u) * A;
            luz.poner(f.x + Math.cos(a) * lejos, d.y + (0.5 + 0.5 * hash(q, 883) * u - 0.35 * u * u) * A, f.z + (0.25 + 0.5 * Math.abs(Math.sin(a))) * lejos, 0.075 * A, ORO, 2.4 * (1 - u));
          }
        }
        // Al caer en su hoja, la hoja golpea el agua.
        if (p.hace > 0.5 && p.hace < 1.1) O.poner(d.x, 0.012 * K, d.z, 2.7 * A, 1, 2.7 * A, 0, claro ? 0xffe2c0 : 0x9fc8ea, (p.hace - 0.5) / 0.6, 0.7);
        if (p.hace < 3) Z.humos.poner(f.x, f.y, f.z, 0.5 * A, 1.25 * A, 1, 0, claro ? 0xf2e6ee : 0xb9cbe6, p.hace, i * 1.3);
        const tapa = suave((p.hace - 0.55) / 1.2) * (1 - suave((p.festeja - 0.05) / 0.3)), mx = d.x + lado * 0.23 * A, my = d.y + 0.02 * A;
        if (tapa > 0.01) {
          Z.mantas.poner(mx, my, d.z + 0.07 * A, 0.62 * A, 0.45 * A, 0.8 * A, lado > 0 ? 0 : Math.PI, e.colores[i] ?? LUCIERNAGA, tapa, hash(i, 831));
          if (alumbra(i, n - enVela)) luz.poner(mx, my + 0.24 * A, d.z + 0.1 * A, 0.72 * A, 0x9fdc58, 0.2 * tapa * junta * dia * (0.88 + 0.12 * Math.sin(e.t * 1.5 + 40 * hash(i, 831))), 0.5 * A);
          if (alumbra(i, n - enVela)) E.poner(mx, -1.0 * A, d.z, 1.1 * A, 1.3 * A, 1, 0, 0x7fc048, 0.34 * tapa * junta * dia, i * 2.3);
        }
        const cuantas = Math.max(2, Math.round((n <= 50 ? POR_MANTA : n <= 100 ? 6 : 3) * (0.4 + 0.6 * motor.ajustes.particulas))), va = p.festeja > 0 && tau >= 0;
        if (p.hace < 2.2 || va) for (let q = 0; q < cuantas; q++) {
          // Vienen de todos lados y se posan. Cuando amanece suben todas juntas.
          const h1 = hash(i * 17 + q, 841), h2 = hash(i * 17 + q, 842), k = va ? suave((tau - 0.12 - 0.5 * h1) / 1.6) : 1 - suave((p.hace - 0.1 - 0.5 * h1) / 1.1), ang = 6.28 * h2 + (va ? 1.5 : 2.6) * k, r = (0.3 + (va ? 1.1 : 2.2) * k) * A;
          const fuerte = va ? Math.sin(Math.PI * c01((tau - 0.1 - 0.5 * h1) / 2.8)) : c01(p.hace / 0.3) * (1 - suave((p.hace - 1.6) / 0.6));
          if (fuerte > 0.02) luz.poner(mx + Math.cos(ang) * r, my + (0.3 + 0.2 * h1 + (va ? 3.4 : 1.3) * k) * A, d.z + Math.sin(ang) * r * 0.6, 0.085 * Math.max(0.6, F) * K, LUCIERNAGA, 1.5 * fuerte);
        }
        // Una sola z por persona, que sube despacio.
        if (p.hace > 0.6 && n <= 64) {
          // La primera sale apenas cae, más grande.
          const u = ((p.hace - 0.6) * 0.34) % 1, grande = 1.35 + 0.5 * (1 - suave((p.hace - 2.4) / 0.6)), ve = Math.sin(Math.PI * u) * (1 - suave(p.festeja / 0.2)) * 0.95;
          if (ve > 0.02) Z.zetas.poner(d.x - lado * (0.3 + 0.08 * Math.sin(u * 7 + i)) * A, d.y + (0.42 + 0.66 * u) * A, d.z + 0.3 * A, (0.11 + 0.12 * u) * grande * A, (0.11 + 0.12 * u) * grande * A, 1, 0, 0xdff2ff, ve, 0);
        }
      }
      /* las ondas de quien salta */
      if (w.cayo >= 0 && w.cayo < 0.34) O.poner(d.x, 0.012 * K, d.z, 1.9 * A, 1, 1.9 * A, 0, claro ? 0xffe2c0 : 0x9fc8ea, w.cayo / 0.34, 0.5 * junta);

      /* la pluma de oro que cae en sus manos */
      const cae = mo.alba - p.pluma, baja = p.baja || Math.min(1, Math.max(0.2, cae));
      if (toca && p.pluma > -baja && mo.alba >= 0) {
        // Se la suelta el ave, desde donde está volando, y baja en curva hasta las manos.
        G.manos(i, m);
        const q = c01((p.pluma + baja) / baja), falta = 1 - q, primera = i === e.ganador || p.baja > 0;
        // Con varios premios, la del primero sale igual a las otras y se agranda con el golpe.
        const mayor = primera ? (p.baja ? suave((p.pluma + 0.25) / 0.5) : 1) : 0, l = (oro.plumas + (oro.pluma - oro.plumas) * mayor) * A, brilla = 0.4 + 0.6 * suave(1 - Math.abs(p.pluma) / 0.5);
        const x = m.elements[12]!, y = m.elements[13]!, z = m.elements[14]!, vaiven = Math.sin(p.pluma * 4.2 + i) * falta;
        const de = pechoDelAve(cae - baja, aspecto, v), va = Math.pow(falta, 1.6), cuelga = 1 - Math.pow(q, 1.35);
        // Cae por un costado, ladeada y sin ponerse nunca de canto: derecha y encima del sombrero parecía una llama.
        const aparte = suave(2.5 * falta) * suave(3 * q);
        const px = x + (de.x - x) * va + (vaiven * Math.min(1, 4 * q) * 0.7 + aparte * (sola ? 1.15 : 0.35)) * A, py = y + (de.y - y) * cuelga, pz = z + 0.04 * A + (de.z - z) * va;
        const gira = vaiven * 0.6 - 0.55 * aparte + 0.07 * Math.sin(e.t * 2.2), cs = Math.cos(gira), sn = Math.sin(gira), vuelta = Math.cos(p.pluma > 0 ? 0.25 * Math.sin(e.t * 1.4) : 0.75 * Math.sin(p.pluma * 5)), a1 = l * vuelta;
        m.set(a1 * cs, -l * sn, 0, px, a1 * sn, l * cs, 0, py, 0, 0, l, pz, 0, 0, 0, 1);
        pl.setMatrixAt(np++, m);
        luz.poner(px - 0.5 * l * sn, py + 0.5 * l * cs, pz - 0.3 * A, (0.9 + 0.6 * mayor) * A, PLUMA, (0.15 + 0.02 * mayor) * brilla * q);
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
      q.x = d.x - lado * CABEZA_ACOSTADA * A * duerme;
      q.pie = d.y;
      // La ficha va sobre la coronilla. Quien recibe su pluma tiene los brazos arriba, y su nombre queda más alto que la pluma.
      // Cuando amanece con varios en vela, el de quien todavía no la recibió sube igual: más abajo le tapaba la cara a quien está atrás.
      const parada = CORONILLA + 0.95 * Math.max(recibe > 0 ? 1 : 0, enVela > 1 && p.hace < 0 ? suave(mo.alba / 0.9) : 0);
      // Baja con ella mientras se desploma, sin saltar.
      q.y = d.y + (parada + (CORONILLA_DORMIDA - parada) * c01(duerme)) * A;
      q.enPie.x = d.x;
      q.enPie.pie = (PISO + mece(i, e.t) + sube * F) * K;
      q.enPie.y = q.enPie.pie + CORONILLA * A;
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
    // Clavada, mira al medio de quienes le tocan. La pupila va para donde cae la luz: el lugar del plan no siempre queda del mismo lado que la hoja.
    let haciaX = mirada ? mirada.x : 0;
    let suma = 0, pesa = 0;
    for (let k = 0; k < rayos; k++) {
      suma += donde[e.rayos[k]!.i]!.x * e.rayos[k]!.tiene;
      pesa += e.rayos[k]!.tiene;
    }
    if (pesa > 0) haciaX += (suma / pesa - haciaX) * (1 - e.pasea);
    if (mo.alba < 0 && e.alas > 0) {
      enSuRama.alas = e.alas;
      enSuRama.aleteo = e.bate;
      enSuRama.acuesta = 0.07 * e.alas + 0.05 * Math.max(0, e.bate);
      enSuRama.alza = 0.34 - 0.2 * Math.max(0, e.bate);
    }
    ave.poner(e.t, ojos, mirada ? Math.max(-1, Math.min(1, haciaX / P.pie[2]!.x)) : e.pupila, e.canta, mo.alba >= 0 ? V : e.alas > 0 ? enSuRama : undefined);
    fijo!.agua.poner(Math.max(e.canta, 0.8 * suave(mo.alba / 0.6)), ojos, V);
    ave.corona(corona).multiplyScalar(altoAve * K).add(ave.grupo.position);
    uTam.value = altoAve / ALTO_AVE;
    /** Un rayo, del ojo `l` a un lugar del agua, en metros. */
    const rayo = (k: number, l: number, x: number, y: number, z: number, ancho: number, fuerza: number, soplo: number): void => {
      ave.ojo(l, vOjo).multiplyScalar(altoAve * K).add(ave.grupo.position);
      vHaz.set(x * K, y * K, z * K);
      vMira.copy(vOjo).sub(vHaz);
      const largo = vMira.length(), w = ancho * K;
      m.compose(vHaz.add(vOjo).multiplyScalar(0.5), qHaz.setFromUnitVectors(vArriba, vMira.normalize()), v.set(w, largo, w));
      haces.setMatrixAt(k, m);
      delHaz.setXY(k, fuerza, soplo);
    };
    for (const l of [-1, 1]) {
      ave.ojo(l, vOjo).multiplyScalar(altoAve * K).add(ave.grupo.position);
      if (ojos > 0.02) luz.poner(vOjo.x, vOjo.y, vOjo.z + 0.2 * K, 1.5 * K, OJOS, 0.42 * ojos * (mo.alba >= 0 ? 0.4 : 1), 1.5 * K);
    }
    let nr = 0;
    // Las dos luces anchas se apagan a medida que se clava y se prenden a medida que suelta: nunca de golpe.
    if (mirada && e.pasea > 0.004) for (const l of LOS_DOS) {
      // Los dos se abren hacia los costados de su cuerpo. Si mira lejos para un lado, alumbra el ojo de ese lado.
      const lejos = Math.abs(mirada.x);
      rayo(nr++, l, mirada.x + l * Math.max(0, Math.min(2.3, 0.75 * alcance) - lejos), 0.35 * F, mirada.z, 0.62 * Math.max(0.8, F), 0.5 * e.ojos * e.pasea * (Math.sign(mirada.x) === l ? 1 : 1 - suave((lejos - 0.9) / 1.4)), -1);
    }
    if (mirada) for (let k = 0; k < rayos; k++) {
      // Clavada: cada rayo se afina y va derecho a la vela de quien le tocó, desde el ojo de ese lado.
      const r = e.rayos[k]!, w = donde[r.i]!, sale = mirada.x + (rayos > 1 ? (k / (rayos - 1) - 0.5) * F : 0);
      // A una sola la miran los dos.
      if (r.va * r.luz > 0.004) for (const l of r.dos ? LOS_DOS : [w.x < 0 ? -1 : 1]) rayo(nr++, l, sale + (w.x - sale) * r.va, 0.45 * F, mirada.z + (w.z - mirada.z) * r.va, (0.62 - 0.14 * r.va) * Math.max(0.8, F), 0.95 * r.va * e.ojos * r.luz, r.soplo);
    }
    haces.count = nr;
    haces.instanceMatrix.needsUpdate = delHaz.needsUpdate = true;
    if (mirada) piso.poner(mirada.x * K, (PISO + 0.07) * K, mirada.z * K, 1.25 * Math.max(0.9, F) * K, OJOS, 0.55 * e.ojos * e.pasea, 0.95 * Math.max(0.9, F) * K);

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
      const otraGente = nombresPuestos !== e.nombres;
      if (otraGente) reconocer(e);
      // Con un salto de la hora no vale lo que quedó puesto del cuadro anterior.
      if (Math.abs(e.t - hora) > 0.25) cuadro = 0;
      hora = e.t;
      sinAzarDeTres(() => {
        if (!puesto || (quieta && esOtraForma(forma, puesto))) {
          puesto = forma;
          armarLugares(aspecto, e);
          armarFijo(ancho);
        }
        if (otraGente || !gente) {
          armarMunecos();
          if (!gente) cambiarDeGente(e);
          losUltimos = [];
          nivelPuesto = "";
        }
        if (!sombras) armarLaGente(e);
        if (nivelPuesto !== motor.ajustes.nivel) {
          nivelPuesto = motor.ajustes.nivel;
          cuadro = 0;
          const justo = motor.ajustes.sombras === "no", nh = plaza!.hojas.length;
          for (const f of [fijo, nuevo]) {
            f?.monte.calidad(motor.ajustes.nivel);
            f?.agua.justa(justo);
          }
          ave.justo(justo);
          sueno!.justo(justo);
          hojas!.malla.geometry = deFlotar(nh > HOJAS_CHICAS ? "platito" : justo ? "plato" : nh > HOJAS_FINAS || motor.ajustes.nivel !== "alta" ? "justa" : "fina");
          ramo!.malla.geometry = deFlotar(justo ? "flor justa" : "flor");
          pedirMunecos(e);
        } else if (e.gente.length > DE_VINILO && !losUltimos.length) pedirMunecos(e);
        // Lo que falta armar, de a un pedazo por cuadro y siempre en el mismo orden: primero el monte y después los muñecos.
        // Para un video se arma todo antes del primer cuadro: ahí nadie espera, y no puede quedar filmada la escena a medio armar.
        do {
          faltaMonte = faltaMonte && (nuevo ?? fijo!).monte.seguir();
          if (!faltaMonte && nuevo) ponerFijo();
          e.falta = faltaMonte || (otra?.gente ?? gente!).seguir();
          if (!e.falta && otra) cambiarDeGente(e);
        } while (e.falta && enElVideo());
      });
      // Con el cartel de las reglas adelante el juego espera en la hora cero: apenas está todo armado, el curichi se ilumina ahí atrás.
      if (!e.t && !e.falta) esperando++;
      if (motor.auditoria) {
        // Lo que dibujó el cuadro anterior: llamadas y triángulos (las mide el auditor de rendimiento).
        const a = motor.auditoria as unknown as Record<string, number>;
        a.llamadas = motor.renderer.info.render.calls;
        a.triangulos = motor.renderer.info.render.triangles;
        a.maxLlamadas = Math.max(a.maxLlamadas ?? 0, a.llamadas);
      }
      const yaDormian = (c: number): boolean[] => e.duermeEn.map((x) => x >= 0 && x < c), suena = e.canto.va > 0 ? e.canto.cual : e.canto.cual - 1;
      noche!.contar(Math.min(e.cantos - 1, suena), yaDormian);
      // El canto que viene se cuenta mientras suena este, un rato por cuadro: cuando empieza ya está.
      const desde = performance.now(), hasta = desde + Math.max(CONTANDO.menos, Math.min(CONTANDO.mas, CONTANDO.parte * (desde - contado)));
      contado = desde;
      if (!e.zona) while (noche!.adelantar(suena + 1, yaDormian) && performance.now() < hasta);
      frente = e.momento.alba >= 0 ? frenteDe(e, noche!) : Infinity;
      const cam = camaraDe(e.momento, aspecto, frente);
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
      if (id === ID_AVE) return motor.pantalla([corona.x, corona.y, corona.z], [corona.x, corona.y - CARA_AVE * altoAve * K, corona.z]);
      if (id <= DE_PIE) {
        const c = cabezas[DE_PIE - id], q = c?.enPie;
        return q ? motor.pantalla([q.x, q.y, c.z], [q.x, q.pie, c.z]) : null;
      }
      const c = cabezas[id];
      return c ? motor.pantalla([c.x, c.y, c.z], [c.x, c.pie, c.z]) : null;
    },
    destruir() {
      gente?.soltar();
      soltarOtra();
      soltarFijo(fijo);
      soltarFijo(nuevo);
      lugaresBasura.vaciar();
    },
    conSuGente: true,
    fiesta: ({ ganadores }) => ({
      lugar: { x: 0, y: 0.11 * K, z: FIESTA.z * K, giro: 0, alto: FIESTA.alto * K },
      ancho: 2 * 0.8 * orillaDe(ultima?.aspecto ?? 1.78, FIESTA.z) * K,
      elevacion: 0.05,
      vuelta: VUELTA_FIESTA,
      sinTarima: ganadores.length === 1,
      // La hoja se mide cada vez que se arma el podio: al juntar a los de todos los premios pueden ser más que los que ganaron acá.
      alArmarPodio(podios) {
        festejaSola = podios.length === 1;
        mideLaBalsa = hojaDeFiesta(podios.map((p) => ({ x: p.x / ALTO_DE_ALGUIEN, z: p.z / ALTO_DE_ALGUIEN })));
      },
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
  return (names, winners, beacon, done) => {
    // Quién es quién se mira antes de que salga el show: con cientos de personas, en el primer cuadro se notaba.
    clavesDeLaGente(names, names.length);
    return m.guajojoPixi3D(montaje)(names, winners, beacon, done);
  };
};
