import {
  SafeMessageResponse,
  extractOrderFromMessage,
} from "./safeClient.js";
import { postOrder, type OrderCreation, SigningScheme } from "./cowApi.js";
import type { OrderKind, SellTokenSource, BuyTokenDestination } from "./cowApi.js";

export interface MessageActionContext {
  address: string;
  chainId: string;
  messageHash: string;
  message: SafeMessageResponse;
}

interface CowOrderMessage {
  sellToken: string;
  buyToken: string;
  sellAmount: string;
  buyAmount: string;
  validTo: number;
  appData: string;
  feeAmount: string;
  kind: string;
  partiallyFillable: boolean;
  receiver: string;
  sellTokenBalance?: string;
  buyTokenBalance?: string;
}

function isCowOrderMessage(message: unknown): message is CowOrderMessage {
  if (typeof message !== "object" || message === null) {
    return false;
  }

  const msg = message as Record<string, unknown>;
  return (
    typeof msg.sellToken === "string" &&
    typeof msg.buyToken === "string" &&
    (typeof msg.sellAmount === "string" || typeof msg.sellAmount === "number") &&
    (typeof msg.buyAmount === "string" || typeof msg.buyAmount === "number") &&
    typeof msg.validTo === "number" &&
    typeof msg.appData === "string" &&
    (typeof msg.feeAmount === "string" || typeof msg.feeAmount === "number") &&
    typeof msg.kind === "string" &&
    typeof msg.partiallyFillable === "boolean" &&
    typeof msg.receiver === "string"
  );
}

export async function performMessageConfirmedAction(
  context: MessageActionContext
): Promise<string> {
  const { address, chainId, messageHash, message } = context;

  console.log(`[Action] Processing confirmed message for Safe ${address} on chain ${chainId}`);
  console.log(`[Action] Message hash: ${messageHash}`);

  if (!message.preparedSignature) {
    throw new Error("Message does not have a prepared signature");
  }

  // Extract order from message (handles both plain and EIP-712 typed data)
  const orderMessage = extractOrderFromMessage(message.message);

  if (!orderMessage) {
    throw new Error("Could not extract order from message");
  }

  if (!isCowOrderMessage(orderMessage)) {
    console.error("[Action] Invalid order message:", orderMessage);
    throw new Error("Message is not a valid CoW order");
  }

  const order: OrderCreation = {
    sellToken: orderMessage.sellToken,
    buyToken: orderMessage.buyToken,
    sellAmount: String(orderMessage.sellAmount),
    buyAmount: String(orderMessage.buyAmount),
    validTo: orderMessage.validTo,
    appData: orderMessage.appData,
    feeAmount: String(orderMessage.feeAmount),
    kind: orderMessage.kind as OrderKind,
    partiallyFillable: orderMessage.partiallyFillable,
    receiver: orderMessage.receiver,
    from: address,
    signature: message.preparedSignature,
    signingScheme: SigningScheme.EIP1271,
  };

  if (orderMessage.sellTokenBalance) {
    order.sellTokenBalance = orderMessage.sellTokenBalance as SellTokenSource;
  }
  if (orderMessage.buyTokenBalance) {
    order.buyTokenBalance = orderMessage.buyTokenBalance as BuyTokenDestination;
  }

  console.log(`[Action] Posting order to CoW Protocol orderbook...`);
  console.log(`[Action] Order: ${orderMessage.kind} ${orderMessage.sellAmount} ${orderMessage.sellToken} for ${orderMessage.buyAmount} ${orderMessage.buyToken}`);

  const orderUid = await postOrder(chainId, order);

  console.log(`[Action] Order posted successfully!`);
  console.log(`[Action] Order UID: ${orderUid}`);

  return orderUid;
}
