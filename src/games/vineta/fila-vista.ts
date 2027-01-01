import { Container, Graphics, GraphicsContext, Sprite, type Text, type Texture } from "pixi.js";
import { acomodarFila, columnasDelMas, cuantosEn, lugarDelSigno, primeraALaVista, SIGNO, SIGNO_DE_LA_FILA, VUELA, type EnLaFila, type LugarDeLaFila } from "./fila";
import { motivoDe } from "./motivos";

/**
 * La fila de `fila.ts` dibujada con PixiJS: la tela tendida, quien está sentado al principio, y las caras a media luz que llegan volando desde su viñeta.
 * Las piezas se arman una vez: entre una salida y la siguiente solo cambian de lugar y de tamaño.
 */
const TINTA = 0x171126, CREMA = 0xf6efe2, ROSADO_HONDO = 0xa8195c;
/** Lo que queda detrás de una cara apagada, y cuánto se la sigue viendo. */
const GRIS = 0x8b8794, APAGADA = 0.5;
/** Las franjas del aguayo, de una punta a la otra. */
const FRANJAS = [0xe8488f, 0xf6efe2, 0x14a89a, 0x6b46c9, 0xf58220, 0x6b46c9, 0x14a89a, 0xf6efe2] as const;

export interface PiezasDeFila {
  texto(s: string, estilo: Record<string, unknown>): Text;
  /** La cara de alguien, sobre su color. */
  cara(persona: number): Texture;
  /** Lo más chico que puede ser una letra que se lee. */
  letraMinima(): number;
  /** Quien mira pidió menos movimiento: nada rebota ni vuela. */
  readonly quieto: boolean;
}

export interface FilaDibujada {
  /** El rincón de la fila: dónde empieza, hasta dónde llega y cuánto mide de alto. */
  medir(l: { x0: number; x1: number; y: number; alto: number }): void;
  /** `t`, en segundos de reloj. `desde`: de dónde sale la cara de alguien y cuánto mide ahí, en la pantalla. `alfa`: cuánto se ve la fila. */
  cuadro(t: number, desde: (e: EnLaFila) => { x: number; y: number; lado?: number } | null, alfa: number): void;
  /** Lo que ocupa, para que ningún nombre quede pegado a una cara, donde se leería como el suyo. */
  caja(): { x0: number; y0: number; x1: number; y1: number } | null;
}

/** Un aguayo de `w` por `h` con sus franjas a lo ancho y sus flecos en las dos puntas, desde (x, y). */
export function aguayo(g: Graphics, x: number, y: number, w: number, h: number): void {
  const fleco = h * 0.16, n = 6;
  for (const l of [0, 1]) for (let i = 0; i < n; i++) g.rect(l ? x + w : x - fleco, y + (h * (i + 0.2)) / n, fleco, (h * 0.5) / n).fill(CREMA);
  const veces = Math.max(1, Math.round(w / h / 4)), paso = w / (veces * FRANJAS.length + 1);
  for (let i = 0; i <= veces * FRANJAS.length; i++) g.rect(x + i * paso, y, paso + 0.5, h).fill(FRANJAS[i % FRANJAS.length] as number);
  g.rect(x, y, w, h).stroke({ width: Math.max(1.5, h * 0.05), color: TINTA });
}

/**
 * Alguien sentado en su aguayo con las piernas cruzadas, de radio `r`. Va en colores y sin redondel: una cabeza y un torso adentro de uno se leen como el
 * botón de una cuenta.
 */
