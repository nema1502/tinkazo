/**
 * Lo que comparten las pruebas de verificar la cuenta: un servicio de mentira que contesta en orden y anota cada pedido, y la
 * persona de siempre. Solo la importan las pruebas.
 */
import { vi } from "vitest";
import { PAGINA_DE_DIDIT } from "./estado";
import type { Pagina } from "./pagina";
import type { Quien } from "./servicio";

export const PORTERO = "https://portero.example.org";
export const SESION = `tk1.${"c".repeat(20)}.${"m".repeat(20)}`;
export const REVISION = "0b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9";
export const ENLACE = `https://${PAGINA_DE_DIDIT}/session/abc123`;
export const LUGARES = { hay: true, abreEl: "2027-01-01" };
export const LISTA = { estado: "lista", dia: "2026-12-24", nombre: "Ana Rojas Poma", corto: "Ana R.", mostrar: null, lugares: LUGARES };
export const NADA = { estado: "nada", lugares: LUGARES };
export const ESPERANDO = { estado: "esperando", enlace: ENLACE, vence: Date.now() + 3_600_000, lugares: LUGARES };
export const PERSONA = `tk:${"a".repeat(64)}`;

export const ana = (o: Partial<Quien> = {}): Quien => ({ persona: PERSONA, red: "mainnet", nombre: "Ana Rojas Poma", token: async () => SESION, ...o });

export interface Pedido {
  metodo: string;
  ruta: string;
  cuerpo: unknown;
  sesion: string | null;
}
type Contesta = readonly [numero: number, cuerpo: unknown] | "sin-red";

export const TEXTO = { es: "Lo que dice el servicio.", en: "What the service says." };
export const VALE = `1766620800000_190.129.1.2_${"a".repeat(64)}`;
interface Alrededor {
  /** Lo que se ve sin la sesión. `falta`: está en línea, pero estas rutas no. */
  sinSesion?: "esta" | "falta" | "sin-red";
  /** El vale que da el sitio. Sin ponerlo, esa función no existe. */
  vale?: string | null;
}

/** Cada ruta contesta lo suyo, en orden. La última respuesta se repite. */
export function servicioDeMentira(rutas: Record<string, Contesta[]>, { sinSesion = "sin-red", vale }: Alrededor = {}): { pedidos: Pedido[]; de: (ruta: string) => Pedido[]; rutas: typeof rutas } {
  const pedidos: Pedido[] = [];
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", PORTERO);
  vi.stubGlobal("fetch", vi.fn(async (u: string, o: RequestInit = {}) => {
    const url = new URL(u), metodo = o.method ?? "GET", cabeceras = new Headers(o.headers), ruta = `${metodo} ${url.pathname.replace("/v1/identidad", "") || "/"}${url.search}`;
    if (url.pathname === "/api/conexion" && vale !== undefined) return new Response(JSON.stringify({ vale }), { status: 200 });
    if (url.origin !== PORTERO) return new Response(new ArrayBuffer(0), { status: 404 });
    if (ruta === "GET /" && !cabeceras.has("Authorization")) {
      if (sinSesion === "sin-red" || (sinSesion === "falta" && o.mode !== "no-cors")) throw new TypeError("Failed to fetch");
      return new Response("{}", { status: sinSesion === "esta" ? 401 : 200 });
    }
    pedidos.push({ metodo, ruta, cuerpo: typeof o.body === "string" ? JSON.parse(o.body) : null, sesion: cabeceras.get("Authorization") });
    const cola = rutas[ruta] ?? [[404, { motivo: "no-existe" }]], r = (cola.length > 1 ? cola.shift() : cola[0]) as Contesta;
    if (r === "sin-red") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(r[1]), { status: r[0] });
  }));
  return { pedidos, de: (ruta) => pedidos.filter((p) => p.ruta === ruta), rutas };
}

export function paginaDeMentira(o: Partial<Pagina> = {}): Pagina {
  return { sesion: () => ({ address: PERSONA, label: "Tinkazo", name: "Ana Rojas Poma" }), retomando: () => false, red: "mainnet", guardar: vi.fn(), entrar: vi.fn(), cambiarDeCuenta: vi.fn((alSalir: () => void) => alSalir()), elegirJuego: vi.fn(), ...o };
}

/** Las preguntas del navegador que jsdom no contesta. `reducido`: con las animaciones apagadas. */
export function navegadorDeMentira({ reducido = true, compu = false } = {}): void {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce") ? reducido : q.includes("hover") ? compu : false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  Object.defineProperty(navigator, "maxTouchPoints", { value: compu ? 0 : 5, configurable: true });
}

export const uno = <T extends HTMLElement = HTMLElement>(q: string): T | null => document.querySelector<T>(q);
export const pantalla = (): string | undefined => uno(".cf")?.dataset.pantalla;
export const tecla = (): HTMLButtonElement | null => uno<HTMLButtonElement>(".cf .dlg-pie .cf-tecla");
export const botonQueDice = (texto: string): HTMLButtonElement | null => [...document.querySelectorAll("button")].find((b) => b.textContent === texto) ?? null;

/** Guarda la sesión propia de Ana en el navegador de mentira. */
export function conLaSesionDeAna(): void {
  localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify({ sesion: SESION, vence: Date.now() + 10 * 24 * 3_600_000, sujeto: "a".repeat(64), google: Date.now(), acepto: Date.now(), nombre: "Ana Rojas Poma", foto: "", correo: "ana@example.org" }));
}
