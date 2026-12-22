import * as THREE from "three";
import { clave, type Clave } from "../../src/personajes/clave";
import { clavesDeLista } from "../../src/personajes/lista";
import { figuraSvg } from "../../src/personajes/svg";
import { TONOS } from "../../src/personajes/tonos";
import { colorDePersona } from "../../src/personajes/color";
import { crearGente, type Gente, type Pose } from "../../src/games/tres/gente/gente";
import * as U from "./utileria";

const W = innerWidth, H = innerHeight, capa = document.getElementById("capa")!, pedido = new URLSearchParams(location.search), escena = pedido.get("escena") ?? "fila";
const DOCE = ["Ana Quispe", "Carlos Mamani", "Valeria Torrez", "Rodrigo Peña", "Lucía Flores", "Miguel Arce", "Camila Suárez", "Jorge Condori", "Alex", "Paola Mendoza", "Diego Rojas", "Sofía Aguilar"];
const E = 0.1; // de las unidades de la persona a las del juego
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Number(pedido.get("pr") ?? 2)); renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.autoClear = false; renderer.info.autoReset = false;
document.body.prepend(renderer.domElement);
const camara = (fov: number, ojo: [number, number, number], mira: [number, number, number], asp = W / H): THREE.PerspectiveCamera => { const c = new THREE.PerspectiveCamera(fov, asp, 0.5, 2000); c.position.set(...ojo); c.lookAt(...mira); return c; };
const pinta = (e: THREE.Scene, c: THREE.Camera, x = 0, y = 0, w = W, h = H): void => { renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.setScissorTest(true); renderer.render(e, c); };
const rotulo = (texto: string, x: number, y: number): void => { const d = document.createElement("div"); d.className = "n"; d.textContent = texto; d.style.left = `${x}px`; d.style.top = `${y}px`; capa.append(d); };
const unos = (nombres: string[], lista = false): (Clave | null)[] => (lista ? clavesDeLista(nombres) : nombres.map((n) => clave(n)));
const w = window as unknown as { listo: boolean; fallo: string; numeros: unknown; cuadro: (t: number) => void };

/** El rótulo debajo de un punto del mundo, en el pedazo de pantalla que se pintó. */
const bajoPie = (texto: string, p: [number, number, number], c: THREE.Camera, y0: number, h: number, baja = 14): void => { c.updateMatrixWorld(); const v = new THREE.Vector3(...p).project(c); rotulo(texto, (v.x / 2 + 0.5) * W, y0 + (0.5 - v.y / 2) * h + baja); };

function fila(hora: "tarde" | "noche"): void {
  const L = U.lugar(hora, { alcance: 28, astro: hora === "noche" ? [9.4, 6.2] : [8.2, 3.4] }), g = crearGente(unos(DOCE)); L.escena.add(g.malla);
  L.escena.add(U.alfombra(66, 5.4, 22));
  if (hora === "noche") {
    g.luz(0.15, 1.3, [0.3, 0.33, 0.5]);
    // Una guirnalda de focos cálidos, que alumbra de verdad.
    const foco = new THREE.MeshBasicMaterial({ color: 0xffe0b0, fog: false }), hilo: THREE.Vector3[] = [];
    for (let i = 0; i <= 44; i++) { const x = (i - 22) * 1.2, k = ((i % 11) / 11 - 0.5) * 2, y = 12.6 - (1 - k * k) * 1.7; hilo.push(new THREE.Vector3(x, y, 1.6)); if (i % 2) continue; const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), foco), h = U.resplandor(0xffa65c, 0.6); f.position.set(x, y - 0.25, 1.6); h.position.copy(f.position); h.scale.setScalar(2); L.escena.add(f, h); }
    L.escena.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(hilo), new THREE.LineBasicMaterial({ color: 0x171126 })));
    for (const x of [-19, -9.5, 0, 9.5, 19]) { const p = new THREE.PointLight(0xffb070, 95, 24, 1.8); p.position.set(x, 11, 8); L.escena.add(p); }
  }
  DOCE.forEach((_, i) => { const x = (i - 5.5) * 3.82; const z = i % 2 ? -0.5 : 0.7; g.poner(i, x, 0.07, z, -x * 0.008, E); L.escena.add(U.pisada(x, 0.08, z + 0.1)); g.posar(i, "quieta", 2.2 + i * 1.37, { gesto: "quieta" }); });
  g.listo(); renderer.clear(); renderer.info.reset(); pinta(L.escena, camara(17.2, [0, 11, 90], [0, 7.5, 0])); w.numeros = { caras: g.caras, dibujos: renderer.info.render.calls, triangulos: renderer.info.render.triangles };
}

