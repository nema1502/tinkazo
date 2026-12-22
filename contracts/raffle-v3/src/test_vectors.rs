//! El corredor de `docs/vectors-v3.json`: cada sección que le toca al contrato, y los eventos
//! paso por paso con la hora del bloque de cada paso. También que una tanda sola sin nadie
//! afuera elige lo mismo que la v2 con `docs/vectors.json`.
//!
//! Todos los casos corren tal como están en el archivo. Lo que se compara sale del contrato: lo
//! que devuelve cada llamada, lo que guarda y los avisos que publica, que tienen que ser los de
//! §9.3 campo por campo. Los dueños de cada premio y las ausencias salen de los avisos `sealed` y
//! `closed`, con la cuenta de §8.2 del contrato sobre los elegidos que guardó.
//!
//! Las secciones `program`, `participation_groups` y `canonical` son de la referencia: el
//! contrato no ve etiquetas ni nombres (§8.4, §8.5 y §2). De `program` el contrato solo mira que
//! la huella no sea cero, y eso lo prueban los eventos.
extern crate std;

use crate::testutil::*;
use crate::*;
use crate::{absences, drand, lines::Lines, select};
use serde_json::Value;
use soroban_sdk::{
    testutils::{Events as _, Ledger as _},
    xdr::{self, ToXdr},
    Address, Bytes, BytesN, Env, Event as _, IntoVal, String, Symbol, Val, Vec,
};

// ------------------------------------------------------------------ de los casos al contrato

fn s<'a>(v: &'a Value, k: &str) -> &'a str {
    v[k].as_str().unwrap_or_else(|| panic!("falta {k}"))
}

fn n32(v: &Value, k: &str) -> u32 {
    let x = v[k].as_u64().unwrap_or_else(|| panic!("falta {k}"));
    u32::try_from(x).unwrap_or_else(|_| panic!("{k} no entra en u32"))
}

/// Un u64 de los casos: un número, o texto decimal si pasa de 2^53 − 1 (§14).
pub(crate) fn u64_of(x: &Value) -> u64 {
    match x {
        Value::Number(n) => {
            let v = n.as_u64().unwrap_or_else(|| panic!("{x} no es un u64"));
            assert!(v < 1 << 53, "{v} pierde precisión: va como texto");
            v
        }
        Value::String(t) => t.parse().unwrap_or_else(|_| panic!("{t} no es un u64")),
        other => panic!("{other} no es un u64"),
    }
}

fn n64(v: &Value, k: &str) -> u64 {
    u64_of(&v[k])
}

fn lines_of(env: &Env, v: &Value) -> Vec<u32> {
    let mut out = Vec::new(env);
    for x in v.as_array().unwrap() {
        out.push_back(x.as_u64().unwrap() as u32);
    }
    out
}

#[track_caller]
fn std_lines(v: &Value) -> std::vec::Vec<u32> {
    v.as_array()
        .unwrap()
        .iter()
        .map(|x| x.as_u64().unwrap() as u32)
        .collect()
}

fn pool_of(v: &Value) -> Pool {
    match v.as_str().unwrap() {
        "remaining" => Pool::Remaining,
        "everyone" => Pool::Everyone,
        other => panic!("pool desconocido {other}"),
    }
}

fn when_of(v: &Value) -> When {
    if let Some(m) = v.get("now") {
        When::Now(m.as_u64().unwrap() as u32)
    } else {
        When::At(u64_of(&v["at"]))
    }
}

fn first_of(env: &Env, f: &Value) -> FirstBatch {
    FirstBatch {
        add_count: n32(f, "add_count"),
        add_hash: b32(env, s(f, "add_hash")),
        retire: lines_of(env, &f["retire"]),
        absent: lines_of(env, &f["absent"]),
        prizes: n32(f, "prizes"),
        alternates: n32(f, "alternates"),
        pool: pool_of(&f["pool"]),
        when: when_of(&f["when"]),
        program: b32(env, s(f, "program")),
        meta: String::from_str(env, s(f, "meta")),
    }
}

fn seal_of(env: &Env, v: &Value) -> SealArgs {
    let f = first_of(env, v);
    SealArgs {
        valid_until: n64(v, "valid_until"),
        add_count: f.add_count,
        add_hash: f.add_hash,
        retire: f.retire,
        absent: f.absent,
        prizes: f.prizes,
        alternates: f.alternates,
        pool: f.pool,
        when: f.when,
        program: f.program,
        meta: f.meta,
        prev_signature: v
            .get("prev_signature")
            .and_then(|p| p.as_str())
            .map(|p| b96(env, p)),
    }
}

/// La tanda 1 de una apertura, como un sello de la organizadora con la hora límite de la
/// apertura (§5.2).
fn seal_of_first(f: &FirstBatch, valid_until: u64) -> SealArgs {
    SealArgs {
        valid_until,
        add_count: f.add_count,
        add_hash: f.add_hash.clone(),
        retire: f.retire.clone(),
        absent: f.absent.clone(),
        prizes: f.prizes,
        alternates: f.alternates,
        pool: f.pool,
        when: f.when,
        program: f.program.clone(),
        meta: f.meta.clone(),
        prev_signature: None,
    }
}

fn lock_of(env: &Env, l: &Value) -> ListLock {
    if l.is_null() {
        ListLock::Unannounced
    } else {
        ListLock::Announced(b32(env, s(l, "hash")), n32(l, "count"))
    }
}

fn setup_of(env: &Env, o: &Value) -> Setup {
    let mut devices = Vec::new(env);
    for d in o["devices"].as_array().unwrap() {
        devices.push_back(Address::from_str(env, d.as_str().unwrap()));
    }
    Setup {
        devices,
        flags: n32(o, "flags"),
        max_batches: n32(o, "max_batches"),
        not_before: n64(o, "not_before"),
        ends_at: n64(o, "ends_at"),
        tail_days: n32(o, "tail_days"),
        list_lock: lock_of(env, &o["list_lock"]),
        terms: b32(env, s(o, "terms")),
        meta: String::from_str(env, s(o, "meta")),
    }
}

/// El resultado de un paso, como lo dicen los casos.
#[derive(Debug, PartialEq)]
pub(crate) enum Outcome {
    Ok,
    Error(u32),
    /// El error 8, o la llamada cortada.
    Rejected,
}

fn outcome_of<T, C: core::fmt::Debug>(
    r: &Result<Result<T, C>, Result<Error, soroban_sdk::InvokeError>>,
) -> Outcome {
    match r {
        Ok(Ok(_)) => Outcome::Ok,
        Ok(Err(c)) => panic!("no se pudo leer la respuesta: {c:?}"),
        Err(Ok(e)) => Outcome::Error(*e as u32),
        Err(Err(_)) => Outcome::Rejected,
    }
}

