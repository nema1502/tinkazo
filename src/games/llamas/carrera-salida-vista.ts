import { Container, Graphics, Sprite, type Text, type Texture } from "pixi.js";
import { acomodarFila, columnasDelMas, cuantosEn, FLECHA, LETRA, lugarDelMedallon, lugarDelSigno, poseDe, primeraALaVista, ROSADO_HONDO, SEPARA, SIGNO, ventanaEn, VUELA, type EnLaFila, type LugarDeLaFila, type Medallon, type Ventana } from "./carrera-salida";

/**
 * Lo que se ve de los tres tiempos de `carrera-salida.ts`: el medallón con la cara y el nombre de quien se queda, el aguayo que se tiende con la
 * comida, y la fila del picnic con la cara de todos los que ya no corren. Va encima de la escena y no la toca. Las piezas se arman una vez:
 * entre una salida y la siguiente solo cambian de lugar y de tamaño.
 *
 * Que ya no corre se ve sin leer y sin distinguir colores: la cara se apaga a medio tono y le cae encima el sello de la llama tachada. El mismo
 * sello encabeza la fila, y cada cara de la fila lleva su cruz. A todo color, con rayitas alrededor, parecía que había ganado.
 */

const TINTA = 0x171126, CREMA = 0xf6efe2, POLVO = 0xd9cdb4;
/** Lo que queda detrás de una cara apagada, y cuánto se la sigue viendo. */
const GRIS = 0x8b8794, APAGADA = 0.5;
/** Las franjas del aguayo, de una punta a la otra. */
const FRANJAS = [0xe8488f, 0xf6efe2, 0x14a89a, 0x6b46c9, 0xf58220, 0x6b46c9, 0x14a89a, 0xf6efe2] as const;

export interface PiezasSalida {
  texto(s: string, estilo: Record<string, unknown>): Text;
  /** La cara de alguien, sobre su color. */
  cara(persona: number): Texture;
  nombre(persona: number): string;
  /** Lo más chico que puede ser una letra que se lee. */
  letraMinima(): number;
  /** Quien mira pidió menos movimiento: nada rebota ni vuela. */
  quieto: boolean;
}

export interface LugarSalidas {
  w: number;
  h: number;
  u: number;
  retrato: boolean;
  /** Sin 3D: el medallón va más chico en un celular parado. */
  plano?: boolean;
  /** Hasta dónde llega lo de arriba (el contador y la fila), y dónde empieza lo del relator. El medallón va entero en el medio. */
  arriba: number;
  piso: number;
  /** El rincón de la fila: dónde empieza, hasta dónde llega y cuánto mide de alto. */
  fila: { x0: number; x1: number; y: number; alto: number };
}

export interface Salidas {
  medir(l: LugarSalidas): void;
  /** `donde`: la cabeza de alguien en la pantalla, si se la ve. `fila`: cuánto se ve la fila, de 0 a 1. */
  cuadro(t: number, donde: (persona: number) => { x: number; y: number } | null, fila: number): void;
  /** Lo que ocupan, para que ningún nombre quede debajo ni pegado a una cara de la fila, donde se leería como el suyo. */
  cajas(): { clave: string; x0: number; y0: number; x1: number; y1: number }[];
}

/** Un aguayo de `w` por `h` con sus franjas a lo ancho y sus flecos en las dos puntas, desde (x, y). */
function aguayo(g: Graphics, x: number, y: number, w: number, h: number): void {
  const fleco = h * 0.16, n = 6;
  for (const l of [0, 1]) for (let i = 0; i < n; i++) g.rect(l ? x + w : x - fleco, y + (h * (i + 0.2)) / n, fleco, (h * 0.5) / n).fill(CREMA);
  const veces = Math.max(1, Math.round(w / h / 4)), paso = w / (veces * FRANJAS.length + 1);
  for (let i = 0; i <= veces * FRANJAS.length; i++) g.rect(x + i * paso, y, paso + 0.5, h).fill(FRANJAS[i % FRANJAS.length] as number);
  g.rect(x, y, w, h).stroke({ width: Math.max(1.5, h * 0.05), color: TINTA });
}