function vueltas(): void {
  ["Ana Quispe", "Carlos Mamani"].forEach((nombre, f) => {
    const L = U.estudio(f ? 0xb9aee6 : 0xa79ade, f ? 0xe9dff8 : 0xe0d4f5, 17), G = [0, -0.72, -Math.PI / 2, Math.PI], g = crearGente(G.map(() => clave(nombre))), T = ["De frente", "Tres cuartos", "De costado", "De espaldas"], c = camara(14.9, [0.55, 6.6, 33.5], [0.55, 3.2, 0], W / (H / 2)); L.escena.add(g.malla);
    G.forEach((giro, i) => { const x = -4.6 + i * 5.9; g.poner(i, x, 0, 0, giro, E); g.posar(i, "quieta", 2.4, { gesto: "quieta" }); bajoPie(T[i]!, [x, 0, 0.7], c, f * 450, 450); }); g.listo();
    pinta(L.escena, c, 0, f ? 0 : H / 2, W, H / 2);
    const d = document.createElement("div"); d.className = "f"; Object.assign(d.style, { left: "48px", top: `${f * 450 + 62}px`, width: "310px", height: "310px", background: colorDePersona(clave(nombre)) }); d.innerHTML = figuraSvg(clave(nombre), "grande", undefined, TONOS.oscuro); capa.append(d);
    rotulo(`${nombre}, en la lista`, 203, f * 450 + 396);
  });
}

function ponerCosa(g: Gente, i: number, m: THREE.Object3D): void { m.matrixAutoUpdate = false; g.cosa(i, m.matrix); }

function poses(): void {
  const P: [Pose, string, number, number][] = [["quieta", "Quieta", 2.4, 0], ["saludar", "Saluda", 1.21, 0], ["festejar", "Festeja", 1.18, 0], ["aplaudir", "Aplaude", 1.42, 0], ["senalar", "Señala", 1.3, -0.1], ["sostener", "Sostiene una vela", 1, 0], ["sentarse", "Sentada", 0.9, 0.22], ["montar", "Arriba de una llama", 0.8, 0.82]];
  [0, 1].forEach((f) => {
    const L = U.estudio(f ? 0xb9aee6 : 0xa79ade, f ? 0xe9dff8 : 0xe0d4f5, 20), suyas = P.slice(f * 4, f * 4 + 4), g = crearGente(suyas.map(() => clave("Valeria Torrez"))), c = camara(f ? 15.4 : 14.4, [0, 7.2, 39], [0, f ? 3.6 : 3.3, 0], W / (H / 2)); L.escena.add(g.malla);
    suyas.forEach(([pose, texto, t, giro], i) => {
      const x = (i - 1.5) * 7.5, y = pose === "sentarse" ? 1.3 : pose === "montar" ? U.LOMO * E + 0.12 : 0;
      g.poner(i, x, y, pose === "montar" ? -0.4 : 0, giro, E); g.posar(i, pose, t, pose === "montar" ? { mira: -0.62 } : {});
      if (pose === "sentarse") { const q = U.aMalla(U.cajon(13), U.PALETA_CAJON); q.position.set(x, 0, 0); q.rotation.y = giro; q.scale.setScalar(E); L.escena.add(q); }
      if (pose === "montar") { const q = U.aMalla(U.llama(), U.PALETA_LLAMA); q.position.set(x, 0, -0.4); q.rotation.y = giro; q.scale.setScalar(E); L.escena.add(q); }
      if (pose === "sostener") { const v = U.aMalla(U.vela(), U.PALETA_CAJON), ll = U.aMalla(U.llamita(), U.paleta({ boca: 0xffb070 }), 1.2), h = U.resplandor(0xff9a50, 0.6); ponerCosa(g, i, v); ponerCosa(g, i, ll); ll.castShadow = false; const p = new THREE.Vector3(0, 8, 0).applyMatrix4(v.matrix); h.position.copy(p); h.position.z += 0.3; h.scale.setScalar(3); const luz = new THREE.PointLight(0xff9a50, 6, 5, 2); luz.position.copy(p); luz.position.z += 0.4; L.escena.add(v, ll, h, luz); }
      bajoPie(texto, [x, 0, 0.6], c, f * 450, 450);
    });
    g.listo(); pinta(L.escena, c, 0, f ? 0 : H / 2, W, H / 2);
  });
}

