// Decides whether a product gets an announcement and sends it. Storage and product data come from outside,
// so this can be tested without Medusa.
import { Api, ApiError, friendlyError, PostBody } from "./api"
import type { ResolvedOptions } from "./options"
import { buildText, mainImage, ProductData } from "./text"

export type AnnouncementStatus = "pending" | "draft" | "scheduled" | "failed" | "existing"

export type Announcement = {
  id: string
  product_id: string
  status: AnnouncementStatus
  post_id?: string | null
  error?: string | null
  updated_at?: Date | string
}

export type Store = {
  find(productId: string): Promise<Announcement | undefined>
  /** Returns undefined when a record for this product already exists (unique index). */
  claim(productId: string): Promise<Announcement | undefined>
  save(id: string, data: Partial<Omit<Announcement, "id" | "product_id">>): Promise<Announcement>
}

export type Logger = { info(m: string): void; warn(m: string): void; error(m: string): void }

/** A "pending" record older than this was left behind by a stopped server. */
export const STALE_MS = 10 * 60 * 1000

export const isBusy = (a: Announcement) => a.status === "pending" && Date.now() - new Date(a.updated_at ?? 0).getTime() < STALE_MS

export async function announce({
  product,
  manual,
  options,
  currency,
  api,
  store,
  logger,
}: {
  product: ProductData
  /** The button in the admin: always saves a draft, also for a product that already has one. */
  manual: boolean
  options: ResolvedOptions
  currency?: string
  api: Api
  store: Store
  logger: Logger
}): Promise<Announcement | undefined> {
  if (!manual && product.status !== "published") return undefined

  let record = await store.claim(product.id)
  if (!record) {
    if (!manual) return undefined
    const current = await store.find(product.id)
    if (!current || isBusy(current)) return current
    record = await store.save(current.id, { status: "pending", error: null })
  }

  const schedule = !manual && options.mode === "next_slot"
  try {
    const body: PostBody = {
      text: buildText(product, { ...options, currency }),
      networks: options.networks,
      ...(options.socialSet ? { social_set: options.socialSet } : {}),
    }
    if (!body.text) throw new Error("The text is empty. Check the template option.")
    const image = mainImage(product)
    if (image) body.media_urls = [image]
    else logger.info(`SupaBird: product ${product.id} has no public https image, sending text only.`)

    const send = (b: PostBody) => (schedule ? api.scheduleNextSlot(b) : api.saveDraft(b))
    let post: any
    try {
      post = await send(body)
    } catch (e) {
      // SupaBird refused the picture, so nothing was saved: send the text alone.
      if (!(e instanceof ApiError && image && [400, 422].includes(e.status) && /media|image/i.test(`${e.code} ${e.message}`))) throw e
      logger.warn(`SupaBird: the image of product ${product.id} was refused (${e.message}), sending text only.`)
      delete body.media_urls
      post = await send(body)
    }

    const status: AnnouncementStatus = schedule ? "scheduled" : "draft"
    logger.info(`SupaBird: ${status === "draft" ? "saved a draft" : "scheduled a post"} for product ${product.id}.`)
    return await store.save(record.id, { status, post_id: post?.id ?? null, error: null })
  } catch (e) {
    const message = friendlyError(e)
    logger.error(`SupaBird: couldn't ${schedule ? "schedule a post" : "save a draft"} for product ${product.id}: ${message}`)
    return await store.save(record.id, { status: "failed", error: message })
  }
}
