import { LoaderOptions } from "@medusajs/framework/types"
import { PluginOptions, resolveOptions } from "../../../lib/options"

// Stops the server at start with a clear message when an option is wrong.
export default async function validateOptionsLoader({ options }: LoaderOptions<PluginOptions>) {
  resolveOptions(options)
}
