//! La medida del peor caso (`docs/protocolo-v3.md` §7.4 y §15.4), contra los límites de una
//! transacción en la red principal.
//!
//! Mide el contrato como Rust nativo, que no cuenta la ejecución del WASM, y el WASM compilado
//! en la máquina virtual de Soroban, que es lo que paga la red. El WASM es el que se subiría: el
//! de `stellar contract build` del CLI 30, optimizado. Desde la carpeta del contrato:
//!
//! ```text
//! stellar contract build
//! cargo test peor_caso -- --nocapture
//! ```
//!
//! La prueba lee `target/wasm32v1-none/release/tinkazo_raffle_v3.wasm`, u otro archivo si lo
//! nombra `TINKAZO_V3_WASM`. Si no puede leer el WASM, falla: no pasa en verde midiendo solo el
//! contrato nativo.
//!
//! El estado del peor caso se arma escribiendo directo en el almacenamiento del contrato: llegar
//! a la tanda 64 con llamadas de verdad pediría una firma de drand por tanda.
extern crate std;

use crate::testutil::*;
use crate::*;
use crate::{lines::Lines, select};
use soroban_sdk::{
    testutils::{
        Address as _, EnvTestConfig, HostError, Ledger as _, SnapshotSource, SnapshotSourceInput,
    },
    xdr::{AccountId, LedgerEntry, LedgerKey, ScAddress, ScVal},
    Address, BytesN, Env, String, Vec,
};
use std::{
    cell::RefCell,
    collections::{BTreeMap, BTreeSet},
    rc::Rc,
    string::String as Text,
};

/// Los límites de una transacción en la red principal, leídos el 3 de diciembre de 2026 en
/// el protocolo 30 (documentación de Stellar, «Resource Limits & Fees»).
const TX_INSTRUCTIONS: i64 = 400_000_000;
const TX_MEMORY: i64 = 41_943_040;
const TX_FOOTPRINT_ENTRIES: u32 = 400;
const TX_WRITE_ENTRIES: u32 = 200;
const TX_WRITE_BYTES: u32 = 132_096;
const TX_EVENTS_BYTES: u32 = 16_384;
const TX_DISK_READ_BYTES: u32 = 200_000;
const ENTRY_BYTES: u32 = 65_536;

/// Las vidas de la red principal (mismo día): se fijan antes de registrar el contrato.
pub(crate) fn mainnet_env(now: u64) -> Env {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    env.mock_all_auths();
    // El estado del peor caso se escribe a mano, y esa escritura también se mide: los límites
    // de la red se comprueban abajo, llamada por llamada (`require_within_limits`).
    env.cost_estimate().disable_resource_limits();
    env.cost_estimate().budget().reset_unlimited();
    env.ledger().with_mut(|l| {
        l.timestamp = now;
        l.sequence_number = 60_000_000;
        l.min_persistent_entry_ttl = 2_073_600;
        l.min_temp_entry_ttl = 17_280;
        l.max_entry_ttl = 3_110_400;
    });
    env
}

fn register(env: &Env, wasm: Option<&[u8]>) -> Address {
    match wasm {
        Some(bytes) => env.register(bytes, (FIRST_ROOM,)),
        None => env.register(TinkazoRaffleV3, (FIRST_ROOM,)),
    }
}

#[derive(Debug)]
pub(crate) struct Measure {
    pub(crate) what: &'static str,
    pub(crate) instructions: i64,
    memory: i64,
    read_entries: u32,
    write_entries: u32,
    disk_read_bytes: u32,
    write_bytes: u32,
    events_bytes: u32,
    /// Lo que ocupa el valor devuelto: la red lo cuenta en el mismo tope que los avisos.
    returned: u32,
    pub(crate) largest_entry: u32,
    fee: i64,
    rent: i64,
}

pub(crate) fn measure(env: &Env, what: &'static str, largest_entry: u32) -> Measure {
    let r = env.cost_estimate().resources();
    let f = env.cost_estimate().fee();
    Measure {
        what,
        instructions: r.instructions,
        memory: r.mem_bytes,
        read_entries: r.disk_read_entries + r.memory_read_entries,
        write_entries: r.write_entries,
        disk_read_bytes: r.disk_read_bytes,
        write_bytes: r.write_bytes,
        events_bytes: r.contract_events_size_bytes,
        returned: 0,
        largest_entry,
        fee: f.total,
        rent: f.persistent_entry_rent + f.temporary_entry_rent,
    }
}

pub(crate) fn entry_size<T: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, v: T) -> u32 {
    use soroban_sdk::xdr::ToXdr;
    let val: soroban_sdk::Val = v.into_val(env);
    val.to_xdr(env).len()
}

fn meta160(env: &Env) -> String {
    String::from_str(env, &"ñ".repeat(80))
}

fn lines(env: &Env, it: impl Iterator<Item = u32>) -> Vec<u32> {
    let mut v = Vec::new(env);
    for x in it {
        v.push_back(x);
    }
    v
}

/// Un evento de 12 horas con cinco aparatos, el texto de 160 bytes y la vida más larga.
fn big_setup(env: &Env, now: u64, flags: u32) -> Setup {
    let mut devices = Vec::new(env);
    for strkey in [
        "GCXSAAI4C7RL24GURUWHNRBZB7BINKSVK6XVMTCOM76KNLFE6DNIYK4A",
        "GBEBEJWZHUXWXRTXSS5BN4SDAD6E4EUUNJ2U6RKLBLPJSR5LJYRFOOPV",
        "GB6LHH6XV7SHZCLBLTQJB3TQZJWMM2JQGPEL44HEDXGNVYZ5QC5DXXGY",
        "CDMID4PXJD2BRGNHFLZL5IOVV56Y6JQH5BQMX66NA2HHTCQL5NC5D7BU",
    ] {
        devices.push_back(Address::from_str(env, strkey));
    }
    devices.push_back(Address::generate(env));
    Setup {
        devices,
        flags,
        max_batches: 0,
        not_before: 0,
        ends_at: now + 12 * 3_600,
        tail_days: 30,
        list_lock: ListLock::Unannounced,
        terms: program(env),
        meta: meta160(env),
    }
}

