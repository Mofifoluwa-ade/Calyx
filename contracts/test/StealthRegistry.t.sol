// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/ERC5564Announcer.sol";
import "../src/privacy/ERC6538Registry.sol";

contract StealthRegistryTest is Test {
    ERC5564Announcer announcer;
    ERC6538Registry registry;
    uint256 constant KEY = 0x5EC12E7;
    address registrant;
    bytes metaAddress = hex"02aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa03bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

    event Announcement(
        uint256 indexed schemeId, address indexed stealthAddress, address indexed caller, bytes ephemeralPubKey, bytes metadata
    );

    function setUp() public {
        announcer = new ERC5564Announcer();
        registry = new ERC6538Registry();
        registrant = vm.addr(KEY);
    }

    function entrySig(uint256 key, uint256 schemeId, bytes memory meta, uint256 nonce) internal view returns (bytes memory) {
        bytes32 digest = keccak256(
            abi.encodePacked(
                "\x19\x01",
                registry.DOMAIN_SEPARATOR(),
                keccak256(abi.encode(registry.ERC6538REGISTRY_ENTRY_TYPE_HASH(), schemeId, keccak256(meta), nonce))
            )
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function test_AnnounceEmitsStandardEvent() public {
        vm.expectEmit(true, true, true, true);
        emit Announcement(1, address(0x1234), address(this), hex"02ff", hex"aa");
        announcer.announce(1, address(0x1234), hex"02ff", hex"aa");
    }

    function test_RegisterKeysDirectly() public {
        vm.prank(registrant);
        registry.registerKeys(1, metaAddress);
        assertEq(registry.stealthMetaAddressOf(registrant, 1), metaAddress);
    }

    function test_RegisterOnBehalfWithSignature() public {
        bytes memory sig = entrySig(KEY, 1, metaAddress, 0);
        vm.prank(address(0x5E1A7)); // relayer
        registry.registerKeysOnBehalf(registrant, 1, sig, metaAddress);
        assertEq(registry.stealthMetaAddressOf(registrant, 1), metaAddress);
        assertEq(registry.nonceOf(registrant), 1);
    }

    function test_RegisterOnBehalfRejectsReplayAndWrongSigner() public {
        bytes memory sig = entrySig(KEY, 1, metaAddress, 0);
        registry.registerKeysOnBehalf(registrant, 1, sig, metaAddress);
        vm.expectRevert(ERC6538Registry.ERC6538Registry__InvalidSignature.selector);
        registry.registerKeysOnBehalf(registrant, 1, sig, metaAddress);

        bytes memory wrong = entrySig(0xBAD, 1, metaAddress, 1);
        vm.expectRevert(ERC6538Registry.ERC6538Registry__InvalidSignature.selector);
        registry.registerKeysOnBehalf(registrant, 1, wrong, metaAddress);
    }

    function test_IncrementNonceInvalidatesPendingSignature() public {
        bytes memory sig = entrySig(KEY, 1, metaAddress, 0);
        vm.prank(registrant);
        registry.incrementNonce();
        vm.expectRevert(ERC6538Registry.ERC6538Registry__InvalidSignature.selector);
        registry.registerKeysOnBehalf(registrant, 1, sig, metaAddress);
    }
}
