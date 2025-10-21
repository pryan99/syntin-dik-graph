import { request } from "./http";
import type { SummaryResponse } from "@types/api";

export const fetchSummary = () => request<SummaryResponse>("/report/summary");
