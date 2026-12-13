"""Stateless CV conversion shared by FastAPI and the hosted web app."""

from base64 import b64encode
from dataclasses import asdict
from io import BytesIO
from pathlib import Path
import re

from . import converter

MAX_BODY_BYTES = 2_000_000


def template_catalog() -> dict:
    return {"templates": converter.list_templates(), "sample": converter.sample_cv_json()}


def _analyze(tex: str) -> tuple[dict, converter.ParsedCV]:
    if not isinstance(tex, str):
        raise ValueError("Provide LaTeX source as text.")
    diagnostics = converter.validate_latex(tex)
    valid = not converter.has_blocking_errors(diagnostics)
    parsed = converter.parse_latex_cv(tex) if valid else converter.ParsedCV()
    return {
        "valid": valid,
        "diagnostics": [diagnostic.to_dict() for diagnostic in diagnostics],
        "parsed_cv": parsed.to_dict(),
        "details": converter.parsed_cv_to_details(parsed),
    }, parsed


def _starter(payload: dict) -> str:
    sample = converter.sample_cv_json()
    sample["template_id"] = payload.get("template_id", sample["template_id"])
    sample["accent_color"] = payload.get("accent_color", sample["accent_color"])
    # Keep the chosen template's section order and page layout.
    for key in ("base_font", "margin", "section_order", "one_page"):
        sample["details"].pop(key, None)
    return converter.details_to_latex(sample)


def convert(payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ValueError("Provide a JSON object.")
    action = payload.get("action")
    if action == "template":
        tex = _starter(payload)
    elif action in ("validate", "generate"):
        tex = payload.get("tex", "")
    elif action == "from-json":
        details = payload.get("cv")
        if not isinstance(details, dict):
            raise ValueError("Provide CV details as a JSON object.")
        tex = converter.details_to_latex(details)
    else:
        raise ValueError("Choose a CV conversion action.")

    result, parsed = _analyze(tex)
    if action in ("template", "validate"):
        return {**result, "tex": tex}
    if action == "from-json" and payload.get("preview_only") is True and result["valid"]:
        _, source = converter._unwrap_details_payload(details)
        result["details"].update(asdict(converter.details_to_profile(details)))
        result["details"].update(
            summary=str(source.get("summary") or "").strip(),
            one_page=bool(source.get("one_page", False)),
            custom_sections=[
                {"title": str(section.get("title") or "").strip(),
                 "paragraphs": converter._clean_str_list(section.get("paragraphs")),
                 "bullets": converter._clean_str_list(section.get("bullets"))}
                for section in source.get("custom_sections") or [] if isinstance(section, dict)
            ],
        )
        return {**result, "tex": tex}
    if not result["valid"]:
        return result
    if not parsed.name and not parsed.sections:
        raise ValueError("The LaTeX document contains no recognizable CV content.")

    # Render the parsed document in memory. Uploaded LaTeX is never executed.
    pdf = BytesIO()
    page_count = converter.render_cv_pdf(parsed, pdf)
    source_name = details.get("name_stem") if action == "from-json" else None
    raw_stem = payload.get("name") or source_name or f"{parsed.name}-cv"
    stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", Path(str(raw_stem)).name).strip("-_")[:100] or "cv"
    return {
        **result,
        "stem": stem,
        "tex": tex,
        "page_count": page_count,
        "pdf_base64": b64encode(pdf.getvalue()).decode("ascii"),
        "preview_html": converter.render_cv_html(parsed),
    }
