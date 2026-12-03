import { describe, expect, it } from "bun:test";
import { jobRunOutcome } from "@/lib/job-run-log";

describe("scheduled route run recording", () => {
  it("does not count refused callers as runs", () => {
    expect(jobRunOutcome(401)).toBe("skip");
    expect(jobRunOutcome(403)).toBe("skip");
  });
  it("counts a 5xx answer or a thrown error as a failed run", () => {
    expect(jobRunOutcome(500)).toBe("failed");
    expect(jobRunOutcome(502)).toBe("failed");
    expect(jobRunOutcome(null)).toBe("failed");
  });
  it("counts other answers as a finished run", () => {
    expect(jobRunOutcome(200)).toBe("ok");
  });
});
