"""Certificate verification permissions and edits against a synthetic SQLite database."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from modules.auth.dependencies import get_current_active_user
from modules.verify.db import init_verify_db
from modules.verify.router import router


class VerifyCertificateTest(unittest.TestCase):
    def test_public_checks_do_not_disclose_private_details_and_only_admins_can_edit(self):
        app = FastAPI()
        app.include_router(router)
        admin = {"id": 1, "role": "admin", "status": "approved"}
        user = {"id": 2, "role": "user", "status": "approved",
                "permission_overrides": {"users:manage": True}}
        prefix = "/api/verify/companies/hireexpert"
        path = f"{prefix}/certificates"
        first = {"serial_no": "TEST-CERT-A", "holder_name": "Synthetic Learner",
                 "title": "Sample Title", "issued_at": "2026-12-01"}
        with tempfile.TemporaryDirectory() as tmp, patch.dict(
            os.environ, {"LABNINJA_TEST_DB_PATH": str(Path(tmp) / "synthetic.sqlite3")}
        ), TestClient(app) as client:
            init_verify_db()
            app.dependency_overrides[get_current_active_user] = lambda: admin
            self.assertEqual(client.post(path, json=first).status_code, 201)
            self.assertEqual(client.post(path, json={"serial_no": "TEST-CERT-B"}).status_code, 201)
            certs = client.get(path).json()["certificates"]
            cert_id = next(c["id"] for c in certs if c["serial_no"] == first["serial_no"])
            item = f"{path}/{cert_id}"
            self.assertEqual(client.patch(item, json={"serial_no": " test-cert-b "}).status_code, 409)
            self.assertEqual(client.patch(item, json={
                "serial_no": "TEST-CERT-NEW", "holder_name": "Updated Learner", "status": "revoked",
            }).json()["certificate"]["holder_name"], "Updated Learner")

            app.dependency_overrides[get_current_active_user] = lambda: user
            self.assertEqual(client.get(path).status_code, 403)
            self.assertEqual(client.patch(item, json={"title": "Forbidden"}).status_code, 403)
            del app.dependency_overrides[get_current_active_user]
            self.assertEqual(client.get(path).status_code, 401)
            self.assertEqual(client.patch(item, json={"title": "Forbidden"}).status_code, 401)
            init_verify_db()
            for method, options in [
                ("GET", {"params": {"sno": "test-cert-new"}}),
                ("POST", {"json": {"serial_no": "test-cert-new"}}),
            ]:
                checked = client.request(method, f"{prefix}/check", **options)
                self.assertEqual(checked.status_code, 200, checked.text)
                self.assertIn("no-store", checked.headers["cache-control"])
                self.assertFalse(checked.json()["valid"])
                self.assertEqual(checked.json()["certificate"],
                                 {"serial_no": "TEST-CERT-NEW", "status": "revoked"})
            self.assertFalse(client.get(f"{prefix}/check",
                                        params={"sno": first["serial_no"]}).json()["found"])


if __name__ == "__main__":
    unittest.main()
