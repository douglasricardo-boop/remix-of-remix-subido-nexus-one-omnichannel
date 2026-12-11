import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    lt: vi.fn().mockReturnThis(),
    limit: vi.fn(),
    update: vi.fn().mockReturnThis(),
    in: vi.fn().mockResolvedValue({ error: null }),
  };
  return {
    query,
    db: { from: vi.fn(() => query), rpc: vi.fn().mockResolvedValue({ error: null }) },
  };
});

vi.mock("@/backend/http.server", () => ({ admin: () => mocks.db }));
vi.mock("../registry.server", () => ({ registerPeriodic: vi.fn() }));

import { runRetentionForAccount } from "./privacy.server";

describe("call transcript retention", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.query.limit.mockReset();
  });

  it("clears expired segments with an empty array and excludes already-cleared transcripts", async () => {
    mocks.query.limit
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({
        data: [{ id: "expired-call", started_at: "2025-01-01T00:00:00Z" }],
        error: null,
      })
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: [], error: null });

    const result = await runRetentionForAccount(
      "account",
      {},
      new Date("2026-12-11T00:00:00Z"),
    );

    expect(mocks.query.update).toHaveBeenCalledWith({
      transcript: null,
      transcript_segments: [],
    });
    expect(mocks.query.or).toHaveBeenCalledWith(
      "transcript.not.is.null,transcript_segments.neq.[]",
    );
    expect(mocks.query.in).toHaveBeenCalledWith("id", ["expired-call"]);
    expect(result.call_transcripts).toBe(1);
  });
});