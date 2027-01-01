/**
 * La configuración de las empresas que entran y cierran su lista con su propia cuenta (`cfg.empresa`). Nace apagada: solo un "1" en
 * `EMPRESA_PROPIA` la prende, y solo con la llave prendida, el secreto que comparte con la sala y la dirección de la sala. Lo que falta
 * va en `falta`, con nombres fijos y sin valores.
 *
 * `EMPRESA_PROPIA_PILOTO` son las personas (`v1:…`, separadas por coma) que por ahora pueden abrir un evento sin pagarlo. Se pone al
 * desplegar y nunca en el repositorio. Con una mal escrita no entra ninguna.
 */
export interface EnvEmpresa {
  RED?: string;
  EMPRESA_PROPIA?: string;
  EMPRESA_PROPIA_PILOTO?: string;
  /** La dirección de la sala de las campañas: el portero le pregunta cómo quedó un evento y le lleva su sello. */
  SALA_URL?: string;
  SALA_SECRETO?: string;
}

export interface ConfigEmpresa {
  activa: boolean;
  piloto: ReadonlySet<string>;
  /** Sin barra al final. Null si falta o está mal escrita. */
  sala: string | null;
  falta: string[];
}

/** En 1, el portero no da permisos nuevos y no atiende a quien quiere empezar. Lo que ya se abrió se cierra, se sortea y se ve. */
export const AJUSTE_EMPRESA_PAUSA = "empresa_propia_pausa";
/** Cuántos eventos abre sin pagar cada persona del piloto en 24 horas. */
export const EVENTOS_DEL_PILOTO_POR_DIA = 5;

const ES_PERSONA = /^v1:[0-9a-f]{64}$/;
const SECRETO_MINIMO = 32;

/** La dirección de un servicio: solo su origen, con https. En la red de prueba, también un servidor de esta máquina. */
function leerDireccion(s: string | undefined, enMainnet: boolean): string | null {
  const texto = (s ?? "").trim().replace(/\/+$/, "");
  let u: URL;
  try {
    u = new URL(texto);
  } catch {
    return null;
  }
  if (u.origin !== texto) return null;
  const local = !enMainnet && u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  return u.protocol === "https:" || local ? u.origin : null;
}

export function leerConfigEmpresa(env: EnvEmpresa, llaveActiva: boolean): ConfigEmpresa {
  if ((env.EMPRESA_PROPIA ?? "").trim() !== "1") return { activa: false, piloto: new Set(), sala: null, falta: [] };
  const falta: string[] = [];
  const sala = leerDireccion(env.SALA_URL, env.RED === "mainnet");
  if (!llaveActiva) falta.push("empresa-llave");
  if (sala === null) falta.push("empresa-sala");
  if ((env.SALA_SECRETO ?? "").length < SECRETO_MINIMO) falta.push("empresa-secreto");
  const activa = falta.length === 0;
  const personas = (env.EMPRESA_PROPIA_PILOTO ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const bien = personas.every((p) => ES_PERSONA.test(p));
  if (!bien) falta.push("empresa-piloto");
  return { activa, piloto: new Set(bien ? personas : []), sala, falta };
}
