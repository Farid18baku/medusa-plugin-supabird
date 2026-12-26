// Fails packing and publishing when the built plugin is missing or incomplete.
const fs = require("fs")
const path = require("path")

const root = path.join(__dirname, "..", ".medusa", "server", "src")
const needed = [
  "admin/index.js",
  "admin/index.mjs",
  "api/admin/supabird/products/[id]/route.js",
  "lib/announce.js",
  "lib/api.js",
  "lib/options.js",
  "lib/text.js",
  "migration-scripts/supabird-mark-existing-products.js",
  "modules/supabird/index.js",
  "modules/supabird/service.js",
  "modules/supabird/models/announcement.js",
  "modules/supabird/loaders/validate-options.js",
  "subscribers/product-published.js",
  "workflows/announce-product.js",
  "workflows/index.js",
]

const missing = needed.filter((file) => !fs.existsSync(path.join(root, file)))
const migrations = path.join(root, "modules/supabird/migrations")
if (!fs.existsSync(migrations) || !fs.readdirSync(migrations).some((f) => /^Migration\d+\.js$/.test(f))) {
  missing.push("modules/supabird/migrations/Migration*.js")
}
if (missing.length) {
  console.error(`check-build: the built plugin is incomplete, missing in .medusa/server/src:\n- ${missing.join("\n- ")}`)
  process.exit(1)
}
console.log(`check-build: ${needed.length} files and the migrations are there.`)
