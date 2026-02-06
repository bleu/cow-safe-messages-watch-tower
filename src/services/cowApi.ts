import {
  OrderBookApi,
  SupportedChainId,
  type OrderCreation,
  type OrderKind,
  SigningScheme,
} from "@cowprotocol/cow-sdk";
import type { SellTokenSource, BuyTokenDestination } from "@cowprotocol/cow-sdk";

export { type OrderCreation, type OrderKind, SigningScheme, SupportedChainId };
export type { SellTokenSource, BuyTokenDestination };

function toSupportedChainId(chainId: string): SupportedChainId {
  const numericChainId = Number(chainId);

  const supportedChainIds = Object.values(SupportedChainId).filter(
    (v) => typeof v === "number"
  ) as number[];

  if (!supportedChainIds.includes(numericChainId)) {
    throw new Error(`Unsupported chain ID: ${chainId}`);
  }

  return numericChainId as SupportedChainId;
}

export async function postOrder(
  chainId: string,
  order: OrderCreation
): Promise<string> {
  const supportedChainId = toSupportedChainId(chainId);

  const orderBookApi = new OrderBookApi({ chainId: supportedChainId });

  const orderUid = await orderBookApi.sendOrder(order);

  return orderUid;
}
