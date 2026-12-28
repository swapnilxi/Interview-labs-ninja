"""FastAPI backend for Lab-Ninja.

All business logic lives in pluggable modules under modules/.
This file is purely application wiring.
"""

from __future__ import annotations

import os
import sqlite3
import sys
from contextlib import asynccontextmanager
from pathlib import Path

_BACKEND_DIR = Path(__file__).resolve().parent
_VENV_DIR = _BACKEND_DIR / ".venv"

# Import the CV converter shared with the frontend-root deployment.
if str(_BACKEND_DIR.parent) not in sys.path:
    sys.path.append(str(_BACKEND_DIR.parent))

# Re-exec under `uv run` whenever this file is launched directly (e.g. `python
# main.py`) with an interpreter that isn't the project's uv-managed venv, so
# dependencies are always resolved correctly regardless of the ambient python.
if __name__ == "__main__" and Path(sys.prefix).resolve() != _VENV_DIR.resolve():
    try:
        os.execvp(
            "uv",
            ["uv", "run", "--project", str(_BACKEND_DIR), "python", str(_BACKEND_DIR / "main.py"), *sys.argv[1:]],
        )
    except FileNotFoundError:
        sys.exit("uv is required to run this project: https://docs.astral.sh/uv/")

from dotenv import load_dotenv

# Load backend/.env (if present) before anything reads os.environ below —
# LABNINJA_JWT_SECRET, LABNINJA_CORS_ORIGINS, etc. Real env vars still win
# over the file, so this is safe to layer under a deployment's actual config.
load_dotenv(_BACKEND_DIR / ".env")

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from modules.common import __version__
from modules.common.rate_limit import RateLimitMiddleware
from modules.common.security_headers import SecurityHeadersMiddleware
from modules.common.neon_sync import NeonSyncMiddleware
from modules.common.db import get_db_path, init_db

# Config / settings module
from modules.common.config_router import router as config_router

# Lab modules
from modules.dsa_lab.router import router as dsa_router
from modules.lab_sections.router import router as lab_sections_router
from modules.leadership_lab.router import router as leadership_lab_router
from modules.guided_practice.router import router as guided_practice_router
from modules.lab_projects.router import router as lab_projects_router
from modules.cv_lab.router import router as cv_router
from modules.system_design_lab.router import router as sd_router
from modules.communication_lab.router import router as communication_router
from modules.finance_lab.router import router as finance_router
from modules.business_lab.router import router as business_router
from modules.python_lab.router import router as python_router
from modules.genai_lab.router import router as genai_router

# Daily session module
from modules.daily_session.daily_session import router as session_router
from modules.daily_session.daily_session import public_router as session_public_router

# LinkedIn post generator module
from modules.linkedin_post_generator.templates.router import router as linkedin_templates_router
from modules.linkedin_post_generator.generation.router import router as linkedin_generation_router

# AI To-do module (ai_todo)
from modules.ai_todo.tasks.router import router as todo_router
from modules.ai_todo.quick.router import router as quick_router
from modules.ai_todo.projects.router import router as projects_router
from modules.ai_todo.projects.plan_router import router as project_plan_router
from modules.ai_todo.goals.router import router as goals_router
from modules.ai_todo.schedules.router import router as schedules_router
from modules.ai_todo.routines.router import router as routines_router
from modules.ai_todo.agent.router import router as agent_router
from modules.ai_todo.pareto.router import router as pareto_router
from modules.ai_todo.import_data.router import router as import_router

# Auth module
from modules.auth.router import router as auth_router
from modules.auth.password_reset import router as password_reset_router
from modules.auth.admin_router import router as admin_router
from modules.auth.admin_router import db_router as admin_db_router
from modules.auth.access_requests_router import router as access_requests_router
from modules.auth.db import promote_admins_from_env, promote_superadmins_from_env

# Swipe PDF Reader module
from modules.swipe_pdf_reader.db import init_pdf_db
from modules.swipe_pdf_reader.router import router as pdf_router
from modules.swipe_learn.router import router as swipe_learn_router
from modules.memory.router import router as memory_router
from modules.research.router import router as research_router

# AI LMS module
from modules.ai_lms.db import init_lms_db
from modules.ai_lms.class_folders import reconcile_all as reconcile_lms_class_folders
from modules.ai_lms.router import router as lms_router

# Generic voice module (Deepgram STT/TTS) — shared across any module that needs it
from modules.voice.router import router as voice_router

# Framecraft (Video Generator), twin of frontend/fe-apis/framecraft
from modules.framecraft.router import router as framecraft_router

