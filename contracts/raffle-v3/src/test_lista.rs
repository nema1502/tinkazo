//! La lista de entradas cerrada, como corre en la red.
//!
//! En la red una llamada solo puede tocar las entradas que declaró: las que tocó su simulación,
//! uno o más bloques antes. Si en el medio entró otra llamada y el contrato busca una entrada que
//! no estaba en esa lista, la red la corta. Las demás pruebas corren con permiso para tocar
//! cualquiera, y eso no se vería. Acá cada pedido se simula, entra otro antes, y se corre con la
//! lista de su simulación: tiene que contestar lo mismo que sin lista.
//!
//! El entorno sale de una fuente de entradas propia, que anota las que se piden y rechaza las que
//! no están en la lista, con el mismo error que la red. Corre el .wasm que se subiría.
extern crate std;

use crate::test_cost::mainnet_env;
use crate::testutil::*;
use crate::*;
use soroban_sdk::{
    testutils::{
        EnvTestConfig, HostError, Ledger as _, LedgerInfo, SnapshotSource, SnapshotSourceInput,
    },
    xdr::{ContractDataDurability, LedgerEntry, LedgerKey, ScErrorCode, ScErrorType, ScVal},
    Address, BytesN, Env, String, Vec,
};
use std::{
    boxed::Box,
    cell::RefCell,
    collections::{BTreeMap, BTreeSet},
    format,
    panic::{catch_unwind, AssertUnwindSafe},
    rc::Rc,
    string::String as Text,
    vec::Vec as List,
};

type Raw = List<u8>;
type Entries = BTreeMap<Raw, (LedgerEntry, Option<u32>)>;
type Found = Option<(Rc<LedgerEntry>, Option<u32>)>;

/// La red en un momento: sus entradas y su bloque.
#[derive(Clone)]
struct Net {
    entries: Entries,
    ledger: LedgerInfo,
}

/// De dónde salen las entradas. Con `allowed`, solo se pueden tocar esas.
struct Source {
    net: Net,
    allowed: Option<BTreeSet<Raw>>,
    asked: RefCell<BTreeSet<Raw>>,
    denied: RefCell<BTreeSet<Raw>>,
}

/// Lo que miran los permisos y no el contrato: la cuenta que firma, y un nonce que acá es al azar en
/// cada corrida. De eso se ocupa `test_auth.rs`.
fn of_the_signer(key: &LedgerKey) -> bool {
    match key {
        LedgerKey::Account(_) => true,
        LedgerKey::ContractData(d) => matches!(d.key, ScVal::LedgerKeyNonce(_)),
        _ => false,
    }
}

fn is_temporary(key: &LedgerKey) -> bool {
    matches!(key, LedgerKey::ContractData(d) if d.durability == ContractDataDurability::Temporary)
}

impl SnapshotSource for Source {
    fn get(&self, key: &Rc<LedgerKey>) -> Result<Found, HostError> {
        if of_the_signer(key) {
            return Ok(None);
        }
        let raw = raw_xdr(&**key);
        self.asked.borrow_mut().insert(raw.clone());
        if self.allowed.as_ref().is_some_and(|a| !a.contains(&raw)) {
            self.denied.borrow_mut().insert(raw);
            return Err(HostError::from((
                ScErrorType::Storage,
                ScErrorCode::ExceededLimit,
            )));
        }
        let found = self.net.entries.get(&raw);
        // Una temporal vencida ya no existe. Una persistente archivada la restaura quien la toca.
        let live = found.filter(|(_, until)| {
            !is_temporary(key) || until.is_none_or(|u| u >= self.net.ledger.sequence_number)
        });
        Ok(live.map(|(e, until)| (Rc::new(e.clone()), *until)))
    }
}

/// Lo que dejó una llamada.
struct Ran {
    answer: Result<Text, Text>,
    /// Las entradas que tocó, que son la lista que se declara, y las que cambió.
    touched: BTreeSet<Raw>,
    written: BTreeSet<Raw>,
    denied: BTreeSet<Raw>,
    after: Net,
}

type Call = Box<dyn Fn(&Env, &TinkazoRaffleV3Client) -> Result<Text, Text>>;

