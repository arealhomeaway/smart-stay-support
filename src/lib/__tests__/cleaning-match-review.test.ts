import { expect, it } from 'bun:test';
import { createMatchedDepartureReview } from '../departure-matching.server';

type Client = Parameters<typeof createMatchedDepartureReview>[0];
it('a saved match asks the canonical creator to recheck that clean', async () => {
  const calls: unknown[] = [];
  const client = { rpc: async (name: string, input: unknown) => { calls.push({name,input}); return {error:null,data:null}; } } as unknown as Client;
  await createMatchedDepartureReview(client, 'safe-clean');
  expect(calls).toEqual([{name:'create_departure_review_from_clean',input:{_wo_id:'safe-clean'}}]);
});
it('a gate that creates no review is not treated as a failed write', async () => {
  const client = { rpc: async () => ({error:null,data:null}) } as unknown as Client;
  expect((await createMatchedDepartureReview(client, 'safe-clean')) === undefined).toBe(true);
});
it('a failed review check cannot report success', async () => {
  const client = { rpc: async () => ({error:{message:'fixture failure'},data:null}) } as unknown as Client;
  await expect(createMatchedDepartureReview(client, 'safe-clean')).rejects.toThrow('review could not be checked');
});
