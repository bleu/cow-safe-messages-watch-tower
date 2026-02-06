const COW_API_BASE_URL: Record<string, string> = {
  "1": "https://api.cow.fi/mainnet",
  "100": "https://api.cow.fi/xdai",
  "11155111": "https://api.cow.fi/sepolia",
  "42161": "https://api.cow.fi/arbitrum_one",
};

export type OrderKind = "sell" | "buy";
export type SellTokenBalance = "erc20" | "internal" | "external";
export type BuyTokenBalance = "erc20" | "internal";

export interface OrderCreation {
  sellToken: string;
  buyToken: string;
  sellAmount: string;
  buyAmount: string;
  validTo: number;
  appData: string;
  feeAmount: string;
  kind: OrderKind;
  partiallyFillable: boolean;
  receiver?: string;
  from: string;
  signature: string;
  signingScheme: "eip1271";
  sellTokenBalance?: SellTokenBalance;
  buyTokenBalance?: BuyTokenBalance;
}

export interface OrderResponse {
  uid: string;
}

function getApiUrl(chainId: string): string {
  const url = COW_API_BASE_URL[chainId];
  if (!url) {
    throw new Error(`Unsupported chain ID: ${chainId}`);
  }
  return url;
}

export async function postOrder(
  chainId: string,
  order: OrderCreation
): Promise<string> {
  const apiUrl = getApiUrl(chainId);

  const response = await fetch(`${apiUrl}/api/v1/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(order),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to post order: ${response.status} - ${error}`);
  }

  const uid = await response.json();
  return uid as string;
}
