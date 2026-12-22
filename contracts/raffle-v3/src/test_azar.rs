//! El contrato contra la referencia, con eventos al azar (`docs/protocolo-v3.md` §14).
//!
//! Los eventos los arma `src/protocol/v3/azar.ts` con una semilla, en el formato de
//! `docs/vectors-v3.json`, y la referencia dice qué tiene que dar cada paso. Los corre
//! `run_event_with`, el mismo corredor de los casos escritos a mano, y acá, después de cada paso,
//! también de uno que falló, se compara además lo que publicó y lo que quedó guardado, campo por
//! campo, con lo que dice la referencia: ninguna de las dos cosas sale del contrato.
//!
//! En las pruebas de siempre corren los de `docs/vectors-v3-azar.jsonl`. Para correr miles:
//!
//! ```text
//! node scripts/azar-v3.mjs --semilla 1 --eventos 4000 --salida azar.jsonl
//! cd contracts/raffle-v3
//! TINKAZO_V3_AZAR=../../azar.jsonl cargo test --locked azar -- --nocapture
//! ```
//!
//! Cada diferencia sale con su evento achicado (sin lo que vino después ni los pasos que
//! fallaron antes, que no cambian nada) en `<archivo>.diferencias.jsonl`.
extern crate std;

use crate::test_vectors::{run_event_with, u64_of, Ran};
use crate::testutil::*;
use crate::*;
use serde_json::{json, Map, Value};
use soroban_sdk::{
    xdr::{self, ScVal},
    Address, Bytes, BytesN, String, TryFromVal, Vec,
};
use std::{
    collections::BTreeMap,
    format,
    io::{BufRead, BufReader, Write},
    string::{String as Text, ToString},
    vec::Vec as List,
};

const SMALL: &str = include_str!("../../../docs/vectors-v3-azar.jsonl");

// ------------------------------------------------------------------ del contrato a los casos

/// Un u64 como en los casos: un número, o texto decimal si pasa de 2^53 − 1.
fn json_u64(x: u64) -> Value {
    if x < 1 << 53 {
        json!(x)
    } else {
        json!(x.to_string())
    }
}

fn text(s: &String) -> Text {
    let mut raw = std::vec![0u8; s.len() as usize];
    s.copy_into_slice(&mut raw);
    Text::from_utf8(raw).unwrap()
}

fn json_hash(h: &BytesN<32>) -> Value {
    json!(to_hex(&h.to_array()))
}

/// `W` o `Re`, empaquetados en 4 bytes big-endian por línea (§9.4), leídos acá sin `lines.rs`.
fn json_packed(b: &Bytes) -> Value {
    let mut raw = std::vec![0u8; b.len() as usize];
    b.copy_into_slice(&mut raw);
    assert!(raw.len().is_multiple_of(4), "líneas mal empaquetadas");
    raw.chunks(4)
        .map(|c| u32::from_be_bytes(c.try_into().unwrap()))
        .collect::<List<u32>>()
        .into()
}

fn json_event(e: &Event) -> Value {
    json!({
        "organizer": text(&e.organizer.to_string()),
        "key": json_hash(&e.key),
        "opened_at": json_u64(e.opened_at),
        "room": json_u64(e.room),
        "devices": e.devices.iter().map(|d| text(&d.to_string())).collect::<List<_>>(),
        "flags": e.flags,
        "max_batches": e.max_batches,
        "not_before": json_u64(e.not_before),
        "ends_at": json_u64(e.ends_at),
        "tail_days": e.tail_days,
        "list_lock": match &e.list_lock {
            ListLock::Unannounced => Value::Null,
            ListLock::Announced(hash, count) => json!({"hash": json_hash(hash), "count": count}),
        },
        "terms": json_hash(&e.terms),
        "meta": text(&e.meta),
        "closed": e.closed,
        "batches": e.batches,
        "count": e.count,
        "commitment": json_hash(&e.commitment),
        "won": json_packed(&e.won),
        "retired": json_packed(&e.retired),
    })
}

