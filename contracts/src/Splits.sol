// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title SplitWallet
 * @notice A split's own address. It takes HYPE and any token like a normal wallet; only the Splits contract that made it
 *         can move what it holds, and only into the split's distribution.
 */
contract SplitWallet {
    using SafeERC20 for IERC20;

    address public immutable splits;
    uint256 public immutable id;

    error OnlySplits();

    constructor(uint256 id_) {
        splits = msg.sender;
        id = id_;
    }

    receive() external payable {}

    /// @notice Sends everything it holds of `token` (address(0) = HYPE) to the Splits contract.
    function pull(address token) external returns (uint256 amount) {
        if (msg.sender != splits) revert OnlySplits();
        if (token == address(0)) {
            amount = address(this).balance;
            if (amount != 0) {
                (bool ok,) = splits.call{value: amount}("");
                require(ok);
            }
        } else {
            amount = IERC20(token).balanceOf(address(this));
            if (amount != 0) IERC20(token).safeTransfer(splits, amount);
        }
    }
}

/**
 * @title Splits
 * @notice Shared payout addresses. A split is a list of wallets with shares (in basis points, adding up to 100%) and its
 *         own address. HYPE or tokens sent to that address are divided by the shares when anyone calls `distribute`;
 *         each member's part waits for them in this contract, and anyone can `withdraw` it to them.
 *
 *         A split is either locked (nobody can ever change it) or has a controller who can change its members and
 *         shares, hand control to another wallet, or lock it for good. Before members change, everything it holds of
 *         the tokens passed in (HYPE always) is distributed by the old shares.
 *
 *         The fee (`feeBps` when the split was made, 0.5% at launch, at most 2%) is taken only from HYPE as it's
 *         distributed and goes to the fee vault. Tokens are split without a fee. The contract owner can change only
 *         the fee for splits made afterwards.
 */
