// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/SparkTree.sol";
import "../src/privacy/ProofEnvelopeLib.sol";
import "../src/privacy/CalyxWhirVerifier.sol";
import "./mocks/LegacyTestToken.sol";

// Forge-only integration. ProveKit verifies every spend outside the EVM.
// There is no deployable verifier here. Never run with untrusted FFI inputs.
library WhirBridge {
    function run(string memory command, string memory key) internal returns (bytes memory) {
        string[] memory args = new string[](4);
        args[0] = "node";
        args[1] = "../packages/shield-circuits/v4/ffi.mjs";
        args[2] = command;
        args[3] = key;
        return Vm(address(uint160(uint256(keccak256("hevm cheat code"))))).ffi(args);
    }
}

struct Terms {
    address wrapper;
    uint256 id;
    uint128 amount;
    uint256 kind;
    uint64 deadline;
    address refund;
}

/// @dev Test fixture only: a single token, latest root, test-controlled ASP
/// and two fixed wrapper identities. No governance or production policy.
abstract contract TestLedger is SparkTree {
    LegacyTestToken private immutable token;
    uint256 internal immutable scope;
    address private immutable operator;
    bytes32 public approvedRoot;
    mapping(bytes32 => bool) private spent;
    mapping(address => mapping(uint256 => bool)) private used;
    mapping(uint256 => Terms) private positions;
    mapping(uint256 => bool) private released;
    event Delivery(uint256 indexed index, uint256 leaf, bytes ciphertext);
    function deliver(uint256 index, uint256 leaf, bytes calldata ciphertext) internal virtual {
        emit Delivery(index, leaf, ciphertext);
    }
    event Spent(bytes32 indexed nullifier);
    function onRefund(uint256) internal virtual {}

    constructor(address a, address b, LegacyTestToken asset) SparkTree(a, b) {
        token = asset;
        operator = msg.sender;
        scope = _hash(
            _parameters(), [uint256(401), block.chainid, uint160(address(this)), uint160(address(asset)), 0, 0, 0, 0]
        );
    }

    function approveRoot(bytes32 value) external {
        require(msg.sender == operator && value != 0);
        approvedRoot = value;
    }

    function deposit(uint128 amount, uint256 commitment) public virtual {
        require(token.transferFrom(msg.sender, address(this), amount));
        bytes memory params = _parameters();
        _append(params, _depositLeaf(params, scope, amount, commitment, address(0), 0));
    }

    function release(uint256 index) external {
        Terms memory t = positions[index];
        require(t.refund == msg.sender && t.kind != 0 && block.timestamp < t.deadline, "release");
        released[index] = true;
    }

    function refund(uint256 index) external {
        Terms memory t = positions[index];
        require(t.wrapper != address(0) && block.timestamp >= t.deadline, "refund");
        delete positions[index];
        onRefund(index);
        require(token.transfer(t.refund, t.amount));
    }

    function verify(ProofEnvelopeLib.ProofEnvelope calldata e, Terms calldata t, bytes memory params) internal virtual;

    function insertOutputs(bytes memory params, uint256 left, uint256 right) internal virtual returns (uint256) {
        return right == 0 ? _append(params, left) : _appendPair(params, left, right);
    }

    function hexDigest(bytes32 digest) private pure returns (bytes memory result) {
        bytes16 digits = "0123456789abcdef";
        result = new bytes(66);
        result[0] = "0";
        result[1] = "x";
        for (uint256 i; i < 32; ++i) {
            result[2 + 2 * i] = digits[uint8(digest[i]) >> 4];
            result[3 + 2 * i] = digits[uint8(digest[i]) & 15];
        }
    }

    function spend(ProofEnvelopeLib.ProofEnvelope calldata e, bytes[] calldata messages, Terms calldata t) external {
        ProofEnvelopeLib.validateEnvelope(e, address(this));
        require(e.reader == address(this) && e.noteVersion == 4 && e.publicInputs.length == 12);
        bytes32[] calldata w = e.publicInputs;
        require(!spent[w[1]], "spent");
        require(uint256(w[0]) == root && w[2] == approvedRoot && approvedRoot != 0, "roots");
        string memory action = "shield:spend";
        uint256 index = uint256(w[11]);
        if (w[9] != 0) {
            Terms memory input = positions[index];
            require(
                input.wrapper != address(0) && uint160(input.wrapper) == uint256(w[9]) && input.id == uint256(w[10]),
                "lock"
            );
            require(block.timestamp < input.deadline && released[index], "unreleased");
            action = input.kind == 0 ? "gift:redeem" : "escrow:settle";
            delete positions[index];
        }
        if (t.wrapper != address(0)) {
            require(!used[t.wrapper][t.id] && t.refund == msg.sender && t.deadline > block.timestamp);
            require(
                t.kind == 0
                    ? t.wrapper == 0x4444444444444444444444444444444444444444
                    : t.kind <= 2 && t.wrapper == 0x5555555555555555555555555555555555555555
            );
            action = "lock:fund";
            used[t.wrapper][t.id] = true;
            positions[nextIndex] = t;
            released[nextIndex] = t.kind == 0;
        } else {
            require(t.deadline == 0 && t.refund == address(0) && t.id == 0 && t.amount == 0 && t.kind == 0);
        }
        bytes32 digest = keccak256(abi.encode(messages, t.deadline, uint160(t.refund)));
        require(keccak256(bytes(e.purpose)) == keccak256(abi.encodePacked(action, ":", hexDigest(digest))), "purpose");
        bytes memory params = _parameters();
        verify(e, t, params);
        spent[w[1]] = true;
        emit Spent(w[1]);
        uint256 count;
        if (w[3] != 0 && w[4] != 0) {
            require(messages.length == 2 && messages[0].length == 221 && messages[1].length == 221);
            uint256 position = insertOutputs(params, uint256(w[3]), uint256(w[4]));
            deliver(position, uint256(w[3]), messages[0]);
            deliver(position + 1, uint256(w[4]), messages[1]);
            count = 2;
        } else {
            for (uint256 i = 3; i <= 4; ++i) {
                if (w[i] == 0) continue;
                require(messages[count++].length == 221);
                uint256 position = insertOutputs(params, uint256(w[i]), 0);
                deliver(position, uint256(w[i]), messages[count - 1]);
            }
        }
        require(count == messages.length);
        if (w[5] != 0) require(token.transfer(address(uint160(uint256(w[6]))), uint256(w[5])));
        if (w[7] != 0) require(token.transfer(address(uint160(uint256(w[8]))), uint256(w[7])));
    }
}