# Certificate Verify module, twin of frontend/fe-apis/verify
from modules.verify.db import init_verify_db
from modules.verify.router import router as verify_router
# CAREER STUDIO INTEGRATION — self-contained module with its own sqlite DB
from modules.career_studio.shared.db import init_career_db
from modules.career_studio.resume.router import router as career_router
from modules.career_studio.resume.latex_router import router as career_latex_router
from modules.career_studio.analysis.router import router as career_analysis_router
from modules.career_studio.portfolio.router import router as career_portfolio_router
from modules.career_studio.portfolio.router import public_router as career_public_router
from modules.career_studio.job_match.router import router as career_tailor_router
from modules.career_studio.views.router import router as career_views_router
from modules.career_studio.templates_designer.router import router as career_templates_router
from modules.career_studio.cover_letter.router import router as career_cover_letter_router
from modules.career_studio.tracker.router import router as career_tracker_router


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    init_db()
    init_pdf_db()
    init_lms_db()
    init_verify_db()
    try:
        # Pick up lesson/landing HTML edited in the IDE while the server was down, and
        # write any files that are missing (see modules/ai_lms/class_folders.py).
        reconcile_lms_class_folders()
    except Exception as exc:
        print(f"[ai_lms] class folder sync at startup failed: {exc}")
    init_career_db()  # CAREER STUDIO INTEGRATION — creates career_studio.sqlite3 tables
    # Promote any LABNINJA_ADMIN_EMAILS accounts to admin (idempotent; see admin_router).
    promoted = promote_admins_from_env()
    if promoted:
        print(f"[admin] Promoted to admin from LABNINJA_ADMIN_EMAILS: {', '.join(promoted)}")
    promoted_super = promote_superadmins_from_env()
    if promoted_super:
        print(f"[admin] Promoted to superadmin from LABNINJA_SUPERADMIN_EMAILS: {', '.join(promoted_super)}")
    yield


app = FastAPI(title="Lab-Ninja API", version=__version__, lifespan=_lifespan)

_cors_origins_env = os.environ.get("LABNINJA_CORS_ORIGINS")
_cors_origins = (
    [origin.strip() for origin in _cors_origins_env.split(",") if origin.strip()]
    if _cors_origins_env
    else ["http://localhost:4028"]
)
# Vercel gives every preview deployment its own random *.vercel.app subdomain,
# which an exact-match allow_origins list can't cover. Set LABNINJA_CORS_ORIGIN_REGEX
# to a pattern matching those (e.g. "https://your-project-.*\.vercel\.app") to allow
# them too, alongside the exact prod origin(s) in LABNINJA_CORS_ORIGINS above.
_cors_origin_regex = os.environ.get("LABNINJA_CORS_ORIGIN_REGEX")

# Added BEFORE CORSMiddleware below so CORS ends up the OUTERMOST layer (Starlette wraps
# the LAST add_middleware() call outermost) -- a 429 this middleware returns still gets
# CORS headers, instead of showing the frontend a bare CORS failure. See
# modules/common/rate_limit.py for what it does and why it's safe only in production.
app.add_middleware(RateLimitMiddleware)
app.add_middleware(SecurityHeadersMiddleware)

# Keeps this server's SQLite files in step with Neon (pull before, compare-and-set push after, queue when
# offline) whenever DATABASE_URL is set, locally too. See modules/common/neon_sync.py and README
# "Data sync across devices".
app.add_middleware(NeonSyncMiddleware)

app.add_middleware(
    CORSMiddleware,
    # Set LABNINJA_CORS_ORIGINS (comma-separated) to your deployed frontend's
    # real origin(s) in production, e.g. "https://your-app.vercel.app".
    allow_origins=_cors_origins,
    allow_origin_regex=_cors_origin_regex,
    # Auth is a Bearer `Authorization` header, not a cookie/session, so
    # credentialed CORS isn't needed here.
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(password_reset_router)
app.include_router(admin_router)
app.include_router(admin_db_router)
app.include_router(access_requests_router)
app.include_router(config_router)
app.include_router(session_router)
app.include_router(session_public_router)
app.include_router(dsa_router)
app.include_router(lab_sections_router)
app.include_router(guided_practice_router)
app.include_router(leadership_lab_router)
app.include_router(lab_projects_router)
app.include_router(cv_router)
app.include_router(sd_router)
app.include_router(communication_router)
app.include_router(finance_router)
app.include_router(business_router)
app.include_router(python_router)
app.include_router(genai_router)
app.include_router(linkedin_templates_router)
app.include_router(linkedin_generation_router)
app.include_router(todo_router)
app.include_router(quick_router)
app.include_router(projects_router)
app.include_router(project_plan_router)
app.include_router(goals_router)
app.include_router(schedules_router)
app.include_router(routines_router)
app.include_router(agent_router)
app.include_router(pareto_router)
app.include_router(import_router)
app.include_router(pdf_router)
app.include_router(swipe_learn_router)
app.include_router(memory_router)
app.include_router(research_router)
app.include_router(lms_router)
app.include_router(voice_router)
app.include_router(framecraft_router)
app.include_router(verify_router)

# CAREER STUDIO INTEGRATION
app.include_router(career_router)
app.include_router(career_latex_router)
app.include_router(career_analysis_router)
app.include_router(career_portfolio_router)
app.include_router(career_public_router)  # unauthenticated shared-portfolio reader
app.include_router(career_tailor_router)
app.include_router(career_views_router)
app.include_router(career_templates_router)
app.include_router(career_cover_letter_router)
app.include_router(career_tracker_router)


@app.get("/")
async def root() -> dict:
    try:
        conn = sqlite3.connect(get_db_path())
        conn.execute("SELECT 1")
        conn.close()
        db_status = "connected"
    except sqlite3.Error:
        db_status = "unavailable"

    return {
        "message": "AI-labs application is up and running",
        "db": db_status,
        "service": "lab-ninja-api",
        "version": __version__,
    }


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "service": "lab-ninja-api", "version": __version__}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", 8082)))

# To run locally:
#   python main.py                                  (bootstraps uv automatically)
#   uv run uvicorn main:app --reload --port 8082     (with autoreload, from backend/)
