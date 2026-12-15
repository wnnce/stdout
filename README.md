# stdout

English | [简体中文](./README.zh-CN.md)

A terminal-styled static blog paired with a private online editor (Studio).

The code lives here as an open-source release; your content lives in your own (private) GitHub repository. With a single GitHub Actions workflow and a handful of secrets, both the reading site and Studio deploy automatically to Cloudflare Workers.

[Features](#features) · [Quick Start](#quick-start) · [Configuration](#configuration) · [Customization & Development](#customization--development) · [Self-hosting Studio](#self-hosting-studio)

---

## Features

**Reading Site (Astro)**

- Minimal terminal aesthetic with GitHub Light and One Dark Pro themes, following system appearance automatically
- Bilingual UI (`/` and `/en/`)
- Client-side full-text search powered by Pagefind (with CJK tokenization)
- Rich content rendering: syntax highlighting with copy buttons, KaTeX math, Mermaid diagrams, callouts, tables, and full-screen image/diagram zoom
- Post references and automatic backlinks
- Categories: a tree of up to five levels; a category can be private, which keeps its posts (and everything under it) off the site while they stay in the content repository
- Series: related posts in publishing order, with a part-of box on each post and a page per series
- Renamed posts keep working: old slugs redirect (301) to the new address
- A notice on posts not updated for over a year (per post, on by default)
- Notes timeline, monthly calendar view, and yearly activity heatmap
- Password-protected posts encrypted at build time with AES-GCM + PBKDF2 and decrypted in the browser (passphrases stay in secrets, never in git)
- Build-time OG image generation, RSS feed, and Sitemap
- Optional Giscus comments, friend links page, scheduled site-wide notices, customizable social links with icons, and footer links / ICP record

**Studio (Online Editor)**

- Block-based rich-text editor built on ProseMirror (long posts stay fast): `/` slash menu, `[[` post references, floating selection toolbar, drag-and-drop reordering, and paste-to-upload images
- Automatic draft persistence (Cloudflare D1 or local SQLite); publishing writes a single git commit to your content repository
- Revision history and one-click restore backed by git commits
- Single-account GitHub OAuth login
- A category tree beside the post list: drag posts (several at once) and categories to organize them; changes apply at once, with a confirmation whenever posts would appear on the site or leave it
- API keys (read, write drafts, or publish; with an expiry) for scripts, and a built-in MCP server so AI agents can draft and publish posts in Markdown
- Writing-friendly light/dark mode (follows system by default) with theme-matched live preview

**Code & Content Separation**

- **Private content by default**: this repository only holds code and the deploy Action; your content repository can stay private so drafts, plaintext of encrypted posts, and git history remain private
- **Zero-content bootstrap**: an empty content repository builds and deploys immediately—write and configure everything in Studio afterward
- **Automated Cloudflare provisioning**: automatically creates and migrates the D1 database, generates Wrangler configuration, and deploys both Workers

---

## How It Works

```text
Your content repo (private): content/ + .github/workflows/deploy.yml
   │  push (publishing in Studio = one git commit)
   ▼
wnnce/stdout deploy Action
   ├── Build static site ──────────────▶ Cloudflare Worker (Site)
   └── Provision D1, migrate & deploy ─▶ Cloudflare Worker + D1 (Studio)
                                            └── Image uploads ──▶ S3-compatible storage (optional)
```

---

## Quick Start

### 1. Create a content repository

Create a new GitHub repository (**Private** recommended; it can start completely empty) and add `.github/workflows/deploy.yml`:

```yaml
name: Deploy

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: deploy
  cancel-in-progress: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: wnnce/stdout@latest
        with:
          secrets: ${{ toJSON(secrets) }}
          vars: ${{ toJSON(vars) }}
```

Version pinning options:

| Ref | Behavior |
| --- | --- |
| `wnnce/stdout@latest` | Always tracks the latest release on the next deploy |
| `wnnce/stdout@v1` | Tracks the latest `1.x` release without crossing major versions |
| `wnnce/stdout@v1.2.3` | Pins an exact release; copy [`examples/dependabot.yml`](examples/dependabot.yml) to `.github/dependabot.yml` to receive automatic upgrade PRs |

### 2. Configure Cloudflare (deploy the reading site)

In your content repository, open **Settings → Secrets and variables → Actions → Secrets** and add:

- `CLOUDFLARE_API_TOKEN` with permissions:
  - **Account → Workers Scripts**: Edit
  - **Account → D1**: Edit
  - **Account → Account Settings**: Read
  - **Zone → Workers Routes**: Edit *(only required for custom domains)*
- `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare Account ID

> If your Cloudflare account has never used Workers and you are not setting a custom domain, enable a `workers.dev` subdomain once in the Cloudflare dashboard under **Workers & Pages**.

Push to `main` (or run **Deploy** manually from the Actions tab) to deploy the reading site. Open the workflow run's **Summary** to see:

- Your live site URL
- Your Studio URL, along with the exact **Homepage URL** and **Authorization callback URL** needed for GitHub OAuth

### 3. Enable Studio (optional)

1. Create a GitHub [OAuth App](https://github.com/settings/developers) using the Homepage URL and Callback URL shown in the run summary, and copy its Client ID and Client Secret.
2. Create a [Fine-grained Personal Access Token](https://github.com/settings/personal-access-tokens/new) scoped strictly to your content repository with:
   - **Contents**: Read and write
   - **Actions**: Read-only
3. Add these 3 secrets to your content repository:
   - `STUDIO_OAUTH_CLIENT_ID`
   - `STUDIO_OAUTH_CLIENT_SECRET`
   - `STUDIO_CONTENT_TOKEN`

Run **Deploy** again. The Action creates the D1 database, applies migrations, and deploys Studio. Sign in with GitHub and start writing.

---

## Configuration

All settings live in your content repository under **Settings → Secrets and variables → Actions**.

### Secrets

| Name | When required | Description |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Required | Cloudflare API token for deployment |
| `CLOUDFLARE_ACCOUNT_ID` | Required | Cloudflare Account ID |
| `STUDIO_OAUTH_CLIENT_ID` | Studio | GitHub OAuth App Client ID |
| `STUDIO_OAUTH_CLIENT_SECRET` | Studio | GitHub OAuth App Client Secret |
| `STUDIO_CONTENT_TOKEN` | Studio | Fine-grained PAT scoped to the content repository |
| `ENCRYPTION_GROUPS` | Encrypted posts | JSON map, e.g. `{"friends":["at-least-12-chars"]}` (min 12 chars per passphrase) |
| `S3_ACCESS_KEY_ID` | Image uploads | S3-compatible Access Key ID |
| `S3_SECRET_ACCESS_KEY` | Image uploads | S3-compatible Secret Access Key |

### Variables (all optional)

| Name | Default | Description |
| --- | --- | --- |
| `SITE_DOMAIN` | `<instance>-site.<subdomain>.workers.dev` | Custom domain for the site (hostname only, e.g. `blog.example.com`, managed on the same Cloudflare account) |
| `STUDIO_DOMAIN` | `<instance>-studio.<subdomain>.workers.dev` | Custom domain for Studio (hostname only, e.g. `studio.example.com`) |
| `INSTANCE_NAME` | Content repo name | Name prefix for Workers and D1 (lowercase alphanumeric and hyphens) |
| `STUDIO_GITHUB_USER_ID` | Repo owner ID (personal repos) | Numeric GitHub user ID allowed to sign in (required for organization repos) |
| `S3_ENDPOINT` | — | S3-compatible endpoint (Cloudflare R2, MinIO, AWS S3, etc.) |
| `S3_BUCKET` | — | Bucket name |
| `MEDIA_BASE_URL` | — | Public URL prefix for uploaded images |
| `S3_REGION` | `auto` | Storage region |
| `S3_PREFIX` | `media` | Key prefix inside the bucket |
| `LOG_LEVEL` | `info` | Studio log level: `debug` / `info` / `warn` / `error` |
| `SITE_ANALYTICS_TOKEN` | — | Cloudflare Web Analytics token for the site (Analytics & Logs → Web Analytics → add a site); without it no analytics script is loaded |

---

## Customization & Development

### Customizing styles or behavior

1. Fork this repository and edit styles or code in your fork (keep the fork public so GitHub Actions can reference it).
2. Update `uses:` in your content repository's `.github/workflows/deploy.yml`:

```yaml
- uses: <your-username>/stdout@main
```

Push or re-run Deploy—your content repository, secrets, and D1 database stay untouched.

### Local development

Requires [Bun](https://bun.sh/) `1.4.5+`.

```bash
git clone https://github.com/wnnce/stdout.git
cd stdout
bun install

# Start the Astro dev server (http://localhost:4321)
# Encrypted sample posts unlock with "dev-password-only" in dev mode
bun run dev

# Start Studio in dev mode (UI :5173, API :4322, auth off, writes to local content/)
bun run studio
```

Sample data under [`examples/content`](examples/content) is used by default. To preview your own content repository locally, clone it alongside this repo and create a `.env` file at the root (see [`.env.example`](.env.example)):

```env
CONTENT_ROOT=../my-blog-content
```

Build and verification commands:

```bash
# Build both site and Studio (required when content includes encrypted posts)
ENCRYPTION_GROUPS='{"friends":["dev-password-only"]}' bun run build

# Preview the built reading site (includes Pagefind search)
bun run --filter @blog/site preview

# Run all checks: format, lint, typecheck, unit tests, builds, and dist checks
ENCRYPTION_GROUPS='{"friends":["dev-password-only"]}' bun run check
```

### Repository structure

```text
.
├── action.yml           # GitHub Composite Action entrypoint
├── apps/
│   ├── site/            # Astro static reading site
│   └── studio/          # React + ProseMirror + Hono editor (Bun & Cloudflare Workers)
├── packages/
│   ├── content/         # Content schemas, loader, social icons, and stats
│   ├── crypto/          # AES-GCM + PBKDF2 encryption (Web Crypto only)
│   ├── document/        # ProseMirror document model, HTML renderer, and themes
│   └── styles/          # Shared design tokens and typography styles
├── deploy/              # Cloudflare provisioning and deployment scripts
├── examples/            # Sample content and workflow templates
└── test/                # Architecture, convention, content, and build checks
```

---

## API Keys

Create API keys on Studio's **API Key** page. Each key has a name, an access level and an expiry (90 days by default, or never). The key itself is shown once; Studio stores only its hash.

| Access | What the key can do |
| --- | --- |
| Read | Everything you can read |
| Write drafts | Plus creating posts, editing drafts, uploading images |
| Publish | Plus publishing, unpublishing, deleting, notes and site settings |

Send the key as a bearer token:

```bash
curl -H "Authorization: Bearer $STDOUT_API_KEY" https://studio.example.com/api/posts
```

`/api/openapi.json` describes every endpoint; each operation's `x-access` is the level it needs. A request with a key skips the browser checks (`Origin`, `X-Studio`). Keys never manage keys: creating and revoking them needs the logged-in author. When login is off (`STUDIO_AUTH=off`), requests without a key act as the author.

---

## MCP

Studio serves an MCP server at `<studio>/api/mcp` (Streamable HTTP, stateless), authenticated with an API key. An agent sees only the tools its key allows:

| Access | MCP tools |
| --- | --- |
| Read | `get_site`, `list_posts`, `get_post`, `export_post`, `list_notes`, `get_note` |
| Write drafts | Plus `create_post`, `update_post` |
| Publish | Plus `publish_post`, `create_note`, `move_posts` |

Bodies are Markdown. A reference to another post is written `[[id]]`, by the post's id: it shows that post's current title and keeps working when its slug changes. `get_site` lists the series a post can join (`series` on `create_post` / `update_post`). `export_post` returns a post as a Markdown file to use elsewhere, the same file the editor's export downloads: front matter, references as links to the site, and inline HTML (or, with `html: false`, just the content) for what Markdown cannot say.

**Claude Code**

```bash
claude mcp add --transport http --scope user stdout https://studio.example.com/api/mcp \
  --header 'Authorization: Bearer ${STDOUT_API_KEY}'
```

Or in a project's `.mcp.json`:

```json
{
  "mcpServers": {
    "stdout": {
      "type": "http",
      "url": "https://studio.example.com/api/mcp",
      "headers": { "Authorization": "Bearer ${STDOUT_API_KEY}" }
    }
  }
}
```

`claude mcp list` should show `stdout … ✔ Connected`.

**Codex**

```bash
codex mcp add stdout --url https://studio.example.com/api/mcp \
  --bearer-token-env-var STDOUT_API_KEY
```

Or in `~/.codex/config.toml`:

```toml
[mcp_servers.stdout]
url = "https://studio.example.com/api/mcp"
bearer_token_env_var = "STDOUT_API_KEY"
```

Studio's API Key page has these snippets with your address, and a key you just created, filled in.

---

## Self-hosting Studio

Studio can also run directly on Bun with local SQLite instead of Cloudflare Workers:

```bash
cd apps/studio
bun run build

HOST=127.0.0.1 \
PORT=4322 \
STUDIO_AUTH=github \
STUDIO_PUBLIC_URL=https://studio.example.com \
STUDIO_GITHUB_USER_ID=12345678 \
STUDIO_OAUTH_CLIENT_ID=... \
STUDIO_OAUTH_CLIENT_SECRET=... \
CONTENT_STORE=github \
CONTENT_REPO=owner/my-blog-content \
STUDIO_CONTENT_TOKEN=github_pat_... \
SITE_URL=https://blog.example.com \
bun run start
```

In production, `STUDIO_AUTH` must be set explicitly: `github` (recommended for public deployments over HTTPS) or `off` (trusted private networks only). See [`.env.example`](.env.example) for all options.

---

## Tech Stack

- **Site**: Astro 7, Tailwind CSS 4, Pagefind, KaTeX, beautiful-mermaid, speed-highlight, Satori
- **Studio**: React 19, TanStack Router & Query, ProseMirror, Radix UI, Motion, Hono, Drizzle ORM
- **Runtime & Deploy**: Bun, Cloudflare Workers & D1, GitHub Actions

## Credits

- Terminal design inspired by [multiterm-astro](https://github.com/stelcodes/multiterm-astro) (MIT).

## License

[MIT](LICENSE) © ranchangxin
