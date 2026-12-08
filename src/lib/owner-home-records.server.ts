type RpcResult = { data: unknown; error: { message?: string } | null };
export type OwnerRecordsClient = {
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;
};

/** Keep the authenticated client's receiver when calling its owner-scoped reader. */
export async function readOwnerRecords<T>(client: { rpc: unknown }, name: string, args: Record<string, unknown>, fallback: string): Promise<T> {
  if (typeof client.rpc !== "function") throw new Error(fallback);
  // These staged readers may precede generated database types; retain this at the boundary.
  const rpc = client.rpc as OwnerRecordsClient["rpc"];
  const result = await rpc.call(client, name, args);
  if (result.error) throw new Error(result.error.message ?? fallback);
  return result.data as T;
}