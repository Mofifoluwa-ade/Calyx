// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title VerifierRegistry
 * @notice Registry of verification nodes capable of executing automated test runners,
 * schema validators, and cryptographic proof verifications for Calyx MPP sessions.
 */
contract VerifierRegistry {
    struct Verifier {
        address verifierAddress;
        string capabilityURI;  // e.g. "capability:code-fix-runner/v1"
        string endpointUrl;     // HTTPS endpoint or IPFS hash for runner
        bool isActive;
        uint256 registeredAt;
        uint256 totalVerificationsExecuted;
    }

    address public owner;
    mapping(address => Verifier) public verifiers;
    address[] public verifierAddresses;

    event VerifierRegistered(address indexed verifier, string capabilityURI, string endpointUrl);
    event VerifierStatusUpdated(address indexed verifier, bool isActive);
    event VerificationRecorded(address indexed verifier, bytes32 indexed sessionId, bool passed);

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function registerVerifier(string calldata capabilityURI, string calldata endpointUrl) external {
        require(bytes(capabilityURI).length > 0, "Empty capability");
        
        if (verifiers[msg.sender].verifierAddress == address(0)) {
            verifierAddresses.push(msg.sender);
        }

        verifiers[msg.sender] = Verifier({
            verifierAddress: msg.sender,
            capabilityURI: capabilityURI,
            endpointUrl: endpointUrl,
            isActive: true,
            registeredAt: block.timestamp,
            totalVerificationsExecuted: 0
        });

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

    function getVerifiersCount() external view returns (uint256) {
        return verifierAddresses.length;
    }
}
