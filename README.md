# BrandCheck — Polished before Published

BrandCheck is an enterprise brand compliance and review platform. It gives creative teams instant AI-assisted brand guideline checks, structured guideline management, and explainable findings before content goes live.

> **Core Product Rule (Human-Led by Design):**  
> BrandCheck must never automatically publish content or silently rewrite a creator's draft. AI extracts guidelines, reviews drafts, explains findings, and suggests corrections; people accept, edit, dismiss, approve, and make every final publication decision.

---

## Current Status: Production-Ready (Phases 0–6 Complete)

- [x] **Phase 0 — Project Setup & Tooling:** Monorepo structure, ESLint 9 flat configs, Prettier, GitHub Actions CI, and Gitleaks secret scanning.
- [x] **Phase 1 — Authentication, Workspaces & Invitations:** Multi-tenant workspace isolation, role-based dashboards (`ADMIN`, `CREATOR`, `REVIEWER`), slide-over login drawer (`/?login=true`), instant Demo Mode (`ADMIN` / `CREATOR` / `REVIEWER`), short-lived JWT access tokens + `httpOnly` refresh cookies with rotation/reuse revocation, 7-day single-use SHA-256 invitation links (`/accept-invitation`), and best-effort Resend email delivery.
- [x] **Phase 2 — Brand Knowledge Base:** Multi-format document ingestion (`PDF`, `DOCX`, `PPTX`, `TXT`) via Supabase Storage (`brand-documents` bucket) and the Python AI service, security validation, structured extraction across 9 rule categories (`RULE`, `TONE`, `TERM_APPROVED`, `TERM_BANNED`, `FACT`, `CLAIM`, `VISUAL`, `ACCESSIBILITY`, `DISCLOSURE`) with heuristic fallback, and human-in-the-loop admin approval.
- [x] **Phase 3 — Draft Intake:** Marketing copy editor with live word/character counter, draft listing, search, and workflow status tracking (`DRAFT`, `IN_REVIEW`, `APPROVED`, `CHANGES_REQUESTED`).
- [x] **Phase 4 — Brand Check Review Engine:** AI-powered draft compliance auditing against approved workspace guidelines (with deterministic rule-checking fallback), severity tagging (`ERROR`, `WARNING`, `INFO`), compliance score, and one-click accept/dismiss suggestion actions.
- [x] **Phase 5 — Review & Approval Workflow:** Creator submission for review, Reviewer/Admin approval or change requests with reviewer notes, and immutable `AuditEvent` logging.
- [x] **Phase 6 — Insights & Analytics:** Workspace compliance health metrics, content pipeline funnel, top violation distributions, and audit activity feed (`GET /api/workspaces/analytics`).

---

## Tech Stack

| Layer | Technologies | Standards & Notes |
|---|---|---|
| **Frontend** | React 18, Vite 6, Tailwind CSS, React Router 6, Axios, React Hook Form, Zod, Lucide React, React Hot Toast | Pure JavaScript (`.jsx`, `.js`). No TypeScript. |
| **Backend** | Node.js, Express, Prisma ORM, `@supabase/supabase-js`, `multer`, `bcryptjs`, `jsonwebtoken`, `cookie-parser`, `cors`, `helmet`, `express-rate-limit`, `pino`, `resend`, Zod | Pure JavaScript (CommonJS). |
| **Database** | Supabase PostgreSQL (via Prisma `DATABASE_URL` pooler + `DIRECT_URL`) | Multi-tenant partitioning via `workspaceId`. |
| **Storage** | Supabase Storage (`brand-documents` private bucket) | Signed URL downloads (60s TTL); metadata fallback when storage is unconfigured. |
| **AI Service** | Python 3.12+, FastAPI, Uvicorn, OpenAI SDK, Pydantic, `pypdf`, `python-docx`, `python-pptx`, `tenacity` | Python with type hints. Pytest + HTTPX + Ruff. |
| **Email** | Resend | Transactional workspace invitation emails (always returns direct `inviteLink`). |

---

## Repository Structure

