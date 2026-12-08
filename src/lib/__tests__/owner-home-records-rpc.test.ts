import { expect, it } from "bun:test";
import { readOwnerRecords, type OwnerRecordsClient } from "../owner-home-records.server";

const args = { _program_id: "program", _property_ids: ["home"], _preview: true };
function clientWithReceiver(data: unknown, calls: { name: string; args: Record<string, unknown> }[]) {
  return {
    rest: { data },
    rpc(this: { rest: { data: unknown } }, name: string, input: Record<string, unknown>) {
      calls.push({ name, args: input });
      return Promise.resolve({ data: this.rest.data, error: null });
    },
  };
}

it("maintenance reads retain the authenticated client's receiver and exact home scope", async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const data = { orders: [{ id: "work" }], ticketDocuments: [] };
  expect(await readOwnerRecords(clientWithReceiver(data, calls), "owner_home_work_orders", args, "Unavailable")).toEqual(data);
  expect(calls).toEqual([{ name: "owner_home_work_orders", args }]);
});

it("stay reads retain the authenticated client's receiver and exact home scope", async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const data = [{ ownerrez_booking_id: "stay" }];
  expect(await readOwnerRecords(clientWithReceiver(data, calls), "owner_stay_records", args, "Unavailable")).toEqual(data);
  expect(calls).toEqual([{ name: "owner_stay_records", args }]);
});

it("a denied owner read surfaces the error instead of returning empty records", async () => {
  const client: OwnerRecordsClient = { rpc: () => Promise.resolve({ data: null, error: { message: "Not allowed" } }) };
  await expect(readOwnerRecords(client, "owner_stay_records", args, "Unavailable")).rejects.toThrow("Not allowed");
});