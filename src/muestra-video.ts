import jsQR from "jsqr";
import type { Game } from "./state";
import { armarVideo, caminoDelVideo, MEDIDAS_DEL_VIDEO, type Forma, type SorteoDelVideo, type VideoArmado } from "./video";
import type { Lang } from "./idioma";
import { sonoridad } from "./video/sonoridad";

/**
 * La página de muestra del video del sorteo (`muestras/video.html`, #31). Solo para desarrollo: el build del sitio no la incluye. Arma
 * el video de un sorteo de mentira, con su avance y la manera de dejarlo, y mide lo que salió leyendo el archivo de vuelta.
 */

const q = new URLSearchParams(location.search);
const lista = (clave: string): string[] => (q.get(clave) ?? "").split(",").map((x) => x.trim()).filter(Boolean);

const NOMBRES = [
  "Ana Lucía Quispe Rojas", "Beto Mamani", "Carla Flores", "Diego Armando Rojas Cruz", "Elena Choque", "Franco Vargas Llosa", "Gabriela Villca Soto", "Hugo Céspedes", "Ivana Salazar", "Jorge Vilca",
  "Karen Gutiérrez", "Lucas Huanca", "María Fernanda Gutiérrez Villarroel", "Nico Paredes", "Olga Supay", "Pedro Lara", "Renata Ortiz", "Sergio Blanco", "Tania Álvarez", "Ulises Ramos",
];
const PREMIOS: Readonly<Record<Lang, readonly string[]>> = { es: ["50 USDC", "Termo", "Polera", "Gorra", "Audífonos", "Libro", "Mochila", "Taza"], en: ["50 USDC", "Water bottle", "T-shirt", "Cap", "Headphones", "Book", "Backpack", "Mug"] };

// Un navegador al que le falta algo, para mirar los otros caminos: `sin=AudioEncoder` graba en vivo.
for (const falta of lista("sin")) Object.defineProperty(globalThis, falta, { value: undefined, configurable: true });

/** Una ronda de mentira que sale de un número: el mismo número da el mismo video. */
const rondaDe = (semilla: number) => ({ round: 20_000_000 + semilla, signature: "", randomness: Array.from({ length: 8 }, (_, i) => (Math.imul(semilla + i * 977 + 1, 0x9e3779b1) >>> 0).toString(16).padStart(8, "0")).join("") });

