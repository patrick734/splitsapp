// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {SplitsFeeVault} from "../src/SplitsFeeVault.sol";
import {Splits, SplitWallet} from "../src/Splits.sol";

contract Coin is ERC20 {
    constructor() ERC20("Coin", "COIN") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// Keeps 1% of every transfer.
contract TaxCoin is ERC20 {
    constructor() ERC20("Tax", "TAX") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 tax = value / 100;
            super._update(from, address(0xdead), tax);
            value -= tax;
        }
        super._update(from, to, value);
    }
}

contract Rejects {
    receive() external payable {
        revert("no");
    }
}

contract SplitsTest is Test {
    SplitsFeeVault vault;
    Splits sp;
    Coin coin;
    address me = makeAddr("me");
    address a = makeAddr("a");
    address b = makeAddr("b");
    address c = makeAddr("c");
    address payer = makeAddr("payer");

    function setUp() public {
        vault = new SplitsFeeVault(address(this), makeAddr("treasury"));
        sp = new Splits(address(this), payable(address(vault)), 50);
        coin = new Coin();
        vm.deal(payer, 1000 ether);
    }

    function _three() internal pure returns (address[] memory m, uint16[] memory s) {
        m = new address[](3);
        s = new uint16[](3);
        (s[0], s[1], s[2]) = (5000, 3000, 2000);
    }

    function _split(bool controlled) internal returns (uint256 id, address wallet) {
        (address[] memory m, uint16[] memory s) = _three();
        (m[0], m[1], m[2]) = (a, b, c);
        vm.prank(me);
        (id, wallet) = sp.create("Team", m, s, controlled);
    }

    function _one(address t) internal pure returns (address[] memory x) {
        x = new address[](1);
        x[0] = t;
    }

    function _pay(address to, uint256 v) internal {
        vm.prank(payer);
        (bool ok,) = to.call{value: v}("");
        assertTrue(ok);
    }

    function test_hypeSplit() public {
        (uint256 id, address wallet) = _split(false);
        assertEq(sp.idOf(wallet), id);
        assertEq(SplitWallet(payable(wallet)).splits(), address(sp));
        _pay(wallet, 10 ether);
        Splits.SplitView memory v = sp.getSplit(id);
        assertEq(v.tokens[0], address(0));
        assertEq(v.waiting[0], 10 ether);

        vm.prank(c); // anyone
        sp.distribute(id, _one(address(0)));
        assertEq(address(vault).balance, 0.05 ether); // 0.5%
        assertEq(sp.owed(a, address(0)), 4.975 ether);
        assertEq(sp.owed(b, address(0)), 2.985 ether);
        assertEq(sp.owed(c, address(0)), 1.99 ether);
        assertEq(sp.distributed(id, address(0)), 9.95 ether);
        assertEq(sp.getSplit(id).waiting[0], 0);

        sp.withdraw(b, _one(address(0))); // anyone can trigger it; it pays b
        assertEq(b.balance, 2.985 ether);
        vm.expectRevert(Splits.NothingOwed.selector);
        sp.withdraw(b, _one(address(0)));

        // distributeAndPay pays everyone at once.
        _pay(wallet, 1 ether);
        sp.distributeAndPay(id, address(0));
        assertEq(a.balance, 4.975 ether + 0.4975 ether);
        assertEq(b.balance, 2.985 ether + 0.2985 ether);
        assertEq(c.balance, 1.99 ether + 0.199 ether); // what it was still owed from before is paid too
        assertEq(sp.owed(c, address(0)), 0);
        assertEq(address(sp).balance, 0);
        assertEq(address(vault).balance, 0.055 ether);
    }

    function test_tokensAreFeeFree() public {
        (uint256 id, address wallet) = _split(false);
        coin.mint(wallet, 1000 ether);
        address[] memory ts = new address[](2);
        ts[0] = address(coin);
        ts[1] = address(0); // nothing there: a no-op
        sp.distribute(id, ts);
        assertEq(sp.owed(a, address(coin)), 500 ether);
        assertEq(sp.owed(b, address(coin)), 300 ether);
        assertEq(sp.owed(c, address(coin)), 200 ether);
        Splits.SplitView memory v = sp.getSplit(id);
        assertEq(v.tokens.length, 2);
        assertEq(v.tokens[1], address(coin));
        assertEq(v.distributed[1], 1000 ether);
        coin.mint(wallet, 7);
        assertEq(sp.getSplit(id).waiting[1], 7);

        sp.withdraw(a, ts);
        assertEq(coin.balanceOf(a), 500 ether);
        assertEq(address(vault).balance, 0);

        // Dust goes to the first member.
        sp.distribute(id, ts);
        assertEq(sp.owed(a, address(coin)), 7 - 2 - 1);
    }

    function test_taxedTokenCreditsWhatArrived() public {
        TaxCoin tax = new TaxCoin();
        (uint256 id, address wallet) = _split(false);
        tax.mint(wallet, 100 ether);
        sp.distribute(id, _one(address(tax)));
        assertEq(sp.distributed(id, address(tax)), 99 ether);
        assertEq(tax.balanceOf(address(sp)), 99 ether);
        uint256 owedAll = sp.owed(a, address(tax)) + sp.owed(b, address(tax)) + sp.owed(c, address(tax));
        assertEq(owedAll, 99 ether);
    }

    function test_controllerRules() public {
        (uint256 locked,) = _split(false);
        (uint256 id, address wallet) = _split(true);
        (address[] memory m, uint16[] memory s) = _three();
        (m[0], m[1], m[2]) = (a, b, me);

        vm.prank(me);
        vm.expectRevert(Splits.NotController.selector);
        sp.setMembers(locked, m, s, new address[](0)); // locked: nobody can change it
        vm.prank(a);
        vm.expectRevert(Splits.NotController.selector);
        sp.setMembers(id, m, s, new address[](0));

        // Before members change, what's there is split by the old shares.
        _pay(wallet, 1 ether);
        coin.mint(wallet, 100 ether);
        vm.prank(me);
        sp.setMembers(id, m, s, _one(address(coin)));
        assertEq(sp.owed(c, address(0)), 0.199 ether);
        assertEq(sp.owed(c, address(coin)), 20 ether);
        assertEq(sp.owed(me, address(0)), 0);
        assertEq(sp.splitsOf(me).length, 1);
        assertEq(sp.splitsOf(c).length, 2); // still listed (it was a member)

        vm.prank(me);
        sp.setName(id, "Core team");
        vm.prank(me);
        sp.setController(id, a);
        vm.prank(me);
        vm.expectRevert(Splits.NotController.selector);
        sp.setName(id, "x");
        vm.prank(a);
        sp.setController(id, address(0)); // locks it
        vm.prank(a);
        vm.expectRevert(Splits.NotController.selector);
        sp.setName(id, "x");
        assertEq(sp.getSplit(id).split.name, "Core team");
        assertEq(sp.createdBy(me).length, 2);
    }

    function test_memberRules() public {
        address[] memory m = new address[](2);
        uint16[] memory s = new uint16[](2);
        (m[0], m[1]) = (a, b);
        (s[0], s[1]) = (5000, 4999);
        vm.expectRevert(Splits.BadMembers.selector);
        sp.create("x", m, s, false); // doesn't add up to 100%
        (s[0], s[1]) = (5000, 5000);
        m[1] = a;
        vm.expectRevert(Splits.BadMembers.selector);
        sp.create("x", m, s, false); // duplicate
        m[1] = address(0);
        vm.expectRevert(Splits.BadMembers.selector);
        sp.create("x", m, s, false);
        m[1] = b;
        (s[0], s[1]) = (10_000, 0);
        vm.expectRevert(Splits.BadMembers.selector);
        sp.create("x", m, s, false); // zero share
        vm.expectRevert(Splits.BadMembers.selector);
        sp.create("x", new address[](0), new uint16[](0), false);
        (s[0], s[1]) = (5000, 5000);
        vm.expectRevert(Splits.BadName.selector);
        sp.create("", m, s, false);
        vm.expectRevert(Splits.BadName.selector);
        sp.create(string(new bytes(49)), m, s, false);

        address[] memory many = new address[](51);
        uint16[] memory sh = new uint16[](51);
        for (uint256 i; i < 51; ++i) {
            many[i] = address(uint160(0x1000 + i));
            sh[i] = i == 0 ? 10_000 - 50 * 196 : 196;
        }
        vm.expectRevert(Splits.BadMembers.selector);
        sp.create("x", many, sh, false);
    }

    function test_onlyTheSplitMovesItsWallet() public {
        (, address wallet) = _split(false);
        _pay(wallet, 1 ether);
        vm.expectRevert(SplitWallet.OnlySplits.selector);
        SplitWallet(payable(wallet)).pull(address(0));
        // HYPE sent straight to the Splits contract is refused (it would be stuck).
        vm.prank(payer);
        (bool ok,) = address(sp).call{value: 1 ether}("");
        assertFalse(ok);
        vm.expectRevert(Splits.BadSplit.selector);
        sp.idOf(payer);
        vm.expectRevert(Splits.BadSplit.selector);
        sp.distribute(9, _one(address(0)));
    }

    function test_rejectingMemberDoesNotBlock() public {
        Rejects r = new Rejects();
        address[] memory m = new address[](2);
        uint16[] memory s = new uint16[](2);
        (m[0], m[1]) = (address(r), b);
        (s[0], s[1]) = (5000, 5000);
        (uint256 id, address wallet) = sp.create("x", m, s, false);
        _pay(wallet, 2 ether);
        sp.distributeAndPay(id, address(0));
        assertEq(b.balance, 0.995 ether);
        assertEq(sp.owed(address(r), address(0)), 0.995 ether);
        vm.expectRevert(Splits.TransferFailed.selector);
        sp.withdraw(address(r), _one(address(0)));
    }

    function test_feeIsFixedPerSplit() public {
        (uint256 x, address wx) = _split(false);
        sp.setFee(200);
        (uint256 y, address wy) = _split(false);
        vm.expectRevert(Splits.InvalidConfig.selector);
        sp.setFee(201);
        vm.prank(me);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, me));
        sp.setFee(0);
        _pay(wx, 10 ether);
        _pay(wy, 10 ether);
        sp.distribute(x, _one(address(0)));
        sp.distribute(y, _one(address(0)));
        assertEq(address(vault).balance, 0.05 ether + 0.2 ether);
        vault.withdraw();
        assertEq(makeAddr("treasury").balance, 0.25 ether);
    }

    function testFuzz_everythingAddsUp(uint16 s0, uint16 s1, uint96 v1, uint96 v2, uint128 t1, uint16 fee) public {
        s0 = uint16(bound(s0, 1, 9998));
        s1 = uint16(bound(s1, 1, 9999 - s0));
        fee = uint16(bound(fee, 0, 200));
        sp.setFee(fee);
        address[] memory m = new address[](3);
        uint16[] memory s = new uint16[](3);
        (m[0], m[1], m[2]) = (a, b, c);
        (s[0], s[1], s[2]) = (s0, s1, 10_000 - s0 - s1);
        (uint256 id, address wallet) = sp.create("f", m, s, false);
        vm.deal(payer, uint256(v1) + v2);
        _pay(wallet, v1);
        sp.distribute(id, _one(address(0)));
        _pay(wallet, v2);
        sp.distributeAndPay(id, address(0));
        coin.mint(wallet, t1);
        sp.distributeAndPay(id, address(coin));

        assertEq(a.balance + b.balance + c.balance + address(vault).balance, uint256(v1) + v2);
        assertEq(address(sp).balance, 0);
        assertEq(coin.balanceOf(a) + coin.balanceOf(b) + coin.balanceOf(c), t1);
        assertEq(coin.balanceOf(address(sp)), 0);
        // Each member got at least its share, rounded down; the first gets the dust.
        uint256 rest = uint256(t1);
        assertGe(coin.balanceOf(b), (rest * s1) / 10_000);
        assertLe(coin.balanceOf(b), (rest * s1) / 10_000);
    }
}
