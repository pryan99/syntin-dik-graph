import { request } from "./http";
import { fetchNetwork } from "./graph";
import type { SummaryResponse, NetworkGraph } from "@types/api";

export const populateDemo = (seed?: number) =>
  request<SummaryResponse>(`/demo/populate${typeof seed === "number" ? `?seed=${seed}` : ""}`, {
    method: "POST",
  });

export const resetDemo = () =>
  request<void>("/reset", {
    method: "POST",
  });

export const fetchNetworkAfterPopulate = async (
  seed?: number,
): Promise<{ summary: SummaryResponse; network: NetworkGraph }> => {
  const summary = await populateDemo(seed);
  const network = await fetchNetwork();
  return { summary, network };
};
