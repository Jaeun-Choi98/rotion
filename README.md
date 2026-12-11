# Rotion

A Notion-style document editor modeled on Zotion. Go (Gin) backend + React SPA, with file-based storage. Runs fully offline (closed network).

## Features

- Sign up / log in (JWT cookie, users isolated from each other)
- Nested page tree (sidebar), block editor (BlockNote: slash menu, drag, formatting toolbar)
- Autosave (500ms debounce)
- Search (Ctrl/⌘ + K)
- Trash: move to trash (includes subpages) / restore / delete permanently
- Publish: read-only public link with no login required (`/preview/:id`)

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

Development: run `go run .` and `cd web && npm run dev` at the same time. Vite (5173) proxies `/api` to 8080.

## Data storage

`[STORAGE] DATA_DIR` (default `./data`):

```
data/users.json            users (passwords stored as PBKDF2-SHA256 hashes)
data/documents.json        document metadata
data/contents/{id}.json    document body (BlockNote JSON)
```

Files are written to a temp file and then renamed, so a crash mid-write won't corrupt existing data. Only one server process may use a given `DATA_DIR`.

## API

| Method | Path | Description |
| --- | --- | --- |
| POST | /api/auth/signup, /api/auth/login, /api/auth/logout | Auth |
| GET | /api/auth/me | Current user (`data: null` when not logged in) |
| GET | /api/documents?parentId= | Child pages |
| GET | /api/documents/search?q= | Search titles |
| GET | /api/documents/trash | Trash |
| POST | /api/documents | Create |
| GET / PATCH / DELETE | /api/documents/:id | Get / update (title, content, isPublished) / delete permanently (trashed pages only) |
| POST | /api/documents/:id/archive, /restore | Move to trash / restore |
| GET | /api/public/documents/:id | Published page (no auth) |