```text
brand-check/
├── frontend/                              # React 18 + Vite frontend
│   ├── src/
│   │   ├── pages/                         # HomePage, LoginPage, SignupPage, InviteMemberPage,
│   │   │                                  # AcceptInvitePage, AdminDashboard, CreatorDashboard,
│   │   │                                  # ReviewerDashboard, KnowledgeBasePage, DraftsListPage,
│   │   │                                  # DraftEditorPage, AnalyticsPage
│   │   ├── components/                    # LoginDrawer, ProtectedRoute
│   │   ├── context/                       # AuthContext (in-memory access token + session bootstrap)
│   │   ├── lib/api.js                     # Axios client with automatic refresh interceptor
│   │   ├── App.jsx                        # Header, toggleable sidebar, routing, drawer wiring
│   │   ├── main.jsx                       # React entry point
│   │   └── styles.css                     # Tailwind directives & custom animations
│   ├── .env.example                       # Frontend env template
│   ├── eslint.config.js                   # ESLint 9 flat config
│   └── vite.config.js                     # Vite build config
├── backend/                               # Node.js + Express API
│   ├── prisma/
│   │   ├── schema.prisma                  # PostgreSQL schema (User, Workspace, Membership, Invitation,
│   │   │                                  # RefreshToken, BrandDocument, KnowledgeItem, Draft,
│   │   │                                  # DraftSuggestion, AuditEvent)
│   │   └── migrations/                    # Prisma SQL migration history
│   ├── src/
│   │   ├── routes/                        # auth, brandDocument, draft, invitation, knowledge,
│   │   │                                  # member, workspace routes
│   │   ├── controllers/                   # auth, brandDocument, draft, invitation, knowledge,
│   │   │                                  # member, workspace controllers
│   │   ├── middleware/auth.js             # requireAuth, requireRole, scoped(req), demo fallback
│   │   ├── lib/                           # aiClient, email, errors, mockStore, prisma, storage, tokens
│   │   ├── app.js                         # Express app, Helmet, CORS, Pino, rate limiting, routes
│   │   └── server.js                      # HTTP server entrypoint
│   ├── tests/                             # Vitest + Supertest suite (9 files, 89 tests)
│   ├── .env.example                       # Backend env template
│   └── eslint.config.js                   # ESLint 9 backend config
├── ai-service/                            # Python FastAPI microservice
│   ├── app/
│   │   ├── services/                      # extractor.py, knowledge.py, review.py
│   │   └── main.py                        # FastAPI app + constant-time X-Internal-Key auth
│   ├── tests/                             # Pytest suite (3 files, 16 tests)
│   ├── .env.example                       # AI service env template
│   └── requirements.txt                   # Pinned Python dependencies
├── .github/
│   ├── workflows/ci.yml                   # Gitleaks, frontend, backend (Postgres 16), ai-service jobs
│   └── pull_request_template.md           # Standard PR template
├── .gitleaks.toml                         # Gitleaks secret scanning config
├── vercel.json                            # Service config & /api/* proxy rewrites
├── PROJECT.md                             # Architecture, data contracts, and project rules
└── README.md                              # This file
```

---

## Local Setup & Quickstart

### Prerequisites
- **Node.js** 20.x or later
- **Python** 3.12 or later
- **Git**
- A **Supabase PostgreSQL** database (or local PostgreSQL instance)

> **Security Note:** Never commit `.env` files or real credentials. Always copy from `.env.example` and keep real keys strictly in local `.env` files or your hosting provider's secret manager.

---

### 1. Backend Setup

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Populate `backend/.env` using [backend/.env.example](backend/.env.example) as a reference (placeholder format shown below):

