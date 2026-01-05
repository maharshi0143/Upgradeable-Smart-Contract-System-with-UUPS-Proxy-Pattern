const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("Upgrade V2 to V3", function () {
    let TokenVaultV1, TokenVaultV2, TokenVaultV3;
    let vault;
    let mockToken;
    let owner;
    let user1;

    const DEPOSIT_FEE = 500;
    const YIELD_RATE = 1000;
    const WITHDRAWAL_DELAY = 86400; // 1 day

    beforeEach(async function () {
        [owner, user1] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        mockToken = await MockERC20.deploy("Mock Token", "MTK");
        await mockToken.waitForDeployment();

        // Deploy V1
        TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
        vault = await upgrades.deployProxy(TokenVaultV1, [await mockToken.getAddress(), owner.address, DEPOSIT_FEE], {
            initializer: "initialize",
            kind: "uups"
        });

        // Upgrade to V2
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2);
        await vault.setYieldRate(YIELD_RATE);

        // Setup User and Deposit
        await mockToken.mint(user1.address, ethers.parseEther("1000"));
        await mockToken.connect(user1).approve(await vault.getAddress(), ethers.MaxUint256);
        await vault.connect(user1).deposit(ethers.parseEther("100"));
    });

    it("should preserve all V2 state after upgrade", async function () {
        const yieldRate = await vault.getYieldRate();
        const balanceBefore = await vault.balanceOf(user1.address);

        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV3);

        expect(await vault.getYieldRate()).to.equal(yieldRate);
        expect(await vault.balanceOf(user1.address)).to.equal(balanceBefore);
        expect(await vault.getImplementationVersion()).to.equal("V3");
    });

    it("should allow setting withdrawal delay", async function () {
        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV3);

        await vault.setWithdrawalDelay(WITHDRAWAL_DELAY);
        expect(await vault.getWithdrawalDelay()).to.equal(WITHDRAWAL_DELAY);
    });

    it("should handle withdrawal requests correctly", async function () {
        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV3);
        await vault.setWithdrawalDelay(WITHDRAWAL_DELAY);

        const amount = ethers.parseEther("10");
        await vault.connect(user1).requestWithdrawal(amount);

        const request = await vault.getWithdrawalRequest(user1.address);
        expect(request[0]).to.equal(amount);
        // request[1] is timestamp
    });

    it("should enforce withdrawal delay", async function () {
        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV3);
        await vault.setWithdrawalDelay(WITHDRAWAL_DELAY);

        const amount = ethers.parseEther("10");
        await vault.connect(user1).requestWithdrawal(amount);

        await expect(vault.connect(user1).executeWithdrawal()).to.be.revertedWith("Withdrawal delay not met");
    });

    it("should allow emergency withdrawals", async function () {
        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV3);

        // Should bypass delay and withdraw ALL
        const balance = await vault.balanceOf(user1.address);
        // Note: V1/V2 balance logic deducts fee on deposit.
        // balance is what is in `_balances`.

        await vault.connect(user1).emergencyWithdraw();

        expect(await vault.balanceOf(user1.address)).to.equal(0);
    });

    it("should prevent premature withdrawal execution", async function () {
        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV3);
        await vault.setWithdrawalDelay(WITHDRAWAL_DELAY);

        await vault.connect(user1).requestWithdrawal(ethers.parseEther("10"));

        await expect(vault.connect(user1).executeWithdrawal()).to.be.revertedWith("Withdrawal delay not met");
    });
});
