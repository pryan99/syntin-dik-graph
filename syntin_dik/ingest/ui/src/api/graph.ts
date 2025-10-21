import { request } from "./http";
import type { NetworkGraph } from "@types/api";

export const fetchNetwork = () => request<NetworkGraph>("/graph/network");
