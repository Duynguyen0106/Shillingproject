import { describe, expect, it } from "vitest";
import { roomTextBlocked } from "./chatFilter";

describe("roomTextBlocked", () => {
  it("allows ordinary room chat", () => {
    expect(roomTextBlocked("gm raiders, chart looks rough")).toBe(false);
    expect(roomTextBlocked("you are an idiot")).toBe(false);
  });

  it("blocks slurs and direct harassment", () => {
    expect(roomTextBlocked("you are a retard")).toBe(true);
    expect(roomTextBlocked("kill yourself")).toBe(true);
    expect(roomTextBlocked("k y s")).toBe(false);
    expect(roomTextBlocked("kys")).toBe(true);
  });

  it("sees through repeated letters and punctuation", () => {
    expect(roomTextBlocked("reeeetard")).toBe(true);
    expect(roomTextBlocked("kill, yourself!")).toBe(true);
  });
});
