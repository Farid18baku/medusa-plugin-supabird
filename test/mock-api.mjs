// A local mock of the SupaBird API, so tests never touch a real account.
import { createServer } from "node:http"

export async function startMock(port = 0) {
  const mock = { log: [], next: [] }
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const raw = Buffer.concat(chunks).toString()
    const path = new URL(req.url, "http://x").pathname
    const json = (status, body, headers = {}) => {
      res.writeHead(status, { "Content-Type": "application/json", ...headers })
      res.end(JSON.stringify(body))
    }
    if (path === "/_log") return json(200, mock.log)
    if (path === "/_next") {
      mock.next.push(JSON.parse(raw))
      return json(200, {})
    }
    const body = raw ? JSON.parse(raw) : null
    mock.log.push({ method: req.method, path, body, auth: req.headers.authorization })
    // A queued answer replaces the normal one: { status, body, headers }
    const queued = mock.next.shift()
    if (queued) return json(queued.status, queued.body, queued.headers)
    if (req.headers.authorization !== "Bearer sb_live_mock") return json(401, { error: "invalid_api_key", message: "This API key is not valid." })
    if (path === "/v1/drafts") return json(201, { id: `d-${mock.log.length}`, content: body.text, warnings: [] })
    if (path === "/v1/posts") return json(201, { id: `p-${mock.log.length}`, status: "scheduled" })
    if (path.startsWith("/v1/jobs/")) return json(200, { status: "completed", result: { id: "p-job" } })
    return json(404, { error: "not_found", message: "Not found." })
  })
  await new Promise((r) => server.listen(port, "127.0.0.1", r))
  mock.url = `http://127.0.0.1:${server.address().port}`
  mock.close = () => new Promise((r) => {
    server.closeAllConnections()
    server.close(r)
  })
  return mock
}

// Run on its own for the test inside a real Medusa app: node test/mock-api.mjs 9555
if (process.argv[1]?.endsWith("mock-api.mjs") && process.argv[2]) {
  const mock = await startMock(Number(process.argv[2]))
  console.log(mock.url)
}