/// La organizadora de las medidas: una cuenta de los casos que no es ninguno de los aparatos.
fn organizer(env: &Env) -> Address {
    Address::from_str(
        env,
        "GBO4ND5UQ6OPBMBMNG3SHMFNIGKZQFDFUWW7AO4ATB6ORLESY6VXOMUD",
    )
}

/// `open` con la tanda 1 más grande: cinco aparatos, los dos textos de 160 bytes, la clave
/// durable y 300 lugares.
fn measure_open(wasm: Option<&[u8]>) -> Measure {
    let env = mainnet_env(T0);
    let contract = register(&env, wasm);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let org = organizer(&env);
    let first = FirstBatch {
        add_count: 2_000,
        add_hash: b32(&env, V2_HASH),
        retire: Vec::new(&env),
        absent: Vec::new(&env),
        prizes: 300,
        alternates: 0,
        pool: Pool::Everyone,
        when: When::Now(30),
        program: program(&env),
        meta: meta160(&env),
    };
    let key = BytesN::from_array(&env, &[3; 32]);
    let setup = big_setup(&env, T0, DURABLE_KEY | EVERYONE_ROUNDS);
    let r = c.open(&org, &key, &setup, &Some(first), &(T0 + 240));
    let mut m = measure(&env, "open con la tanda 1", 0);
    m.returned = entry_size(&env, r.clone());
    m.largest_entry = entry_size(&env, c.get_event(&r.id).unwrap());
    m
}

/// Escribe un evento a mano: `batches` tandas, todas grabadas con 300 lugares salvo la última,
/// que tiene 1 premio y 299 suplentes sin grabar, ronda `R0`, y `W`, `Re` como se pidan. La
/// lista tiene 2.000 líneas.
fn write_state(
    env: &Env,
    contract: &Address,
    id: &BytesN<32>,
    batches: u32,
    won: &[u32],
    retired: &[u32],
) {
    write_state_with(
        env,
        contract,
        id,
        batches,
        won,
        retired,
        2_000,
        &b32(env, V2_HASH),
    );
}

/// `write_state` con la cantidad de líneas y la huella que se pidan.
#[allow(clippy::too_many_arguments)]
fn write_state_with(
    env: &Env,
    contract: &Address,
    id: &BytesN<32>,
    batches: u32,
    won: &[u32],
    retired: &[u32],
    count: u32,
    commitment: &BytesN<32>,
) {
    let org = organizer(env);
    env.as_contract(contract, || {
        let st = env.storage().temporary();
        let event = Event {
            organizer: org.clone(),
            key: BytesN::from_array(env, &[3; 32]),
            opened_at: T0,
            room: FIRST_ROOM,
            devices: big_setup(env, T0, 0).devices,
            flags: 0,
            max_batches: 64,
            not_before: 0,
            ends_at: T0 + 12 * 3_600,
            tail_days: 30,
            list_lock: ListLock::Unannounced,
            terms: program(env),
            meta: meta160(env),
            closed: false,
            batches,
            count,
            commitment: commitment.clone(),
            won: Lines::from_distinct(won).unwrap().pack(env),
            retired: Lines::from_distinct(retired).unwrap().pack(env),
        };
        st.set(&DataKey::Event(id.clone()), &event);
        for b in 1..=batches {
            let last = b == batches;
            st.set(
                &DataKey::Batch(id.clone(), b),
                &Batch {
                    round: R0,
                    count,
                    commitment: commitment.clone(),
                    prizes: if last { 1 } else { 300 },
                    alternates: if last { 299 } else { 0 },
                    pool: Pool::Remaining,
                    randomness: if last { None } else { Some(program(env)) },
                    selected: if last {
                        None
                    } else {
                        Some(lines(env, 1_000..1_300))
                    },
                },
            );
        }
        // Cada sello anterior ya estiró todo el evento hasta la misma hora: `ends_at` más 30
        // días. Así la medida solo paga lo que agrega este sello, como en la red.
        let now = env.ledger().timestamp();
        let ttl = ledgers_for(T0 + 12 * 3_600 + 30 * 86_400 - now, env.storage().max_ttl());
        st.extend_ttl(&DataKey::Event(id.clone()), ttl, ttl);
        for b in 1..=batches {
            st.extend_ttl(&DataKey::Batch(id.clone(), b), ttl, ttl);
        }
    });
}

/// `draw` con 300 lugares y 724 afuera, lo más que deja el tope (`724 + 300 = 1.024`), todos
/// afuera por debajo de las posiciones para que cada vuelta a la línea los recorra enteros.
fn measure_draw(wasm: Option<&[u8]>) -> Measure {
    measure_draw_with(wasm, 724)
}

