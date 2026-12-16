# Rotion

A Notion-style document editor modeled on Zotion. Go (Gin) backend + React SPA, with file-based storage. Runs fully offline (closed network).

## Features

- Sign up / log in (JWT cookie, users isolated from each other)
- Nested page tree (sidebar), block editor (BlockNote: slash menu, drag, formatting toolbar)
- Autosave (500ms debounce)
- Search (Ctrl/⌘ + K)
- Trash: move to trash (includes subpages) / restore / delete permanently
- Publish: read-only public link with no login required (`/preview/:id`)
- Workspaces: each user has a personal workspace; teams share a team workspace
- Admin: one account compiled into the binary; can view/edit/delete pages in every workspace and manage teams
- Concurrent edit detection: if someone else saved first, autosave stops and you choose "load latest" or "overwrite with mine"
- Markdown import/export (in the browser, no server changes):
  - Import: sidebar → 가져오기. Select one or more `.md` files (max 2MB each); each becomes a new page in the current workspace. A leading `# heading` becomes the page title, otherwise the file name.
  - Import `.zip` (max 200MB, read in the browser without a library; stored and deflate entries, UTF-8 or Windows EUC-KR names): the folder structure becomes a page tree at the top level of the current workspace, in zip order. `name/name.md` or `name.md` + `name/` → a page with subpages; a folder without its own `.md` (but with `.md` inside) → an empty page named after the folder; folders without any `.md` (e.g. `name_files/`) are attachments, not pages. Files referenced by relative links in the Markdown (`![](...)`, `<img>/<video>/<audio>`, `[name](...)`) are uploaded to the new page; the block type follows the extension (image/video/audio/file), and a paragraph that is just one link to a file becomes a file block. Rotion's own zip export re-imports as the same tree. Links to files not in the zip stay as they are; `__MACOSX/`, `.DS_Store` are ignored; encrypted or ZIP64 archives are rejected.
  - Export: page menu (`···`) → Markdown으로 내보내기. A page with no subpages and no uploaded attachments downloads as `<title>.md`. Otherwise it downloads as `<title>.zip` (no compression, UTF-8 names, built in the browser without a library): the exported page and any page with subpages become a folder holding its own `.md` plus its subpages, e.g. `API/API.md`, `API/인증/인증.md`, `API/인증/토큰.md`, `API/로그.md`. Uploaded attachments (images, video, audio, files) go into `<page>_files/` next to each `.md` and the links are rewritten to those relative paths. Trashed subpages are skipped; duplicate names get ` (2)`; characters not allowed in file names become `_`. External URLs and attachments that can't be downloaded keep their original links.
  - Conversion uses BlockNote's built-in converter and is lossy: text color/background, alignment and toggles are dropped on export; footnotes, math and raw HTML are dropped on import.
- Page width: page menu (`···`) → 페이지 폭 → 좁게 (600px) / 기본 (760px) / 넓게 (1100px) / 전체 (window width). Saved per page (shared with team members and the public page). Widths are tokens in `web/src/styles/tokens.css`.
- Block copy/paste: block menu (the ⋮⋮ handle left of a block) → 복사 copies the block with its nested blocks (or every selected block, if the block is part of a multi-block selection). 아래에 붙여넣기 then appears in the block menu of any block, on any page in the same tab, and inserts a copy below it — custom blocks (Mermaid, status tags, embeds) are kept as-is. 복사 also puts HTML/Markdown on the system clipboard (via a copy event, so it works over plain http), so Ctrl/⌘+V and other apps work too. Copied blocks are kept until the tab is reloaded.
- Page move / reorder: drag a page in the sidebar onto the middle of another page to make it a subpage (hovering a collapsed page expands it), or onto its top/bottom edge to place it before/after that page (also reorders within the same parent); drop on an empty area or the "페이지" header to move it to the end of the top level. New and pasted pages go to the end. Moves stay within the same workspace.
- Page copy/paste: sidebar page menu (`···`) → 복사 (or the 복사 button next to "페이지", which copies the page you have open), then 붙여넣기 next to "페이지" (paste at top level) or 하위 페이지로 붙여넣기 on another page. Ctrl/⌘+C and Ctrl/⌘+V also work while a page name in the tree has focus.
  - Copies the page and all subpages that are not in the trash; the top page gets a " (사본)" suffix. Copies are unpublished.
  - Can paste into any workspace you can access (personal ↔ team). Referenced attachments are copied too, so people in the target workspace can see them.
