import type { ConversationRecord } from "@/services/storage/db";

/** The name you gave a chat wins over the one they chose. */
export const chatName = (c: ConversationRecord) => c.alias || c.peerNickname;

/** Identifies a name and photo you chose not to take. */
export const profileKey = (name: string, avatar?: string) => `${name}|${avatar?.length ?? 0}`;
