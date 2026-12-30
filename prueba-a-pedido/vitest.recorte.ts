// La batería entera con el diccionario ya recortado, como en el sitio: qué pruebas de la herramienta ven faltar un texto.
import base from "../vite.config";
import { clavesDeOtrasPaginas, DICCIONARIOS_QUE_SE_SUMAN, leerElSitio, SE_RECORTA, sinEsasClaves } from "../src/textos-de-la-herramienta-en-el-build";
const raiz = process.cwd(), s = leerElSitio(raiz), k = clavesDeOtrasPaginas(s.paginas, s.codigo);
const c = base as any;
export default { ...c, root: raiz, plugins: [{ name: "recorte", enforce: "pre", transform(codigo: string, id: string) { const r = id.replace(/\\/g, "/").replace(/\?.*$/, ""); if (!SE_RECORTA.test(r)) return; const f = r.slice(r.indexOf("/src/") + 1); return { code: sinEsasClaves(codigo, k, DICCIONARIOS_QUE_SE_SUMAN[f], f), map: null }; } }, ...c.plugins] };
