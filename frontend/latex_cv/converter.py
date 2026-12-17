"""LaTeX CV validation, parsing and rendering, ported from Job Automate."""

from __future__ import annotations

import html as _html
import re
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Any, Optional

from . import skills as skill_catalog, resume_generator as rg
from .profile import Education, Experience, Profile, Project

CV_TEMPLATES_DIR = Path(__file__).resolve().parent / "templates"
MAX_TEX_CHARS = 500_000

TEMPLATE_CATALOG: list[dict[str, Any]] = [
    {
        "id": "classic",
        "name": "Classic ATS",
        "description": "Clean single-column ATS layout with crisp accent rules.",
        "tags": ["ATS", "Single-Column", "A4"],
    },
    {
        "id": "jakes",
        "name": "Jake's Engineering",
        "description": "Centered small-caps header with \\resumeSubheading & \\resumeProjectHeading.",
        "tags": ["Software", "1-Page", "Letter"],
    },
    {
        "id": "faangpath",
        "name": "FAANGPath SWE",
        "description": "FAANGPath-style centered header, uppercase section rules, and crisp bullet hierarchy.",
        "tags": ["FAANG", "Software", "1-Page", "Letter"],
    },
    {
        "id": "minimal-onepage",
        "name": "Minimal 1-Page",
        "description": "Ultra-compact 1-page layout with tight 0.4in margins for dense engineering profiles.",
        "tags": ["Compact", "1-Page", "Letter"],
    },
    {
        "id": "executive",
        "name": "Executive Impact",
        "description": "Summary-led senior layout with bold section dividers.",
        "tags": ["Senior", "Leadership", "A4"],
    },
    {
        "id": "academic",
        "name": "Academic & Research",
        "description": "Education-first CV layout suited for publications and research.",
        "tags": ["Research", "Multi-Page", "A4"],
    },
]

_DANGEROUS_PATTERNS: list[tuple[re.Pattern[str], str, str]] = [
    (re.compile(r"\\write\s*18\b"), r"\write18 shell execution is blocked.",
     "Remove \\write18 commands before compiling."),
    (re.compile(r"\\immediate\s*\\write\b"), r"\immediate\write file output is blocked.",
     "Remove raw TeX file write primitives."),
    (re.compile(r"\\open(in|out)\b"), r"Raw TeX stream I/O (\openin/\openout) is blocked.",
     "Remove \\openin and \\openout commands."),
    (re.compile(r"\\usepackage(?:\[[^\]]*\])?\{(?:bashful|pythontex|shellesc|minted)\}"),
     "Shell-escape LaTeX packages are blocked.",
     "Remove shell-executing packages (bashful, pythontex, shellesc, minted)."),
    (re.compile(r"\\(?:input|include)\s*\{[^}]*(?:/|\\|\.\.)[^}]*\}"),
     "Path traversal or absolute paths in \\input/\\include are blocked.",
     "Keep all content inline or reference relative filenames without paths."),
]

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"\+?\d[\d\s\-()]{7,}\d")
_SAFE_URL_RE = re.compile(r"""^(?:https?://|mailto:)[^\s{}\\%<>"']+$""", re.IGNORECASE)
_ENV_IGNORE_BALANCE = {"verbatim", "lstlisting", "minted"}

_LATEX_REPLACEMENTS: list[tuple[str, str]] = [
    (r"\textbackslash{}", "\\"),
    (r"\textbackslash", "\\"),
    (r"\textasciitilde{}", "~"),
    (r"\textasciitilde", "~"),
    (r"\textasciicircum{}", "^"),
    (r"\textasciicircum", "^"),
    (r"\&", "&"),
    (r"\%", "%"),
    (r"\$", "$"),
    (r"\#", "#"),
    (r"\_", "_"),
    (r"\{", "{"),
    (r"\}", "}"),
    ("---", "—"),
    ("--", "–"),
    ("``", '"'),
    ("''", '"'),
    ("~", " "),
]

_STRIP_ZERO_ARG_MACROS = re.compile(
    r"\\(?:Huge|LARGE|Large|large|normalsize|small|footnotesize|scriptsize|tiny|"
    r"bfseries|mdseries|itshape|upshape|scshape|slshape|rmfamily|sffamily|ttfamily|"
    r"raggedright|raggedleft|centering|noindent|par|hfill|vfill|newline|linebreak|"
    r"newpage|clearpage|pagebreak|smallskip|medskip|bigskip|itemsep|topsep|parsep|"
    r"resumeSubHeadingListStart|resumeSubHeadingListEnd|resumeItemListStart|resumeItemListEnd)\b"
)


@dataclass
class LatexDiagnostic:
    level: str
    message: str
    line: Optional[int] = None
    hint: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class ParsedCV:
    name: str = ""
    title: str = ""
    contact: list[dict[str, Optional[str]]] = field(default_factory=list)
    email: str = ""
    phone: str = ""
    location: str = ""
    links: dict[str, str] = field(default_factory=dict)
    accent_color: str = "1F6FEB"
    base_font: float = 10.0
    margin: float = 0.5
    page_size: str = "a4"
    sections: list[dict[str, Any]] = field(default_factory=list)
    skills: list[str] = field(default_factory=list)
    stats: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _strip_comments(tex: str) -> str:
    """Strip unescaped % comments line by line while preserving line count."""
    out_lines: list[str] = []
    for line in tex.splitlines():
        i = 0
        cut = len(line)
        while i < len(line):
            ch = line[i]
            if ch == "\\":
                i += 2
                continue
            if ch == "%":
                cut = i
                break
            i += 1
        out_lines.append(line[:cut])
    return "\n".join(out_lines)


def _read_braced(text: str, pos: int) -> tuple[str, int]:
    """Read a balanced {...} group starting at pos; returns (inner, next_pos)."""
    n = len(text)
    while pos < n and text[pos].isspace():
        pos += 1
    if pos >= n or text[pos] != "{":
        return "", pos
    depth = 0
    start = pos + 1
    i = pos
    while i < n:
        ch = text[i]
        if ch == "\\" and i + 1 < n:
            i += 2
            continue
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return text[start:i], i + 1
        i += 1
    return text[start:], n


def _read_optional(text: str, pos: int) -> tuple[str, int]:
    """Read an optional [...] argument if present at pos."""
    n = len(text)
    i = pos
    while i < n and text[i].isspace():
        i += 1
    if i >= n or text[i] != "[":
        return "", pos
    depth = 0
    start = i + 1
    while i < n:
        ch = text[i]
        if ch == "\\" and i + 1 < n:
            i += 2
            continue
        if ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                return text[start:i], i + 1
        i += 1
    return "", pos


def _read_args(text: str, pos: int, count: int) -> tuple[list[str], int]:
    """Read `count` consecutive braced arguments starting at pos."""
    args: list[str] = []
    cur = pos
    for _ in range(count):
        val, nxt = _read_braced(text, cur)
        if nxt == cur:
            break
        args.append(val)
        cur = nxt
    return args, cur


def _unwrap_macro_calls(s: str, macro: str, keep_arg_idx: int = 0, total_args: int = 1) -> str:
    """Replace `\\macro{a}{b}...` occurrences with the selected argument."""
    pattern = re.compile(r"\\" + re.escape(macro) + r"(?![A-Za-z])")
    out: list[str] = []
    pos = 0
    while True:
        m = pattern.search(s, pos)
        if not m:
            out.append(s[pos:])
            break
        out.append(s[pos:m.start()])
        after = m.end()
        _, after = _read_optional(s, after)
        args, nxt = _read_args(s, after, total_args)
        if len(args) == total_args:
            out.append(args[keep_arg_idx])
            pos = nxt
        else:
            out.append(s[m.start():m.end()])
            pos = m.end()
    return "".join(out)


def _strip_macro_calls(s: str, macro: str, total_args: int = 1) -> str:
    """Remove `\\macro{...}` calls completely."""
    pattern = re.compile(r"\\" + re.escape(macro) + r"(?![A-Za-z])")
    out: list[str] = []
    pos = 0
    while True:
        m = pattern.search(s, pos)
        if not m:
            out.append(s[pos:])
            break
        out.append(s[pos:m.start()])
        after = m.end()
        _, after = _read_optional(s, after)
        args, nxt = _read_args(s, after, total_args)
        pos = nxt if len(args) == total_args else m.end()
    return "".join(out)


def _replace_brace_escape_tokens(s: str) -> str:
    """Protect escaped braces before stripping grouping braces."""
    return s.replace(r"\{", "\x00LBRACE\x00").replace(r"\}", "\x00RBRACE\x00")


def _restore_brace_escape_tokens(s: str) -> str:
    return s.replace("\x00LBRACE\x00", "{").replace("\x00RBRACE\x00", "}")


