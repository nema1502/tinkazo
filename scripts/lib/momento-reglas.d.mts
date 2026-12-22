/** Tipos de lo que las pruebas del momento del sorteo importan de scripts/lib/momento-reglas.mjs, que es JavaScript sin dependencias. */

export declare const VENTANAS: string;
export declare const TOCABLE: string;
export declare const SHOW: string;
export declare const OFERTA_FUENTE: string;
export declare const OFERTA_BANDERAS: string;
export declare const PREGUNTA_FUENTE: string;
export declare const TEXTO: string;
export declare const ESCRIBE_EL_SHOW: string;
export declare function raices(desde?: Document | Element | ShadowRoot): Array<Document | Element | ShadowRoot>;
export declare function todos(sel: string, desde?: Document | Element | ShadowRoot): Element[];
export declare function seVe(el: Element, medir?: boolean): boolean;
export declare function textoPropio(el: Element): string;
export declare function elementosConTexto(desde?: Document | Element | ShadowRoot): Element[];
export declare function esRotuloDeBoton(el: Element): boolean;
export declare function esDelRelator(el: Element, escribe: string): boolean;
export declare function esTraduccionConocida(antes: string, ahora: string, traducciones?: ReadonlyArray<readonly [string, string]>): boolean;