```env
# Server & Runtime
PORT=5000
NODE_ENV=development

# Database (PostgreSQL / Supabase Pooler + Direct)
DATABASE_URL="postgresql://postgres.xxx:password@aws-0-region.pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres:password@db.xxx.supabase.co:5432/postgres"

# Test Database (Required by Vitest; must differ from DATABASE_URL)
TEST_DATABASE_URL="postgresql://postgres.test:password@aws-0-region.pooler.supabase.com:6543/postgres?pgbouncer=true"
TEST_DIRECT_URL="postgresql://postgres:password@db.test.supabase.co:5432/postgres"

# Supabase Storage (Optional for local dev; falls back to metadata-only if omitted)
SUPABASE_URL="https://your-project.supabase.co"
SUPABASE_ANON_KEY="your_supabase_anon_key"
SUPABASE_SERVICE_ROLE_KEY="your_supabase_service_role_key"

# Internal AI Service
AI_SERVICE_URL="http://localhost:8000"
INTERNAL_API_KEY="your_shared_internal_api_key_min_32_chars"

# Frontend Origin (CORS & Invitation Links)
FRONTEND_URL="http://localhost:5173"

# Authentication & Cookies
JWT_ACCESS_SECRET="your_jwt_access_secret_min_32_chars_random_string"
COOKIE_SAME_SITE="lax"

# Transactional Emails (Resend)
RESEND_API_KEY="your_resend_api_key_here"
MAIL_FROM="BrandCheck <onboarding@resend.dev>"

# Rate Limiting Overrides (Optional)
RATE_LIMIT_GLOBAL_MAX=100
RATE_LIMIT_GLOBAL_WINDOW_MS=60000
RATE_LIMIT_AUTH_MAX=10
RATE_LIMIT_AUTH_WINDOW_MS=900000
RATE_LIMIT_INVITE_MAX=10
RATE_LIMIT_INVITE_WINDOW_MS=900000
```

Generate the Prisma client and sync the database schema:
```powershell
npx prisma generate
npx prisma db push
```

Start the backend development server:
```powershell
npm run dev
```
*Health Check:* `http://localhost:5000/api/health`

---

### 2. Python AI Service Setup

```powershell
cd ai-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Populate `ai-service/.env` using [ai-service/.env.example](ai-service/.env.example):
```env
PORT=8000
INTERNAL_API_KEY="your_shared_internal_api_key_min_32_chars"
OPENAI_API_KEY="your_openai_api_key"
LLM_MODEL_FAST="gpt-4o-mini"
LLM_MODEL_REVIEW="gpt-4o"
EMBEDDING_MODEL="text-embedding-3-small"
```

> If `OPENAI_API_KEY` is omitted or the AI service is offline, BrandCheck automatically falls back to deterministic extraction and rule-checking heuristics.

Start the AI microservice:
```powershell
uvicorn app.main:app --reload --port 8000
```
*Health Check:* `http://localhost:8000/ai/health`

---

### 3. Frontend Setup

```powershell
cd frontend
npm install
Copy-Item .env.example .env
```

Ensure `frontend/.env` contains:
```env
VITE_API_BASE_URL=http://localhost:5000/api
```

Start the Vite development server:
```powershell
npm run dev
```
*Open application:* `http://localhost:5173`

---

## Core API Overview

The Express backend mounts routes under `/api/*` (as well as root aliases for reverse-proxy flexibility):

- **Authentication:** `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/demo-login` (`ADMIN`, `CREATOR`, `REVIEWER`), `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/me`
- **Workspaces & Members:** `GET /api/workspaces/current`, `GET /api/workspaces/analytics`, `GET /api/members`, `PATCH /api/members/:id/role`
- **Invitations:** `POST /api/invitations`, `GET /api/invitations`, `GET /api/invitations/preview?token=...`, `POST /api/invitations/accept`
- **Brand Documents & Knowledge Base:** `POST /api/brand-documents`, `GET /api/brand-documents`, `GET /api/brand-documents/:id`, `DELETE /api/brand-documents/:id`, `GET /api/knowledge`, `POST /api/knowledge`, `POST /api/knowledge/bulk-approve`, `PATCH /api/knowledge/:id`, `POST /api/knowledge/:id/approve`, `POST /api/knowledge/:id/disable`, `DELETE /api/knowledge/:id`
- **Drafts & Brand Check Engine:** `GET /api/drafts`, `POST /api/drafts`, `GET /api/drafts/:id`, `PUT /api/drafts/:id`, `POST /api/drafts/:id/check`, `POST /api/drafts/:id/suggestions/:suggestionId/action`, `POST /api/drafts/:id/submit`, `POST /api/drafts/:id/review`, `DELETE /api/drafts/:id`
- **Internal AI Service (`/ai`):** `GET /ai/health`, `GET /ai/protected-probe`, `POST /ai/extract-text`, `POST /ai/extract-knowledge`, `POST /ai/check-draft` (protected via `X-Internal-Key`)

