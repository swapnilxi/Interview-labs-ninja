"""Regression checks for the converter port and its generated artifacts."""

from base64 import b64decode
from io import BytesIO
from pathlib import Path
import sys
import unittest

from pypdf import PdfReader

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from frontend.latex_cv.api import convert, template_catalog


class LatexCvTest(unittest.TestCase):
    def test_all_starters_validate_and_render(self):
        catalog = template_catalog()
        self.assertEqual(len(catalog["templates"]), 6)
        for template in catalog["templates"]:
            with self.subTest(template=template["id"]):
                starter = convert({"action": "template", "template_id": template["id"], "accent_color": "#0F766E"})
                self.assertTrue(starter["valid"], starter["diagnostics"])
                result = convert({"action": "generate", "tex": starter["tex"]})
                pdf = PdfReader(BytesIO(b64decode(result["pdf_base64"])))
                self.assertEqual(len(pdf.pages), result["page_count"])
                self.assertIn("Alex Mercer", pdf.pages[0].extract_text())
                self.assertIn("Alex Mercer", result["preview_html"])
                self.assertEqual(result["parsed_cv"]["accent_color"], "0F766E")

    def test_json_preserves_full_profile_details_for_import(self):
        details = {
            "name": "Rémi Example",
            "one_page": True,
            "experience": [{"role": "Engineer", "start": "2020-01", "end": "2023-06", "bullets": ["One", "Two", "Three", "Four"]}],
        }
        result = convert({"action": "from-json", "cv": {"details": details}, "preview_only": True})
        self.assertTrue(result["valid"])
        self.assertNotIn("pdf_base64", result)
        self.assertEqual(result["details"]["experience"][0]["bullets"], details["experience"][0]["bullets"])
        imported = convert({"action": "validate", "tex": result["tex"]})
        self.assertEqual(imported["details"]["name"], details["name"])
        self.assertEqual(imported["details"]["experience"][0]["start"], "2020-01")

    def test_multipage_and_validation_failure(self):
        cv = {
            "name": "Long CV",
            "one_page": False,
            "experience": [
                {"role": f"Engineer {index}", "company": "Example", "bullets": ["Developed a production service."] * 10}
                for index in range(14)
            ],
        }
        result = convert({"action": "from-json", "cv": cv})
        self.assertGreater(result["page_count"], 1)
        pdf = PdfReader(BytesIO(b64decode(result["pdf_base64"])))
        self.assertEqual(len(pdf.pages), result["page_count"])
        invalid = convert({"action": "generate", "tex": result["tex"].replace(r"\end{document}", "")})
        self.assertFalse(invalid["valid"])
        self.assertTrue(any(diag["line"] for diag in invalid["diagnostics"]))
        self.assertNotIn("pdf_base64", invalid)


if __name__ == "__main__":
    unittest.main()
