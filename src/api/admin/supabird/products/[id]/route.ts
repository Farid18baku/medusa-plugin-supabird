import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { APP_URL } from "../../../../../lib/api"
import { isBusy } from "../../../../../lib/announce"
import { SUPABIRD_MODULE } from "../../../../../modules/supabird"
import type SupabirdModuleService from "../../../../../modules/supabird/service"
import { announceProductWorkflow } from "../../../../../workflows/announce-product"

async function answer(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const supabird: SupabirdModuleService = req.scope.resolve(SUPABIRD_MODULE)
  const record = await supabird.store().find(req.params.id)
  res.json({
    announcement: record
      ? { status: record.status, error: record.error, post_id: record.post_id, updated_at: record.updated_at, busy: isBusy(record) }
      : null,
    mode: supabird.settings.mode,
    app_url: APP_URL,
  })
}

async function assertProduct(req: AuthenticatedMedusaRequest) {
  // Throws "not found" for an unknown id.
  await req.scope.resolve(Modules.PRODUCT).retrieveProduct(req.params.id, { select: ["id"] })
}

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  await answer(req, res)
}

export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  await assertProduct(req)
  const supabird: SupabirdModuleService = req.scope.resolve(SUPABIRD_MODULE)
  const current = await supabird.store().find(req.params.id)
  if (current && isBusy(current)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "SupaBird is already working on this product.")
  }
  await announceProductWorkflow(req.scope).run({ input: { product_id: req.params.id, manual: true } })
  await answer(req, res)
}
