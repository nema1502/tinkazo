import { describe, expect, it } from "vitest";
import { atiendePrueba, esCorridaLocal } from "./guarda.mjs";

const LOCAL = { RED: "testnet", LLAVE_PRUEBA: "1", GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid" };
const pedido = (url, cabeceras = {}) => new Request(url, { method: "POST", headers: cabeceras });

describe("las rutas de prueba del portero local", () => {
  it("atienden a un programa de esta máquina con la configuración de la corrida local", () => {
    expect(atiendePrueba(pedido("http://127.0.0.1:9711/__prueba/token"), LOCAL)).toEqual({ ok: true });
    expect(atiendePrueba(pedido("http://localhost:9711/__prueba/salidas"), LOCAL)).toEqual({ ok: true });
    expect(atiendePrueba(pedido("http://127.0.0.1:9711/__prueba/token", { "CF-Connecting-IP": "127.0.0.1" }), LOCAL)).toEqual({ ok: true });
    expect(atiendePrueba(pedido("http://127.0.0.1:9711/__prueba/token", { "CF-Connecting-IP": "::1" }), LOCAL)).toEqual({ ok: true });
  });

  it.each([
    ["otro anfitrión", "https://p.tinkazo.app/__prueba/token", {}, LOCAL, "anfitrion"],
    ["el portero publicado de la red principal", "https://pm.tinkazo.app/__prueba/token", {}, LOCAL, "anfitrion"],
    ["una dirección de quien pide que no es de esta máquina", "http://127.0.0.1:9711/__prueba/token", { "CF-Connecting-IP": "203.0.113.7" }, LOCAL, "direccion"],
    ["sin LLAVE_PRUEBA", "http://127.0.0.1:9711/__prueba/token", {}, { ...LOCAL, LLAVE_PRUEBA: undefined }, "configuracion"],
    ["en la red principal", "http://127.0.0.1:9711/__prueba/token", {}, { ...LOCAL, RED: "mainnet" }, "configuracion"],
    ["con la audiencia de Google de verdad", "http://127.0.0.1:9711/__prueba/token", {}, { ...LOCAL, GOOGLE_CLIENT_ID: "598437741222-algo.apps.googleusercontent.com" }, "configuracion"],
    ["un pedido con Origin (una página)", "http://127.0.0.1:9711/__prueba/token", { Origin: "http://localhost:4173" }, LOCAL, "navegador"],
    ["un pedido con Sec-Fetch-Site (cualquier navegador)", "http://127.0.0.1:9711/__prueba/token", { "Sec-Fetch-Site": "same-origin" }, LOCAL, "navegador"],
    ["otra ruta", "http://127.0.0.1:9711/v1/llave/desafio", {}, LOCAL, "ruta"],
  ])("no atienden: %s", (_, url, cabeceras, env, motivo) => {
    expect(atiendePrueba(pedido(url, cabeceras), env)).toEqual({ ok: false, motivo });
  });

  it("la corrida local se reconoce solo con sus tres marcas", () => {
    expect(esCorridaLocal(LOCAL)).toBe(true);
    expect(esCorridaLocal({ ...LOCAL, LLAVE_PRUEBA: "0" })).toBe(false);
    expect(esCorridaLocal({ ...LOCAL, GOOGLE_CLIENT_ID: "" })).toBe(false);
    expect(esCorridaLocal({ ...LOCAL, RED: "mainnet" })).toBe(false);
    expect(esCorridaLocal(undefined)).toBe(false);
  });

  it.each([
    ["sin RED", undefined],
    ["con RED vacía", ""],
    ["con RED mal escrita", "Testnet"],
    ["con RED de otra red", "futurenet"],
    ["con RED que no es texto", 1],
  ])("falla cerrado: %s no es una corrida local, aunque traiga las otras marcas", (_, red) => {
    const env = { ...LOCAL, RED: red };
    if (red === undefined) delete env.RED;
    expect(esCorridaLocal(env)).toBe(false);
    expect(atiendePrueba(pedido("http://127.0.0.1:9711/__prueba/token"), env)).toEqual({ ok: false, motivo: "configuracion" });
  });
});