fn expected_of(expect: &Value) -> Outcome {
    if expect.get("rejected").is_some() {
        Outcome::Rejected
    } else if expect.get("error").is_some() {
        Outcome::Error(n32(expect, "code"))
    } else {
        assert_eq!(expect["ok"], true);
        Outcome::Ok
    }
}

fn matches(got: &Outcome, want: &Outcome) -> bool {
    match (got, want) {
        // Rechazar es dar el error 8 o cortar la llamada (§10).
        (Outcome::Error(8), Outcome::Rejected) => true,
        _ => got == want,
    }
}

/// Quiénes no pueden salir en una tanda, como los dejó su sello: `Re`, o `W ∪ Re`.
fn out_of(event: &Event, pool: Pool) -> std::vec::Vec<u32> {
    let retired = Lines::unpack(&event.retired);
    let out = match pool {
        Pool::Everyone => retired,
        Pool::Remaining => Lines::union(&Lines::unpack(&event.won), &retired).unwrap(),
    };
    out.as_slice().to_vec()
}

// ------------------------------------------------------------------ los avisos (§9.3)

/// Los avisos que publicó la última llamada, en orden.
fn published(env: &Env) -> std::vec::Vec<xdr::ContractEvent> {
    env.events().all().events().to_vec()
}

/// Un campo del dato de un aviso, que va como mapa con los nombres de §9.3.
fn data_field(e: &xdr::ContractEvent, name: &str) -> xdr::ScVal {
    let xdr::ContractEventBody::V0(body) = &e.body;
    let xdr::ScVal::Map(Some(map)) = &body.data else {
        panic!("el dato de un aviso no es un mapa");
    };
    map.0
        .iter()
        .find(|entry| matches!(&entry.key, xdr::ScVal::Symbol(k) if k.0.as_slice() == name.as_bytes()))
        .unwrap_or_else(|| panic!("el aviso no trae {name}"))
        .val
        .clone()
}

fn u32s_of_scval(v: &xdr::ScVal) -> std::vec::Vec<u32> {
    let xdr::ScVal::Vec(Some(items)) = v else {
        panic!("no es una lista: {v:?}");
    };
    items
        .0
        .iter()
        .map(|x| match x {
            xdr::ScVal::U32(n) => *n,
            other => panic!("no es un u32: {other:?}"),
        })
        .collect()
}

/// El aviso `opened` que tiene que publicar una apertura que pasó (§9.3).
#[allow(clippy::too_many_arguments)]
fn opened_notice(
    env: &Env,
    contract: &Address,
    id: &BytesN<32>,
    organizer: &Address,
    room: u64,
    opened_at: u64,
    setup: &Setup,
    valid_until: u64,
) -> xdr::ContractEvent {
    Opened {
        id: id.clone(),
        organizer: organizer.clone(),
        room,
        opened_at,
        devices: setup.devices.clone(),
        flags: setup.flags,
        max_batches: if setup.max_batches == 0 {
            MAX_BATCHES
        } else {
            setup.max_batches
        },
        not_before: setup.not_before,
        ends_at: setup.ends_at,
        tail_days: setup.tail_days,
        list_lock: setup.list_lock.clone(),
        terms: setup.terms.clone(),
        meta: setup.meta.clone(),
        valid_until,
    }
    .to_xdr(env, contract)
}

/// El aviso `sealed` que tiene que publicar un sello que pasó (§9.3).
#[allow(clippy::too_many_arguments)]
fn sealed_notice(
    env: &Env,
    contract: &Address,
    id: &BytesN<32>,
    batch: u32,
    by: &Address,
    a: &SealArgs,
    round: u64,
    opened_at: u64,
    want: &Value,
) -> xdr::ContractEvent {
    Sealed {
        id: id.clone(),
        batch,
        commitment: b32(env, s(want, "commitment")),
        opened_at,
        by: by.clone(),
        when: a.when,
        round,
        count: n32(want, "count"),
        add_count: a.add_count,
        add_hash: a.add_hash.clone(),
        retire: a.retire.clone(),
        absent: a.absent.clone(),
        prizes: a.prizes,
        alternates: a.alternates,
        everyone: a.pool == Pool::Everyone,
        program: a.program.clone(),
        meta: a.meta.clone(),
        valid_until: a.valid_until,
    }
    .to_xdr(env, contract)
}

/// El aviso `drawn` de una tanda grabada con la firma sin comprimir `signature`, con lo que guardó
/// el contrato. De la firma comprimida sale la semilla: si le cambia un bit, no da.
fn drawn_notice(
    env: &Env,
    c: &TinkazoRaffleV3Client,
    id: &BytesN<32>,
    batch: u32,
    signature: &BytesN<96>,
) -> xdr::ContractEvent {
    let b = c.get_batch(id, &batch).unwrap();
    let signature = drand::compress_g1(env, signature);
    let randomness = b.randomness.unwrap();
    let hash = env
        .crypto()
        .sha256(&Bytes::from_array(env, &signature.to_array()));
    assert_eq!(hash.to_array(), randomness.to_array());
    Drawn {
        id: id.clone(),
        batch,
        round: b.round,
        signature,
        randomness,
        selected: b.selected.unwrap(),
    }
    .to_xdr(env, &c.address)
}

// ------------------------------------------------------------------ los eventos, paso por paso

/// Lo que eligió una tanda grabada, con las posiciones que rehace la cuenta del contrato.
fn check_drawn(
    env: &Env,
    c: &TinkazoRaffleV3Client,
    id: &BytesN<32>,
    batch: u32,
    out: &[u32],
    want: &Value,
    where_: &str,
) {
    let b = c.get_batch(id, &batch).unwrap();
    let selected = to_std(b.selected.as_ref().unwrap());
    assert_eq!(selected, std_lines(&want["selected"]), "{where_}: elegidos");
    let eligible = b.count - out.len() as u32;
    let mut positions = [0u32; select::MAX_PLACES];
    select::walk(
        env,
        b.randomness.as_ref().unwrap(),
        &draw_hash(env, id, batch, &b.commitment),
        eligible,
        b.prizes + b.alternates,
        &mut positions,
    );
    let k = (b.prizes + b.alternates) as usize;
    assert_eq!(
        positions[..k].to_vec(),
        std_lines(&want["positions"]),
        "{where_}: posiciones"
    );
    for i in 0..k {
        assert_eq!(
            select::line_of_position(positions[i], out),
            selected[i],
            "{where_}: línea"
        );
    }
}

