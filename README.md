<p><img src="https://raw.githubusercontent.com/Farid18baku/medusa-plugin-supabird/main/docs/supabird.png" alt="SupaBird" width="96" height="96"></p>

# SupaBird for Medusa

When you publish a product in your Medusa store, this plugin saves a social media draft in [SupaBird](https://supabird.io) that announces it: title, short description, price, storefront link and the main product image. You review the draft in SupaBird and decide when it goes out. Nothing is posted by the plugin unless you switch scheduling on.

SupaBird is a paid app with a free trial; there is no free plan.

## Requirements

- Medusa 2.17.2 or later (tested on 2.18.0 and 2.25.5)
- A SupaBird account and an API key (Profile → API & Apps)

## Install

```bash
npm install medusa-plugin-supabird
```

Medusa 2.25.5 itself requires React 19. If `npm install` reports a React conflict in your Medusa project, update `react` and `react-dom` there to 19.

Add the key to your environment:

```bash
SUPABIRD_API_KEY=sb_live_...
```

Register the plugin in `medusa-config.ts`:

```ts
module.exports = defineConfig({
  // ...
  plugins: [
    {
      resolve: "medusa-plugin-supabird",
      options: {
        apiKey: process.env.SUPABIRD_API_KEY,
        storefrontUrl: "https://your-store.com/products/{handle}",
      },
    },
  ],
})
```

Then create the plugin's table:

```bash
npx medusa db:migrate
```

This first migration also records the products that are already published, so editing them later doesn't announce them. Don't run it with `--skip-scripts`.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `apiKey` | required | Your SupaBird API key. Keep it in an environment variable. |
| `socialSet` | your default set | Name, id or handle of the social set to use. |
| `networks` | `["x"]` | Any of `x`, `linkedin`, `threads`, `bluesky`, `instagram`, `tiktok`. |
| `storefrontUrl` | no link | Product page address containing `{handle}` or `{id}`. |
| `template` | see below | The text of the announcement. |
| `mode` | `"draft"` | `"next_slot"` schedules the post to your next free posting slot instead of saving a draft. |
| `currency` | store's default currency | Currency of the price in the text, such as `"eur"`. |

A wrong option stops the server at start with a message that says what to fix.

### Template

The default:

```ts
template: "New in our shop: {title}\n\n{description}\n\n{price}\n{link}"
```

- `{description}` is the product's subtitle, or else its description, without formatting and shortened to fit the networks you chose.
- `{price}` is the lowest regular price of the product's variants, with "From" when they differ. Sale and customer group prices are not used.
- A line whose placeholders are all empty is left out.

The image is added when it has a public `https` address. With the local file provider during development, the draft has text only.

## When an announcement is made

- The first time a product is published, whether it is created as published or published later.
- Once per product. Later edits, or unpublishing and publishing again, do nothing.
- Importing many published products at once makes one announcement for each of them.
- With `mode: "next_slot"`, TikTok can't be used, because every TikTok post needs its own privacy settings.

## In the admin

The product page has a SupaBird panel that shows the draft's status and a **Create SupaBird draft** button. Use it for a product that was published before you installed the plugin, after an error, or to make another draft. The button always saves a draft, also in `next_slot` mode.

## Errors

The work runs after the product is saved, so SupaBird never blocks or breaks saving a product. Rate limits and connections that never opened are retried. When it isn't certain whether SupaBird received a request, the plugin doesn't send it again, so you don't get two copies. Failures are written to the server log and shown in the panel.

## Development

```bash
npm install --legacy-peer-deps
npm test
```

The tests use a local mock of the SupaBird API.

## Links

- [SupaBird](https://supabird.io)
- [SupaBird API](https://api.supabird.io/v1/docs)
- [Privacy policy](https://supabird.io/privacy)

## Licence

MIT