contract Splits is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint16 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 200;
    uint256 public constant MAX_MEMBERS = 50;
    uint256 public constant MAX_NAME = 48;
    uint256 public constant MAX_TOKENS = 30;
    address public constant HYPE = address(0);

    struct Split {
        address wallet; // the split's own address
        address creator;
        address controller; // address(0) once locked
        uint40 createdAt;
        uint16 feeBps; // fixed when the split is made
        string name;
        address[] members;
        uint16[] shares; // basis points, add up to BPS
    }

    /// @notice A split with what's waiting at its address.
    struct SplitView {
        uint256 id;
        Split split;
        address[] tokens; // HYPE first, then every token it has distributed
        uint256[] waiting; // held at the split's address, not yet distributed
        uint256[] distributed; // all-time, after the fee
    }

    address payable public immutable feeVault;
    uint16 public feeBps;

    Split[] private _splits;
    mapping(address wallet => uint256) private _idOf; // id + 1
    mapping(uint256 id => address[]) private _tokens; // tokens it has distributed (HYPE not included)
    mapping(uint256 id => mapping(address token => bool)) private _seen;
    mapping(uint256 id => mapping(address token => uint256)) public distributed;
    mapping(address member => uint256[]) private _memberOf; // may hold splits the wallet has left
    mapping(address member => mapping(uint256 id => bool)) private _listed;
    mapping(address controller => uint256[]) private _createdBy;

    mapping(address wallet => mapping(address token => uint256)) public owed;

    event SplitCreated(
        uint256 indexed id,
        address indexed wallet,
        address indexed creator,
        address controller,
        uint16 feeBps,
        string name
    );
    event MembersSet(uint256 indexed id, address[] members, uint16[] shares);
    event ControllerSet(uint256 indexed id, address controller);
    event NameSet(uint256 indexed id, string name);
    event Distributed(uint256 indexed id, address indexed token, uint256 amount, uint256 fee, address by);
    event Withdrawn(address indexed wallet, address indexed token, uint256 amount);
    event FeeSet(uint16 feeBps);

    error InvalidConfig();
    error BadSplit();
    error BadMembers();
    error BadName();
    error NotController();
    error TooManyTokens();
    error NothingOwed();
    error TransferFailed();
    error NotAWallet();

    constructor(address owner_, address payable feeVault_, uint16 feeBps_) Ownable(owner_) {
        if (feeVault_ == address(0)) revert InvalidConfig();
        feeVault = feeVault_;
        _setFee(feeBps_);
    }

    /// @dev Only the splits' own wallets send HYPE here (as it's distributed).
    receive() external payable {
        if (_idOf[msg.sender] == 0) revert NotAWallet();
    }

    // ------------------------------------------------------------------- splits

    /// @notice Makes a split and its address. `controlled` false locks it for good; true lets the sender change it.
    function create(string calldata name, address[] calldata members, uint16[] calldata shares, bool controlled)
        external
        returns (uint256 id, address wallet)
    {
        _checkName(name);
        _checkMembers(members, shares);
        id = _splits.length;
        wallet = address(new SplitWallet(id));
        Split storage s = _splits.push();
        s.wallet = wallet;
        s.creator = msg.sender;
        s.controller = controlled ? msg.sender : address(0);
        s.createdAt = uint40(block.timestamp);
        s.feeBps = feeBps;
        s.name = name;
        s.members = members;
        s.shares = shares;
        _idOf[wallet] = id + 1;
        _createdBy[msg.sender].push(id);
        _list(id, members);
        emit SplitCreated(id, wallet, msg.sender, s.controller, feeBps, name);
        emit MembersSet(id, members, shares);
    }

    /// @notice The controller changes the members and shares. What the split holds of HYPE and of `tokens` is first
    ///         distributed by the old shares.
    function setMembers(uint256 id, address[] calldata members, uint16[] calldata shares, address[] calldata tokens)
        external
        nonReentrant
    {
        Split storage s = _controlled(id);
        _checkMembers(members, shares);
        _distribute(id, HYPE);
        for (uint256 i; i < tokens.length; ++i) {
            if (tokens[i] != HYPE) _distribute(id, tokens[i]);
        }
        s.members = members;
        s.shares = shares;
        _list(id, members);
        emit MembersSet(id, members, shares);
    }

    /// @notice Hands control to another wallet, or locks the split for good with address(0).
    function setController(uint256 id, address controller) external {
        Split storage s = _controlled(id);
        s.controller = controller;
        emit ControllerSet(id, controller);
    }

    function setName(uint256 id, string calldata name) external {
        Split storage s = _controlled(id);
        _checkName(name);
        s.name = name;
        emit NameSet(id, name);
    }

    // ------------------------------------------------------------------- anyone

    /// @notice Divides everything the split holds of each of `tokens` (address(0) = HYPE) between its members.
    function distribute(uint256 id, address[] calldata tokens) external nonReentrant {
        _split(id);
        for (uint256 i; i < tokens.length; ++i) {
            _distribute(id, tokens[i]);
        }
    }

    /// @notice Distributes `token` and pays every member their part at once. A member whose wallet won't take it keeps
    ///         it owed, to withdraw later.
    function distributeAndPay(uint256 id, address token) external nonReentrant {
        Split storage s = _split(id);
        _distribute(id, token);
        for (uint256 i; i < s.members.length; ++i) {
            _pay(s.members[i], token, false);
        }
    }

    /// @notice Pays `wallet` everything it's owed in each of `tokens`. Anyone can call it; it only ever pays `wallet`.
    function withdraw(address wallet, address[] calldata tokens)
        external
        nonReentrant
        returns (uint256[] memory amounts)
    {
        amounts = new uint256[](tokens.length);
        bool any;
        for (uint256 i; i < tokens.length; ++i) {
            amounts[i] = _pay(wallet, tokens[i], true);
            any = any || amounts[i] != 0;
        }
        if (!any) revert NothingOwed();
    }

    // -------------------------------------------------------------------- reads

    function splitCount() external view returns (uint256) {
        return _splits.length;
    }

    function getSplit(uint256 id) public view returns (SplitView memory v) {
        Split storage s = _split(id);
        v.id = id;
        v.split = s;
        address[] storage ts = _tokens[id];
        v.tokens = new address[](ts.length + 1);
        v.waiting = new uint256[](ts.length + 1);
        v.distributed = new uint256[](ts.length + 1);
        v.waiting[0] = s.wallet.balance;
        v.distributed[0] = distributed[id][HYPE];
        for (uint256 i; i < ts.length; ++i) {
            v.tokens[i + 1] = ts[i];
            v.waiting[i + 1] = _balanceOf(ts[i], s.wallet);
            v.distributed[i + 1] = distributed[id][ts[i]];
        }
    }

    function getSplits(uint256[] calldata ids) external view returns (SplitView[] memory out) {
        out = new SplitView[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            out[i] = getSplit(ids[i]);
        }
    }

    /// @notice The split a wallet address belongs to, or reverts if it isn't one.
    function idOf(address wallet) external view returns (uint256) {
        uint256 i = _idOf[wallet];
        if (i == 0) revert BadSplit();
        return i - 1;
    }

    /// @notice Splits a wallet is (or was) a member of.
    function splitsOf(address member) external view returns (uint256[] memory) {
        return _memberOf[member];
    }

    function createdBy(address creator) external view returns (uint256[] memory) {
        return _createdBy[creator];
    }

    /// @notice What `wallet` is owed in each of `tokens`.
    function owedMany(address wallet, address[] calldata tokens) external view returns (uint256[] memory out) {
        out = new uint256[](tokens.length);
        for (uint256 i; i < tokens.length; ++i) {
            out[i] = owed[wallet][tokens[i]];
        }
    }

    // -------------------------------------------------------------------- owner

    /// @notice Changes the fee for splits made from now on. Splits already made keep theirs.
    function setFee(uint16 feeBps_) external onlyOwner {
        _setFee(feeBps_);
    }

    // ----------------------------------------------------------------- internal

    function _distribute(uint256 id, address token) private {
        Split storage s = _splits[id];
        uint256 before = token == HYPE ? address(this).balance : IERC20(token).balanceOf(address(this));
        SplitWallet(payable(s.wallet)).pull(token);
        // What actually arrived (a token can take a cut in transit).
        uint256 amount = (token == HYPE ? address(this).balance : IERC20(token).balanceOf(address(this))) - before;
        if (amount == 0) return;
        if (token != HYPE && !_seen[id][token]) {
            if (_tokens[id].length >= MAX_TOKENS) revert TooManyTokens();
            _seen[id][token] = true;
            _tokens[id].push(token);
        }
        uint256 fee = token == HYPE ? (amount * s.feeBps) / BPS : 0;
        uint256 rest = amount - fee;
        uint256 given;
        uint256 n = s.members.length;
        for (uint256 i = 1; i < n; ++i) {
            uint256 part = (rest * s.shares[i]) / BPS;
            owed[s.members[i]][token] += part;
            given += part;
        }
        owed[s.members[0]][token] += rest - given; // the first member also gets the rounding dust
        distributed[id][token] += rest;
        emit Distributed(id, token, rest, fee, msg.sender);
        if (fee != 0) {
            (bool ok,) = feeVault.call{value: fee}("");
            if (!ok) revert TransferFailed();
        }
    }

    function _pay(address wallet, address token, bool strict) private returns (uint256 amount) {
        amount = owed[wallet][token];
        if (amount == 0) return 0;
        owed[wallet][token] = 0;
        bool ok;
        if (token == HYPE) {
            (ok,) = wallet.call{value: amount}("");
        } else {
            ok = _tryTransfer(token, wallet, amount);
        }
        if (!ok) {
            if (strict) revert TransferFailed();
            owed[wallet][token] = amount;
            return 0;
        }
        emit Withdrawn(wallet, token, amount);
    }

    function _tryTransfer(address token, address to, uint256 amount) private returns (bool) {
        (bool ok, bytes memory ret) = token.call(abi.encodeCall(IERC20.transfer, (to, amount)));
        return ok && (ret.length == 0 ? token.code.length != 0 : abi.decode(ret, (bool)));
    }

    function _balanceOf(address token, address who) private view returns (uint256) {
        (bool ok, bytes memory ret) = token.staticcall(abi.encodeCall(IERC20.balanceOf, (who)));
        return ok && ret.length >= 32 ? abi.decode(ret, (uint256)) : 0;
    }

    function _list(uint256 id, address[] calldata members) private {
        for (uint256 i; i < members.length; ++i) {
            if (!_listed[members[i]][id]) {
                _listed[members[i]][id] = true;
                _memberOf[members[i]].push(id);
            }
        }
    }

    function _checkMembers(address[] calldata members, uint16[] calldata shares) private pure {
        uint256 n = members.length;
        if (n == 0 || n > MAX_MEMBERS || shares.length != n) revert BadMembers();
        uint256 total;
        for (uint256 i; i < n; ++i) {
            if (members[i] == address(0) || shares[i] == 0) revert BadMembers();
            for (uint256 j; j < i; ++j) {
                if (members[j] == members[i]) revert BadMembers();
            }
            total += shares[i];
        }
        if (total != BPS) revert BadMembers();
    }

    function _checkName(string calldata name) private pure {
        uint256 n = bytes(name).length;
        if (n == 0 || n > MAX_NAME) revert BadName();
    }

    function _split(uint256 id) private view returns (Split storage) {
        if (id >= _splits.length) revert BadSplit();
        return _splits[id];
    }

    function _controlled(uint256 id) private view returns (Split storage s) {
        s = _split(id);
        if (s.controller == address(0) || msg.sender != s.controller) revert NotController();
    }

    function _setFee(uint16 feeBps_) private {
        if (feeBps_ > MAX_FEE_BPS) revert InvalidConfig();
        feeBps = feeBps_;
        emit FeeSet(feeBps_);
    }
}