/** Un choclo parado, con sus dos hojas, de alto `s`. */
function choclo(g: Graphics, s: number): void {
  g.ellipse(0, -0.06 * s, 0.2 * s, 0.42 * s).fill(0xffd977).stroke({ width: 0.05 * s, color: TINTA });
  for (const y of [-0.28, -0.12, 0.04]) for (const x of [-0.09, 0, 0.09]) g.circle(x * s, y * s, 0.036 * s).fill(0xe0a52e);
  for (const l of [-1, 1]) g.moveTo(0, 0.46 * s).quadraticCurveTo(l * 0.44 * s, 0.26 * s, l * 0.3 * s, -0.16 * s).quadraticCurveTo(l * 0.1 * s, 0.1 * s, 0, 0.46 * s).fill(0x5fae45).stroke({ width: 0.04 * s, color: TINTA });
}
/** Un plato con papas, de ancho `s`. */
function papas(g: Graphics, s: number): void {
  g.ellipse(0, 0.2 * s, 0.5 * s, 0.17 * s).fill(0xc65f43).stroke({ width: 0.05 * s, color: TINTA });
  for (const [x, y, c] of [[-0.2, 0.06, 0xb87a45], [0.2, 0.07, 0x8d5561], [0, -0.08, 0xcf9358]] as const) g.ellipse(x * s, y * s, 0.19 * s, 0.15 * s).fill(c).stroke({ width: 0.035 * s, color: TINTA });
}

/** Una llama de costado, de alto `s`, en un solo color. */
function llamita(g: Graphics, s: number, color: number): void {
  g.roundRect(-0.36 * s, -0.08 * s, 0.6 * s, 0.32 * s, 0.13 * s).roundRect(0.08 * s, -0.42 * s, 0.17 * s, 0.5 * s, 0.07 * s).roundRect(0.08 * s, -0.44 * s, 0.34 * s, 0.19 * s, 0.08 * s).fill(color);
  g.poly([0.1 * s, -0.4 * s, 0.13 * s, -0.58 * s, 0.22 * s, -0.4 * s]).fill(color);
  for (const x of [-0.32, -0.17, 0.02, 0.14]) g.rect(x * s, 0.16 * s, 0.08 * s, 0.32 * s).fill(color);
}
/** El sello de que ya no corre, de radio `r`: una llama tachada, en un redondel. */
function selloFuera(g: Graphics, r: number): void {
  const d = 0.62 * r;
  g.circle(0, 0, r).fill(CREMA).stroke({ width: 0.12 * r, color: TINTA });
  llamita(g, 1.15 * r, TINTA);
  for (const [ancho, color] of [[0.4, CREMA], [0.24, ROSADO_HONDO]] as const) g.moveTo(-d, -d).lineTo(d, d).stroke({ width: ancho * r, color, cap: "round" });
}
/** El mismo sello donde la llama no se llega a ver: la cruz sola, en su redondel. */
function cruz(g: Graphics, x: number, y: number, r: number): void {
  const d = 0.4 * r;
  g.circle(x, y, r).fill(ROSADO_HONDO).stroke({ width: Math.max(1, 0.2 * r), color: CREMA });
  g.moveTo(x - d, y - d).lineTo(x + d, y + d).moveTo(x + d, y - d).lineTo(x - d, y + d).stroke({ width: Math.max(1.2, 0.3 * r), color: CREMA, cap: "round" });
}