/// Local Anvil fixture. The verifier is deployed at a predicted CREATE address.
contract WhirEvmTestPool is TestLedger {
    WhirStages public immutable verifier;

    constructor(address a, address b, LegacyTestToken asset, WhirStages v) TestLedger(a, b, asset) {
        verifier = v;
    }

    function verify(ProofEnvelopeLib.ProofEnvelope calldata e, Terms calldata t, bytes memory) internal view override {
        require(e.proofSystemId == verifier.SYSTEM() && e.proofSystemVersion == verifier.SYSTEM_VERSION());
        require(e.circuitId == verifier.CIRCUIT() && e.circuitVersion == verifier.VERSION());
        if (t.wrapper == address(0)) {
            require(
                verifier.verifyProof(e.circuitId, e.circuitVersion, e.contextHash, e.proof, e.publicInputs), "proof"
            );
        } else {
            bytes32[4] memory terms =
                [bytes32(uint256(uint160(t.wrapper))), bytes32(t.id), bytes32(uint256(t.amount)), bytes32(t.kind)];
            require(verifier.verifyFundingProof(e.contextHash, e.proof, e.publicInputs, terms), "funding");
        }
    }
}

contract WhirTestPool is TestLedger {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    constructor(address a, address b, LegacyTestToken asset) TestLedger(a, b, asset) {}

    function verify(ProofEnvelopeLib.ProofEnvelope calldata e, Terms calldata t, bytes memory params)
        internal
        override
    {
        require(e.proofSystemId == keccak256("calyx-whir") && e.proofSystemVersion == keccak256("1"));
        require(e.circuitId == keccak256("spend") && e.circuitVersion == keccak256("4-whir-1"));
        // The FFI process checks the file digest, runs the native verifier
        // and returns its public fields. Recompute the expected fields here.
        bytes memory result = WhirBridge.run("verify", vm.toString(keccak256(e.proof)));
        require(result.length == 640);
        uint256[20] memory fields = abi.decode(result, (uint256[20]));
        for (uint256 i; i < 12; ++i) {
            require(fields[i] == uint256(e.publicInputs[i]), "statement");
        }
        require(
            fields[12] == scope && fields[13] == uint256(e.contextHash) >> 128
                && fields[14] == uint128(uint256(e.contextHash)),
            "context"
        );
        require(
            fields[15]
                == _hash(params, [uint256(409), scope, fields[13], fields[14], fields[1], fields[6], fields[8], 0])
        );
        require(
            fields[16] == uint160(t.wrapper) && fields[17] == t.id && fields[18] == t.amount && fields[19] == t.kind,
            "terms"
        );
    }
}

