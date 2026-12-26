export const NETWORKS = ["x", "linkedin", "threads", "bluesky", "instagram", "tiktok"] as const
export const MODES = ["draft", "next_slot"] as const

export const DEFAULT_TEMPLATE = "New in our shop: {title}\n\n{description}\n\n{price}\n{link}"

export type PluginOptions = {
  /** SupaBird API key (sb_live_...). Read it from an environment variable. */
  apiKey?: string
  /** Name, id or handle of a social set. Needed if the account has several. */
  socialSet?: string
  /** Default: ["x"] */
  networks?: string[]
  /** Product page address with {handle} or {id}, e.g. https://shop.example/products/{handle} */
  storefrontUrl?: string
  /** Placeholders: {title} {description} {price} {link} */
  template?: string
  /** "draft" (default) or "next_slot" (schedules to the next free posting slot). */
  mode?: (typeof MODES)[number]
  /** Currency of the price in the text. Default: the store's default currency. */
  currency?: string
  /** Only for testing against another server. */
  apiUrl?: string
}

export type ResolvedOptions = {
  apiKey: string
  socialSet?: string
  networks: string[]
  storefrontUrl?: string
  template: string
  mode: (typeof MODES)[number]
  currency?: string
  apiUrl?: string
}

export function resolveOptions(input: PluginOptions = {}): ResolvedOptions {
  const problems: string[] = []
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")

  const apiKey = str(input.apiKey)
  if (!apiKey) problems.push("apiKey is missing. Create a key in SupaBird under Profile → API & Apps and set it from an environment variable, e.g. apiKey: process.env.SUPABIRD_API_KEY.")
  else if (!apiKey.startsWith("sb_live_")) problems.push("apiKey is not a SupaBird API key (it starts with sb_live_).")

  const networks = input.networks === undefined ? ["x"] : input.networks
  if (!Array.isArray(networks) || !networks.length) problems.push(`networks must be a list with at least one of: ${NETWORKS.join(", ")}.`)
  else {
    const unknown = networks.filter((n) => !(NETWORKS as readonly string[]).includes(n))
    if (unknown.length) problems.push(`networks has unknown values (${unknown.join(", ")}). Use: ${NETWORKS.join(", ")}.`)
  }

  const mode = input.mode ?? "draft"
  if (!MODES.includes(mode)) problems.push(`mode must be "draft" or "next_slot", not ${JSON.stringify(mode)}.`)
  if (mode === "next_slot" && Array.isArray(networks) && networks.includes("tiktok")) {
    problems.push('TikTok needs privacy settings for every post, so it can\'t be used with mode "next_slot". Remove it from networks or use mode "draft".')
  }

  const storefrontUrl = str(input.storefrontUrl)
  if (storefrontUrl) {
    if (!/^https?:\/\/\S+$/.test(storefrontUrl) || !/\{(handle|id)\}/.test(storefrontUrl)) {
      problems.push("storefrontUrl must be a web address containing {handle} or {id}, e.g. https://shop.example/products/{handle}.")
    }
  }

  const template = input.template === undefined ? DEFAULT_TEMPLATE : str(input.template)
  if (!template) problems.push("template is empty.")
  const strange = (template.match(/\{[a-z_]+\}/gi) ?? []).filter((p) => !["{title}", "{description}", "{price}", "{link}"].includes(p))
  if (strange.length) problems.push(`template has unknown placeholders (${strange.join(", ")}). Use {title}, {description}, {price} and {link}.`)

  const currency = str(input.currency).toLowerCase()
  if (currency && !/^[a-z]{3}$/.test(currency)) problems.push("currency must be a three-letter code such as eur.")

  if (problems.length) throw new Error(`medusa-plugin-supabird: invalid options in medusa-config.\n- ${problems.join("\n- ")}`)

  return {
    apiKey,
    socialSet: str(input.socialSet) || undefined,
    networks: [...new Set(networks)],
    storefrontUrl: storefrontUrl || undefined,
    template,
    mode,
    currency: currency || undefined,
    apiUrl: str(input.apiUrl).replace(/\/+$/, "") || undefined,
  }
}
