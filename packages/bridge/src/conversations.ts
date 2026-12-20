/**
 * Ongoing chat conversations, kept in the bridge's memory only. They end when the agent's
 * session ends, after 30 idle minutes, or when the agent ends them.
 */
import { randomBytes } from "node:crypto";
import type { ChatMessage } from "./proxy.js";

export const MAX_CONVERSATIONS = 20;
export const CONVERSATION_TTL_MS = 30 * 60_000;
export const MAX_HISTORY_BYTES = 200 * 1024;

export interface Turn {
  messages: ChatMessage[];
  /** The same turn without file contents, used when the full one does not fit. */
  compact?: ChatMessage[];
}

export interface Conversation {
  id: string;
  system?: string;
  model?: string;
  turns: Turn[];
  lastUsed: number;
  busy: boolean;
}

const size = (m: ChatMessage[]) => m.reduce((n, x) => n + Buffer.byteLength(x.content, "utf8"), 0);

export class ConversationStore {
  private readonly items = new Map<string, Conversation>();
  private timer?: NodeJS.Timeout;

  constructor(private readonly now: () => number = Date.now) {}

  get count(): number {
    this.sweep();
    return this.items.size;
  }

  get(id: string): Conversation | undefined {
    this.sweep();
    return this.items.get(id);
  }

  end(id: string): boolean {
    this.sweep();
    return this.items.delete(id);
  }

  private sweep(): void {
    const limit = this.now() - CONVERSATION_TTL_MS;
    for (const [id, c] of this.items) if (!c.busy && c.lastUsed <= limit) this.items.delete(id);
  }

  /** Free memory without waiting for the next call. Never keeps the process alive. */
  private schedule(): void {
    if (this.timer || !this.items.size) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.sweep();
      this.schedule();
    }, CONVERSATION_TTL_MS + 1_000);
    this.timer.unref?.();
  }

  /** Single calls go first, so a batch of them cannot push out a conversation in progress. */
  private evict(): void {
    while (this.items.size >= MAX_CONVERSATIONS) {
      const idle = [...this.items.values()].filter((c) => !c.busy);
      if (!idle.length) return;
      idle.sort((a, b) => Number(a.turns.length > 1) - Number(b.turns.length > 1) || a.lastUsed - b.lastUsed);
      this.items.delete(idle[0].id);
    }
  }

  /** Store a finished turn. Returns the id (undefined when the turn is too large to continue) and a note about dropped history. */
  add(conv: Conversation | undefined, turn: Turn, meta: { system?: string; model?: string }): { id?: string; note?: string } {
    this.sweep();
    let c = conv;
    if (!c) {
      this.evict();
      c = { id: `conv_${randomBytes(8).toString("hex")}`, turns: [], lastUsed: 0, busy: false };
    }
    c.turns.push(turn);
    if (meta.system !== undefined) c.system = meta.system;
    if (meta.model !== undefined) c.model = meta.model;
    c.lastUsed = this.now();
    const notes: string[] = [];
    const { turns } = c;
    const total = () => turns.reduce((n, t) => n + size(t.messages), 0);
    // File contents are the bulk and can be sent again, so they go before any words do.
    if (total() > MAX_HISTORY_BYTES && turns.some((t) => t.compact)) {
      for (const t of turns) {
        if (t.compact && total() > MAX_HISTORY_BYTES) {
          t.messages = t.compact;
          t.compact = undefined;
        }
      }
      notes.push("file contents left out of the history to keep it small; send the files again if the next turn needs them");
    }
    let dropped = 0;
    while (turns.length > 1 && total() > MAX_HISTORY_BYTES) {
      turns.shift();
      dropped++;
    }
    if (dropped) notes.push(`${dropped} oldest turn(s) dropped from the history (limit ${MAX_HISTORY_BYTES / 1024} KB)`);
    if (total() > MAX_HISTORY_BYTES) {
      this.items.delete(c.id);
      return { note: `this turn is over ${MAX_HISTORY_BYTES / 1024} KB, so the conversation cannot be continued` };
    }
    this.items.set(c.id, c);
    this.schedule();
    return { id: c.id, ...(notes.length ? { note: notes.join("; ") } : {}) };
  }
}