fn measure_draw_with(wasm: Option<&[u8]>, out_len: u32) -> Measure {
    let env = mainnet_env(R0_TIME);
    let contract = register(&env, wasm);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let id = BytesN::from_array(&env, &ID);
    let retired: std::vec::Vec<u32> = (0..out_len).collect();
    write_state(&env, &contract, &id, 1, &[], &retired);
    let selected = c.draw(&id, &1, &beacon_signature(&env, R0));
    let mut m = measure(&env, "draw, 300 lugares y 724 afuera", 0);
    m.returned = entry_size(&env, selected.clone());
    assert_eq!(selected.len(), 300);
    assert!(selected.iter().all(|x| x >= out_len));
    m.largest_entry = entry_size(&env, c.get_batch(&id, &1).unwrap());
    m
}

/// Cuántas vueltas da la cuenta de §7.2 hasta juntar `places` posiciones distintas: una vuelta
/// es un SHA-256. Es la misma cuenta de `select::walk`.
fn rounds_of_walk(
    env: &Env,
    randomness: &BytesN<32>,
    commitment: &BytesN<32>,
    m: u32,
    k: u32,
) -> u32 {
    let mut positions = [0u32; select::MAX_PLACES];
    select::walk(env, randomness, commitment, m, k, &mut positions);
    let mut pre = [0u8; 68];
    pre[..32].copy_from_slice(&randomness.to_array());
    pre[32..64].copy_from_slice(&commitment.to_array());
    let mut taken = std::vec![false; m as usize];
    let (mut found, mut ctr) = (0u32, 0u32);
    while found < k {
        pre[64..].copy_from_slice(&ctr.to_be_bytes());
        let h: [u8; 32] = env
            .crypto()
            .sha256(&soroban_sdk::Bytes::from_array(env, &pre))
            .to_array();
        let p = (u64::from_be_bytes(h[..8].try_into().unwrap()) % m as u64) as usize;
        if !taken[p] {
            assert_eq!(positions[found as usize], p as u32);
            taken[p] = true;
            found += 1;
        }
        ctr += 1;
    }
    ctr
}

/// El número de los eventos que se escriben a mano para medir.
const ID: [u8; 32] = [9; 32];

/// La semilla de `R0` y, entre 64 huellas de lista, la que más vueltas le pide a la cuenta en la
/// tanda `batch` con `m` que pueden salir y `k` lugares: el peor caso de una tanda con los lugares
/// justos.
fn worst_commitment(batch: u32, m: u32, k: u32) -> ([u8; 32], u32) {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let randomness = b32(
        &env,
        "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829",
    );
    let mut worst = (0u32, [0u8; 32]);
    for i in 0..64u32 {
        let h: [u8; 32] = env
            .crypto()
            .sha256(&soroban_sdk::Bytes::from_array(&env, &i.to_be_bytes()))
            .to_array();
        let id = BytesN::from_array(&env, &ID);
        let chosen_with = draw_hash(&env, &id, batch, &BytesN::from_array(&env, &h));
        let rounds = rounds_of_walk(&env, &randomness, &chosen_with, m, k);
        if rounds > worst.0 {
            worst = (rounds, h);
        }
    }
    (worst.1, worst.0)
}

/// `draw` con los lugares justos: 300 lugares y `eligible` que pueden salir (300 o 301), con
/// todo el resto afuera hasta los 1.024, y la huella que más vueltas pide entre 64. Es el peor
/// caso de la cuenta: con tantos que pueden salir como lugares, los repetidos son muchos.
fn measure_draw_tight(wasm: Option<&[u8]>, eligible: u32, what: &'static str) -> Measure {
    let out_len = MAX_OUT - MAX_PLACES;
    let (commitment, rounds) = worst_commitment(1, eligible, MAX_PLACES);
    let env = mainnet_env(R0_TIME);
    let commitment = BytesN::from_array(&env, &commitment);
    let contract = register(&env, wasm);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let id = BytesN::from_array(&env, &ID);
    let retired: std::vec::Vec<u32> = (0..out_len).collect();
    write_state_with(
        &env,
        &contract,
        &id,
        1,
        &[],
        &retired,
        out_len + eligible,
        &commitment,
    );
    let selected = c.draw(&id, &1, &beacon_signature(&env, R0));
    let mut m = measure(&env, what, 0);
    m.returned = entry_size(&env, selected.clone());
    std::println!("  ({what}: {rounds} vueltas de la cuenta)");
    assert_eq!(selected.len(), MAX_PLACES);
    assert!(selected.iter().all(|x| x >= out_len));
    m.largest_entry = entry_size(&env, c.get_batch(&id, &1).unwrap());
    m
}

/// Un sello que falla después de grabar la tanda anterior con su firma, con los lugares justos
/// (300 de 300) y la huella que más vueltas pide, y que trae `n` retiros. Con 1.024, lo más que
/// vale como declaración, los ordena y falla en el tope de afuera. Con más, la lista se rechaza
/// sin recorrerla. La tanda 2 suma las líneas que hacen falta para que todos los retiros existan.
fn measure_failing_seal_with_prev(wasm: Option<&[u8]>, n: u32, what: &'static str) -> Measure {
    let (commitment, _) = worst_commitment(1, MAX_PLACES, MAX_PLACES);
    let env = mainnet_env(R0_TIME);
    let commitment = BytesN::from_array(&env, &commitment);
    let contract = register(&env, wasm);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let id = BytesN::from_array(&env, &ID);
    write_state_with(&env, &contract, &id, 1, &[], &[], MAX_PLACES, &commitment);
    let args = SealArgs {
        valid_until: R0_TIME + 240,
        add_count: n - MAX_PLACES,
        add_hash: program(&env),
        retire: lines(&env, (0..n).rev()),
        absent: Vec::new(&env),
        prizes: 1,
        alternates: 0,
        pool: Pool::Remaining,
        when: When::Now(30),
        program: program(&env),
        meta: meta160(&env),
        prev_signature: Some(beacon_signature(&env, R0)),
    };
    let r = c.try_seal(&organizer(&env), &id, &2, &args);
    let mut m = measure(&env, what, 0);
    let want = if n > MAX_OUT {
        Error::BadDeclaration
    } else {
        Error::LimitExceeded
    };
    assert_eq!(r, Err(Ok(want)));
    // Una llamada que falla no cambia nada: la anterior sigue sin grabar.
    assert!(c.get_batch(&id, &1).unwrap().selected.is_none());
    m.largest_entry = entry_size(&env, c.get_event(&id).unwrap());
    m
}