function sorteo(): SorteoDelVideo {
  const idioma: Lang = q.get("lang") === "en" ? "en" : "es", gente = Math.max(2, Number(q.get("gente") ?? 12)), ganan = Math.min(gente, Math.max(1, Number(q.get("ganan") ?? 1)));
  // Los de `nombres` van primero, y los de siempre completan la lista.
  const pedidos = lista("nombres").slice(0, gente), participantes = Array.from({ length: gente }, (_, i) => pedidos[i] ?? (NOMBRES[i % NOMBRES.length] ?? "") + (i < NOMBRES.length ? "" : ` ${Math.floor(i / NOMBRES.length) + 1}`));
  const semilla = Number(q.get("semilla") ?? 7), premios = q.has("premios") ? lista("premios") : PREMIOS[idioma];
  const ganaron = Array.from({ length: ganan }, (_, i) => ({ persona: (semilla * 5 + i * 3) % gente, premio: premios[i % Math.max(1, premios.length)] ?? "" }));
  // Con un paso que divide a la lista se repetiría gente: a quien ya está lo reemplaza el que sigue.
  const van = new Set<number>();
  for (const g of ganaron) {
    while (van.has(g.persona)) g.persona = (g.persona + 1) % gente;
    van.add(g.persona);
  }
  const nombre = q.get("nombre");
  if (nombre && ganaron[0]) participantes[ganaron[0].persona] = nombre;
  return {
    idioma, participantes, ganaron, juego: (q.get("juego") ?? "race") as Game, ronda: rondaDe(semilla), oficial: q.get("prueba") !== "1",
    evento: q.get("evento") ?? (idioma === "en" ? "Year-end party" : "Fiesta de fin de año"), enlace: q.get("enlace") ?? "https://tinkazo.app/c/7hKq2Xw9",
  };
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const video = $<HTMLVideoElement>("video"), dice = $("dice"), dejar = $<HTMLButtonElement>("dejar");

/** Lleva el video a un segundo y devuelve su lienzo. Espera a que ese cuadro esté de verdad. */
async function enElSegundo(s: number): Promise<HTMLCanvasElement> {
  const llego = new Promise((ok) => video.addEventListener("seeked", ok, { once: true }));
  video.currentTime = s;
  await llego;
  const lienzo = document.createElement("canvas");
  lienzo.width = video.videoWidth;
  lienzo.height = video.videoHeight;
  lienzo.getContext("2d")?.drawImage(video, 0, 0);
  return lienzo;
}

/** Los cuadros pedidos, uno al lado del otro. */
async function hoja(cuantos: number, columnas: number, ancho: number): Promise<string> {
  const chicos: HTMLCanvasElement[] = [];
  for (let i = 0; i < cuantos; i++) chicos.push(await enElSegundo(((i + 0.5) / cuantos) * video.duration));
  const alto = Math.round((ancho * video.videoHeight) / video.videoWidth), todo = document.createElement("canvas"), filas = Math.ceil(cuantos / columnas);
  todo.width = columnas * (ancho + 8) + 8;
  todo.height = filas * (alto + 8) + 8;
  const c = todo.getContext("2d");
  if (!c) return "";
  c.fillStyle = "#555";
  c.fillRect(0, 0, todo.width, todo.height);
  c.imageSmoothingQuality = "high";
  chicos.forEach((x, i) => c.drawImage(x, 8 + (i % columnas) * (ancho + 8), 8 + Math.floor(i / columnas) * (alto + 8), ancho, alto));
  return todo.toDataURL("image/png");
}

/** Lo que dice el QR de un cuadro, leído a la mitad de su tamaño y muy comprimido, como llega por un chat y lo ve otro teléfono. */
async function leerQr(s: number): Promise<string | null> {
  const lleno = await enElSegundo(s), lienzo = document.createElement("canvas");
  lienzo.width = Math.round(lleno.width * 0.5);
  lienzo.height = Math.round(lleno.height * 0.5);
  const c = lienzo.getContext("2d");
  if (!c) return null;
  c.imageSmoothingQuality = "high";
  c.drawImage(lleno, 0, 0, lienzo.width, lienzo.height);
  const chico = new Image();
  chico.src = lienzo.toDataURL("image/jpeg", 0.25);
  await chico.decode();
  c.drawImage(chico, 0, 0);
  const d = c.getImageData(0, 0, lienzo.width, lienzo.height);
  return jsQR(d.data, d.width, d.height)?.data ?? null;
}

/** Cuándo pega el golpe en el sonido del archivo ya armado, y qué tan callado está justo antes. */
async function sonido(archivo: Blob, golpe: number): Promise<{ segundos: number; golpe: number; antes: number; pico: number; lufs: number } | null> {
  const ctx = new OfflineAudioContext(2, 48_000, 48_000), audio = await ctx.decodeAudioData(await archivo.arrayBuffer()).catch(() => null);
  if (!audio) return null;
  const datos = audio.getChannelData(0), f = audio.sampleRate, fuerza = (desde: number, ms: number): number => {
    let suma = 0;
    const a = Math.round(desde * f), n = Math.round((ms / 1000) * f);
    for (let i = a; i < a + n; i++) suma += (datos[i] ?? 0) ** 2;
    return Math.sqrt(suma / n);
  };
  let pico = 0, llega = -1;
  for (const x of datos) pico = Math.max(pico, Math.abs(x));
  // El golpe empieza donde la onda pasa, por primera vez después del silencio, un cuarto de lo que llega a medir.
  let tope = 0;
  for (let i = Math.round((golpe - 0.05) * f); i < (golpe + 0.2) * f; i++) tope = Math.max(tope, Math.abs(datos[i] ?? 0));
  for (let i = Math.round((golpe - 0.15) * f); i < (golpe + 0.2) * f && llega < 0; i++) if (Math.abs(datos[i] ?? 0) > tope * 0.25) llega = i / f;
  return { segundos: audio.duration, golpe: llega, antes: fuerza(golpe - 0.15, 100) / (fuerza(golpe, 200) || 1), pico, lufs: sonoridad([datos, audio.getChannelData(audio.numberOfChannels - 1)], f) };
}

let quien: AbortController | null = null, ultimo: VideoArmado | null = null;
async function armar(o: { huellas?: boolean } = {}): Promise<Record<string, unknown>> {
  quien = new AbortController();
  dejar.disabled = false;
  const s = sorteo(), huellas: string[] = [], medio = q.get("medio");
  try {
    let copia: CanvasRenderingContext2D | null = null;
    // Lo más que la página estuvo sin poder responder, y cuánto llevó preparar todo antes del primer cuadro.
    let trabada = 0, donde = 0, va = 0, abrir = 0;
    const cero = performance.now(), mira = new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.duration > trabada) [trabada, donde] = [e.duration, va]; });
    mira.observe({ type: "longtask" });
    ultimo = await armarVideo(s, {
      forma: (q.get("forma") ?? "vertical") as Forma, senal: quien.signal, juego: medio === "siempre" || medio === "nunca" ? medio : "si puede",
      alAvanzar: (k) => {
        $<HTMLProgressElement>("avance").value = k;
        dice.textContent = `${Math.round(k * 100)} %`;
        va = k;
        if (k > 0.12) abrir ||= performance.now() - cero;
      },
      alDibujar: o.huellas ? async (lienzo) => {
        // Se mira una copia: si se lee mucho un lienzo, el navegador deja de pintarlo con la placa de video, en cualquier momento.
        copia ??= Object.assign(document.createElement("canvas"), { width: lienzo.width, height: lienzo.height }).getContext("2d", { willReadFrequently: true });
        if (!copia) return;
        copia.drawImage(lienzo, 0, 0);
        const d = copia.getImageData(0, 0, lienzo.width, lienzo.height).data;
        const h = new Uint8Array(await crypto.subtle.digest("SHA-256", d));
        huellas.push([...h.slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join(""));
      } : undefined,
    });
    video.src = URL.createObjectURL(ultimo.archivo);
    await new Promise((ok, mal) => {
      video.addEventListener("loadeddata", ok, { once: true });
      video.addEventListener("error", () => mal(new Error("el navegador no abre el archivo")), { once: true });
    });
    mira.disconnect();
    const { archivo, ...resto } = ultimo;
    dice.textContent = `${(archivo.size / 1e6).toFixed(2)} MB en ${(ultimo.tardo / 1000).toFixed(1)} s`;
    return { ...resto, trabada, donde, abrir, bytes: archivo.size, tipo: archivo.type, dura: video.duration, ancho: video.videoWidth, alto: video.videoHeight, enlace: s.enlace, huellas };
  } finally {
    dejar.disabled = true;
  }
}

async function enTexto(): Promise<string> {
  const lector = new FileReader();
  return new Promise((ok) => {
    lector.onload = () => ok(String(lector.result).split(",")[1] ?? "");
    lector.readAsDataURL(ultimo?.archivo ?? new Blob());
  });
}

$("armar").addEventListener("click", () => void armar().catch((e: unknown) => { dice.textContent = String(e); }));
dejar.addEventListener("click", () => quien?.abort());
Object.assign(window, {
  muestraVideo: {
    armar, hoja, leerQr, enTexto, sonido: (golpe: number) => (ultimo ? sonido(ultimo.archivo, golpe) : null), camino: () => caminoDelVideo(MEDIDAS_DEL_VIDEO.vertical),
    cuadro: async (s: number) => (await enElSegundo(s)).toDataURL("image/png"), dejar: () => quien?.abort(), cuartos: () => document.querySelectorAll("iframe").length,
  },
});
