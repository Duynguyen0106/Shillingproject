import type { PrismaClient } from "@prisma/client";

export const CHAT_BODY_MAX = 500;
export const CHAT_PAGE_DEFAULT = 50;
export const CHAT_PAGE_MAX = 100;

export type ChatMessageDto = {
  id: string;
  communityId: string;
  body: string;
  createdAt: string;
  you: boolean;
  user: {
    id: string;
    wallet: string;
    displayName: string | null;
    xHandle: string | null;
  };
};

export type LiveChatEvent = {
  type: "chat";
  communityId: string;
  message: ChatMessageDto;
};

type ChatListener = (event: LiveChatEvent) => void;

const listeners = new Map<string, Set<ChatListener>>();

export function sanitizeChatBody(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, CHAT_BODY_MAX);
}

export function serializeChatMessage(
  row: {
    id: string;
    communityId: string;
    body: string;
    createdAt: Date;
    user: {
      id: string;
      wallet: string;
      displayName: string | null;
      xHandle: string | null;
    };
  },
  viewerUserId?: string | null
): ChatMessageDto {
  return {
    id: row.id,
    communityId: row.communityId,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    you: Boolean(viewerUserId && row.user.id === viewerUserId),
    user: {
      id: row.user.id,
      wallet: row.user.wallet,
      displayName: row.user.displayName,
      xHandle: row.user.xHandle
    }
  };
}

export async function listChatMessages(
  prisma: PrismaClient,
  communityId: string,
  opts: { limit?: number; before?: string; viewerUserId?: string | null } = {}
) {
  const take = Math.min(Math.max(opts.limit ?? CHAT_PAGE_DEFAULT, 1), CHAT_PAGE_MAX);
  const beforeDate = opts.before ? new Date(opts.before) : null;
  const rows = await prisma.communityChatMessage.findMany({
    where: {
      communityId,
      ...(beforeDate && !Number.isNaN(beforeDate.getTime())
        ? { createdAt: { lt: beforeDate } }
        : {})
    },
    include: {
      user: { select: { id: true, wallet: true, displayName: true, xHandle: true } }
    },
    orderBy: { createdAt: "desc" },
    take
  });
  // Return chronological (oldest → newest) for the UI
  return rows
    .reverse()
    .map((row) => serializeChatMessage(row, opts.viewerUserId));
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
      body
    },
    include: {
      user: { select: { id: true, wallet: true, displayName: true, xHandle: true } }
    }
  });
  const message = serializeChatMessage(row, input.userId);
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
