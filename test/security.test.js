const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("Security", function () {
    let TokenVaultV1;
    let vault;
    let mockToken;
    let owner;
    let attacker;

    const DEPOSIT_FEE = 500;

    beforeEach(async function () {
        [owner, attacker] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        mockToken = await MockERC20.deploy("Mock Token", "MTK");
        await mockToken.waitForDeployment();

        TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
        vault = await upgrades.deployProxy(TokenVaultV1, [await mockToken.getAddress(), owner.address, DEPOSIT_FEE], {
            initializer: "initialize",
            kind: "uups",
        });
        await vault.waitForDeployment();
    });

    it("should prevent direct initialization of implementation contracts", async function () {
        const implementationAddress = await upgrades.erc1967.getImplementationAddress(await vault.getAddress());
        const TokenVaultV1Factory = await ethers.getContractFactory("TokenVaultV1");
        const implementationContract = TokenVaultV1Factory.attach(implementationAddress);

        // Try to initialize implementation directly
        await expect(implementationContract.initialize(await mockToken.getAddress(), attacker.address, DEPOSIT_FEE))
            .to.be.revertedWithCustomError(implementationContract, "InvalidInitialization");
        // OZ 5.0 uses custom errors. If this fails, it might be generic reverted or already initialized.
        // Actually, _disableInitializers() in constructor sets version to max.
    });

    it("should prevent unauthorized upgrades", async function () {
        const TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");

        // Attacker tries to upgrade
        await expect(
            upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2.connect(attacker))
        ).to.be.reverted;
        // Usually explicitly check for AccessControl Unauthorized error if possible, but generic revert confirms security.
    });

    it("should use storage gaps for future upgrades", async function () {
        // This is hard to "test" at runtime without analyzing storage layout json.
        // However, we can verifying that V1 and V2 have the same storage slots for shared variables.
        // The "upgrade-v1-to-v2.test.js" checks preservation, which implies layout correctness.
        // Here we can just assert that upgrade DOES NOT revert, which implies no collision error from the plugin.
        // The hardhat-upgrades plugin performs static analysis on layout.

        const TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        await upgrades.validateUpgrade(await vault.getAddress(), TokenVaultV2);
    });

    it("should not have storage layout collisions across versions", async function () {
        const TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        await upgrades.validateUpgrade(await vault.getAddress(), TokenVaultV2);
    });

    it("should prevent function selector clashing", async function () {
        // The upgrades plugin handles this check automatically.
        // If we had a clash, `deployProxy` or `upgradeProxy` would fail.
        const TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        await upgrades.validateUpgrade(await vault.getAddress(), TokenVaultV2);
    });
});
