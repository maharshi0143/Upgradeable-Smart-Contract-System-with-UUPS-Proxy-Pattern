# TokenVault UUPS Upgradeable System

This project implements a production-grade upgradeable smart contract system using the UUPS (Universal Upgradeable Proxy Standard) pattern. The system evolves through three versions:

- **V1**: Basic deposit and withdrawal functionality with fee and access control.
- **V2**: Adds yield generation (based on time) and deposit pausing.
- **V3**: Adds withdrawal delays (request/execute pattern) and emergency withdrawal.

## Structure

- `contracts/`: Smart contracts for V1, V2, V3 and Mocks.
- `test/`: Comprehensive test suite verifying functionality, upgrades, and security.
- `scripts/`: Deployment and upgrade scripts.

## Installation and Setup

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Compile Contracts**:
   ```bash
   npx hardhat compile
   ```

3. **Run Tests**:
   To run the full suite of 24 tests covering functionality, upgrades, and security:
   ```bash
   npx hardhat test
   ```

## Deployment and Upgrades

1. **Start Local Node**:
   Start a local blockchain instance in a separate terminal:
   ```bash
   npx hardhat node
   ```

2. **Deploy V1**:
   Deploys the UUPS proxy and V1 implementation.
   ```bash
   npx hardhat run scripts/deploy-v1.js --network localhost
   ```

3. **Upgrade to V2**:
   Upgrades the logic to V2, keeping state intact. Update `PROXY_ADDRESS` in script if needed.
   ```bash
   npx hardhat run scripts/upgrade-to-v2.js --network localhost
   ```

4. **Upgrade to V3**:
   Upgrades logic to V3. Update `PROXY_ADDRESS` in script if needed.
   ```bash
   npx hardhat run scripts/upgrade-to-v3.js --network localhost
   ```

## Storage Layout Strategy

We strictly adhere to an **Append-Only** storage strategy to prevent collisions during upgrades:

1.  **Inheritance**: `TokenVaultV2` inherits from `TokenVaultV1`, and `TokenVaultV3` from `TokenVaultV2`. This ensures the base storage layout is preserved exactly.
2.  **Storage Gaps**: Each version implements a storage gap (e.g., `uint256[46] __gap`) at the end of the contract.
    *   **V1 Gap**: 50 slots reserved (reduced by 4 for state variables).
    *   **V2 Gap**: 46 slots (reduced for V2 vars).
    *   **V3 Gap**: 48 slots (reduced for V3 vars).
    *   *Note*: While gaps in child contracts are useful for mixins, our linear inheritance ensures that if we were to insert a middling contract, we have space. More importantly, we never modify existing variable types or order.
3.  **Visualization**:
    *   Slot 0-50: V1 State + Gap
    *   Slot 51-100: V2 State + Gap
    *   Slot 101+: V3 State

## Access Control Design

We use `AccessControlUpgradeable` to manage permissions securely:

*   **DEFAULT_ADMIN_ROLE**:
    *   Highest privilege.
    *   Can grant/revoke other roles.
    *   Can set critical system parameters (e.g., `setYieldRate`, `setWithdrawalDelay`).
    *   Initially granted to the deployer.

*   **UPGRADER_ROLE**:
    *   Specifically required to authorize `_authorizeUpgrade`.
    *   Ensures only designated keys can change the implementation logic effectively preventing unauthorized upgrades.

*   **PAUSER_ROLE**:
    *   Introduced in V2.
    *   Can call `pauseDeposits` and `unpauseDeposits` for emergency stops.

## Design Decisions & Limitations

*   **Yield Calculation**: Yield is calculated linearly based on time (simple interest logic) to save gas. It does not compound automatically. Checkpointing (updating `lastClaimTime`) happens on every balance-changing action to prevent gaming.
*   **Withdrawal Delay**: V3 enforces a strict request-wait-execute flow. This adds friction but prevents flash-crash withdrawals.
*   **Gas vs Security**: We prioritized security checks (e.g., `whenNotPaused`, strict role checks) over absolute gas minimization.
*   **Initialization**: Initializers are protected with `initializer` and `reinitializer` modifiers. Implementation contracts verify `_disableInitializers()` in the constructor to prevent direct takeover.
