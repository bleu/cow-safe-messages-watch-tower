export type SafeEventType =
  | "NEW_CONFIRMATION"
  | "EXECUTED_MULTISIG_TRANSACTION"
  | "PENDING_MULTISIG_TRANSACTION"
  | "DELETED_MULTISIG_TRANSACTION"
  | "INCOMING_ETHER"
  | "OUTGOING_ETHER"
  | "INCOMING_TOKEN"
  | "OUTGOING_TOKEN"
  | "MESSAGE_CREATED"
  | "MESSAGE_CONFIRMATION"
  | "REORG_DETECTED"
  | "NEW_DELEGATE"
  | "UPDATED_DELEGATE"
  | "DELETED_DELEGATE";

export interface SafeWebhookEvent {
  address: string;
  type: SafeEventType;
  chainId: string;
}

export interface MessageConfirmationEvent extends SafeWebhookEvent {
  type: "MESSAGE_CONFIRMATION";
  messageHash: string;
}

export interface MessageCreatedEvent extends SafeWebhookEvent {
  type: "MESSAGE_CREATED";
  messageHash: string;
}

export type SafeMessageEvent = MessageConfirmationEvent | MessageCreatedEvent;

export type MessageStatus = "pending" | "posted" | "expired";

export interface MonitoredMessage {
  address: string;
  chainId: string;
  messageHash: string;
  webhookId: string;
  status: MessageStatus;
  orderUid?: string;
  addedAt: Date;
  postedAt?: Date;
  expiresAt?: Date;
}