function sentado(g: Graphics, r: number): void {
  const borde = 0.13 * r, rodilla = [0.72, 0.42], pie = [-0.16, 0.66];
  aguayo(g, -0.86 * r, 0.62 * r, 1.72 * r, 0.32 * r);
  // Una pierna encima de la otra, con las rodillas para afuera.
  for (const l of [-1, 1]) for (const [ancho, color] of [[0.3 * r + 2 * borde, TINTA], [0.3 * r, 0x6b46c9]] as const)
    g.moveTo(0.16 * l * r, 0.36 * r).lineTo(rodilla[0]! * l * r, rodilla[1]! * r).lineTo(pie[0]! * l * r, pie[1]! * r).stroke({ width: ancho, color, cap: "round", join: "round" });
  // El cuerpo, y los brazos apoyados en las rodillas.
  for (const [ancho, color] of [[0.2 * r + 2 * borde, TINTA], [0.2 * r, 0x14a89a]] as const) {
    for (const l of [-1, 1]) g.moveTo(0.24 * l * r, 0.02 * r).lineTo(0.56 * l * r, 0.3 * r).stroke({ width: ancho, color, cap: "round" });
    g.moveTo(0, 0.06 * r).lineTo(0, 0.3 * r).stroke({ width: ancho + 0.34 * r, color, cap: "round" });
  }
  // La cabeza, con su pelo.
  g.circle(0, -0.5 * r, 0.36 * r).fill(0xe0a878).stroke({ width: borde, color: TINTA });
  g.moveTo(-0.35 * r, -0.5 * r).arc(0, -0.5 * r, 0.35 * r, Math.PI, 2 * Math.PI).quadraticCurveTo(0, -0.82 * r, -0.35 * r, -0.5 * r).fill(TINTA);
}
/** Una llama de costado, de alto `s`, en un solo color. */
function llamita(g: Graphics, s: number, color: number): void {
  g.roundRect(-0.36 * s, -0.08 * s, 0.6 * s, 0.32 * s, 0.13 * s).roundRect(0.08 * s, -0.42 * s, 0.17 * s, 0.5 * s, 0.07 * s).roundRect(0.08 * s, -0.44 * s, 0.34 * s, 0.19 * s, 0.08 * s).fill(color);
  g.poly([0.1 * s, -0.4 * s, 0.13 * s, -0.58 * s, 0.22 * s, -0.4 * s]).fill(color);
  for (const x of [-0.32, -0.17, 0.02, 0.14]) g.rect(x * s, 0.16 * s, 0.08 * s, 0.32 * s).fill(color);
}
/** El sello de antes, de radio `r`: una llama tachada, en un redondel. */
function sello(g: Graphics, r: number): void {
  const d = 0.62 * r;
  g.circle(0, 0, r).fill(CREMA).stroke({ width: 0.12 * r, color: TINTA });
  llamita(g, 1.15 * r, TINTA);
  for (const [ancho, color] of [[0.4, CREMA], [0.24, ROSADO_HONDO]] as const) g.moveTo(-d, -d).lineTo(d, d).stroke({ width: ancho * r, color, cap: "round" });
}
/** Y su cruz, donde la llama no se llega a ver. */
function cruz(g: Graphics): void {
  const d = 0.4;
  g.circle(0, 0, 1).fill(ROSADO_HONDO).stroke({ width: 0.2, color: CREMA });
  g.moveTo(-d, -d).lineTo(d, d).moveTo(d, -d).lineTo(-d, d).stroke({ width: 0.3, color: CREMA, cap: "round" });
}

