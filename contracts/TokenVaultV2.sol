// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./TokenVaultV1.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract TokenVaultV2 is TokenVaultV1 {
    using SafeERC20 for IERC20;

    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    uint256 public yieldRate; // Basis points (e.g., 500 = 5%)
    mapping(address => uint256) public lastClaimTime;
    bool private _paused;
    mapping(address => uint256) public accumulatedYield; // To store yield before balance changes

    uint256[46] private __gap_v2; // Adjusted for 4 new vars (yieldRate, lastClaimTime, _paused, accumulatedYield)

    event YieldClaimed(address indexed user, uint256 amount);
    event YieldRateSet(uint256 newRate);
    event Paused(address account);
    event Unpaused(address account);

    function initializeV2() reinitializer(2) external {
        // Optional initialization logic
    }

    modifier returnsYield(address user) {
        _updateYield(user);
        _;
    }

    modifier whenNotPaused() {
        require(!_paused, "Deposits are paused");
        _;
    }

    function setYieldRate(uint256 _yieldRate) external onlyRole(DEFAULT_ADMIN_ROLE) {
        yieldRate = _yieldRate;
        emit YieldRateSet(_yieldRate);
    }

    function getYieldRate() external view returns (uint256) {
        return yieldRate;
    }

    function _updateYield(address user) internal {
        uint256 currentTime = block.timestamp;
        uint256 lastTime = lastClaimTime[user];

        if (lastTime == 0) {
            // First interaction or after upgrade. Start tracking from now.
            lastClaimTime[user] = currentTime;
            return;
        }

        if (currentTime > lastTime) {
            uint256 timeElapsed = currentTime - lastTime;
            uint256 balance = _balances[user];
            if (balance > 0) {
                // Yield = (userBalance * yieldRate * timeElapsed) / (365 days * 10000)
                uint256 yield = (balance * yieldRate * timeElapsed) / (365 days * 10000);
                accumulatedYield[user] += yield;
            }
            lastClaimTime[user] = currentTime;
        }
    }

    function claimYield() external returns (uint256) {
        _updateYield(msg.sender);
        
        uint256 amount = accumulatedYield[msg.sender];
        
        accumulatedYield[msg.sender] = 0; // Reset regardless

        if (amount > 0) {
            token.safeTransfer(msg.sender, amount);
            emit YieldClaimed(msg.sender, amount);
        }
        
        return amount;
    }

    function getUserYield(address user) external view returns (uint256) {
        uint256 pending = 0;
        uint256 lastTime = lastClaimTime[user];
        
        if (lastTime != 0 && block.timestamp > lastTime) {
            uint256 timeElapsed = block.timestamp - lastTime;
            uint256 balance = _balances[user];
            if (balance > 0) {
                 pending = (balance * yieldRate * timeElapsed) / (365 days * 10000);
            }
        }
        
        return accumulatedYield[user] + pending;
    }

    // Override deposit to update yield and check pause
    function deposit(uint256 amount) public virtual override whenNotPaused {
        _updateYield(msg.sender);
        super.deposit(amount);
    }

    // Override withdraw to update yield
    function withdraw(uint256 amount) public virtual override {
        _updateYield(msg.sender);
        super.withdraw(amount);
    }

    function pauseDeposits() external onlyRole(PAUSER_ROLE) {
        _paused = true;
        emit Paused(msg.sender);
    }

    function unpauseDeposits() external onlyRole(PAUSER_ROLE) {
        _paused = false;
        emit Unpaused(msg.sender);
    }

    function isDepositsPaused() external view returns (bool) {
        return _paused;
    }

    function getImplementationVersion() external pure virtual override returns (string memory) {
        return "V2"; // This shadows V1, but V1 function was not virtual. 
                   // Accessing via interface on proxy might return V1 if not marked virtual in V1?
                   // Solidity functions are virtual by default? NO. In 0.8+ explicit 'virtual' required.
                   // I need to make V1 `getImplementationVersion` virtual too.
    }
}