/// Lo que dejó un sello que pasó: la ronda, la lista, quiénes quedan afuera y cuántos pueden
/// salir, y si los casos traen la firma de su ronda, lo que elige al grabarla.
#[allow(clippy::too_many_arguments)]
fn check_sealed(
    env: &Env,
    c: &TinkazoRaffleV3Client,
    id: &BytesN<32>,
    batch: u32,
    round: u64,
    step: &Value,
    want: &Value,
    where_: &str,
) {
    assert_eq!(round, n64(want, "round"), "{where_}: ronda");
    let b = c.get_batch(id, &batch).unwrap();
    assert_eq!(b.round, round);
    assert_eq!(b.count, n32(want, "count"), "{where_}: cantidad");
    assert_eq!(
        to_hex(&b.commitment.to_array()),
        s(want, "commitment"),
        "{where_}: huella"
    );
    let event = c.get_event(id).unwrap();
    let out = out_of(&event, b.pool);
    assert_eq!(out, std_lines(&want["out"]), "{where_}: afuera");
    assert_eq!(
        b.count - out.len() as u32,
        n32(want, "eligible"),
        "{where_}: pueden salir"
    );
    if let Some(sig) = step.get("signature_uncompressed").and_then(|x| x.as_str()) {
        // Se graba enseguida, a la hora en que nace su número.
        let now = env.ledger().timestamp();
        set_time(env, drand::round_time(round).unwrap());
        let selected = c.draw(id, &batch, &b96(env, sig));
        let notices = published(env);
        assert_eq!(
            to_std(&selected),
            std_lines(&want["selected"]),
            "{where_}: elegidos al grabar"
        );
        assert_eq!(
            notices,
            [drawn_notice(env, c, id, batch, &b96(env, sig))],
            "{where_}: aviso drawn"
        );
        if let Some(r) = step.get("randomness").and_then(|x| x.as_str()) {
            assert_eq!(
                to_hex(
                    &c.get_batch(id, &batch)
                        .unwrap()
                        .randomness
                        .unwrap()
                        .to_array()
                ),
                r
            );
        }
        check_drawn(env, c, id, batch, &out, want, where_);
        set_time(env, now);
    }
}

fn set_time(env: &Env, now: u64) {
    env.ledger().set_timestamp(now);
    let seq = env.ledger().sequence();
    env.ledger().set_sequence_number(seq + 1);
}

/// Corre un evento de los casos. Devuelve el primer paso que no dio lo esperado, con lo que dio.
fn run_event(case: &Value) -> Option<(usize, Outcome, Outcome)> {
    run_event_with(case, kind(), &mut |_| {})
}

/// Un paso que ya dio lo esperado, para quien quiere mirar más que `run_event`.
pub(crate) struct Ran<'a> {
    pub env: &'a Env,
    pub contract: &'a Address,
    pub client: &'a TinkazoRaffleV3Client<'a>,
    pub id: &'a BytesN<32>,
    pub step: &'a Value,
    /// Lo que dio la llamada, tal como lo escribe el kit.
    pub ran: &'a str,
    pub notices: &'a [xdr::ContractEvent],
}

