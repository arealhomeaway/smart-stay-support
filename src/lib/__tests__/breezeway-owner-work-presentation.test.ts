import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ownerWorkRows } from "@/lib/owner-home-records";
import {
  OwnerWorkOrderSummary,
  ownerWorkPresentation,
  type OwnerPortalWorkOrder,
} from "@/lib/owner-work-history";

const order: OwnerPortalWorkOrder = {
  id: "one",
  property_id: "home",
  linked_ticket_id: null,
  status: "Approved",
  scheduled_date: "2026-12-01",
  created_at: null,
  finished_at: "2026-12-02",
  name: "Home check",
  department: "inspection",
  approvedDetails: {
    answers: ["All checked", "<script>not executable</script>"],
    publishedPhotoUrls: ["https://photos.example/shared.jpg"],
  },
};
const forbidden = {
  comments: "PRIVATE_COMMENT",
  costs: "PRIVATE_COST",
  vendor: "PRIVATE_VENDOR",
  guest: "PRIVATE_GUEST",
  review_history: "PRIVATE_REVIEW",
  send_back: "PRIVATE_SEND_BACK",
  photos: ["https://photos.example/PRIVATE_RAW.jpg"],
  answers: ["PRIVATE_RAW_ANSWER"],
};
const render = (value: OwnerPortalWorkOrder) =>
  renderToStaticMarkup(createElement(OwnerWorkOrderSummary, { order: value }));

describe("owner work presentation", () => {
  for (const status of ["Created", "In Progress", "Finished", "Closed", "Deleted", "Unknown"]) {
    it(`hides answers and photos for ${status}, even with details present`, () => {
      const html = render({ ...order, ...forbidden, status });
      expect(html).toContain("Home check");
      expect(html).toContain("Inspection");
      expect(html).toContain("Scheduled");
      expect(html).toContain("Completed");
      expect(html).not.toContain("All checked");
      expect(html).not.toContain("photos.example");
      expect(html).not.toContain("PRIVATE_");
    });
  }
  for (const department of ["maintenance", "inspection", "cleaning"] as const) {
    it(`shows only published ${department} details after approval`, () => {
      const html = render({
        ...order,
        ...forbidden,
        department,
        approvedDetails: {
          ...order.approvedDetails,
          ...forbidden,
          answers: ["All checked"],
          publishedPhotoUrls: ["https://photos.example/shared.jpg"],
        },
      });
      expect(html).toContain("All checked");
      expect(html).toContain("https://photos.example/shared.jpg");
      expect(html).not.toContain("PRIVATE_");
    });
  }
  it("supports old DTOs with no optional fields", () => {
    const { name, department, approvedDetails, ...legacy } = order;
    expect(render(legacy)).toContain("Maintenance work");
    expect(ownerWorkPresentation(legacy).photos).toEqual([]);
  });
  it("rejects malformed answers and unsafe photo URLs without falling back to raw fields", () => {
    const dirty = {
      ...order,
      ...forbidden,
      approvedDetails: {
        answers: ["Safe answer", { text: "PRIVATE_OBJECT" }, null, 2],
        publishedPhotoUrls: [
          "javascript:alert(1)",
          "data:image/png;base64,abc",
          "/internal.jpg",
          "http://example.test/a.jpg",
          "https://user:pass@example.test/a.jpg",
          null,
          { url: "https://example.test/PRIVATE_OBJECT.jpg" },
        ],
      },
    } as unknown as OwnerPortalWorkOrder;
    const html = render(dirty);
    expect(html).toContain("Safe answer");
    expect(html).not.toContain("PRIVATE_");
    expect(html).not.toContain("<img");
  });
  it("escapes approved answer text rather than rendering HTML", () => {
    expect(render(order)).toContain("&lt;script&gt;");
    expect(render(order)).not.toContain("<script>");
  });
  it("keeps linked orders together and standalone orders visible", () => {
    const linked = { ...order, linked_ticket_id: "ticket" };
    const standalone = { ...order, id: "two" };
    const result = ownerWorkRows([{ id: "ticket" }], [linked, standalone]);
    expect(result.ticketRows[0]?.orders).toEqual([linked]);
    expect(result.standalone).toEqual([standalone]);
  });
});
