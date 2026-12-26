"""Framecraft constants and storyboard normalization.

Twin of `frontend/src/modules/video-generator-framecraft/shared/story.js` and `shared/brand.js`
(the parts the server uses). Change both.
"""

from __future__ import annotations

from typing import Any

from . import jsutil as js

STYLES = {
    "flat": "Flat illustration",
    "whiteboard": "Whiteboard",
    "dashboard": "Data dashboard",
    "ugc": "UGC creator",
    "kinetic": "Kinetic typography",
}

VISUALS = ["orbit", "bars", "steps", "focus", "network", "spark"]

LANGUAGES = {
    "en-IN": "English", "hi-IN": "Hindi", "hinglish": "Hinglish", "ta-IN": "Tamil", "te-IN": "Telugu",
    "bn-IN": "Bengali", "mr-IN": "Marathi", "gu-IN": "Gujarati", "kn-IN": "Kannada", "ml-IN": "Malayalam",
    "pa-IN": "Punjabi", "od-IN": "Odia",
}

PROVIDERS = {
    "sarvam": {"label": "Sarvam Token Factory", "model": "sarvam-105b"},
    "gemini": {"label": "Google Gemini", "model": "gemini-3.5-flash-lite"},
    "openai": {"label": "OpenAI", "model": "gpt-5.4-mini"},
    "deepseek": {"label": "DeepSeek", "model": "deepseek-flash"},
}

BRAND_SECTIONS = {
    "Brand Identity": {
        "description": "Description", "industry": "Industry", "website": "Website", "tagline": "Tagline",
        "usp": "Unique selling proposition", "products": "Products", "accent": "Primary colour",
        "secondary": "Secondary colour", "typography": "Typography", "tone": "Tone of voice",
    },
    "Preferences": {
        "visual": "Aesthetics, lighting, grading, camera and composition",
        "video": "Duration, format, resolution, pacing, transitions, subtitles and logo placement",
        "format": "Brand aspect ratio", "duration": "Brand target duration",
        "audio": "Voice, language, music, narration and sound effects",
        "language": "Brand narration language",
        "content": "Storytelling, hooks, CTAs, platforms and content rules",
        "claims": "Approved claims", "restricted": "Restricted content", "custom": "Custom preferences",
    },
    "Audience": {
        "audience": "Target audience", "personas": "Personas and demographics",
        "geography": "Geography", "objectives": "Marketing objectives",
    },
}
BRAND_FIELDS = [field for section in BRAND_SECTIONS.values() for field in section]
ENFORCEMENT_LEVELS = ["Strict", "Preferred", "Flexible"]
ASSET_CATEGORIES = ["Logo", "Product image", "Photography", "Character", "Reference video", "Audio", "Jingle",
                    "Watermark", "Intro", "Outro"]

RATIOS = ("16:9", "9:16", "1:1")


def _clean(value: Any, limit: int) -> str:
    # story.js clean: Array.from(value.trim()).slice(0,max) counts code points, not UTF-16 units.
    return js.trim(value)[:limit] if isinstance(value, str) else ""


def normalize_story(raw: Any, style: Any, ratio: Any, duration: Any) -> dict:
    scenes_in = js.get(raw, "scenes")
    if not isinstance(scenes_in, list) or len(scenes_in) < 2 or len(scenes_in) > 8:
        raise ValueError("The model did not return a usable storyboard. Try generating again.")
    scenes = []
    for index, item in enumerate(scenes_in):
        visual = js.get(item, "visual")
        labels = js.get(item, "labels")
        scene: dict[str, Any] = {
            "heading": _clean(js.get(item, "heading"), 55),
            "caption": _clean(js.get(item, "caption"), 90),
            "narration": _clean(js.get(item, "narration"), 450),
            "visual": visual if isinstance(visual, str) and visual in VISUALS else VISUALS[index % len(VISUALS)],
            "labels": [_clean(label, 16) for label in labels[:3]] if isinstance(labels, list) else [],
        }
        query = js.get(item, "imageQuery")
        if isinstance(query, str) and js.trim(query):
            scene["imageQuery"] = _clean(query, 85)
        source_ids = js.get(item, "sourceIds")
        if isinstance(source_ids, list):
            unique: list[int] = []
            for value in source_ids:
                if js.is_integer(value) and 1 <= value <= 4 and int(value) not in unique:
                    unique.append(int(value))
            scene["sourceIds"] = unique
        values = js.get(item, "values")
        if isinstance(values, list) and 2 <= len(values) <= 3 and all(js.is_finite(v) and v >= 0 for v in values):
            scene["values"] = values
        seconds = js.number(js.get(item, "seconds"))
        if not js.truthy(seconds):
            seconds = 5
        scene["seconds"] = max(3, min(15, seconds))
        scenes.append(scene)
    if any(not scene["heading"] or not scene["narration"] for scene in scenes):
        raise ValueError("The model returned an incomplete storyboard.")
    total = sum(scene["seconds"] for scene in scenes)
    for scene in scenes:
        scene["seconds"] = scene["seconds"] / total * duration
    return {"title": _clean(js.get(raw, "title"), 70) or scenes[0]["heading"], "style": style, "ratio": ratio,
            "scenes": scenes}
