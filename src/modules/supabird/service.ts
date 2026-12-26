import { MedusaService } from "@medusajs/framework/utils"
import { createApi } from "../../lib/api"
import type { Announcement as Record_, Store } from "../../lib/announce"
import { PluginOptions, ResolvedOptions, resolveOptions } from "../../lib/options"
import Announcement from "./models/announcement"

class SupabirdModuleService extends MedusaService({ Announcement }) {
  readonly settings: ResolvedOptions

  constructor(container: any, options?: PluginOptions) {
    super(...arguments)
    this.settings = resolveOptions(options)
  }

  api() {
    return createApi({ apiKey: this.settings.apiKey, baseUrl: this.settings.apiUrl })
  }

  store(): Store {
    const find = async (productId: string) => {
      const [found] = await this.listAnnouncements({ product_id: productId })
      return found as unknown as Record_ | undefined
    }
    return {
      find,
      claim: async (productId) => {
        if (await find(productId)) return undefined
        try {
          return (await this.createAnnouncements({ product_id: productId })) as unknown as Record_
        } catch (e) {
          // Another event claimed the product in the same moment.
          if (await find(productId)) return undefined
          throw e
        }
      },
      save: async (id, data) => (await this.updateAnnouncements({ id, ...data })) as unknown as Record_,
    }
  }
}

export default SupabirdModuleService
