export class ApiError extends Error {
  readonly status: number;
  readonly body: Record<string, unknown>;

  constructor(message: string, status: number, body: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export const api = async <T>(
  path: string,
  init: { method?: string; json?: unknown; body?: Blob } = {},
): Promise<T> => {
  const headers: Record<string, string> = {};
  if (init.json !== undefined) headers["content-type"] = "application/json";
  const body = init.json === undefined ? init.body : JSON.stringify(init.json);
  const response = await fetch(path, {
    method: init.method ?? "GET",
    headers,
    ...(body === undefined ? {} : { body }),
  });
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => ({}));
  const record = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof record.error === "string" ? record.error : "The Studio did not answer";
    throw new ApiError(message, response.status, record);
  }
  return data as T;
};