const NOMBRES = "Adriana Rocha,Bruno Salas,Cecilia Vargas,Daniel Ortiz,Elena Limachi,Fabián Cruz,Gabriela Soto,Hugo Medina,Inés Copa,Javier Luna,Karina Choque,Leonardo Paz,Mariana Ríos,Noé Vega,Olga Ticona,Pablo Aliaga,Quintín Rosas,Raquel Machaca,Samuel Ibáñez,Tatiana Calle,Ulises Moya,Verónica Lazo,Wilson Apaza,Ximena Duarte,Yamil Tapia,Zulema Nina,Andrea Molina,Boris Zárate,Carla Montes,David Huanca,Estela Cortez,Franco Peredo,Gloria Alanoca,Héctor Rivas,Irene Colque,Joel Arteaga,Kevin Terán,Laura Yujra,Mauricio Vaca,Natalia Poma,Oscar Quiroga,Patricia Gómez,Ramiro Flores,Silvia Aruquipa,Tomás Guzmán,Úrsula Vera,Víctor Callisaya,Wendy Prado,Yesenia Loza,Zacarías Mena,Alejandra Tarqui,Benjamín Solíz,Claudia Heredia,Diego Pinto,Esther Chambi,Félix Aranda,Giovana Lima,Iván Cuéllar,Julia Pacheco,Karen Orellana".split(",");
function gradas(lejos?: (i: number) => boolean, cuantos = 60): { L: U.Lugar; g: Gente } {
  const bander = [0xe93d9c, 0xff7a1a, 0x00a896, 0x6c4ce0, 0xfff4e4], L = U.lugar("tarde", { alcance: 30, astro: [-22, 14] }), g = crearGente(unos(Array.from({ length: cuantos }, (_, i) => (NOMBRES[i % 60] as string) + (i >= 60 ? ` ${i}` : "")), true), lejos ? { lejos } : {}); L.escena.add(g.malla);
  const filas = Math.ceil(cuantos / 12), ALTO = 2.15, FONDO = 3.5;
  const madera = new THREE.MeshLambertMaterial({ color: 0x7a5676 }), canto = new THREE.MeshLambertMaterial({ color: 0xa87a8c });
  for (let f = 0; f < filas; f++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(60, 0.9 + f * ALTO, FONDO), madera); b.position.set(0, (0.9 + f * ALTO) / 2, -f * FONDO); b.castShadow = b.receiveShadow = true; L.escena.add(b);
    const t = new THREE.Mesh(new THREE.BoxGeometry(60, 0.3, 0.16), canto); t.position.set(0, 0.76 + f * ALTO, -f * FONDO + FONDO / 2 + 0.05); t.receiveShadow = true; L.escena.add(t);
  }
  // La baranda con un aguayo colgado, y los banderines.
  const tela = U.aMalla(U.armar((m) => { const a = U.aguayo("baranda", 300); m.placa([[-290, 0], [290, 0], [290, 17], [-290, 17]], 0, 1.4, a, U.PALETA_CAJON.length ? 17 : 0); }), U.paleta({ ropa: 0xe93d9c, dos: 0x00a896, tres: 0xff7a1a, crema: 0xfff4e4 })); tela.scale.setScalar(E); tela.position.set(0, 0.55, 3.3); L.escena.add(tela);
  for (let i = 0; i < 46; i++) { const x = (i - 22.5) * 1.18, k = ((i % 15.3) / 15.3 - 0.5) * 2, s = new THREE.Shape([new THREE.Vector2(-0.42, 0), new THREE.Vector2(0.42, 0), new THREE.Vector2(0, -1.1)]), m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshLambertMaterial({ color: bander[i % 5], side: THREE.DoubleSide, emissive: bander[i % 5], emissiveIntensity: 0.15 })); m.position.set(x, 18.3 - (1 - k * k) * 1.5, -12); m.rotation.y = Math.sin(i * 2.1) * 0.3; L.escena.add(m); }
  L.escena.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 46 }, (_, i) => { const k = ((i % 15.3) / 15.3 - 0.5) * 2; return new THREE.Vector3((i - 22.5) * 1.18, 18.32 - (1 - k * k) * 1.5, -12.02); })), new THREE.LineBasicMaterial({ color: 0x3a2350 })));
  for (let i = 0; i < cuantos; i++) {
    const f = Math.floor(i / 12), c = i % 12, h = (Math.imul(i + 3, 0x9e3779b1) >>> 0) / 4294967296, x = (c - 5.5) * 3.55 + (f % 2 ? 0.9 : -0.9) + (h - 0.5) * 0.5;
    const pose: Pose = h < 0.44 ? "festejar" : h < 0.66 ? "aplaudir" : h < 0.84 ? "agitar" : "saludar";
    g.poner(i, x, 0.9 + f * ALTO, -f * FONDO + 0.35, -x * 0.012 + (h - 0.5) * 0.3, E); g.posar(i, pose, 1.4 + h * 3, pose === "festejar" ? {} : { gesto: h < 0.8 ? "rie" : "contenta" });
    if (pose === "agitar") { const b = U.aMalla(U.banderin(), U.paleta({ ropa: bander[(i * 7) % 4]!, tres: bander[(i * 7 + 2) % 4]!, crema: 0xfff4e4 })); ponerCosa(g, i, b); L.escena.add(b); }
  }
  g.listo(); return { L, g };
}
function gente(): void {
  const { L, g } = gradas(); renderer.clear(); renderer.info.reset(); pinta(L.escena, camara(19.6, [-7, 8.2, 62], [0.3, 9.1, -5]));
  w.numeros = { caras: g.caras.reduce((a, b) => a + b, 0) / 60, dibujos: renderer.info.render.calls, triangulos: renderer.info.render.triangles };
}

