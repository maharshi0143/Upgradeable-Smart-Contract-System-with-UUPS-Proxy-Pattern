const { ethers, upgrades } = require("hardhat");

async function main() {
    const PROXY_ADDRESS = "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0"; // User must replace this or we pass it as env var

    if (PROXY_ADDRESS === "YOUR_PROXY_ADDRESS_HERE") {
        console.error("Please set PROXY_ADDRESS in the script");
        return;
    }

    const TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
    console.log("Upgrading TokenVault to V2...");
    const vault = await upgrades.upgradeProxy(PROXY_ADDRESS, TokenVaultV2);
    console.log("TokenVault upgraded to V2");

    const implementationAddress = await upgrades.erc1967.getImplementationAddress(await vault.getAddress());
    console.log("TokenVaultV2 Implementation deployed to:", implementationAddress);
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
