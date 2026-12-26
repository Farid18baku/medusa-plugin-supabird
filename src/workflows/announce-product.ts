import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { announce } from "../lib/announce"
import { SUPABIRD_MODULE } from "../modules/supabird"
import type SupabirdModuleService from "../modules/supabird/service"

export type AnnounceProductInput = {
  product_id: string
  /** True for the admin button: save a draft even if the product already has one. */
  manual?: boolean
}

const announceProductStep = createStep("supabird-announce-product", async (input: AnnounceProductInput, { container }) => {
  const supabird: SupabirdModuleService = container.resolve(SUPABIRD_MODULE)
  const store = supabird.store()

  // Cheap check first: most edits are of products that already have their record.
  if (!input.manual && (await store.find(input.product_id))) return new StepResponse(null)

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [product],
  } = await query.graph({
    entity: "product",
    filters: { id: input.product_id },
    fields: [
      "id",
      "title",
      "subtitle",
      "description",
      "handle",
      "status",
      "thumbnail",
      "images.url",
      "variants.prices.amount",
      "variants.prices.currency_code",
      "variants.prices.price_list_id",
      "variants.prices.rules_count",
    ],
  })
  if (!product) return new StepResponse(null)

  let currency = supabird.settings.currency
  if (!currency) {
    const {
      data: [shop],
    } = await query.graph({ entity: "store", fields: ["supported_currencies.currency_code", "supported_currencies.is_default"] })
    currency = (shop as any)?.supported_currencies?.find((c: any) => c?.is_default)?.currency_code
  }

  const record = await announce({
    product: product as any,
    manual: !!input.manual,
    options: supabird.settings,
    currency,
    api: supabird.api(),
    store,
    logger: container.resolve(ContainerRegistrationKeys.LOGGER),
  })
  return new StepResponse(record ?? null)
})

export const announceProductWorkflow = createWorkflow("supabird-announce-product", (input: AnnounceProductInput) => {
  return new WorkflowResponse(announceProductStep(input))
})