/// Los argumentos del sello de la tanda 64 que graba la 63, con `added` líneas nuevas.
fn last_seal_args(env: &Env, added: u32, far: bool) -> SealArgs {
    SealArgs {
        valid_until: R0_TIME + 240,
        add_count: added,
        add_hash: program(env),
        retire: Vec::new(env),
        absent: lines(env, 0..299),
        prizes: 300,
        alternates: 0,
        pool: Pool::Remaining,
        when: if far {
            When::At(drand::round_at(R0_TIME + MAX_LEAD))
        } else {
            When::Now(30)
        },
        program: program(env),
        meta: meta160(env),
        prev_signature: Some(beacon_signature(env, R0)),
    }
}

/// `seal` de la tanda 64, lo más grande que acepta: graba la 63 con su firma (300 lugares y 424
/// afuera), declara 299 ausencias, suma nombres, lleva el texto de 160 bytes, deja `W ∪ Re` en
/// 724 con 300 lugares nuevos (1.024 justos) y estira la vida de las 64 tandas. `tight` es la
/// llamada más cara que sale bien: la 63 tiene los lugares justos (300 que pueden salir) y la
/// huella que más vueltas pide.
/// Con `far`, su ronda está escrita a 45 días: estira la vida del evento y de sus 64 tandas.
fn measure_seal(wasm: Option<&[u8]>, tight: bool, far: bool, what: &'static str) -> Measure {
    let (count, commitment, added) = if tight {
        (
            424 + MAX_PLACES,
            worst_commitment(63, MAX_PLACES, MAX_PLACES).0,
            300,
        )
    } else {
        (2_000, hex(V2_HASH).try_into().unwrap(), 5)
    };
    let env = mainnet_env(R0_TIME);
    let contract = register(&env, wasm);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let id = BytesN::from_array(&env, &ID);
    let retired: std::vec::Vec<u32> = (0..423).collect();
    write_state_with(
        &env,
        &contract,
        &id,
        63,
        &[count - 1],
        &retired,
        count,
        &BytesN::from_array(&env, &commitment),
    );
    let org = organizer(&env);
    let round = c.seal(&org, &id, &64, &last_seal_args(&env, added, far));
    let mut m = measure(&env, what, 0);
    m.returned = entry_size(&env, round);
    let e = c.get_event(&id).unwrap();
    assert_eq!(
        Lines::unpack(&e.won).len() + Lines::unpack(&e.retired).len(),
        724
    );
    m.largest_entry = entry_size(&env, e).max(entry_size(&env, c.get_batch(&id, &63).unwrap()));
    m
}

/// `close` que declara ausentes a todos los lugares de la última tanda, uno detrás de otro, con el
/// evento lleno (1.024 afuera): cada premio busca a su suplente desde el último, que es lo que más
/// recorre `absences::resolve`.
fn measure_close(wasm: Option<&[u8]>, prizes: u32, alternates: u32, what: &'static str) -> Measure {
    let env = mainnet_env(R0_TIME);
    let contract = register(&env, wasm);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let id = BytesN::from_array(&env, &ID);
    let retired: std::vec::Vec<u32> = (0..724).collect();
    write_state(&env, &contract, &id, 1, &[], &retired);
    env.as_contract(&contract, || {
        let st = env.storage().temporary();
        let key = DataKey::Batch(id.clone(), 1);
        let mut b: Batch = st.get(&key).unwrap();
        b.prizes = prizes;
        b.alternates = alternates;
        b.randomness = Some(program(&env));
        b.selected = Some(lines(&env, 1_000..1_000 + prizes + alternates));
        st.set(&key, &b);
    });
    // El último premio, y después cada suplente que lo va cubriendo, hasta que se acaban.
    let absent = lines(
        &env,
        core::iter::once(prizes - 1).chain(prizes..prizes + alternates),
    );
    assert_eq!(absent.len(), alternates + 1);
    c.close(&organizer(&env), &id, &T0, &1, &absent);
    let mut m = measure(&env, what, 0);
    let e = c.get_event(&id).unwrap();
    assert!(e.closed);
    m.largest_entry = entry_size(&env, e);
    m
}

/// `extend` cuando la instancia y el código están por vencer: es toda renta.
fn measure_extend(wasm: Option<&[u8]>) -> Measure {
    let env = mainnet_env(T0);
    let contract = register(&env, wasm);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    env.ledger().with_mut(|l| l.sequence_number += 2_073_000);
    c.extend();
    measure(&env, "extend, con la vida por terminar", 0)
}

