/**
 * El muñeco del vestidor: uno solo, en un solo lienzo, que respira, pestañea, gira con el dedo y festeja cada cambio. Las fotos de las
 * opciones salen del mismo lienzo, de a una por cuadro y después de lo que la persona está tocando: ningún toque espera por ellas.
 *
 * Si el aparato no puede con el 3D, o lo pierde en el medio, el muñeco es una foto que se saca de nuevo con cada cambio (`sin-placa.ts`).
 *
 * Este archivo trae three.js: se carga solo con `import()`.
 */
import { DirectionalLight, HemisphereLight, OrthographicCamera, Scene, WebGLRenderer } from "three";
import { enLoMinimo } from "../games/tres/gente/aparato";
import { elegirMuneco, leFalta, traerLasDe } from "../games/tres/gente/a-medida";
import { crearGente, guardarMoldes, posar, type ComoPosa, type Distancia, type Gente } from "../games/tres/gente/gente";
import { sinPestanear, type Postura } from "../games/tres/gente/poses";
import { crearRegalo } from "../games/tres/gente/utileria";
import { sinAzarDeTres } from "../games/tres/ids";
import type { Clave } from "../personajes/clave";
import { fotoSinPlaca } from "./sin-placa";

/** Lo que entra en el cuadro, en las unidades del muñeco. */
export interface Marco { readonly izquierda: number; readonly abajo: number; readonly ancho: number; readonly alto: number }
/** Desde dónde se lo mira: la cara de cerca, la cabeza, de la cintura a la gorra, el cuerpo entero, el cuerpo entero con lugar para festejar, o los pies. Las demás son solo de las fotos de las opciones. */
export type Vista = "rostro" | "cabeza" | "torso" | "cuerpo" | "festejo" | "pies" | "ojos" | "zapatos" | "ganando" | "pecho" | "copa";
const VISTAS: Readonly<Record<Vista, readonly [alto: number, abajo: number, ancho: number]>> = { rostro: [31, 27, 33], cabeza: [46, 17.4, 50], torso: [52, 8.5, 38], cuerpo: [70, -3, 40], festejo: [82, -4, 80], pies: [34, -3, 34], ojos: [18, 35, 19], zapatos: [16, -2, 17], ganando: [78, -4, 78], pecho: [26, 8, 27], copa: [28, 37, 29] };
/** El marco de una vista en un lienzo de esa forma: si es angosto se aleja, y nada queda cortado. */
export function marcoDe([alto, abajo, ancho]: readonly [number, number, number], forma: number): Marco {
  const h = Math.max(alto, ancho / forma);
  return { izquierda: (-h * forma) / 2, abajo: abajo - (h - alto) * 0.4, ancho: h * forma, alto: h };
}
/** Cuánto está girado al empezar, para que la luz de costado le marque la cara. */
export const DE_FRENTE = 0.2;

/** Una foto de una opción: quién, desde dónde, hacia dónde mira, si festeja, y si hace falta el detalle de cerca. */
export interface Foto { readonly clave: Clave; readonly vista: Vista; readonly giro: number; readonly festejo?: string; readonly fino?: boolean }

export interface EscenaDelVestidor {
  /** Muestra a esa persona. Con `festeja`, celebra el cambio. */
  poner(clave: Clave, festeja: boolean): void;
  /** Se acerca o se aleja, y gira hacia lo que se está eligiendo. `gana`: queda festejando con su premio. */
  mirar(vista: Vista, giro: number, gana: boolean): void;
  /** Lo gira a mano: queda donde lo dejan. */
  girar(hasta: number): void;
  readonly giro: number;
  /** Saca una foto y la deja en ese lienzo. Si ya la tiene, nada. */
  foto(donde: HTMLCanvasElement, f: Foto): void;
  /** El lienzo cambió de tamaño. */
  medir(): void;
  soltar(): void;
}

/** Qué dibuja: la placa, o la cuenta punto por punto. */
interface Pintor {
  readonly lienzo: HTMLCanvasElement;
  /** Si alcanza para que se mueva solo. */
  readonly vive: boolean;
  medir(w: number, h: number): void;
  pintar(g: Gente, m: Marco): void;
  foto(g: Gente, m: Marco, donde: HTMLCanvasElement): void;
  soltar(): void;
}