fn json_batch(b: &Batch) -> Value {
    json!({
        "round": json_u64(b.round),
        "count": b.count,
        "commitment": json_hash(&b.commitment),
        "prizes": b.prizes,
        "alternates": b.alternates,
        "pool": match b.pool {
            Pool::Remaining => "remaining",
            Pool::Everyone => "everyone",
        },
        "randomness": b.randomness.as_ref().map(json_hash),
        "selected": b.selected.as_ref().map(to_std),
    })
}

/// Los campos u64 de los avisos (§9.3). Los demás números son u32.
const U64_FIELDS: [&str; 6] = [
    "room",
    "round",
    "opened_at",
    "not_before",
    "ends_at",
    "valid_until",
];

/// Un valor de un aviso, tal como sale a la red, con el nombre de su campo.
fn json_scval(env: &Env, name: &str, v: &ScVal) -> Value {
    match v {
        ScVal::U32(x) => {
            assert!(!U64_FIELDS.contains(&name), "{name} tiene que ser u64");
            json!(x)
        }
        ScVal::U64(x) => {
            assert!(U64_FIELDS.contains(&name), "{name} tiene que ser u32");
            json_u64(*x)
        }
        ScVal::Bool(x) => json!(x),
        ScVal::Bytes(b) => json!(to_hex(b.0.as_slice())),
        ScVal::String(s) => json!(Text::from_utf8(s.0.to_vec()).unwrap()),
        ScVal::Symbol(s) => json!(Text::from_utf8(s.0.to_vec()).unwrap()),
        ScVal::Address(_) => json!(text(&Address::try_from_val(env, v).unwrap().to_string())),
        ScVal::Vec(Some(items)) if name == "list_lock" => match items.as_slice() {
            [ScVal::Symbol(tag)] if tag.0.as_slice() == b"Unannounced" => Value::Null,
            [ScVal::Symbol(tag), hash, count] if tag.0.as_slice() == b"Announced" => json!({
                "hash": json_scval(env, "hash", hash),
                "count": json_scval(env, "count", count),
            }),
            other => panic!("list_lock no es de sus dos formas: {other:?}"),
        },
        ScVal::Vec(Some(items)) if name == "when" => match items.as_slice() {
            [ScVal::Symbol(tag), ScVal::U32(margin)] if tag.0.as_slice() == b"Now" => {
                json!({ "now": margin })
            }
            [ScVal::Symbol(tag), ScVal::U64(round)] if tag.0.as_slice() == b"At" => {
                json!({ "at": json_u64(*round) })
            }
            other => panic!("when no es de sus dos formas: {other:?}"),
        },
        ScVal::Vec(Some(items)) => items.iter().map(|x| json_scval(env, name, x)).collect(),
        other => panic!("{name}: un tipo que no va en un aviso: {other:?}"),
    }
}

/// Un aviso entero, con los nombres de §9.3 para los temas y el dato.
fn json_notice(env: &Env, e: &xdr::ContractEvent) -> Value {
    let xdr::ContractEventBody::V0(body) = &e.body;
    let name = json_scval(env, "name", &body.topics[0]);
    let names: &[&str] = match name.as_str().unwrap() {
        "opened" => &["id", "organizer", "room"],
        "sealed" => &["id", "batch", "commitment"],
        "drawn" => &["id", "batch"],
        "closed" => &["id"],
        other => panic!("un aviso que no está en §9.3: {other}"),
    };
    assert_eq!(body.topics.len(), names.len() + 1, "{name}: temas");
    let topics: Map<Text, Value> = names
        .iter()
        .zip(body.topics.iter().skip(1))
        .map(|(n, v)| (n.to_string(), json_scval(env, n, v)))
        .collect();
    let ScVal::Map(Some(map)) = &body.data else {
        panic!("{name}: el dato no es un mapa");
    };
    let mut data = Map::new();
    for entry in map.iter() {
        let ScVal::Symbol(k) = &entry.key else {
            panic!("{name}: un nombre que no es un símbolo");
        };
        let k = Text::from_utf8(k.0.to_vec()).unwrap();
        let v = json_scval(env, &k, &entry.val);
        assert!(data.insert(k, v).is_none(), "{name}: un campo repetido");
    }
    json!({"name": name, "topics": topics, "data": data})
}

