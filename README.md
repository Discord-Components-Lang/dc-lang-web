<div align="center">
  <p><a href="README.ru.md">Русский</a> · <strong>English</strong></p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset=".github/logo-light.svg">
    <img alt="DC Lang" src=".github/logo-light.svg" width="420">
  </picture>
  <p>Build Discord messages in your browser and export JSON or a PNG preview.</p>
</div>

<div align="center">

[![DC Lang-0.6.0](https://img.shields.io/badge/DC_Lang-0.6.0-5865f2)](https://github.com/Discord-Components-Lang/.github/blob/main/spec/index.md) [![Apache 2.0](https://img.shields.io/badge/license-Apache--2.0-286a92)](LICENSE)

<a href="#first-message">First message</a> · <a href="#build-locally">Build locally</a> · <a href="#optional-discord-integration">Optional Discord integration</a> · <a href="#modules">Modules</a>
</div>

---

## First message

[Open the editor](https://dcl.ynovka.ru/), choose **+ New project**, give it a name and choose **New file**. Name the file `Hello` and replace its contents.

```dc
message Hello(name: String = "Ada") {
    text("Hello, $name!")
}
```

Press **Ctrl+Enter**. The preview shows **Hello, Ada!** Change `Ada` to your name and copy the JSON. No account or bot token is required.

Guest projects stay in this browser. Download your files before clearing site data. To sync, sign in with Discord and copy the project to your account. Open the project space to connect buttons to messages and test transitions locally.

Cloud edits wait for a 750 ms pause, with a four-second limit while typing. The project list shows the operation, base revision and sync state. Tabs in the same browser profile coordinate through Web Locks on HTTPS or localhost. If edits diverge, compare the versions before choosing one. If storage fills up, keep the tab open, download the file, free space and click the sync status to retry.

Edit a .dc message or modal, set defaults in the declaration and copy or download .dc, .json or a .png preview. Switch between English and Russian in the header. The [guide](docs/guide.js) and [playground](playground/PLAN.md) run in one static page.

## Build locally

Check out dc-lang-web, dc-lang-intellij (62c0034) and dc-lang-rust (f61b7d7, including crates/core and crates/lsp) as siblings. Use stable Rust with rustup, Node.js 24+ with npm and Python 3. Run from dc-lang-web.

```sh
rustup target add wasm32-unknown-unknown
npm ci
npm run build
npm start
```

Open [the playground](http://127.0.0.1:4173/) or [the guide](http://127.0.0.1:4173/#docs). Open LevelUp, wait for the first preview and disconnect. Use Ctrl+Enter to render immediately. Click the filename to find a recent file or create one. Choose the component above the preview. The browser may clear local storage. Download important files as .dc. Reloading requires access to the site.

The [toolbar](playground/ui.jsx) uses locally bundled shadcn/ui Button and DropdownMenu components adapted to the project CSS. CodeMirror handles editing. A worker runs dc-lang-core compiled to WebAssembly with a four-second timeout. Templates compile in the browser. Fonts, scripts, examples and the compiler are bundled. No bot token is needed. The Discord preview supports basic Markdown and does not send interactions. Rust diagnostics retain their original wording. Clipboard access requires localhost or HTTPS.

The preview automatically requests thumbnails and gallery images from the HTTPS URLs in the rendered template. Those hosts receive the full image request, including query parameters. Server emoji load from Discord's CDN. Offline, the preview shows a description or URL for remote images. PNG export requires the image host to allow cross-origin access (CORS).

The palette icon beside the phone switches only the Discord preview between Light, Ash, Dark and Onyx. PNG export uses the selected theme. Component families have separate colors and matching brackets share a color at each nesting depth.

The [web palette](playground/syntax.css) maps colors to semantic token names. The WASM build includes the Rust LSP index and semantic tokens. Set `name: String = "Ada"` in the declaration. Required strings without defaults appear as `$name`, numbers as zero and booleans as false. The copied JSON includes those placeholders. The editor version of Rewards uses a list of strings in place of Player. The guide retains the original templates and external arguments for the Rust API. Drag the splitter or use arrow keys. Double-click or press Enter to reset it.

The [preview](playground/discord) adapts dc-lang-intellij’s src/main/resources/preview.html at 7eea1a6. For the build, place dc-lang-intellij alongside the other repositories. Use src/main/twemoji-17.0.3.zip, docs/REFERENCE.md and src/main/resources/docs/. No IDE installation is needed. The site bundles unchanged [Twemoji 17.0.3](https://github.com/jdecked/twemoji/tree/v17.0.3) graphics by Twitter and contributors under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Optional Discord integration

For the hosted editor, open [Supabase URL Configuration](https://supabase.com/dashboard/project/_/auth/url-configuration). Set **Site URL** to `https://dcl.ynovka.ru/` and add that exact address to **Redirect URLs**. Remove the old Pages address once the move is complete. In the [Discord Developer Portal](https://discord.com/developers/applications), keep the Supabase callback `https://<project-ref>.supabase.co/auth/v1/callback` under **OAuth2 → Redirects**. Supabase sends the browser back to the editor.

The default build works offline after loading. Set repository variables `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `DISCORD_CLIENT_ID` together for Discord login. Configure the sibling dc-lang-bot project first. Its README covers the database, provider and worker setup. The browser receives a publishable key only. Server emoji images come from Discord CDN. Send and Edit immediately queue the rendered message through Supabase. Run `npm run test:discord` after building to exercise the integration with mocked endpoints.

Ctrl+Space suggests valid components and arguments through the Rust language server in WebAssembly. Hover for illustrated help. The smile button copies Unicode or an alias. Export is at the bottom of the editor. Examples are available on the start screen and in the filename menu.

## Verify

Install JDK 17+ and run the following in a terminal.

```sh
npx playwright install chromium
npm test
```

Tests build the site, run Rust adapter checks and exercise desktop and mobile layouts in Chromium at /dc-lang-web/ with the network disabled after loading. Welcome and Feedback match the reference JSON structurally. Rewards uses different generated component IDs. Tests validate their positivity and uniqueness before ignoring only those IDs.

Run `cargo build --locked` before using the local command. It accepts a file path and declaration name, reads a JSON object from stdin and writes the payload to stdout. See [Rust](examples/welcome.rs), [Python](docs/welcome.py) and [Java](docs/Welcome.java). The latter two call this process. Python also has a [native binding](https://github.com/Discord-Components-Lang/dc-lang-python).

The browser saves your language, file, component and cursor. The logo opens the home page. Under the preview, choose a channel or paste a Discord message link. A bare message ID needs a selected or remembered channel. Done saves the binding per account, file and component without sending. The arrow offers the opposite action. Only messages by this bot can be edited.

## GitHub Pages

[DC Lang Pages](.github/workflows/pages.yml) is manual. It needs readable sibling repositories under the same owner with the commits pinned in the workflow. A normal run builds and tests the dist artifact. For an authorized release, select GitHub Actions as the Pages source and explicitly enable deploy on main. Relative resource URLs support the project prefix.

[Apache License 2.0](LICENSE)

## Import Discord JSON

For a batch, choose several JSON files, drop them into **Import JSON**, or choose a folder. If your browser cannot read folders, use the multiple-file picker. Folder import includes nested .json files. The browser supplies the order and relative paths. Review the proposed .dc names, numbered collisions and warnings. Uncheck files to skip them. **Retry errors** runs only failed conversions on the same inputs. Select the files again after fixing their contents.

Up to three workers convert UTF-8 files (1 MiB each, 16 MiB total). **Continue in background** lets you edit while the batch runs. Return via the progress button. Escape cancels the review. Switching projects or reloading discards the batch. Confirm once to save all selected files together. The 4 MiB project check includes cloud metadata. Local space is an estimate based on 5 MiB of browser storage and two bytes per character. If storage refuses the write, the batch stays open.

Paste the modal object itself or a response of the form `{"type":9,"data":{…}}`. The importer lists the path of each ignored boolean `disabled` on a modal label’s child. Message buttons keep this flag. Correct unknown component types and missing required fields in the JSON before creating a file.

Before creating a file, edit its path and card title. The suggested name comes from the JSON filename, then the modal title or first meaningful text line without formatting, then Imported. Collisions get a unique suffix. Use a relative path such as `Shop/03.dc`. An individual download saves just `03.dc`.

On the canvas, `03.json` containing `## Catalog` displays as “03 · Catalog” with the path and Imported declaration below. Use ✎ to edit the card title in the project. Clear it to restore the automatic title. The source, declaration and links stay intact.

In Space, press Ctrl/Cmd+F to find cards by title, path or declaration. Filter by type or render errors. Use ↑/↓ to select, Enter to jump and Escape to close. **Links** searches both endpoints, action labels, emoji and custom IDs. Choose either card to focus it, **Copy ID** for the full ID or **Edit** to change the connection.

**Layout & zones** opens a searchable list. Check cards to arrange a selection or leave the list unchecked to preview the entire graph. Pinned cards stay in place during automatic layout. Apply the preview or press Escape to discard it. **Undo layout** restores the last arrangement and viewport while the canvas remains open and before another move or group edit.

**Set zone** groups checked cards by name. An empty name removes them from their zone. Click the zone name in the list to select the group. On the canvas, drag its handle or use the arrow keys to move it, including pinned members. Click its heading to collapse or expand. Full project JSON includes zones, collapse state and pins.

At any zoom, **New link** lists available actions once previews finish loading. Choose the action and target with the mouse, or filter each list and press Enter. Choosing a linked action changes its target.

Choose **Import JSON** on the start screen or in the file menu. Paste a Components V2 message or modal, or open a UTF-8 JSON file (up to 1 MiB). Inspect the generated source and download it or create a separate editable file. Invalid input leaves the current document intact. Conversion runs locally in the WASM worker. New imports open in the block editor. Custom component emoji load from the Discord CDN. External images in text and media remain blocked. Preview parameters remain a separate input.

For editor exports with empty action sets, action_set_id becomes custom_id. Implement handlers in the bot. Nonempty actions cannot be imported.

Select option action_set_id becomes value. A missing select custom_id is derived from the numeric ID. Webhook username and avatar_url stay in a comment and must be applied separately at send time.


## Reusable message elements

```dc
component Greeting(user_name: String) {
    text("Hello, $user_name!")
}
message Welcome(first: String, second: String) {
    Greeting(user_name=first)
    Greeting(user_name=second)
}
```

Pass `{"first":"Ada","second":"Lin"}` to `Welcome` to produce two text elements. Components can call other components without recursion. Pass caller data explicitly. Only messages and modals appear as preview and render targets. Calls inside modals are invalid.

## Modules

Create two files in the same project. Save `shared.dc` first.

```dc
const BRAND = "DC"
struct Player { name: String }
component Greeting(player: Player) { text("$BRAND ${player.name}") }
```

`main.dc`

```dc
import { BRAND, Player, Greeting } from "./shared.dc"
message Main(player: Player) { text(BRAND) Greeting(player) }
```

Use Ctrl+Space in the quoted path, import list or call. F12 opens the source declaration. Edit BRAND and check the Main preview. Only local const, struct and component declarations can be imported. Cycles and paths outside the project are rejected. Files persist in this browser.

## Project backups and graph exchange

In **Projects**, choose **JSON** next to a project. Check sources and preview inputs for secrets before sharing. Exports exclude login credentials, ownership, the sync queue and cursor position.

- **Download project** includes files, file IDs, preview settings, layout, canvas view and links. **Import project JSON** creates a fresh project ID in the current account or locally for guests. Older comparison snapshots containing a document also work. See the [v1 project schema](exchange/project.schema.json) and [example](exchange/project.example.json).
- **Download graph** includes only the project name and links. Choose the graph file in the destination project's **JSON** dialog. References match by file ID and declaration, then by a unique path and declaration. Use the .dc extension in paths. When editing a target by hand, update the ID as well or use a fresh UUID to force path matching. See the [v1 graph schema](exchange/graph.schema.json) and [example](exchange/graph.example.json).

Review the differences. Merge keeps existing transitions and skips identical ones. For a conflicting target, correct the file or choose Replace to replace the entire graph. Invalid links block the import. Undo remains available until you close the dialog or the project changes.

Imports accept UTF-8 up to 16 MiB. The cloud limit is 4 MiB for the PostgreSQL jsonb::text document including whitespace and revision metadata. Download oversized projects and reduce their size to resume sync. If browser storage fills up, use **Unsaved · JSON** before closing the tab.

### String select transitions

In Space, click **Connect**, open a menu, pick an option and choose a target. Alternatively, use **New link** to search by label, emoji, custom_id or value. Disabled menus and unlinked options do not navigate. For multiple selections, press **Confirm**, then choose one destination if several apply. Use the arrow keys, Enter and Escape in the option menu.

The v1 project and graph formats store a `select` event with the menu’s `custom_id` and the option’s `value`. Labels and emoji can change without breaking links. Source and Discord JSON stay unchanged. Refresh all tabs before exchanging files. Older versions cannot import JSON containing these links.

### Return to the caller

In Space, choose **New link**, select the form’s Submit action and choose **← Back (to caller)**. Submitting closes the form and restores focus to the control that opened it. The screen keeps its preview data. Cancel and Escape close the form without submitting. A form opened directly has no caller.

For a button or menu option, Back goes to the previous screen in the simulation. Switching projects clears the history. In project and graph JSON v1, use `"to": "back"` only as a destination. Refresh older tabs before editing or exchanging these links.

### Multiple outcomes for one action

On the canvas, open **Links → Edit → Outcomes**. Name the existing transition. Choose **Add outcome**, enter another name and select its target. The arrows reorder rows and **Delete** removes one row. Choose **Save** to apply the changes together. For a new action, select it in **Connect** mode and choose **Outcomes**.

A single link runs immediately. For multiple outcomes, the preview lists names and targets. Click one or use Tab and Enter. Escape closes the list without navigating. Link search includes outcome names.

In project and graph JSON v1 each alternative has an `outcome` with an `id` (stable project-wide UUID) and a `name` (nonempty and unique for the action). The `links` array determines the order. Merge appends new outcomes in input order and keeps existing positions. Use graph replacement to import a reorder. Refresh older tabs before editing, especially in guest mode.
