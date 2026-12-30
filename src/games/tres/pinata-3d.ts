import { DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, PlaneGeometry } from "three";
import { ALTO, luzDeAdentro, luzDelGolpe, clamp, suave, type Punto } from "../pixi/pinata-ronda";
import { perfilFiel, type Pose3D } from "./camara";
import type { ConFiesta, LugarDeFiesta } from "./fiesta";
import { definir3D, type Motor3D } from "./motor";
import { Proyector, azimutDe, cajaDePersona, elevacionDe, escala, poseFrontal, ELEVACION } from "./pinata-3d-mapa";
import { relojes } from "./pinata-3d-molde";
import { pintarSombra } from "./pinata-3d-papel";
import { crearPatio } from "./pinata-3d-patio";
import { crearPina, crearRotura, type Golpe } from "./pinata-3d-pina";
import { textura, type Ctx } from "./pinata-3d-piezas";
import { crearRonda } from "./pinata-3d-ronda";
import type { Caja, EntradaPinata, MontajePinata3D, VistaPinata3D } from "./pinata-3d-tipos";
import type { Lanzador, OpcionesVista } from "./tipos";

export type { EntradaPinata } from "./pinata-3d-tipos";

/**
 * La piñata en 3D, con three.js. Se ve por defecto: la piñata está en la lista de juegos con 3D (`JUEGOS_CON_3D`).
 *
 * Adentro de la piñata hay un dulce para cada quien, menos uno: en su lugar hay una estrella. No decide ni calcula nada del sorteo: dibuja
 * lo que `pixi/pinata.ts` ya puso, a la hora del cuadro. El estadio de PixiJS queda encima, transparente, con el relator, el cartel, el
 * contador y las fichas de nombre. El 3D no sabe quién gana: para quién es cada estrella le llega cuando ya baja a sus manos.
 *
 * El lugar es el patio de una casa vieja de Sucre el día de un cumpleaños (`pinata-3d-patio.ts`). La piñata y la gente toman luces de
 * verdad. El patio lleva la suya ya pintada, y por eso pesa poco.
 *
 * Sin azar: lo que se mueve es función de la hora del juego y de lo que dice el 2D, y lo que parece azar sale de `hash`.
 */

const PERFIL = perfilFiel(ELEVACION);

type V3 = [number, number, number];

/** Las luces de la piñata y de la gente: la pareja, la de adelante y la que les marca el borde desde atrás. */
const LUCES = {
  oscuro: { cielo: 0xc4b2ff, suelo: 0xffa876, pareja: 1.7, adelante: 0xffe0b0, fuerza: 2.5, desde: [-46, 62, 84], borde: 0xff7fc4, orilla: 1.9, sombra: 0.5 },
  claro: { cielo: 0xeef5ff, suelo: 0xf0bd92, pareja: 1.95, adelante: 0xfff0cf, fuerza: 2.5, desde: [-62, 70, 66], borde: 0xffe6bd, orilla: 1.1, sombra: 0.36 },
} as const;

/** Con qué ritmo se apaga lo que levanta un palo, y cuánto se entusiasma la gente. */
export const sacudidaDe = (edad: number): number => (edad < 0 ? 0 : Math.exp(-5.5 * edad));
export const fiestaDe = (edad: number, rotura: number): number => (rotura >= 0 ? clamp(rotura / 0.4, 0, 1) : edad < 0 ? 0 : 0.42 * clamp(edad / 0.12, 0, 1) * (1 - suave(edad, 0.75, 1.15)));

