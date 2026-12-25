import type { ConversationRecord } from "@/services/storage/db";

/** The name you gave a chat wins over the one they chose. */
export const chatName = (c: ConversationRecord) => c.alias || c.peerNickname;