def latex_inline_to_text(s: str) -> str:
    """Convert inline LaTeX markup to clean plain text."""
    if not s:
        return ""
    out = s
    for cmd in ("vspace", "hspace", "setlength", "addtolength", "rule", "phantom"):
        if cmd == "rule":
            out = _strip_macro_calls(out, cmd, 2)
        elif cmd in ("setlength", "addtolength"):
            out = _strip_macro_calls(out, cmd, 2)
        else:
            out = _strip_macro_calls(out, cmd, 1)
    # Remove \color{name} prefix form and keep inner text for \textcolor{c}{text}
    out = _unwrap_macro_calls(out, "textcolor", keep_arg_idx=1, total_args=2)
    out = _strip_macro_calls(out, "color", 1)
    out = _unwrap_macro_calls(out, "href", keep_arg_idx=1, total_args=2)
    out = _unwrap_macro_calls(out, "url", keep_arg_idx=0, total_args=1)
    for m in ("textbf", "textit", "emph", "underline", "texttt", "textsc", "textsf",
              "textrm", "mbox", "centerline", "small", "large"):
        out = _unwrap_macro_calls(out, m, keep_arg_idx=0, total_args=1)

    out = _STRIP_ZERO_ARG_MACROS.sub(" ", out)
    out = _replace_brace_escape_tokens(out)
    out = out.replace(r"\\", " ").replace(r"\newline", " ")
    for src, dst in _LATEX_REPLACEMENTS:
        out = out.replace(src, dst)
    # Remove any remaining bare grouping braces
    out = out.replace("{", "").replace("}", "")
    out = _restore_brace_escape_tokens(out)
    # Drop stray unknown zero-arg commands like \clearpage
    out = re.sub(r"\\[A-Za-z]+\*?", " ", out)
    out = re.sub(r"\s+", " ", out).strip()
    return out


def latex_inline_to_spans(s: str) -> list[dict[str, Any]]:
    """Parse inline LaTeX into rich formatting spans (bold, italic, link)."""
    if not s:
        return []
    spans: list[dict[str, Any]] = []

    def emit(txt: str, bold: bool = False, italic: bool = False, url: Optional[str] = None) -> None:
        clean = latex_inline_to_text(txt)
        if not clean:
            return
        if spans and spans[-1]["bold"] == bold and spans[-1]["italic"] == italic and spans[-1]["url"] == url:
            spans[-1]["text"] += clean
        else:
            spans.append({"text": clean, "bold": bold, "italic": italic, "url": url})

    def walk(chunk: str, bold: bool = False, italic: bool = False, url: Optional[str] = None) -> None:
        i = 0
        n = len(chunk)
        buf: list[str] = []

        def flush() -> None:
            if buf:
                emit("".join(buf), bold=bold, italic=italic, url=url)
                buf.clear()

        while i < n:
            if chunk[i] == "\\":
                m = re.match(r"\\([A-Za-z]+)", chunk[i:])
                if m:
                    cmd = m.group(1)
                    after = i + m.end()
                    if cmd in ("textbf", "bfseries"):
                        arg, nxt = _read_braced(chunk, after)
                        if nxt > after:
                            flush()
                            walk(arg, bold=True, italic=italic, url=url)
                            i = nxt
                            continue
                    elif cmd in ("textit", "emph", "itshape"):
                        arg, nxt = _read_braced(chunk, after)
                        if nxt > after:
                            flush()
                            walk(arg, bold=bold, italic=True, url=url)
                            i = nxt
                            continue
                    elif cmd == "href":
                        args, nxt = _read_args(chunk, after, 2)
                        if len(args) == 2:
                            flush()
                            target = args[0].strip()
                            safe = target if _SAFE_URL_RE.match(target) else None
                            walk(args[1], bold=bold, italic=italic, url=safe)
                            i = nxt
                            continue
                    elif cmd == "url":
                        arg, nxt = _read_braced(chunk, after)
                        if nxt > after:
                            flush()
                            target = arg.strip()
                            safe = target if _SAFE_URL_RE.match(target) else None
                            emit(target, bold=bold, italic=italic, url=safe)
                            i = nxt
                            continue
                    elif cmd in ("textcolor",):
                        args, nxt = _read_args(chunk, after, 2)
                        if len(args) == 2:
                            flush()
                            walk(args[1], bold=bold, italic=italic, url=url)
                            i = nxt
                            continue
                    elif cmd in ("color", "vspace", "hspace", "rule"):
                        arg_count = 2 if cmd == "rule" else 1
                        args, nxt = _read_args(chunk, after, arg_count)
                        if len(args) == arg_count:
                            i = nxt
                            continue
                # Escaped char or other command
                if i + 1 < n and not chunk[i + 1].isalpha():
                    buf.append(chunk[i:i + 2])
                    i += 2
                    continue
            buf.append(chunk[i])
            i += 1
        flush()

    walk(s)
    return spans


# ---------------------------------------------------------------------------
# Validator & Security Checks
# ---------------------------------------------------------------------------
def validate_latex(tex: str) -> list[LatexDiagnostic]:
    """Validate LaTeX CV source for safety and structural correctness."""
    diagnostics: list[LatexDiagnostic] = []
    if not tex or not tex.strip():
        diagnostics.append(LatexDiagnostic(
            level="error",
            line=1,
            message="LaTeX source is empty.",
            hint="Paste a LaTeX CV or load one of the starter templates.",
        ))
        return diagnostics

    if len(tex) > MAX_TEX_CHARS:
        diagnostics.append(LatexDiagnostic(
            level="error",
            line=1,
            message=f"LaTeX source exceeds maximum size ({MAX_TEX_CHARS:,} characters).",
            hint="Reduce embedded content size.",
        ))
        return diagnostics

    # Security checks against raw lines
    lines = tex.splitlines()
    for lineno, line in enumerate(lines, start=1):
        code_part = _strip_comments(line)
        for pat, msg, hint in _DANGEROUS_PATTERNS:
            if pat.search(code_part):
                diagnostics.append(LatexDiagnostic(
                    level="error", line=lineno, message=msg, hint=hint
                ))

    stripped = _strip_comments(tex)
    if r"\documentclass" not in stripped:
        diagnostics.append(LatexDiagnostic(
            level="warning",
            line=1,
            message=r"Missing \documentclass declaration.",
            hint=r"Add \documentclass[10pt,a4paper]{article} at the top for native TeX compilation.",
        ))

    has_begin_doc = r"\begin{document}" in stripped
    has_end_doc = r"\end{document}" in stripped
    if not has_begin_doc:
        diagnostics.append(LatexDiagnostic(
            level="warning",
            line=1,
            message=r"Missing \begin{document}.",
            hint=r"Wrap the CV body in \begin{document} ... \end{document}.",
        ))
    if has_begin_doc and not has_end_doc:
        diagnostics.append(LatexDiagnostic(
            level="error",
            line=len(lines),
            message=r"Missing closing \end{document}.",
            hint=r"Add \end{document} at the end of the file.",
        ))

    # Balanced braces check (ignoring escaped \{ \} and comments)
    brace_stack: list[int] = []
    for lineno, raw_line in enumerate(stripped.splitlines(), start=1):
        i = 0
        while i < len(raw_line):
            ch = raw_line[i]
            if ch == "\\":
                i += 2
                continue
            if ch == "{":
                brace_stack.append(lineno)
            elif ch == "}":
                if not brace_stack:
                    diagnostics.append(LatexDiagnostic(
                        level="error",
                        line=lineno,
                        message="Unmatched closing brace '}'.",
                        hint="Check for an extra '}' or an unescaped literal brace (use \\}).",
                    ))
                    break
                brace_stack.pop()
            i += 1
    if brace_stack:
        diagnostics.append(LatexDiagnostic(
            level="error",
            line=brace_stack[-1],
            message=f"Unclosed opening brace '{{' (opened on line {brace_stack[-1]}).",
            hint="Add the missing closing '}' or escape literal braces with '\\{'.",
        ))

    # Environment balance check
    env_stack: list[tuple[str, int]] = []
    env_re = re.compile(r"\\(begin|end)\{([A-Za-z0-9_*]+)\}")
    for lineno, raw_line in enumerate(stripped.splitlines(), start=1):
        for m in env_re.finditer(raw_line):
            kind, name = m.group(1), m.group(2)
            if name in _ENV_IGNORE_BALANCE:
                continue
            if kind == "begin":
                env_stack.append((name, lineno))
            else:
                if not env_stack:
                    diagnostics.append(LatexDiagnostic(
                        level="error",
                        line=lineno,
                        message=f"Unexpected \\end{{{name}}} with no matching \\begin{{{name}}}.",
                    ))
                elif env_stack[-1][0] != name:
                    open_name, open_line = env_stack[-1]
                    diagnostics.append(LatexDiagnostic(
                        level="error",
                        line=lineno,
                        message=f"Mismatched environment: expected \\end{{{open_name}}} (opened line {open_line}), got \\end{{{name}}}.",
                    ))
                    env_stack.pop()
                else:
                    env_stack.pop()
    for open_name, open_line in env_stack:
        diagnostics.append(LatexDiagnostic(
            level="error",
            line=open_line,
            message=f"Unclosed environment \\begin{{{open_name}}} (opened on line {open_line}).",
            hint=f"Add \\end{{{open_name}}}.",
        ))

    # Check HTML accent color if specified
    for lineno, raw_line in enumerate(stripped.splitlines(), start=1):
        cm = re.search(r"\\definecolor\{[^}]+\}\{HTML\}\{([^}]*)\}", raw_line)
        if cm and not re.fullmatch(r"[0-9A-Fa-f]{6}", cm.group(1).strip()):
            diagnostics.append(LatexDiagnostic(
                level="error",
                line=lineno,
                message=f"Invalid HTML hex color '{cm.group(1)}'.",
                hint="Use a 6-digit hex color such as 1F6FEB.",
            ))

    return diagnostics


