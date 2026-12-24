import { describe, expect, it } from "vitest";
import { leerAparato } from "./aparato";

const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";

describe("qué aparato y qué navegador", () => {
  it.each([
    ["Chrome en Android", `${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36`, 5, "celular", "Android", "Chrome 143", false, true],
    ["Samsung Internet", `${ANDROID} SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36`, 5, "celular", "Android", "Samsung Internet 29", false, false],
    ["Edge en Android", `${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0`, 5, "celular", "Android", "Edge 143", false, false],
    ["Firefox en Android", "Mozilla/5.0 (Android 14; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0", 5, "celular", "Android", "Firefox 146", false, false],
    ["una tableta Android", `${ANDROID} Chrome/143.0.0.0 Safari/537.36`, 5, "aparato", "Android", "Chrome 143", false, true],
    ["adentro de una red social, en Android", "Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 400.0", 5, "celular", "Android", "Chrome 143", true, false],
    ["Safari en iPhone", `${IPHONE} Version/26.1 Mobile/15E148 Safari/604.1`, 5, "celular", "iPhone", "Safari 26.1", false, true],
    ["Chrome en iPhone", `${IPHONE} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, 5, "celular", "iPhone", "Chrome 143", false, false],
    ["adentro de otra aplicación, en iPhone", `${IPHONE} Mobile/15E148`, 5, "celular", "iPhone", "", true, false],
    ["un iPad se presenta como una Mac", MAC, 5, "aparato", "iPad", "Safari 26.1", false, true],
    ["una Mac", MAC, 0, "compu", "Mac", "Safari 26.1", false, false],
    ["Windows, también con pantalla de toque", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", 10, "compu", "Windows", "Chrome 143", false, false],
    ["un Android que pide la página de escritorio no es una compu", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", 5, "aparato", "Linux", "Chrome 143", false, false],
    ["el de Xiaomi", `${ANDROID} Version/4.0 Chrome/123.0.6312.118 Mobile Safari/537.36 XiaoMi/MiuiBrowser/14.36.0-gn`, 5, "celular", "Android", "Mi Browser 14", false, false],
    ["el de Huawei", `${ANDROID} Chrome/114.0.5735.196 HuaweiBrowser/15.0.4.312 Mobile Safari/537.36`, 5, "celular", "Android", "Huawei Browser 15", false, false],
    ["el de Oppo y Realme", `${ANDROID} Version/4.0 Chrome/115.0.5790.168 Mobile Safari/537.36 HeyTapBrowser/45.10.3.1`, 5, "celular", "Android", "HeyTap Browser 45", false, false],
    ["el de vivo", `${ANDROID} Chrome/123.0.6312.118 Mobile Safari/537.36 VivoBrowser/25.2.0.0`, 5, "celular", "Android", "vivo Browser 25", false, false],
    ["UC Browser", `${ANDROID} Version/4.0 Chrome/123.0.6312.80 UCBrowser/17.6.0.1386 Mobile Safari/537.36`, 5, "celular", "Android", "UC Browser 17", false, false],
    ["uno que no está en la lista dice su propio nombre, no Chrome", `${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36 Phoenix/12.3`, 5, "celular", "Android", "Phoenix 12", false, false],
    ["uno que se agrega en el medio", `${ANDROID} Chrome/143.0.0.0 Mobile DuckDuckGo/5 Safari/537.36`, 5, "celular", "Android", "DuckDuckGo 5", false, false],
    ["uno que se agrega sin versión no se sabe cuál es", `${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36 (Ecosia android@143)`, 5, "celular", "Android", "", false, false],
    ["uno armado sobre el de Android, sin decir cuál es", `${ANDROID} Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36`, 5, "celular", "Android", "", false, false],
    ["uno que en iPhone se presenta casi como Safari", `${IPHONE} Version/26.1 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15`, 5, "celular", "iPhone", "DuckDuckGo 7", false, false],
    ["uno agregado al final, en iPhone", `${IPHONE} Version/26.1 Mobile/15E148 Safari/604.1 Ddg/26.1`, 5, "celular", "iPhone", "Ddg 26", false, false],
    ["algo que no se conoce", "otra cosa", 0, "aparato", "", "", false, false],
  ])("%s", (_que, ua, toques, tipo, nombre, navegador, adentroDeOtraApp, navegadorDeReferencia) => {
    expect(leerAparato(ua, toques)).toMatchObject({ tipo, nombre, navegador, adentroDeOtraApp, navegadorDeReferencia });
  });

  it("con lo que Chrome cuenta aparte, dice el modelo y la versión de verdad", () => {
    expect(leerAparato(`${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36`, 5, { model: "SM-A546E", platformVersion: "14.0.0" }).nombre).toBe("Android 14, SM-A546E");
  });

  it("uno que se presenta igual que Chrome se conoce por las marcas que cuenta aparte", () => {
    const conMarcas = (...marcas: string[]) => leerAparato(`${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36`, 5, { brands: marcas.map((brand) => ({ brand, version: "143" })) });
    expect(conMarcas("Chromium", "Google Chrome", "Not A(Brand")).toMatchObject({ navegador: "Chrome 143", navegadorDeReferencia: true });
    expect(conMarcas("Not A(Brand", "Chromium", "Brave")).toMatchObject({ navegador: "Brave 143", navegadorDeReferencia: false });
    expect(conMarcas("Not A(Brand", "Chromium")).toMatchObject({ navegador: "Chromium 143", navegadorDeReferencia: false });
    expect(conMarcas()).toMatchObject({ navegador: "Chrome 143", navegadorDeReferencia: true });
  });
});
