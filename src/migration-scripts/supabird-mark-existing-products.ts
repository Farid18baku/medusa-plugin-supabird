import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { SUPABIRD_MODULE } from "../modules/supabird"

// Runs once, on the first `db:migrate` after installing: products that are already published are not new,
// so editing them later must not announce them.
export default async function markExistingProducts({ container }: ExecArgs) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const supabird: any = container.resolve(SUPABIRD_MODULE)
  const take = 500
  let marked = 0
  for (let skip = 0; ; skip += take) {
    const { data } = await query.graph({
      entity: "product",
      fields: ["id"],
      filters: { status: "published" },
      pagination: { skip, take, order: { id: "ASC" } },
    })
    if (data.length) {
      const known = await supabird.listAnnouncements({ product_id: data.map((p: any) => p.id) }, { take })
      const have = new Set(known.map((k: any) => k.product_id))
      const fresh = data.filter((p: any) => !have.has(p.id)).map((p: any) => ({ product_id: p.id, status: "existing" }))
      if (fresh.length) await supabird.createAnnouncements(fresh)
      marked += fresh.length
    }
    if (data.length < take) break
  }
  logger.info(`SupaBird: ${marked} already published product(s) will not be announced.`)
}
