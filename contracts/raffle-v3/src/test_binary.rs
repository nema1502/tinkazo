//! El .wasm que se subiría, por adentro: qué exporta, qué le pide a la red y qué interfaz
//! publica. Se lee el archivo tal cual, sin la máquina virtual.
extern crate std;

use crate::testutil::*;
use soroban_sdk::xdr::{
    Limited, Limits, ReadXdr, ScSpecEntry, ScSpecEventParamLocationV0, ScSpecTypeDef,
    ScSpecUdtUnionCaseV0,
};
use std::{collections::BTreeSet, format, string::String, vec, vec::Vec};

/// Las funciones que tiene que exportar, y ninguna más.
const FUNCTIONS: [&str; 13] = [
    "__constructor",
    "open",
    "seal",
    "draw",
    "close",
    "get_event",
    "get_batch",
    "event_id",
    "next_room",
    "durable_key_used",
    "round_at",
    "round_time",
    "extend",
];

/// Lo que no puede pedirle a la red: cambiar su código, crear o subir contratos, llamar a otro
/// contrato, o borrar un dato. Los códigos son los de `env.json` de soroban-env-common 30.0.1.
const FORBIDDEN: [(&str, &str); 12] = [
    ("l.6", "update_current_contract_wasm"),
    ("l.j", "update_current_contract_executable_ref"),
    ("l.2", "del_contract_data"),
    ("l.3", "create_contract"),
    ("l.4", "create_asset_contract"),
    ("l.5", "upload_wasm"),
    ("l.e", "create_contract_with_constructor"),
    ("l.h", "create_executable_tag"),
    ("l.i", "create_external_ref_contract"),
    ("d._", "call"),
    ("d.0", "try_call"),
    ("a.3", "authorize_as_curr_contract"),
];

struct Module {
    imports: Vec<String>,
    exports: Vec<(String, u8)>,
    custom: Vec<(String, Vec<u8>)>,
    has_start: bool,
    code: Vec<u8>,
}

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn byte(&mut self) -> u8 {
        self.take(1)[0]
    }
    fn take(&mut self, n: usize) -> &'a [u8] {
        let (a, b) = self.0.split_at(n);
        self.0 = b;
        a
    }
    fn leb(&mut self) -> usize {
        let (mut out, mut shift) = (0usize, 0);
        loop {
            let b = self.byte();
            out |= ((b & 0x7f) as usize) << shift;
            if b & 0x80 == 0 {
                return out;
            }
            shift += 7;
        }
    }
    fn name(&mut self) -> String {
        let n = self.leb();
        String::from_utf8(self.take(n).to_vec()).unwrap()
    }
}

fn parse(wasm: &[u8]) -> Module {
    let mut r = Reader(wasm);
    assert_eq!(r.take(8), b"\0asm\x01\0\0\0");
    let mut m = Module {
        imports: vec![],
        exports: vec![],
        custom: vec![],
        has_start: false,
        code: vec![],
    };
    while !r.0.is_empty() {
        let id = r.byte();
        let size = r.leb();
        let mut s = Reader(r.take(size));
        match id {
            0 => {
                let name = s.name();
                m.custom.push((name, s.0.to_vec()));
            }
            2 => {
                for _ in 0..s.leb() {
                    let (module, field) = (s.name(), s.name());
                    assert_eq!(s.byte(), 0, "{module}.{field} no es una función");
                    s.leb();
                    m.imports.push(format!("{module}.{field}"));
                }
            }
            7 => {
                for _ in 0..s.leb() {
                    let name = s.name();
                    let kind = s.byte();
                    s.leb();
                    m.exports.push((name, kind));
                }
            }
            8 => m.has_start = true,
            10 => m.code = s.0.to_vec(),
            _ => {}
        }
    }
    m
}

