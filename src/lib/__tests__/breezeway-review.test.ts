import { describe, expect, it as test } from "bun:test";
import {
  DEFAULT_REVIEW_FILTERS,
  normalizeReviewFilters,
  schemaUnavailable,
} from "../breezeway-review";
import { canOpenPath } from "../route-access";
import { buildTrail } from "../shell-nav";
import { approvalSelection } from "../breezeway-review.server";
import type { ReviewAnswer, ReviewDetail } from "../breezeway-review";

describe("Breezeway review filters", () => {
  test("defaults to completed work awaiting review, newest page first", () => {
    expect(DEFAULT_REVIEW_FILTERS).toMatchObject({ status: "pending", scope: "all", page: 1 });
    expect(normalizeReviewFilters({})).toEqual(DEFAULT_REVIEW_FILTERS);
  });

  test("keeps supported filters and clamps malformed page state", () => {
    expect(
      normalizeReviewFilters({
        scope: "onboarding",
        status: "sent_back",
        attention: "yes",
        vendor: "Team",
        page: 2.9,
      }),
    ).toMatchObject({
      scope: "onboarding",
      status: "sent_back",
      attention: "yes",
      vendor: "Team",
      page: 2,
    });
    expect(normalizeReviewFilters({ scope: "other", status: "other", page: -4 })).toMatchObject({
      scope: "all",
      status: "pending",
      page: 1,
    });
  });

  test("reads a numeric page from a shared URL", () => {
    expect(normalizeReviewFilters({ page: "3" }).page).toBe(3);
    expect(normalizeReviewFilters({ page: "not-a-page" }).page).toBe(1);
  });

  test("opens for Operations and Onboarding staff, never Finance-only or external accounts", () => {
    expect(canOpenPath("/breezeway-review", { roles: ["tech"] })).toBe(true);
    expect(canOpenPath("/breezeway-review", { roles: ["onboarding"] })).toBe(true);
    expect(canOpenPath("/breezeway-review", { roles: ["manager"] })).toBe(true);
    expect(canOpenPath("/breezeway-review", { roles: ["manager"], seats: { finance: true } })).toBe(
      false,
    );
    expect(canOpenPath("/breezeway-review", { roles: ["owner"] })).toBe(false);
    expect(canOpenPath("/breezeway-review", { roles: ["vendor"] })).toBe(false);
  });

  test("Back keeps the department context", () => {
    expect(
      buildTrail({ pathname: "/breezeway-review", search: { scope: "onboarding" } })[0],
    ).toMatchObject({ label: "Onboarding", to: "/onboarding" });
    expect(
      buildTrail({ pathname: "/breezeway-review", search: { scope: "operations" } })[0],
    ).toMatchObject({ label: "Operations", to: "/team-queue" });
  });

  test("only checked answers can write Home Profile or publish to the homeowner", () => {
    const answer = (id: string, key: string, safe: string): ReviewAnswer => ({
      id,
      position: 1,
      fingerprint: {
        templateKey: "task",
        sectionName: "Kitchen",
        actionText: "Filter",
        requirementType: "text",
        occurrence: 1,
      },
      homeElementName: null,
      responsePresent: true,
      responseText: "New",
      notePresent: false,
      noteText: null,
      photoRequired: false,
      photos: [
        {
          id: `${id}-photo`,
          position: 1,
          url: "https://cdn.example.com/photo.jpg",
          reportEligible: true,
        },
      ],
      mapping: {
        id,
        lineageId: id,
        version: 1,
        fingerprint: {
          templateKey: "task",
          sectionName: "Kitchen",
          actionText: "Filter",
          requirementType: "text",
          occurrence: 1,
        },
        destinationItemKey: key,
        ownerVisible: true,
        current: true,
      },
      ownerSafeText: safe,
      write: {
        key,
        label: key,
        target: "column",
        column: key,
        path: [],
        value: "New",
        oldValue: "Old",
      },
      writeError: null,
    });
    const first = answer("00000000-0000-4000-8000-000000000001", "fridge_filter", "Filter: New");
    const second = answer("00000000-0000-4000-8000-000000000002", "air_filters", "Filters: New");
    const detail = { taskName: "Work", answers: [first, second] } as ReviewDetail;
    const selected = approvalSelection(detail, [first.id], [], []);
    expect(selected.writes.map((write) => write.key)).toEqual(["fridge_filter"]);
    expect(() => approvalSelection(detail, [], [first.id], [])).toThrow("at least one");
    expect(() => approvalSelection(detail, [second.id], [first.id], [])).toThrow("not approved");
    expect(() => approvalSelection(detail, [second.id], [], [first.photos[0]!.id])).toThrow(
      "no longer eligible",
    );
    const published = approvalSelection(detail, [first.id], [first.id], [first.photos[0]!.id]);
    expect(published.publication).toMatchObject({
      answers: ["Filter: New"],
      photos: ["https://cdn.example.com/photo.jpg"],
    });
  });

  test("distinguishes pending schema from permission and network failures", () => {
    expect(schemaUnavailable({ code: "42P01" })).toBe(true);
    expect(schemaUnavailable({ code: "42501" })).toBe(false);
    expect(schemaUnavailable(new Error("Network failure"))).toBe(false);
  });
});
