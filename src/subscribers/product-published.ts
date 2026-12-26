import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { announceProductWorkflow } from "../workflows/announce-product"

// Medusa has no "product published" event: a product is published when it is created or updated with that status.
// Subscribers run after the save, so nothing here can slow it down or make it fail.
export default async function productPublishedHandler({ event: { data }, container }: SubscriberArgs<{ id: string }>) {
  try {
    await announceProductWorkflow(container).run({ input: { product_id: data.id } })
  } catch (e) {
    container.resolve(ContainerRegistrationKeys.LOGGER).error(`SupaBird: product ${data.id}: ${e instanceof Error ? e.message : e}`)
  }
}

export const config: SubscriberConfig = {
  event: ["product.created", "product.updated"],
  context: { subscriberId: "supabird-product-published" },
}