const fabrica = (motor: Motor3D, o: OpcionesVista): VistaPinata3D & ConFiesta => {
  const B = motor.basura, tema = motor.tema, LZ = LUCES[tema], r = relojes();
  const hemi = new HemisphereLight(LZ.cielo, LZ.suelo, LZ.pareja);
  const adelante = new DirectionalLight(LZ.adelante, LZ.fuerza), borde = new DirectionalLight(LZ.borde, LZ.orilla);
  adelante.position.set(LZ.desde[0], LZ.desde[1], LZ.desde[2]);
  borde.position.set(54, 34, -72);
  motor.escena.add(hemi, adelante, borde);

  const escenario = new Group();
  motor.escena.add(escenario);
  const c: Ctx = { motor, B, tema, escenario };
  const patio = crearPatio(c, r), ronda = crearRonda(c, patio.grupo, !!o.veniaDe), pina = crearPina(c, r), rotura = crearRotura(c, r);

  // La sombra de la piñata, que cuelga: se achica con la altura.
  const geoSombra = B.add(new PlaneGeometry(2.5, 2.5));
  geoSombra.rotateX(-Math.PI / 2);
  const sombra = new Mesh(geoSombra, B.add(new MeshBasicMaterial({ color: 0x000000, map: textura(c, 64, 64, pintarSombra), transparent: true, opacity: LZ.sombra, depthWrite: false })));
  sombra.frustumCulled = false;
  escenario.add(sombra);

  const proy = new Proyector(), W: V3 = [0, 0, 0], enElAire: Golpe[] = [];
  let yGlobal = 0, sEsc = 1;
  /** La hora de juego del golpe, desde que empieza la fiesta: ahí el 2D ya no manda la suya. */
  let golpe: number | null = null;
  /** La pantalla y la unidad del último cuadro dibujado, para decir dónde quedó cada persona. */
  let dibujado: { e: EntradaPinata; caja: Caja | null } | null = null;

  /** Un punto del 2D en el escenario (píxeles), en el plano de la piñata. */
  const lugar = (x: number, y: number): Punto => {
    proy.plano(x, y, 0, W);
    return { x: W[0] / sEsc, y: (W[1] - yGlobal) / sEsc, z: 0 };
  };
  /** La cámara del cuadro: la misma cuenta para dibujar y para medir antes de dibujar. */
  const poseDe = (e: EntradaPinata): Pose3D => poseFrontal(e.cam, e.w, e.h, e.u, e.mundo.piso, elevacionDe(e.cam.zoom, e.rotura, e.corona), azimutDe(e.t));
  /** Fija el proyector, la escala y el piso del escenario para el cuadro `e` visto con `p`. */
  const fijar = (e: EntradaPinata, p: Pose3D): void => {
    sEsc = escala(e.u);
    proy.fijar(p, e.cam, e.w, e.h);
    // El piso del 2D es el piso del 3D: la altura donde cae, en el plano de la piñata, la línea del suelo.
    proy.plano(e.cam.x, e.mundo.piso, 0, W);
    yGlobal = W[1];
  };
  /** Un punto del patio en el mundo de three.js. */
  const alMundo = (e: EntradaPinata, x: number, y: number, z: number): V3 => [(e.w / 2 + x * e.mundo.k) * sEsc, yGlobal + y * e.mundo.k * sEsc, z * e.mundo.k * sEsc];
  /** La caja en la pantalla de quien tiene la estrella del primer lugar, con ella en alto. Con el proyector ya fijado. */
  const cajaDe = (e: EntradaPinata, p: Pose3D): Caja | null => {
    const a = ronda.destacada(e);
    return a && cajaDePersona(p, e.w, e.h, a, (x, y, z) => alMundo(e, x, y, z));
  };

  return {
    frame(entrada) {
      const e = golpe === null ? entrada : { ...entrada, corona: entrada.t - golpe, rotura: entrada.t - golpe + 2.2, golpes: [], ronda: { ...entrada.ronda, ritmo: 1 } };
      motor.cuadro(e, PERFIL, (_mapa, pose) => {
        const m = e.mundo, p = poseDe(e);
        // La cámara de frente y apenas desde arriba: mira lo que mira el director del 2D, a la distancia en que el plano de la piñata se ve del mismo alto.
        Object.assign(pose, { pos: p.pos, mira: p.mira, fov: p.fov, giro: p.giro });
        fijar(e, p);
        escenario.position.set(0, yGlobal, 0);
        escenario.scale.setScalar(sEsc);

        // La luz baja apenas mientras bailan las estrellas. El patio nunca se apaga.
        const f = luzDelGolpe(e.rotura, e.corona), deCerca = 0.35 + 0.65 * f;
        hemi.intensity = LZ.pareja * deCerca;
        adelante.intensity = LZ.fuerza * deCerca;
        borde.intensity = LZ.orilla * (0.6 + 0.4 * f);

        // La hora, el último palo y la fiesta: lo que mueve el papel.
        const palos = e.golpes ?? [], ultimo = palos.length ? palos[palos.length - 1]!.edad : -1;
        r.t.value = e.t;
        r.golpe.value = sacudidaDe(ultimo);
        r.fiesta.value = fiestaDe(ultimo, e.rotura);
        patio.actualizar(e, f);

        // La piñata, su cuerda y la rotura.
        const oll = lugar(e.olla.x, e.olla.y), gancho = lugar(e.cuerda.x, e.cuerda.y);
        pina.poner({
          ver: e.olla.ver, corona: e.corona, x: oll.x, y: oll.y, z: 0, R: m.R, escX: e.olla.escX, escY: e.olla.escY, rot: e.olla.rot,
          grietas: e.olla.grietas, adentro: luzDeAdentro(e.t, e.olla.grietas), t: e.t, cx: gancho.x, cy: gancho.y, cz: 0, k: m.k,
        });
        rotura.poner({ edad: e.rotura, ox: oll.x, oy: oll.y, oz: 0, R: m.R, k: m.k, rot: e.olla.rot, particulas: motor.ajustes.particulas });
        enElAire.length = 0;
        for (const g of palos) {
          if (g.edad > 1.3) continue;
          const q = lugar(g.x, g.y);
          enElAire.push({ edad: g.edad, x: q.x, y: q.y, semilla: g.semilla });
        }
        rotura.golpes(enElAire, m.R, m.k, motor.ajustes.particulas);
        sombra.visible = e.olla.ver;
        const chica = 1 / (1 + Math.max(0, oll.y) / (m.R * 10));
        sombra.position.set(oll.x, 0.8, 0);
        sombra.scale.set(m.R * 1.5 * chica, 1, m.R * 0.7 * chica);

        // La gente, sus dulces y las estrellas, en las unidades del patio.
        ronda.actualizar(e, { x: (oll.x - e.w / 2) / m.k, y: oll.y / m.k, z: 0 }, m.R / m.k, f);

        dibujado = { e: { ...e, cam: { ...e.cam } }, caja: cajaDe(e, p) };
        const au = motor.auditoria;
        if (au) {
          // Lo que costó el cuadro anterior en la placa, para el auditor de rendimiento, y dónde está cada persona.
          const info = motor.renderer.info.render;
          Object.assign(au, { llamadas: info.calls, triangulos: info.triangles });
          au.puestos.length = 0;
          e.ronda.nombres.forEach((_, i) => {
            const q = ronda.dondeEsta(i);
            if (q) au.puestos.push({ persona: i, x: q.x, z: q.z });
          });
        }
      });
    },
    // Los nombres van donde dice `dondeEsta`, que además sabe en qué fila está cada quien.
    pantallaDe: () => null,
    dondeEsta(i) {
      const q = ronda.dondeEsta(i), e = dibujado?.e;
      if (!q || !e) return null;
      const a = motor.proyectar(...alMundo(e, q.x, q.arriba, q.z)), b = motor.proyectar(...alMundo(e, q.x, q.y, q.z));
      return a && b ? { x: a.x, arriba: a.y, pie: b.y, fila: q.fila } : null;
    },
    cajaParaDespejar(e): Caja | null {
      // La misma cámara y el mismo lugar que el cuadro va a dibujar con `e`, sin dibujar: el 2D despeja con esto y recién
      // después se dibuja, así el cuadro que se ve ya trae el despeje.
      const p = poseDe(e);
      fijar(e, p);
      return cajaDe(e, p);
    },
    cajaDestacada: () => dibujado?.caja ?? null,
    conSuGente: true,
    // Quien ganó festeja en el medio del patio, donde colgaba la piñata, con su estrella de corona. Atrás están todos los dulces prendidos, y le siguen echando mistura.
    fiesta({ retrato }) {
      const e = dibujado?.e;
      if (!e) return null;
      golpe = e.t - e.corona;
      // Desde acá la mistura le cae a quien ganó en su tarima: sigue sola, con la hora.
      ronda.tarima = { x: 0, y: 0, z: retrato ? 90 : 120 };
      const mide = e.mundo.k * sEsc, en = (p: { x: number; y: number; z: number; giro?: number }, alto: number): LugarDeFiesta => {
        const [x, y, z] = alMundo(e, p.x, p.y, p.z);
        return { x, y, z, giro: p.giro ?? 0, alto: alto * mide };
      };
      return {
        lugar: en(ronda.tarima, ALTO * (retrato ? 2.3 : 2.9)),
        ancho: (retrato ? 340 : 900) * mide,
        // En una pantalla parada la gente entra justa: si la cámara girara, los de un costado se irían por el borde.
        ...(retrato ? { vuelta: 0.04 } : {}),
        cae: "mistura",
        obsequio: () => {
          const corona = new Group(), estrella = ronda.estrella();
          estrella.scale.setScalar(10.5);
          estrella.position.set(0, 23, 3);
          corona.add(estrella);
          return { cosa: corona, donde: "cabeza", yaLoTiene: true };
        },
        gente: {
          donde(i) {
            const p = ronda.parada(i, { ...e, t: (dibujado?.e.t ?? e.t) });
            return p && en(p, ALTO * p.esc);
          },
          sacar: (i) => ronda.sacar(i),
        },
      };
    },
    destruir() {
      dibujado = null;
    },
  };
};

/** La vista sin el motor de WebGL: para las pruebas, con un motor de mentira. */
export const fabricaPinata = fabrica;

/** `definir3D` arma el motor y la vista. Acá se le suma lo propio de la piñata: dónde está cada persona y las medidas del final. */
export const montaje: MontajePinata3D = (lienzoPixi, o) => {
  const hecha: { vista?: VistaPinata3D } = {};
  const base = definir3D<EntradaPinata>((motor, op) => (hecha.vista = fabrica(motor, op)))(lienzoPixi, o);
  const propia = hecha.vista;
  if (!base || !propia) return null;
  return { ...base, dondeEsta: (i) => propia.dondeEsta(i), cajaParaDespejar: (e) => propia.cajaParaDespejar(e), cajaDestacada: () => propia.cajaDestacada() };
};

/** Lo que `registro.ts` busca: no hay que editar ningún otro archivo para que la piñata aparezca en 3D. */
export const lanzador3D = async (): Promise<Lanzador> => {
  const m = await import("../pixi/pinata");
  return (names, winners, beacon, done) => m.pinataPixi(names, winners, beacon, done, montaje);
};