/// Corre una llamada `later` bloques después de `net`. La red cambia solo si pasa.
fn run(
    net: &Net,
    contract: &Text,
    later: u32,
    call: &Call,
    allowed: Option<&BTreeSet<Raw>>,
) -> Ran {
    let mut net = net.clone();
    net.ledger.sequence_number += later;
    net.ledger.timestamp += 5 * later as u64;
    let source = Rc::new(Source {
        net: net.clone(),
        allowed: allowed.cloned(),
        asked: RefCell::default(),
        denied: RefCell::default(),
    });
    let mut env = Env::from_ledger_snapshot(SnapshotSourceInput {
        source: source.clone(),
        ledger_info: Some(net.ledger.clone()),
        snapshot: None,
    });
    env.set_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    env.mock_all_auths();
    env.cost_estimate().disable_resource_limits();
    env.cost_estimate().budget().reset_unlimited();
    let contract = Address::from_str(&env, contract);
    let answer = call(&env, &TinkazoRaffleV3Client::new(&env, &contract));
    let mut after = net.clone();
    let mut touched = source.asked.borrow().clone();
    let mut written = BTreeSet::new();
    if answer.is_ok() {
        for (key, (entry, until)) in env.to_ledger_snapshot().ledger_entries {
            if of_the_signer(&key) {
                continue;
            }
            let raw = raw_xdr(&*key);
            touched.insert(raw.clone());
            // Estirar una vida alcanza con tenerla en la lista de lectura. Cambiar el dato, no.
            if net.entries.get(&raw).is_none_or(|(e, _)| e != &*entry) {
                written.insert(raw.clone());
            }
            after.entries.insert(raw, (*entry, until));
        }
    }
    let denied = source.denied.borrow().clone();
    Ran {
        answer,
        touched,
        written,
        denied,
        after,
    }
}

// ------------------------------------------------------------------ los pedidos

fn heard<T: core::fmt::Debug, C: core::fmt::Debug, E: core::fmt::Debug>(
    r: Result<Result<T, C>, E>,
) -> Result<Text, Text> {
    match r {
        Ok(Ok(v)) => Ok(format!("{v:?}")),
        other => Err(format!("{other:?}")),
    }
}

/// Las cuentas de los casos: quien organiza, su celular y una cuenta cualquiera.
fn who(env: &Env, name: &str) -> Address {
    Address::from_str(env, vectors()["accounts"][name].as_str().unwrap())
}

const KEY: [u8; 32] = [0x5e; 32];
const ENDS_AT: u64 = R1_TIME + 600;

fn setup(env: &Env, flags: u32) -> Setup {
    let mut devices = Vec::new(env);
    devices.push_back(who(env, "phone"));
    Setup {
        devices,
        flags,
        max_batches: 0,
        not_before: 0,
        ends_at: ENDS_AT,
        tail_days: 1,
        list_lock: ListLock::Unannounced,
        terms: zero32(env),
        meta: String::from_str(env, "Noche"),
    }
}

fn first(env: &Env) -> FirstBatch {
    FirstBatch {
        add_count: 18,
        add_hash: b32(env, V2_HASH),
        retire: Vec::new(env),
        absent: Vec::new(env),
        prizes: 2,
        alternates: 2,
        pool: Pool::Remaining,
        when: When::Now(30),
        program: program(env),
        meta: String::from_str(env, ""),
    }
}

fn open(key: [u8; 32], flags: u32, with_first: bool) -> Call {
    Box::new(move |env, c| {
        let (org, key) = (who(env, "organizer"), BytesN::from_array(env, &key));
        let until = env.ledger().timestamp() + 240;
        let batch = with_first.then(|| first(env));
        heard(c.try_open(&org, &key, &setup(env, flags), &batch, &until))
    })
}

fn event(env: &Env, c: &TinkazoRaffleV3Client) -> BytesN<32> {
    let key = BytesN::from_array(env, &KEY);
    c.event_id(&who(env, "organizer"), &key, &false)
}

/// Un sello de `by`, con la firma de la tanda anterior si `prev` dice su ronda.
fn seal(
    by: &'static str,
    batch: u32,
    prev: Option<u64>,
    absent: &'static [u32],
    arrive: u32,
) -> Call {
    Box::new(move |env, c| {
        let args = SealArgs {
            valid_until: env.ledger().timestamp() + 240,
            add_count: arrive,
            add_hash: if arrive > 0 {
                program(env)
            } else {
                zero32(env)
            },
            retire: Vec::new(env),
            absent: u32s(env, absent),
            prizes: 1,
            alternates: 1,
            pool: Pool::Remaining,
            when: When::Now(30),
            program: program(env),
            meta: String::from_str(env, ""),
            prev_signature: prev.map(|r| beacon_signature(env, r)),
        };
        heard(c.try_seal(&who(env, by), &event(env, c), &batch, &args))
    })
}

