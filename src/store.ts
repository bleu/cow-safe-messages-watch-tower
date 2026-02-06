import { query, queryOne } from "./db/index.js";
import { MonitoredMessage, MessageStatus } from "./types.js";

interface DbMonitoredMessage {
  id: number;
  address: string;
  chain_id: string;
  message_hash: string;
  webhook_id: string;
  status: MessageStatus;
  order_uid: string | null;
  added_at: Date;
  posted_at: Date | null;
  expires_at: Date | null;
}

function toMonitoredMessage(row: DbMonitoredMessage): MonitoredMessage {
  return {
    address: row.address,
    chainId: row.chain_id,
    messageHash: row.message_hash,
    webhookId: row.webhook_id,
    status: row.status,
    orderUid: row.order_uid || undefined,
    addedAt: row.added_at,
    postedAt: row.posted_at || undefined,
    expiresAt: row.expires_at || undefined,
  };
}

export const messageStore = {
  async add(
    address: string,
    chainId: string,
    messageHash: string,
    webhookId: string,
    expiresAt?: Date
  ): Promise<MonitoredMessage> {
    const rows = await query<DbMonitoredMessage>(
      `INSERT INTO monitored_messages (address, chain_id, message_hash, webhook_id, status, expires_at)
       VALUES (LOWER($1), $2, $3, $4, 'pending', $5)
       RETURNING *`,
      [address, chainId, messageHash, webhookId, expiresAt || null]
    );
    return toMonitoredMessage(rows[0]);
  },

  async getByMessageHash(messageHash: string): Promise<MonitoredMessage | null> {
    const row = await queryOne<DbMonitoredMessage>(
      `SELECT * FROM monitored_messages WHERE message_hash = $1`,
      [messageHash]
    );
    return row ? toMonitoredMessage(row) : null;
  },

  async markAsPosted(messageHash: string, orderUid: string): Promise<MonitoredMessage | null> {
    const rows = await query<DbMonitoredMessage>(
      `UPDATE monitored_messages
       SET status = 'posted', order_uid = $2, posted_at = NOW()
       WHERE message_hash = $1
       RETURNING *`,
      [messageHash, orderUid]
    );
    return rows[0] ? toMonitoredMessage(rows[0]) : null;
  },

  async markAsExpired(messageHash: string): Promise<MonitoredMessage | null> {
    const rows = await query<DbMonitoredMessage>(
      `UPDATE monitored_messages
       SET status = 'expired'
       WHERE message_hash = $1 AND status = 'pending'
       RETURNING *`,
      [messageHash]
    );
    return rows[0] ? toMonitoredMessage(rows[0]) : null;
  },

  async remove(messageHash: string): Promise<MonitoredMessage | null> {
    const rows = await query<DbMonitoredMessage>(
      `DELETE FROM monitored_messages WHERE message_hash = $1 RETURNING *`,
      [messageHash]
    );
    return rows[0] ? toMonitoredMessage(rows[0]) : null;
  },

  async has(messageHash: string): Promise<boolean> {
    const row = await queryOne<{ exists: boolean }>(
      `SELECT EXISTS(
        SELECT 1 FROM monitored_messages WHERE message_hash = $1
      ) as exists`,
      [messageHash]
    );
    return row?.exists ?? false;
  },

  async getAll(): Promise<MonitoredMessage[]> {
    const rows = await query<DbMonitoredMessage>(
      `SELECT * FROM monitored_messages ORDER BY added_at DESC`
    );
    return rows.map(toMonitoredMessage);
  },

  async getPending(): Promise<MonitoredMessage[]> {
    const rows = await query<DbMonitoredMessage>(
      `SELECT * FROM monitored_messages WHERE status = 'pending' ORDER BY added_at DESC`
    );
    return rows.map(toMonitoredMessage);
  },

  async getExpired(): Promise<MonitoredMessage[]> {
    const rows = await query<DbMonitoredMessage>(
      `SELECT * FROM monitored_messages
       WHERE status = 'pending'
         AND expires_at IS NOT NULL
         AND expires_at < NOW()
       ORDER BY expires_at ASC`
    );
    return rows.map(toMonitoredMessage);
  },

  async getPendingByAddressAndChain(address: string, chainId: string): Promise<MonitoredMessage[]> {
    const rows = await query<DbMonitoredMessage>(
      `SELECT * FROM monitored_messages
       WHERE LOWER(address) = LOWER($1)
         AND chain_id = $2
         AND status = 'pending'
       ORDER BY added_at DESC`,
      [address, chainId]
    );
    return rows.map(toMonitoredMessage);
  },

  async hasPendingForAddressAndChain(
    address: string,
    chainId: string,
    excludeMessageHash?: string
  ): Promise<boolean> {
    const row = await queryOne<{ exists: boolean }>(
      `SELECT EXISTS(
        SELECT 1 FROM monitored_messages
        WHERE LOWER(address) = LOWER($1)
          AND chain_id = $2
          AND status = 'pending'
          ${excludeMessageHash ? "AND message_hash != $3" : ""}
      ) as exists`,
      excludeMessageHash ? [address, chainId, excludeMessageHash] : [address, chainId]
    );
    return row?.exists ?? false;
  },
};