// ------------------------------------------------------------------ mirar cada paso

/// Dice en qué campo no coinciden dos valores, sin volcar los dos enteros.
fn difference(path: &str, got: &Value, want: &Value) -> Option<Text> {
    if got == want {
        return None;
    }
    match (got, want) {
        (Value::Object(g), Value::Object(w)) => g
            .keys()
            .chain(w.keys())
            .find(|k| g.get(*k) != w.get(*k))
            .and_then(|k| {
                let none = json!("(no está)");
                let (g, w) = (g.get(k).unwrap_or(&none), w.get(k).unwrap_or(&none));
                difference(&format!("{path}.{k}"), g, w)
            }),
        (Value::Array(g), Value::Array(w)) if g.len() == w.len() => g
            .iter()
            .zip(w)
            .enumerate()
            .find(|(_, (g, w))| g != w)
            .and_then(|(i, (g, w))| difference(&format!("{path}[{i}]"), g, w)),
        _ => {
            let short = |v: &Value| v.to_string().chars().take(160).collect::<Text>();
            Some(format!(
                "{path}: el contrato da {} y la referencia {}",
                short(got),
                short(want)
            ))
        }
    }
}

#[track_caller]
fn same(what: &str, got: &Value, want: &Value) {
    if let Some(d) = difference(what, got, want) {
        panic!("{d}");
    }
}

/// Lo que la referencia dice que tiene que haber en el estado, que se va armando con cada paso.
struct Watch<'a> {
    case: &'a Value,
    step: usize,
    event: Option<Value>,
    batches: BTreeMap<u32, Value>,
    /// Otro evento de la misma cuenta en el mismo contrato: nada de lo que pase lo toca.
    neighbor: Option<(BytesN<32>, Value)>,
    results: BTreeMap<Text, u64>,
}