def has_blocking_errors(diagnostics: list[LatexDiagnostic]) -> bool:
    return any(d.level == "error" for d in diagnostics)


# ---------------------------------------------------------------------------
# Preamble & Header Parser
# ---------------------------------------------------------------------------
def _parse_preamble(preamble: str) -> dict[str, Any]:
    meta: dict[str, Any] = {
        "accent_color": "1F6FEB",
        "base_font": 10.0,
        "margin": 0.5,
        "page_size": "a4",
        "name_macro": "",
        "title_macro": "",
    }
    dc = re.search(r"\\documentclass(?:\[([^\]]*)\])?\{", preamble)
    if dc and dc.group(1):
        opts = dc.group(1)
        pt = re.search(r"(\d+(?:\.\d+)?)\s*pt", opts)
        if pt:
            meta["base_font"] = max(7.5, min(14.0, float(pt.group(1))))
        if "letterpaper" in opts.lower():
            meta["page_size"] = "letter"
        elif "a4paper" in opts.lower():
            meta["page_size"] = "a4"

    gm = re.search(r"\\usepackage\[([^\]]*)\]\{geometry\}", preamble)
    if gm:
        mg = re.search(r"(?:margin|left)\s*=\s*(\d+(?:\.\d+)?)\s*(in|cm|mm|pt)?", gm.group(1))
        if mg:
            val = float(mg.group(1))
            unit = (mg.group(2) or "in").lower()
            if unit == "cm":
                val /= 2.54
            elif unit == "mm":
                val /= 25.4
            elif unit == "pt":
                val /= 72.0
            meta["margin"] = round(max(0.25, min(1.5, val)), 2)

    accent = re.search(r"\\definecolor\{accent\}\{HTML\}\{([0-9A-Fa-f]{6})\}", preamble)
    if not accent:
        accent = re.search(r"\\definecolor\{[^}]+\}\{HTML\}\{([0-9A-Fa-f]{6})\}", preamble)
    if accent:
        meta["accent_color"] = accent.group(1).upper()

    nm = re.search(r"\\name(?![A-Za-z])", preamble)
    if nm:
        args, _ = _read_args(preamble, nm.end(), 2)
        if args:
            meta["name_macro"] = " ".join(latex_inline_to_text(a) for a in args if a.strip()).strip()
    tm = re.search(r"\\title(?![A-Za-z])", preamble)
    if tm:
        args, _ = _read_args(preamble, tm.end(), 1)
        if args:
            meta["title_macro"] = latex_inline_to_text(args[0])
    return meta


def _extract_links_and_contact(header: str) -> tuple[list[dict[str, Optional[str]]], str, str, str, dict[str, str]]:
    contact: list[dict[str, Optional[str]]] = []
    links: dict[str, str] = {}
    email = ""
    phone = ""
    location = ""

    # Pull explicit \href{url}{label} and \url{url}
    seen_texts: set[str] = set()
    href_re = re.compile(r"\\href(?![A-Za-z])")
    pos = 0
    while True:
        m = href_re.search(header, pos)
        if not m:
            break
        args, nxt = _read_args(header, m.end(), 2)
        if len(args) == 2:
            raw_url = args[0].strip()
            label = latex_inline_to_text(args[1]) or raw_url
            safe_url = raw_url if _SAFE_URL_RE.match(raw_url) else None
            if raw_url.lower().startswith("mailto:") and not email:
                email = raw_url[7:].strip()
            elif _EMAIL_RE.search(label) and not email:
                email = _EMAIL_RE.search(label).group(0)
            if "linkedin.com" in raw_url.lower():
                links["linkedin"] = raw_url
            elif "github.com" in raw_url.lower():
                links["github"] = raw_url
            elif "leetcode.com" in raw_url.lower():
                links["leetcode"] = raw_url
            elif safe_url and not raw_url.lower().startswith("mailto:"):
                links.setdefault("website", raw_url)
            if label and label not in seen_texts:
                contact.append({"text": label, "url": safe_url})
                seen_texts.add(label)
            pos = nxt
        else:
            pos = m.end()

    url_re = re.compile(r"\\url(?![A-Za-z])")
    pos = 0
    while True:
        m = url_re.search(header, pos)
        if not m:
            break
        args, nxt = _read_args(header, m.end(), 1)
        if args:
            raw_url = args[0].strip()
            safe_url = raw_url if _SAFE_URL_RE.match(raw_url) else None
            if "linkedin.com" in raw_url.lower():
                links["linkedin"] = raw_url
            elif "github.com" in raw_url.lower():
                links["github"] = raw_url
            if raw_url and raw_url not in seen_texts:
                contact.append({"text": raw_url, "url": safe_url})
                seen_texts.add(raw_url)
            pos = nxt
        else:
            pos = m.end()

    plain_header = latex_inline_to_text(header)
    if not email:
        em = _EMAIL_RE.search(plain_header)
        if em:
            email = em.group(0)
            if email not in seen_texts:
                contact.insert(0, {"text": email, "url": f"mailto:{email}"})
                seen_texts.add(email)
    ph = _PHONE_RE.search(plain_header)
    if ph:
        phone = ph.group(0).strip()
        if phone not in seen_texts:
            contact.append({"text": phone, "url": None})
            seen_texts.add(phone)

    # Detect location from contact line split by | / ~|~ / \cdot / \textbar
    contact_lines = []
    for raw_line in header.splitlines():
        if any(tok in raw_line for tok in ("|", r"\textbar", r"\cdot", "@", r"\href", r"\phone")) or _PHONE_RE.search(raw_line):
            contact_lines.append(raw_line)
    for cl in contact_lines:
        clean_cl = re.sub(r"\\(?:textbar|cdot|bullet|diamond|sep)\b", "|", cl)
        for seg in re.split(r"\s*\|\s*", clean_cl):
            txt = latex_inline_to_text(seg)
            if not txt or txt in seen_texts:
                continue
            if _EMAIL_RE.search(txt) or _PHONE_RE.search(txt) or "http" in txt.lower():
                continue
            if txt.lower() in ("linkedin", "github", "leetcode", "portfolio", "website"):
                continue
            if re.search(r"[A-Za-z]{2,}", txt) and len(txt) <= 60:
                if not location:
                    location = txt
                contact.append({"text": txt, "url": None})
                seen_texts.add(txt)

    return contact, email, phone, location, links


def _split_tex_lines(text: str) -> list[str]:
    """Split LaTeX block on line breaks (\\\\[opt] or newline)."""
    return [ln.strip() for ln in re.split(r"\\\\(?:\s*\[[^\]]*\])?|\n", text) if ln.strip()]


def _split_top_level_entries(body: str) -> list[str]:
    """Split a section body into entry blocks on top-level \\subsection or \\textbf lines."""
    blocks: list[str] = []
    cur: list[str] = []
    in_itemize = 0
    for line in body.splitlines():
        s = line.strip()
        if re.search(r"\\begin\{(?:itemize|enumerate)\}", s):
            in_itemize += 1
        if in_itemize == 0 and cur and re.match(r"^(?:\\subsection\*?\{|\\textbf\{)", s):
            blocks.append("\n".join(cur))
            cur = [line]
        else:
            cur.append(line)
        if re.search(r"\\end\{(?:itemize|enumerate)\}", s):
            in_itemize = max(0, in_itemize - 1)
    if cur:
        blocks.append("\n".join(cur))
    return blocks


def _parse_header(header: str, meta: dict[str, Any]) -> dict[str, Any]:
    name = meta.get("name_macro", "")
    title = meta.get("title_macro", "")

    raw_chunks = _split_tex_lines(header)
    candidate_lines: list[tuple[str, str]] = []
    for c in raw_chunks:
        if re.fullmatch(r"\\(?:begin|end)\{center\}|\\vspace\{[^}]*\}|\\rule\{[^}]*\}\{[^}]*\}|\\color\{[^}]*\}", c):
            continue
        txt = latex_inline_to_text(c)
        if txt:
            candidate_lines.append((c, txt))

    if not name:
        for raw, txt in candidate_lines:
            if any(sz in raw for sz in (r"\Huge", r"\LARGE", r"\Large")) or not (
                _EMAIL_RE.search(txt) or _PHONE_RE.search(txt) or "|" in raw or r"\href" in raw
            ):
                # Avoid picking pure rule/empty
                if re.search(r"[A-Za-z]", txt):
                    name = txt
                    break

    if not title:
        passed_name = False
        for raw, txt in candidate_lines:
            if not passed_name:
                if txt == name:
                    passed_name = True
                continue
            if _EMAIL_RE.search(txt) or _PHONE_RE.search(txt) or "|" in raw or r"\href" in raw or r"\url" in raw:
                break
            if re.search(r"[A-Za-z]", txt):
                title = txt
                break

    contact, email, phone, location, links = _extract_links_and_contact(header)
    return {
        "name": name or "Candidate Name",
        "title": title,
        "contact": contact,
        "email": email,
        "phone": phone,
        "location": location,
        "links": links,
    }


