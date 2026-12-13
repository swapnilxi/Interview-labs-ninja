"""Vercel Python entry point for the stateless CV converter."""

import json
import logging
import os
from http.server import BaseHTTPRequestHandler

import jwt
from reportlab.platypus.doctemplate import LayoutError

from latex_cv.api import MAX_BODY_BYTES, convert, template_catalog

logger = logging.getLogger(__name__)


class handler(BaseHTTPRequestHandler):
    def _reply(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self) -> bool:
        secret = os.environ.get("LABNINJA_JWT_SECRET")
        if not secret:
            self._reply(503, {"detail": "The CV converter is missing its authentication configuration."})
            return False
        scheme, _, token = self.headers.get("Authorization", "").partition(" ")
        if scheme.lower() == "bearer" and token:
            try:
                jwt.decode(token, secret, algorithms=["HS256"], options={"require": ["sub", "exp"]})
                return True
            except jwt.InvalidTokenError:
                pass
        self._reply(401, {"detail": "Log in to use the CV converter."})
        return False

    def do_GET(self) -> None:
        if self._authorized():
            self._reply(200, template_catalog())

    def do_POST(self) -> None:
        if not self._authorized():
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BODY_BYTES:
                self._reply(413, {"detail": "The CV input is too large or empty."})
                return
            payload = json.loads(self.rfile.read(length))
            self._reply(200, convert(payload))
        except (ValueError, TypeError, RecursionError, LayoutError) as exc:
            logger.info("CV input rejected (%s)", type(exc).__name__)
            message = str(exc) if type(exc) is ValueError else "Check the CV content and page layout."
            self._reply(422, {"detail": message})
        except Exception:
            logger.error("CV rendering failed")
            self._reply(500, {"detail": "Could not generate this CV."})
