// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20 {
    function balanceOf(address) external view returns (uint256);
    function transfer(address,uint256) external returns (bool);
    function transferFrom(address,address,uint256) external returns (bool);
}

contract Vault {
    error Denied(uint8 rule);
    error Unauthorized();
    error TransferFailed();
    error Reentrant();

    address public immutable owner;
    IERC20 public immutable asset;
    address public signer;
    uint256 public expiry;
    uint256 public version = 1;
    uint256 public cap;
    uint256 public budget;
    bool public paused;
    bool private locked;
    mapping(address => uint256) private allowedAt;
    uint256 public policyGeneration;
    struct Bucket { uint256 hour; uint256 amount; }
    Bucket[25] private buckets;

    event PolicyChanged(uint256 indexed version);
    event DelegationChanged(address indexed signer, uint256 expiry, uint256 version);
    event PauseChanged(bool paused, uint256 version);
    event Executed(address indexed recipient, uint256 amount, uint256 version);
    event Funded(address indexed from, uint256 amount);
    event Withdrawn(uint256 amount);

    constructor(address token) {
        if (token.code.length == 0) revert TransferFailed();
        owner = msg.sender;
        asset = IERC20(token);
    }

    modifier ownerOnly() { if (msg.sender != owner) revert Unauthorized(); _; }
    modifier guard() { if (locked) revert Reentrant(); locked = true; _; locked = false; }

    function configure(uint256 limit, uint256 daily, address[] calldata recipients) external ownerOnly {
        if (recipients.length > 64) revert Denied(4);
        ++policyGeneration;
        for (uint256 i; i < recipients.length; ++i) {
            if (recipients[i] == address(0) || recipients[i] == address(this)) revert Denied(4);
            allowedAt[recipients[i]] = policyGeneration;
        }
        cap = limit;
        budget = daily;
        emit PolicyChanged(++version);
    }

    function delegate(address next, uint256 until) external ownerOnly {
        if (next == owner || (next == address(0) ? until != 0 : until <= block.timestamp)) revert Denied(3);
        signer = next;
        expiry = until;
        emit DelegationChanged(next, until, ++version);
    }

    function setPaused(bool value) external ownerOnly {
        paused = value;
        emit PauseChanged(value, ++version);
    }

    function deposit(uint256 amount) external guard {
        uint256 previous = asset.balanceOf(address(this));
        if (amount == 0 || !asset.transferFrom(msg.sender, address(this), amount) ||
            asset.balanceOf(address(this)) != previous + amount) revert TransferFailed();
        emit Funded(msg.sender, amount);
    }

    function withdraw(uint256 amount) external ownerOnly guard {
        sendExact(owner, amount);
        emit Withdrawn(amount);
    }

    function sendExact(address recipient, uint256 amount) private {
        uint256 prior = asset.balanceOf(recipient);
        if (amount == 0 || !asset.transfer(recipient, amount) ||
            asset.balanceOf(recipient) != prior + amount) revert TransferFailed();
    }

    function spent() public view returns (uint256 total) {
        uint256 hour = block.timestamp / 1 hours;
        for (uint256 i; i < 25; ++i) {
            Bucket storage b = buckets[i];
            if (b.hour <= hour && hour - b.hour <= 24) total += b.amount;
        }
    }

    function remaining() public view returns (uint256) {
        uint256 consumed = spent();
        return consumed < budget ? budget - consumed : 0;
    }

    function check(address caller, address token, address recipient, uint256 amount,
        uint256 expectedVersion, uint256 deadline) public view returns (uint8) {
        if (paused) return 1;
        if (expectedVersion != version) return 2;
        if (caller == address(0) || caller != signer || block.timestamp >= expiry ||
            block.timestamp >= deadline) return 3;
        if (policyGeneration == 0 || allowedAt[recipient] != policyGeneration) return 4;
        if (token != address(asset) || amount == 0) return 5;
        if (amount > cap) return 6;
        if (amount > remaining()) return 7;
        if (amount > asset.balanceOf(address(this))) return 8;
        return 0;
    }

    function execute(address token, address recipient, uint256 amount,
        uint256 expectedVersion, uint256 deadline) external guard {
        uint8 rule = check(msg.sender, token, recipient, amount, expectedVersion, deadline);
        if (rule != 0) revert Denied(rule);
        uint256 hour = block.timestamp / 1 hours;
        Bucket storage b = buckets[hour % 25];
        if (b.hour != hour) { b.hour = hour; b.amount = 0; }
        b.amount += amount;
        sendExact(recipient, amount);
        emit Executed(recipient, amount, version);
    }
}
