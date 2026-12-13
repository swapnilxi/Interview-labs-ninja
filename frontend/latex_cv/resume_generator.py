"""LaTeX template helpers ported from Job Automate."""

import re

from . import skills as config
from .profile import Profile

DEFAULT_ORDER = ["summary", "skills", "experience", "projects", "education", "certs"]
LABELS = {"languages": "Languages", "frontend_fullstack": "Full Stack",
          "ai_ml_genai": "AI / ML / GenAI", "data": "Data",
          "cloud_devops": "Cloud / DevOps", "concepts": "Concepts"}

_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
           "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

_UNICODE = {
    "→": " -- ", "↔": " and ", "–": "--", "—": "---",
    "’": "'", "‘": "'", "“": '"', "”": '"',
    "•": "", "·": "-", "₹": "Rs.", "✓": "", "…": "...",
    "≤": "<=", "≥": ">=", "×": "x", "®": "(R)", "™": "(TM)",
}
_SPECIAL = {
    "\\": r"\textbackslash{}", "&": r"\&", "%": r"\%", "$": r"\$",
    "#": r"\#", "_": r"\_", "{": r"\{", "}": r"\}",
    "~": r"\textasciitilde{}", "^": r"\textasciicircum{}",
}
_RL_UNICODE = {"→": " \u2013 ", "↔": " and ", "✓": "", "₹": "Rs.", "…": "...",
               "≤": "<=", "≥": ">=", "×": "x"}


def latex_escape(s: str) -> str:
    if s is None:
        return ""
    s = str(s)
    for k, v in _UNICODE.items():
        s = s.replace(k, v)
    return re.sub(r"[\\&%$#_{}~^]", lambda m: _SPECIAL[m.group(0)], s)


def _xml_escape(s) -> str:
    s = "" if s is None else str(s)
    for k, v in _RL_UNICODE.items():
        s = s.replace(k, v)
    s = s.encode("cp1252", errors="ignore").decode("cp1252")
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _fmt_date(s: str) -> str:
    s = (s or "").strip()
    if s.lower() == "present":
        return "Present"
    m = re.match(r"(\d{2})/(\d{4})", s)
    if m:
        mo = int(m.group(1))
        if 1 <= mo <= 12:
            return f"{_MONTHS[mo-1]} {m.group(2)}"
    return s


def _date_range(start: str, end: str) -> str:
    a, b = _fmt_date(start), _fmt_date(end)
    return f"{a} -- {b}" if a and b else (a or b)


def default_spec() -> dict:
    return {
        "headline": None,
        "summary": None,
        "emphasis_skills": [],
        "bold_skills": True,
        "section_order": list(DEFAULT_ORDER),
        "include": {s: True for s in DEFAULT_ORDER},
        "reorder_bullets": False,
        # one-page layout controls (None = auto based on one_page)
        "one_page": True,
        "base_font": 9.5,
        "margin": None,
        "max_bullets_per_role": None,
        "max_bullets_per_project": None,
        "max_projects": None,
        "accent_color": "1F6FEB",
    }


def _contact_parts(profile: Profile) -> list:
    parts = []
    if profile.email:
        parts.append({"text": profile.email, "url": "mailto:" + profile.email})
    if profile.phone:
        parts.append({"text": profile.phone, "url": None})
    if profile.location:
        parts.append({"text": profile.location, "url": None})
    li = profile.links.get("linkedin")
    if li:
        parts.append({"text": "LinkedIn", "url": li if li.startswith("http") else "https://" + li})
    gh = profile.links.get("github")
    if gh:
        parts.append({"text": "GitHub", "url": gh})
    return parts


def _limits(spec: dict) -> tuple:
    one = spec.get("one_page", True)
    mb_role = spec.get("max_bullets_per_role")
    mb_proj = spec.get("max_bullets_per_project")
    maxp = spec.get("max_projects")
    return (int(mb_role if mb_role is not None else (3 if one else 99)),
            int(mb_proj if mb_proj is not None else (2 if one else 99)),
            int(maxp if maxp is not None else (3 if one else 99)))


