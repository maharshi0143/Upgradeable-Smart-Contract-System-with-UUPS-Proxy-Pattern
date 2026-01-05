const { ethers, upgrades } = require("hardhat");

async function main() {
    const [deployer] = await ethers.getSigners();
    console.log("Deploying contracts with the account:", deployer.address);

    // Deploy Mock Token (Production would use real token)
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const token = await MockERC20.deploy("Mock Token", "MTK");
    await token.waitForDeployment();
    const tokenAddress = await token.getAddress();
    console.log("MockToken deployed to:", tokenAddress);

    // Deploy V1
    const DEPOSIT_FEE = 500; // 5%
    const TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
    const vault = await upgrades.deployProxy(TokenVaultV1, [tokenAddress, deployer.address, DEPOSIT_FEE], {
        initializer: "initialize",
        kind: "uups",
    });
    await vault.waitForDeployment();
    console.log("TokenVaultV1 Proxy deployed to:", await vault.getAddress());

    const implementationAddress = await upgrades.erc1967.getImplementationAddress(await vault.getAddress());
    console.log("TokenVaultV1 Implementation deployed to:", implementationAddress);
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
