mod params;
mod poseidon;
use poseidon::hash;

fn leaf(scope: Field, amount: Field, owner: Field, blind: Field, kind: Field, lock: Field, id: Field) -> Field {
    let commitment = hash([403, scope, amount, owner, blind, kind, lock, id]);
    assert(commitment != 0);
    let result = hash([404, scope, amount, commitment, lock, id, 0, 0]);
    assert(result != 0);
    result
}

fn root(node: Field, index: u32, path: [Field; 24]) -> Field {
    let mut value = node;
    for level in 0..24 {
        let right = ((index >> level) & 1) == 1;
        let left_child = if right { path[level] } else { value };
        let right_child = if right { value } else { path[level] };
        value = hash([405, level as Field, left_child, right_child, 0, 0, 0, 0]);
    }
    value
}

// Verifiers must check every public word against their own expected statement.
// scope = H(401, chain, pool, token); context = two big-endian uint128 limbs.
fn main(
    statement: pub [Field; 12],
    scope: pub Field,
    context: pub [u128; 2],
    binding: pub Field,
    funding: pub [Field; 4],
    spending_key: Field,
    index: u32,
    siblings: [Field; 24],
    asp_siblings: [Field; 24],
    amounts: [u128; 3],
    blindings: [Field; 3],
    kinds: [Field; 3],
    owners: [Field; 2],
) {
    let lock = statement[9];
    let id = statement[10];
    let withdraw = statement[5];
    let fee = statement[7];
    assert(index < 16777216);
    assert((lock == 0) == (id == 0));
    assert(statement[11] == if lock == 0 { 0 } else { index as Field });
    lock.assert_max_bit_size::<160>();
    statement[6].assert_max_bit_size::<160>();
    statement[8].assert_max_bit_size::<160>();
    withdraw.assert_max_bit_size::<128>();
    fee.assert_max_bit_size::<128>();
    assert((withdraw == 0) == (statement[6] == 0));
    assert((fee == 0) == (statement[8] == 0));
    assert((withdraw != 0) | (fee == 0));
    assert((amounts[0] as Field) == (amounts[1] as Field) + (amounts[2] as Field) + withdraw + fee);
    assert(amounts[0] != 0);
    assert(spending_key != 0);
    assert(blindings[0] != 0);
    let owner = hash([402, scope, spending_key, 0, 0, 0, 0, 0]);
    assert(owner != 0);
    let input = leaf(scope, amounts[0] as Field, owner, blindings[0], kinds[0], lock, id);
    let position = index as Field;
    assert(statement[1] != 0);
    assert(statement[1] == hash([408, scope, input, position, spending_key, 0, 0, 0]));
    let mature = statement[2] == 0;
    assert(!mature | (withdraw != 0));
    let mature_leaf = hash([407, position, input, 0, 0, 0, 0, 0]);
    let asp_leaf = hash([406, position, input, 0, 0, 0, 0, 0]);
    assert(statement[0] != 0);
    assert(statement[0] == root(if mature { mature_leaf } else { input }, index, siblings));
    let asp = root(asp_leaf, index, asp_siblings);
    assert(mature | (asp == statement[2]));
    for i in 0..24 {
        assert(!mature | (asp_siblings[i] == 0));
    }
    assert((statement[3] == 0) | (statement[3] != statement[4]));
    // Only a regular, unlocked Spend can register a new wrapper position.
    // Verify the terms against the wrapper's own record before accepting.
    let registering = funding[0] != 0;
    funding[0].assert_max_bit_size::<160>();
    assert((funding[1] != 0) == registering);
    assert(!registering | ((lock == 0) & !mature & (withdraw == 0) & (amounts[1] != 0)));
    assert(funding[2] == if registering { amounts[1] as Field } else { 0 });
    assert(funding[3] == if registering { kinds[1] } else { 0 });
    for i in 0..2 {
        let present = amounts[i + 1] != 0;
        assert((owners[i] != 0) == present);
        assert((blindings[i + 1] != 0) == present);
        assert(present | (kinds[i + 1] == 0));
        let output_lock = if i == 0 { funding[0] } else { 0 };
        let output_id = if i == 0 { funding[1] } else { 0 };
        let output = leaf(scope, amounts[i + 1] as Field, owners[i], blindings[i + 1], kinds[i + 1], output_lock, output_id);
        assert(statement[i + 3] == if present { output } else { 0 });
    }
    assert(binding == hash([409, scope, context[0] as Field, context[1] as Field, statement[1], statement[6], statement[8], 0]));
}