impl Watch<'_> {
    fn after(&mut self, r: &Ran) {
        let (env, c) = (r.env, r.client);
        let notices: Value = r.notices.iter().map(|e| json_notice(env, e)).collect();
        same("avisos", &notices, &r.step["published"]);

        if let Some(state) = r.step.get("state") {
            let changed = state["event"].as_object().unwrap().clone();
            match &mut self.event {
                Some(e) => e.as_object_mut().unwrap().extend(changed),
                None => self.event = Some(Value::Object(changed)),
            }
            for (b, v) in state["batches"].as_object().unwrap() {
                self.batches.insert(b.parse().unwrap(), v.clone());
            }
        }
        let got = c.get_event(r.id).as_ref().map(json_event);
        same(
            "get_event",
            &got.unwrap_or(Value::Null),
            self.event.as_ref().unwrap_or(&Value::Null),
        );
        // Las dos últimas, que son las que un paso puede tocar, y al final todas.
        let n = self.batches.len() as u32;
        let last_step = self.step + 1 == self.case["steps"].as_array().unwrap().len();
        let from = if last_step {
            1
        } else {
            n.saturating_sub(1).max(1)
        };
        for b in from..=n {
            let got = c.get_batch(r.id, &b).as_ref().map(json_batch);
            same(
                &format!("get_batch({b})"),
                &got.unwrap_or(Value::Null),
                &self.batches[&b],
            );
        }
        assert_eq!(c.get_batch(r.id, &0), None);
        assert_eq!(c.get_batch(r.id, &(n + 1)), None, "una tanda de más");

        let durable = self
            .event
            .as_ref()
            .is_some_and(|e| e["flags"].as_u64().unwrap() as u32 & DURABLE_KEY != 0);
        assert_eq!(c.durable_key_used(r.id), durable, "la clave durable");
        let opened = self.event.is_some() as u64 + self.neighbor.is_some() as u64;
        assert_eq!(c.next_room(), FIRST_ROOM + opened, "el número de sala");

        if self.event.is_some() && self.neighbor.is_none() {
            self.open_neighbor(r);
        }
        if self.step == 0 {
            self.check_reads(c);
        }
        if let (true, Some((id, before))) = (last_step, &self.neighbor) {
            same(
                "el otro evento",
                &json_event(&c.get_event(id).unwrap()),
                before,
            );
        }

        let call = ["open", "seal", "draw", "close"]
            .into_iter()
            .find(|k| r.step.get(*k).is_some())
            .unwrap();
        let result = match (&r.step["expect"]["error"], r.step["expect"].get("rejected")) {
            (_, Some(_)) => "rechazada",
            (Value::String(e), _) => e,
            _ => "pasa",
        };
        *self.results.entry(format!("{call}: {result}")).or_default() += 1;
        self.step += 1;
    }

    fn open_neighbor(&mut self, r: &Ran) {
        let e = r.client.get_event(r.id).unwrap();
        let mut key = e.key.to_array();
        key[31] ^= 1;
        let now = r.env.ledger().timestamp();
        let setup = Setup {
            devices: Vec::new(r.env),
            flags: 0,
            max_batches: 1,
            not_before: 0,
            ends_at: now,
            tail_days: 1,
            list_lock: ListLock::Unannounced,
            terms: zero32(r.env),
            meta: String::from_str(r.env, ""),
        };
        let key = BytesN::from_array(r.env, &key);
        let id = r
            .client
            .open(&e.organizer, &key, &setup, &None, &now.max(1))
            .id;
        assert_ne!(id, *r.id);
        let state = json_event(&r.client.get_event(&id).unwrap());
        self.neighbor = Some((id, state));
    }

    fn check_reads(&self, c: &TinkazoRaffleV3Client) {
        let pairs = |k: &str| -> List<(u64, u64)> {
            let list = self.case["reads"][k].as_array().unwrap();
            list.iter()
                .map(|p| (u64_of(&p[0]), u64_of(&p[1])))
                .collect()
        };
        for (round, time) in pairs("round_time") {
            assert_eq!(c.round_time(&round), time, "round_time({round})");
        }
        for (time, round) in pairs("round_at") {
            assert_eq!(c.round_at(&time), round, "round_at({time})");
        }
    }
}

// ------------------------------------------------------------------ correr muchos

/// Una diferencia: en qué paso, y qué dio cada uno.
struct Difference {
    step: usize,
    what: Text,
}

/// Corre un evento y dice en qué no coincide con la referencia, con las cuentas de lo que dio.
fn compare(case: &Value) -> (Option<Difference>, BTreeMap<Text, u64>) {
    let mut watch = Watch {
        case,
        step: 0,
        event: None,
        batches: BTreeMap::new(),
        neighbor: None,
        results: BTreeMap::new(),
    };
    let ran = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        run_event_with(case, kind(), &mut |r| watch.after(r))
    }));
    let what = match ran {
        Ok(None) => None,
        Ok(Some((_, got, want))) => {
            Some(format!("el contrato da {got:?} y la referencia {want:?}"))
        }
        Err(panic) => Some(
            panic
                .downcast_ref::<Text>()
                .cloned()
                .or_else(|| panic.downcast_ref::<&str>().map(|s| s.to_string()))
                .unwrap_or_else(|| "un pánico sin mensaje".to_string()),
        ),
    };
    let step = watch.step;
    (what.map(|what| Difference { step, what }), watch.results)
}