#[test]
fn the_wasm_exports_only_its_functions_and_cannot_change_itself() {
    let wasm = compiled_wasm();
    let m = parse(&wasm);
    let functions: BTreeSet<&str> = m
        .exports
        .iter()
        .filter(|(_, kind)| *kind == 0)
        .map(|(n, _)| n.as_str())
        .collect();
    std::println!(
        "{} bytes, código {} bytes\nexporta {:?}\nimporta {:?}\nsecciones propias {:?}",
        wasm.len(),
        m.code.len(),
        m.exports,
        m.imports,
        m.custom
            .iter()
            .map(|(n, b)| (n.as_str(), b.len()))
            .collect::<Vec<_>>()
    );
    // `_` es la marca que deja el kit en todos los contratos: no hace nada.
    let extra: Vec<_> = functions
        .iter()
        .filter(|f| !FUNCTIONS.contains(f) && **f != "_")
        .collect();
    assert!(extra.is_empty(), "exporta de más: {extra:?}");
    for f in FUNCTIONS {
        assert!(functions.contains(f), "no exporta {f}");
    }
    assert!(!m.has_start, "nada corre solo al cargarlo");
    assert!(
        !m.imports.iter().any(|i| i.starts_with("p.")),
        "usa el azar de la red"
    );
    for (code, name) in FORBIDDEN {
        assert!(!m.imports.iter().any(|i| i == code), "importa {name}");
    }
}

/// La interfaz que publica: las mismas funciones, los 22 errores con su nombre y su número como
/// en la tabla de §12, y los cuatro avisos de §9.3.
#[test]
fn the_published_interface_is_the_one_of_the_document() {
    let m = parse(&compiled_wasm());
    let spec = &m
        .custom
        .iter()
        .find(|(n, _)| n == "contractspecv0")
        .expect("sin interfaz")
        .1;
    let mut cursor = Limited::new(std::io::Cursor::new(spec), Limits::none());
    let entries: Vec<ScSpecEntry> = ScSpecEntry::read_xdr_iter(&mut cursor)
        .collect::<Result<_, _>>()
        .unwrap();
    let doc = include_str!("../../../docs/protocolo-v3.md");
    let table: Vec<(u32, String)> = doc
        .split("## 12. Errores")
        .nth(1)
        .unwrap()
        .split("## 13.")
        .next()
        .unwrap()
        .lines()
        .filter_map(|l| {
            let mut cells = l.split('|').map(str::trim).skip(1);
            let code = cells.next()?.parse().ok()?;
            Some((code, cells.next()?.trim_matches('`').into()))
        })
        .collect();
    assert_eq!(table.len(), 22);
    let mut functions = BTreeSet::new();
    let mut errors = vec![];
    let mut events = BTreeSet::new();
    for e in &entries {
        match e {
            ScSpecEntry::FunctionV0(f) => {
                std::println!(
                    "fn {}({}) -> {:?}",
                    f.name.0.to_utf8_string_lossy(),
                    f.inputs
                        .iter()
                        .map(|i| format!("{}: {:?}", i.name.to_utf8_string_lossy(), i.type_))
                        .collect::<Vec<_>>()
                        .join(", "),
                    f.outputs
                );
                functions.insert(f.name.0.to_utf8_string_lossy());
            }
            ScSpecEntry::UdtErrorEnumV0(x) => {
                for c in x.cases.iter() {
                    errors.push((c.value, c.name.to_utf8_string_lossy()));
                }
            }
            ScSpecEntry::EventV0(x) => {
                std::println!(
                    "aviso {:?}: {:?}",
                    x.prefix_topics,
                    x.params
                        .iter()
                        .map(|p| format!(
                            "{} {:?} {:?}",
                            p.name.to_utf8_string_lossy(),
                            p.type_,
                            p.location
                        ))
                        .collect::<Vec<_>>()
                );
                events.insert(x.name.to_utf8_string_lossy());
            }
            ScSpecEntry::UdtStructV0(x) => std::println!(
                "struct {}: {:?}",
                x.name.to_utf8_string_lossy(),
                x.fields
                    .iter()
                    .map(|f| format!("{} {:?}", f.name.to_utf8_string_lossy(), f.type_))
                    .collect::<Vec<_>>()
            ),
            ScSpecEntry::UdtUnionV0(x) => {
                std::println!("union {}: {:?}", x.name.to_utf8_string_lossy(), x.cases)
            }
            ScSpecEntry::UdtEnumV0(x) => {
                std::println!("enum {}: {:?}", x.name.to_utf8_string_lossy(), x.cases)
            }
        }
    }
    errors.sort();
    assert_eq!(errors, table, "los errores de §12");
    assert_eq!(
        functions,
        FUNCTIONS.iter().map(|f| String::from(*f)).collect()
    );
    assert_eq!(
        events,
        ["Closed", "Drawn", "Opened", "Sealed"]
            .iter()
            .map(|f| String::from(*f))
            .collect()
    );
}

