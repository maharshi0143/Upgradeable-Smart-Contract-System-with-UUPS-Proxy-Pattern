const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("TokenVaultV1", function () {
    let TokenVaultV1;
    let vault;
    let mockToken;
    let owner;
    let user1;
    let user2;

    const DEPOSIT_FEE = 500; // 5%

    beforeEach(async function () {
        [owner, user1, user2] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        mockToken = await MockERC20.deploy("Mock Token", "MTK");
        await mockToken.waitForDeployment(); // Hardhat ethers v6

        TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
        vault = await upgrades.deployProxy(TokenVaultV1, [await mockToken.getAddress(), owner.address, DEPOSIT_FEE], {
            initializer: "initialize",
            kind: "uups",
        });
        await vault.waitForDeployment();

        // Mint tokens to users
        await mockToken.mint(owner.address, ethers.parseEther("1000"));
        await mockToken.mint(user1.address, ethers.parseEther("1000"));
        await mockToken.mint(user2.address, ethers.parseEther("1000"));

        // Approve vault
        await mockToken.connect(user1).approve(await vault.getAddress(), ethers.MaxUint256);
        await mockToken.connect(user2).approve(await vault.getAddress(), ethers.MaxUint256);
    });

    it("should initialize with correct parameters", async function () {
        expect(await vault.depositFee()).to.equal(DEPOSIT_FEE);
        expect(await vault.token()).to.equal(await mockToken.getAddress());
        expect(await vault.getImplementationVersion()).to.equal("V1");
    });

    it("should allow deposits and update balances", async function () {
        const depositAmount = ethers.parseEther("100");
        await vault.connect(user1).deposit(depositAmount);

        const fee = (depositAmount * BigInt(DEPOSIT_FEE)) / 10000n;
        const expectedBalance = depositAmount - fee;

        expect(await vault.balanceOf(user1.address)).to.equal(expectedBalance);
        expect(await vault.totalDeposits()).to.equal(expectedBalance);
    });

    it("should deduct deposit fee correctly", async function () {
        const depositAmount = ethers.parseEther("1000");
        await vault.connect(user1).deposit(depositAmount);

        const fee = (depositAmount * BigInt(DEPOSIT_FEE)) / 10000n;
        const expectedBalance = depositAmount - fee;
        const vaultTokenBalance = await mockToken.balanceOf(await vault.getAddress());

        // The vault receives the FULL amount, but credits the user less
        expect(vaultTokenBalance).to.equal(depositAmount);
        expect(await vault.balanceOf(user1.address)).to.equal(expectedBalance);
    });

    it("should allow withdrawals and update balances", async function () {
        const depositAmount = ethers.parseEther("100");
        await vault.connect(user1).deposit(depositAmount);

        const balance = await vault.balanceOf(user1.address);
        const initialUserTokenBalance = await mockToken.balanceOf(user1.address);

        await vault.connect(user1).withdraw(balance);

        expect(await vault.balanceOf(user1.address)).to.equal(0);
        expect(await mockToken.balanceOf(user1.address)).to.equal(initialUserTokenBalance + balance);
    });

    it("should prevent withdrawal of more than balance", async function () {
        const depositAmount = ethers.parseEther("100");
        await vault.connect(user1).deposit(depositAmount);

        const balance = await vault.balanceOf(user1.address);
        await expect(vault.connect(user1).withdraw(balance + 1n)).to.be.revertedWith("Insufficient balance");
    });

    it("should prevent reinitialization", async function () {
        await expect(vault.initialize(await mockToken.getAddress(), owner.address, DEPOSIT_FEE))
            .to.be.reverted; // OpenZeppelin 5.0 custom error uses InvalidInitialization usually, but generic reverted check is safe for now unless specific
    });
});
