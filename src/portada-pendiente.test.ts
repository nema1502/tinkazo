import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { expect, it } from "vitest";
import { LO_QUE_ATIENDE_AL_ABRIR } from "./portada-carga";

/**
 * La portada se ve sin la herramienta, y la baja sola si hay algo guardado que ella atiende al abrir (`LO_QUE_ATIENDE_AL_ABRIR`). Acá se
 * leen las claves del almacén que nombra el arranque de `main.ts`: lo que importa y lo que baja él mismo, la cuenta y las campañas. Una
 * clave nueva que no está allá ni acá hace fallar la prueba. Si algo guardado tiene que verse al volver a la portada, va allá. Si no, va
 * acá, con su porqué.
 */
const NO_HACE_FALTA: Readonly<Record<string, readonly RegExp[]>> = {
  "la portada también baja la herramienta con una sesión guardada, y esto solo cuenta con una": [
    /^tinkazo\.(session\.kind|guest\.secret|billetera|pollar|ingreso|entro-con-correo|terminos|recarga|venta|carga|cl|pago-|llave|logo|nombres|personaje|confirmado|history|volvio|comision|eventos|equipo\.llaves|premio-)/,
    /^tinkazo\.(cupon\.paso|oficial\.confirmado|sorteo\.camino-de-siempre\.|evento-de-ahora\.|eventos-por-llevar\.|entrar\.de-la-tecla|aviso-plata-cerrado|campana\.pagos|packs\.piloto|packs\.compra|packs\.cuenta|packs\.envio|pagar)$/,
  ],
  "es lo que se estaba armando, y se repone cuando se abre la herramienta": [
    /^tinkazo\.(borrador|premios|premios-por-sellar|como-salen|en-un-juego|juego-por-premio|lugares-por-ver\.|marca\.v1|amigoEnviados|ya-ganaron|comas-no|modo|traer|stand-cuadro|stand-terminado|equipos\.etiquetas|equipos\.palabra|espectadores|evento|mundo\.noche)$/,
  ],
  "es a quién ya se le avisó su turno, y se lee con ese orden a la vista": [/^tinkazo\.turnosAvisados$/],
  "es cómo se ve o se oye la herramienta": [
    /^tinkazo\.(lang|pace|muted|musica|musica-modo|vibrar|grande|grande-practica|compartir|ficha|mundo|vitrina|sin3d|mov\.vistas|espera|video|video\.juegos)$/,
  ],
  "es de la red, del conteo o de los avisos de error, y no se muestra al abrir": [
    /^tinkazo\.(red|red\.registro|grifo|cortos|contados|entrando|origen|nocontar|feedback|errores|saltos)$/,
  ],
  "acompaña a otra clave de la campaña o de la noche, que sí se mira": [
    /^tinkazo\.campana\.(borradas|borrador\.cuenta|cambiadas|eventos|intentos|invitada)?$/,
    /^tinkazo\.juntos\.(marca|por-nombre|soy)$/,
  ],
  "solo cuenta con una lista puesta, y con la herramienta abierta": [/^tinkazo\.falta-una-parte$/],
  "acompaña a la marca del stand, que sí se mira": [/^tinkazo\.stand-de-guia$/],
  "es qué lugares ya se vieron ganar acá, y se lee con ese sorteo a la vista: en el en vivo, en su evento o en su fila de Mis sorteos": [/^tinkazo\.vistos$/],
  "es de la carga: dice que esta pestaña ya volvió a cargarse sola, y no hay nada que mostrar": [/^tinkazo\.se-curo$/],
  "acompaña a una fila de Mis sorteos: dice que en este aparato ya se pidió quién ganó": [/^tinkazo\.se-quien-gano\.$/],
  "también acompaña a una fila de Mis sorteos: qué shows ya se vieron en este aparato": [/^tinkazo\.shows-vistos$/],
  "es el principio con que se arman otras, o con que se arma lo que firma la llave al entrar": [/^tinkazo\.$/, /^tinkazo\.entrar\.v1$/],
  "es la marca del piloto de entrar con la huella, que la portada mira sola": [/^tinkazo\.huella\.piloto$/],
};

const raiz = resolve(import.meta.dirname, "..");
const vistos = new Map<string, string>();
function archivo(de: string, a: string): string | null {
  const base = join(dirname(de), a);
  return [base, `${base}.ts`, join(base, "index.ts")].find((f) => f.endsWith(".ts") && existsSync(f)) ?? null;
}
function seguir(f: string | null): void {
  if (!f || vistos.has(f)) return;
  const codigo = readFileSync(f, "utf8");
  vistos.set(f, codigo);
  for (const m of codigo.matchAll(/^(?:import|export)\s(?!type\b)[^;]*?from\s+"(\.[^"]+)"|^import\s+"(\.[^"]+)"/gm)) seguir(archivo(f, (m[1] ?? m[2])!));
}

it("la portada se entera de todo lo guardado que main.ts atiende al abrir", () => {
  const arranques = ["src/main.ts", "src/ui/wallet-ui.ts", "src/ui/campana-arranque.ts"].map((f) => join(raiz, f));
  for (const f of arranques) {
    seguir(f);
    for (const m of vistos.get(f)!.matchAll(/import\("(\.[^"]+)"\)/g)) seguir(archivo(f, m[1]!));
  }
  expect(vistos.size).toBeGreaterThan(500);
  const claves = new Map<string, string>();
  for (const [f, codigo] of vistos) {
    if (f.endsWith("portada-carga.ts")) continue;
    for (const m of codigo.matchAll(/["'`](tinkazo\.[\w.-]*)/g)) if (!/^tinkazo\.(app|vercel)\b/.test(m[1]!)) claves.set(m[1]!, relative(raiz, f));
  }
  const reglas = Object.values(NO_HACE_FALTA).flat();
  const sinMirar = [...claves].filter(([k]) => !LO_QUE_ATIENDE_AL_ABRIR.includes(k) && !reglas.some((r) => r.test(k)));
  expect(sinMirar, "sumalas a LO_QUE_ATIENDE_AL_ABRIR (src/portada-carga.ts) o decí acá por qué no hace falta").toEqual([]);
  // Y ninguna quedó con el nombre de antes.
  expect(LO_QUE_ATIENDE_AL_ABRIR.filter((k) => !claves.has(k))).toEqual([]);
});