/// `seal` de la tanda 2 con 1.022 retiros sobre una lista de 20.000, lo más que entra: `W` tiene
/// la ganadora de la tanda 1 y la tanda 2 tiene un lugar.
fn measure_retire(wasm: Option<&[u8]>) -> Measure {
    let env = mainnet_env(R0_TIME);
    let contract = register(&env, wasm);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let id = BytesN::from_array(&env, &ID);
    write_state(&env, &contract, &id, 1, &[], &[]);
    // La tanda 1 ya grabada, con un premio: la línea 19.999.
    env.as_contract(&contract, || {
        let st = env.storage().temporary();
        let key = DataKey::Batch(id.clone(), 1);
        let mut b: Batch = st.get(&key).unwrap();
        b.prizes = 1;
        b.alternates = 0;
        b.selected = Some(lines(&env, 19_999..20_000));
        st.set(&key, &b);
        let ekey = DataKey::Event(id.clone());
        let mut e: Event = st.get(&ekey).unwrap();
        e.count = 20_000;
        st.set(&ekey, &e);
    });
    let args = SealArgs {
        valid_until: R0_TIME + 240,
        add_count: 0,
        add_hash: zero32(&env),
        // De mayor a menor, para que el orden cueste.
        retire: lines(&env, (0..1_022).rev()),
        absent: Vec::new(&env),
        prizes: 1,
        alternates: 0,
        pool: Pool::Remaining,
        when: When::Now(30),
        program: program(&env),
        meta: meta160(&env),
        prev_signature: None,
    };
    c.seal(&organizer(&env), &id, &2, &args);
    let mut m = measure(&env, "seal 2, 1.022 retiros", 0);
    m.largest_entry = entry_size(&env, c.get_event(&id).unwrap());
    m
}

/// Los dos avisos más grandes de un sello en la misma llamada: `Sealed` con 1.022 retiros, lo
/// más que deja `W ∪ Re`, y `Drawn` de la tanda anterior, grabada con su firma, con 300 lugares.
fn measure_retire_and_drawn(wasm: Option<&[u8]>) -> Measure {
    let env = mainnet_env(R0_TIME);
    let contract = register(&env, wasm);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let id = BytesN::from_array(&env, &ID);
    // La tanda 1 sin grabar: 1 premio y 299 suplentes, nadie afuera.
    write_state(&env, &contract, &id, 1, &[], &[]);
    let args = SealArgs {
        valid_until: R0_TIME + 240,
        add_count: 0,
        add_hash: zero32(&env),
        // El premio de la anterior y 1.022 retiros, con 1 lugar nuevo, son a lo sumo 1.024.
        retire: lines(&env, (978..2_000).rev()),
        absent: Vec::new(&env),
        prizes: 1,
        alternates: 0,
        pool: Pool::Remaining,
        when: When::Now(30),
        program: program(&env),
        meta: meta160(&env),
        prev_signature: Some(beacon_signature(&env, R0)),
    };
    let r = c.try_seal(&organizer(&env), &id, &2, &args);
    let mut m = measure(&env, "seal 2, retiros y Drawn de 300", 0);
    assert!(matches!(r, Ok(Ok(_))), "{r:?}");
    let e = c.get_event(&id).unwrap();
    assert_eq!(Lines::unpack(&e.retired).len(), 1_022);
    assert_eq!(c.get_batch(&id, &1).unwrap().selected.unwrap().len(), 300);
    m.largest_entry = entry_size(&env, e).max(entry_size(&env, c.get_batch(&id, &1).unwrap()));
    m
}

/// Los avisos más grandes que puede publicar una llamada, sumando lo que devuelve: un sello que graba
/// la anterior con su firma (`Drawn` con 300 lugares), declara ausentes a los 300, uno detrás de
/// otro, y retira 1.023 líneas, que incluyen a esos mismos 300. Quien ya está en `W` no suma otra vez,
/// así que con un lugar nuevo son 1.024 afuera justos.
fn measure_biggest_notices(wasm: Option<&[u8]>) -> Measure {
    let env = mainnet_env(R0_TIME);
    let contract = register(&env, wasm);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let id = BytesN::from_array(&env, &ID);
    write_state(&env, &contract, &id, 1, &[], &[]);
    let list = b32(&env, V2_HASH);
    let seed = drand::randomness(&env, &drand::compress_g1(&env, &beacon_signature(&env, R0)));
    let chosen = to_std(&select::select(
        &env,
        &seed,
        &draw_hash(&env, &id, 1, &list),
        2_000,
        &[],
        MAX_PLACES,
    ));
    let mut retire: std::vec::Vec<u32> = (0..2_000).filter(|x| !chosen.contains(x)).collect();
    retire.truncate(723);
    retire.extend(&chosen);
    retire.sort_unstable();
    retire.reverse();
    assert_eq!(retire.len(), 1_023);
    let args = SealArgs {
        valid_until: R0_TIME + 240,
        add_count: 5,
        add_hash: program(&env),
        retire: lines(&env, retire.into_iter()),
        absent: lines(&env, 0..MAX_PLACES),
        prizes: 1,
        alternates: 0,
        pool: Pool::Remaining,
        // Una ronda escrita ocupa 4 bytes más que un margen.
        when: When::At(drand::round_at(R0_TIME + MAX_LEAD)),
        program: program(&env),
        meta: meta160(&env),
        prev_signature: Some(beacon_signature(&env, R0)),
    };
    let r = c.try_seal(&organizer(&env), &id, &2, &args);
    let mut m = measure(&env, "seal 2, los avisos más grandes", 0);
    let Ok(Ok(round)) = r else {
        panic!("{r:?}");
    };
    m.returned = entry_size(&env, round);
    let e = c.get_event(&id).unwrap();
    assert_eq!(Lines::unpack(&e.retired).len(), 1_023);
    assert_eq!(Lines::unpack(&e.won).len(), 300);
    m.largest_entry = entry_size(&env, e).max(entry_size(&env, c.get_batch(&id, &1).unwrap()));
    std::println!(
        "  (los avisos más grandes: {} bytes y {} de lo que devuelve, de {TX_EVENTS_BYTES})",
        m.events_bytes,
        m.returned
    );
    m
}