# ---------------------------------------------------------------------------
# Section Parsers
# ---------------------------------------------------------------------------
def _classify_section(title: str) -> str:
    low = title.lower()
    if any(k in low for k in ("summary", "profile", "objective", "about")):
        return "summary"
    if any(k in low for k in ("skill", "competenc", "technolog", "tech stack", "tools")):
        return "skills"
    if any(k in low for k in ("experience", "employment", "work history", "career", "internship")):
        return "experience"
    if any(k in low for k in ("project", "open source", "open-source")):
        return "projects"
    if any(k in low for k in ("education", "academic", "qualification", "degree")):
        return "education"
    if any(k in low for k in ("certif", "license", "award", "honor", "achievement")):
        return "certs"
    return "custom"


def _extract_bullets_from_block(block: str) -> tuple[list[str], str]:
    """Extract itemize / \\resumeItem bullets and return (bullets, remainder)."""
    bullets: list[str] = []
    # 1. Extract \begin{itemize}...\end{itemize} blocks
    item_blocks: list[str] = []
    rem = block
    for m in re.finditer(r"\\begin\{itemize\}(?:\[[^\]]*\])?(.*?)\\end\{itemize\}", block, re.DOTALL):
        item_blocks.append(m.group(1))
    if item_blocks:
        rem = re.sub(r"\\begin\{itemize\}(?:\[[^\]]*\])?.*?\\end\{itemize\}", "\n", block, flags=re.DOTALL)
        for ib in item_blocks:
            # Handle \resumeItem{...} inside itemize or standard \item ...
            ri_re = re.compile(r"\\resumeItem(?![A-Za-z])")
            if ri_re.search(ib):
                pos = 0
                while True:
                    rm = ri_re.search(ib, pos)
                    if not rm:
                        break
                    args, nxt = _read_args(ib, rm.end(), 1)
                    if args:
                        t = latex_inline_to_text(args[0])
                        if t:
                            bullets.append(t)
                        pos = nxt
                    else:
                        pos = rm.end()
            else:
                parts = re.split(r"\\item(?:\[[^\]]*\])?\s+", ib)
                for p in parts[1:]:
                    t = latex_inline_to_text(p)
                    if t:
                        bullets.append(t)

    # 2. Also capture standalone \resumeItem{...} outside itemize
    ri_re = re.compile(r"\\resumeItem(?![A-Za-z])")
    if ri_re.search(rem):
        pos = 0
        new_rem = []
        while True:
            rm = ri_re.search(rem, pos)
            if not rm:
                new_rem.append(rem[pos:])
                break
            new_rem.append(rem[pos:rm.start()])
            args, nxt = _read_args(rem, rm.end(), 1)
            if args:
                t = latex_inline_to_text(args[0])
                if t:
                    bullets.append(t)
                pos = nxt
            else:
                pos = rm.end()
        rem = "".join(new_rem)

    # 3. Capture standalone \item lines (e.g. inside \resumeItemListStart)
    if r"\item" in rem:
        parts = re.split(r"\\item(?:\[[^\]]*\])?\s+", rem)
        rem = parts[0]
        for p in parts[1:]:
            t = latex_inline_to_text(p)
            if t:
                bullets.append(t)

    return bullets, rem


def _split_macro_entries(body: str, macro: str, arg_count: int) -> list[tuple[list[str], str]]:
    """Split a section body at every occurrence of `\\macro{...}...`."""
    pat = re.compile(r"\\" + re.escape(macro) + r"(?![A-Za-z])")
    matches: list[tuple[list[str], int, int]] = []
    pos = 0
    while True:
        m = pat.search(body, pos)
        if not m:
            break
        args, nxt = _read_args(body, m.end(), arg_count)
        if len(args) == arg_count:
            matches.append((args, m.start(), nxt))
            pos = nxt
        else:
            pos = m.end()
    if not matches:
        return []
    entries: list[tuple[list[str], str]] = []
    for idx, (args, _, content_start) in enumerate(matches):
        content_end = matches[idx + 1][1] if idx + 1 < len(matches) else len(body)
        entries.append((args, body[content_start:content_end]))
    return entries


def _parse_summary(body: str) -> dict[str, Any]:
    text = latex_inline_to_text(body)
    spans = latex_inline_to_spans(body)
    return {"type": "summary", "title": "Summary", "text": text, "spans": spans}


def _parse_skills(title: str, body: str) -> dict[str, Any]:
    groups: list[dict[str, Any]] = []
    # Check \cvitem{label}{skills}
    cv_entries = _split_macro_entries(body, "cvitem", 2)
    if cv_entries:
        for args, _ in cv_entries:
            lbl = latex_inline_to_text(args[0]).rstrip(":")
            raw_list = latex_inline_to_text(args[1])
            skills = [s.strip() for s in re.split(r"[,;|]", raw_list) if s.strip()]
            if skills:
                groups.append({"label": lbl or "Skills", "skills": skills})
    else:
        bullets, rem = _extract_bullets_from_block(body)
        lines = bullets if bullets else _split_tex_lines(rem)
        for ln in lines:
            clean = latex_inline_to_text(ln)
            if not clean:
                continue
            if ":" in clean:
                lbl, rest = clean.split(":", 1)
                skills = [s.strip() for s in re.split(r"[,;|]", rest) if s.strip()]
                if skills:
                    groups.append({"label": lbl.strip(), "skills": skills})
            else:
                skills = [s.strip() for s in re.split(r"[,;|]", clean) if s.strip()]
                if skills:
                    groups.append({"label": "Skills", "skills": skills})
    return {"type": "skills", "title": title, "groups": groups}


def _parse_experience(title: str, body: str) -> dict[str, Any]:
    items: list[dict[str, Any]] = []

    # Case 1: \resumeSubheading{role}{dates}{company}{location}
    sub_entries = _split_macro_entries(body, "resumeSubheading", 4)
    if sub_entries:
        for args, chunk in sub_entries:
            bullets, _ = _extract_bullets_from_block(chunk)
            items.append({
                "role": latex_inline_to_text(args[0]),
                "dates": latex_inline_to_text(args[1]),
                "company": latex_inline_to_text(args[2]),
                "location": latex_inline_to_text(args[3]),
                "bullets": bullets,
            })
        return {"type": "experience", "title": title, "items": items}

    # Case 2: \cventry{dates}{role}{company}{location}{grade}{desc}
    cv_entries = _split_macro_entries(body, "cventry", 6)
    if cv_entries:
        for args, chunk in cv_entries:
            bullets, rem = _extract_bullets_from_block(args[5] + "\n" + chunk)
            if not bullets:
                extra = latex_inline_to_text(rem)
                if extra:
                    bullets = [extra]
            items.append({
                "role": latex_inline_to_text(args[1]),
                "dates": latex_inline_to_text(args[0]),
                "company": latex_inline_to_text(args[2]),
                "location": latex_inline_to_text(args[3]),
                "bullets": bullets,
            })
        return {"type": "experience", "title": title, "items": items}

    # Case 3: Generic LaTeX (\subsection{...} or \textbf{Role} \hfill Dates ...)
    blocks = _split_top_level_entries(body)
    for blk in blocks:
        blk = blk.strip()
        if not blk:
            continue
        bullets, rem = _extract_bullets_from_block(blk)
        lines = _split_tex_lines(rem)
        if not lines and not bullets:
            continue
        role, dates, company, location = "", "", "", ""
        if lines:
            first = lines[0]
            if r"\hfill" in first:
                left, right = first.split(r"\hfill", 1)
                role = latex_inline_to_text(left)
                dates = latex_inline_to_text(right)
            else:
                role = latex_inline_to_text(first)
        if len(lines) > 1:
            second = lines[1]
            if r"\hfill" in second:
                left, right = second.split(r"\hfill", 1)
                company = latex_inline_to_text(left)
                location = latex_inline_to_text(right)
            else:
                company = latex_inline_to_text(second)
        if role or bullets:
            items.append({
                "role": role,
                "dates": dates,
                "company": company,
                "location": location,
                "bullets": bullets,
            })
    return {"type": "experience", "title": title, "items": items}


def _parse_projects(title: str, body: str) -> dict[str, Any]:
    items: list[dict[str, Any]] = []

    proj_entries = _split_macro_entries(body, "resumeProjectHeading", 2)
    if proj_entries:
        for args, chunk in proj_entries:
            bullets, _ = _extract_bullets_from_block(chunk)
            items.append({
                "name": latex_inline_to_text(args[0]),
                "dates": latex_inline_to_text(args[1]),
                "bullets": bullets,
            })
        return {"type": "projects", "title": title, "items": items}

    blocks = _split_top_level_entries(body)
    for blk in blocks:
        blk = blk.strip()
        if not blk:
            continue
        bullets, rem = _extract_bullets_from_block(blk)
        lines = _split_tex_lines(rem)
        name, dates = "", ""
        if lines:
            first = lines[0]
            if r"\hfill" in first:
                left, right = first.split(r"\hfill", 1)
                name = latex_inline_to_text(left)
                dates = latex_inline_to_text(right)
            else:
                name = latex_inline_to_text(first)
        if name or bullets:
            items.append({"name": name, "dates": dates, "bullets": bullets})
    return {"type": "projects", "title": title, "items": items}


