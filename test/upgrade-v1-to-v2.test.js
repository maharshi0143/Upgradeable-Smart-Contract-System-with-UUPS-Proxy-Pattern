const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("Upgrade V1 to V2", function () {
    let TokenVaultV1, TokenVaultV2;
    let vault;
    let mockToken;
    let owner;
    let user1;

    const DEPOSIT_FEE = 500; // 5%
    const YIELD_RATE = 1000; // 10%

    beforeEach(async function () {
        [owner, user1] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        mockToken = await MockERC20.deploy("Mock Token", "MTK");
        await mockToken.waitForDeployment();

        // Deploy V1
        TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
        vault = await upgrades.deployProxy(TokenVaultV1, [await mockToken.getAddress(), owner.address, DEPOSIT_FEE], {
            initializer: "initialize",
            kind: "uups",
        });
        await vault.waitForDeployment();

        // Setup User 1
        await mockToken.mint(user1.address, ethers.parseEther("1000"));
        await mockToken.connect(user1).approve(await vault.getAddress(), ethers.MaxUint256);

        // Deposit in V1
        await vault.connect(user1).deposit(ethers.parseEther("100"));
    });

    it("should preserve user balances after upgrade", async function () {
        const balanceBefore = await vault.balanceOf(user1.address);

        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2);

        expect(await vault.balanceOf(user1.address)).to.equal(balanceBefore);
        expect(await vault.getImplementationVersion()).to.equal("V2");
    });

    it("should preserve total deposits after upgrade", async function () {
        const totalDepositsBefore = await vault.totalDeposits();

        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2);

        expect(await vault.totalDeposits()).to.equal(totalDepositsBefore);
    });

    it("should maintain admin access control after upgrade", async function () {
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2);

        const DEFAULT_ADMIN_ROLE = await vault.DEFAULT_ADMIN_ROLE();
        expect(await vault.hasRole(DEFAULT_ADMIN_ROLE, owner.address)).to.be.true;
    });

    it("should allow setting yield rate in V2", async function () {
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2);

        await vault.connect(owner).setYieldRate(YIELD_RATE);
        expect(await vault.getYieldRate()).to.equal(YIELD_RATE);
    });

    it("should prevent non-admin from setting yield rate", async function () {
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2);

        // AccessControl reverts with specific error, we check generic revert to be safe or parse error
        await expect(vault.connect(user1).setYieldRate(YIELD_RATE)).to.be.reverted;
    });

    it("should calculate yield correctly", async function () {
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2);

        await vault.connect(owner).setYieldRate(YIELD_RATE); // 10%

        // Fast forward time: 1 year (365 days)
        await ethers.provider.send("evm_increaseTime", [365 * 24 * 60 * 60]);
        await ethers.provider.send("evm_mine");

        const balance = await vault.balanceOf(user1.address); // e.g., 95 (after 5% fee on 100)

        // Calculation: Balance * Rate * Time / ...
        // Note: Since we didn't interect with V2 yet, lastClaimTime is 0.
        // The code handles this by starting from "now" on first interaction or returning 0?
        // My Implementation: `if (lastTime == 0) return 0;`
        // So if user does `claimYield` for the first time, it sets `lastTime` to `now` and returns 0.
        // This effectively means NO yield for V1 period or the period between upgrade and first action. This is safe.
        // To generate yield, we need an interaction.

        // Action 1: Initialize checking
        await vault.connect(user1).claimYield(); // Returns 0, sets timestamp.

        // Fast forward again
        await ethers.provider.send("evm_increaseTime", [365 * 24 * 60 * 60]);
        await ethers.provider.send("evm_mine");

        const expectedYield = (balance * BigInt(YIELD_RATE)) / 10000n; // 10% of balance

        // Need to have tokens in vault to pay out yield! 
        // MockToken mint to vault for rewards
        await mockToken.mint(await vault.getAddress(), ethers.parseEther("1000"));

        expect(await vault.getUserYield(user1.address)).to.closeTo(expectedYield, ethers.parseEther("0.001"));
    });

    it("should allow pausing deposits in V2", async function () {
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2);

        // Grant PAUSER_ROLE
        const PAUSER_ROLE = await vault.PAUSER_ROLE();
        await vault.grantRole(PAUSER_ROLE, owner.address);

        await vault.pauseDeposits();
        expect(await vault.isDepositsPaused()).to.be.true;

        await expect(vault.connect(user1).deposit(100)).to.be.revertedWith("Deposits are paused");

        await vault.unpauseDeposits();
        await expect(vault.connect(user1).deposit(100)).to.not.be.reverted;
    });
});
