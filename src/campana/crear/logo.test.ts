import { afterEach, describe, expect, it, vi } from "vitest";
import { achicarLogo, base64DeBytes, blobDeLogo, logoConPlaca, logoEsClaro, MAXIMO_DEL_LOGO, medidasDeVectorial, traePlaca, type DepsDelLogo } from "./logo";

interface Dibujo {
  ancho: number;
  alto: number;
  tipo: string;
  calidad: number;
  blanco: boolean;
}

/** Dependencias falsas: el peso de lo que se dibuja crece con la superficie y con la calidad. */
function depsFalsas(
  medidas: { ancho: number; alto: number },
  o: { sinWebp?: boolean; pesoPorPixel?: number } = {},
): { deps: DepsDelLogo<string>; dibujos: Dibujo[] } {
  const dibujos: Dibujo[] = [];
  const deps: DepsDelLogo<string> = {
    abrir: async () => ({ imagen: "imagen", ...medidas }),
    dibujar: async (_imagen, ancho, alto, tipo, calidad, blanco) => {
      dibujos.push({ ancho, alto, tipo, calidad, blanco });
      const escrito = o.sinWebp && tipo === "image/webp" ? "image/png" : tipo;
      const peso = Math.round(ancho * alto * (o.pesoPorPixel ?? 0.4) * (escrito === "image/png" ? 1.5 : calidad));
      return new Blob([new Uint8Array(peso)], { type: escrito });
    },
    bytes: async (blob) => new Uint8Array(await blob.arrayBuffer()),
  };
  return { deps, dibujos };
}

const archivo = (tipo = "image/png", bytes = 1000): Blob => new Blob([new Uint8Array(bytes)], { type: tipo });

describe("achicarLogo", () => {
  it("una imagen de 4000 por 3000 sale de 40 KB o menos en webp", async () => {
    const { deps } = depsFalsas({ ancho: 4000, alto: 3000 });
    const logo = await achicarLogo(archivo(), deps);
    expect(logo?.tipo).toBe("image/webp");
    expect(atob(logo?.datos ?? "").length).toBeLessThanOrEqual(MAXIMO_DEL_LOGO);
  });

  it("un navegador que no escribe webp la deja en png", async () => {
    const { deps } = depsFalsas({ ancho: 300, alto: 300 }, { sinWebp: true, pesoPorPixel: 0.1 });
    const logo = await achicarLogo(archivo(), deps);
    expect(logo?.tipo).toBe("image/png");
  });

  it("si ninguna medida entra devuelve null", async () => {
    const { deps } = depsFalsas({ ancho: 4000, alto: 3000 }, { pesoPorPixel: 20 });
    expect(await achicarLogo(archivo(), deps)).toBeNull();
  });

  it("una imagen de 80 por 80 no se agranda", async () => {
    const { deps, dibujos } = depsFalsas({ ancho: 80, alto: 80 });
    await achicarLogo(archivo(), deps);
    expect(dibujos[0]).toMatchObject({ ancho: 80, alto: 80 });
  });

  it("mantiene la proporción al achicar", async () => {
    const { deps, dibujos } = depsFalsas({ ancho: 2000, alto: 1000 });
    await achicarLogo(archivo(), deps);
    expect(dibujos[0]).toMatchObject({ ancho: 512, alto: 256 });
  });

  it("un archivo de más de 15 MB no se abre", async () => {
    const { deps, dibujos } = depsFalsas({ ancho: 100, alto: 100 });
    const enorme = { size: 16 * 1024 * 1024, type: "image/png" } as Blob;
    expect(await achicarLogo(enorme, deps)).toBeNull();
    expect(dibujos).toHaveLength(0);
  });

  it("una imagen que no se abre o no tiene medidas devuelve null", async () => {
    const { deps } = depsFalsas({ ancho: 0, alto: 0 });
    expect(await achicarLogo(archivo(), deps)).toBeNull();
    expect(await achicarLogo(archivo(), { ...deps, abrir: async () => null })).toBeNull();
  });

  it("un vectorial de 48 por 48 sale a 512", async () => {
    const { deps, dibujos } = depsFalsas({ ancho: 48, alto: 48 }, { pesoPorPixel: 0.01 });
    await achicarLogo(archivo("image/svg+xml"), deps);
    expect(dibujos[0]).toMatchObject({ ancho: 512, alto: 512 });
  });

  it("con fondo blanco se dibuja sobre blanco, sin transparencia", async () => {
    const { deps, dibujos } = depsFalsas({ ancho: 100, alto: 100 });
    await achicarLogo(archivo(), deps, { blanco: true });
    expect(dibujos.every((d) => d.blanco)).toBe(true);
    const sin = depsFalsas({ ancho: 100, alto: 100 });
    await achicarLogo(archivo(), sin.deps);
    expect(sin.dibujos.every((d) => !d.blanco)).toBe(true);
  });
});