/** `encima`: la capa de las caras que van en el aire, arriba de la tarjeta de nombres, que está entre las llamas y la fila. */
export function crearSalidas(padre: Container, encima: Container, ventanas: readonly Ventana[], enFila: readonly EnLaFila[], S: PiezasSalida): Salidas {
  const raiz = new Container(), fila = new Container(), vuelan = new Container(), filaG = new Graphics(), encabeza = new Graphics(), caras: Sprite[] = [], marcos: Graphics[] = [], cruces: Graphics[] = [];
  const medallon = new Container(), cola = new Graphics(), tela = new Graphics(), polvo = new Graphics(), marco = new Graphics(), sello = new Graphics(), globo = new Container(), globoG = new Graphics(), placa = new Graphics(), cuerpo = new Container(), platos = new Container(), maiz = new Graphics(), plato = new Graphics();
  const cara = new Sprite(), nombre = S.texto("", { fontSize: 20, fontWeight: "900", fill: 0xffffff, align: "center" });
  cara.anchor.set(0.5);
  nombre.anchor.set(0.5);
  globo.addChild(globoG);
  platos.addChild(maiz, plato);
  cuerpo.addChild(marco, cara, sello);
  // La flecha, encima del aguayo y de la placa: debajo quedaba tapada justo cuando su llama se echa.
  medallon.addChild(polvo, tela, platos, cuerpo, placa, nombre, cola, globo);
  fila.addChild(filaG, encabeza);
  // Las que ya llegaron, detrás del medallón. Las que van en el aire, adelante: si no, la siguiente les tapaba la salida.
  raiz.addChild(fila, medallon);
  padre.addChild(raiz);
  encima.addChild(vuelan);
  // Cuántas ya no entran en la fila, al principio, junto al sello.
  const mas = new Container(), masG = new Graphics(), masTexto = S.texto("", { fontSize: 16, fontWeight: "900", fill: CREMA });
  masTexto.anchor.set(0.5);
  mas.addChild(masG, masTexto);
  mas.visible = false;
  fila.addChild(mas);
  fila.sortableChildren = true;
  medallon.visible = fila.visible = vuelan.visible = false;
  let L: LugarSalidas | null = null, M: Medallon = { x: 0, y: 0, lado: 1 }, F: LugarDeLaFila = { lado: 1, paso: 1, baja: 1, renglones: 1, caben: 1 }, lado = 1, puesta = -1, tendida = -1, ancho = 0, altoPlaca = 0, correPlaca = 0, x0 = 0, columnasMas = 1;

  /** La cara y el nombre de quien se queda ahora. */
  const vestir = (persona: number): void => {
    if (puesta === persona || !L) return;
    puesta = persona;
    cara.texture = S.cara(persona);
    cara.width = cara.height = M.lado;
    const minimo = S.letraMinima(), entero = S.nombre(persona), cabe = L.retrato ? 0.5 * L.w : 3.1 * M.lado;
    const px = Math.max(minimo, LETRA * M.lado);
    nombre.style.fontSize = px;
    nombre.style.lineHeight = px * 1.08;
    nombre.text = entero;
    // Un nombre largo va en dos renglones antes que en letra chica.
    if (nombre.width > cabe && entero.includes(" ")) {
      const p = entero.split(" "), k = Math.ceil(p.length / 2);
      nombre.text = `${p.slice(0, k).join(" ")}\n${p.slice(k).join(" ")}`;
    }
    if (nombre.width > cabe) nombre.style.fontSize = Math.max(0.7 * minimo, (px * cabe) / nombre.width);
    ancho = nombre.width + px * 1.1;
    altoPlaca = nombre.height + px * 0.35;
    placa.clear().roundRect(-ancho / 2, -altoPlaca / 2, ancho, altoPlaca, altoPlaca * 0.3).fill(ROSADO_HONDO).stroke({ width: Math.max(2, 0.03 * M.lado), color: CREMA });
    const y = 0.86 * M.lado + altoPlaca / 2;
    // Un nombre largo se corre para adentro: nunca lo corta el borde de la pantalla.
    const margen = ancho / 2 + 0.08 * M.lado, x = Math.max(margen, Math.min(L.w - margen, M.x)) - M.x;
    correPlaca = x;
    placa.position.set(x, y);
    nombre.position.set(x, y);
  };
  /** Hasta dónde llega la fila con `n` caras. */
  const largo = (n: number): number => lado + F.paso * (Math.ceil(Math.min(n, F.caben) / F.renglones) - 1);
  /** La tela de la fila, tan larga como las caras que ya llegaron. */
  const tender = (n: number): void => {
    if (tendida === n || !L) return;
    tendida = n;
    filaG.clear();
    const y = (F.renglones - 1) * F.baja + 0.62 * lado;
    if (n > 0) aguayo(filaG, -0.3 * lado, y, largo(n) + 0.6 * lado, 0.7 * lado);
  };
  const caraDeLaFila = (i: number): Sprite => {
    let s = caras[i];
    if (!s) {
      s = caras[i] = new Sprite();
      s.anchor.set(0.5);
      const m = (marcos[i] = new Graphics());
      const c = (cruces[i] = new Graphics());
      // Todos en el mismo dibujo que las caras. Por sus puntos, PixiJS haría uno aparte con cada marco y con cada cruz.
      m.context.batchMode = c.context.batchMode = "batch";
      m.zIndex = 3 * i + 1;
      s.zIndex = 3 * i + 2;
      c.zIndex = 3 * i + 3;
      s.alpha = APAGADA;
      fila.addChild(m, s, c);
      enmarcar(i);
    }
    return s;
  };
  const enmarcar = (i: number): void => {
    marcos[i]?.clear().roundRect(-0.56 * lado, -0.56 * lado, 1.12 * lado, 1.12 * lado, 0.26 * lado).fill(GRIS).stroke({ width: Math.max(1.5, 0.05 * lado), color: TINTA });
    // Abajo a la izquierda: encimadas, la de al lado tapa el otro costado.
    const c = cruces[i]?.clear();
    if (c) cruz(c, -0.3 * lado, 0.32 * lado, Math.max(4.5, 0.23 * lado));
  };
  /** Dónde termina el medallón para el lado `g`, desde su centro: ahí sale la flecha. */
  const borde = (g: number): number => {
    const a = M.lado, c = Math.cos(g), s = Math.sin(g), alCostado = Math.max(1.15 * a, ancho / 2 + Math.sign(c) * correPlaca), alto = s > 0 ? 0.86 * a + altoPlaca : 0.6 * a;
    return Math.min(alCostado / Math.max(1e-6, Math.abs(c)), alto / Math.max(1e-6, Math.abs(s)));
  };

  return {
    medir(l) {
      L = l;
      M = lugarDelMedallon({ ...l, letra: S.letraMinima() });
      const a = M.lado;
      puesta = tendida = -1;
      cola.clear().poly([0, -0.2 * a, FLECHA * a, 0, 0, 0.2 * a]).fill(CREMA).stroke({ width: Math.max(2, 0.03 * a), color: TINTA, join: "round" });
      marco.clear().roundRect(-0.56 * a, -0.56 * a, 1.12 * a, 1.12 * a, 0.26 * a).fill(CREMA).stroke({ width: Math.max(2, 0.035 * a), color: TINTA }).rect(-a / 2, -a / 2, a, a).fill(GRIS);
      selloFuera(sello.clear(), 0.36 * a);
      sello.position.set(0.44 * a, -0.4 * a);
      tela.clear();
      aguayo(tela, 0, 0, 2.1 * a, 0.46 * a);
      tela.position.set(-1.05 * a, 0.36 * a);
      // El polvo que levanta al sentarse, para los dos lados y pegado al piso.
      polvo.clear();
      for (const l2 of [-1, 1]) for (const [x, y, r] of [[0.62, 0, 0.2], [0.86, -0.1, 0.17], [1.08, 0.02, 0.13]] as const) polvo.circle(l2 * x * a, y * a, r * a).fill(POLVO);
      polvo.position.set(0, 0.44 * a);
      globoG.clear().circle(-0.36 * a, 0.36 * a, 0.055 * a).circle(-0.27 * a, 0.24 * a, 0.08 * a).fill(0xffffff).stroke({ width: 0.02 * a, color: TINTA }).circle(0, 0, 0.32 * a).fill(0xffffff).stroke({ width: 0.03 * a, color: TINTA });
      choclo(globoG, 0.46 * a);
      // En un celular parado va más al costado: arriba está la fila.
      globo.position.set((l.retrato ? 0.98 : 0.74) * a, (l.retrato ? -0.22 : -0.66) * a);
      choclo(maiz.clear(), 0.66 * a);
      maiz.position.set(-0.84 * a, 0.36 * a);
      papas(plato.clear(), 0.56 * a);
      plato.position.set(0.86 * a, 0.44 * a);
      // Primero el sello y después las caras: se lee que son quienes ya no corren, no quienes quedan.
      const signo = lugarDelSigno(l.fila.alto);
      F = acomodarFila(enFila.length, l.fila.x1 - l.fila.x0 - signo, l.fila.alto);
      lado = F.lado;
      x0 = l.fila.x0 + signo + 0.4 * lado;
      selloFuera(encabeza.clear(), (SIGNO * l.fila.alto) / 2);
      encabeza.position.set(l.fila.x0 + (SIGNO * l.fila.alto) / 2 - x0, l.fila.alto / 2);
      fila.position.set(x0, l.fila.y);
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
    cuadro(t, donde, cuantoFila) {
      if (!L) return;
      // El medallón se apaga del todo un instante después de que la cara salió volando.
      const v = ventanaEn(ventanas, t) ?? ventanaEn(ventanas, t - 0.18), pose = v && poseDe(v, t, S.quieto);
      medallon.visible = !!pose && pose.alfa > 0.01 && pose.escala > 0;
      if (v && pose && medallon.visible) {
        vestir(v.quien);
        const a = M.lado, sale = t >= v.hasta;
        medallon.position.set(M.x, M.y);
        medallon.scale.set(pose.escala);
        medallon.alpha = pose.alfa;
        cuerpo.visible = !sale;
        cuerpo.position.set(0, -pose.salto * a);
        cuerpo.scale.set(1 + pose.aplasta, 1 - pose.aplasta);
        globo.visible = pose.globo > 0;
        globo.scale.set(Math.max(0.001, pose.globo));
        tela.visible = pose.aguayo > 0;
        tela.scale.set(Math.max(0.001, pose.aguayo), 1);
        platos.visible = pose.comida > 0;
        maiz.scale.set(Math.max(0.001, pose.comida));
        plato.scale.set(Math.max(0.001, pose.comida));
        cara.alpha = 1 - (1 - APAGADA) * pose.apagada;
        sello.visible = pose.sello > 0;
        sello.scale.set(Math.max(0.001, pose.sello));
        polvo.visible = pose.polvo > 0 && pose.polvo < 1;
        polvo.scale.set(0.7 + 0.5 * pose.polvo, 0.8 + 0.7 * pose.polvo);
        polvo.alpha = 0.9 * (1 - pose.polvo);
        // La colita señala a su llama mientras se la ve.
        const q = donde(v.quien), g = q ? Math.atan2(q.y - M.y, q.x - M.x) : 0, desde = borde(g) + SEPARA * a;
        cola.visible = !!q && !sale && Math.hypot(q.x - M.x, q.y - M.y) > desde + FLECHA * a;
        cola.position.set(Math.cos(g) * desde, Math.sin(g) * desde);
        cola.rotation = g;
      }
      const n = cuantosEn(enFila, t), llegaron = cuantosEn(enFila, t - (S.quieto ? 0 : 0.8 * VUELA)), desde = primeraALaVista(n, F);
      fila.visible = vuelan.visible = n > 0 && cuantoFila > 0.01;
      if (!fila.visible) return;
      fila.alpha = vuelan.alpha = cuantoFila;
      tender(llegaron);
      // Las primeras columnas las toma el número: dice cuántas hay además de las que se ven.
      const tapadas = desde > 0 ? columnasMas * F.renglones : 0;
      mas.visible = tapadas > 0;
      if (tapadas && masTexto.text !== `+${desde + tapadas}`) masTexto.text = `+${desde + tapadas}`;
      for (let i = 0; i < Math.max(caras.length, n - desde); i++) {
        const e = enFila[desde + i], s = caraDeLaFila(i), m = marcos[i] as Graphics, c = cruces[i] as Graphics;
        s.visible = m.visible = c.visible = !!e && desde + i < n && i >= tapadas;
        if (!e || !s.visible) continue;
        const tx = S.cara(e.quien);
        if (s.texture !== tx) s.texture = tx;
        // Vuela en un arco desde su medallón, o desde su llama, y cae en su lugar con un rebote.
        const k = S.quieto ? 1 : Math.min(1, (t - e.vuela) / VUELA), va = k * k * (3 - 2 * k), x = lado / 2 + Math.floor(i / F.renglones) * F.paso, y = lado / 2 + (i % F.renglones) * F.baja;
        const capa = k < 1 ? vuelan : fila;
        if (s.parent !== capa) capa.addChild(m, s, c);
        const de = k < 1 ? (e.sola ? M : donde(e.quien)) : null, desdeX = de ? de.x - x0 : x, desdeY = de ? de.y - L.fila.y : y, grande = e.sola ? M.lado / lado : 0.8;
        const cae = t - e.vuela - VUELA, brinco = !S.quieto && cae > 0 && cae < 0.3 ? 0.2 * Math.sin((Math.PI * cae) / 0.3) : 0, mide = (grande + (1 - grande) * va) * (1 + brinco);
        s.position.set(desdeX + (x - desdeX) * va, desdeY + (y - desdeY) * va - (k < 1 ? 0.6 * lado * Math.sin(Math.PI * k) : 0));
        m.position.copyFrom(s.position);
        c.position.copyFrom(s.position);
        s.width = s.height = lado * mide;
        m.scale.set(mide);
        c.scale.set(mide);
      }
    },
    cajas() {
      const c = [];
      if (medallon.visible) {
        // Con el lugar de la flecha: abajo en un celular parado, a la izquierda en una pantalla ancha.
        const a = M.lado, medio = Math.max(1.15 * a, ancho / 2), flecha = (FLECHA + SEPARA) * a, parado = !!L?.retrato;
        c.push({ clave: "medallon", x0: M.x - medio - (parado ? 0 : flecha), x1: M.x + medio, y0: M.y - (parado ? 0.6 : 1) * a, y1: M.y + 0.86 * a + altoPlaca + (parado ? flecha : 0) });
      }
      if (fila.visible && L && tendida > 0) c.push({ clave: "fila", x0: L.fila.x0, x1: x0 + 1.4 * lado + largo(tendida), y0: L.fila.y - 0.2 * lado, y1: L.fila.y + L.fila.alto });
      return c;
    },
  };
}