/// `run_event`, que después de cada paso, también de uno que falló, se lo muestra a `observe`.
pub(crate) fn run_event_with(
    case: &Value,
    kind: Kind,
    observe: &mut dyn FnMut(&Ran),
) -> Option<(usize, Outcome, Outcome)> {
    let env = new_env(T0);
    // Las vidas de la red principal. Con la hora junto al mayor u64 no queda vida que pedir, y con
    // el mínimo del kit, 16 bloques, un evento largo de los que se arman al azar vencía a mitad de
    // camino: cada paso es un bloque.
    env.ledger().with_mut(|l| {
        l.min_persistent_entry_ttl = 2_073_600;
        l.min_temp_entry_ttl = 17_280;
        l.max_entry_ttl = 3_110_400;
    });
    let contract = register_as(&env, kind);
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let name = s(case, "name");
    let steps = case["steps"].as_array().unwrap();
    // El número del evento sale de la cuenta, la clave y la bandera durable de la apertura que
    // pasó, también para un paso anterior a ella. Si no pasó ninguna, de la primera.
    let open = steps
        .iter()
        .find(|st| st.get("open").is_some() && st["expect"]["ok"] == true)
        .or(steps.iter().find(|st| st.get("open").is_some()))
        .map(|st| &st["open"])
        .expect("un evento sin apertura");
    let organizer = Address::from_str(&env, s(open, "organizer"));
    let durable = n32(open, "flags") & DURABLE_KEY != 0;
    let id = c.event_id(&organizer, &b32(&env, s(open, "key")), &durable);
    // La hora de la apertura que pasó.
    let mut opened_at = 0;
    // El número de sala que le toca a la próxima apertura que pase.
    let mut room = FIRST_ROOM;
    // Las ausencias que el contrato publicó para cada tanda: en el aviso del sello de la
    // siguiente, o en el del cierre si es la última.
    let mut declared: std::collections::BTreeMap<u32, std::vec::Vec<u32>> =
        std::collections::BTreeMap::new();

    for (i, step) in steps.iter().enumerate() {
        let where_ = std::format!("{name}, paso {i}");
        let want = expected_of(&step["expect"]);
        let got;
        let ran;
        let notices;
        if let Some(o) = step.get("open") {
            set_time(&env, n64(o, "time"));
            let org = Address::from_str(&env, s(o, "organizer"));
            let first = o
                .get("first")
                .filter(|f| !f.is_null())
                .map(|f| first_of(&env, f));
            let setup = setup_of(&env, o);
            let valid_until = n64(o, "valid_until");
            let r = c.try_open(&org, &b32(&env, s(o, "key")), &setup, &first, &valid_until);
            notices = published(&env);
            ran = std::format!("{r:?}");
            got = outcome_of(&r);
            if !matches(&got, &want) {
                return Some((i, got, want));
            }
            if let Ok(Ok(receipt)) = r {
                opened_at = n64(o, "time");
                assert_eq!(receipt.id, id);
                assert_eq!(receipt.opened_at, opened_at);
                assert_eq!(receipt.room, room, "{where_}: número de sala");
                let mut want_notices = std::vec![opened_notice(
                    &env,
                    &contract,
                    &id,
                    &org,
                    room,
                    opened_at,
                    &setup,
                    valid_until
                )];
                room += 1;
                if let (Some(f), Some(fw)) = (&first, step["expect"].get("first")) {
                    let round = receipt.round.unwrap();
                    want_notices.push(sealed_notice(
                        &env,
                        &contract,
                        &id,
                        1,
                        &org,
                        &seal_of_first(f, valid_until),
                        round,
                        opened_at,
                        fw,
                    ));
                    assert_eq!(notices, want_notices, "{where_}: avisos");
                    check_sealed(&env, &c, &id, 1, round, &Value::Null, fw, &where_);
                } else {
                    assert!(first.is_none(), "{where_}: falta expect.first");
                    assert_eq!(notices, want_notices, "{where_}: avisos");
                }
            }
        } else if let Some(v) = step.get("seal") {
            set_time(&env, n64(v, "time"));
            let batch = n32(v, "batch");
            let by = Address::from_str(&env, s(v, "by"));
            let args = seal_of(&env, v);
            let prev_was_drawn = batch >= 2
                && c.get_batch(&id, &(batch - 1))
                    .is_some_and(|b| b.selected.is_some());
            let r = c.try_seal(&by, &id, &batch, &args);
            notices = published(&env);
            ran = std::format!("{r:?}");
            got = outcome_of(&r);
            if !matches(&got, &want) {
                return Some((i, got, want));
            }
            if let Ok(Ok(round)) = r {
                let mut want_notices = std::vec::Vec::new();
                if batch >= 2 && !prev_was_drawn {
                    // Grabó la anterior con su firma, y su aviso va primero (§9.3).
                    let signature = args.prev_signature.as_ref().unwrap();
                    want_notices.push(drawn_notice(&env, &c, &id, batch - 1, signature));
                }
                let sealed = sealed_notice(
                    &env,
                    &contract,
                    &id,
                    batch,
                    &by,
                    &args,
                    round,
                    opened_at,
                    &step["expect"],
                );
                want_notices.push(sealed);
                assert_eq!(notices, want_notices, "{where_}: avisos");
                if batch >= 2 {
                    let last = notices.last().unwrap();
                    declared.insert(batch - 1, u32s_of_scval(&data_field(last, "absent")));
                }
                check_sealed(&env, &c, &id, batch, round, step, &step["expect"], &where_);
            }
        } else if let Some(d) = step.get("draw") {
            set_time(&env, n64(d, "time"));
            let batch = n32(d, "batch");
            let sig = s(d, "signature_uncompressed");
            // Una firma de otro largo no llega al contrato (§10): se llama con los bytes tal
            // cual, y la llamada se corta antes.
            let r = if sig.len() == 192 {
                c.try_draw(&id, &batch, &b96(&env, sig))
            } else {
                let args: Vec<Val> =
                    (id.clone(), batch, Bytes::from_slice(&env, &hex(sig))).into_val(&env);
                match env.try_invoke_contract::<Vec<u32>, Error>(
                    &contract,
                    &Symbol::new(&env, "draw"),
                    args,
                ) {
                    Ok(Ok(v)) => Ok(Ok(v)),
                    Ok(Err(e)) => panic!("{where_}: {e:?}"),
                    Err(e) => Err(e),
                }
            };
            notices = published(&env);
            ran = std::format!("{r:?}");
            got = outcome_of(&r);
            if !matches(&got, &want) {
                return Some((i, got, want));
            }
            if let Ok(Ok(_)) = r {
                assert_eq!(
                    notices,
                    [drawn_notice(&env, &c, &id, batch, &b96(&env, sig))],
                    "{where_}: aviso drawn"
                );
                let event = c.get_event(&id).unwrap();
                let b = c.get_batch(&id, &batch).unwrap();
                check_drawn(
                    &env,
                    &c,
                    &id,
                    batch,
                    &out_of(&event, b.pool),
                    &step["expect"],
                    &where_,
                );
            }
        } else if let Some(v) = step.get("close") {
            set_time(&env, n64(v, "time"));
            let by = Address::from_str(&env, s(v, "by"));
            let batches = n32(v, "batches");
            let absent = lines_of(&env, &v["absent"]);
            let r = c.try_close(&by, &id, &n64(v, "opened_at"), &batches, &absent);
            notices = published(&env);
            ran = std::format!("{r:?}");
            got = outcome_of(&r);
            if !matches(&got, &want) {
                return Some((i, got, want));
            }
            if let Ok(Ok(())) = r {
                let closed = Closed {
                    id: id.clone(),
                    opened_at,
                    by: by.clone(),
                    batches,
                    absent: absent.clone(),
                }
                .to_xdr(&env, &contract);
                assert_eq!(notices, [closed], "{where_}: aviso closed");
                declared.insert(batches, u32s_of_scval(&data_field(&notices[0], "absent")));
            }
        } else {
            panic!("{where_}: un paso sin llamada");
        }
        observe(&Ran {
            env: &env,
            contract: &contract,
            client: &c,
            id: &id,
            step,
            ran: &ran,
            notices: &notices,
        });
    }

    // Cómo quedó, en todos los casos, también después de una llamada que falla: cuántas tandas,
    // retirados, cerrado, y quienes ganaron, que son `W` más los lugares usados de la última
    // tanda (el contrato los suma a `W` recién al sellar la siguiente).
    let fin = &case["final"];
    if fin.is_null() {
        // Un evento achicado (`test_azar.rs`): lo que importa es el paso que no coincidió.
        return None;
    }
    assert!(fin.is_object(), "{name}: falta `final`");
    if fin["opened"] == false {
        assert!(c.get_event(&id).is_none(), "{name}: no se abrió nada");
        assert_eq!(c.next_room(), FIRST_ROOM, "{name}: no gastó número de sala");
        return None;
    }
    let event = c
        .get_event(&id)
        .unwrap_or_else(|| panic!("{name}: el evento ya no está"));
    assert_eq!(
        Lines::unpack(&event.retired).as_slice(),
        std_lines(&fin["retired"]).as_slice(),
        "{name}: retirados"
    );
    assert_eq!(event.batches, n32(fin, "sealed"), "{name}: tandas");
    assert_eq!(
        event.closed,
        fin["closed"].as_bool().unwrap(),
        "{name}: cerrado"
    );
    let mut won: std::vec::Vec<u32> = Lines::unpack(&event.won).as_slice().to_vec();
    let want_batches = fin["batches"].as_array().unwrap();
    let drawn: std::vec::Vec<u32> = (1..=event.batches)
        .filter(|b| c.get_batch(&id, b).unwrap().selected.is_some())
        .collect();
    assert_eq!(
        drawn,
        want_batches
            .iter()
            .map(|b| n32(b, "batch"))
            .collect::<std::vec::Vec<_>>(),
        "{name}: tandas grabadas"
    );
    for b in want_batches {
        let batch = n32(b, "batch");
        let stored = c.get_batch(&id, &batch).unwrap();
        let selected = to_std(stored.selected.as_ref().unwrap());
        // Quién se llevó cada premio y qué premio quedó sin dueño, con las ausencias que
        // publicó el contrato (§8.2).
        let absent = declared.get(&batch).cloned().unwrap_or_default();
        let r = absences::resolve(stored.prizes, stored.alternates, &u32s(&env, &absent))
            .unwrap_or_else(|| panic!("{name}: ausencias de la tanda {batch}"));
        let used = selected[..(stored.prizes + r.consumed) as usize].to_vec();
        assert_eq!(
            used,
            std_lines(&b["used"]),
            "{name}: usados de la tanda {batch}"
        );
        let mut owners = std::vec::Vec::new();
        let mut vacant = std::vec::Vec::new();
        for p in 0..stored.prizes as usize {
            if r.owners[p] == absences::NO_OWNER {
                owners.push(Value::Null);
                vacant.push(p as u32);
            } else {
                owners.push(Value::from(selected[r.owners[p] as usize]));
            }
        }
        assert_eq!(
            Value::from(owners),
            b["owners"],
            "{name}: dueños de la tanda {batch}"
        );
        assert_eq!(
            vacant,
            std_lines(&b["vacant"]),
            "{name}: sin dueño, tanda {batch}"
        );
        if batch == event.batches {
            won.extend(used);
        }
    }
    won.sort_unstable();
    won.dedup();
    assert_eq!(won, std_lines(&fin["won"]), "{name}: ganaron");
    None
}

