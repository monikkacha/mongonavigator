import { MongoClient } from 'mongodb';
import { randomUUID } from 'node:crypto';
import type { ConnectionConfig, ConnectionMeta } from '../types/index.js';

interface ActiveConnection {
  config: ConnectionConfig;
  client: MongoClient;
}

class ConnectionManager {
  private connections = new Map<string, ActiveConnection>();

  async connect(input: { name: string; uri: string; readOnly: boolean }): Promise<ConnectionMeta> {
    const client = new MongoClient(input.uri, {
      serverSelectionTimeoutMS: 5000,
    });
    await client.connect();
    await client.db('admin').command({ ping: 1 });

    const id = randomUUID();
    const config: ConnectionConfig = {
      id,
      name: input.name,
      uri: input.uri,
      readOnly: input.readOnly,
      createdAt: Date.now(),
    };
    this.connections.set(id, { config, client });
    return this.toMeta(config);
  }

  async test(uri: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    try {
      await client.connect();
      await client.db('admin').command({ ping: 1 });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      await client.close().catch(() => {});
    }
  }

  get(id: string): ActiveConnection | undefined {
    return this.connections.get(id);
  }

  require(id: string): ActiveConnection {
    const conn = this.connections.get(id);
    if (!conn) {
      const err = new Error(`Connection not found: ${id}`);
      (err as Error & { status?: number }).status = 404;
      throw err;
    }
    return conn;
  }

  list(): ConnectionMeta[] {
    return Array.from(this.connections.values()).map((c) => this.toMeta(c.config));
  }

  async disconnect(id: string): Promise<boolean> {
    const conn = this.connections.get(id);
    if (!conn) return false;
    this.connections.delete(id);
    await conn.client.close().catch(() => {});
    return true;
  }

  async shutdown(): Promise<void> {
    const all = Array.from(this.connections.values());
    this.connections.clear();
    await Promise.all(all.map((c) => c.client.close().catch(() => {})));
  }

  private toMeta(config: ConnectionConfig): ConnectionMeta {
    return {
      id: config.id,
      name: config.name,
      readOnly: config.readOnly,
      createdAt: config.createdAt,
    };
  }
}

export const connectionManager = new ConnectionManager();
