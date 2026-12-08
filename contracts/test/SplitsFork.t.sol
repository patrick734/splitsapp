// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SplitsFeeVault} from "../src/SplitsFeeVault.sol";
import {Splits} from "../src/Splits.sol";

/// A three-way split taking HYPE and real $ROOM on a fork of Elysium. Skipped unless ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract SplitsFork -vv
contract SplitsForkTest is Test {
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function test_teamSplit() public {
        SplitsFeeVault vault = new SplitsFeeVault(address(this), makeAddr("treasury"));
        Splits sp = new Splits(address(this), payable(address(vault)), 50);
        address[] memory m = new address[](3);
        uint16[] memory s = new uint16[](3);
        (m[0], m[1], m[2]) = (makeAddr("dev"), makeAddr("design"), makeAddr("ops"));
        (s[0], s[1], s[2]) = (5000, 3000, 2000);
        (uint256 id, address wallet) = sp.create("Team", m, s, false);

        address payer = makeAddr("payer");
        vm.deal(payer, 20 ether);
        vm.prank(payer);
        (bool ok,) = wallet.call{value: 20 ether}("");
        assertTrue(ok);
        deal(ROOM, wallet, 1_000_000 ether);

        sp.distributeAndPay(id, address(0));
        sp.distributeAndPay(id, ROOM);
        assertEq(m[0].balance, 9.95 ether);
        assertEq(m[1].balance, 5.97 ether);
        assertEq(m[2].balance, 3.98 ether);
        assertEq(address(vault).balance, 0.1 ether);
        assertEq(IERC20(ROOM).balanceOf(m[0]), 500_000 ether);
        assertEq(IERC20(ROOM).balanceOf(m[1]), 300_000 ether);
        assertEq(IERC20(ROOM).balanceOf(m[2]), 200_000 ether);
        assertEq(address(sp).balance, 0);
        assertEq(IERC20(ROOM).balanceOf(address(sp)), 0);
        console2.log("20 HYPE split 9.95 / 5.97 / 3.98 (vault 0.1); 1M ROOM split 500k / 300k / 200k");
    }
}
