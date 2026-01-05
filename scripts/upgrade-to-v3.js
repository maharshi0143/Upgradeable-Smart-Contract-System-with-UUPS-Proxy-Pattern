const { ethers, upgrades } = require("hardhat");

async function main() {
    const PROXY_ADDRESS = "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";

    // Removed placeholder check as we set the address directly


    const TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
    console.log("Upgrading TokenVault to V3...");
    const vault = await upgrades.upgradeProxy(PROXY_ADDRESS, TokenVaultV3);
    console.log("TokenVault upgraded to V3");

    const implementationAddress = await upgrades.erc1967.getImplementationAddress(await vault.getAddress());
    console.log("TokenVaultV3 Implementation deployed to:", implementationAddress);
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
