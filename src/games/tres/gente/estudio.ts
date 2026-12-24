/**
 * El estudio de retratos: dibuja muñecos fuera de la pantalla y los devuelve como lienzos, para la lista, el micro, la foto y todo lugar
 * donde haya una persona y no haya un juego en 3D. Lo pide `src/personajes/retrato.ts`, que los guarda y los reparte.
 *
 * Todos van con la misma luz y el mismo encuadre: una fila de muñecos en una sola malla, una sola llamada de dibujo, y se recorta
 * cada uno. Usa un contexto de WebGL propio, que vive mientras hay retratos por hacer y se suelta con `soltar`.
 *
 * Este archivo trae three.js: se carga solo con `import()`.
 */
import { DirectionalLight, HemisphereLight, OrthographicCamera, Scene, WebGLRenderer } from "three";
import type { Clave } from "../../../personajes/clave";
import type { Vista } from "../../../personajes/retrato";
import { sinAzarDeTres } from "../ids";
import { aMedida, suyas, traerlas } from "./a-medida";
import { crearGente, posar, type Gente, type Pose } from "./gente";

/** Un retrato por hacer. */
export interface Encargo {
  readonly clave: Clave;
  readonly vista: Vista;
  readonly pose: Pose;
  /** La hora de la pose, en segundos. */
  readonly hora: number;
  /** En dorado. Es de quien ganó y de nadie más: lo pide quien dibuja, con el resultado a la vista. */
  readonly oro: boolean;
  /** Con el prendedor de su cuenta en el pecho. `alReves`, si esa imagen se va a mostrar dada vuelta. En dorado no va: quien ganó es otra cosa. */
  readonly prendedor?: boolean | "alReves";
}

export interface Estudio {
  /** Los retratos de unos cuantos, en su orden, de `lado` píxeles. Todos de la misma vista. `fino`, con todo el detalle. `null` si la placa no dibujó. */
  retratar(encargos: readonly Encargo[], lado: number, fino?: boolean): (HTMLCanvasElement | null)[];
  /** Arma el sombreador sin frenar la página. Se espera una vez, antes del primer retrato. */
  calentar(): Promise<void>;
  /** Trae las formas que solo llevan algunos, si alguno está. Un retrato se hace una sola vez: sin esperarlas quedaría con la pieza parecida. */
  traer(claves: readonly Clave[]): Promise<unknown>;
  /**
   * Moldea a alguien sin dibujarlo. Es lo que más cuesta de un retrato y se hace una vez por prenda, así que quien pide varios los moldea
   * antes, de a uno y soltando la página entre uno y otro: juntos, en un aparato lento la frenaban más de un segundo.
   */
  moldear(clave: Clave, fino: boolean): void;
  /** Trae el prendedor, que baja aparte. Con `false` no llegó, y los retratos que lo piden no se hacen. */
  traerPrendedor(): Promise<boolean>;
  /** Cuántos de `lado` píxeles entran en una pasada. */
  caben(lado: number): number;
  soltar(): void;
}

/** Lo que entra en el cuadrado de cada vista, en las unidades del muñeco: el lado y dónde empieza abajo. */
export const ENCUADRE: Readonly<Record<Vista, { readonly lado: number; readonly abajo: number }>> = {
  // La cabeza y los hombros. El sombrero más ancho llega de borde a borde.
  cara: { lado: 48, abajo: 15.6 },
  // De los pies a las manos en alto.
  entero: { lado: 72, abajo: -2 },
};
/** Lo más ancho que se pide un lienzo: hasta ahí llega cualquier placa. */
const ANCHO_MAXIMO = 4096;
/** Se dibuja al doble y se achica: los bordes quedan suaves también en una placa sin suavizado. Los muy grandes van a su tamaño. */
const alDoble = (lado: number): number => (lado > 512 ? 1 : 2);
/** Cuánto se da vuelta cada uno, para que la luz de costado le marque la cara. */
const GIRO = 0.2;

/** El prendedor, cuando ya bajó. */
let pieza: typeof import("./prendedor-pieza") | undefined;