/// Una noche común: abrir con la tanda 1 (18 personas, 3 premios, 12 horas y 7 días de cola),
/// grabarla y sellar la siguiente con la firma de la anterior.
fn measure_typical(wasm: Option<&[u8]>) -> [Measure; 3] {
    let env = mainnet_env(T0);
    let contract = register(&env, wasm);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let org = organizer(&env);
    let first = FirstBatch {
        add_count: 18,
        add_hash: b32(&env, V2_HASH),
        retire: Vec::new(&env),
        absent: Vec::new(&env),
        prizes: 3,
        alternates: 0,
        pool: Pool::Remaining,
        when: When::Now(30),
        program: program(&env),
        meta: String::from_str(&env, "Tres premios"),
    };
    let mut setup = big_setup(&env, T0, 0);
    setup.devices = Vec::new(&env);
    setup.tail_days = 7;
    setup.meta = String::from_str(&env, "Noche de sorteos");
    let key = BytesN::from_array(&env, &[4; 32]);
    let id = c.open(&org, &key, &setup, &Some(first), &(T0 + 240)).id;
    let mut open = measure(&env, "común: open con la tanda 1", 0);
    open.largest_entry = entry_size(&env, c.get_event(&id).unwrap());
    env.ledger().set_timestamp(R0_TIME);
    c.draw(&id, &1, &beacon_signature(&env, R0));
    let mut draw = measure(&env, "común: draw de 3 premios", 0);
    draw.largest_entry = entry_size(&env, c.get_batch(&id, &1).unwrap());
    env.ledger().set_timestamp(R0_TIME + 60);
    let args = SealArgs {
        valid_until: R0_TIME + 300,
        add_count: 0,
        add_hash: zero32(&env),
        retire: Vec::new(&env),
        absent: Vec::new(&env),
        prizes: 1,
        alternates: 0,
        pool: Pool::Remaining,
        when: When::Now(30),
        program: program(&env),
        meta: String::from_str(&env, ""),
        prev_signature: None,
    };
    c.seal(&org, &id, &2, &args);
    let mut seal = measure(&env, "común: seal de la tanda 2", 0);
    seal.largest_entry = entry_size(&env, c.get_event(&id).unwrap());
    [open, draw, seal]
}

pub(crate) fn print(m: &[Measure], title: &str) {
    std::println!("\n{title}");
    std::println!(
        "{:<52} | {:>13} {:>11} | {:>5} {:>5} {:>9} {:>8} {:>8} {:>9} | {:>10} {:>10}",
        "llamada",
        "instrucciones",
        "memoria",
        "leídas",
        "escr.",
        "escritos",
        "avisos",
        "devuelve",
        "entrada",
        "comisión",
        "renta"
    );
    for x in m {
        std::println!(
            "{:<52} | {:>13} {:>11} | {:>5} {:>5} {:>9} {:>8} {:>8} {:>9} | {:>10} {:>10}",
            x.what,
            x.instructions,
            x.memory,
            x.read_entries,
            x.write_entries,
            x.write_bytes,
            x.events_bytes,
            x.returned,
            x.largest_entry,
            x.fee,
            x.rent
        );
    }
}

pub(crate) fn require_within_limits(m: &[Measure], where_: &str) {
    for x in m {
        let w = x.what;
        assert!(
            x.instructions < TX_INSTRUCTIONS,
            "{where_}, {w}: {} instrucciones",
            x.instructions
        );
        assert!(
            x.memory < TX_MEMORY,
            "{where_}, {w}: {} bytes de memoria",
            x.memory
        );
        assert!(
            x.read_entries + x.write_entries <= TX_FOOTPRINT_ENTRIES,
            "{where_}, {w}: entradas"
        );
        assert!(
            x.write_entries <= TX_WRITE_ENTRIES,
            "{where_}, {w}: entradas escritas"
        );
        assert!(
            x.disk_read_bytes <= TX_DISK_READ_BYTES,
            "{where_}, {w}: {} bytes leídos del disco",
            x.disk_read_bytes
        );
        assert!(
            x.write_bytes < TX_WRITE_BYTES,
            "{where_}, {w}: {} bytes escritos",
            x.write_bytes
        );
        assert!(
            x.events_bytes + x.returned < TX_EVENTS_BYTES,
            "{where_}, {w}: {} bytes de avisos y {} de lo que devuelve",
            x.events_bytes,
            x.returned
        );
        assert!(
            x.largest_entry < ENTRY_BYTES,
            "{where_}, {w}: una entrada de {} bytes",
            x.largest_entry
        );
    }
}

