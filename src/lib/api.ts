// SupaBird REST API client, https://api.supabird.io/v1/docs
// Key auth only. Nothing here logs or returns the key.

export const DEFAULT_BASE = "https://api.supabird.io"
export const APP_URL = "https://x.supabird.io"

export class ApiError extends Error {
  status: number
  code: string
  retryAfter: number | null
  constructor(status: number, code: string, message: string, retryAfter: number | null = null) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

/** Plain-language text for any error, for logs and the admin widget. */
export function friendlyError(err: unknown): string {
  if (!(err instanceof ApiError)) return err instanceof Error ? err.message : "Something went wrong."
  if (err.code === "job_timeout" || err.code === "unknown_outcome") return err.message
  if (err.status === 0) return "Can't reach SupaBird."
  if (err.status === 401) return "SupaBird rejected the API key. Check the apiKey option."
  if (err.status === 402) return "SupaBird Pro or trial needed (SupaBird is a paid app with a free trial)."
  if (err.status === 429) return "SupaBird is rate limiting requests. Try again in a minute."
  if (err.code === "social_set_required") return "Your SupaBird account has several social sets. Set the socialSet option."
  if (err.code === "social_set_not_found") return "SupaBird has no social set with this name. Check the socialSet option."
  if (err.code === "no_free_slot") return "No free posting slot in the next 8 days."
  return err.message || "Something went wrong."
}

export type ApiOptions = {
  apiKey: string
  baseUrl?: string
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<unknown>
  /** How many times one request is sent at most. */
  attempts?: number
  timeoutMs?: number
  jobTimeoutMs?: number
}

export type PostBody = {
  text: string
  networks: string[]
  social_set?: string
  media_urls?: string[]
}

// Errors raised before a request left this machine, so sending it again can't create a duplicate.
const NOT_SENT = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT"])

export function createApi(options: ApiOptions) {
  const {
    apiKey,
    baseUrl = DEFAULT_BASE,
    sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)),
    attempts = 4,
    timeoutMs = 30000,
    jobTimeoutMs = 120000,
  } = options
  const doFetch = options.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a))

  // The API can't detect a repeated request, so a write is only sent again when it surely did nothing:
  // a 429, or a connection that never opened. Reads are also retried on server errors.
  async function request(method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; data: any }> {
    for (let attempt = 1; ; attempt++) {
      const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}`, Accept: "application/json" }
      if (body !== undefined) headers["Content-Type"] = "application/json"
      let res: Response
      let text: string
      try {
        res = await doFetch(baseUrl + path, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        })
        text = await res.text()
      } catch (e: any) {
        const notSent = NOT_SENT.has(e?.cause?.code)
        if ((method === "GET" || notSent) && attempt < attempts) {
          await sleep(1000 * 2 ** (attempt - 1))
          continue
        }
        if (method === "GET" || notSent) throw new ApiError(0, "network", "Can't reach SupaBird.")
        throw new ApiError(0, "unknown_outcome", "No answer from SupaBird. Check SupaBird before you try again, so you don't get two copies.")
      }
      let data: any = null
      try {
        data = text ? JSON.parse(text) : null
      } catch {
        data = null
      }
      if (res.ok) return { status: res.status, data }
      const retryAfter = Number(res.headers.get("Retry-After")) || null
      const safe = res.status === 429 || (method === "GET" && res.status >= 500)
      if (safe && attempt < attempts && (retryAfter ?? 0) <= 120) {
        await sleep(retryAfter ? retryAfter * 1000 : 1000 * 2 ** (attempt - 1))
        continue
      }
      throw new ApiError(res.status, data?.error ?? "error", data?.message ?? `SupaBird request failed (${res.status}).`, retryAfter)
    }
  }

  async function waitForJob(jobId: string): Promise<any> {
    const started = Date.now()
    for (;;) {
      const job = (await request("GET", `/v1/jobs/${encodeURIComponent(jobId)}`)).data
      if (job?.status === "completed") return job.result ?? job
      if (job?.status === "failed") {
        const e = job.error
        throw new ApiError(
          job.http_status ?? 422,
          (typeof e === "object" && e?.error) || "request_failed",
          (typeof e === "string" ? e : e?.message) || "SupaBird could not process the post."
        )
      }
      if (Date.now() - started > jobTimeoutMs) {
        throw new ApiError(0, "job_timeout", "SupaBird is still working on this post. Check SupaBird before you try again.")
      }
      await sleep(2000)
    }
  }

  // A 202 means the work goes on as a job.
  async function write(path: string, body: PostBody | (PostBody & { next_slot: true })): Promise<any> {
    const { status, data } = await request("POST", path, body)
    return status === 202 && data?.job_id ? waitForJob(data.job_id) : data
  }

  return {
    request,
    waitForJob,
    me: async () => (await request("GET", "/v1/me")).data,
    saveDraft: (body: PostBody) => write("/v1/drafts", body),
    scheduleNextSlot: (body: PostBody) => write("/v1/posts", { ...body, next_slot: true }),
  }
}

export type Api = ReturnType<typeof createApi>
