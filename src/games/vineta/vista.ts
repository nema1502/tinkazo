import { Container, Graphics, Sprite, type Text, type Texture } from "pixi.js";
import type { Caja, LugarDeVineta } from "./lugar";
import { motivoDe } from "./motivos";
import { poseDelHecho, poseDeVineta } from "./instante";
import { SE_VA, vinetaEn, type Paso, type Vineta } from "./reglas";
import { ACERCA, type MarcoVivo } from "./tipos";

/**
 * Lo que se ve de la viñeta, con PixiJS: el marco, el globo con lo que le pasa, la placa con el nombre, la flecha hacia su muñeco y la palabra dibujada.
 *
 * El marco es un aro: por el medio se ve a la persona de verdad, que la dibuja el 3D en su lienzo, justo debajo (`camara-3d.ts`). `marcos` le dice dónde.
 * Donde no puede ir viva, adentro va su retrato quieto, con el mismo marco. Las piezas se arman una vez y entre una viñeta y la siguiente solo cambian.
 */
const TINTA = 0x171126, CREMA = 0xf6efe2, HONDO = 0xa8195c;
/** El borde de quien aguanta: parecía que se iba, y sigue. */
const VERDE = 0x2f9e44;
/** La flecha hacia su muñeco, contra la cara. */
const FLECHA = 0.3, SE_SEPARA = 0.05;
/** La letra de la palabra dibujada, y cuánto se inclina. La de la despedida, que va encima de la placa, contra la letra del nombre. */
const PALABRA = { letra: 0.42, giro: -0.14 } as const, CHAU = { letra: 1.12, giro: -0.07 } as const;
/** Cuántas caras entran en el cuadro de un grupo. */
const CARAS_DEL_GRUPO = 12;

export interface PiezasDeVineta {
  texto(s: string, estilo: Record<string, unknown>): Text;
  /** El retrato quieto de alguien, sobre su color. */
  cara(persona: number): Texture;
  nombre(persona: number): string;
  /** Con qué se despide a quien ya se fue, encima de la placa con su nombre. Vacío si no se fue del todo (`chau.ts`). */
  despide(paso: Paso): string;
  /** La palabra dibujada de un motivo, en el idioma de la sala. */
  palabra(clave: string): string;
  /** Cuántas personas siguen, para el cuadro de un grupo. */
  siguen(v: Vineta): string;
  /** El fondo del retrato quieto: el mismo cielo que atrás de la persona viva. */
  readonly fondo: number;
  /** Lo más chico que puede ser una letra que se lee. */
  letraMinima(): number;
  /** Quien mira pidió menos movimiento. */
  readonly quieto: boolean;
}

export interface VinetaDibujada {
  medir(l: LugarDeVineta | null, pantalla: { readonly w: number; readonly h: number }): void;
  /** Los marcos de este cuadro, para el 3D. Se pide antes de `cuadro`. */
  marcos(reloj: number): MarcoVivo[];
  /** `vivas`: cuáles dibujó el 3D. `donde`: la cabeza de alguien en la pantalla, si se la ve. */
  cuadro(reloj: number, vivas: ReadonlySet<string>, donde: (persona: number) => { x: number; y: number } | null): void;
  /** La que hay a la vista a esa hora, también mientras se va. En una pantalla donde no entra, nunca: ahí el relator no se guarda ni se calla. */
  en(reloj: number): Vineta | null;
  /** Lo que ocupa ahora, con su flecha: ahí no va ningún nombre de la escena. Null si no hay viñeta. */
  caja(): Caja | null;
  /** De dónde sale la cara de alguien cuando vuela a la fila, y cuánto mide ahí. */
  sale(persona: number): { x: number; y: number; lado: number } | null;
}

/** Lo que lleva cada lado del marco: uno, o dos en una viñeta partida. */
interface Lado { fondo: Graphics; cara: Sprite; globo: Container; globoG: Graphics; placa: Graphics; nombre: Text; chau: Text; cola: Graphics; palabra: Text; motivo: string; ancho: number; x: number }