/** `encima`: la capa de las caras que van en el aire, arriba de todo lo que haya entre el juego y la fila. */
export function crearFila(padre: Container, encima: Container, enFila: readonly EnLaFila[], S: PiezasDeFila): FilaDibujada {
  const fila = new Container(), vuelan = new Container(), tela = new Graphics(), encabeza = new Graphics(), caras: Sprite[] = [], marcos: Graphics[] = [], signos: Graphics[] = [];
  const dibujos = new Map<string, GraphicsContext>();
  fila.addChild(tela, encabeza);
  // Cuántas ya no entran en la fila, al principio, junto al signo.
  const mas = new Container(), masG = new Graphics(), masTexto = S.texto("", { fontSize: 16, fontWeight: "900", fill: CREMA });
  masTexto.anchor.set(0.5);
  mas.addChild(masG, masTexto);
  mas.visible = false;
  fila.addChild(mas);
  fila.sortableChildren = true;
  fila.visible = vuelan.visible = false;
  padre.addChild(fila);
  encima.addChild(vuelan);
  let F: LugarDeLaFila = { lado: 1, paso: 1, baja: 1, renglones: 1, caben: 1 }, L: { x0: number; x1: number; y: number; alto: number } | null = null, lado = 1, tendida = -1, x0 = 0, columnasMas = 1;

  /** El dibujito de cada motivo se hace una vez y lo comparten todas las caras. */
  const dibujoDe = (motivo: string): GraphicsContext => {
    const cual = SIGNO_DE_LA_FILA === "sello" ? "sello" : motivo;
    let c = dibujos.get(cual);
    if (!c) {
      const g = new Graphics();
      if (cual === "sello") cruz(g);
      else {
        g.circle(0, 0, 1).fill(0xffffff).stroke({ width: 0.14, color: TINTA });
        motivoDe(motivo).dibujo(g, 1.55);
      }
      c = g.context;
      // Todos en el mismo dibujo que las caras. Por sus puntos, PixiJS haría uno aparte con cada uno.
      c.batchMode = "batch";
      dibujos.set(cual, c);
    }
    return c;
  };
  /** Hasta dónde llega la fila con `n` caras. */
  const largo = (n: number): number => lado + F.paso * (Math.ceil(Math.min(n, F.caben) / F.renglones) - 1);
  /** La tela, tan larga como las caras que ya llegaron. */
  const tender = (n: number): void => {
    if (tendida === n) return;
    tendida = n;
    tela.clear();
    if (n > 0) aguayo(tela, -0.3 * lado, (F.renglones - 1) * F.baja + 0.62 * lado, largo(n) + 0.6 * lado, 0.7 * lado);
  };
  const enmarcar = (i: number): void => void marcos[i]?.clear().roundRect(-0.56 * lado, -0.56 * lado, 1.12 * lado, 1.12 * lado, 0.26 * lado).fill(GRIS).stroke({ width: Math.max(1.5, 0.05 * lado), color: TINTA });
  const caraDeLaFila = (i: number): Sprite => {
    let s = caras[i];
    if (!s) {
      s = caras[i] = new Sprite();
      s.anchor.set(0.5);
      s.alpha = APAGADA;
      const m = (marcos[i] = new Graphics()), c = (signos[i] = new Graphics());
      m.context.batchMode = "batch";
      m.zIndex = 3 * i + 1;
      s.zIndex = 3 * i + 2;
      c.zIndex = 3 * i + 3;
      fila.addChild(m, s, c);
      enmarcar(i);
    }
    return s;
  };

  return {
    medir(l) {
      L = l;
      tendida = -1;
      // Primero el signo y después las caras: se lee que son quienes ya no juegan, y no quienes quedan.
      const signo = lugarDelSigno(l.alto);
      F = acomodarFila(enFila.length, l.x1 - l.x0 - signo, l.alto);
      lado = F.lado;
      x0 = l.x0 + signo + 0.4 * lado;
      (SIGNO_DE_LA_FILA === "sello" ? sello : sentado)(encabeza.clear(), (SIGNO * l.alto) / 2);
      encabeza.position.set(l.x0 + (SIGNO * l.alto) / 2 - x0, l.alto / 2);
      fila.position.set(x0, l.y);
      vuelan.position.copyFrom(fila.position);
      marcos.forEach((_, i) => enmarcar(i));
      // El número, siempre del mismo ancho: el del más largo que puede salir.
      masTexto.style.fontSize = Math.min(S.letraMinima(), 0.8 * lado);
      masTexto.text = `+${enFila.length}`;
      columnasMas = columnasDelMas(F, masTexto.width + 0.3 * lado);
      const mide = columnasMas * F.paso - 0.1 * lado, alto = (F.renglones - 1) * F.baja + lado;
      masG.clear().roundRect(-mide / 2, -0.5 * lado, mide, lado, 0.26 * lado).fill(TINTA).stroke({ width: Math.max(1.5, 0.05 * lado), color: CREMA });
      mas.position.set(mide / 2, alto / 2);
    },
    cuadro(t, donde, alfa) {
      if (!L) return;
      const n = cuantosEn(enFila, t), llegaron = cuantosEn(enFila, t - (S.quieto ? 0 : 0.8 * VUELA)), desde = primeraALaVista(n, F);
      fila.visible = vuelan.visible = n > 0 && alfa > 0.01;
      if (!fila.visible) return;
      fila.alpha = vuelan.alpha = alfa;
      tender(llegaron);
      // Las primeras columnas las toma el número: dice cuántas hay además de las que se ven.
      const tapadas = desde > 0 ? columnasMas * F.renglones : 0;
      mas.visible = tapadas > 0;
      if (tapadas && masTexto.text !== `+${desde + tapadas}`) masTexto.text = `+${desde + tapadas}`;
      for (let i = 0; i < Math.max(caras.length, n - desde); i++) {
        const e = enFila[desde + i], s = caraDeLaFila(i), m = marcos[i] as Graphics, c = signos[i] as Graphics;
        s.visible = m.visible = c.visible = !!e && desde + i < n && i >= tapadas;
        if (!e || !s.visible) continue;
        const tx = S.cara(e.quien), dibujo = dibujoDe(e.motivo);
        if (s.texture !== tx) s.texture = tx;
        if (c.context !== dibujo) c.context = dibujo;
        // Vuela en un arco desde su viñeta, o desde su muñeco, y cae en su lugar con un rebote.
        const k = S.quieto ? 1 : Math.min(1, (t - e.vuela) / VUELA), va = k * k * (3 - 2 * k), x = lado / 2 + Math.floor(i / F.renglones) * F.paso, y = lado / 2 + (i % F.renglones) * F.baja;
        const capa = k < 1 ? vuelan : fila;
        if (s.parent !== capa) capa.addChild(m, s, c);
        const de = k < 1 ? donde(e) : null, desdeX = de ? de.x - x0 : x, desdeY = de ? de.y - L.y : y, grande = de?.lado ? de.lado / lado : 0.8;
        const cae = t - e.vuela - VUELA, brinco = !S.quieto && cae > 0 && cae < 0.3 ? 0.2 * Math.sin((Math.PI * cae) / 0.3) : 0, mide = (grande + (1 - grande) * va) * (1 + brinco);
        s.position.set(desdeX + (x - desdeX) * va, desdeY + (y - desdeY) * va - (k < 1 ? 0.6 * lado * Math.sin(Math.PI * k) : 0));
        m.position.copyFrom(s.position);
        s.width = s.height = lado * mide;
        m.scale.set(mide);
        // Abajo a la izquierda: encimadas, la de al lado tapa el otro costado.
        const r = Math.max(5, 0.27 * lado) * mide;
        c.position.set(s.x - 0.3 * lado * mide, s.y + 0.32 * lado * mide);
        c.scale.set(r);
      }
    },
    caja: () => (fila.visible && L && tendida > 0 ? { x0: L.x0, x1: x0 + 1.4 * lado + largo(tendida), y0: L.y - 0.2 * lado, y1: L.y + L.alto } : null),
  };
}
