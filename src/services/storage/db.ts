import Dexie, { type EntityTable } from "dexie";

/**
 * Local-first persistence for Telepathy.
 * Tables are added incrementally as each feature phase lands; this schema
 * defines the shape the rest of the app is built against from Phase 1 on,
 * so later phases only add records, not migrations of the shell.
 */

export interface ProfileVisibility {
  avatar: boolean;
  interests: boolean;
  languages: boolean;
  about: boolean;
}

export interface ProfileRecord {
  id: "local";
  displayName: string;
  avatarDataUrl?: string;
  languagesSpoken: string[];
  languagesLearning: string[];
  preferredLanguage: string;
  interests: string[];
  intents: string[];
  conversationStyle: string[];
  about?: string;
  visibility: ProfileVisibility;
  createdAt: number;
  updatedAt: number;
}

export interface SavedPersonRecord {
  id: string;
  nickname: string;
  avatarDataUrl?: string;
  note?: string;
  interests: string[];
  savedAt: number;
}

export interface ConversationRecord {
  id: string;
  peerNickname: string;
  peerAvatarDataUrl?: string;
  sharedInterests: string[];
  startedAt: number;
  endedAt?: number;
  savedAt?: number;
  /** A name you chose for them. */
  alias?: string;
  /** A new name or photo they use, waiting for you to take it or not. */
  offered?: { name: string; avatar?: string };
  keptProfile?: string;
  /** Set for a group chat; its id is the same on every member's device. */
  group?: GroupDef;
  /** A group member you haven't chatted with one-to-one. */
  hidden?: boolean;
  pinned?: boolean;
  muted?: boolean;
  archived?: boolean;
}

export interface GroupDef {
  id: string;
  name: string;
  members: { id: string; name: string }[];
}

export interface StatusRecord {
  id: string;
  /** "me", or the contact's device id. */
  from: string;
  text: string;
  image?: string;
  createdAt: number;
  seen?: boolean;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  sender: "me" | "peer";
  text: string;
  isCode?: boolean;
  replyToId?: string;
  /** Mine (at most one). */
  reactions: string[];
  peerReaction?: string;
  /** Deleted for everyone; only a placeholder is left. */
  deleted?: boolean;
  /** A reaction or deletion still has to reach them. */
  sync?: boolean;
  createdAt: number;
  /** Delivery state of my own messages; "sent" means handed to the channel. */
  status?: "queued" | "sending" | "sent" | "delivered" | "read" | "failed";
  edited?: boolean;
  /** Who wrote a group message. */
  author?: string;
  /** Group members who haven't had it yet. */
  pending?: string[];
  intro?: { id: string; name: string; secret: string; accepted?: boolean };
  groupInvite?: { group: GroupDef; links: Record<string, string>; accepted?: boolean };
  starred?: boolean;
  /** For received messages: the read receipt has been dealt with. */
  readSent?: boolean;
  unread?: boolean;
  /** Set on the entry a finished call leaves in the chat. */
  call?: { video: boolean; outcome: "answered" | "missed" | "declined"; seconds: number };
  /** The sender's id for a received message, used to ignore resends. */
  remoteId?: string;
  attachment?: Attachment;
}

export interface Attachment {
  name: string;
  mime: string;
  size: number;
  voice: boolean;
  blob: Blob;
}

export interface ReportRecord {
  id: string;
  conversationId?: string;
  peerNickname: string;
  category: string;
  details?: string;
  createdAt: number;
}

export interface IdeaRecord {
  id: string;
  type: "idea" | "question" | "project" | "problem" | "solution" | "research" | "resource" | "discussion";
  title: string;
  description: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface BlockedUserRecord {
  id: string;
  nickname: string;
  reason?: string;
  blockedAt: number;
}

/** Someone paired by short code. Both sides hold the same secret and listen on
 * the signaling room derived from it, so they can reconnect without a new code. */
export interface ContactRecord {
  /** The other device's id. */
  id: string;
  secret: string;
  conversationId: string;
  addedAt: number;
  /** Their certificate, pinned on first connection. */
  fingerprint?: string;
  /** Set when they turn up with a different one, until the user confirms. */
  pendingFingerprint?: string;
}

export interface SettingRecord {
  key: string;
  value: unknown;
}

class TelepathyDatabase extends Dexie {
  profile!: EntityTable<ProfileRecord, "id">;
  savedPeople!: EntityTable<SavedPersonRecord, "id">;
  conversations!: EntityTable<ConversationRecord, "id">;
  messages!: EntityTable<MessageRecord, "id">;
  reports!: EntityTable<ReportRecord, "id">;
  ideas!: EntityTable<IdeaRecord, "id">;
  blockedUsers!: EntityTable<BlockedUserRecord, "id">;
  settings!: EntityTable<SettingRecord, "key">;
  contacts!: EntityTable<ContactRecord, "id">;
  statuses!: EntityTable<StatusRecord, "id">;

  constructor() {
    super("telepathy");
    this.version(1).stores({
      profile: "id",
      savedPeople: "id, savedAt",
      conversations: "id, startedAt, savedAt",
      ideas: "id, type, updatedAt",
      blockedUsers: "id, blockedAt",
      settings: "key",
    });
    this.version(2).stores({
      messages: "id, conversationId, createdAt",
      reports: "id, conversationId, createdAt",
    });
    this.version(3).stores({ contacts: "id, conversationId" });
    this.version(4).stores({ statuses: "id, from, createdAt" });
  }
}

export const db = new TelepathyDatabase();
