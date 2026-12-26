// From a Medusa product to the text and image of a post.

export type ProductData = {
  id: string
  title?: string | null
  subtitle?: string | null
  description?: string | null
  handle?: string | null
  status?: string | null
  thumbnail?: string | null
  images?: ({ url?: string | null } | null)[] | null
  variants?: ({ prices?: ({ amount?: unknown; currency_code?: string | null; price_list_id?: string | null; rules_count?: number | null } | null)[] | null } | null)[] | null
}

const LIMITS: Record<string, number> = { x: 280, bluesky: 300, threads: 500, instagram: 2200, tiktok: 2200, linkedin: 3000 }
const MAX_DESCRIPTION = 220

export function plainText(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|`)/g, "")
    .replace(/^\s*#+\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim()
}

/** Cuts at a word boundary and adds "…". */
export function shorten(value: string, max: number): string {
  if (value.length <= max) return value
  if (max < 2) return ""
  const cut = value.slice(0, max - 1)
  const space = cut.lastIndexOf(" ")
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, "")}…`
}

export function priceText(product: ProductData, currency: string | undefined): string {
  if (!currency) return ""
  const amounts: number[] = []
  for (const variant of product.variants ?? []) {
    for (const price of variant?.prices ?? []) {
      // Only the normal price: not price lists (sales, customer groups) and not region or quantity rules.
      if (!price || price.price_list_id || price.rules_count) continue
      if (price.currency_code?.toLowerCase() !== currency) continue
      const amount = Number(price.amount)
      if (price.amount !== null && price.amount !== undefined && Number.isFinite(amount)) amounts.push(amount)
    }
  }
  if (!amounts.length) return ""
  const min = Math.min(...amounts)
  if (min <= 0) return ""
  const text = new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(min)
  return Math.max(...amounts) > min ? `From ${text}` : text
}

export function productLink(product: ProductData, pattern: string | undefined): string {
  if (!pattern || (pattern.includes("{handle}") && !product.handle)) return ""
  return pattern
    .replaceAll("{handle}", encodeURIComponent(product.handle ?? ""))
    .replaceAll("{id}", encodeURIComponent(product.id))
}

/** SupaBird fetches the picture itself, so only a public https address works. */
export function mainImage(product: ProductData): string | undefined {
  const url = product.thumbnail || product.images?.find((i) => i?.url)?.url
  return url && /^https:\/\//i.test(url) && !/^https:\/\/(localhost|127\.|0\.0\.0\.0)/i.test(url) ? url : undefined
}

function fill(template: string, values: Record<string, string>): string {
  return template
    .split("\n")
    .flatMap((line) => {
      const used = line.match(/\{(title|description|price|link)\}/g)
      // A line whose placeholders are all empty is left out, with its label.
      if (used && used.every((p) => !values[p.slice(1, -1)])) return []
      return [line.replace(/\{(title|description|price|link)\}/g, (_, k) => values[k])]
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

// X counts every link as 23 characters.
const lengthFor = (text: string, link: string, networks: string[]) =>
  networks.includes("x") && link ? text.split(link).join("x".repeat(23)).length : text.length

export function buildText(
  product: ProductData,
  { template, networks, storefrontUrl, currency }: { template: string; networks: string[]; storefrontUrl?: string; currency?: string }
): string {
  const values = {
    title: plainText(product.title),
    description: shorten(plainText(product.subtitle || product.description), MAX_DESCRIPTION),
    price: priceText(product, currency),
    link: productLink(product, storefrontUrl),
  }
  const limit = Math.min(...networks.map((n) => LIMITS[n] ?? 280))
  // Shorten the description until the text fits the tightest of the chosen networks.
  let text = fill(template, values)
  let over = lengthFor(text, values.link, networks) - limit
  while (over > 0 && values.description) {
    const max = values.description.length - over
    values.description = max >= 20 ? shorten(values.description, max) : ""
    text = fill(template, values)
    over = lengthFor(text, values.link, networks) - limit
  }
  return text
}
