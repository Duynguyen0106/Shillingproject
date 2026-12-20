import type { ChatMessageKind, Prisma, PrismaClient } from "@prisma/client";

export const CHAT_BODY_MAX = 500;
export const CHAT_PAGE_DEFAULT = 50;
export const CHAT_PAGE_MAX = 100;

export type ChatMessageMeta = Record<string, unknown>;

export type ChatMessageDto = {
  id: string;
  communityId: string;
  kind: ChatMessageKind | "USER" | "RAID" | "BUY" | "SYSTEM";
  body: string;
  meta: ChatMessageMeta | null;
  createdAt: string;
  you: boolean;
  user: {
    id: string;
    wallet: string;
    displayName: string | null;
    xHandle: string | null;
  } | null;
};

export type LiveChatEvent = {
  type: "chat" | "chat_deleted";
  communityId: string;
  message?: ChatMessageDto;
  messageId?: string;
};

type ChatListener = (event: LiveChatEvent) => void;

const listeners = new Map<string, Set<ChatListener>>();

const SYSTEM_USER = {
  id: "system",
  wallet: "system",
  displayName: "Room",
  xHandle: null as string | null
};

export function sanitizeChatBody(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, CHAT_BODY_MAX);
}

export function serializeChatMessage(
  row: {
    id: string;
    communityId: string;
    body: string;
    kind?: ChatMessageKind | string | null;
    meta?: Prisma.JsonValue | null;
    createdAt: Date;
    user?: {
      id: string;
      wallet: string;
      displayName: string | null;
      xHandle: string | null;
    } | null;
  },
  viewerUserId?: string | null
): ChatMessageDto {
  const kind = (row.kind as ChatMessageKind) || "USER";
  const user = row.user
    ? {
        id: row.user.id,
        wallet: row.user.wallet,
        displayName: row.user.displayName,
        xHandle: row.user.xHandle
      }
    : kind === "USER"
      ? SYSTEM_USER
      : null;
  return {
    id: row.id,
    communityId: row.communityId,
    kind,
    body: row.body,
    meta: (row.meta as ChatMessageMeta | null) ?? null,
    createdAt: row.createdAt.toISOString(),
    you: Boolean(viewerUserId && row.user?.id === viewerUserId),
    user
  };
}

export async function listChatMessages(
  prisma: PrismaClient,
  communityId: string,
  opts: { limit?: number; before?: string; viewerUserId?: string | null } = {}
) {
  const take = Math.min(Math.max(opts.limit ?? CHAT_PAGE_DEFAULT, 1), CHAT_PAGE_MAX);
  const beforeDate = opts.before ? new Date(opts.before) : null;
  const rows = (await prisma.communityChatMessage?.findMany?.({
    where: {
      communityId,
      deletedAt: null,
      ...(beforeDate && !Number.isNaN(beforeDate.getTime())
        ? { createdAt: { lt: beforeDate } }
        : {})
    },
    include: {
      user: { select: { id: true, wallet: true, displayName: true, xHandle: true } }
    },
    orderBy: { createdAt: "desc" },
    take: take + 1
  })) ?? [];
  const hasMore = rows.length > take;
  const page = hasMore ? rows.slice(0, take) : rows;
  // Return chronological (oldest → newest) for the UI
  return {
    messages: page.reverse().map((row) => serializeChatMessage(row, opts.viewerUserId)),
    hasMore
  };
}

export async function postChatMessage(
  prisma: PrismaClient,
  input: { communityId: string; userId: string; body: string }
) {
  const body = sanitizeChatBody(input.body);
  if (!body) throw new Error("empty");
  const row = await prisma.communityChatMessage.create({
    data: {
      communityId: input.communityId,
      userId: input.userId,
      kind: "USER",
      body
    },
    include: {
      user: { select: { id: true, wallet: true, displayName: true, xHandle: true } }
    }
  });
  // Live listeners each decide "you" from their own wallet. The sender's HTTP
  // response still marks the message as theirs.
  publishChatMessage({
    type: "chat",
    communityId: input.communityId,
    message: serializeChatMessage(row, null)
  });
  return serializeChatMessage(row, input.userId);
}

/** Room-bot / system lines (raid lifecycle, buys). No member user required. */
export async function postSystemChatMessage(
  prisma: PrismaClient,
  input: {
    communityId: string;
    kind: Exclude<ChatMessageKind, "USER"> | "RAID" | "BUY" | "SYSTEM";
    body: string;
    meta?: ChatMessageMeta | null;
  }
) {
  const body = sanitizeChatBody(input.body);
  if (!body) throw new Error("empty");
  const row = await prisma.communityChatMessage.create({
    data: {
      communityId: input.communityId,
      userId: null,
      kind: input.kind as ChatMessageKind,
      body,
      meta: (input.meta ?? undefined) as Prisma.InputJsonValue | undefined
    },
    include: {
      user: { select: { id: true, wallet: true, displayName: true, xHandle: true } }
    }
  });
  const message = serializeChatMessage(row, null);
  publishChatMessage({ type: "chat", communityId: input.communityId, message });
  return message;
}

export function publishChatMessage(event: LiveChatEvent) {
  for (const listener of listeners.get(event.communityId) ?? []) listener(event);
}

export function subscribeChat(communityId: string, listener: ChatListener): () => void {
  const set = listeners.get(communityId) ?? new Set<ChatListener>();
  set.add(listener);
  listeners.set(communityId, set);
  return () => {
    set.delete(listener);
    if (set.size === 0) listeners.delete(communityId);
  };
}

export function chatListenerCount(communityId: string): number {
  return listeners.get(communityId)?.size ?? 0;
}
