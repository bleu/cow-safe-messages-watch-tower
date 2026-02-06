import "dotenv/config";
import { type Hex, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  OrderBookApi,
  SupportedChainId,
  OrderQuoteSideKindSell,
} from "@cowprotocol/cow-sdk";
import SafeApiKit from "@safe-global/api-kit";
import Safe, {
  buildSignatureBytes,
  hashSafeMessage,
} from "@safe-global/protocol-kit";
import { SigningMethod } from "@safe-global/types-kit";

// ============================================================================
// Configuration - Edit these values for your test
// ============================================================================

const CONFIG = {
  chainId: SupportedChainId.GNOSIS_CHAIN,
  rpcUrl: "https://rpc.gnosischain.com",

  // Your Safe address
  safeAddress: process.env.SAFE_ADDRESS as Address,

  // Private key of one of the Safe owners
  ownerPrivateKey: process.env.OWNER_PRIVATE_KEY as Hex,
  ownerAddress: privateKeyToAccount(process.env.OWNER_PRIVATE_KEY as Hex)
    .address,

  // API key to interact with Safe Client Gateway
  safeApiKey: process.env.SAFE_API_KEY as string,

  // Order parameters
  order: {
    sellToken: "0x2a22f9c3b484c3629090FeED35F17Ff8F88f76F0" as Address, // USDC.e on Gnosis
    buyToken: "0x6A023CCd1ff6F2045C3309768eAd9E68F978f6e1" as Address, // WETH on Gnosis
    sellAmount: "1000000", // 1 USDC.e (6 decimals)
  },
};

// ============================================================================
// Constants
// ============================================================================

const COW_SETTLEMENT_ADDRESS =
  "0x9008D19f58AAbD9eD0D60971565AA8510560ab41" as Address;

// ============================================================================
// Types
// ============================================================================

interface OrderParams {
  sellToken: Address;
  buyToken: Address;
  receiver: Address;
  sellAmount: string;
  buyAmount: string;
  validTo: number;
  appData: Hex;
  feeAmount: string;
  kind: "sell" | "buy";
  partiallyFillable: boolean;
  sellTokenBalance: string;
  buyTokenBalance: string;
}

// ============================================================================
// Helpers
// ============================================================================

function createOrderTypedData(order: OrderParams, chainId: number) {
  return {
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
      ],
      Order: [
        { name: "sellToken", type: "address" },
        { name: "buyToken", type: "address" },
        { name: "receiver", type: "address" },
        { name: "sellAmount", type: "uint256" },
        { name: "buyAmount", type: "uint256" },
        { name: "validTo", type: "uint32" },
        { name: "appData", type: "bytes32" },
        { name: "feeAmount", type: "uint256" },
        { name: "kind", type: "string" },
        { name: "partiallyFillable", type: "bool" },
        { name: "sellTokenBalance", type: "string" },
        { name: "buyTokenBalance", type: "string" },
      ],
    },
    domain: {
      name: "Gnosis Protocol",
      version: "v2",
      chainId: chainId,
      verifyingContract: COW_SETTLEMENT_ADDRESS,
    },
    primaryType: "Order" as const,
    message: {
      sellToken: order.sellToken,
      buyToken: order.buyToken,
      receiver: order.receiver,
      sellAmount: order.sellAmount,
      buyAmount: order.buyAmount,
      validTo: order.validTo,
      appData: order.appData,
      feeAmount: "0",
      kind: order.kind,
      partiallyFillable: order.partiallyFillable,
      sellTokenBalance: order.sellTokenBalance,
      buyTokenBalance: order.buyTokenBalance,
    },
  };
}

// ============================================================================
// Main
// ============================================================================