def _parse_education(title: str, body: str) -> dict[str, Any]:
    items: list[dict[str, Any]] = []

    sub_entries = _split_macro_entries(body, "resumeSubheading", 4)
    if sub_entries:
        for args, chunk in sub_entries:
            bullets, _ = _extract_bullets_from_block(chunk)
            items.append({
                "institution": latex_inline_to_text(args[0]),
                "location": latex_inline_to_text(args[1]),
                "degree": latex_inline_to_text(args[2]),
                "dates": latex_inline_to_text(args[3]),
                "score": "",
                "bullets": bullets,
            })
        return {"type": "education", "title": title, "items": items}

    cv_entries = _split_macro_entries(body, "cventry", 6)
    if cv_entries:
        for args, _ in cv_entries:
            items.append({
                "degree": latex_inline_to_text(args[1]),
                "institution": latex_inline_to_text(args[2]),
                "dates": latex_inline_to_text(args[0]),
                "score": latex_inline_to_text(args[4]),
                "location": latex_inline_to_text(args[3]),
                "bullets": [],
            })
        return {"type": "education", "title": title, "items": items}

    for ln in _split_tex_lines(body):
        if not ln:
            continue
        left, right = (ln.split(r"\hfill", 1) + [""])[:2] if r"\hfill" in ln else (ln, "")
        left_txt = latex_inline_to_text(left)
        right_txt = latex_inline_to_text(right)
        if not left_txt and not right_txt:
            continue
        degree, institution = left_txt, ""
        for sep in (" — ", " – ", " - ", " --- ", " -- "):
            if sep in left_txt:
                degree, institution = [p.strip() for p in left_txt.split(sep, 1)]
                break
        dates, score = right_txt, ""
        if "|" in right_txt:
            dates, score = [p.strip() for p in right_txt.split("|", 1)]
        items.append({
            "degree": degree,
            "institution": institution,
            "dates": dates,
            "score": score,
            "location": "",
            "bullets": [],
        })
    return {"type": "education", "title": title, "items": items}


def _parse_certs(title: str, body: str) -> dict[str, Any]:
    bullets, rem = _extract_bullets_from_block(body)
    items = list(bullets)
    for ln in _split_tex_lines(rem):
        t = latex_inline_to_text(ln)
        if t:
            items.append(t)
    return {"type": "certs", "title": title, "items": items}


def _parse_custom(title: str, body: str) -> dict[str, Any]:
    bullets, rem = _extract_bullets_from_block(body)
    paragraphs = [latex_inline_to_text(ln) for ln in re.split(r"\\\\(?:\s*\[[^\]]*\])?|\n\s*\n", rem)]
    paragraphs = [p for p in paragraphs if p]
    return {"type": "custom", "title": title, "paragraphs": paragraphs, "bullets": bullets}


def _split_sections(doc_body: str) -> tuple[str, list[tuple[str, str]]]:
    """Split document body into (header, [(section_title, section_body), ...])."""
    sec_re = re.compile(r"\\section\*?(?![A-Za-z])")
    sections: list[tuple[str, int, int]] = []
    pos = 0
    while True:
        m = sec_re.search(doc_body, pos)
        if not m:
            break
        args, nxt = _read_args(doc_body, m.end(), 1)
        if args:
            sections.append((latex_inline_to_text(args[0]), m.start(), nxt))
            pos = nxt
        else:
            pos = m.end()
    if not sections:
        return doc_body, []
    header = doc_body[:sections[0][1]]
    out: list[tuple[str, str]] = []
    for idx, (title, _, start) in enumerate(sections):
        end = sections[idx + 1][1] if idx + 1 < len(sections) else len(doc_body)
        out.append((title, doc_body[start:end]))
    return header, out


def parse_latex_cv(tex: str) -> ParsedCV:
    """Parse raw LaTeX source into a structured ParsedCV model."""
    stripped = _strip_comments(tex or "")
    doc_start = stripped.find(r"\begin{document}")
    doc_end = stripped.rfind(r"\end{document}")
    if doc_start != -1:
        preamble = stripped[:doc_start]
        body_start = doc_start + len(r"\begin{document}")
        doc_body = stripped[body_start:doc_end if doc_end != -1 else len(stripped)]
    else:
        preamble = ""
        doc_body = stripped

    meta = _parse_preamble(preamble)
    header_raw, raw_sections = _split_sections(doc_body)
    hdr = _parse_header(header_raw, meta)

    sections: list[dict[str, Any]] = []
    for sec_title, sec_body in raw_sections:
        kind = _classify_section(sec_title)
        if kind == "summary":
            sections.append(_parse_summary(sec_body))
        elif kind == "skills":
            sections.append(_parse_skills(sec_title, sec_body))
        elif kind == "experience":
            sections.append(_parse_experience(sec_title, sec_body))
        elif kind == "projects":
            sections.append(_parse_projects(sec_title, sec_body))
        elif kind == "education":
            sections.append(_parse_education(sec_title, sec_body))
        elif kind == "certs":
            sections.append(_parse_certs(sec_title, sec_body))
        else:
            sections.append(_parse_custom(sec_title, sec_body))

    # Collect skills across explicit skill groups + full text taxonomy extraction
    explicit_skills: list[str] = []
    full_text_parts = [hdr["name"], hdr["title"]]
    bullet_count = 0
    quantified_bullets = 0
    for sec in sections:
        t = sec["type"]
        if t == "summary":
            full_text_parts.append(sec["text"])
        elif t == "skills":
            for g in sec["groups"]:
                explicit_skills.extend(g["skills"])
                full_text_parts.append(" ".join(g["skills"]))
        elif t in ("experience", "projects"):
            for it in sec["items"]:
                full_text_parts.append(it.get("role") or it.get("name", ""))
                for b in it.get("bullets", []):
                    bullet_count += 1
                    if re.search(r"\d+%|\d+\+|\d+x|\d+ms|\d+k", b):
                        quantified_bullets += 1
                    full_text_parts.append(b)
        elif t == "education":
            for it in sec["items"]:
                full_text_parts.append(f"{it.get('degree', '')} {it.get('institution', '')}")
        elif t == "certs":
            full_text_parts.extend(sec["items"])
        elif t == "custom":
            full_text_parts.extend(sec["paragraphs"])
            bullet_count += len(sec["bullets"])
            full_text_parts.extend(sec["bullets"])

    plain_all = " ".join(full_text_parts)
    detected = sorted(skill_catalog.extract_skills(plain_all))
    merged_skills = list(dict.fromkeys(detected + [s for s in explicit_skills if s]))
    word_count = len(re.findall(r"\S+", plain_all))

    stats = {
        "section_count": len(sections),
        "word_count": word_count,
        "bullet_count": bullet_count,
        "quantified_bullets": quantified_bullets,
        "skills_count": len(merged_skills),
        "has_email": bool(hdr["email"]),
        "has_phone": bool(hdr["phone"]),
        "has_links": bool(hdr["links"]),
    }

    return ParsedCV(
        name=hdr["name"],
        title=hdr["title"],
        contact=hdr["contact"],
        email=hdr["email"],
        phone=hdr["phone"],
        location=hdr["location"],
        links=hdr["links"],
        accent_color=meta["accent_color"],
        base_font=meta["base_font"],
        margin=meta["margin"],
        page_size=meta["page_size"],
        sections=sections,
        skills=merged_skills,
        stats=stats,
    )


def list_templates() -> list[dict[str, Any]]:
    return [dict(t) for t in TEMPLATE_CATALOG]


def _sample_profile() -> Profile:
    return Profile(
        name="Alex Mercer",
        title="Senior Software & AI Engineer",
        email="alex.mercer@example.com",
        phone="+44 7700 900123",
        location="London, UK",
        links={"linkedin": "https://linkedin.com/in/alexmercer", "github": "https://github.com/alexmercer"},
        skills=["Python", "TypeScript", "React", "FastAPI", "RAG", "LLM", "Azure OpenAI", "Docker", "Kubernetes", "SQL"],
        experience=[
            Experience(
                company="Northstar AI",
                role="Senior Software Engineer",
                location="London, UK",
                start="03/2023",
                end="Present",
                bullets=[
                    "Architected an enterprise RAG service on Azure OpenAI serving 1,200+ daily engineers at 240ms p95 latency.",
                    "Reduced LLM token spend by 42% through semantic caching and hybrid vector/BM25 retrieval.",
                ],
            ),
            Experience(
                company="CloudScale Ltd",
                role="Full Stack Engineer",
                location="Manchester, UK",
                start="06/2020",
                end="02/2023",
                bullets=[
                    "Built React + FastAPI workflow studio processing 50k+ automated document jobs per week.",
                    "Containerized microservices on Kubernetes with zero-downtime CI/CD rollouts.",
                ],
            ),
        ],
        projects=[
            Project(
                name="OpenCite — Citation-Grounded Search",
                bullets=["Hybrid vector + keyword search engine with verifiable span citations in Python and TypeScript."],
                skills=["Python", "TypeScript", "RAG"],
            ),
        ],
        education=[
            Education(degree="B.Sc. Computer Science", institution="University of Manchester", score="First Class", dates="2017 -- 2020"),
        ],
        certifications=["Microsoft Certified: Azure AI Engineer Associate (AI-102)"],
    )