/// Todos los eventos del archivo, tal como están: cada paso da lo esperado.
#[test]
fn events_step_by_step() {
    let v = vectors();
    let events = v["events"].as_array().unwrap();
    assert!(events.len() >= 120, "{}", events.len());
    for case in events {
        let name = s(case, "name");
        assert!(case["final"].is_object(), "{name}: falta `final`");
        if let Some((i, got, want)) = run_event(case) {
            panic!("{name}, paso {i}: dio {got:?} y se esperaba {want:?}");
        }
    }
}

/// Varias aperturas en el mismo contrato: el número de sala, también en el borde de u64, y las
/// claves durables, que siguen usadas cuando la red ya borró el evento (`expire`).
#[test]
fn contracts_with_several_openings() {
    let v = vectors();
    let cases = v["contracts"].as_array().unwrap();
    assert!(cases.len() >= 5);
    for case in cases {
        let name = s(case, "name");
        let env = new_env(T0);
        let contract = register_other(&env, n64(case, "first_room"));
        let c = TinkazoRaffleV3Client::new(&env, &contract);
        for (i, step) in case["steps"].as_array().unwrap().iter().enumerate() {
            let where_ = std::format!("{name}, paso {i}");
            let want = &step["expect"];
            let who = step.get("open").or(step.get("expire")).unwrap();
            let org = Address::from_str(&env, s(who, "organizer"));
            let key = b32(&env, s(who, "key"));
            let durable = n32(who, "flags") & DURABLE_KEY != 0;
            let id = c.event_id(&org, &key, &durable);
            if let Some(o) = step.get("open") {
                set_time(&env, n64(o, "time"));
                let setup = setup_of(&env, o);
                let first = o.get("first").map(|f| first_of(&env, f));
                let valid_until = n64(o, "valid_until");
                let before = c.get_event(&id);
                let r = c.try_open(&org, &key, &setup, &first, &valid_until);
                let notices = published(&env);
                assert_eq!(outcome_of(&r), expected_of(want), "{where_}");
                if let Ok(Ok(receipt)) = r {
                    let room = n64(want, "room");
                    assert_eq!(receipt.room, room, "{where_}");
                    assert_eq!(c.get_event(&id).unwrap().room, room, "{where_}");
                    assert_eq!(
                        notices[0],
                        opened_notice(
                            &env,
                            &contract,
                            &id,
                            &org,
                            room,
                            n64(o, "time"),
                            &setup,
                            valid_until
                        ),
                        "{where_}"
                    );
                } else {
                    assert!(
                        notices.is_empty(),
                        "{where_}: una llamada que falla no avisa"
                    );
                    assert_eq!(c.get_event(&id), before, "{where_}: ni cambia nada");
                }
            } else {
                // La red borra el evento cuando pasa su vida.
                let ttl = env.as_contract(&contract, || {
                    use soroban_sdk::testutils::storage::Temporary as _;
                    env.storage()
                        .temporary()
                        .get_ttl(&DataKey::Event(id.clone()))
                });
                let seq = env.ledger().sequence();
                env.ledger().set_sequence_number(seq + ttl + 1);
                assert!(c.get_event(&id).is_none(), "{where_}");
            }
            if want.get("next_room").is_some() {
                assert_eq!(c.next_room(), n64(want, "next_room"), "{where_}: sala");
            }
            if let Some(used) = want.get("durable_key_used") {
                assert_eq!(c.durable_key_used(&id), used.as_bool().unwrap(), "{where_}");
            }
        }
    }
}

/// Las lecturas de §9.4 que no dependen del estado, en los bordes.
#[test]
fn reads() {
    let v = vectors();
    let fx = Fx::new();
    for x in v["reads"]["round_time"].as_array().unwrap() {
        assert_eq!(fx.c().round_time(&n64(x, "round")), n64(x, "time"), "{x}");
    }
    for x in v["reads"]["round_at"].as_array().unwrap() {
        assert_eq!(fx.c().round_at(&n64(x, "time")), n64(x, "round"), "{x}");
    }
}

/// La tabla de §9.5: el contrato escribe cada tipo con los mismos bytes que la librería de
/// Stellar en `encoding`, y lee de esos bytes el mismo valor.
#[test]
fn encoding_of_the_arguments() {
    use soroban_sdk::{xdr::FromXdr, TryFromVal};
    fn check<T>(env: &Env, value: T, xdr: &str)
    where
        T: ToXdr + FromXdr + Clone + PartialEq + core::fmt::Debug + TryFromVal<Env, Val>,
    {
        let bytes = Bytes::from_slice(env, &hex(xdr));
        assert_eq!(value.clone().to_xdr(env), bytes, "{value:?}");
        assert!(T::from_xdr(env, &bytes).ok() == Some(value));
    }
    let v = vectors();
    let env = new_env(T0);
    let cases = v["encoding"].as_array().unwrap();
    assert!(cases.len() >= 12);
    for x in cases {
        let (value, xdr) = (&x["value"], s(x, "xdr"));
        match s(x, "type") {
            "ListLock" => check(&env, lock_of(&env, value), xdr),
            "Pool" => check(&env, pool_of(value), xdr),
            "When" => check(&env, when_of(value), xdr),
            "FirstBatch" => check(&env, first_of(&env, value), xdr),
            "SealArgs" => check(&env, seal_of(&env, value), xdr),
            "Setup" => check(&env, setup_of(&env, value), xdr),
            other => panic!("tipo desconocido {other}"),
        }
    }
}

