"""Structured CV data used by the imported templates."""

from dataclasses import dataclass, field

@dataclass
class Experience:
    company: str = ""
    role: str = ""
    location: str = ""
    start: str = ""
    end: str = ""
    bullets: list[str] = field(default_factory=list)


@dataclass
class Project:
    name: str = ""
    bullets: list[str] = field(default_factory=list)
    skills: list[str] = field(default_factory=list)


@dataclass
class Education:
    degree: str = ""
    institution: str = ""
    score: str = ""
    dates: str = ""


@dataclass
class Profile:
    name: str = ""
    title: str = ""
    email: str = ""
    phone: str = ""
    location: str = ""
    links: dict = field(default_factory=dict)
    skills: list[str] = field(default_factory=list)
    skills_grouped: dict = field(default_factory=dict)
    experience: list[Experience] = field(default_factory=list)
    projects: list[Project] = field(default_factory=list)
    education: list[Education] = field(default_factory=list)
    certifications: list[str] = field(default_factory=list)