/// El evento más corto que muestra la misma diferencia: sin lo que vino después, y sin los pasos
/// que fallaron antes, que no cambian nada. Si así no se repite, el evento como estaba.
fn shrink(case: &Value, at: usize) -> Value {
    let steps = case["steps"].as_array().unwrap();
    let mut short = case.clone();
    short["steps"] = steps
        .iter()
        .enumerate()
        .filter(|(i, s)| *i == at || (*i < at && s["expect"]["ok"] == true))
        .map(|(_, s)| s.clone())
        .collect();
    if at < steps.len() {
        short["final"] = Value::Null;
    }
    if compare(&short).0.is_some() {
        short
    } else {
        case.clone()
    }
}

#[derive(Default)]
struct Report {
    events: u64,
    results: BTreeMap<Text, u64>,
    /// La línea del informe y el evento achicado.
    differences: List<(Text, Value)>,
}

impl Report {
    fn run(&mut self, line: &str) {
        let case: Value = serde_json::from_str(line).unwrap();
        let (difference, results) = compare(&case);
        self.events += 1;
        for (k, n) in results {
            *self.results.entry(k).or_default() += n;
        }
        if let Some(d) = difference {
            let name = case["name"].as_str().unwrap();
            let short = shrink(&case, d.step);
            let kept = short["steps"].as_array().unwrap().len();
            let line = format!(
                "{name}, paso {}: {} (queda en {kept} pasos)",
                d.step, d.what
            );
            self.differences.push((line, short));
        }
    }

    fn join(&mut self, other: Report) {
        self.events += other.events;
        for (k, n) in other.results {
            *self.results.entry(k).or_default() += n;
        }
        self.differences.extend(other.differences);
    }
}

/// Reparte los eventos entre los procesadores: cada hilo lee las líneas que le tocan.
fn run_all<R: BufRead>(lines: impl Fn() -> R + Sync) -> Report {
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get());
    let lines = &lines;
    std::thread::scope(|s| {
        let running: List<_> = (0..threads)
            .map(|k| {
                s.spawn(move || {
                    let mut report = Report::default();
                    for line in lines().lines().skip(k).step_by(threads) {
                        report.run(&line.unwrap());
                    }
                    report
                })
            })
            .collect();
        let mut all = Report::default();
        for r in running {
            all.join(r.join().unwrap());
        }
        all
    })
}

/// Los eventos al azar de siempre, o los de `TINKAZO_V3_AZAR`: el contrato da lo mismo que la
/// referencia en cada paso.
#[test]
fn the_contract_does_what_the_reference_does_with_events_at_random() {
    let big = std::env::var("TINKAZO_V3_AZAR").ok();
    let report = match &big {
        None => run_all(|| BufReader::new(SMALL.as_bytes())),
        Some(path) => {
            // Un pánico por cada diferencia llenaría la salida: van en el informe.
            std::panic::set_hook(std::boxed::Box::new(|_| {}));
            let report = run_all(|| {
                BufReader::new(std::fs::File::open(path).expect("el archivo de TINKAZO_V3_AZAR"))
            });
            let _ = std::panic::take_hook();
            if !report.differences.is_empty() {
                let mut out = std::fs::File::create(format!("{path}.diferencias.jsonl")).unwrap();
                for (_, case) in report.differences.iter().take(50) {
                    writeln!(out, "{case}").unwrap();
                }
            }
            report
        }
    };
    let steps: u64 = report.results.values().sum();
    std::println!(
        "{} eventos al azar, {steps} pasos comparados",
        report.events
    );
    for (k, n) in &report.results {
        std::println!("{n:>9} {k}");
    }
    for (line, _) in report.differences.iter().take(20) {
        std::println!("DIFERENCIA {line}");
    }
    std::println!("{} eventos con diferencias", report.differences.len());
    assert!(report.events >= 30, "faltan los eventos");
    assert!(
        report.differences.is_empty(),
        "el contrato y la referencia no dan lo mismo: {}",
        report.differences[0].0
    );
}
