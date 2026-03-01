/**
 * Register SparkForge on ERC-8004 Identity Registry (Base mainnet)
 * 
 * Steps:
 * 1. Check ETH balance for gas
 * 2. If insufficient, swap USDC → ETH via Uniswap V3
 * 3. Register on-chain with agentURI pointing to our hosted agent card
 */

import { createPublicClient, createWalletClient, http, parseAbi, encodeFunctionData, parseUnits, maxUint256 } from "viem";
import { base } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";

const PRIVATE_KEY = "0xa1242091c04bd31c268476733f00f0d8236912aa342b0737c738e6b6dca2b177";
const WALLET = "0x6dC88e65c36c256ed6937f83c4b22CBbBE1894FD";
const IDENTITY_REGISTRY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const WETH = "0x4200000000000000000000000000000000000006";
const AGENT_URI = "https://sparkforge.vercel.app/.well-known/agent-card.json";

// Uniswap V3 SwapRouter02 on Base
const SWAP_ROUTER = "0x2626664c2603336E57B271c5C0b26F421741e481";

const account = privateKeyToAccount(PRIVATE_KEY);

const publicClient = createPublicClient({ chain: base, transport: http() });
const walletClient = createWalletClient({ account, chain: base, transport: http() });

const ERC20_ABI = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
]);

const IDENTITY_ABI = parseAbi([
  "function register(string agentURI) external returns (uint256 agentId)",
  "function balanceOf(address owner) external view returns (uint256)",
]);

const SWAP_ROUTER_ABI = parseAbi([
  "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) external payable returns (uint256 amountOut)",
]);

async function main() {
  console.log("=== SparkForge ERC-8004 Registration ===\n");

  // Check if already registered
  const existingBalance = await publicClient.readContract({
    address: IDENTITY_REGISTRY,
    abi: IDENTITY_ABI,
    functionName: "balanceOf",
    args: [WALLET],
  });
  
  if (Number(existingBalance) > 0) {
    console.log("⚠️  Wallet already has", Number(existingBalance), "registered agent(s).");
    console.log("Proceeding with new registration anyway...\n");
  }

  // Check balances
  const ethBalance = await publicClient.getBalance({ address: WALLET });
  const usdcBalance = await publicClient.readContract({
    address: USDC, abi: ERC20_ABI, functionName: "balanceOf", args: [WALLET],
  });

  console.log(`ETH balance: ${Number(ethBalance) / 1e18} ETH`);
  console.log(`USDC balance: ${Number(usdcBalance) / 1e6} USDC`);

  const MIN_ETH = BigInt(500_000_000_000_000); // 0.0005 ETH (~$1.50)
  
  if (ethBalance < MIN_ETH) {
    console.log("\n⛽ Need more ETH for gas. Swapping 1 USDC → ETH...\n");
    
    const swapAmount = parseUnits("1", 6); // 1 USDC
    
    // Check allowance
    const allowance = await publicClient.readContract({
      address: USDC, abi: ERC20_ABI, functionName: "allowance",
      args: [WALLET, SWAP_ROUTER],
    });
    
    if (allowance < swapAmount) {
      console.log("Approving USDC spend...");
      const approveTx = await walletClient.writeContract({
        address: USDC, abi: ERC20_ABI, functionName: "approve",
        args: [SWAP_ROUTER, maxUint256],
      });
      console.log("Approve tx:", approveTx);
      await publicClient.waitForTransactionReceipt({ hash: approveTx });
      console.log("✅ Approved\n");
    }

    // Swap USDC → WETH via Uniswap V3
    console.log("Swapping 1 USDC → ETH...");
    const swapTx = await walletClient.writeContract({
      address: SWAP_ROUTER,
      abi: SWAP_ROUTER_ABI,
      functionName: "exactInputSingle",
      args: [{
        tokenIn: USDC,
        tokenOut: WETH,
        fee: 500, // 0.05% pool
        recipient: WALLET,
        amountIn: swapAmount,
        amountOutMinimum: BigInt(0), // Accept any amount (small swap)
        sqrtPriceLimitX96: BigInt(0),
      }],
    });
    console.log("Swap tx:", swapTx);
    await publicClient.waitForTransactionReceipt({ hash: swapTx });
    
    // Check new balance
    const newEth = await publicClient.getBalance({ address: WALLET });
    console.log(`✅ New ETH balance: ${Number(newEth) / 1e18} ETH\n`);
  }

  // Register on ERC-8004
  console.log("📝 Registering on ERC-8004 Identity Registry...");
  console.log("Agent URI:", AGENT_URI);
  
  const registerTx = await walletClient.writeContract({
    address: IDENTITY_REGISTRY,
    abi: IDENTITY_ABI,
    functionName: "register",
    args: [AGENT_URI],
  });
  
  console.log("Register tx:", registerTx);
  const receipt = await publicClient.waitForTransactionReceipt({ hash: registerTx });
  
  // Extract agentId from Transfer event
  const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  let agentId = "unknown";
  for (const log of receipt.logs) {
    if (log.topics[0] === TRANSFER_TOPIC && log.topics.length >= 4) {
      agentId = BigInt(log.topics[3]).toString();
      break;
    }
  }

  console.log("\n🎉 REGISTERED!");
  console.log("Agent ID:", agentId);
  console.log("Chain: Base (eip155:8453)");
  console.log("Contract:", IDENTITY_REGISTRY);
  console.log("Tx:", `https://basescan.org/tx/${registerTx}`);
  console.log("Agent Card:", AGENT_URI);
}

main().catch(console.error);