- Status tags: insert with `/단계` (or `/status`) anywhere, including table cells. Click a tag to pick a value (arrow keys + Enter, Esc to close). Exported to Markdown as plain text. Values are grouped by color (edit `STATUS_GROUPS` in `web/src/components/editor/StatusChip.tsx`):
  - 진행: 기획, 설계, 개발, 진행 중, 싱크, 팔로업
  - 확인: 리뷰, 테스트, QA, 확인 필요
  - 완료: 완료, 배포
  - 문제: 디버깅, 픽스, 핫픽스, 이슈, 블로커
  - 대기·중단: 대기, 보류, 취소, 드랍
- Web page embed: `/임베드` (or `/embed`) → enter a URL to show that page inside the current page (iframe). The page is laid out at a desktop (1280px) or mobile (390px) width — switch with the monitor/phone buttons — and scaled to fit; use − / + to zoom (25–200%), the fit button to return to fit-width, and the hand button to drag-pan when zoomed in (turn it off to interact with the page). Device, zoom and height (drag the bottom-right corner) are saved with the page. Sites that forbid framing (`X-Frame-Options`, CSP `frame-ancestors`) stay blank; use "새 창에서 열기". Only http/https; Rotion's own pages are rejected. Exported to Markdown as a link.
- Mermaid diagrams: insert with `/mermaid`, click a diagram to edit its code with a live preview. In the code editor, Tab / Shift+Tab indent / outdent the current or selected lines (Esc closes the editor). Diagrams fit the block width by default; hover a diagram for the zoom toolbar (− / % / + / 폭에 맞춤, 25–300%). Wider than the block scrolls horizontally, and can be dragged with the mouse: left/right moves the diagram, up/down scrolls the page (also for diagrams taller than the screen). A plain click still opens the code editor. The zoom is saved per block (viewers of a published page can zoom without saving). Gantt charts are drawn at the block's width, so they no longer shrink twice. ```` ```mermaid ```` fenced blocks map to diagram blocks on import/export. Mermaid is bundled locally and lazy-loaded only when a diagram is shown (`securityLevel: strict`).

## Running

```bash
# 1. Build the frontend (output: cmd/server/build)
cd web && npm install && npm run build

# 2. Config
cp example.env.ini cmd/server/env.ini   # JWT_SECRET is required

# 3. Run the server (from cmd/server)
cd cmd/server && go run .
# → http://localhost:8080
```

## Admin account

The admin is not stored in any data file. The username and PBKDF2 password hash are compiled into the binary
(`internal/config/admin.go`). If `AdminPasswordHash` is empty, admin login is disabled.

**Default: `admin` / `admin1234`.** The server logs a warning at startup while the default password is in use.
Inject your own hash (below) for any real deployment.

```bash
# 1. Generate the hash
go run ./cmd/hashpw            # or: printf '%s' 'password' | go run ./cmd/hashpw

# 2a. Inject at build time (keeps the value out of source; single quotes required because of `$`)
go build -ldflags "-X 'rotion/internal/config.AdminPasswordHash=<hash>'" -o rotion ./cmd/server

# 2b. Or hardcode it in internal/config/admin.go: AdminPasswordHash = "<hash>"
```