def build_content(profile: Profile, spec: dict) -> dict:
    emphasis = set(spec.get("emphasis_skills", []))
    mb_role, mb_proj, maxp = _limits(spec)

    def sel(bullets, limit):
        return list(bullets)[:limit]

    sections = []
    include = spec.get("include", {})
    for name in spec.get("section_order", DEFAULT_ORDER):
        if not include.get(name, True):
            continue
        if name == "summary":
            text = spec.get("summary") or ""
            sections.append({"type": "summary", "title": "Summary", "text": text})
        elif name == "skills":
            grouped = config.group_skills(profile.skills)
            og = sorted(grouped.items(),
                        key=lambda kv: sum(1 for s in kv[1] if s in emphasis), reverse=True)
            groups = []
            for cat, skills in og:
                if not skills:
                    continue
                skills = sorted(skills, key=lambda s: (s not in emphasis, s))
                groups.append({"label": LABELS.get(cat, cat), "skills": skills})
            sections.append({"type": "skills", "title": "Technical Skills", "groups": groups})
        elif name == "experience":
            items = [{"role": e.role, "dates": _date_range(e.start, e.end),
                      "company": e.company, "location": e.location,
                      "bullets": sel(e.bullets, mb_role)} for e in profile.experience]
            sections.append({"type": "experience", "title": "Experience", "items": items})
        elif name == "projects":
            projects = list(profile.projects)
            if emphasis:
                projects = sorted(projects, key=lambda p: len(set(p.skills) & emphasis), reverse=True)
            items = [{"name": p.name, "bullets": sel(p.bullets, mb_proj)}
                     for p in projects[:maxp]]
            sections.append({"type": "projects", "title": "Projects", "items": items})
        elif name == "education":
            items = [{"degree": ed.degree, "institution": ed.institution,
                      "score": ed.score, "dates": ed.dates} for ed in profile.education]
            sections.append({"type": "education", "title": "Education", "items": items})
        elif name == "certs":
            sections.append({"type": "certs", "title": "Certifications",
                             "items": list(profile.certifications)})
    return {
        "name": profile.name,
        "title": spec.get("headline") or profile.title,
        "contact": _contact_parts(profile),
        "sections": sections,
        "emphasis": emphasis,
        "bold": spec.get("bold_skills", True),
        "accent": str(spec.get("accent_color", "1F6FEB")),
    }


# ---------------------------------------------------------------------------
# LaTeX renderer
# ---------------------------------------------------------------------------
def _tex_contact(model) -> str:
    out = []
    for p in model["contact"]:
        url = p["url"]
        if url and re.fullmatch(r"(?:https?://|mailto:)[^\s{}\\%]+", url, re.IGNORECASE):
            out.append(f"\\href{{{url}}}{{{latex_escape(p['text'])}}}")
        else:
            out.append(latex_escape(p["text"]))
    return " ~|~ ".join(out)


def _tex_section(sec, model) -> str:
    t = sec["type"]
    emphasis, bold = model["emphasis"], model["bold"]
    head = "\\section{%s}" % sec["title"]
    if t == "summary":
        return head + "\n" + latex_escape(sec["text"])
    if t == "skills":
        lines = [head]
        for g in sec["groups"]:
            rendered = []
            for s in g["skills"]:
                e = latex_escape(s)
                rendered.append(f"\\textbf{{{e}}}" if (bold and s in emphasis) else e)
            lines.append(f"\\textbf{{{latex_escape(g['label'])}:}} " + ", ".join(rendered) + "\\\\")
        return "\n".join(lines)
    if t == "experience":
        lines = [head]
        for it in sec["items"]:
            lines.append("\\resumeSubheading{%s}{%s}{%s}{%s}" % (
                latex_escape(it["role"]), latex_escape(it["dates"]),
                latex_escape(it["company"]), latex_escape(it["location"])))
            if it["bullets"]:
                lines.append("\\begin{itemize}")
                lines += ["\\item " + latex_escape(b) for b in it["bullets"]]
                lines.append("\\end{itemize}")
            lines.append("\\vspace{2pt}")
        return "\n".join(lines)
    if t == "projects":
        lines = [head]
        for it in sec["items"]:
            lines.append("\\textbf{%s}" % latex_escape(it["name"]))
            if it["bullets"]:
                lines.append("\\begin{itemize}")
                lines += ["\\item " + latex_escape(b) for b in it["bullets"]]
                lines.append("\\end{itemize}")
            lines.append("\\vspace{2pt}")
        return "\n".join(lines)
    if t == "education":
        lines = [head]
        for it in sec["items"]:
            left = latex_escape(it["degree"])
            if it["institution"]:
                left += " --- " + latex_escape(it["institution"])
            right = latex_escape(it["dates"])
            if it["score"]:
                right = (right + " ~|~ " if right else "") + latex_escape(it["score"])
            lines.append(f"{left}\\hfill {right}\\\\")
        return "\n".join(lines)
    if t == "certs":
        return head + "\n" + "\n".join(latex_escape(c) + "\\\\" for c in sec["items"])
    return head