contract WhirIntegrationTest is Test {
    WhirTestPool private constant pool = WhirTestPool(0x1111111111111111111111111111111111111111);
    LegacyTestToken private constant token = LegacyTestToken(0x3333333333333333333333333333333333333333);

    function test_SpendWithNativeWhir() public {
        // Normal forge test does not opt into subprocess execution.
        vm.skip(bytes(vm.envOr("CALYX_WHIR_TEST_DIR", string(""))).length == 0);
        vm.chainId(31337);
        bytes memory params = vm.parseBytes(vm.trim(vm.readFile("test/fixtures/spark-t9.hex")));
        address a = address(new SparkParameters(params, 0));
        address b = address(new SparkParameters(params, 21888));
        deployCodeTo("LegacyTestToken.sol:LegacyTestToken", address(token));
        deployCodeTo("WhirIntegration.t.sol:WhirTestPool", abi.encode(a, b, token), address(pool));
        token.mint(address(this), 100);
        token.approve(address(pool), 100);
        pool.deposit(100, abi.decode(WhirBridge.run("load", "deposit"), (uint256)));
        for (uint256 i; i < 8; ++i) {
            (ProofEnvelopeLib.ProofEnvelope memory e, bytes[] memory messages, Terms memory t) =
                abi.decode(WhirBridge.run("load", vm.toString(i)), (ProofEnvelopeLib.ProofEnvelope, bytes[], Terms));
            pool.approveRoot(e.publicInputs[2]);
            if (i == 0) {
                bytes32 original = e.contextHash;
                e.contextHash = bytes32(0);
                vm.expectPartialRevert(ProofEnvelopeLib.ContextMismatch.selector);
                pool.spend(e, messages, t);
                e.contextHash = original;
            }
            if (i == 5) {
                vm.expectRevert(bytes("unreleased"));
                pool.spend(e, messages, t);
                uint256 index = uint256(e.publicInputs[11]);
                vm.expectRevert(bytes("release"));
                pool.release(index);
                vm.prank(address(777));
                pool.release(index);
            }
            if (i == 7) {
                uint256 index = uint256(e.publicInputs[11]);
                vm.expectRevert(bytes("refund"));
                pool.refund(index);
                vm.warp(e.expiry);
                pool.refund(index);
                vm.expectRevert(bytes("refund"));
                pool.refund(index);
                vm.expectRevert(bytes("lock"));
                pool.spend(e, messages, t);
                break;
            }
            vm.prank(address(777));
            pool.spend(e, messages, t);
            vm.expectRevert(bytes("spent"));
            pool.spend(e, messages, t);
            assertEq(token.balanceOf(address(pool)), i == 0 ? 100 : 40);
        }
        assertEq(token.balanceOf(address(123)), 59);
        assertEq(token.balanceOf(address(456)), 1);
        assertEq(token.balanceOf(address(777)), 18);
        assertEq(token.balanceOf(address(pool)), 22);
    }
}