/// Un tipo de la interfaz, escrito como en las tablas de §9.5.
fn type_name(t: &ScSpecTypeDef) -> String {
    use ScSpecTypeDef as T;
    match t {
        T::Bool => "bool".into(),
        T::U32 => "u32".into(),
        T::U64 => "u64".into(),
        T::Bytes => "Bytes".into(),
        T::String => "String".into(),
        T::Address => "Address".into(),
        T::BytesN(b) => format!("BytesN<{}>", b.n),
        T::Vec(v) => format!("Vec<{}>", type_name(&v.element_type)),
        T::Option(o) => format!("Option<{}>", type_name(&o.value_type)),
        T::Result(r) => type_name(&r.ok_type),
        T::Void => "nada".into(),
        T::Tuple(t) if t.value_types.is_empty() => "nada".into(),
        T::Udt(u) => u.name.to_utf8_string_lossy(),
        other => panic!("un tipo que no está en §9.5: {other:?}"),
    }
}

/// Las filas de las tablas de §9.5, con las celdas sin sus comillas.
fn abi_rows() -> Vec<Vec<String>> {
    let doc = include_str!("../../../docs/protocolo-v3.md");
    let section = doc.split("### 9.5 ").nth(1).unwrap();
    section
        .split("### 9.6 ")
        .next()
        .unwrap()
        .lines()
        .filter(|l| l.starts_with("| `"))
        .map(|l| {
            let cells = l.trim_matches('|').split(" | ");
            cells.map(|c| c.trim().replace('`', "")).collect()
        })
        .collect()
}