fn draw(batch: u32, round: u64) -> Call {
    Box::new(move |env, c| heard(c.try_draw(&event(env, c), &batch, &beacon_signature(env, round))))
}

fn close(by: &'static str, batches: u32, absent: &'static [u32]) -> Call {
    Box::new(move |env, c| {
        let r = c.try_close(
            &who(env, by),
            &event(env, c),
            &T0,
            &batches,
            &u32s(env, absent),
        );
        heard(r)
    })
}

fn extend() -> Call {
    Box::new(|_, c| heard(c.try_extend()))
}

// ------------------------------------------------------------------ la noche

/// El contrato recién creado, a las `T0`.
fn deployed() -> (Net, Text) {
    let env = mainnet_env(T0);
    let contract = register_as(&env, Kind::Wasm);
    let mut entries = Entries::new();
    for (key, (entry, until)) in env.to_ledger_snapshot().ledger_entries {
        if !of_the_signer(&key) {
            entries.insert(raw_xdr(&*key), (*entry, until));
        }
    }
    let name = contract.to_string();
    let mut raw = std::vec![0u8; name.len() as usize];
    name.copy_into_slice(&mut raw);
    let ledger = env.ledger().get();
    (Net { entries, ledger }, Text::from_utf8(raw).unwrap())
}

/// La red a la hora `now`, sin que haya entrado nada.
fn at(net: &Net, now: u64) -> Net {
    let mut net = net.clone();
    let blocks = (now - net.ledger.timestamp).div_ceil(5) as u32;
    net.ledger.sequence_number += blocks;
    net.ledger.timestamp = now;
    net
}

/// Pasa esa llamada, que tiene que salir bien.
fn after(net: &Net, contract: &Text, call: &Call) -> Net {
    let r = run(net, contract, 0, call, None);
    assert!(r.answer.is_ok(), "{:?}", r.answer);
    r.after
}

/// Alguien ajeno estira al máximo la vida de todo lo que hay.
fn stretched(net: &Net) -> Net {
    let mut net = net.clone();
    let most = net.ledger.sequence_number + net.ledger.max_entry_ttl - 1;
    for (_, until) in net.entries.values_mut() {
        *until = until.map(|_| most);
    }
    net
}

type Moment = (&'static str, Net, List<(&'static str, Call)>);

/// Los momentos de una noche de tres tandas, con lo que se puede pedir en cada uno.
fn moments(contract: &Text, start: &Net) -> List<Moment> {
    let mut all: List<Moment> = List::new();
    all.push((
        "antes de abrir",
        start.clone(),
        std::vec![
            ("abrir", open(KEY, 0, false)),
            ("abrir con la tanda 1", open(KEY, 0, true)),
            ("abrir durable", open(KEY, DURABLE_KEY, true)),
            ("abrir otro", open([0x5f; 32], 0, true)),
            ("extend", extend()),
        ],
    ));
    // Abierto a T0 con su tanda 1, que toma la ronda R0.
    let opened = after(start, contract, &open(KEY, 0, true));
    let born = at(&opened, R1_TIME - 40);
    all.push((
        "con el primer número nacido",
        born.clone(),
        std::vec![
            ("grabar la 1", draw(1, R0)),
            (
                "sellar la 2 con la firma",
                seal("organizer", 2, Some(R0), &[0], 2)
            ),
            (
                "sellar la 2 del celular",
                seal("phone", 2, Some(R0), &[], 0)
            ),
            ("cerrar", close("organizer", 1, &[])),
            ("extend", extend()),
        ],
    ));
    let drawn = after(&born, contract, &draw(1, R0));
    all.push((
        "con la 1 grabada",
        drawn.clone(),
        std::vec![
            ("sellar la 2", seal("organizer", 2, None, &[0, 2], 2)),
            (
                "sellar la 2 del celular",
                seal("phone", 2, Some(R0), &[], 1)
            ),
            ("cerrar con ausencias", close("phone", 1, &[1])),
        ],
    ));
    // La 2 entra 30 segundos antes de R1, y la toma.
    let two = after(
        &at(&drawn, R1_TIME - 30),
        contract,
        &seal("organizer", 2, None, &[0], 2),
    );
    let second = at(&two, R1_TIME);
    all.push((
        "con el segundo número nacido",
        second.clone(),
        std::vec![
            ("grabar la 2", draw(2, R1)),
            ("sellar la 3", seal("phone", 3, Some(R1), &[0], 0)),
            ("cerrar sin grabar", close("organizer", 2, &[])),
        ],
    ));
    // Pasó el plazo y la media hora: cierra cualquiera.
    let late = at(&two, R1_TIME + 1_800);
    all.push((
        "pasado el plazo",
        late.clone(),
        std::vec![
            ("cerrar de un ajeno", close("stranger", 2, &[])),
            ("cerrar", close("organizer", 2, &[])),
            ("grabar la 2", draw(2, R1)),
        ],
    ));
    all.push((
        "pasado el plazo, grabada",
        after(&late, contract, &draw(2, R1)),
        std::vec![
            ("cerrar con ausencias", close("organizer", 2, &[0, 1])),
            ("cerrar de un ajeno", close("stranger", 2, &[])),
        ],
    ));
    all
}

