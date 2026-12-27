# Scans

[Run locally](#run-locally) · [Using the app](#using-the-app) ·
[Supported formats](#supported-formats) · [Configuration](#configuration) ·
[Authentication Setup](#authentication-setup) · [Coolify Deployment](#coolify-deployment) ·
[Development](#development) · [Agents][agents]

A private web viewer for your own medical imaging. Sign in as admin via OIDC to upload DICOM
folders, STL models, photos, and PDFs into projects, then share expiring passcodes that grant
read-only access to selected items.

## Run locally

Prerequisites: Node.js 26, pnpm 12, and Podman.

1. Install dependencies and create your local environment file:

   ```sh
   pnpm install
   cp .env.example .env
   ```

   Set `BETTER_AUTH_SECRET` in `.env` (for example with `openssl rand -base64 32`), and set the
   OIDC variables if you want to use admin sign-in locally.

2. Start PostgreSQL and create the database:

   ```sh
   podman run --name postgres-sveltekit \
     --env POSTGRES_PASSWORD=postgres \
     --publish 5432:5432 \
     --volume postgres-sveltekit-data:/var/lib/postgresql/data \
     --detach postgres:18-alpine
   podman exec postgres-sveltekit psql -U postgres -c "create database scan_share"
   ```

   If the `postgres-sveltekit` container already exists, run `podman start postgres-sveltekit` and
   only the `create database` command.

3. Start the app:

   ```sh
   pnpm dev
   ```

   Open `http://localhost:5173`. Database migrations run automatically when the server starts; if
   you use a different port, update `ORIGIN` and `BETTER_AUTH_URL` in `.env` to match. Uploaded
   files and stored previews are kept under `DATA_DIR` (`./data` locally).

## Using the app

1. Sign in with **Admin sign in**.
2. Under **Projects**, create a project and choose a folder or files, or drag them onto the upload
   area. Re-uploading or overlapping folders skips instances that are already stored.
3. Under **Passcodes**, create a passcode with a label, a code (at least six letters or digits;
   case, spaces, and dashes are ignored), an expiry, whether downloads are allowed, and the items it
   may open.
4. Share the site link and the code. Editing a passcode's items or download setting, or deleting it,
   takes effect immediately—including for signed-in viewers (sessions last at most seven days).

- **Downloads:** **Allow downloads** is off by default, hiding download buttons and blocking the
  download endpoint (though browsers still load displayed images). When enabled, ZIP downloads use
  `Project/Study/Series/IM00001.dcm` for DICOM, `Project/3D models/` for STL, and
  `Project/Photos & documents/` for photos and PDFs; single STL, photo, or PDF files download
  directly, and DICOM Encapsulated PDFs download as DICOM.
- **Rate limiting:** Five wrong passcodes block an IP address for 15 minutes.

## Supported formats

All three image viewers provide window/level, pan, zoom, and length measurement.

CT volumes are compressed for viewing to about a tenth of their size, which changes values by about
6 HU on average. The uploaded files stay unchanged, and downloads contain the originals.

| Type               | Viewer & Capabilities                                                                                   | Import Notes                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| CT / MR volumes    | 3D MPR (axial, sagittal, coronal) with crosshairs, 3D volume rendering with presets and CT HU threshold | Recognized by content (no extension or `DICOMDIR` needed); 2D stack fallback if no WebGL |
| Other DICOM images | 2D stack viewer with DICOM overlay planes (X-rays, topograms, secondary captures, CT protocol pages)    | Decoded in-browser by Cornerstone3D (JPEG Lossless/LS/2000/HTJ2K, RLE, uncompressed)     |
| Structured reports | Readable DICOM SR text and radiation dose reports                                                       | Imported from DICOM folders or files                                                     |
| STL models         | 3D viewer with orbit, pan, and zoom                                                                     | Imported from folders or individual files                                                |
| Photos             | Fitted display with wheel/pinch zoom and drag pan (JPEG, PNG, GIF, WebP, AVIF)                          | Imported only as individual files; skipped inside uploaded folders                       |
| PDF documents      | In-page PDF.js viewer with scrolling pages, zoom, and page indicator                                    | Individual PDF files (skipped inside folders) and DICOM Encapsulated PDFs                |

## Configuration

| Variable             | Required | Description                                                                                                  |
| -------------------- | -------- | ------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`       | Yes      | PostgreSQL connection string                                                                                 |
| `DATA_DIR`           | Yes      | Directory for uploaded DICOM, STL, photo, and PDF files; must be persistent                                  |
| `ORIGIN`             | Yes      | Public origin of the app, e.g. `https://<your-domain>`; also needed at build time (SvelteKit `paths.origin`) |
| `BETTER_AUTH_URL`    | Yes      | Same value as `ORIGIN`                                                                                       |
| `BETTER_AUTH_SECRET` | Yes      | At least 32 random characters                                                                                |
| `OIDC_DISCOVERY_URL` | Yes      | The provider's `/.well-known/openid-configuration` URL                                                       |
| `OIDC_CLIENT_ID`     | Yes      | OIDC client ID                                                                                               |
| `OIDC_CLIENT_SECRET` | Yes      | OIDC client secret                                                                                           |
| `BODY_SIZE_LIMIT`    | Yes      | Maximum request body size; must exceed the 8 MB upload chunk, e.g. `16M`                                     |

`BODY_SIZE_LIMIT` is read by the production server (`node build`). Without it, `adapter-node` rejects
bodies over 512 KB, which blocks most uploads.

## Authentication Setup

The admin signs in from the login screen with an OIDC Authorization Code flow (PKCE,
`client_secret_post`) handled by Better Auth. Admin sessions last seven days and are not extended.
The OIDC provider's access policy is the only admin admission control. Signing out also ends the
provider session.

- Public Client: Off
- Callback URL: `/api/auth/callback/oidc`
- Logout Callback URL: `/`
- Environment variables: `OIDC_DISCOVERY_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`,
  `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL`, all required; see [Configuration](#configuration).

## Coolify Deployment

- **Build Pack:** Railpack (installs and builds with the pnpm version from `packageManager`;
  `railpack.json` starts `node build`)
- **Base Directory:** `/`
- **Domain:** `https://<your-domain>`
- **Persistent Storage:** mount a volume at `/data` and set `DATA_DIR=/data`. Include this volume
  in backups together with the PostgreSQL database.
- **Database:** a PostgreSQL resource. Migrations run automatically when the app starts.
- **Environment Variables:** all required; see [Configuration](#configuration).
  - `DATABASE_URL`: connection string of the PostgreSQL resource
  - `DATA_DIR`: `/data`
  - `ORIGIN`: `https://<your-domain>`
  - `BETTER_AUTH_URL`: `https://<your-domain>`
  - `BETTER_AUTH_SECRET`: at least 32 random characters
  - `OIDC_DISCOVERY_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`: from the OIDC provider
  - `BODY_SIZE_LIMIT`: e.g. `16M`

## Development

| Command                          | Purpose                                                           |
| -------------------------------- | ----------------------------------------------------------------- |
| `pnpm check`                     | Svelte and TypeScript checks                                      |
| `pnpm lint`                      | Prettier and ESLint                                               |
| `pnpm test`                      | Unit tests (Vitest)                                               |
| `pnpm build`                     | Production build into `build/`                                    |
| `pnpm db:generate --name <name>` | Generate a migration after changing `src/lib/server/db/schema.ts` |

See [AGENTS.md][agents] for architecture, module layout, and coding conventions.

[agents]: AGENTS.md
