import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { after, beforeEach, describe, it } from "node:test"
import { startMock } from "./mock-api.mjs"

const require = createRequire(import.meta.url)
const lib = (name) => require(`../.medusa/server/src/lib/${name}.js`)
const { createApi, ApiError, friendlyError } = lib("api")
const { resolveOptions, DEFAULT_TEMPLATE } = lib("options")
const { buildText, mainImage, priceText } = lib("text")
const { announce } = lib("announce")

const mock = await startMock()
after(() => mock.close())
beforeEach(() => {
  mock.log.length = 0
  mock.next.length = 0
})

const sleeps = []
const api = (over = {}) => createApi({ apiKey: "sb_live_mock", baseUrl: mock.url, sleep: async (ms) => sleeps.push(ms), ...over })
const options = (over = {}) => resolveOptions({ apiKey: "sb_live_mock", storefrontUrl: "https://shop.test/products/{handle}", ...over })

const product = {
  id: "prod_1",
  title: "Linen Shirt",
  description: "<p>Soft &amp; light.</p>",
  handle: "linen-shirt",
  status: "published",
  thumbnail: "https://cdn.test/shirt.jpg",
  variants: [{ prices: [{ amount: 49, currency_code: "eur" }, { amount: 10, currency_code: "eur", price_list_id: "pl_1" }, { amount: 55, currency_code: "usd" }] }],
}

function memoryStore() {
  const rows = new Map()
  return {
    rows,
    find: async (id) => rows.get(id),
    claim: async (id) => {
      if (rows.has(id)) return undefined
      const row = { id: `a_${id}`, product_id: id, status: "pending", updated_at: new Date() }
      rows.set(id, row)
      return row
    },
    save: async (id, data) => {
      const row = [...rows.values()].find((r) => r.id === id)
      Object.assign(row, data, { updated_at: new Date() })
      return row
    },
  }
}
const logger = { info() {}, warn() {}, error() {} }
const run = (over = {}) => announce({ product, manual: false, options: options(), currency: "eur", api: api(), store: memoryStore(), logger, ...over })

describe("options", () => {
  it("has draft and X as defaults", () => {
    const o = resolveOptions({ apiKey: "sb_live_x" })
    assert.equal(o.mode, "draft")
    assert.deepEqual(o.networks, ["x"])
    assert.equal(o.template, DEFAULT_TEMPLATE)
  })
  it("names every problem", () => {
    assert.throws(() => resolveOptions({}), /apiKey is missing/)
    assert.throws(() => resolveOptions({ apiKey: "abc" }), /not a SupaBird API key/)
    assert.throws(() => options({ networks: ["twitter"] }), /unknown values \(twitter\)/)
    assert.throws(() => options({ networks: [] }), /at least one/)
    assert.throws(() => options({ mode: "post_now" }), /mode must be/)
    assert.throws(() => options({ mode: "next_slot", networks: ["tiktok"] }), /TikTok/)
    assert.throws(() => options({ storefrontUrl: "https://shop.test" }), /\{handle\}/)
    assert.throws(() => options({ template: "{name}" }), /unknown placeholders/)
    assert.throws(() => options({ currency: "euro" }), /three-letter/)
    assert.throws(() => resolveOptions({ mode: "x" }), /apiKey[\s\S]*mode/)
  })
})

describe("text", () => {
  it("fills the template", () => {
    assert.equal(
      buildText(product, { ...options(), currency: "eur" }),
      "New in our shop: Linen Shirt\n\nSoft & light.\n\n€49.00\nhttps://shop.test/products/linen-shirt"
    )
  })
  it("leaves out empty lines and labels", () => {
    const text = buildText({ id: "p", title: "Mug" }, { ...options({ template: "{title}\nPrice: {price}\nBuy: {link}\n{description}" }) })
    assert.equal(text, "Mug")
  })
  it("shows From when variants differ", () => {
    assert.equal(priceText({ variants: [{ prices: [{ amount: 9, currency_code: "usd" }] }, { prices: [{ amount: 12, currency_code: "usd" }] }] }, "usd"), "From $9.00")
    assert.equal(priceText(product, "gbp"), "")
  })
  it("shortens the description to fit X", () => {
    const text = buildText({ ...product, description: "word ".repeat(200) }, { ...options({ storefrontUrl: `https://shop.test/${"a".repeat(80)}/{handle}` }), currency: "eur" })
    const link = text.split("\n").at(-1)
    assert.ok(text.length - link.length + 23 <= 280)
    assert.match(text, /…/)
  })
  it("takes only a public https image", () => {
    assert.equal(mainImage(product), product.thumbnail)
    assert.equal(mainImage({ images: [{ url: "https://cdn.test/2.jpg" }] }), "https://cdn.test/2.jpg")
    assert.equal(mainImage({ thumbnail: "http://localhost:9000/static/a.jpg" }), undefined)
  })
})

