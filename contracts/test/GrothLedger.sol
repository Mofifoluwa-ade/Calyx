// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./WhirIntegration.t.sol";

interface IDevGroth {
    function verifyProof(uint256[2] calldata, uint256[2][2] calldata, uint256[2] calldata, uint256[20] calldata)
        external view returns (bool);
}

/// Local fixture only. The generated verifier changes with each disposable setup.
contract GrothLedger is TestLedger {
    IDevGroth immutable verifier;
    bool immutable queued;
    uint256[2] pending;
    event Verification(uint256 gasUsed);
    event LockOpened(uint256 index, address wrapper, uint256 id, uint128 amount, uint256 kind);
    event LockClosed(uint256 index);
    uint256 private spendCount;
    uint256 private lockChanges;
    bytes32 private history;

    function onRefund(uint256 index) internal override {
        history = keccak256(abi.encode(history, uint256(4), index));
        emit LockClosed(index);
        ++lockChanges;
    }

    constructor(address a, address b, LegacyTestToken asset, IDevGroth v, bytes32 pin, bool defer)
        TestLedger(a, b, asset)
    {
        require(block.chainid == 31337 && address(v).code.length > 0 && address(v).codehash == pin);
        verifier = v;
        queued = defer;
    }

    function verify(ProofEnvelopeLib.ProofEnvelope calldata e, Terms calldata t, bytes memory params) internal override {
        require(e.proofSystemId == keccak256("calyx-groth16-dev") && e.proofSystemVersion == keccak256("1"));
        require(e.circuitId == keccak256("spend") && e.circuitVersion == keccak256("4-groth16-dev-1"));
        require(e.proof.length == 256 && pending[0] == 0);
        (uint256[2] memory a, uint256[2][2] memory b, uint256[2] memory c) =
            abi.decode(e.proof, (uint256[2], uint256[2][2], uint256[2]));
        uint256[20] memory f;
        for (uint256 i; i < 12; ++i) f[i] = uint256(e.publicInputs[i]);
        f[12] = scope;
        f[13] = uint256(e.contextHash) >> 128;
        f[14] = uint128(uint256(e.contextHash));
        f[15] = _hash(params, [uint256(409), scope, f[13], f[14], f[1], f[6], f[8], 0]);
        f[16] = uint160(t.wrapper);
        f[17] = t.id;
        f[18] = t.amount;
        f[19] = t.kind;
        uint256 beforeGas = gasleft();
        require(verifier.verifyProof(a, b, c, f), "proof");
        emit Verification(beforeGas - gasleft());
        ++spendCount;
        if (f[9] != 0) onRefund(f[11]);
        if (t.wrapper != address(0)) {
            history = keccak256(abi.encode(history, uint256(3), nextIndex, t.wrapper, t.id, t.amount, t.kind));
            emit LockOpened(nextIndex, t.wrapper, t.id, t.amount, t.kind);
            ++lockChanges;
        }
        history = keccak256(abi.encode(history, uint256(2), f[1]));
    }

    // One pending payment at a time. Keep indices stable until anyone merges.
    function deposit(uint128, uint256) public pure override {
        revert("delivery required");
    }

    function depositWithDelivery(uint128 amount, uint256 commitment, bytes calldata ciphertext) external {
        require(pending[0] == 0);
        require(ciphertext.length == 221);
        uint256 index = nextIndex;
        super.deposit(amount, commitment);
        deliver(index, _depositLeaf(_parameters(), scope, amount, commitment, address(0), 0), ciphertext);
    }

    function deliver(uint256 index, uint256 leaf, bytes calldata ciphertext) internal override {
        history = keccak256(abi.encode(history, uint256(1), index, leaf, keccak256(ciphertext)));
        super.deliver(index, leaf, ciphertext);
    }

    function checkpoint() external view returns (uint256, uint256, bytes32, uint256, uint256, uint256, bytes32) {
        return (nextIndex, root, approvedRoot, spendCount, lockChanges, scope, history);
    }

    function insertOutputs(bytes memory params, uint256 left, uint256 right) internal override returns (uint256) {
        if (!queued) return super.insertOutputs(params, left, right);
        require(left != 0 && left < FIELD && right < FIELD && nextIndex + (right == 0 ? 1 : 2) <= 1 << DEPTH);
        pending = [left, right];
        return nextIndex;
    }

    function merge() external {
        require(pending[0] != 0);
        super.insertOutputs(_parameters(), pending[0], pending[1]);
        delete pending;
    }
}
