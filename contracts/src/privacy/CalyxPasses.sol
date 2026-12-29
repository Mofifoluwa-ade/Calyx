// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./CalyxShieldedPool.sol";

interface IPassToken {
    function balanceOf(address account) external view returns (uint256);

    function transfer(address to, uint256 amount) external returns (bool);

    function transferFrom(address from, address to, uint256 amount) external returns (bool);

    function approve(address spender, uint256 amount) external returns (bool);
}

/**
 * @title CalyxPasses
 * @notice Testnet Pass layer over CalyxShieldedPool. A Pass is a product
 * label attached to a pool deposit note: Gift, Work Payment, Milestone Payout
 * or Escrow Budget. The asset itself lives in the shielded pool, never in this
 * contract. Creating a Pass pulls the token from the creator, deposits it into
 * the pool as a commitment, and records the pass kind and an optional
 * recipient binding.
 *
 * Privacy scope: pass kind, amount, creator, whether a recipient hash is set,
 * acceptance time and ragequit are public on-chain. The note preimage and the
 * eventual spend stay in the pool. Recipient bindings use a salted
 * keccak256(abi.encode(recipient, salt)); the salt travels with the Pass
 * handoff off-chain. This is a testnet convenience, not a production
 * privacy-preserving identity scheme: an accepted Pass reveals the accepter.
 *
 * An Open Pass can be ragequit by its creator through the pool's delayed
 * ragequit path only when the deposit's ASP label is not approved. Once a Pass
 * is Accepted, this contract can no longer cancel it; the recipient controls
 * redemption by spending the note in the pool. No admin withdrawal exists.
 */
contract CalyxPasses {
    enum PassKind {
        Gift,
        WorkPayment,
        MilestonePayout,
        EscrowBudget
    }

    enum PassState {
        Open,
        Accepted,
        Cancelled
    }

    struct Pass {
        PassKind kind;
        PassState state;
        address creator;
        bytes32 recipientHash;
        address token;
        bytes32 commitment;
        uint256 leafIndex;
        uint256 amount;
        uint64 expiry;
        bytes32 metadataHash;
        address acceptedBy;
        uint64 createdAt;
    }

    CalyxShieldedPool public immutable pool;

    uint256 public passCount;
    mapping(uint256 => Pass) public passes;
    bool private _locked;

    event PassCreated(
        uint256 indexed passId,
        PassKind indexed kind,
        address indexed creator,
        bytes32 recipientHash,
        address token,
        bytes32 commitment,
        uint256 leafIndex,
        uint256 amount,
        uint64 expiry,
        bytes32 metadataHash
    );
    event PassAccepted(uint256 indexed passId, address indexed acceptedBy);
    event PassCancelled(uint256 indexed passId, address indexed creator, uint256 refundedAmount);

    modifier nonReentrant() {
        require(!_locked, "reentrant");
        _locked = true;
        _;
        _locked = false;
    }

    constructor(address pool_) {
        require(pool_ != address(0), "pool");
        pool = CalyxShieldedPool(pool_);
    }

    function recipientHashOf(address recipient, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encode(recipient, salt));
    }

    function getPass(uint256 passId) external view returns (Pass memory) {
        return passes[passId];
    }

    /**
     * @notice Creates a value-backed Pass. The caller must approve this
     * contract for `amount` of the pool token first. `commitment` and
     * `metadataHash` are chosen off-chain; the note preimage never enters
     * calldata. `recipientHash == 0` means the Pass is open to any accepter.
     */
    function createPass(
        PassKind kind,
        uint256 amount,
        bytes32 commitment,
        bytes32 label,
        bytes32 recipientHash,
        uint64 expiry,
        bytes32 metadataHash
    ) external nonReentrant returns (uint256 passId) {
        require(amount > 0, "amount");
        require(commitment != bytes32(0), "commitment");
        if (expiry != 0) require(expiry > block.timestamp, "expiry");

        address tokenAddress = address(pool.token());
        IPassToken token = IPassToken(tokenAddress);
        uint256 beforeBalance = token.balanceOf(address(this));
        _safeTransferFrom(token, msg.sender, address(this), amount);
        require(token.balanceOf(address(this)) - beforeBalance == amount, "short transfer");

        _safeApprove(token, address(pool), amount);
        uint256 leafIndex = pool.deposit(amount, commitment, label);
        _safeApprove(token, address(pool), 0);

        passId = passCount;
        passCount += 1;
        passes[passId] = Pass({
            kind: kind,
            state: PassState.Open,
            creator: msg.sender,
            recipientHash: recipientHash,
            token: tokenAddress,
            commitment: commitment,
            leafIndex: leafIndex,
            amount: amount,
            expiry: expiry,
            metadataHash: metadataHash,
            acceptedBy: address(0),
            createdAt: uint64(block.timestamp)
        });

        emit PassCreated(
            passId,
            kind,
            msg.sender,
            recipientHash,
            tokenAddress,
            commitment,
            leafIndex,
            amount,
            expiry,
            metadataHash
        );
    }

    /// @notice Accepts an Open Pass. If the Pass names a recipient, only that
    /// address with the salt chosen at creation may accept it.
    function acceptPass(uint256 passId, bytes32 salt) external {
        Pass storage pass = passes[passId];
        require(pass.creator != address(0), "no pass");
        require(pass.state == PassState.Open, "not open");
        if (pass.expiry != 0) require(block.timestamp <= pass.expiry, "expired");
        if (pass.recipientHash != bytes32(0)) {
            require(recipientHashOf(msg.sender, salt) == pass.recipientHash, "not recipient");
        }
        pass.state = PassState.Accepted;
        pass.acceptedBy = msg.sender;
        emit PassAccepted(passId, msg.sender);
    }

    /**
     * @notice Ragequits an unaccepted Pass through the pool. The pool sends
     * the deposit back here and this contract forwards it to the creator.
     * The pool enforces the screening delay and rejects ASP-approved labels;
     * this contract never blocks or accelerates that path.
     */
    function ragequitPass(uint256 passId) external nonReentrant {
        Pass storage pass = passes[passId];
        require(pass.creator == msg.sender, "not creator");
        require(pass.state == PassState.Open, "not open");
        uint256 beforeBalance = IPassToken(pass.token).balanceOf(address(this));
        pool.ragequit(pass.leafIndex);
        uint256 received = IPassToken(pass.token).balanceOf(address(this)) - beforeBalance;
        require(received == pass.amount, "unexpected return");
        pass.state = PassState.Cancelled;
        _safeTransfer(IPassToken(pass.token), msg.sender, received);
        emit PassCancelled(passId, msg.sender, received);
    }

    function _safeTransfer(IPassToken token, address to, uint256 amount) internal {
        (bool ok, bytes memory data) = address(token).call(
            abi.encodeWithSelector(IPassToken.transfer.selector, to, amount)
        );
        require(ok && (data.length == 0 || abi.decode(data, (bool))), "transfer failed");
    }

    function _safeTransferFrom(IPassToken token, address from, address to, uint256 amount) internal {
        (bool ok, bytes memory data) = address(token).call(
            abi.encodeWithSelector(IPassToken.transferFrom.selector, from, to, amount)
        );
        require(ok && (data.length == 0 || abi.decode(data, (bool))), "transferFrom failed");
    }

    function _safeApprove(IPassToken token, address spender, uint256 amount) internal {
        (bool ok, bytes memory data) = address(token).call(
            abi.encodeWithSelector(IPassToken.approve.selector, spender, amount)
        );
        require(ok && (data.length == 0 || abi.decode(data, (bool))), "approve failed");
    }
}