---

## Deployment Architecture

`vercel.json` defines the deployment layout for the Vite frontend and API routing:

- **Frontend (Vercel):** Served as the public `/` application. In production builds (`import.meta.env.PROD`), `frontend/src/lib/api.js` defaults to `/api` unless `VITE_API_BASE_URL` is overridden.
- **API Routing (`vercel.json` rewrites):** Public `/api/(.*)` requests are proxied by Vercel to the configured production backend URL (currently mapped to the hosted Express backend service) so frontend and API calls share the same origin.
- **Backend & AI Service Secrets:** Configure `DATABASE_URL`, `DIRECT_URL`, `JWT_ACCESS_SECRET`, `COOKIE_SAME_SITE`, `FRONTEND_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `MAIL_FROM`, `AI_SERVICE_URL`, and `INTERNAL_API_KEY` on your backend host. Both the backend and `ai-service` must share the exact same `INTERNAL_API_KEY`.
- **AI Service Hardening:** The FastAPI AI service has no public frontend rewrite and exposes no CORS headers; backend calls authenticate internally with `X-Internal-Key`.

---

## Running Test Suites & Quality Checks

### Backend Integration Tests (Vitest + Supertest)
Backend tests require `TEST_DATABASE_URL` (pointing to an isolated test schema/database distinct from `DATABASE_URL`; enforced by `backend/tests/setup.js`). Before running tests against a fresh test DB, push the Prisma schema to it first:

```powershell
cd backend
$env:DATABASE_URL=$env:TEST_DATABASE_URL; $env:DIRECT_URL=$env:TEST_DIRECT_URL; npx prisma db push
npm run lint
npm test
```
*Suite coverage:* 9 test files (`auth_and_workspaces`, `auth_endpoints`, `auth_middleware`, `brand_documents`, `demo_login`, `drafts`, `hardening`, `invitations_and_members`, `knowledge_items`), 89 test cases total.

### AI Service Tests (Pytest + Ruff)
```powershell
cd ai-service
.\.venv\Scripts\Activate.ps1
python -m pytest tests -v
ruff check .
ruff format --check .
```
*Suite coverage:* 3 test files (`test_health.py`, `test_extraction.py`, `test_review.py`), 16 test cases total.

### Frontend Validation (ESLint + Vite Build)
```powershell
cd frontend
npm run lint
npm run build
```
*Expected output:* 0 ESLint errors and a clean production bundle in `frontend/dist/`.

---

## Security Model Overview

1. **HttpOnly Refresh Cookies & Reuse Revocation:** Refresh tokens are cryptographically random bytes stored only as SHA-256 hashes in PostgreSQL and sent via `httpOnly` cookies (`path: /api/auth`, `secure` in production, configurable `COOKIE_SAME_SITE`). Each refresh rotates the token; reusing a revoked token revokes all active refresh tokens for that user.
2. **In-Memory Access Tokens:** Short-lived JWTs (15 minutes) are kept in memory in the browser rather than `localStorage`.
3. **Strict Multi-Tenant Scoping:** Backend database queries scope every workspace record via `scoped(req)` using `workspaceId` derived from the authenticated membership.
4. **Invitation Token Hygiene:** Invitation tokens are generated from 32 random bytes, stored solely as SHA-256 hashes, single-use, and expire after 7 days.
5. **Timing Attack Protection:** Login verification performs a constant-time `bcryptjs` comparison against a dummy hash when an email does not exist.
6. **API Hardening & Isolated AI Service:** Express applies `helmet`, strict origin `cors` (`FRONTEND_URL` + `credentials: true`), and tiered `express-rate-limit` protections (global, auth login, and invitations). `ai-service` strips `CORSMiddleware` and verifies `X-Internal-Key` with constant-time `secrets.compare_digest`.