/** Abre el estudio, o devuelve `null` si el navegador no da un contexto. */
export function abrirEstudio(): Estudio | null {
  let placa: WebGLRenderer;
  try {
    placa = sinAzarDeTres(() => new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" }));
  } catch {
    return null;
  }
  placa.setPixelRatio(1);
  placa.setClearColor(0x000000, 0);
  const escena = new Scene(), camara = new OrthographicCamera(-1, 1, 1, -1, 1, 400);
  const sol = new DirectionalLight(0xfff1dc, 2.05);
  sol.position.set(-70, 95, 110);
  escena.add(new HemisphereLight(0xfff4ea, 0xb98fa8, 1.7), sol);
  camara.position.set(0, 0, 200);
  // Toda la fila se pasa de una vez a un lienzo común, y de ahí se recorta cada uno: la placa se lee una sola vez.
  const hoja = document.createElement("canvas"), pincel = hoja.getContext("2d", { willReadFrequently: true });
  /** La tanda anterior se suelta recién con la que sigue: así quedan armados los moldes y el sombreador. */
  let sala: Gente | null = null;
  const poner = (nueva: Gente): void => {
    escena.add(nueva.malla);
    sala?.destruir();
    sala = nueva;
  };
  return {
    caben: (lado) => Math.max(1, Math.floor(ANCHO_MAXIMO / (lado * alDoble(lado)))),
    async calentar() {
      if (!sala) poner(sinAzarDeTres(() => crearGente(["a" as Clave], { distancia: "muylejos" })));
      await placa.compileAsync(escena, camara);
    },
    traer: async (claves) => (!suyas() && claves.some((c) => aMedida(c)) ? traerlas() : null),
    moldear: (clave, fino) => sinAzarDeTres(() => crearGente([clave], { distancia: fino ? "cerca" : "lejos" })).destruir(),
    async traerPrendedor() {
      // Es de la cuenta verificada (#849): con su llave apagada, el armado no publica la pieza.
      if (import.meta.env.VITE_IDENTIDAD === "1") pieza ??= await import("./prendedor-pieza").catch(() => undefined);
      return !!pieza;
    },
    retratar(encargos, lado, fino = true) {
      const { lado: mide, abajo } = ENCUADRE[encargos[0]?.vista ?? "cara"], px = lado * alDoble(lado), n = encargos.length;
      if (!pincel || !n) return encargos.map(() => null);
      const g = sinAzarDeTres(() => crearGente(encargos.map((e) => e.clave), { distancia: fino ? "cerca" : "lejos" }));
      poner(g);
      encargos.forEach((e, i) => {
        g.poner(i, (i - (n - 1) / 2) * mide, 0, 0, e.pose === "gana" ? 0 : GIRO);
        posar(g, e.pose, e.hora, i, { lado: 1 });
        if (e.oro) g.ganar(i);
      });
      g.fin();
      const prendedores = encargos.flatMap(({ prendedor, oro }, i) => (prendedor && !oro && pieza ? [sinAzarDeTres(() => pieza!.ponerPrendedor(g, i, prendedor === "alReves"))] : []));
      Object.assign(camara, { left: (-n * mide) / 2, right: (n * mide) / 2, bottom: abajo, top: abajo + mide });
      camara.updateProjectionMatrix();
      placa.setSize(n * px, px, false);
      hoja.width = n * px;
      hoja.height = px;
      const salieron = (): boolean => {
        sinAzarDeTres(() => placa.render(escena, camara));
        pincel.clearRect(0, 0, hoja.width, px);
        pincel.drawImage(placa.domElement, 0, 0);
        // En el medio del cuadro siempre hay alguien. Vacío, la placa no pudo.
        return encargos.every((_, i) => (pincel.getImageData(i * px + (px >> 1), px >> 1, 1, 1).data[3] ?? 0) > 200);
      };
      // Una placa que no puede con el vinilo lo cambia por otro material recién después del primer cuadro (`vinilo.ts`).
      const salio = salieron() || salieron();
      for (const p of prendedores) p.destruir();
      if (!salio) return encargos.map(() => null);
      return encargos.map((_, i) => {
        const c = document.createElement("canvas"), suyo = ((c.width = c.height = lado), c.getContext("2d"));
        if (!suyo) return null;
        suyo.imageSmoothingQuality = "high";
        suyo.drawImage(hoja, i * px, 0, px, px, 0, 0, lado, lado);
        return c;
      });
    },
    soltar() {
      sala?.destruir();
      sala = null;
      placa.dispose();
      placa.forceContextLoss();
      hoja.width = hoja.height = 0;
    },
  };
}
