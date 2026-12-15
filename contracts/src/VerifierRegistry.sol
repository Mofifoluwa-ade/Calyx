// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title VerifierRegistry
 * @notice Registry of verification nodes for Calyx sessions. Registration
 * alone grants nothing: a verifier is inactive until the owner approves it,
 * re-registering never resets status or counters, and only owner-approved
 * active verifiers can record verifications (audit M3, 2026-12-15).
 * Records are still self-reported events, not proof; consumers must not
 * treat them as attestation until signed records are added.
 */
contract VerifierRegistry {
    struct Verifier {
        address verifierAddress;
        string capabilityURI;
        string endpointUrl;
        bool isActive;
        uint256 registeredAt;
        uint256 totalVerificationsExecuted;
    }

    uint256 public constant MAX_URI_LENGTH = 256;

    address public owner;
    address public pendingOwner;
    mapping(address => Verifier) public verifiers;
    address[] public verifierAddresses;

    event VerifierRegistered(address indexed verifier, string capabilityURI, string endpointUrl);
    event VerifierStatusUpdated(address indexed verifier, bool isActive);
    event VerificationRecorded(address indexed verifier, bytes32 indexed sessionId, bool passed);
    event OwnershipTransferStarted(address indexed currentOwner, address indexed pendingOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    /// @notice Register or update URIs. New verifiers start inactive pending
    /// owner approval; updates preserve status, counter and registeredAt.
    function registerVerifier(string calldata capabilityURI, string calldata endpointUrl) external {
        require(bytes(capabilityURI).length > 0, "Empty capability");
        require(bytes(capabilityURI).length <= MAX_URI_LENGTH, "Capability URI too long");
        require(bytes(endpointUrl).length <= MAX_URI_LENGTH, "Endpoint URL too long");

        Verifier storage verifier = verifiers[msg.sender];
        if (verifier.verifierAddress == address(0)) {
            verifier.verifierAddress = msg.sender;
            verifier.isActive = false;
            verifier.registeredAt = block.timestamp;
            verifierAddresses.push(msg.sender);
        }
        verifier.capabilityURI = capabilityURI;
        verifier.endpointUrl = endpointUrl;
        emit VerifierRegistered(msg.sender, capabilityURI, endpointUrl);
    }

    function setVerifierStatus(address verifierAddr, bool isActive) external onlyOwner {
        require(verifiers[verifierAddr].verifierAddress != address(0), "Verifier not registered");
        verifiers[verifierAddr].isActive = isActive;
        emit VerifierStatusUpdated(verifierAddr, isActive);
    }

    function recordVerification(bytes32 sessionId, bool passed) external {
        require(verifiers[msg.sender].isActive, "Caller not an active verifier");
        verifiers[msg.sender].totalVerificationsExecuted += 1;
        emit VerificationRecorded(msg.sender, sessionId, passed);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "Invalid owner");
        pendingOwner = newOwner;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "Only pending owner");
        emit OwnershipTransferred(owner, pendingOwner);
        owner = pendingOwner;
        pendingOwner = address(0);
    }

    function getVerifiersCount() external view returns (uint256) {
        return verifierAddresses.length;
    }
}