describe("traePlaca", () => {
  /** Un logo de 20 x 10 donde cada píxel lo dice `como`. */
  const logo = (como: (x: number, y: number) => readonly number[]): Parameters<typeof traePlaca>[0] => ({
    width: 20, height: 10, data: Uint8ClampedArray.from(Array.from({ length: 200 }, (_, i) => [...como(i % 20, Math.floor(i / 20))]).flat()),
  });
  const punta = (x: number, y: number): boolean => (x < 2 || x > 17) && (y < 2 || y > 7), NOCHE = [24, 16, 39, 255], NADA = [0, 0, 0, 0], CLARO = [255, 255, 255, 255];

  it("la reconoce por sus puntas transparentes y su borde de noche, y a ninguna otra", () => {
    expect(traePlaca(logo((x, y) => (punta(x, y) ? NADA : y === 5 && x > 4 && x < 15 ? CLARO : NOCHE)))).toBe(true);
    // Claro y suelto, sobre blanco, todo oscuro con las puntas llenas, y uno oscuro sobre transparente.
    for (const como of [
      (x: number, y: number) => (y === 5 && x > 4 && x < 15 ? CLARO : NADA),
      () => CLARO,
      () => NOCHE,
      (x: number, y: number) => (y === 5 && x > 4 && x < 15 ? NOCHE : NADA),
    ]) expect(traePlaca(logo(como))).toBe(false);
  });
});

describe("logoConPlaca", () => {
  afterEach(() => void vi.unstubAllGlobals());

  /** Un navegador con un logo de esas medidas: su placa de noche con las puntas redondas o, `lleno`, un rectángulo entero. Lo achica como uno de verdad: cada píxel es el promedio de los que junta. */
  function navegadorCon(W: number, H: number, lleno = false): void {
    const r = Math.round((Math.min(W, H) / 1.28) * 0.18);
    const pinta = (x: number, y: number): number => {
      const dx = Math.max(r - x - 0.5, x + 0.5 - (W - r), 0), dy = Math.max(r - y - 0.5, y + 0.5 - (H - r), 0);
      return lleno || dx * dx + dy * dy <= r * r ? 255 : 0;
    };
    vi.stubGlobal("Image", class { src = ""; naturalWidth = W; naturalHeight = H; decode = async (): Promise<void> => undefined; });
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ({
      drawImage: () => undefined,
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          let suma = 0, cuantos = 0;
          for (let j = Math.floor((y * H) / h); j < Math.ceil(((y + 1) * H) / h); j++) for (let i = Math.floor((x * W) / w); i < Math.ceil(((x + 1) * W) / w); i++, cuantos++) suma += pinta(i, j);
          data.set([23, 17, 38, Math.round(suma / cuantos)], (y * w + x) * 4);
        }
        return { data, width: w, height: h };
      },
    }) }) });
  }

  it("la nota también en un logo muy ancho: leído en chico, su punta redonda no llegaba a un píxel y volvía a ofrecerle el fondo blanco", async () => {
    for (const [W, H] of [[540, 73], [512, 104], [330, 330], [96, 570]] as const) {
      navegadorCon(W, H);
      expect(await logoConPlaca({ tipo: "image/png", datos: "" }), `${W}x${H}`).toBe(true);
      navegadorCon(W, H, true);
      expect(await logoConPlaca({ tipo: "image/png", datos: "" }), `${W}x${H}, sin placa`).toBe(false);
    }
  });
});