def sample_cv_json() -> dict[str, Any]:
    """Return a canonical sample JSON payload accepted by the API and Python functions."""
    prof = _sample_profile()
    return {
        "template_id": "classic",
        "accent_color": "1F6FEB",
        "name_stem": "alex-mercer-cv",
        "save_profile": False,
        "details": {
            "name": prof.name,
            "title": prof.title,
            "email": prof.email,
            "phone": prof.phone,
            "location": prof.location,
            "links": {
                **prof.links,
                "website": "https://alexmercer.dev",
            },
            "summary": (
                "Senior Software & AI Engineer with 5+ years building production GenAI, "
                "RAG, and distributed full-stack platforms."
            ),
            "skills": list(prof.skills),
            "skills_grouped": {
                "Languages": ["Python", "TypeScript", "SQL"],
                "AI / GenAI": ["RAG", "LLM", "Azure OpenAI"],
                "Cloud & Full Stack": ["React", "FastAPI", "Docker", "Kubernetes"],
            },
            "experience": [asdict(e) for e in prof.experience],
            "projects": [asdict(p) for p in prof.projects],
            "education": [asdict(ed) for ed in prof.education],
            "certifications": list(prof.certifications),
            "custom_sections": [
                {
                    "title": "Publications",
                    "paragraphs": ["Hybrid Retrieval at Scale — Applied AI Workshop, 2025."],
                    "bullets": [],
                }
            ],
            "section_order": list(rg.DEFAULT_ORDER),
            "include": {s: True for s in rg.DEFAULT_ORDER},
            "one_page": False,
            "base_font": 10.0,
            "margin": 0.5,
        },
    }


def _unwrap_details_payload(payload: dict[str, Any] | Profile) -> tuple[dict[str, Any], dict[str, Any]]:
    """Normalize flat details dict, envelope dict, or Profile into (options, details)."""
    if isinstance(payload, Profile):
        return {}, asdict(payload)
    if not isinstance(payload, dict):
        raise ValueError("CV details must be a dict or Profile instance.")
    if isinstance(payload.get("details"), dict):
        options = {k: v for k, v in payload.items() if k != "details"}
        return options, dict(payload["details"])
    if isinstance(payload.get("cv"), dict):
        options = {k: v for k, v in payload.items() if k != "cv"}
        return options, dict(payload["cv"])
    option_keys = {"template_id", "accent_color", "accent", "name_stem", "save_profile", "strict", "allow_fallback", "prefer_native"}
    options = {k: payload[k] for k in option_keys if k in payload}
    return options, dict(payload)


def _clean_str_list(val: Any) -> list[str]:
    if isinstance(val, list):
        return [str(x).strip() for x in val if str(x).strip()]
    if isinstance(val, str):
        return [ln.strip() for ln in val.splitlines() if ln.strip()]
    return []


def details_to_profile(payload: dict[str, Any] | Profile) -> Profile:
    """Convert structured CV details (dict or Profile) into a Profile object."""
    if isinstance(payload, Profile):
        return payload
    _, d = _unwrap_details_payload(payload)

    links_raw = d.get("links") or {}
    links: dict[str, str] = {}
    if isinstance(links_raw, dict):
        links = {str(k).lower(): str(v).strip() for k, v in links_raw.items() if v and str(v).strip()}
    for k in ("linkedin", "github", "website", "leetcode"):
        if d.get(k) and str(d[k]).strip():
            links[k] = str(d[k]).strip()

    skills = _clean_str_list(d.get("skills"))
    skills_grouped: dict[str, list[str]] = {}
    raw_sg = d.get("skills_grouped")
    if isinstance(raw_sg, dict):
        for k, v in raw_sg.items():
            items = _clean_str_list(v) if isinstance(v, list) else [x.strip() for x in str(v).split(",") if x.strip()]
            if items:
                skills_grouped[str(k)] = items
                for s in items:
                    if s not in skills:
                        skills.append(s)

    experience: list[Experience] = []
    for e in d.get("experience") or []:
        if isinstance(e, Experience):
            experience.append(e)
        elif isinstance(e, dict):
            experience.append(Experience(
                company=str(e.get("company", "")).strip(),
                role=str(e.get("role", "")).strip(),
                location=str(e.get("location", "")).strip(),
                start=str(e.get("start", "")).strip(),
                end=str(e.get("end", "")).strip(),
                bullets=_clean_str_list(e.get("bullets")),
            ))

    projects: list[Project] = []
    for p in d.get("projects") or []:
        if isinstance(p, Project):
            projects.append(p)
        elif isinstance(p, dict):
            projects.append(Project(
                name=str(p.get("name", "")).strip(),
                bullets=_clean_str_list(p.get("bullets")),
                skills=_clean_str_list(p.get("skills")),
            ))

    education: list[Education] = []
    for ed in d.get("education") or []:
        if isinstance(ed, Education):
            education.append(ed)
        elif isinstance(ed, dict):
            education.append(Education(
                degree=str(ed.get("degree", "")).strip(),
                institution=str(ed.get("institution", "")).strip(),
                score=str(ed.get("score", "")).strip(),
                dates=str(ed.get("dates", "")).strip(),
            ))

    certs = _clean_str_list(d.get("certifications"))

    return Profile(
        name=str(d.get("name", "")).strip(),
        title=str(d.get("title", "")).strip(),
        email=str(d.get("email", "")).strip(),
        phone=str(d.get("phone", "")).strip(),
        location=str(d.get("location", "")).strip(),
        links=links,
        skills=skills,
        skills_grouped=skills_grouped,
        experience=experience,
        projects=projects,
        education=education,
        certifications=certs,
    )


def _render_custom_section_tex(sec: dict[str, Any]) -> str:
    title = str(sec.get("title", "")).strip()
    if not title:
        return ""
    lines = [f"\\section{{{rg.latex_escape(title)}}}"]
    for p in _clean_str_list(sec.get("paragraphs")):
        lines.append(rg.latex_escape(p) + "\\\\")
    bullets = _clean_str_list(sec.get("bullets"))
    if bullets:
        lines.append("\\begin{itemize}")
        lines.extend(f"\\item {rg.latex_escape(b)}" for b in bullets)
        lines.append("\\end{itemize}")
    return "\n".join(lines)


def _render_contact_from_profile(prof: Profile) -> str:
    parts = list(rg._contact_parts(prof))
    for label, url in prof.links.items():
        if label in {"github", "linkedin"} or not _SAFE_URL_RE.match(url):
            continue
        text = re.sub(r"^https?://", "", url).rstrip("/") if label == "website" else label
        parts.append({"text": text, "url": url})
    return rg._tex_contact({"contact": parts})


def details_to_latex(
    payload: dict[str, Any] | Profile,
    template_id: Optional[str] = None,
    accent: Optional[str] = None,
) -> str:
    """Render structured CV details (dict or Profile) into an editable .tex document."""
    options, d = _unwrap_details_payload(payload)
    prof = details_to_profile(payload)
    if not prof.name:
        raise ValueError("Enter a name for the CV.")

    valid_ids = {t["id"] for t in TEMPLATE_CATALOG}
    tid = template_id or options.get("template_id") or d.get("template_id") or "classic"
    if tid not in valid_ids:
        tid = "classic"

    raw_accent = accent or options.get("accent_color") or options.get("accent") or d.get("accent_color") or "1F6FEB"
    clean_accent = re.sub(r"[^0-9A-Fa-f]", "", str(raw_accent))[:6].upper()
    if len(clean_accent) != 6:
        clean_accent = "1F6FEB"

    tpl_path = CV_TEMPLATES_DIR / f"{tid}.tex"
    template = tpl_path.read_text(encoding="utf-8")

    # Apply optional base_font / margin overrides on the template preamble
    base_font = d.get("base_font") or options.get("base_font")
    if base_font is not None:
        pt = max(7.5, min(14.0, float(base_font)))
        template = re.sub(r"(\\documentclass\[)[^\],]+", rf"\g<1>{pt:g}pt", template, count=1)
    margin = d.get("margin") or options.get("margin")
    if margin is not None:
        mg = max(0.25, min(1.5, float(margin)))
        template = re.sub(r"(\\usepackage\[margin=)[^\]]+(\]\{geometry\})", rf"\g<1>{mg:g}in\g<2>", template, count=1)

    spec = rg.default_spec()
    spec["accent_color"] = clean_accent
    if tid == "academic":
        spec["section_order"] = ["summary", "education", "experience", "projects", "skills", "certs"]
        spec["one_page"] = False
    if isinstance(d.get("section_order"), list) and d["section_order"]:
        spec["section_order"] = [str(s) for s in d["section_order"]]
    if isinstance(d.get("include"), dict):
        spec["include"] = {**spec["include"], **{str(k): bool(v) for k, v in d["include"].items()}}
    if "one_page" in d:
        spec["one_page"] = bool(d["one_page"])
    spec["summary"] = str(d.get("summary") or "").strip()

    model = rg.build_content(prof, spec)

    # Preserve explicit grouped skills if caller supplied skills_grouped
    if prof.skills_grouped:
        for sec in model["sections"]:
            if sec["type"] == "skills":
                sec["groups"] = [{"label": k, "skills": v} for k, v in prof.skills_grouped.items() if v]
                grouped = {skill for group in sec["groups"] for skill in group["skills"]}
                extra = [skill for skill in prof.skills if skill not in grouped]
                if extra:
                    sec["groups"].append({"label": "Additional Skills", "skills": extra})

    # Filter out empty sections cleanly so partial forms don't render blank headers
    non_empty_sections = []
    for sec in model["sections"]:
        t = sec["type"]
        if t == "summary" and not sec.get("text"):
            continue
        if t == "skills" and not sec.get("groups"):
            continue
        if t in ("experience", "projects", "education", "certs") and not sec.get("items"):
            continue
        non_empty_sections.append(sec)
    model["sections"] = non_empty_sections

    if tid in ("jakes", "faangpath", "minimal-onepage"):
        body = _render_jakes_body(model)
    else:
        body = "\n\n".join(rg._tex_section(s, model) for s in model["sections"])

    custom_blocks = [_render_custom_section_tex(cs) for cs in (d.get("custom_sections") or []) if isinstance(cs, dict)]
    custom_blocks = [cb for cb in custom_blocks if cb]
    if custom_blocks:
        body = (body + "\n\n" + "\n\n".join(custom_blocks)).strip()

    replacements = {
        "ACCENT": clean_accent,
        "NAME": rg.latex_escape(model["name"]),
        "TITLE": rg.latex_escape(model["title"]),
        "CONTACT": _render_contact_from_profile(prof),
        "BODY": body,
    }
    return re.sub(r"@@(ACCENT|NAME|TITLE|CONTACT|BODY)@@", lambda match: replacements[match[1]], template)


