import { describe, expect, it } from "vitest";
import { cuentaDePrueba } from "../../../src/campana/cuentas-de-prueba";
import { problemasDelPrecioConLosServicios, YA_ESTA } from "../../../src/stellar/empresa-config";
import { leerPrecios } from "./config";

/**
 * La página de precios nueva con los eventos que se compran juntos (`VITE_PLANES`) pide que `PRECIOS` del portero traiga el producto
 * `mes`. Un producto que el portero no conoce rechaza la lista entera y lo deja sin vender nada: por eso esa página no sale en
 * producción hasta que el portero acepte la misma lista que se le pide. Los números son de prueba.
 */
const PRECIOS = "sorteo:0.70:1:365,mes:6.20:25:30", PLAN_EMPRESA = "21.50:12:30";
const SITIO = {
  VERCEL_ENV: "production", VITE_SITIO_NUEVO: "1", VITE_GRATIS_MES: "1", VITE_PRECIO_EMPRESA: "1", VITE_EVENTO_EMPRESA_PRECIO: "8.25", VITE_EVENTO_EMPRESA_PERSONAS: "180",
  VITE_COSTO_PREMIO: "1.10", VITE_PREMIO_COSTO: "1.10", VITE_PREMIO_MINIMO: "3", VITE_RETIRO_COSTO: "0.30", VITE_RETIRO_CUENTA: cuentaDePrueba(1), VITE_PLANES: "1", VITE_PRECIOS: PRECIOS, VITE_PLAN_EMPRESA: PLAN_EMPRESA,
};
const COMUN = { COSTO_PREMIO: "1.10", COSTO_RETIRO: "0.30", PLANES: "1", PLAN_EMPRESA };
const SALA = { ...COMUN, PRECIO_EMPRESA: "1", EVENTO_EMPRESA_PRECIO: "8.25", EVENTO_EMPRESA_PERSONAS: "180", PREMIO_MINIMO: "3" };

describe("la lista de precios que la página nueva le pide al portero", () => {
  it("cumplir el freno nunca deja al portero sin vender: la página sale solo si el portero acepta esa lista", () => {
    const sinElMes = (ya: typeof YA_ESTA): string[] => problemasDelPrecioConLosServicios(SITIO, { ...COMUN, PRECIOS: "sorteo:0.70:1:365" }, SALA, ya);
    // El freno pide justo esta lista.
    const hecho = { losServiciosCobranAsi: true, losPlanesSeVenden: true, losTextosDicenLoMismo: true };
    expect(problemasDelPrecioConLosServicios(SITIO, { ...COMUN, PRECIOS }, SALA, hecho)).toEqual([]);
    expect(sinElMes(hecho).join()).toContain("PRECIOS");
    // Y hoy, con lo que hay hecho de verdad, sale solo si el portero la lee entera.
    const frena = problemasDelPrecioConLosServicios(SITIO, { ...COMUN, PRECIOS }, SALA, { ...hecho, losPlanesSeVenden: YA_ESTA.losPlanesSeVenden }).length > 0;
    expect(frena || leerPrecios(PRECIOS)?.length === 2).toBe(true);
  });
});
