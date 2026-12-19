import { describe, expect, it } from "vitest";
import { matchingBuffPosts, summarizeBuffAttention, type BuffPost } from "./buffAttention";

const mint = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

function post(partial: Partial<BuffPost> & Pick<BuffPost, "url" | "authorHandle" | "text">): BuffPost {
  return {
    id: partial.id ?? partial.url,
    postedAt: partial.postedAt ?? "2026-12-19T12:00:00.000Z",
    likeCount: partial.likeCount ?? 0,
    replyCount: partial.replyCount ?? 0,
    retweetCount: partial.retweetCount ?? 0,
    ...partial
  };
}

describe("Buff AI attention", () => {
  it("keeps ticker and CA mentions and drops unrelated posts", () => {
    const matched = matchingBuffPosts(
      [
        post({ url: "https://x.com/a/status/1", authorHandle: "A", text: "watching $BONK" }),
        post({ url: "https://x.com/b/status/2", authorHandle: "b", text: `mint ${mint}` }),
        post({ url: "https://x.com/c/status/3", authorHandle: "c", text: "gm" })
      ],
      "BONK",
      mint
    );
    expect(matched.map((row) => row.url)).toEqual([
      "https://x.com/a/status/1",
      "https://x.com/b/status/2"
    ]);
  });

  it("treats twitter.com and x.com links as the same mention", () => {
    const matched = matchingBuffPosts(
      [
        post({ url: "https://twitter.com/a/status/1", authorHandle: "a", text: "$BONK", likeCount: 1 }),
        post({ url: "https://x.com/a/status/1/", authorHandle: "a", text: "$BONK", likeCount: 9 })
      ],
      ["BONK", "Bonk"],
      mint
    );
    expect(matched).toHaveLength(1);
    expect(matched[0]?.likeCount).toBe(9);
    expect(matched[0]?.url).toBe("https://x.com/a/status/1");
  });

  it("dedupes the same URL and counts Top 100 KOL mentions", () => {
    const matched = matchingBuffPosts(
      [
        post({
          url: "https://x.com/kol/status/9",
          authorHandle: "Ansem",
          text: "$BONK send",
          likeCount: 10,
          replyCount: 2,
          retweetCount: 3,
          postedAt: "2026-12-19T13:00:00.000Z"
        }),
        post({
          url: "https://x.com/kol/status/9",
          authorHandle: "ansem",
          text: "$BONK send again",
          postedAt: "2026-12-19T13:01:00.000Z"
        }),
        post({
          url: "https://x.com/fan/status/8",
          authorHandle: "fan",
          text: "BONK looks strong",
          likeCount: 1,
          postedAt: "2026-12-19T11:00:00.000Z"
        })
      ],
      "BONK",
      mint
    );
    const { attention, kolPosts } = summarizeBuffAttention(matched, ["ansem", "blknoiz06"]);
    expect(attention).toMatchObject({
      mentionCount: 2,
      uniqueAuthors: 2,
      kolMentionCount: 1,
      kolAuthorCount: 1,
      likes: 11,
      replies: 2,
      reposts: 3,
      engagement: 16,
      latestPostedAt: "2026-12-19T13:00:00.000Z"
    });
    expect(kolPosts).toHaveLength(1);
    expect(kolPosts[0]?.authorHandle).toBe("ansem");
  });
});