export function crearVineta(padre: Container, vinetas: readonly Vineta[], S: PiezasDeVineta): VinetaDibujada {
  const raiz = new Container(), aro = new Graphics(), encima = new Container(), grupo = new Container();
  raiz.visible = false;
  raiz.addChild(grupo, aro, encima);
  padre.addChild(raiz);
  let L: LugarDeVineta | null = null, W = 1, H = 1, puesta: Vineta | null = null, verde = false, conSuCola: Caja | null = null;

  const unLado = (): Lado => {
    const letrero = (fill: number, stroke?: Record<string, unknown>): Text => {
      const t = S.texto("", { fontSize: 20, fontWeight: "900", fill, align: "center", ...(stroke ? { stroke } : {}) });
      t.anchor.set(0.5);
      return t;
    };
    const conBorde = { color: TINTA, width: 6, join: "round" }, l: Lado = { fondo: new Graphics(), cara: new Sprite(), globo: new Container(), globoG: new Graphics(), placa: new Graphics(), nombre: letrero(0xffffff), chau: letrero(0xffffff, { ...conBorde }), cola: new Graphics(), palabra: letrero(0xffffff, { ...conBorde }), motivo: "", ancho: 0, x: 0 };
    l.cara.anchor.set(0.5);
    l.globo.addChild(l.globoG);
    l.palabra.rotation = PALABRA.giro;
    l.chau.rotation = CHAU.giro;
    raiz.addChildAt(l.fondo, 0);
    raiz.addChildAt(l.cara, raiz.getChildIndex(grupo));
    encima.addChild(l.cola, l.placa, l.nombre, l.globo, l.palabra, l.chau);
    return l;
  };
  const lados = [unLado(), unLado()] as const;

  const alaVista = (reloj: number): Vineta | null => (L ? (vinetaEn(vinetas, reloj) ?? vinetaEn(vinetas, reloj - SE_VA)) : null);
  /** El centro de cada lado del marco, desde el medio, y lo que mide. */
  const mitades = (v: Vineta): { x: number; w: number }[] => (!L || v.grupo ? [] : v.pasos.length > 1 ? [-1, 1].map((l) => ({ x: (l * L!.w) / 4, w: L!.w / 2 })) : [{ x: 0, w: L.w }]);

  /** Un texto en su ancho: si no entra se achica un poco, y si tampoco, va en dos renglones. */
  const encajar = (t: Text, dice: string, letra: number, cabe: number): void => {
    const poner = (s: string, px: number): void => {
      t.style.fontSize = px;
      t.style.lineHeight = px * 1.04;
      t.text = s;
    };
    poner(dice, letra);
    if (t.width <= cabe) return;
    const chica = Math.max(S.letraMinima(), Math.min(letra, Math.max(0.75, (0.98 * cabe) / t.width) * letra));
    if ((t.width * chica) / letra > cabe && dice.trim().includes(" ")) {
      const p = dice.trim().split(/\s+/), k = Math.ceil(p.length / 2);
      poner(`${p.slice(0, k).join(" ")}\n${p.slice(k).join(" ")}`, chica);
    } else poner(dice, chica);
    if (t.width > cabe) t.style.fontSize = Math.max(0.7 * S.letraMinima(), ((t.style.fontSize as number) * cabe) / t.width);
  };

  const pintarAro = (si: boolean, partida: boolean): void => {
    if (!L) return;
    const { w, h, cara: a } = L, b = Math.max(4, 0.06 * a), t = Math.max(1.5, 0.018 * a), r = 0.2 * a;
    verde = si;
    aro.clear().roundRect(-w / 2 - b / 2, -h / 2 - b / 2, w + b, h + b, r + b / 2).stroke({ width: b + 2 * t, color: TINTA }).roundRect(-w / 2 - b / 2, -h / 2 - b / 2, w + b, h + b, r + b / 2).stroke({ width: b, color: si ? VERDE : CREMA });
    if (partida) aro.moveTo(0, -h / 2).lineTo(0, h / 2).stroke({ width: b + 2 * t, color: TINTA }).moveTo(0, -h / 2).lineTo(0, h / 2).stroke({ width: b, color: CREMA });
  };

  /** Pone lo de esta viñeta: quiénes son, qué les pasa y cómo se llaman. */
  const vestir = (v: Vineta): void => {
    if (puesta === v || !L) return;
    puesta = v;
    const { w, h, cara: a, nombre, x, y } = L, dos = v.pasos.length > 1 && !v.grupo, r = 0.2 * a, enGrupo = v.grupo === true;
    pintarAro(false, dos);
    grupo.removeChildren().forEach((c) => c.destroy());
    if (v.grupo) {
      const van = v.pasos.slice(0, CARAS_DEL_GRUPO), cols = Math.ceil(Math.sqrt((van.length * w) / h)), filas = Math.ceil(van.length / cols), lado = Math.min(w / cols, h / filas) * 0.86;
      van.forEach((p, i) => {
        const s = new Sprite(S.cara(p.quien)), enSuFila = Math.min(cols, van.length - Math.floor(i / cols) * cols);
        s.anchor.set(0.5);
        s.width = s.height = lado;
        s.position.set(((i % cols) - (enSuFila - 1) / 2) * (w / cols), (Math.floor(i / cols) - (filas - 1) / 2) * (h / filas));
        grupo.addChild(s);
      });
    }
    const suyos = mitades(v);
    lados.forEach((l, k) => {
      const paso = v.pasos[k], m = suyos[k], solo = enGrupo && k === 0, hay = (!!paso && !!m) || solo;
      l.cara.visible = !!m;
      for (const c of [l.globo, l.placa, l.nombre, l.cola, l.palabra]) c.visible = hay;
      l.chau.visible = false;
      // Uno por lado: si el 3D dibuja a una sola de las dos, el de la otra no la tapa. Partida, las puntas las redondea el aro.
      l.fondo.clear();
      if (m || solo) l.fondo.roundRect((m?.x ?? 0) - (m?.w ?? w) / 2, -h / 2, m?.w ?? w, h, dos ? 2 : r).fill(S.fondo);
      if (!hay || !paso) return;
      l.x = m?.x ?? 0;
      if (m) {
        l.cara.texture = S.cara(paso.quien);
        l.cara.position.set(m.x, 0);
      }
      // La placa: el nombre, siempre del mismo tamaño. La despedida va encima, así no lo achica.
      const caben = (nombre.ancho - (dos ? 0.1 * a : 0)) / (dos ? 2 : 1), cabe = caben - 1.1 * nombre.letra * 0.8, letra = dos ? Math.max(S.letraMinima(), 0.72 * nombre.letra) : nombre.letra;
      encajar(l.nombre, solo ? S.siguen(v) : S.nombre(paso.quien), letra, cabe);
      const ancho = Math.min(caben, l.nombre.width + 0.9 * letra), alto = l.nombre.height + 0.32 * letra;
      const px = nombre.x - x + (dos ? (k ? 1 : -1) * (nombre.ancho / 4) : 0), py = nombre.y - y;
      l.ancho = ancho;
      l.placa.clear().roundRect(-ancho / 2, -alto / 2, ancho, alto, 0.3 * alto).fill(HONDO).stroke({ width: Math.max(2, 0.03 * a), color: CREMA });
      for (const c of [l.placa, l.nombre]) c.position.set(px, py);
      l.chau.style.fontSize = CHAU.letra * letra;
      (l.chau.style.stroke as { width: number }).width = 0.24 * letra;
      l.chau.text = !solo && paso.clase === "sale" ? S.despide(paso) : "";
      // Pisa el borde de arriba de la placa, del lado izquierdo, sin llegar al nombre.
      l.chau.position.set(px - ancho / 2 + 0.42 * l.chau.width, py - alto / 2 - 0.42 * CHAU.letra * letra);
      l.cola.clear().poly([0, -0.2 * a, FLECHA * a, 0, 0, 0.2 * a]).fill(CREMA).stroke({ width: Math.max(2, 0.03 * a), color: TINTA, join: "round" });
      if (l.motivo !== `${paso.motivo}|${a}`) {
        l.motivo = `${paso.motivo}|${a}`;
        const R = L!.globo.r;
        l.globoG.clear().circle(-1.05 * R, 0.86 * R, 0.13 * R).circle(-0.82 * R, 0.6 * R, 0.2 * R).fill(0xffffff).stroke({ width: 0.06 * R, color: TINTA }).circle(0, 0, 0.92 * R).fill(0xffffff).stroke({ width: 0.09 * R, color: TINTA });
        motivoDe(paso.motivo).dibujo(l.globoG, 1.34 * R);
      }
      l.globo.position.set(L!.globo.x - x - (dos && !k ? w / 2 + 0.9 * L!.globo.r : 0), L!.globo.y - y - (dos ? 0.2 * a : 0));
      l.palabra.style.fontSize = PALABRA.letra * a;
      (l.palabra.style.stroke as { width: number }).width = 0.09 * a;
      l.palabra.text = S.palabra(motivoDe(paso.motivo).palabra);
      l.palabra.position.set(l.x - 0.2 * (m?.w ?? w), -0.4 * h);
    });
  };

  /** Desde el centro del marco hacia `g`, a cuánto termina todo lo que ocupa: ahí sale la flecha. */
  const borde = (g: number, desdeX: number): number => {
    const { caja, x, y } = L as LugarDeVineta, c = Math.cos(g), s = Math.sin(g), b = 0.09 * (L as LugarDeVineta).cara;
    const dx = c > 0 ? caja.x1 + b - x - desdeX : x + desdeX - caja.x0 + b, dy = s > 0 ? caja.y1 + b - y : y - caja.y0 + b;
    return Math.min(dx / Math.max(1e-6, Math.abs(c)), dy / Math.max(1e-6, Math.abs(s)));
  };

  return {
    medir(l, { w, h }) {
      L = l;
      [W, H] = [w, h];
      puesta = null;
      for (const x of lados) x.motivo = "";
      raiz.visible = false;
      conSuCola = null;
    },
    marcos(reloj) {
      const v = alaVista(reloj);
      if (!v || !L) return [];
      const p = poseDeVineta(v, reloj, S.quieto), l = L;
      if (p.alfa <= 0) return [];
      const dos = v.pasos.length > 1;
      return mitades(v).map((m, k) => {
        const paso = v.pasos[k] as Paso;
        // Partida, cada lado va con las puntas casi derechas: lo redondo lo pone el aro.
        return { clave: `${vinetas.indexOf(v)}:${k}`, quien: paso.quien, x: l.x + m.x * p.escala, y: l.y, w: m.w, h: l.h, escala: p.escala, alfa: p.alfa, cerca: poseDelHecho(paso.t, reloj, S.quieto).cerca, radio: dos ? 2 : 0.2 * l.cara };
      });
    },
    cuadro(reloj, vivas, donde) {
      const v = alaVista(reloj), p = v && poseDeVineta(v, reloj, S.quieto);
      raiz.visible = !!v && !!L && !!p && p.alfa > 0.01;
      conSuCola = null;
      if (!v || !p || !L || !raiz.visible) return;
      vestir(v);
      const { x, y, h, cara: a, caja } = L, i = vinetas.indexOf(v), sale = reloj >= v.cierra, suyos = mitades(v);
      raiz.position.set(x, y);
      raiz.scale.set(p.escala);
      raiz.alpha = p.alfa;
      // El retrato quieto, solo donde el 3D no dibujó.
      lados.forEach((l, k) => void (l.fondo.visible = v.grupo === true ? k === 0 : !!suyos[k] && !vivas.has(`${i}:${k}`)));
      let { x0, y0, x1, y1 } = caja, salvada = false;
      lados.forEach((l, k) => {
        const paso = v.pasos[k];
        if (!paso || (v.grupo ? k > 0 : !suyos[k])) return;
        const q = poseDelHecho(paso.t, reloj, S.quieto), suya = suyos[k];
        l.cara.visible = !!suya && !vivas.has(`${i}:${k}`);
        if (suya && l.cara.visible) l.cara.width = l.cara.height = (Math.min(suya.w, h) / ACERCA) * (1 + (ACERCA - 1) * q.cerca);
        l.chau.visible = q.paso && l.chau.text !== "";
        l.globo.visible = !v.grupo && p.globo > 0;
        l.globo.scale.set(Math.max(0.001, p.globo * (v.pasos.length > 1 ? 0.8 : 1)));
        // Partida no va: la despedida, el globo y el número que baja ya lo cuentan, y en medio marco taparía a las llamas.
        l.palabra.visible = (v.pasos.length === 1 || v.grupo === true) && q.palabra > 0 && q.alfa > 0.01;
        l.palabra.scale.set(Math.max(0.001, q.palabra));
        l.palabra.alpha = q.alfa;
        if (paso.clase === "aguanta" && q.paso) salvada = true;
        // La flecha señala a su muñeco mientras se lo ve.
        const c = v.grupo || sale ? null : donde(paso.quien), g = c ? Math.atan2(c.y - y, c.x - x - l.x) : 0, desde = c ? borde(g, l.x) + SE_SEPARA * a : 0;
        l.cola.visible = !!c && Math.hypot(c.x - x - l.x, c.y - y) > desde + FLECHA * a;
        if (!l.cola.visible) return;
        l.cola.position.set(l.x + Math.cos(g) * desde, Math.sin(g) * desde);
        l.cola.rotation = g;
        const punta = { x: x + l.x + Math.cos(g) * (desde + FLECHA * a), y: y + Math.sin(g) * (desde + FLECHA * a) };
        [x0, x1, y0, y1] = [Math.min(x0, punta.x), Math.max(x1, punta.x), Math.min(y0, punta.y), Math.max(y1, punta.y)];
      });
      if (salvada !== verde) pintarAro(salvada, suyos.length > 1);
      const b = 0.09 * a;
      conSuCola = { x0: Math.max(0, x0 - b), y0: Math.max(0, y0 - b), x1: Math.min(W, x1 + b), y1: Math.min(H, y1 + b) };
    },
    en: alaVista,
    caja: () => conSuCola,
    sale(persona) {
      if (!L) return null;
      const v = vinetas.find((q) => q.pasos.some((p) => p.quien === persona));
      if (!v || v.grupo) return null;
      const k = v.pasos.findIndex((p) => p.quien === persona), m = mitades(v)[k];
      return m ? { x: L.x + m.x, y: L.y, lado: 0.8 * Math.min(m.w, L.h) } : null;
    },
  };
}
