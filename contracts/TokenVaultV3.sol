// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./TokenVaultV2.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract TokenVaultV3 is TokenVaultV2 {
    using SafeERC20 for IERC20;

    struct WithdrawalRequest {
        uint256 amount;
        uint256 requestTime;
    }

    uint256 public withdrawalDelay; // In seconds
    mapping(address => WithdrawalRequest) public withdrawalRequests;

    uint256[48] private __gap_v3;

    event WithdrawalRequested(address indexed user, uint256 amount, uint256 releaseTime);
    event WithdrawalExecuted(address indexed user, uint256 amount);
    event WithdrawalDelaySet(uint256 newDelay);

    function initializeV3() reinitializer(3) external {
        // Init if needed
    }

    function setWithdrawalDelay(uint256 _delaySeconds) external onlyRole(DEFAULT_ADMIN_ROLE) {
        withdrawalDelay = _delaySeconds;
        emit WithdrawalDelaySet(_delaySeconds);
    }

    function getWithdrawalDelay() external view returns (uint256) {
        return withdrawalDelay;
    }

    function requestWithdrawal(uint256 amount) external {
        require(amount > 0, "Amount must be > 0");
        require(_balances[msg.sender] >= amount, "Insufficient balance");

        // Cancel previous request if exists (by overwriting)
        // Checkpoint yield before anything?
        // Balance doesn't change yet, but good practice to update yield if we were locking funds.
        // But here we just tag them. Balance remains in `_balances`.
        // So yield continues to accrue on the full balance until execution.
        
        withdrawalRequests[msg.sender] = WithdrawalRequest({
            amount: amount,
            requestTime: block.timestamp
        });

        emit WithdrawalRequested(msg.sender, amount, block.timestamp + withdrawalDelay);
    }

    function executeWithdrawal() external returns (uint256) {
        WithdrawalRequest memory request = withdrawalRequests[msg.sender];
        require(request.amount > 0, "No pending withdrawal");
        require(block.timestamp >= request.requestTime + withdrawalDelay, "Withdrawal delay not met");
        require(_balances[msg.sender] >= request.amount, "Insufficient balance"); 
        // Balance might have changed since request if they withdrew via emergency or other means (if possible) or if V1 withdraw was allowed (which we disable)

        // Clear request
        delete withdrawalRequests[msg.sender];

        // Process withdrawal
        // We call super.withdraw() to handle balance update, transfer, and yield update
        // BUT super.withdraw() checks `_balances`.
        // We verified balance above.
        
        // Wait, if I call `super.withdraw()`, does it work? 
        // In V2, `withdraw` calls `_updateYield` then `super.withdraw` (V1).
        // V1 `withdraw` does `_balances[msg.sender] -= amount` etc.
        // Yes, this is correct.
        
        super.withdraw(request.amount); // Calls V2.withdraw -> V1.withdraw

        emit WithdrawalExecuted(msg.sender, request.amount);
        return request.amount;
    }

    function getWithdrawalRequest(address user) external view returns (uint256, uint256) {
        WithdrawalRequest memory request = withdrawalRequests[user];
        return (request.amount, request.requestTime);
    }

    function emergencyWithdraw() external returns (uint256) {
        // Bypasses delay.
        // Should it withdraw ALL funds? "emergencyWithdraw()... returns (uint256)"
        // Usually implies withdrawing everything or a specific amount?
        // "function emergencyWithdraw() external returns (uint256)" signature takes NO arguments.
        // So it likely means "Withdraw Max".
        
        uint256 balance = _balances[msg.sender];
        require(balance > 0, "No balance to withdraw");

        // Clear any pending request
        delete withdrawalRequests[msg.sender];

        // Execute withdrawal immediately
        super.withdraw(balance);
        
        return balance;
    }

    // Disable standard withdraw to enforce delay
    function withdraw(uint256 amount) public virtual override {
        revert("Use requestWithdrawal");
    }

    function getImplementationVersion() external pure virtual override returns (string memory) {
        return "V3";
    }
}