/// Los mismos eventos en el Rust nativo y en el .wasm que se subiría: cada paso da lo mismo, con
/// los mismos avisos y el mismo estado entero, byte por byte y con la misma vida.
#[test]
fn the_wasm_does_what_the_native_contract_does_in_every_event() {
    let v = vectors();
    let mut steps = 0;
    let events = v["events"].as_array().unwrap();
    for case in events {
        let name = s(case, "name");
        let (mut native, mut wasm) = (std::vec::Vec::new(), std::vec::Vec::new());
        for (kind, seen) in [(Kind::Native, &mut native), (Kind::Wasm, &mut wasm)] {
            // Lo que dio cada llamada, sus avisos en XDR y cómo quedó el estado entero del
            // contrato, con la vida de cada entrada.
            let mut look = |r: &Ran| {
                seen.push((
                    std::string::String::from(r.ran),
                    r.notices.to_vec(),
                    state(r.env, r.contract),
                ));
            };
            if let Some((i, got, want)) = run_event_with(case, kind, &mut look) {
                panic!("{name}, {kind:?}, paso {i}: dio {got:?} y se esperaba {want:?}");
            }
        }
        assert_eq!(native.len(), case["steps"].as_array().unwrap().len());
        for (i, (n, w)) in native.iter().zip(&wasm).enumerate() {
            assert_eq!(n.0, w.0, "{name}, paso {i}: lo que dio");
            assert_eq!(n.1, w.1, "{name}, paso {i}: avisos");
            assert_eq!(n.2, w.2, "{name}, paso {i}: estado");
            steps += 1;
        }
        assert_eq!(native.len(), wasm.len());
    }
    std::println!(
        "{} eventos, {steps} pasos iguales en el nativo y en el .wasm",
        events.len()
    );
}

#[test]
fn every_error_of_the_table_appears_in_the_events() {
    let v = vectors();
    let mut seen = std::collections::BTreeSet::new();
    for case in v["events"].as_array().unwrap() {
        for st in case["steps"].as_array().unwrap() {
            if let Some(code) = st["expect"].get("code") {
                seen.insert(code.as_u64().unwrap());
            }
        }
    }
    assert_eq!(seen, (1..=22).collect());
}

/// El texto corto se cuenta en bytes de UTF-8 (§11): cada caso de `meta_bytes`, en el texto del
/// evento al abrir y en el de una tanda al sellar.
#[test]
fn meta_bytes() {
    let v = vectors();
    let cases = v["meta_bytes"].as_array().unwrap();
    assert!(cases.len() >= 7);
    for m in cases {
        let text = s(m, "meta");
        assert_eq!(text.len() as u64, m["bytes"].as_u64().unwrap(), "{text}");
        let ok = m["ok"].as_bool().unwrap();
        let want = if ok { Ok(()) } else { Err(Error::MetaTooLong) };

        let fx = Fx::new();
        let mut s = fx.setup();
        s.meta = String::from_str(&fx.env, text);
        let r = fx.c().try_open(&fx.org, &fx.key, &s, &None, &(T0 + 240));
        let got = match r {
            Ok(Ok(_)) => Ok(()),
            Err(Ok(e)) => Err(e),
            other => panic!("{text}: {other:?}"),
        };
        assert_eq!(got, want, "open, {} bytes", text.len());

        let fx = Fx::new();
        let id = fx.open(&fx.setup());
        let mut a = fx.args();
        a.meta = String::from_str(&fx.env, text);
        let got = match fx.c().try_seal(&fx.org, &id, &1, &a) {
            Ok(Ok(_)) => Ok(()),
            Err(Ok(e)) => Err(e),
            other => panic!("{text}: {other:?}"),
        };
        assert_eq!(got, want, "seal, {} bytes", text.len());
    }
}

// ------------------------------------------------------------------ las otras secciones

#[test]
fn constants_and_errors_are_the_ones_of_the_document() {
    let v = vectors();
    let k = &v["constants"];
    assert_eq!(v["protocol"], "tinkazo-v3");
    assert_eq!(n64(k, "genesis_time"), drand::GENESIS_TIME);
    assert_eq!(n64(k, "period"), drand::PERIOD);
    assert_eq!(n32(k, "min_margin"), MIN_MARGIN);
    assert_eq!(n32(k, "max_margin"), MAX_MARGIN);
    assert_eq!(n32(k, "explicit_margin"), MIN_MARGIN);
    assert_eq!(n64(k, "max_lead"), MAX_LEAD);
    assert_eq!(n32(k, "max_places"), MAX_PLACES);
    assert_eq!(n32(k, "max_out"), MAX_OUT);
    assert_eq!(n32(k, "max_batches"), MAX_BATCHES);
    assert_eq!(n32(k, "max_devices"), MAX_DEVICES);
    assert_eq!(n32(k, "max_meta_bytes"), MAX_META_BYTES);
    assert_eq!(n32(k, "min_tail_days"), MIN_TAIL_DAYS);
    assert_eq!(n32(k, "max_tail_days"), MAX_TAIL_DAYS);
    assert_eq!(n64(k, "max_validity"), MAX_VALIDITY);
    assert_eq!(n64(k, "close_grace"), CLOSE_GRACE);
    assert_eq!(n32(k, "flag_fixed_list"), FIXED_LIST);
    assert_eq!(n32(k, "flag_durable_key"), DURABLE_KEY);
    assert_eq!(n32(k, "flag_everyone_rounds"), EVERYONE_ROUNDS);
    assert_eq!(s(k, "tag_event").as_bytes(), TAG_EVENT);
    assert_eq!(s(k, "tag_durable").as_bytes(), TAG_DURABLE);
    assert_eq!(s(k, "tag_add").as_bytes(), TAG_ADD);
    assert_eq!(s(k, "tag_draw").as_bytes(), TAG_DRAW);
    let errors = [
        Error::NotFound,
        Error::AlreadyDrawn,
        Error::TooFewEntries,
        Error::BadWinnerCount,
        Error::RoundTooSoon,
        Error::RoundTooFar,
        Error::RoundNotReady,
        Error::InvalidSignature,
        Error::MetaTooLong,
        Error::EventExists,
        Error::NotOperator,
        Error::EventClosed,
        Error::WrongBatch,
        Error::PreviousRoundPending,
        Error::PreviousNotDrawn,
        Error::RequestExpired,
        Error::OutsideWindow,
        Error::ListMismatch,
        Error::BadDeclaration,
        Error::NotEnoughEligible,
        Error::BadArguments,
        Error::LimitExceeded,
    ];
    let table = v["errors"].as_array().unwrap();
    assert_eq!(table.len(), errors.len());
    for (e, row) in errors.iter().zip(table) {
        assert_eq!(*e as u64, row["code"].as_u64().unwrap());
        assert_eq!(std::format!("{e:?}"), s(row, "name"));
    }
}

#[test]
fn on_demand_round() {
    let v = vectors();
    for c in v["on_demand_round"].as_array().unwrap() {
        let t = n64(c, "close_time");
        // La hora en milisegundos se trunca, nunca se redondea (§3).
        assert_eq!(n64(c, "close_time_ms") / 1_000, t);
        let round = drand::on_demand_round(t, n64(c, "margin"));
        assert_eq!(round, n64(c, "round"), "{c}");
        assert_eq!(drand::round_time(round).unwrap() - t, n64(c, "born_after"));
        // Y el contrato la devuelve al sellar a esa hora.
        let fx = Fx::new();
        fx.env.ledger().set_timestamp(t);
        let id = fx.open(&fx.setup());
        let mut a = fx.args();
        a.when = When::Now(n32(c, "margin"));
        assert_eq!(fx.c().seal(&fx.org, &id, &1, &a), round);
    }
}

