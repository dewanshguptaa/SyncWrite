# SyncWrite

**A real-time collaborative Markdown editor.** Write, preview and collaborate in one focused workspace.


## Live demo

**[Open SyncWrite](https://syncwrite-tyjn.onrender.com/)**

The deployed application is hosted on Render and uses MongoDB Atlas for persistent data storage.

## Features
- Email/password registration and login (JWT + bcrypt).
- Create and manage personal documents.
- Markdown editor with live rendered preview.
- Socket.IO room-based live document updates.
- MongoDB persistence.
- Version snapshots and restore.
- Invite existing registered users to collaborate by email.
- Responsive dark interface.

## Tech stack
React + Vite · Node.js · Express · Socket.IO · MongoDB/Mongoose · Tailwind CSS · Marked

## Requirements
- Node.js 18+
- MongoDB local instance or MongoDB Atlas database

## Run locally
1. Copy `.env.example` to `.env` in the project root.
2. Set `MONGODB_URI` to your MongoDB connection string and replace `JWT_SECRET` with a long random value.
3. Install dependencies:
   ```bash
   npm install
   npm install --prefix server
   npm install --prefix client
   ```
4. Start the API and frontend:
   ```bash
   npm run dev
   ```
5. Open http://localhost:5173.

The API runs on http://localhost:5000. Set `CLIENT_URL` if the frontend uses a different origin. For a deployed frontend, set `VITE_API_URL` in the client build environment.

## API overview
- `POST /api/auth/register`, `POST /api/auth/login`
- `GET /api/documents`, `POST /api/documents`
- `GET /api/documents/:id`, `PUT /api/documents/:id`
- `GET /api/documents/:id/versions`
- `POST /api/documents/:id/restore/:versionId`
- `POST /api/documents/:id/invite`
- `GET /api/health`

Socket.IO events: `document:join`, `document:change`, `document:updated`.

## Collaboration note
The MVP broadcasts whole-document content updates. It demonstrates live collaboration, but it is not a conflict-free CRDT; simultaneous edits to the same passage may overwrite one another. Production hardening should replace this transport with Yjs, add rate limiting, and expand authorization and concurrency tests.

## Environment variables
See `.env.example`. Never commit real credentials or production secrets.


## Deploy (Render)

The repository includes a Render Blueprint in `render.yaml` for a single-service deployment. It builds the React client and serves it from the Express server, so the editor and Socket.IO use the same origin.

1. In MongoDB Atlas, add a database user and allow network access from Render (for a quick hosted demo, Atlas may require allowing `0.0.0.0/0`; use strong credentials and never share the URI publicly).
2. In Render, choose **New → Blueprint** and connect this GitHub repository.
3. In the service environment settings, set `MONGODB_URI` to the Atlas connection string. Render generates `JWT_SECRET` from the blueprint.
4. Deploy. Render will build the client and start the API; check `/api/health` when deployment finishes.

For local development, continue using the steps above. Do not commit `.env` or share your database password.