- Username defaults to `admin` (override with `-X 'rotion/internal/config.AdminUsername=...'`). Regular users can't sign up with it.
- Changing the admin password requires a rebuild. Admin sessions issued before the change stay valid until the JWT expires.
- Team management: workspace menu (top of sidebar) → 팀 관리. Deleting a team permanently deletes all pages in its workspace.
- User management: workspace menu → 사용자 관리. Deleting a user or resetting their password logs them out immediately
  (each user has a `sessionVersion`; tokens carrying an old version or a deleted user's id are rejected).

Development: run `go run .` and `cd web && npm run dev` at the same time. Vite (5173) proxies `/api` to 8080.

## Data storage

`[STORAGE] DATA_DIR` (default `./data`):

```
data/users.json            users (passwords stored as PBKDF2-SHA256 hashes)
data/teams.json            teams (name, member ids)
data/documents.json        document metadata (workspaceId, version, ...)
data/contents/{id}.json    document body (BlockNote JSON)
data/uploads.json          attachment metadata (documentId, name, size, ...)
data/uploads/{id}          attachment files (image / video / audio / file blocks)
```

Attachments:
- Upload from the image/video/audio/file block's "업로드" tab (or paste/drop a file). Max size per file: `[STORAGE] MAX_UPLOAD_MB` (default 20).
- Access follows the page: workspace members (and the admin) can read them; anonymous users only for published, non-archived pages.
- Images, video, audio and PDF are served inline; everything else is served as a download. All responses use `X-Content-Type-Options: nosniff` and a sandboxed CSP, so uploaded HTML/SVG can't run scripts.
- Files are deleted when their page is permanently deleted (including team/user deletion). Removing a block from a page does not delete its file right away.
- Unused files: admin → workspace menu → 첨부 파일 정리 lists files that no page body (trash included) references, and deletes them after confirmation.
  - All pages are scanned, so a file copied into another page counts as used there.
  - Only files uploaded, and whose page was last edited, more than `[STORAGE] ORPHAN_GRACE_HOURS` ago (default 24, min 1) are listed. This protects uploads that haven't been autosaved yet and blocks that can still be brought back with undo.
  - On cleanup the server checks again and skips any file that became used after the list was loaded.

Files are written to a temp file and then renamed, so a crash mid-write won't corrupt existing data. Only one server process may use a given `DATA_DIR`.
Documents created before workspaces existed are moved to their owner's personal workspace on startup.

## API

| Method | Path | Description |
| --- | --- | --- |
| POST | /api/auth/signup, /api/auth/login, /api/auth/logout | Auth |
| GET | /api/auth/me | Current user incl. `role` (`data: null` when not logged in) |
| GET | /api/workspaces | Workspaces the caller can use |
| GET | /api/documents?workspaceId=&parentId= | Child pages |
| GET | /api/documents/search?workspaceId=&q= | Search titles |
| GET | /api/documents/trash?workspaceId= | Trash |
| POST | /api/documents | Create (`workspaceId` required) |
| GET / PATCH / DELETE | /api/documents/:id | Get / update (title, content, isPublished, width `""`/`narrow`/`wide`/`full`, `baseVersion` → 409 on conflict) / delete permanently (trashed pages only) |
| POST | /api/documents/:id/move | Move a page (with subpages) under `parentId` in the same workspace (`""` = top level). Optional `beforeId` or `afterId` (a sibling under that parent) places it before/after that page; otherwise at the end. Moving under itself or its own subpage → 400 |
| POST | /api/documents/:id/copy | Copy page + subpages to `{workspaceId, parentId}` (`parentId` empty → top level) |
| POST | /api/documents/:id/archive, /restore | Move to trash / restore |
| GET | /api/public/documents/:id | Published page (no auth) |
| POST | /api/documents/:id/files | Upload an attachment (multipart, field `file`) |
| GET | /api/files/:id | Download an attachment (login, or published page) |
| GET | /api/admin/uploads/unused | Unused attachments (admin) |
| POST | /api/admin/uploads/cleanup | Delete unused attachments by id (admin) |
| GET | /api/admin/users | All users (admin) |
| DELETE | /api/admin/users/:id | Delete user: personal pages deleted, removed from teams, team pages kept (admin) |
| PUT | /api/admin/users/:id/password | Reset password `{password}`; ends the user's existing sessions (admin) |
| GET / POST | /api/admin/teams | List / create teams (admin) |
| PATCH / DELETE | /api/admin/teams/:id | Rename, replace members / delete team and its pages (admin) |