#[test]
fn event_id() {
    let v = vectors();
    let env = new_env(T0);
    let contract = register_as(&env, kind());
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    for e in v["event_id"].as_array().unwrap() {
        let org = Address::from_str(&env, s(e, "organizer"));
        let xdr = org.clone().to_xdr(&env);
        let mut raw = std::vec![0u8; xdr.len() as usize];
        xdr.copy_into_slice(&mut raw);
        assert_eq!(to_hex(&raw), s(e, "address_xdr"));
        assert_eq!(
            to_hex(
                &c.event_id(
                    &org,
                    &b32(&env, s(e, "key")),
                    &e["durable"].as_bool().unwrap()
                )
                .to_array()
            ),
            s(e, "event_id")
        );
    }
}

#[test]
fn commitment_chain() {
    let v = vectors();
    let env = new_env(T0);
    for case in v["commitment"].as_array().unwrap() {
        let mut previous: Option<BytesN<32>> = None;
        let mut count = 0u32;
        for b in case["batches"].as_array().unwrap() {
            let added = n32(b, "added");
            let add_hash = b32(&env, s(b, "add_hash"));
            let next = match &previous {
                None => add_hash,
                Some(p) if added == 0 => p.clone(),
                Some(p) => chain(&env, p, &add_hash, count + added),
            };
            count += added;
            assert_eq!(count, n32(b, "count"));
            assert_eq!(to_hex(&next.to_array()), s(b, "commitment"));
            previous = Some(next);
        }
    }
}

/// La huella con que se elige (§7.2), de varios eventos y tandas. Todas distintas: con la misma
/// lista, cada evento y cada tanda tienen la suya.
#[test]
fn draw_hashes() {
    let v = vectors();
    let env = new_env(T0);
    let contract = register_as(&env, kind());
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let mut seen = std::collections::BTreeSet::new();
    let cases = v["draw_hash"].as_array().unwrap();
    assert!(cases.len() >= 8);
    for x in cases {
        let org = Address::from_str(&env, s(x, "organizer"));
        let durable = x["durable"].as_bool().unwrap();
        let id = c.event_id(&org, &b32(&env, s(x, "key")), &durable);
        assert_eq!(to_hex(&id.to_array()), s(x, "event_id"));
        let h = draw_hash(&env, &id, n32(x, "batch"), &b32(&env, s(x, "commitment")));
        assert_eq!(to_hex(&h.to_array()), s(x, "draw_hash"));
        assert!(seen.insert(h.to_array()));
    }
}

#[test]
fn eligible_select() {
    let v = vectors();
    let env = new_env(T0);
    for c in v["eligible_select"].as_array().unwrap() {
        let out = std_lines(&c["out"]);
        let count = n32(c, "count");
        let places = n32(c, "places");
        let eligible = count - out.len() as u32;
        assert_eq!(eligible, n32(c, "eligible"));
        let r = b32(&env, s(c, "randomness"));
        let h = b32(&env, s(c, "commitment"));
        let mut positions = [0u32; select::MAX_PLACES];
        select::walk(&env, &r, &h, eligible, places, &mut positions);
        assert_eq!(
            positions[..places as usize].to_vec(),
            std_lines(&c["positions"]),
            "{}",
            s(c, "description")
        );
        let selected = select::select(&env, &r, &h, count, &out, places);
        assert_eq!(
            to_std(&selected),
            std_lines(&c["selected"]),
            "{}",
            s(c, "description")
        );
    }
}

/// El orden completo de §7.3, con la cuenta del contrato y sin el tope de 300: la misma vuelta
/// hasta recorrer a todos, y la última posición libre puesta al final sin seguir contando.
fn full_order(
    env: &Env,
    randomness: &BytesN<32>,
    commitment: &BytesN<32>,
    m: u32,
) -> std::vec::Vec<u32> {
    let mut taken = std::vec![false; m as usize];
    let mut order = std::vec::Vec::new();
    let mut pre = [0u8; 68];
    pre[..32].copy_from_slice(&randomness.to_array());
    pre[32..64].copy_from_slice(&commitment.to_array());
    let mut ctr: u32 = 0;
    while order.len() + 1 < m as usize {
        pre[64..].copy_from_slice(&ctr.to_be_bytes());
        let h: [u8; 32] = env
            .crypto()
            .sha256(&Bytes::from_array(env, &pre))
            .to_array();
        let p = (u64::from_be_bytes(h[..8].try_into().unwrap()) % m as u64) as usize;
        if !taken[p] {
            taken[p] = true;
            order.push(p as u32);
        }
        ctr += 1;
    }
    order.push(taken.iter().position(|t| !t).unwrap() as u32);
    order
}

/// El contrato graba los primeros 300 lugares del orden completo de §7.3, y el resto lo rehace
/// cualquiera con la misma cuenta: los dos dan lo de los casos.
#[test]
fn full_order_of_section_7_3() {
    let v = vectors();
    let env = new_env(T0);
    env.cost_estimate().budget().reset_unlimited();
    for c in v["full_order"].as_array().unwrap() {
        let count = n32(c, "count");
        let r = b32(&env, s(c, "randomness"));
        let h = b32(&env, s(c, "commitment"));
        let order = full_order(&env, &r, &h, count);
        let mut bytes = std::vec::Vec::new();
        for x in &order {
            bytes.extend_from_slice(&x.to_be_bytes());
        }
        let digest: [u8; 32] = env
            .crypto()
            .sha256(&Bytes::from_slice(&env, &bytes))
            .to_array();
        assert_eq!(to_hex(&digest), s(c, "digest"), "{count}: huella del orden");
        assert_eq!(
            order[..10].to_vec(),
            std_lines(&c["first"]),
            "{count}: principio"
        );
        assert_eq!(
            order[order.len() - 10..].to_vec(),
            std_lines(&c["last"]),
            "{count}: final"
        );
        if let Some(full) = c.get("order") {
            assert_eq!(order, std_lines(full), "{count}: orden entero");
        }
        // Los 300 lugares que graba el contrato, sin nadie afuera, son el principio del orden.
        let mut positions = [0u32; select::MAX_PLACES];
        select::walk(
            &env,
            &r,
            &h,
            count,
            select::MAX_PLACES as u32,
            &mut positions,
        );
        assert_eq!(
            positions.to_vec(),
            order[..select::MAX_PLACES].to_vec(),
            "{count}"
        );
        let selected = select::select(&env, &r, &h, count, &[], select::MAX_PLACES as u32);
        assert_eq!(
            to_std(&selected),
            order[..select::MAX_PLACES].to_vec(),
            "{count}"
        );
    }
}