function gano(): void {
  const L = U.estudio(0x2c2368, 0x191040, 24, 0.5), quien = crearGente([clave("Rodrigo Peña")]), otros = DOCE.filter((n) => n !== "Rodrigo Peña" && n !== "Alex"), g = crearGente(unos(otros)); L.escena.add(quien.malla, g.malla);
  L.hemi.color.set(0xb4b0ff); L.hemi.groundColor.set(0x6a4a5a); L.hemi.intensity = 1.35; L.sol.color.set(0xffdcb0); L.sol.intensity = 1.5;
  const piso = new THREE.Mesh(new THREE.CircleGeometry(34, 14), new THREE.MeshLambertMaterial({ color: 0x3b2f7c })); piso.rotation.x = -Math.PI / 2; piso.position.set(0, -0.02, 0); piso.receiveShadow = true; L.escena.add(piso);
  const S = E * 1.3; quien.poner(0, 0, 1.69, 1.6, 0, S); quien.posar(0, "alzar", 1.02); quien.dorar(0, 1); quien.listo();
  // Cinco de cada lado, en dos filas, mirando a quien ganó.
  const donde: [number, number, number][] = [[5.9, 0, -0.6], [9.5, 0, 0], [13, 0, 0.8], [7.8, 3.1, -4.4], [11.7, 3.1, -3.8]];
  otros.forEach((_, i) => { const s = i % 2 ? 1 : -1, [x, y, z] = donde[i >> 1]!; g.poner(i, s * x, y, z, -s * 0.34, E * 1.06); g.posar(i, "aplaudir", 1.31 + i * 0.217, { gesto: i % 3 ? "contenta" : "rie", mira: -s * 0.12 }); }); g.listo();
  for (const s of [-1, 1]) { const t = new THREE.Mesh(new THREE.BoxGeometry(10.4, 3.1, 3.4), new THREE.MeshLambertMaterial({ color: 0x4a3a92 })); t.position.set(s * 10, 1.55, -4.3); t.rotation.y = -s * 0.1; t.castShadow = t.receiveShadow = true; L.escena.add(t); }
  const podio = U.aMalla(U.armar((m) => { const a = U.telar.vuelta("podio", 120, 15, 30, (x, y) => { const d = Math.abs(((x % 12) + 12) % 12 - 6) + Math.abs(y - 7); return y < 2 || y > 12 ? 17 : d < 5 ? (d < 3 ? 16 : 17) : d === 5 ? 14 : 11; }); m.vuelta([[0, 23, 17], [13, 21, 15.5]], a, { bisel: 0.42, arriba: 17 }); }), U.paleta({ ropa: 0x6c4ce0, dos: 0xe93d9c, tres: 0x17c3b2, crema: 0xfff4e4 })); podio.scale.setScalar(S); podio.position.set(0, 0, 1.6); L.escena.add(podio);
  const r = U.aMalla(U.regalo(21), U.PALETA_REGALO, 0.05); ponerCosa(quien, 0, r); L.escena.add(r);
  // El resplandor, los rayos y las chispas: solo de quien ganó. Van detrás de todos, para no lavarles el color.
  const rayos = new THREE.Group(); for (let i = 0; i < 20; i++) { const s = new THREE.Shape([new THREE.Vector2(-0.3, 1), new THREE.Vector2(0.3, 1), new THREE.Vector2(4, 60), new THREE.Vector2(-4, 60)]), m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: 0xffb93a, transparent: true, opacity: i % 2 ? 0.2 : 0.09, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.rotation.z = (i / 20) * Math.PI * 2 + 0.08; rayos.add(m); } rayos.position.set(0, 7.6, -14); L.escena.add(rayos);
  const h = U.resplandor(0xffb93a, 0.9, 1.5); h.scale.setScalar(34); h.position.set(0, 7.6, -13); L.escena.add(h);
  const luz = new THREE.PointLight(0xffb45a, 60, 26, 1.8); luz.position.set(0, 10.5, 9); L.escena.add(luz);
  for (const [i, [x, y, k]] of ([[-5.1, 11, 1.1], [5.2, 11.8, 0.8], [-3.5, 13.8, 0.7], [4, 14.2, 1], [-6.6, 13.4, 0.6], [6.9, 9.8, 0.6]] as const).entries()) { const c = U.chispa(i % 2 ? 0xffffff : 0xffe9a8, k); c.position.set(x, y, 3.4); L.escena.add(c); }
  const C = [0xe93d9c, 0xff7a1a, 0x17c3b2, 0x8f78ff, 0xfff4e4], n = 210, papel = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.36, 0.2), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }), n), d = new THREE.Object3D();
  for (let i = 0; i < n; i++) { d.position.set((U.azar(i, 1) - 0.5) * 36, U.azar(i, 2) * 17, -7 + U.azar(i, 3) * 13); if (Math.abs(d.position.x) < 4.6 && d.position.y < 13) d.position.x += d.position.x < 0 ? -5 : 5; if (d.position.z > 1 && d.position.y < 8) d.position.y += 8.5; d.rotation.set(U.azar(i, 4) * 6.3, U.azar(i, 5) * 6.3, U.azar(i, 6) * 6.3); d.updateMatrix(); papel.setMatrixAt(i, d.matrix); papel.setColorAt(i, new THREE.Color(C[i % 5])); } L.escena.add(papel);
  renderer.clear(); pinta(L.escena, camara(20, [0, 8, 46], [0, 7.2, 0]));
}

