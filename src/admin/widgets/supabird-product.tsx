import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types"
import { Button, Container, Heading, StatusBadge, Text, toast } from "@medusajs/ui"
import { useCallback, useEffect, useState } from "react"
import { LOGO } from "../lib/logo"
import { sdk } from "../lib/sdk"

type State = {
  announcement: null | { status: "pending" | "draft" | "scheduled" | "failed" | "existing"; error?: string | null; updated_at: string; busy: boolean }
  mode: "draft" | "next_slot"
  app_url: string
}

const BADGES = {
  none: ["grey", "No draft yet"],
  pending: ["orange", "Working"],
  draft: ["green", "Draft saved"],
  scheduled: ["green", "Scheduled"],
  failed: ["red", "Failed"],
  existing: ["grey", "Not announced"],
} as const

const SupaBirdProductWidget = ({ data }: DetailWidgetProps<AdminProduct>) => {
  const path = `/admin/supabird/products/${data.id}`
  const [state, setState] = useState<State | null>(null)
  const [loadError, setLoadError] = useState("")
  const [sending, setSending] = useState(false)

  const load = useCallback(() => {
    sdk.client
      .fetch<State>(path)
      .then((s) => {
        setState(s)
        setLoadError("")
      })
      .catch((e: Error) => setLoadError(e.message))
  }, [path])

  // Reload after the product changes: publishing it creates the draft a moment later.
  useEffect(() => {
    load()
    const later = setTimeout(load, 4000)
    return () => clearTimeout(later)
  }, [load, data.status, data.updated_at])

  const create = async () => {
    setSending(true)
    try {
      const next = await sdk.client.fetch<State>(path, { method: "POST" })
      setState(next)
      if (next.announcement?.status === "draft") toast.success("Draft saved in SupaBird")
      else toast.error(next.announcement?.error || "The draft wasn't saved")
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  const announcement = state?.announcement
  const [color, label] = BADGES[announcement?.status ?? "none"]
  const hasPost = announcement?.status === "draft" || announcement?.status === "scheduled"

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-2 px-6 py-4">
        <div className="flex items-center gap-2">
          <img src={LOGO} alt="" width={24} height={24} />
          <Heading level="h2">SupaBird</Heading>
        </div>
        {state && <StatusBadge color={color}>{label}</StatusBadge>}
      </div>
      <div className="flex flex-col gap-3 px-6 py-4">
        <Text size="small" className="text-ui-fg-subtle">
          {loadError ||
            announcement?.error ||
            (announcement?.status === "existing"
              ? "This product was published before the plugin was installed."
              : hasPost
                ? "Review it in SupaBird."
                : state?.mode === "next_slot"
                  ? "Publishing this product schedules a post to your next free slot."
                  : "Publishing this product saves a draft. Nothing is posted until you schedule it.")}
        </Text>
        <div className="flex items-center gap-2">
          <Button size="small" variant="secondary" onClick={create} isLoading={sending} disabled={!state || !!announcement?.busy}>
            Create SupaBird draft
          </Button>
          {hasPost && (
            <Button size="small" variant="transparent" asChild>
              <a href={state!.app_url} target="_blank" rel="noreferrer">
                Open SupaBird
              </a>
            </Button>
          )}
        </div>
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product.details",
  id: "supabird:product-draft",
})

export default SupaBirdProductWidget