/// Las llamadas más caras de cada función, con el contrato nativo o con su WASM.
/// Todo lo caro a la vez, y sale bien: el sello de la tanda 64 graba la 63, que tiene los lugares
/// justos (150 premios y 150 suplentes de 300 que pueden salir) y la huella que más vueltas pide
/// entre 64, declara ausentes a los suplentes y a los premios en el orden que más recorre, retira
/// 1.023 líneas que son todas las que quedan afuera, deja 1.024 justas, y estira las 64 tandas hasta
/// una ronda escrita a 45 días.
fn measure_everything(wasm: Option<&[u8]>) -> Measure {
    let before = MAX_OUT - 1 - MAX_PLACES;
    let count = before + MAX_PLACES;
    let (commitment, rounds) = worst_commitment(63, MAX_PLACES, MAX_PLACES);
    let env = mainnet_env(R0_TIME);
    let contract = register(&env, wasm);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let id = BytesN::from_array(&env, &ID);
    let won: std::vec::Vec<u32> = (0..before).collect();
    let commitment = BytesN::from_array(&env, &commitment);
    write_state_with(&env, &contract, &id, 63, &won, &[], count, &commitment);
    env.as_contract(&contract, || {
        let st = env.storage().temporary();
        let key = DataKey::Batch(id.clone(), 63);
        let mut b: Batch = st.get(&key).unwrap();
        b.prizes = 150;
        b.alternates = 150;
        st.set(&key, &b);
    });
    let args = SealArgs {
        valid_until: R0_TIME + 240,
        add_count: 2,
        add_hash: program(&env),
        retire: lines(&env, (0..count).rev()),
        absent: lines(&env, core::iter::once(149).chain(150..300).chain(0..149)),
        prizes: 1,
        alternates: 0,
        pool: Pool::Remaining,
        when: When::At(drand::round_at(R0_TIME + MAX_LEAD)),
        program: program(&env),
        meta: meta160(&env),
        prev_signature: Some(beacon_signature(&env, R0)),
    };
    let r = c.try_seal(&organizer(&env), &id, &64, &args);
    let mut m = measure(&env, "seal 64, todo lo caro junto", 0);
    let Ok(Ok(round)) = r else {
        panic!("{r:?}");
    };
    m.returned = entry_size(&env, round);
    let e = c.get_event(&id).unwrap();
    assert_eq!(e.batches, 64);
    assert_eq!(Lines::unpack(&e.won).len(), 1_023);
    assert_eq!(Lines::unpack(&e.retired).len(), 1_023);
    let drawn = c.get_batch(&id, &63).unwrap();
    assert_eq!(drawn.selected.as_ref().unwrap().len(), 300);
    m.largest_entry = entry_size(&env, e).max(entry_size(&env, drawn));
    std::println!(
        "  (todo junto: {rounds} vueltas, {} bytes de avisos y {} de lo que devuelve)",
        m.events_bytes,
        m.returned
    );
    m
}

/// La red con sus entradas, que anota cuáles se le piden.
struct Asked {
    entries: BTreeMap<LedgerKey, (LedgerEntry, Option<u32>)>,
    asked: RefCell<BTreeSet<LedgerKey>>,
}

impl SnapshotSource for Asked {
    #[allow(clippy::type_complexity)]
    fn get(
        &self,
        key: &Rc<LedgerKey>,
    ) -> Result<Option<(Rc<LedgerEntry>, Option<u32>)>, HostError> {
        self.asked.borrow_mut().insert((**key).clone());
        let found = self.entries.get(&**key);
        Ok(found.map(|(e, until)| (Rc::new(e.clone()), *until)))
    }
}

/// Qué es una entrada, dicho como en `docs/deployments.md`.
fn name_of(key: &LedgerKey) -> Text {
    let data = match key {
        LedgerKey::Account(_) => return "la cuenta que firma".into(),
        LedgerKey::ContractCode(_) => return "el código".into(),
        LedgerKey::ContractData(d) => &d.key,
        other => panic!("una entrada que nadie esperaba: {other:?}"),
    };
    match data {
        ScVal::LedgerKeyContractInstance => return "la instancia".into(),
        ScVal::LedgerKeyNonce(_) => return "el nonce de su autorización".into(),
        ScVal::Vec(Some(v)) => match v.as_slice() {
            [ScVal::Symbol(s), ScVal::Bytes(_)] if s.0.as_slice() == b"Event" => {
                return "el evento".into()
            }
            [ScVal::Symbol(s), ScVal::Bytes(_), ScVal::U32(n)] if s.0.as_slice() == b"Batch" => {
                return std::format!("la tanda {n}")
            }
            _ => {}
        },
        _ => {}
    }
    panic!("una entrada que nadie esperaba: {data:?}")
}

/// Las entradas que toca el sello de la tanda 64 que graba la 63, por su nombre, y las que escribe.
/// Con `pays`, quien firma es la misma cuenta que paga la transacción.
fn entries_of_the_last_seal(wasm: &[u8], pays: bool) -> (BTreeSet<Text>, BTreeSet<Text>) {
    let env = mainnet_env(R0_TIME);
    let contract = register(&env, Some(wasm));
    let retired: std::vec::Vec<u32> = (0..423).collect();
    let id = BytesN::from_array(&env, &ID);
    write_state(&env, &contract, &id, 63, &[1_999], &retired);
    let name = contract.to_string();
    let mut raw = std::vec![0u8; name.len() as usize];
    name.copy_into_slice(&mut raw);
    let before: BTreeMap<_, _> = env
        .to_ledger_snapshot()
        .ledger_entries
        .into_iter()
        .map(|(key, (entry, until))| (*key, (*entry, until)))
        .collect();

    // El mismo momento, con una red que anota lo que se le pide desde acá.
    let source = Rc::new(Asked {
        entries: before,
        asked: RefCell::default(),
    });
    let mut env = Env::from_ledger_snapshot(SnapshotSourceInput {
        source: source.clone(),
        ledger_info: Some(env.ledger().get()),
        snapshot: None,
    });
    env.set_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    env.mock_all_auths();
    env.cost_estimate().disable_resource_limits();
    env.cost_estimate().budget().reset_unlimited();
    let org = organizer(&env);
    if pays {
        let ScAddress::Account(id) = ScAddress::from(&org) else {
            panic!("quien organiza es una cuenta");
        };
        let id: AccountId = id;
        env.host().set_source_account(id).unwrap();
    }
    let contract = Address::from_str(&env, core::str::from_utf8(&raw).unwrap());
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let id = BytesN::from_array(&env, &ID);
    c.seal(&org, &id, &64, &last_seal_args(&env, 5, false));
    let m = measure(&env, "seal 64, sus entradas", 0);

    // Las que se pidieron, y las que nacieron sin pedirse antes.
    let mut touched = source.asked.borrow().clone();
    let mut written = BTreeSet::new();
    for (key, (entry, _)) in env.to_ledger_snapshot().ledger_entries {
        if source.entries.get(&*key).is_none_or(|(e, _)| *e != *entry) {
            touched.insert((*key).clone());
            written.insert(name_of(&key));
        }
    }
    let named: BTreeSet<Text> = touched.iter().map(name_of).collect();
    assert_eq!(
        named.len(),
        touched.len(),
        "dos entradas con el mismo nombre"
    );
    // La cuenta del kit, que es la de la tabla.
    assert_eq!(named.len() as u32, m.read_entries);
    assert_eq!(written.len() as u32, m.write_entries);
    (named, written)
}