async function main() {
  // Validate config
  if (!CONFIG.safeAddress) {
    throw new Error("SAFE_ADDRESS environment variable is required");
  }
  if (!CONFIG.ownerPrivateKey) {
    throw new Error("OWNER_PRIVATE_KEY environment variable is required");
  }

  const account = privateKeyToAccount(CONFIG.ownerPrivateKey);

  console.log("=".repeat(60));
  console.log("Creating Test CoW Order for Safe (Gnosis Chain)");
  console.log("=".repeat(60));
  console.log(`Safe: ${CONFIG.safeAddress}`);
  console.log(`Signer: ${account.address}`);
  console.log(`Sell: ${CONFIG.order.sellAmount} of ${CONFIG.order.sellToken}`);
  console.log(`Buy: ${CONFIG.order.buyToken}`);
  console.log("=".repeat(60));

  // Step 1: Get quote from CoW Protocol
  console.log("\nFetching quote from CoW Protocol...");

  const orderBookApi = new OrderBookApi({ chainId: CONFIG.chainId });

  const quoteRequest = {
    sellToken: CONFIG.order.sellToken,
    buyToken: CONFIG.order.buyToken,
    from: CONFIG.safeAddress,
    receiver: CONFIG.safeAddress,
    sellAmountBeforeFee: CONFIG.order.sellAmount,
    kind: OrderQuoteSideKindSell.SELL,
  };

  const { quote } = await orderBookApi.getQuote(quoteRequest);

  console.log(`Quote received:`);
  console.log(`  Buy amount: ${quote.buyAmount}`);
  console.log(`  Fee amount: ${quote.feeAmount}`);
  console.log(`  Valid to: ${new Date(quote.validTo * 1000).toISOString()}`);

  // Step 2: Build order from quote
  const order: OrderParams = {
    sellToken: quote.sellToken as Address,
    buyToken: quote.buyToken as Address,
    receiver: quote.receiver as Address,
    sellAmount: quote.sellAmount,
    buyAmount: quote.buyAmount,
    validTo: quote.validTo,
    appData: quote.appData as Hex,
    feeAmount: quote.feeAmount,
    kind: quote.kind as "sell" | "buy",
    partiallyFillable: quote.partiallyFillable,
    sellTokenBalance: "erc20",
    buyTokenBalance: "erc20",
  };

  // Step 3: Create EIP-712 typed data for the order
  const typedData = createOrderTypedData(order, CONFIG.chainId);
  console.log("\nCreated EIP-712 typed data for order");

  // Step 4: Initialize Safe Protocol Kit and sign the message
  console.log("\nInitializing Safe Protocol Kit...");

  let protocolKit = await Safe.init({
    provider: CONFIG.rpcUrl,
    signer: CONFIG.ownerPrivateKey,
    safeAddress: CONFIG.safeAddress,
  });

  protocolKit = await protocolKit.connect({
    provider: CONFIG.rpcUrl,
    signer: CONFIG.ownerPrivateKey,
  });

  // Create a Safe message from the typed data
  const safeMessage = protocolKit.createMessage(typedData);

  const safeMessageHashTest = await protocolKit.getSafeMessageHash(
    hashSafeMessage(typedData)
  );

  console.log(`Safe message hash`, safeMessageHashTest);

  // Sign the message using ETH_SIGN_TYPED_DATA_V4
  const signedMessage = await protocolKit.signMessage(
    safeMessage,
    SigningMethod.ETH_SIGN_TYPED_DATA_V4
  );

  console.log(`Message signed by ${account.address}`);

  const signature = signedMessage.getSignature(CONFIG.ownerAddress);

  if (!signature) {
    console.log(signedMessage.signatures);
    throw Error(`Owner signature not found on message`);
  }

  const signatureBytes = buildSignatureBytes([signature]);
  console.log(`Signature bytes: ${signatureBytes}`);

  // Step 5: Submit to Safe Transaction Service using API Kit
  console.log("\nPosting message to Safe Transaction Service...");

  const apiKit = new SafeApiKit({
    chainId: BigInt(CONFIG.chainId),
    apiKey: CONFIG.safeApiKey,
  });

  let safeMessageHash: Hex;

  try {
    console.log("Sending message to API...");
    console.log("Message:", JSON.stringify(typedData, null, 2));
    await apiKit.addMessage(CONFIG.safeAddress, {
      message: typedData,
      signature: signatureBytes,
    });
    console.log("Safe message created successfully");

    // Get all messages for the safe and find the one we just created
    const messages = await apiKit.getMessages(CONFIG.safeAddress);
    const foundMessage = messages.results.find(
      (m) =>
        typeof m.message === "object" &&
        "primaryType" in m.message &&
        m.message.primaryType === "Order"
    );
    if (!foundMessage) {
      throw new Error("Could not find created message");
    }
    safeMessageHash = foundMessage.messageHash as Hex;
  } catch (error: any) {
    if (
      error.message?.includes("already exists") ||
      error.message?.includes("Message already signed")
    ) {
      console.log("Message already exists, looking up and adding signature...");
      const messages = await apiKit.getMessages(CONFIG.safeAddress);
      const foundMessage = messages.results.find(
        (m) =>
          typeof m.message === "object" &&
          "primaryType" in m.message &&
          m.message.primaryType === "Order"
      );
      if (!foundMessage) {
        throw new Error("Could not find existing message");
      }
      safeMessageHash = foundMessage.messageHash as Hex;

      try {
        await apiKit.addMessageSignature(safeMessageHash, signatureBytes);
        console.log("Signature added successfully");
      } catch (sigError: any) {
        if (sigError.message?.includes("already signed")) {
          console.log("Signature already exists");
        } else {
          throw sigError;
        }
      }
    } else {
      throw error;
    }
  }

  // Output info for watch tower
  console.log("\n" + "=".repeat(60));
  console.log("Message created! Use these values with the Watch Tower:");
  console.log("=".repeat(60));
  console.log(`Safe message hash: ${safeMessageHash}`);
  console.log(`
curl -X POST http://localhost:3000/messages \\
  -H "Content-Type: application/json" \\
  -d '{
    "address": "${CONFIG.safeAddress}",
    "chainId": "${CONFIG.chainId}",
    "messageHash": "${safeMessageHash}"
  }'
`);

  console.log("Order details (stored in Safe message):");
  console.log(JSON.stringify(order, null, 2));
}

main().catch((error) => {
  console.error("Error:", error.message);
  console.error("Full error:", error);
  process.exit(1);
});