#[test]
fn absences() {
    let v = vectors();
    let env = new_env(T0);
    for c in v["absences"].as_array().unwrap() {
        let r = absences::resolve(
            n32(c, "prizes"),
            n32(c, "alternates"),
            &lines_of(&env, &c["absent"]),
        );
        let d = s(c, "description");
        if c.get("error").is_some() {
            assert_eq!(n32(c, "code"), Error::BadDeclaration as u32);
            assert!(r.is_none(), "{d}");
            continue;
        }
        let r = r.unwrap_or_else(|| panic!("{d}"));
        let prizes = n32(c, "prizes") as usize;
        let owners: std::vec::Vec<Option<u32>> = c["owners"]
            .as_array()
            .unwrap()
            .iter()
            .map(|o| o.as_u64().map(|x| x as u32))
            .collect();
        let got: std::vec::Vec<Option<u32>> = r.owners[..prizes]
            .iter()
            .map(|&o| {
                if o == absences::NO_OWNER {
                    None
                } else {
                    Some(o)
                }
            })
            .collect();
        assert_eq!(got, owners, "{d}");
        assert_eq!(r.consumed, n32(c, "consumed"), "{d}");
    }
}

#[test]
fn beacons_are_real_quicknet_signatures() {
    let v = vectors();
    let env = new_env(T0);
    for b in v["beacons"].as_array().unwrap() {
        // Cinco emparejamientos fuera del contrato pasan el presupuesto de una llamada.
        env.cost_estimate().budget().reset_unlimited();
        let round = n64(b, "round");
        let sig = b96(&env, s(b, "signature_uncompressed"));
        assert!(drand::verify(&env, round, &sig), "{round}");
        assert_eq!(
            to_hex(&drand::compress_g1(&env, &sig).to_array()),
            s(b, "signature")
        );
        let r = drand::randomness(&env, &drand::compress_g1(&env, &sig));
        assert_eq!(to_hex(&r.to_array()), s(b, "randomness"));
        // Y el contrato la acepta para grabar una tanda de esa ronda.
        let fx = Fx::new();
        let sig = b96(&fx.env, s(b, "signature_uncompressed"));
        let t = drand::round_time(round).unwrap();
        fx.env.ledger().set_timestamp(t - 60);
        let id = fx.open(&fx.setup());
        let mut a = fx.args();
        a.when = When::At(round);
        assert_eq!(fx.c().seal(&fx.org, &id, &1, &a), round);
        fx.at(t);
        fx.c().draw(&id, &1, &sig);
        assert_eq!(
            to_hex(
                &fx.c()
                    .get_batch(&id, &1)
                    .unwrap()
                    .randomness
                    .unwrap()
                    .to_array()
            ),
            s(b, "randomness")
        );
    }
}

#[test]
fn bad_signatures_fail_as_section_10_says() {
    let v = vectors();
    for b in v["bad_signatures"].as_array().unwrap() {
        let name = s(b, "name");
        let round = n64(b, "round");
        let fx = Fx::new();
        let t = drand::round_time(round).unwrap();
        let id = fx.open(&fx.setup());
        let mut a = fx.args();
        a.when = When::At(round);
        fx.c().seal(&fx.org, &id, &1, &a);
        fx.at(t);
        let sig = s(b, "signature_uncompressed");
        let got = if sig.len() == 192 {
            outcome_of(&fx.c().try_draw(&id, &1, &b96(&fx.env, sig)))
        } else {
            let args: Vec<Val> =
                (id.clone(), 1u32, Bytes::from_slice(&fx.env, &hex(sig))).into_val(&fx.env);
            match fx.env.try_invoke_contract::<Vec<u32>, Error>(
                &fx.contract,
                &Symbol::new(&fx.env, "draw"),
                args,
            ) {
                Ok(_) => Outcome::Ok,
                Err(Ok(e)) => Outcome::Error(e as u32),
                Err(Err(_)) => Outcome::Rejected,
            }
        };
        std::println!("firma mala {name}: {got:?}");
        match s(b, "expect") {
            "error-8" => assert_eq!(got, Outcome::Error(8), "{name}"),
            "rejected" => assert!(
                matches!(got, Outcome::Error(8) | Outcome::Rejected),
                "{name}: {got:?}"
            ),
            other => panic!("{name}: {other}"),
        }
        // Nada quedó grabado, y la firma buena, si está en los casos, todavía entra.
        assert_eq!(fx.c().get_batch(&id, &1).unwrap().selected, None, "{name}");
        if round == R0 {
            fx.c().draw(&id, &1, &beacon_signature(&fx.env, round));
        }
    }
}

/// La cuenta es la de la v2, letra por letra: con la misma semilla y la misma huella elige lo
/// mismo. Lo que cambia en la v3 es la huella que recibe, y por eso una tanda sola, con la misma
/// lista y el mismo número, elige lo que da la cuenta con la huella de ese evento.
#[test]
fn the_choice_is_the_one_of_v2_with_the_hash_of_the_batch() {
    let v2 = vectors_v2();
    let mut cases: std::vec::Vec<(u32, u32, std::vec::Vec<u32>)> = std::vec::Vec::new();
    let count = n32(&v2, "count");
    for c in v2["cases"].as_array().unwrap() {
        cases.push((count, n32(c, "k"), std_lines(&c["winners"])));
    }
    for c in v2["extra"].as_array().unwrap() {
        cases.push((n32(c, "count"), n32(c, "k"), std_lines(&c["winners"])));
    }
    assert!(cases.len() >= 8);
    let randomness = s(&v2["quicknet"], "randomness");
    let mut different = 0;
    for (count, k, winners) in cases {
        let env = new_env(T0);
        let (seed, list) = (b32(&env, randomness), b32(&env, s(&v2, "list_hash")));
        let chosen = select::select(&env, &seed, &list, count, &[], k);
        assert_eq!(to_std(&chosen), winners, "{count} líneas, {k} lugares");
        for prizes in [k, 1] {
            let fx = Fx::new();
            let mut a = fx.args();
            a.add_count = count;
            a.add_hash = b32(&fx.env, s(&v2, "list_hash"));
            a.prizes = prizes;
            a.alternates = k - prizes;
            let id = fx.open_and_seal(&fx.setup(), &a);
            let selected = fx.draw_r0(&id);
            let hash = draw_hash(&fx.env, &id, 1, &a.add_hash);
            let seed = b32(&fx.env, randomness);
            assert_eq!(
                selected,
                select::select(&fx.env, &seed, &hash, count, &[], k),
                "{count} líneas, {k} lugares, {prizes} premios"
            );
            different += u32::from(to_std(&selected) != winners);
        }
    }
    assert!(different >= 8, "{different}");
}