/// Cada pedido, simulado y mandado detrás de cada otro que pasa en ese momento: nunca toca una
/// entrada que no estaba en su lista, y contesta lo mismo que si pudiera tocarlas todas.
#[test]
fn a_call_never_needs_an_entry_its_simulation_did_not_list() {
    let (start, contract) = deployed();
    let mut pairs = 0;
    let mut turned = 0;
    for (moment, net, calls) in moments(&contract, &start) {
        let simulated: List<Ran> = calls
            .iter()
            .map(|(name, call)| {
                let r = run(&net, &contract, 0, call, None);
                assert!(r.answer.is_ok(), "{moment}, {name}: {:?}", r.answer);
                r
            })
            .collect();
        // Lo que puede entrar en el medio: nada, un ajeno que estira las vidas, o cualquiera de los pedidos.
        let mut between: List<(&str, Net)> = std::vec![
            ("nada", at(&net, net.ledger.timestamp + 5)),
            ("estirar", stretched(&at(&net, net.ledger.timestamp + 5))),
        ];
        for (name, call) in &calls {
            between.push((name, run(&net, &contract, 1, call, None).after));
        }
        for (before, net) in &between {
            for ((name, call), sim) in calls.iter().zip(&simulated) {
                let what = format!("{moment}: {name}, detrás de {before}");
                let free = run(net, &contract, 1, call, None);
                let listed = run(net, &contract, 1, call, Some(&sim.touched));
                assert!(listed.denied.is_empty(), "{what}: pidió algo que no estaba");
                assert_eq!(listed.answer, free.answer, "{what}");
                assert!(
                    listed.written.is_subset(&sim.written),
                    "{what}: cambió una entrada que solo iba a leer"
                );
                pairs += 1;
                turned += u32::from(free.answer.is_err());
            }
        }
    }
    std::println!("{pairs} pedidos con la lista cerrada, {turned} con un error del contrato");
    // Que la prueba vea las dos cosas: pedidos que pasan igual y pedidos que otro dejó sin efecto.
    assert!(pairs > 80 && turned > 20 && turned < pairs);
}

/// Que la prueba de arriba se daría cuenta: sin una de las entradas que lee, la llamada se corta
/// entera, como en la red.
#[test]
fn a_missing_entry_in_the_list_cuts_the_call() {
    let (start, contract) = deployed();
    let (_, net, calls) = moments(&contract, &start).remove(1);
    for (name, call) in &calls {
        let sim = run(&net, &contract, 0, call, None);
        let mut cut = 0;
        for key in &sim.touched {
            let mut list = sim.touched.clone();
            list.remove(key);
            // Una entrada fuera de la lista no es un error que el contrato pueda atender: el entorno de
            // pruebas la vuelve un pánico, o corta la llamada si no llegó a empezar.
            let one_less = AssertUnwindSafe(|| run(&net, &contract, 1, call, Some(&list)));
            match catch_unwind(one_less) {
                Err(_) => cut += 1,
                Ok(r) if !r.denied.is_empty() => {
                    assert!(
                        r.answer.is_err(),
                        "{name}: pasó con una entrada que faltaba"
                    );
                    cut += 1;
                }
                // La única que no se lee antes es la que nace en esta llamada: la red la frena al escribirla.
                Ok(r) => assert!(
                    r.written.contains(key) && !net.entries.contains_key(key),
                    "{name}: nadie notó que faltaba una entrada"
                ),
            }
        }
        // La instancia y el código los lee toda llamada.
        assert!(cut >= 2, "{name}: {cut}");
    }
}