/** Cuántas llamadas y cuántas caras suma la gente, con su contorno y su sombra: con la escena vacía y con ellos. */
function numeros(): void {
  const sale: Record<string, unknown> = {};
  for (const [nombre, n, cerca, liviano] of [["60 de cerca", 60, 60, false], ["60, 24 de cerca", 60, 24, false], ["200, 24 de cerca", 200, 24, false], ["200 livianos, todos de lejos", 200, 0, true]] as const) for (const sombra of [true, false]) {
    renderer.shadowMap.enabled = sombra; const e = new THREE.Scene(), sol = new THREE.DirectionalLight(0xffffff, 2), piso = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshLambertMaterial()); piso.rotation.x = -1.57; piso.receiveShadow = piso.castShadow = true; sol.position.set(-20, 40, 30); sol.castShadow = sombra; Object.assign(sol.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, far: 200 }); e.add(sol, piso, new THREE.HemisphereLight(0xffffff, 0x888888, 1));
    const c = camara(40, [0, 20, 60], [0, 0, 0]), mide = (): [number, number] => { renderer.info.reset(); renderer.clear(); pinta(e, c); return [renderer.info.render.calls, renderer.info.render.triangles]; }, vacia = mide();
    const g = crearGente(unos(Array.from({ length: n }, (_, i) => `${NOMBRES[i % 60]} ${i}`)), { lejos: (i) => i >= cerca, liviano }); for (let i = 0; i < n; i++) { g.poner(i, (i % 20 - 9.5) * 4, 0, -Math.floor(i / 20) * 4, 0, E); g.posar(i, "festejar", i * 0.1); } g.listo(); e.add(g.malla); const llena = mide();
    const t0 = performance.now(); for (let r = 0; r < 30; r++) for (let i = 0; i < n; i++) g.posar(i, "festejar", r * 0.1 + i); const ms = (performance.now() - t0) / 30;
    sale[`${nombre}${sombra ? ", con sombra" : ""}`] = { llamadas: llena[0] - vacia[0], caras: llena[1] - vacia[1], cerca: Math.round(g.caras.slice(0, cerca).reduce((a, b) => a + b, 0) / Math.max(1, cerca)), lejos: Math.round(g.caras.slice(cerca).reduce((a, b) => a + b, 0) / Math.max(1, n - cerca)), msMover: +ms.toFixed(2) }; g.dispose();
  }
  w.numeros = sale;
}

