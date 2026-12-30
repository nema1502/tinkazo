// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { anotarPorElProveedor } from "./ingreso/por-el-proveedor";
import { claveDeLaSesionPropia } from "./ingreso/sesion-propia";
import { pollarIntentKey } from "./stellar/pollar-config";
import { saveSessionKind, type SessionKind } from "./stellar/session-store";
import { vuelveSola } from "./portada-guardada";

const h = vi.hoisted(() => ({ propio: true }));
vi.mock("./ingreso/tecla", () => ({ ingresoPropioEn: () => h.propio }));

const RED = "testnet";
const marca = (de: string): void => localStorage.setItem(pollarIntentKey(RED), de);
const tipo = (de: SessionKind): void => saveSessionKind(de, RED);
const propia = (vence: number): void =>
  localStorage.setItem(claveDeLaSesionPropia(RED), JSON.stringify({ sesion: "tk1.a.b", vence, sujeto: "a".repeat(64), google: 1, acepto: 1, nombre: "Ana", foto: "", correo: "ana@example.org" }));

beforeEach(() => {
  localStorage.clear();
  h.propio = true;
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
});
afterEach(() => vi.unstubAllEnvs());

it("con el ingreso propio, el Google del proveedor que quedó guardado no vuelve solo: la portada dice Entrar", () => {
  marca("google");
  tipo("google");
  expect(vuelveSola(RED)).toBe(false);
  // La marca vieja, sin decir por dónde, era siempre Google.
  marca("1");
  expect(vuelveSola(RED)).toBe(false);
});

it.each<[string, () => void]>([
  ["la sesión propia", () => (marca("google"), propia(Date.now() + 3_600_000))],
  ["quien siguió por el proveedor", () => (marca("google"), tipo("google"), anotarPorElProveedor(RED))],
  ["quien entró con su correo", () => (marca("email"), tipo("google"))],
  ["la cuenta de prueba", () => (marca("google"), tipo("guest"))],
  ["una billetera", () => (marca("google"), tipo("billetera"))],
  ["Freighter", () => tipo("freighter")],
])("sí vuelve sola %s", (_que, guardar) => {
  guardar();
  expect(vuelveSola(RED)).toBe(true);
});

it("una sesión propia vencida no cuenta, y mirarla no la borra", () => {
  propia(Date.now() - 1);
  expect(vuelveSola(RED)).toBe(false);
  expect(localStorage.getItem(claveDeLaSesionPropia(RED))).not.toBeNull();
});

it("donde el ingreso propio no vale, ese Google se retoma como siempre", () => {
  marca("google");
  tipo("google");
  h.propio = false;
  expect(vuelveSola(RED)).toBe(true);
  h.propio = true;
  vi.stubEnv("VITE_INGRESO_PROPIO", "");
  expect(vuelveSola(RED)).toBe(true);
});

it("sin nada guardado, no vuelve nadie", () => expect(vuelveSola(RED)).toBe(false));