def parsed_cv_to_details(parsed: ParsedCV | dict[str, Any]) -> dict[str, Any]:
    """Convert a ParsedCV (or its dict) into the structured details JSON shape."""
    p = parsed if isinstance(parsed, dict) else parsed.to_dict()
    summary = ""
    skills_grouped: dict[str, list[str]] = {}
    experience: list[dict[str, Any]] = []
    projects: list[dict[str, Any]] = []
    education: list[dict[str, Any]] = []
    certifications: list[str] = []
    custom_sections: list[dict[str, Any]] = []
    section_order: list[str] = []

    for sec in p.get("sections", []):
        t = sec.get("type", "")
        if t in rg.DEFAULT_ORDER and t not in section_order:
            section_order.append(t)
        if t == "summary":
            summary = sec.get("text", "")
        elif t == "skills":
            for g in sec.get("groups", []):
                if g.get("skills"):
                    skills_grouped[g.get("label", "Skills")] = list(g["skills"])
        elif t == "experience":
            for it in sec.get("items", []):
                dates = it.get("dates", "")
                date_parts = re.split(r"\s*(?:—|–|--)\s*|\s+-\s+", dates, maxsplit=1)
                start, end = (date_parts + [""])[:2]
                experience.append({
                    "role": it.get("role", ""),
                    "company": it.get("company", ""),
                    "location": it.get("location", ""),
                    "start": start,
                    "end": end,
                    "bullets": list(it.get("bullets", [])),
                })
        elif t == "projects":
            for it in sec.get("items", []):
                projects.append({
                    "name": it.get("name", ""),
                    "skills": [],
                    "bullets": list(it.get("bullets", [])),
                })
        elif t == "education":
            for it in sec.get("items", []):
                education.append({
                    "degree": it.get("degree", ""),
                    "institution": it.get("institution", ""),
                    "dates": it.get("dates", ""),
                    "score": it.get("score", ""),
                })
        elif t == "certs":
            certifications.extend(sec.get("items", []))
        elif t == "custom":
            custom_sections.append({
                "title": sec.get("title", "Additional"),
                "paragraphs": list(sec.get("paragraphs", [])),
                "bullets": list(sec.get("bullets", [])),
            })

    for s in rg.DEFAULT_ORDER:
        if s not in section_order:
            section_order.append(s)

    return {
        "name": p.get("name", ""),
        "title": p.get("title", ""),
        "email": p.get("email", ""),
        "phone": p.get("phone", ""),
        "location": p.get("location", ""),
        "links": dict(p.get("links") or {}),
        "summary": summary,
        "skills": list(p.get("skills") or []),
        "skills_grouped": skills_grouped,
        "experience": experience,
        "projects": projects,
        "education": education,
        "certifications": certifications,
        "custom_sections": custom_sections,
        "section_order": section_order,
        "include": {s: True for s in rg.DEFAULT_ORDER},
        "one_page": False,
        "base_font": p.get("base_font", 10.0),
        "margin": p.get("margin", 0.5),
    }


def _render_jakes_body(model: dict[str, Any]) -> str:
    parts: list[str] = []
    for sec in model["sections"]:
        t = sec["type"]
        if t == "projects":
            lines = [f"\\section{{{sec['title']}}}"]
            for it in sec["items"]:
                lines.append(f"\\resumeProjectHeading{{\\textbf{{{rg.latex_escape(it['name'])}}}}}{{}}")
                if it["bullets"]:
                    lines.append("\\begin{itemize}")
                    lines.extend(f"\\resumeItem{{{rg.latex_escape(b)}}}" for b in it["bullets"])
                    lines.append("\\end{itemize}")
                lines.append("\\vspace{2pt}")
            parts.append("\n".join(lines))
        else:
            parts.append(rg._tex_section(sec, model))
    return "\n\n".join(parts)


# ---------------------------------------------------------------------------
# Native LaTeX Engine Compilation & Log Parser
# ---------------------------------------------------------------------------
def _xml_escape(s: str) -> str:
    return rg._xml_escape(s)


def render_cv_pdf(parsed: ParsedCV, destination) -> int:
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_RIGHT
    from reportlab.lib.pagesizes import A4, letter
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import inch
    from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    page_dims = letter if parsed.page_size == "letter" else A4
    font = parsed.base_font or 10.0
    margin = parsed.margin or 0.5
    accent = colors.HexColor("#" + parsed.accent_color)
    muted = colors.HexColor("#5a6072")
    lead = round(font * 1.32, 1)

    st = {
        "name": ParagraphStyle("cv_name", fontName="Helvetica-Bold", fontSize=font * 2.2, leading=font * 2.5, textColor=accent),
        "title": ParagraphStyle("cv_title", fontName="Helvetica", fontSize=font * 1.25, leading=font * 1.5, textColor=colors.HexColor("#222633")),
        "contact": ParagraphStyle("cv_contact", fontName="Helvetica", fontSize=font * 0.92, leading=lead, textColor=muted),
        "section": ParagraphStyle("cv_section", fontName="Helvetica-Bold", fontSize=font * 1.2, leading=font * 1.45, textColor=accent, spaceBefore=font * 0.75, spaceAfter=1),
        "body": ParagraphStyle("cv_body", fontName="Helvetica", fontSize=font, leading=lead),
        "bullet": ParagraphStyle("cv_bullet", fontName="Helvetica", fontSize=font, leading=lead, leftIndent=12, bulletIndent=2, spaceAfter=1),
        "sub": ParagraphStyle("cv_sub", fontName="Helvetica-Bold", fontSize=font * 1.03, leading=lead),
        "subr": ParagraphStyle("cv_subr", fontName="Helvetica", fontSize=font * 0.94, leading=lead, alignment=TA_RIGHT, textColor=muted),
        "company": ParagraphStyle("cv_company", fontName="Helvetica-Oblique", fontSize=font * 0.96, leading=lead, textColor=muted),
    }

    doc = SimpleDocTemplate(
        destination,
        pagesize=page_dims,
        leftMargin=margin * inch,
        rightMargin=margin * inch,
        topMargin=margin * inch,
        bottomMargin=margin * inch,
        title=f"{parsed.name} - CV",
    )
    avail = page_dims[0] - 2 * margin * inch
    flow: list[Any] = [Paragraph(_xml_escape(parsed.name), st["name"])]
    if parsed.title:
        flow.append(Paragraph(_xml_escape(parsed.title), st["title"]))
    if parsed.contact:
        c_parts = []
        for p in parsed.contact:
            txt = _xml_escape(p.get("text") or "")
            url = p.get("url")
            if url and _SAFE_URL_RE.match(url):
                c_parts.append(f'<a href="{_xml_escape(url)}" color="#{parsed.accent_color}">{txt}</a>')
            else:
                c_parts.append(txt)
        flow.append(Paragraph("  |  ".join(c_parts), st["contact"]))
    flow.append(Spacer(1, 3))
    flow.append(HRFlowable(width="100%", thickness=1, color=accent, spaceAfter=2))

    def add_section_header(title: str) -> None:
        flow.append(Paragraph(_xml_escape(title), st["section"]))
        flow.append(HRFlowable(width="100%", thickness=0.5, color=accent, spaceAfter=3))

    def add_row(left: str, right: str, ratio: float = 0.72) -> None:
        t = Table(
            [[Paragraph(left, st["sub"]), Paragraph(right, st["subr"])]],
            colWidths=[avail * ratio, avail * (1 - ratio)],
        )
        t.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ("TOPPADDING", (0, 0), (-1, -1), 1),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
        ]))
        flow.append(t)

    def spans_to_rml(spans: list[dict[str, Any]]) -> str:
        chunks = []
        for sp in spans:
            t = _xml_escape(sp["text"])
            if sp.get("bold"):
                t = f"<b>{t}</b>"
            if sp.get("italic"):
                t = f"<i>{t}</i>"
            if sp.get("url"):
                t = f'<a href="{_xml_escape(sp["url"])}" color="#{parsed.accent_color}">{t}</a>'
            chunks.append(t)
        return "".join(chunks)

    for sec in parsed.sections:
        t = sec["type"]
        add_section_header(sec["title"])
        if t == "summary":
            markup = spans_to_rml(sec.get("spans") or []) or _xml_escape(sec.get("text", ""))
            if markup:
                flow.append(Paragraph(markup, st["body"]))
        elif t == "skills":
            for g in sec["groups"]:
                flow.append(Paragraph(
                    f"<b>{_xml_escape(g['label'])}:</b> {_xml_escape(', '.join(g['skills']))}",
                    st["body"],
                ))
        elif t == "experience":
            for it in sec["items"]:
                add_row(_xml_escape(it.get("role", "")), _xml_escape(it.get("dates", "")))
                comp = it.get("company", "")
                loc = it.get("location", "")
                subline = f"{comp} — {loc}" if comp and loc else (comp or loc)
                if subline:
                    flow.append(Paragraph(_xml_escape(subline), st["company"]))
                for b in it.get("bullets", []):
                    flow.append(Paragraph(_xml_escape(b), st["bullet"], bulletText="\u2022"))
                flow.append(Spacer(1, font * 0.35))
        elif t == "projects":
            for it in sec["items"]:
                if it.get("dates"):
                    add_row(_xml_escape(it.get("name", "")), _xml_escape(it["dates"]))
                else:
                    flow.append(Paragraph(f"<b>{_xml_escape(it.get('name', ''))}</b>", st["sub"]))
                for b in it.get("bullets", []):
                    flow.append(Paragraph(_xml_escape(b), st["bullet"], bulletText="\u2022"))
                flow.append(Spacer(1, font * 0.25))
        elif t == "education":
            for it in sec["items"]:
                left = _xml_escape(it.get("degree", ""))
                if it.get("institution"):
                    left += f" — {_xml_escape(it['institution'])}"
                right = _xml_escape(it.get("dates", ""))
                if it.get("score"):
                    right = (right + " | " if right else "") + _xml_escape(it["score"])
                add_row(left, right, ratio=0.70)
        elif t == "certs":
            for c in sec["items"]:
                flow.append(Paragraph(_xml_escape(c), st["body"]))
        elif t == "custom":
            for p in sec.get("paragraphs", []):
                flow.append(Paragraph(_xml_escape(p), st["body"]))
            for b in sec.get("bullets", []):
                flow.append(Paragraph(_xml_escape(b), st["bullet"], bulletText="\u2022"))

    doc.build(flow)
    return doc.page