/** Una base de figurita, con su guarda tejida. */
const base = (radio: number, alto: number): THREE.Mesh => U.aMalla(U.armar((m) => { const a = U.telar.vuelta(`base ${radio}`, 100, alto + 4, 14, (x, y) => { const h = alto + 3, d = Math.abs(((x % 10) + 10) % 10 - 5) + Math.abs(y - h / 2); return y < 1 || y >= h ? 17 : d < 4 ? (d < 2 ? 16 : 17) : d < 5 ? 14 : 11; }); m.vuelta([[0, radio + 1.6, radio + 1.6], [alto, radio, radio]], a, { bisel: 0.56, arriba: 17 }); }), U.paleta({ ropa: 0x6c4ce0, dos: 0xe93d9c, tres: 0x17c3b2, crema: 0xfff4e4 }));

function video(): void {
  const L = U.lugar("tarde", { alcance: 12, astro: [6.6, 7.6], alto: 0.9 }), g = crearGente([clave("Lucía Flores")]), b = base(12, 5); b.scale.setScalar(E); L.escena.add(g.malla, b);
  const C = [0xe93d9c, 0xff7a1a, 0x17c3b2, 0x8f78ff, 0xfff4e4], n = 90, papel = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.26, 0.15), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }), n), d = new THREE.Object3D(); for (let i = 0; i < n; i++) papel.setColorAt(i, new THREE.Color(C[i % 5])); papel.frustumCulled = false; L.escena.add(papel);
  L.escena.add(U.pisada(0, 0.02, 0, 2.2)); const cam = camara(18.4, [0, 3.9, 27.5], [0, 4.1, 0]), s = (a: number, b: number, x: number): number => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * k * (k * (k * 6 - 15) + 10); };
  w.cuadro = (t) => {
    const giro = -s(0.2, 2.75, t) * Math.PI * 2, pose: Pose = t < 2.6 ? "quieta" : t < 4.2 ? "saludar" : "festejar", antes: Pose = t < 4.2 ? "quieta" : "saludar", k = t < 2.6 ? 1 : t < 4.2 ? (t - 2.6) / 0.34 : (t - 4.2) / 0.26;
    b.rotation.y = giro; g.poner(0, 0, 0.5, 0, giro, E); g.posar(0, pose, t, { antes, k }); g.listo();
    for (let i = 0; i < n; i++) { const e = t - 4.3 - U.azar(i, 7) * 0.7, y = 9.6 - e * (1.7 + U.azar(i, 8) * 1.7); d.position.set((U.azar(i, 1) - 0.5) * 10 + Math.sin(e * 2 + i) * 0.25, e < 0 || y < 0.1 ? -50 : y, -3 + U.azar(i, 3) * 6); d.rotation.set(e * 4 + i, e * 3 + i * 2, i); d.updateMatrix(); papel.setMatrixAt(i, d.matrix); } papel.instanceMatrix.needsUpdate = true;
    renderer.clear(); pinta(L.escena, cam);
  };
  w.cuadro(0);
}

try {
  ({ fila: () => fila("tarde"), noche: () => fila("noche"), vueltas, poses, gente, gano, numeros, video } as Record<string, () => void>)[escena]?.();
  w.listo = true;
} catch (e) { w.fallo = String((e as Error).stack ?? e); }