/// Lo que `docs/deployments.md` dice de las entradas del último sello, una por una.
#[test]
fn the_last_seal_touches_69_entries() {
    let wasm = compiled_wasm();
    let mut all: BTreeSet<Text> = (1..=64).map(|n| std::format!("la tanda {n}")).collect();
    all.extend(["el evento", "la instancia", "el código"].map(Text::from));
    let of_the_signer = ["la cuenta que firma", "el nonce de su autorización"].map(Text::from);
    let writes = ["el evento", "la tanda 63", "la tanda 64"].map(Text::from);

    // La cuenta que organiza paga la transacción: la red no le pide nada aparte.
    let (touched, written) = entries_of_the_last_seal(&wasm, true);
    assert_eq!(touched, all);
    assert_eq!(touched.len(), 67);
    assert_eq!(written, BTreeSet::from(writes.clone()));

    // Paga otra: se suman la cuenta que firma y el nonce, que nace en esta llamada.
    let (touched, written) = entries_of_the_last_seal(&wasm, false);
    all.extend(of_the_signer.clone());
    assert_eq!(touched, all);
    assert_eq!(touched.len(), 69);
    let mut writes = BTreeSet::from(writes);
    writes.insert(of_the_signer[1].clone());
    assert_eq!(written, writes);

    let doc = include_str!("../../../docs/deployments.md");
    assert!(doc.contains("toca **69 entradas** de las 400 que deja la huella: el evento, sus 64 tandas, la instancia, el código, la cuenta que firma y el nonce de su autorización."));
    assert!(doc.contains("esas dos no van y son 67."));
}

fn worst_cases(wasm: Option<&[u8]>) -> std::vec::Vec<Measure> {
    std::vec![
        measure_open(wasm),
        measure_seal(wasm, false, false, "seal 64, graba la 63"),
        measure_seal(wasm, true, false, "seal 64, graba la 63 con 300 justos"),
        measure_seal(wasm, true, true, "lo mismo, con su ronda a 45 días"),
        measure_retire(wasm),
        measure_retire_and_drawn(wasm),
        measure_biggest_notices(wasm),
        measure_everything(wasm),
        measure_failing_seal_with_prev(wasm, 1_024, "seal 2, 300 justos y 1.024 retiros (falla)",),
        measure_failing_seal_with_prev(wasm, 16_512, "seal 2, 300 justos y 16.512 retiros (falla)",),
        measure_draw(wasm),
        measure_draw_tight(wasm, 300, "draw, 300 lugares de 300"),
        measure_draw_tight(wasm, 301, "draw, 300 lugares de 301"),
        measure_close(wasm, 1, 299, "close, 1 premio y 299 suplentes ausentes"),
        measure_close(wasm, 150, 150, "close, 150 premios y 150 suplentes"),
        measure_extend(wasm),
    ]
}

#[test]
fn peor_caso() {
    // El WASM primero: si no está, la prueba falla antes de medir nada.
    let bytes = compiled_wasm();
    let native = worst_cases(None);
    print(
        &native,
        "Contrato como Rust nativo (no cuenta la ejecución del WASM)",
    );
    let typical = measure_typical(None);
    print(&typical, "Una noche común, como Rust nativo");
    require_within_limits(&typical, "nativo");
    require_within_limits(&native, "nativo");
    std::println!("\nWASM: {} bytes", bytes.len());
    let vm = worst_cases(Some(&bytes));
    print(
        &vm,
        "WASM en la máquina virtual de Soroban (lo que paga la red)",
    );
    let typical = measure_typical(Some(&bytes));
    print(&typical, "Una noche común, WASM");
    require_within_limits(&typical, "WASM");
    require_within_limits(&vm, "WASM");
}

/// La vuelta a la línea con 1.024 afuera, el techo de §7.4 si no hubiera lugares: la cuenta
/// sola, con el presupuesto del entorno.
#[test]
fn peor_caso_de_la_cuenta_con_1024_afuera() {
    let env = mainnet_env(T0);
    let out: std::vec::Vec<u32> = (0..1_024).collect();
    let mut budget = env.cost_estimate().budget();
    budget.reset_unlimited();
    let selected = select::select(
        &env,
        &b32(
            &env,
            "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829",
        ),
        &b32(&env, V2_HASH),
        2_000,
        &out,
        300,
    );
    assert_eq!(selected.len(), 300);
    std::println!(
        "\nla cuenta de 300 lugares con 1.024 afuera, como Rust nativo: {} instrucciones",
        budget.cpu_instruction_cost()
    );
}