# ---------------------------------------------------------------------------
# HTML Preview & Page Image Rendering
# ---------------------------------------------------------------------------
def render_cv_html(parsed: ParsedCV) -> str:
    """Render a paper-style HTML preview from a ParsedCV (including custom sections)."""
    accent = "#" + parsed.accent_color
    esc = _html.escape

    contact_html_parts: list[str] = []
    for p in parsed.contact:
        txt = esc(p.get("text") or "")
        url = p.get("url")
        if url and _SAFE_URL_RE.match(url):
            contact_html_parts.append(f'<a href="{esc(url)}">{txt}</a>')
        else:
            contact_html_parts.append(txt)
    contact_html = '<span class="sep">|</span>'.join(contact_html_parts)

    body: list[str] = []
    for sec in parsed.sections:
        t = sec["type"]
        body.append(f'<div class="sec"><div class="sec-title">{esc(sec["title"])}</div>')
        if t == "summary":
            spans = sec.get("spans") or []
            if spans:
                rendered = []
                for sp in spans:
                    frag = esc(sp["text"])
                    if sp.get("bold"):
                        frag = f"<b>{frag}</b>"
                    if sp.get("italic"):
                        frag = f"<i>{frag}</i>"
                    if sp.get("url"):
                        frag = f'<a href="{esc(sp["url"])}">{frag}</a>'
                    rendered.append(frag)
                body.append(f'<p class="summary">{"".join(rendered)}</p>')
            else:
                body.append(f'<p class="summary">{esc(sec.get("text", ""))}</p>')
        elif t == "skills":
            for g in sec["groups"]:
                body.append(f'<div class="skill-line"><b>{esc(g["label"])}:</b> {esc(", ".join(g["skills"]))}</div>')
        elif t == "experience":
            for it in sec["items"]:
                body.append('<div class="job">')
                body.append(f'<div class="job-top"><span class="role">{esc(it.get("role", ""))}</span>'
                            f'<span class="dates">{esc(it.get("dates", ""))}</span></div>')
                comp = it.get("company", "")
                loc = it.get("location", "")
                subline = f"{comp} — {loc}" if comp and loc else (comp or loc)
                if subline:
                    body.append(f'<div class="company">{esc(subline)}</div>')
                if it.get("bullets"):
                    body.append("<ul>" + "".join(f"<li>{esc(b)}</li>" for b in it["bullets"]) + "</ul>")
                body.append("</div>")
        elif t == "projects":
            for it in sec["items"]:
                body.append('<div class="proj">')
                body.append(f'<div class="job-top"><span class="proj-name">{esc(it.get("name", ""))}</span>'
                            f'<span class="dates">{esc(it.get("dates", ""))}</span></div>')
                if it.get("bullets"):
                    body.append("<ul>" + "".join(f"<li>{esc(b)}</li>" for b in it["bullets"]) + "</ul>")
                body.append("</div>")
        elif t == "education":
            for it in sec["items"]:
                left = esc(it.get("degree", ""))
                if it.get("institution"):
                    left += f' — {esc(it["institution"])}'
                right = esc(it.get("dates", ""))
                if it.get("score"):
                    right = (right + " | " if right else "") + esc(it["score"])
                body.append(f'<div class="edu"><span>{left}</span><span class="dates">{right}</span></div>')
        elif t == "certs":
            for c in sec["items"]:
                body.append(f'<div class="cert">{esc(c)}</div>')
        elif t == "custom":
            for p in sec.get("paragraphs", []):
                body.append(f'<p class="summary">{esc(p)}</p>')
            if sec.get("bullets"):
                body.append("<ul>" + "".join(f"<li>{esc(b)}</li>" for b in sec["bullets"]) + "</ul>")
        body.append("</div>")

    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(parsed.name)} — CV</title>
<style>
  body {{ margin:0; padding:20px 12px; background:transparent;
         font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; }}
  .page {{ max-width:820px; margin:0 auto; background:#ffffff; color:#1c2030;
          padding:42px 46px; border-radius:6px; box-shadow:0 6px 28px rgba(0,0,0,.18);
          font-size:12.5px; line-height:1.42; }}
  .page a {{ color:{accent}; text-decoration:none; }}
  .name {{ font-size:27px; font-weight:750; color:{accent}; letter-spacing:.2px; }}
  .title {{ font-size:14.5px; color:#2a2f42; margin-top:2px; }}
  .contact {{ font-size:11.5px; color:#5a6072; margin-top:6px; }}
  .contact .sep {{ margin:0 7px; color:#c3c8d4; }}
  .head-rule {{ height:2px; background:{accent}; margin:10px 0 4px; border-radius:2px; }}
  .sec {{ margin-top:13px; }}
  .sec-title {{ font-size:13px; font-weight:700; color:{accent}; text-transform:uppercase;
               letter-spacing:.07em; border-bottom:1px solid {accent}; padding-bottom:2px; margin-bottom:6px; }}
  .summary {{ margin:2px 0; }}
  .skill-line {{ margin:2px 0; }}
  .job, .proj {{ margin-bottom:8px; }}
  .job-top, .edu {{ display:flex; justify-content:space-between; gap:12px; align-items:baseline; }}
  .role, .proj-name {{ font-weight:700; font-size:12.8px; }}
  .dates {{ color:#5a6072; font-size:11px; white-space:nowrap; }}
  .company {{ font-style:italic; color:#5a6072; font-size:11.5px; margin:1px 0 3px; }}
  ul {{ margin:3px 0 0; padding-left:18px; }}
  li {{ margin:1.5px 0; }}
  .edu, .cert {{ margin:2px 0; }}
  @media print {{ body {{ padding:0; }} .page {{ box-shadow:none; border-radius:0; max-width:none; }} }}
</style></head><body>
<div class="page">
  <div class="name">{esc(parsed.name)}</div>
  {f'<div class="title">{esc(parsed.title)}</div>' if parsed.title else ''}
  <div class="contact">{contact_html}</div>
  <div class="head-rule"></div>
  {''.join(body)}
</div>
</body></html>"""