describe("logoEsClaro", () => {
  afterEach(() => void vi.unstubAllGlobals());

  /** Un navegador que lee un logo de 64 por 64 pintado así. */
  const leer = (pinta: (x: number, y: number) => readonly number[]): Promise<boolean> => {
    vi.stubGlobal("Image", class { src = ""; naturalWidth = 64; naturalHeight = 64; decode = async (): Promise<void> => undefined; });
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ({
      drawImage: () => undefined,
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(pinta(x, y), (y * w + x) * 4);
        return { data, width: w, height: h };
      },
    }) }) });
    return logoEsClaro({ tipo: "image/png", datos: "" });
  };
  const BLANCO = [255, 255, 255, 255], NARANJA = [240, 140, 40, 255], NEGRO = [20, 20, 20, 255], NADA = [0, 0, 0, 0];
  const redonda = (x: number, y: number, r: number): boolean => Math.hypot(Math.max(r - x - 0.5, x + 0.5 - 64 + r, 0), Math.max(r - y - 0.5, y + 0.5 - 64 + r, 0)) <= r;
  const letra = (x: number, y: number): boolean => y > 26 && y < 38 && x > 16 && x < 48;

  it("unas letras blancas sobre transparente lo son, y unas negras no", async () => {
    expect(await leer((x, y) => (letra(x, y) ? BLANCO : NADA))).toBe(true);
    expect(await leer((x, y) => (letra(x, y) ? NEGRO : NADA))).toBe(false);
  });

  it("uno con su propia placa blanca, redonda o en círculo, no: adentro de otra placa quedaba una caja oscura que nadie eligió", async () => {
    for (const r of [20, 32]) expect(await leer((x, y) => (!redonda(x, y, r) ? NADA : letra(x, y) ? NARANJA : BLANCO)), String(r)).toBe(false);
  });

  it("una placa blanca con las letras caladas sí: sobre blanco no se leería", async () => {
    for (const r of [0, 20, 32]) expect(await leer((x, y) => (!redonda(x, y, r) || letra(x, y) ? NADA : BLANCO)), String(r)).toBe(true);
  });
});

describe("medidasDeVectorial", () => {
  it("saca la proporción del viewBox cuando no tiene medidas propias", () => {
    expect(medidasDeVectorial('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"></svg>')).toEqual({ ancho: 120, alto: 60 });
  });

  it("usa su ancho y su alto si no hay viewBox", () => {
    expect(medidasDeVectorial('<svg width="48" height="24"></svg>')).toEqual({ ancho: 48, alto: 24 });
  });

  it("sin ninguna de las dos da null", () => {
    expect(medidasDeVectorial("<svg></svg>")).toBeNull();
  });
});

describe("base64DeBytes", () => {
  it("escribe los bytes conocidos como los escribe btoa", () => {
    expect(base64DeBytes(new Uint8Array([72, 111, 108, 97]))).toBe(btoa("Hola"));
  });

  it("escribe más de un tramo de bytes igual que btoa", () => {
    const bytes = new Uint8Array(100_000).map((_, i) => i % 251);
    expect(base64DeBytes(bytes)).toBe(btoa(String.fromCharCode(...bytes.subarray(0, 0x8000)) + String.fromCharCode(...bytes.subarray(0x8000))));
  });

  it("un logo guardado con datos rotos no tira: da null", () => {
    expect(blobDeLogo({ tipo: "image/png", datos: "esto no es base64 %%%" })).toBeNull();
  });

  it("el logo guardado vuelve a ser un blob con los mismos bytes", async () => {
    const blob = blobDeLogo({ tipo: "image/png", datos: btoa("Hola") });
    expect(blob?.type).toBe("image/png");
    expect(await blob?.text()).toBe("Hola");
  });
});
