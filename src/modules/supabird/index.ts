import { Module } from "@medusajs/framework/utils"
import validateOptionsLoader from "./loaders/validate-options"
import SupabirdModuleService from "./service"

export const SUPABIRD_MODULE = "supabird"

export default Module(SUPABIRD_MODULE, {
  service: SupabirdModuleService,
  loaders: [validateOptionsLoader],
})