describe("announce", () => {
  it("saves one draft per product", async () => {
    const store = memoryStore()
    const first = await run({ store })
    await run({ store })
    await run({ store })
    assert.equal(first.status, "draft")
    assert.equal(mock.log.length, 1)
    assert.equal(mock.log[0].path, "/v1/drafts")
    assert.equal(mock.log[0].auth, "Bearer sb_live_mock")
    assert.deepEqual(mock.log[0].body.media_urls, [product.thumbnail])
    assert.deepEqual(mock.log[0].body.networks, ["x"])
    assert.equal(mock.log[0].body.social_set, undefined)
  })
  it("sends once when two events arrive together", async () => {
    const store = memoryStore()
    await Promise.all([run({ store }), run({ store })])
    assert.equal(mock.log.length, 1)
  })
  it("ignores unpublished products", async () => {
    assert.equal(await run({ product: { ...product, status: "draft" } }), undefined)
    assert.equal(mock.log.length, 0)
  })
  it("schedules to the next free slot only when switched on", async () => {
    const record = await run({ options: options({ mode: "next_slot", socialSet: "Main" }) })
    assert.equal(record.status, "scheduled")
    assert.equal(mock.log[0].path, "/v1/posts")
    assert.equal(mock.log[0].body.next_slot, true)
    assert.equal(mock.log[0].body.social_set, "Main")
  })
  it("saves only a draft from the button, also in next_slot mode and for existing products", async () => {
    const store = memoryStore()
    await store.claim(product.id)
    await store.save(`a_${product.id}`, { status: "existing" })
    const record = await run({ store, manual: true, options: options({ mode: "next_slot" }) })
    assert.equal(record.status, "draft")
    assert.deepEqual(mock.log.map((l) => l.path), ["/v1/drafts"])
  })
  it("leaves a running one alone", async () => {
    const store = memoryStore()
    await store.claim(product.id)
    await run({ store, manual: true })
    assert.equal(mock.log.length, 0)
  })
  it("waits for Retry-After on 429", async () => {
    sleeps.length = 0
    mock.next.push({ status: 429, body: { error: "rate_limited" }, headers: { "Retry-After": "7" } })
    assert.equal((await run()).status, "draft")
    assert.equal(mock.log.length, 2)
    assert.deepEqual(sleeps, [7000])
  })
  it("gives up after 4 tries", async () => {
    for (let i = 0; i < 4; i++) mock.next.push({ status: 429, body: {}, headers: { "Retry-After": "1" } })
    const record = await run()
    assert.equal(record.status, "failed")
    assert.equal(mock.log.length, 4)
  })
  it("never repeats a write after a server error", async () => {
    mock.next.push({ status: 500, body: { error: "server_error", message: "Boom" } })
    const record = await run()
    assert.equal(record.status, "failed")
    assert.equal(record.error, "Boom")
    assert.equal(mock.log.length, 1)
  })
  it("never repeats a write after a lost answer", async () => {
    let calls = 0
    const record = await run({ api: api({ fetchImpl: async () => { calls++; throw new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }) } }) })
    assert.equal(calls, 1)
    assert.match(record.error, /Check SupaBird/)
  })
  it("retries when the connection never opened", async () => {
    let calls = 0
    const record = await run({ api: api({ fetchImpl: async () => { calls++; throw new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } }) } }) })
    assert.equal(calls, 4)
    assert.equal(record.error, "Can't reach SupaBird.")
  })
  it("explains 402, 401 and social_set_required", async () => {
    for (const [status, error, text] of [
      [402, "plan_required", /Pro or trial/],
      [401, "invalid_api_key", /apiKey/],
      [409, "social_set_required", /socialSet/],
    ]) {
      mock.next.push({ status, body: { error, message: "no" } })
      assert.match((await run()).error, text)
    }
  })
  it("waits for a 202 job", async () => {
    mock.next.push({ status: 202, body: { job_id: "j1", status: "running" } }, { status: 200, body: { status: "running" } })
    const record = await run({ options: options({ mode: "next_slot" }) })
    assert.equal(record.post_id, "p-job")
    assert.deepEqual(mock.log.map((l) => l.path), ["/v1/posts", "/v1/jobs/j1", "/v1/jobs/j1"])
  })
  it("reports a failed and a slow job", async () => {
    mock.next.push({ status: 202, body: { job_id: "j1" } }, { status: 200, body: { status: "failed", http_status: 409, error: { error: "no_free_slot", message: "full" } } })
    assert.match((await run({ options: options({ mode: "next_slot" }) })).error, /No free posting slot/)
    mock.next.push({ status: 202, body: { job_id: "j2" } }, { status: 200, body: { status: "running" } })
    const record = await run({ api: api({ jobTimeoutMs: -1 }) })
    assert.match(record.error, /still working/)
  })
  it("sends text only when the image is refused", async () => {
    mock.next.push({ status: 422, body: { error: "request_failed", message: "A media URL is not an image." } })
    assert.equal((await run()).status, "draft")
    assert.equal(mock.log[1].body.media_urls, undefined)
  })
  it("never throws and never shows the key", async () => {
    const record = await run({ api: createApi({ apiKey: "sb_live_wrong", baseUrl: mock.url }) })
    assert.equal(record.status, "failed")
    assert.doesNotMatch(record.error, /sb_live/)
    assert.match(friendlyError(new ApiError(429, "rate_limited", "x")), /rate limiting/)
  })
})