/** Las luces son las de los retratos: el muñeco de acá es el mismo que después se ve en la lista. */
function conPlaca(seFue: () => void): Pintor | null {
  let placa: WebGLRenderer;
  try {
    placa = sinAzarDeTres(() => new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" }));
  } catch {
    return null;
  }
  const escena = new Scene(), camara = new OrthographicCamera(-1, 1, 1, -1, 1, 400), sol = new DirectionalLight(0xfff1dc, 2.05), lienzo = placa.domElement;
  sol.position.set(-70, 95, 110);
  escena.add(new HemisphereLight(0xfff4ea, 0xb98fa8, 1.7), sol);
  camara.position.set(0, 0, 200);
  placa.setPixelRatio(1);
  placa.setClearColor(0x000000, 0);
  const alPerderla = (e: Event): void => {
    e.preventDefault();
    seFue();
  };
  lienzo.addEventListener("webglcontextlost", alPerderla);
  const dibujar = (g: Gente, m: Marco): void => {
    Object.assign(camara, { left: m.izquierda, right: m.izquierda + m.ancho, bottom: m.abajo, top: m.abajo + m.alto });
    camara.updateProjectionMatrix();
    escena.add(g.malla);
    const con = g.malla.material, pinta = (): void => sinAzarDeTres(() => placa.render(escena, camara));
    pinta();
    // Una placa que no puede con el vinilo lo cambia por otro material recién después del primer cuadro (`vinilo.ts`).
    if (g.malla.material !== con) pinta();
    escena.remove(g.malla);
  };
  return {
    lienzo, vive: true,
    medir: (w, h) => placa.setSize(w, h, false),
    pintar: dibujar,
    foto(g, m, donde) {
      const lado = Math.min(donde.width, lienzo.width, lienzo.height), p = donde.getContext("2d");
      placa.setScissorTest(true);
      placa.setViewport(0, 0, lado, lado);
      placa.setScissor(0, 0, lado, lado);
      dibujar(g, m);
      p?.clearRect(0, 0, donde.width, donde.height);
      p?.drawImage(lienzo, 0, lienzo.height - lado, lado, lado, 0, 0, donde.width, donde.height);
      placa.setScissorTest(false);
      placa.setViewport(0, 0, lienzo.width, lienzo.height);
    },
    soltar() {
      lienzo.removeEventListener("webglcontextlost", alPerderla);
      placa.dispose();
      placa.forceContextLoss();
    },
  };
}
function sinPlaca(): Pintor {
  const lienzo = document.createElement("canvas"), doble = document.createElement("canvas");
  // Se pinta al doble y se achica: los bordes quedan suaves.
  const foto = (g: Gente, m: Marco, donde: HTMLCanvasElement, k: number): void => {
    const w = (doble.width = Math.round(donde.width * k)), h = (doble.height = Math.round(donde.height * k)), p = donde.getContext("2d");
    if (!w || !h) return;
    doble.getContext("2d")?.putImageData(new ImageData(fotoSinPlaca(g, m, w, h), w, h), 0, 0);
    p?.clearRect(0, 0, donde.width, donde.height);
    if (p) p.imageSmoothingQuality = "high";
    p?.drawImage(doble, 0, 0, donde.width, donde.height);
  };
  return {
    lienzo, vive: false,
    medir: (w, h) => void Object.assign(lienzo, { width: w, height: h }),
    pintar: (g, m) => foto(g, m, lienzo, 1.5),
    foto: (g, m, donde) => foto(g, m, donde, 2),
    soltar: () => void (doble.width = lienzo.width = 0),
  };
}

const suave = (k: number): number => k * k * (3 - 2 * k);
/** Cuánto dura el gesto con que festeja un cambio, en segundos. */
const GESTO = 0.95;
/**
 * Cada festejo en una foto, que no se mueve: en su momento más alto y exagerado, para que se distingan de un vistazo. En el salto las dos rodillas van
 * abiertas y con aire abajo, en el baile el cuerpo se tuerce con una pierna estirada al costado, y en el zapateo hay una rodilla bien alta.
 */
const FIRME: Postura["piernas"][number] = [[0.16, -1, 0], [0.1, -1, 0]];
export const EN_LA_FOTO: Readonly<Record<string, (p: Postura) => void>> = {
  saltos: (p) => { p.y = 11; p.estira = 1.04; p.piernas = [[[0.95, -0.45, 0.6], [-0.5, -1, -0.3]], [[0.95, -0.45, 0.6], [-0.5, -1, -0.3]]]; },
  baile: (p) => { p.cuerpo = [0, -0.35, 0.2]; p.piernas = [[[1, -0.95, 0.1], [0.7, -1, 0]], FIRME]; },
  zapateo: (p) => { p.cuerpo = [-0.05, 0.15, 0.03]; p.piernas = [FIRME, [[1, -0.05, 0.55], [-0.1, -1, 0.1]]]; },
};

/** Abre el muñeco adentro de `caja`. `quieto`: la persona pidió menos movimiento, y ahí no respira ni festeja. */
export async function abrirEscena(caja: HTMLElement, quieto: () => boolean): Promise<EscenaDelVestidor> {
  const yaNoGuardar = guardarMoldes(), regalo = sinAzarDeTres(() => crearRegalo(6.4, 8.4)), chico = enLoMinimo();
  let vivo = true, pintor: Pintor = conPlaca(() => vivo && cambiarDePintor()) ?? sinPlaca();
  let g: Gente | null = null, quien: Clave | null = null, conRegalo = false;
  let vista: Vista = "cuerpo", desde = VISTAS[vista], hacia = VISTAS[vista], tramo = 1, giro = DE_FRENTE, irA: number | null = null, gana = false, festejo = -1, cual = 0, forma = 1, hora = 0, antes = 0, sucio = true, pedido = 0;
  const fotos = new Map<HTMLCanvasElement, { f: Foto; llave: string }>(), hechas = new WeakMap<HTMLCanvasElement, string>();
  /** Las fotos de algo que todavía está bajando: salen todas cuando llega. Si no llega, con la pieza que más se le parece. */
  const esperan: typeof fotos = new Map();
  let noLlegan = false;
  /** El premio de las fotos de Si gano: el otro lo tiene el muñeco grande. */
  let premio: ReturnType<typeof crearRegalo> | null = null;
  const pedir = (): void => void traerLasDe([...esperan.values()].map(({ f }) => elegirMuneco(f.clave))).then((si) => {
    noLlegan = !si;
    for (const [donde, foto] of esperan) fotos.set(donde, foto);
    esperan.clear();
    seguir();
  });

  const lugar = (): readonly [number, number, number] => {
    const k = suave(Math.min(1, tramo));
    return [0, 1, 2].map((i) => desde[i]! + (hacia[i]! - desde[i]!) * k) as unknown as readonly [number, number, number];
  };
  const acomodar = (): void => {
    if (!g) return;
    g.poner(0, 0, 0, 0, giro);
    const k = festejo < 0 ? 0 : Math.sin(Math.min(1, festejo / GESTO) * Math.PI) ** 0.7;
    const cerca = vista === "cabeza" || vista === "torso", arregla: ComoPosa["arregla"] = (p) => {
      // De cerca no levanta los brazos, que quedarían cortados: da un saltito y ladea la cabeza, para un lado y para el otro.
      p.y = cerca ? 1.6 * k * Math.abs(Math.sin(festejo * 9)) : p.y * 0.45;
      if (cerca) p.cabeza = [p.cabeza[0] - 0.05 * k, p.cabeza[1], p.cabeza[2] + (cual % 2 ? 0.16 : -0.16) * k];
    };
    if (gana) posar(g, "gana", hora, 0, { lado: 1 });
    else if (k > 0 && !cerca) posar(g, cual % 3 ? "festeja" : "saluda", hora, 0, { desde: "quieto", k, arregla });
    // Quieto del todo es una foto: no queda con los ojos cerrados.
    else posar(g, "quieto", hora, 0, k > 0 ? { arregla } : quieto() || !pintor.vive ? { arregla: sinPestanear } : {});
    if (gana !== conRegalo) {
      conRegalo = gana;
      if (gana) g.sostener(0, regalo.malla, "manos");
      else {
        g.soltar(regalo.malla);
        regalo.malla.removeFromParent();
      }
    }
    g.fin();
  };
  const armar = (clave: Clave, distancia: Distancia): Gente => sinAzarDeTres(() => crearGente([clave], { distancia }));
  const unaFoto = (): void => {
    const [donde, { f, llave }] = fotos.entries().next().value ?? [null, {} as { f: Foto; llave: string }];
    if (!donde) return;
    fotos.delete(donde);
    if (!donde.isConnected) return;
    if (!noLlegan && leFalta(elegirMuneco(f.clave))) {
      esperan.set(donde, { f, llave });
      if (esperan.size === 1) pedir();
      return;
    }
    // En un aparato justo, o sin la placa, van las de lejos: se hacen en un instante.
    const uno = armar(f.clave, f.fino && pintor.vive && !chico ? "cerca" : "lejos");
    uno.poner(0, 0, 0, 0, f.giro);
    const arregla = f.festejo ? EN_LA_FOTO[f.festejo] : sinPestanear;
    posar(uno, f.festejo ? "gana" : "quieto", 0.7, 0, { lado: 1, ...(arregla ? { arregla } : {}) });
    if (f.festejo) uno.sostener(0, (premio ??= sinAzarDeTres(() => crearRegalo(6.4, 8.4))).malla, "manos");
    uno.fin();
    pintor.foto(uno, marcoDe(VISTAS[f.vista], 1), donde);
    if (f.festejo && premio) {
      uno.soltar(premio.malla);
      premio.malla.removeFromParent();
    }
    uno.destruir();
    hechas.set(donde, llave);
    donde.dataset.lista = "";
    // La foto salió del mismo lienzo: el muñeco se vuelve a dibujar encima.
    sucio ||= pintor.vive;
  };
  const cuadro = (ahora: number): void => {
    pedido = 0;
    if (!vivo) return;
    const dt = Math.min(0.05, Math.max(0, (ahora - antes) / 1000)), seMueve = pintor.vive && !quieto();
    antes = ahora;
    // Primero lo que se está mirando: las fotos de las opciones esperan a que termine de girar y de acercarse.
    const ocupado = irA !== null || tramo < 1 || festejo >= 0;
    if (fotos.size && (!ocupado || !seMueve || ++turno % (chico ? 4 : 2) === 0)) unaFoto();
    if (seMueve) {
      hora += dt;
      tramo = Math.min(1, tramo + dt / 0.34);
      if (festejo >= 0 && (festejo += dt) > GESTO) festejo = -1;
      if (irA !== null) {
        giro += (irA - giro) * Math.min(1, dt * 9);
        if (Math.abs(irA - giro) < 0.01) [giro, irA] = [irA, null];
      }
    } else {
      [tramo, festejo, hora] = [1, -1, 0.7];
      if (irA !== null) [giro, irA] = [irA, null];
    }
    if (g && (seMueve || sucio)) {
      acomodar();
      pintor.pintar(g, marcoDe(lugar(), forma));
      sucio = false;
      caja.dataset.lista = "";
    }
    seguir();
  };
  let turno = 0;
  const seguir = (): void => {
    if (!vivo || pedido || document.hidden || (!fotos.size && !sucio && (!pintor.vive || quieto()))) return;
    pedido = requestAnimationFrame(cuadro);
  };
  const medir = (): void => {
    const w = caja.clientWidth, h = caja.clientHeight;
    if (!w || !h) return;
    const k = Math.min(chico || !pintor.vive ? 1.25 : 2, window.devicePixelRatio || 1);
    forma = w / h;
    pintor.medir(Math.round(w * k), Math.round(h * k));
    sucio = true;
    seguir();
  };
  const colgar = (): void => {
    pintor.lienzo.setAttribute("aria-hidden", "true");
    caja.append(pintor.lienzo);
    medir();
  };
  /** La placa se fue: sigue con las fotos, sin que la persona pierda lo que venía eligiendo. */
  const cambiarDePintor = (): void => {
    pintor.lienzo.remove();
    pintor.soltar();
    pintor = sinPlaca();
    if (quien) {
      g?.destruir();
      conRegalo = false;
      regalo.malla.removeFromParent();
      g = armar(quien, "cerca");
    }
    colgar();
  };
  const alVolver = (): void => {
    antes = performance.now();
    sucio = true;
    seguir();
  };
  document.addEventListener("visibilitychange", alVolver);
  colgar();
  return {
    get giro() { return giro; },
    medir,
    poner(clave, festeja) {
      if (clave !== quien) {
        const viejo = g;
        if (viejo && conRegalo) viejo.soltar(regalo.malla);
        conRegalo = false;
        regalo.malla.removeFromParent();
        g = armar(clave, "cerca");
        quien = clave;
        // El nuevo se dibuja antes de soltar al de antes: así la placa no arma todo de nuevo.
        if (viejo) {
          acomodar();
          pintor.pintar(g, marcoDe(lugar(), forma));
          viejo.destruir();
        }
        // Las formas que bajan aparte llegan después, y el muñeco se viste con ellas solo.
        const m = elegirMuneco(clave);
        noLlegan = false;
        if (leFalta(m)) void traerLasDe([m]).then(() => setTimeout(alVolver));
      }
      if (festeja && !gana) {
        festejo = 0;
        cual++;
      }
      sucio = true;
      seguir();
    },
    mirar(v, hasta, va) {
      if (v !== vista) {
        desde = lugar();
        hacia = VISTAS[(vista = v)];
        tramo = 0;
      }
      gana = va;
      irA = giro + Math.atan2(Math.sin(hasta - giro), Math.cos(hasta - giro));
      sucio = true;
      seguir();
    },
    girar(hasta) {
      giro = hasta;
      irA = null;
      sucio = true;
      seguir();
    },
    foto(donde, f) {
      const llave = [f.clave, f.vista, f.giro, f.festejo].join("|");
      esperan.delete(donde);
      if (hechas.get(donde) === llave) return void fotos.delete(donde);
      fotos.set(donde, { f, llave });
      seguir();
    },
    soltar() {
      vivo = false;
      cancelAnimationFrame(pedido);
      document.removeEventListener("visibilitychange", alVolver);
      fotos.clear();
      g?.destruir();
      regalo.destruir();
      premio?.destruir();
      pintor.lienzo.remove();
      pintor.soltar();
      yaNoGuardar();
    },
  };
}
