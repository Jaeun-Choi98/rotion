# Rotion

A Notion-style document editor modeled on Zotion. Go (Gin) backend + React SPA, with file-based storage. Runs fully offline (closed network).

## Features

- Log in (server-side session cookie, users isolated from each other). Accounts are created by the admin; there is no self sign-up. Follows `AUTH.md`.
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

`env.ini`, `data/`, `build/` and `log/` are resolved from the folder that holds the server executable, not the working
directory (so it works the same as a service / task-scheduler job). Pass `-base-dir <dir>` to override, e.g. with `go run`,
which builds the executable in a temp folder.

```bash
# 1. Admin account file (once; see "Admin account")
go run ./cmd/authgen

# 2. Build the frontend (output: cmd/server/build)
cd web && npm install && npm run build && cd ..

# 3. Config
cp example.env.ini cmd/server/env.ini

# 4. Run the server
cd cmd/server && go run . -base-dir .
# → http://localhost:8080
```

Deploying to the closed network: build on a machine with internet access and copy only the executable,
`env.ini` and `build/` into one folder. `data/` is created next to them.

## Admin account

The admin is not stored in any data file. `internal/config/auth.json` is embedded into the binary with `go:embed`
(format: `internal/config/auth.example.json`). It holds no plaintext: `idHash` = HMAC-SHA256(`idHashKey`, normalized id),
`pwdHash` = bcrypt (cost 12). `auth.json` is git-ignored and must exist to build. There is no default password.

```bash
go run ./cmd/authgen            # prompts for the admin ID and password on stdin (input is visible)
printf '%s\n%s\n' 'admin' 'password' | go run ./cmd/authgen -name "관리자"
```

- The server refuses to start if `auth.json` is empty or still has the example values.
- Changing the admin ID or password: run `authgen` again and rebuild. It keeps the existing `idHashKey`.
  **Never change `idHashKey` after going live**: every user ID in `user.json` is derived from it.
- Team management: workspace menu (top of sidebar) → 팀 관리. Deleting a team permanently deletes all pages in its workspace.
- User management: workspace menu → 사용자 관리. Add a user with name, ID and password (entered twice). The original ID is
  stored only as a hash, so it can't be shown afterwards. Deleting a user or resetting their password ends their sessions immediately.

Login and sessions:
- IDs are trimmed and lower-cased before hashing; passwords are used as typed (8 chars or more, 72 bytes or less — a Korean character is 3 bytes).
- Any failure returns 401 "ID 또는 비밀번호가 올바르지 않습니다.". 5 failures in a row from one IP → 429 for 1 minute.
  The client IP is the TCP peer address (`X-Forwarded-For` is not trusted).
- Sessions live in server memory (32-byte random token, cookie `session`: `HttpOnly`, `SameSite=Strict`, `Path=/`,
  `Secure` when `[AUTH] COOKIE_SECURE`). They expire after `[AUTH] SESSION_HOURS` (default 8). Restarting the server logs everyone out.

Development: run `go run . -base-dir .` (in `cmd/server`) and `cd web && npm run dev` at the same time. Vite (5173) proxies `/api` to 8080.

### Moving users from the previous version

Earlier versions kept users in `data/users.json` (plaintext username, PBKDF2 password hash). The server no longer reads that file;
it logs a warning at startup if it exists while `data/user.json` doesn't. Move the users once, with the server stopped:

```bash
go build -o migrate-users ./cmd/migrate-users   # build with the same auth.json as the server
./migrate-users                                 # next to env.ini, or: ./migrate-users -base-dir /path/to/server
```

- Writes `data/user.json` only when it is empty or missing, then re-reads it and compares counts. Nothing is written if any user has a problem (duplicate ID, same ID as admin, unknown hash format).
- Internal user ids are kept, so personal pages and team memberships stay linked. Passwords keep working: the old PBKDF2 hash is
  copied and replaced with bcrypt the first time each user logs in.
- `data/users.json` and all other data files are left untouched. It still contains plaintext usernames; delete it yourself once you've confirmed everyone can log in.

## Data storage

`[STORAGE] MODE` = `file` (default; `db` is not implemented yet and stops the server). `[STORAGE] DATADIR` (default `./data`,
relative to the executable's folder; the old key `DATA_DIR` is still read). Follows `STORAGE.md` for file mode.

```
data/user.json             users: name, idHash, pwdHash (bcrypt), id, createdAt (AUTH.md)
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

Files are written to a temp file (mode 0600) and then renamed, so a crash mid-write won't corrupt existing data; a file that can't be parsed stops the server instead of being overwritten. Only one server process may use a given data folder. On Windows, restrict the folder with ACLs (0600 isn't applied).
Documents created before workspaces existed are moved to their owner's personal workspace on startup.

## API

| Method | Path | Description |
| --- | --- | --- |
| POST | /api/auth/login | Log in `{id, password}` (401 on failure, 429 after 5 failures) |
| POST | /api/auth/logout | Log out (login required) |
| GET | /api/auth/me | Current user incl. `role` (401 when not logged in) |
| GET / POST | /api/users | List users (`idHash`, `id`, `name`, `createdAt`) / add `{name, id, password}` (409 if the ID is taken or is the admin's) (admin) |
| DELETE | /api/users/:idHash | Delete user: sessions ended, personal pages deleted, removed from teams, team pages kept (admin; admin account → 403) |
| PUT | /api/users/:idHash/password | Reset password `{password}`; ends the user's sessions (admin; admin account → 403) |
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
| GET / POST | /api/admin/teams | List / create teams (admin) |
| PATCH / DELETE | /api/admin/teams/:id | Rename, replace members / delete team and its pages (admin) |
