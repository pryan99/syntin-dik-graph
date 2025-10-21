export type HttpMethod = "GET" | "POST" | "DELETE";

export type RequestOptions<TBody> = {
  method?: HttpMethod;
  body?: TBody;
  signal?: AbortSignal;
  headers?: Record<string, string>;
};

export class ApiClientError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(`Request failed with status ${status}: ${detail}`);
    this.status = status;
    this.detail = detail;
  }
}

const defaultHeaders = {
  "Content-Type": "application/json",
  Accept: "application/json",
};

export async function request<TResponse, TBody = unknown>(
  url: string,
  options: RequestOptions<TBody> = {},
): Promise<TResponse> {
  const { method = "GET", body, signal, headers } = options;
  const response = await fetch(url, {
    method,
    signal,
    headers: {
      ...defaultHeaders,
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new ApiClientError(response.status, detail || response.statusText);
  }

  if (response.status === 204) {
    return undefined as unknown as TResponse;
  }

  return response.json() as Promise<TResponse>;
}