/// Los tipos y los nombres del `.wasm` son los de las tablas de §9.5, uno por uno: las funciones
/// con lo que piden y lo que devuelven, las estructuras, los enumerados y los avisos, con qué campo
/// es tema. Si cambia una firma, cambia el documento, y cuando el contrato esté desplegado esta
/// prueba no deja cambiar ninguna.
#[test]
fn every_type_is_the_one_of_the_table() {
    let m = parse(&compiled_wasm());
    let spec = &m
        .custom
        .iter()
        .find(|(n, _)| n == "contractspecv0")
        .expect("sin interfaz")
        .1;
    let mut cursor = Limited::new(std::io::Cursor::new(spec), Limits::none());
    let field = |name: String, t: &ScSpecTypeDef| format!("{name}: {}", type_name(t));
    let mut setup = String::new();
    let mut seal_args: Vec<String> = vec![];
    let mut got: BTreeSet<Vec<String>> = BTreeSet::new();
    let entries: Vec<ScSpecEntry> = ScSpecEntry::read_xdr_iter(&mut cursor)
        .collect::<Result<_, _>>()
        .unwrap();
    // Las estructuras van en la red por nombre, así que se comparan ordenadas.
    let sorted = |mut fields: Vec<String>| {
        fields.sort();
        fields.join(", ")
    };
    for e in &entries {
        match e {
            ScSpecEntry::FunctionV0(f) => {
                let inputs: Vec<String> = f
                    .inputs
                    .iter()
                    .map(|i| field(i.name.to_utf8_string_lossy(), &i.type_))
                    .collect();
                let inputs = if inputs.is_empty() {
                    "nada".into()
                } else {
                    inputs.join(", ")
                };
                let output = f.outputs.first().map_or("nada".into(), type_name);
                got.insert(vec![f.name.0.to_utf8_string_lossy(), inputs, output]);
            }
            ScSpecEntry::UdtStructV0(x) => {
                let fields: Vec<String> = x
                    .fields
                    .iter()
                    .map(|f| field(f.name.to_utf8_string_lossy(), &f.type_))
                    .collect();
                let name = x.name.to_utf8_string_lossy();
                if name == "Setup" {
                    setup = fields.join(", ");
                }
                if name == "SealArgs" {
                    seal_args = fields.clone();
                }
                got.insert(vec![name, sorted(fields)]);
            }
            ScSpecEntry::UdtUnionV0(x) => {
                for c in x.cases.iter() {
                    let case = match c {
                        ScSpecUdtUnionCaseV0::VoidV0(c) => c.name.to_utf8_string_lossy(),
                        ScSpecUdtUnionCaseV0::TupleV0(c) => format!(
                            "{}({})",
                            c.name.to_utf8_string_lossy(),
                            c.type_.iter().map(type_name).collect::<Vec<_>>().join(", ")
                        ),
                    };
                    let name = x.name.to_utf8_string_lossy();
                    // `DataKey` son las llaves del estado: van en §9.6.
                    if name != "DataKey" {
                        got.insert(vec![name, case]);
                    }
                }
            }
            ScSpecEntry::EventV0(x) => {
                let of = |topic: bool| -> Vec<String> {
                    x.params
                        .iter()
                        .filter(|p| (p.location == ScSpecEventParamLocationV0::TopicList) == topic)
                        .map(|p| field(p.name.to_utf8_string_lossy(), &p.type_))
                        .collect()
                };
                let names: Vec<String> = x
                    .prefix_topics
                    .iter()
                    .map(|s| s.0.to_utf8_string_lossy())
                    .collect();
                assert_eq!(names.len(), 1);
                // Con el nombre, cuatro temas como mucho: es lo más que se filtra.
                assert!(of(true).len() <= 3, "{names:?}");
                got.insert(vec![
                    names[0].clone(),
                    of(true).join(", "),
                    sorted(of(false)),
                ]);
            }
            _ => {}
        }
    }
    // Lo que las tablas dicen con palabras.
    let first_batch: Vec<String> = seal_args
        .iter()
        .filter(|f| !f.starts_with("valid_until") && !f.starts_with("prev_signature"))
        .cloned()
        .collect();
    assert_eq!(setup.split(", ").count(), 9);
    let want: BTreeSet<Vec<String>> = abi_rows()
        .into_iter()
        .map(|mut row| {
            let is_type = row[0].starts_with(|c: char| c.is_uppercase());
            let is_event = ["opened", "sealed", "drawn", "closed"].contains(&row[0].as_str());
            let last = row.len() - 1;
            row[last] = row[last]
                .replace("los nueve campos de Setup", &setup)
                .replace(
                    "Los de SealArgs sin valid_until ni prev_signature",
                    &first_batch.join(", "),
                );
            if is_type && row.len() == 3 {
                // Un enumerado: la tercera celda dice cómo se escribe, y eso lo miran los casos.
                row.pop();
            } else if is_type || is_event {
                row[last] = sorted(row[last].split(", ").map(String::from).collect());
            } else {
                // Una función: después del tipo que devuelve, la tabla puede decir qué es.
                row[last] = row[last].split(", ").next().unwrap().into();
            }
            row
        })
        .collect();
    for row in &got {
        assert!(want.contains(row), "§9.5 no dice {row:?}");
    }
    for row in &want {
        assert!(got.contains(row), "el .wasm no tiene {row:?}");
    }
}
