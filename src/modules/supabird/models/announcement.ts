import { model } from "@medusajs/framework/utils"

// One row per product: what makes sure a product is announced only once.
const Announcement = model.define("supabird_announcement", {
  id: model.id({ prefix: "sbann" }).primaryKey(),
  product_id: model.text().unique(),
  status: model.enum(["pending", "draft", "scheduled", "failed", "existing"]).default("pending"),
  post_id: model.text().nullable(),
  error: model.text().nullable(),
})

export default Announcement
