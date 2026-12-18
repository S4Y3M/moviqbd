# MoviQBD API

A small metadata-only backend for MoviQBD. It reads public catalogue HTML from the configured MovieLinkBD host, extracts movie page links and poster metadata, caches results for 10 minutes, and never extracts or proxies video/stream URLs.

## Deploy on Render
1. Create a new Render Web Service from this repository and select branch `movielinkbd-integration`.
2. Render can use the included `render.yaml` blueprint, or use:
   - Build: `npm install`
   - Start: `npm start`
   - Health check: `/health`
3. Set `MOVIELINKBD_BASE_URL` to the owner-approved public catalogue URL if it differs from the default.

## API
- `GET /health`
- `GET /api/mlbd/catalog`
- `GET /api/mlbd/catalog?url=<same-host-public-page-url>` for a page URL discovered through the site's own pagination.

Only HTTPS URLs on `fpsw72.movielinkbd.cx` are accepted. If the upstream markup cannot be identified, the API returns a clear error rather than guessing selectors or importing unrelated links. The frontend should only be connected after validating the returned catalogue structure.

## Scope
This service handles public catalogue metadata only. It does not bypass access controls, scrape hidden endpoints, or retrieve/host media files.
