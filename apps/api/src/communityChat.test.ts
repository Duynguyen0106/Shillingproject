import { describe, expect, it } from "vitest";
import {
  CHAT_BODY_MAX,
  sanitizeChatBody,
  serializeChatMessage,
  subscribeChat,
  publishChatMessage
} from "./communityChat";

describe("sanitizeChatBody", () => {
  it("trims and collapses whitespace", () => {
    expect(sanitizeChatBody("  gm   raiders  ")).toBe("gm raiders");
  });

  it("caps length", () => {
    expect(sanitizeChatBody("x".repeat(CHAT_BODY_MAX + 40))).toHaveLength(CHAT_BODY_MAX);
  });

  it("returns empty for blank input", () => {
    expect(sanitizeChatBody("   \n\t  ")).toBe("");
  });
});

describe("serializeChatMessage", () => {
  it("leaves broadcast messages unmarked so each listener can decide", () => {
    const dto = serializeChatMessage(
      {
        id: "m0",
        communityId: "c1",
        body: "gm",
        kind: "USER",
        createdAt: new Date("2026-12-17T12:00:00Z"),
        user: { id: "u1", wallet: "0xabc", displayName: "Ada", xHandle: "ada" }
      },
      null
    );
    expect(dto.you).toBe(false);
  });

  it("marks viewer messages as you", () => {
    const dto = serializeChatMessage(
      {
        id: "m1",
        communityId: "c1",
        body: "gm",
        kind: "USER",
        createdAt: new Date("2026-12-17T12:00:00Z"),
        user: { id: "u1", wallet: "0xabc", displayName: "Ada", xHandle: "ada" }
      },
      "u1"
    );
    expect(dto.you).toBe(true);
    expect(dto.body).toBe("gm");
    expect(dto.kind).toBe("USER");
    expect(dto.user?.displayName).toBe("Ada");
  });

  it("serializes system raid lines without a user", () => {
    const dto = serializeChatMessage(
      {
        id: "m2",
        communityId: "c1",
        body: "RAID LIVE · @kol",
        kind: "RAID",
        meta: { event: "raid_started" },
        createdAt: new Date("2026-12-17T12:00:00Z"),
        user: null
      },
      null
    );
    expect(dto.kind).toBe("RAID");
    expect(dto.user).toBeNull();
    expect(dto.meta).toEqual({ event: "raid_started" });
  });
});

describe("chat pubsub", () => {
  it("delivers live chat events to subscribers", () => {
    const heard: string[] = [];
    const unsub = subscribeChat("c1", (event) => {
      heard.push(event.message.body);
    });
    publishChatMessage({
      type: "chat",
      communityId: "c1",
      message: {
        id: "m1",
        communityId: "c1",
        kind: "USER",
        body: "hello",
        meta: null,
        createdAt: new Date().toISOString(),
        you: false,
        user: { id: "u2", wallet: "0x2", displayName: null, xHandle: null }
      }
    });
    publishChatMessage({
      type: "chat",
      communityId: "other",
      message: {
        id: "m2",
        communityId: "other",
        kind: "USER",
        body: "nope",
        meta: null,
        createdAt: new Date().toISOString(),
        you: false,
        user: { id: "u3", wallet: "0x3", displayName: null, xHandle: null }
      }
    });
    unsub();
    expect(heard).toEqual(["hello"]);
  });
});
