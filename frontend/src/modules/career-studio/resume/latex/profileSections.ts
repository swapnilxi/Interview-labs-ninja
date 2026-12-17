import type { ImportedSection, ResumeSection } from "../../shared/types";
import type { CvDetails } from "./types";

export function toProfileSections(details: CvDetails): ImportedSection[] {
  const sections: ImportedSection[] = [];
  const { name, title, email, phone, location, links } = details;
  const contactLinks = Object.entries(links)
    .filter(([, url]) => /^https?:\/\/[^\s]+$/i.test(url))
    .map(([label, url]) => ({ label, url }));
  if ([name, title, email, phone, location].some(Boolean) || contactLinks.length) {
    sections.push({ section_type: "personal_info", title: "Personal Info", content: { name, title, email, phone, location, links: contactLinks } });
  }
  if (details.summary.trim()) sections.push({ section_type: "summary", title: "Summary", content: { text: details.summary } });

  const groups = Object.entries(details.skills_grouped).filter(([, items]) => items.length).map(([name, items]) => ({ name, items }));
  const grouped = new Set(groups.flatMap((group) => group.items));
  const otherSkills = details.skills.filter((skill) => !grouped.has(skill));
  if (otherSkills.length) groups.push({ name: "Skills", items: otherSkills });
  if (groups.length) sections.push({ section_type: "skills", title: "Skills", content: { groups } });

  const lists = [
    { type: "experience", title: "Experience", items: details.experience.filter((item) => item.role || item.company || item.bullets.length).map((item) => ({
      title: item.role, subtitle: item.company, location: item.location, date: [item.start, item.end].filter(Boolean).join(" – "), bullets: item.bullets,
    })) },
    { type: "projects", title: "Projects", items: details.projects.filter((item) => item.name || item.bullets.length).map((item) => ({
      title: item.name, subtitle: item.skills.join(", "), bullets: item.bullets,
    })) },
    { type: "education", title: "Education", items: details.education.filter((item) => item.degree || item.institution).map((item) => ({
      title: item.degree, subtitle: item.institution, date: item.dates, bullets: item.score ? [item.score] : [],
    })) },
    { type: "certifications", title: "Certifications", items: details.certifications.filter(Boolean).map((title) => ({ title })) },
  ];
  for (const { type, title, items } of lists) {
    if (items.length) sections.push({ section_type: type, title, content: { items } });
  }
  for (const { title, paragraphs, bullets } of details.custom_sections) {
    if (title && (paragraphs.length || bullets.length)) {
      sections.push({ section_type: "custom", title, content: { items: [{ title, bullets: [...paragraphs, ...bullets] }] } });
    }
  }
  return sections;
}

export function fromProfileSections(sections: ResumeSection[]): Partial<CvDetails> {
  const details: Partial<CvDetails> = {
    links: Object.create(null), summary: "", skills: [], skills_grouped: Object.create(null), experience: [],
    projects: [], education: [], certifications: [], custom_sections: [],
  };
  for (const { section_type, title, content, is_hidden } of sections) {
    if (is_hidden || !content) continue;
    const items = Array.isArray(content.items) ? content.items : [];
    switch (section_type) {
      case "personal_info":
        for (const key of ["name", "title", "email", "phone", "location"] as const) {
          if (typeof content[key] === "string") details[key] = content[key];
        }
        for (const link of Array.isArray(content.links) ? content.links : []) {
          const url = typeof link === "string" ? link : link?.url;
          if (typeof url !== "string" || !url) continue;
          const label = typeof link?.label === "string" ? link.label.toLowerCase() : "";
          const key = /linkedin/i.test(url) ? "linkedin" : /github/i.test(url) ? "github" : label || "website";
          details.links[key] = url;
        }
        break;
      case "summary":
        details.summary = [details.summary, content.text].filter(Boolean).join("\n");
        break;
      case "skills":
        for (const group of Array.isArray(content.groups) ? content.groups : []) {
          if (!Array.isArray(group?.items)) continue;
          const name = group.name || "Skills";
          details.skills_grouped[name] = [...(details.skills_grouped[name] || []), ...group.items];
          details.skills.push(...group.items);
        }
        break;
      case "experience":
        for (const item of items) {
          const [start = "", end = ""] = String(item.date || "").split(/\s+(?:–|—|-)\s+/);
          details.experience.push({
            role: item.title || "", company: item.subtitle || "", location: item.location || "",
            start, end, bullets: item.bullets || [],
          });
        }
        break;
      case "projects":
        details.projects.push(...items.map((item) => ({ name: item.title || "", skills: [], bullets: item.bullets || [] })));
        break;
      case "education":
        details.education.push(...items.map((item) => ({
          degree: item.title || "", institution: item.subtitle || "", dates: item.date || "", score: (item.bullets || []).join(" "),
        })));
        break;
      case "certifications":
        details.certifications.push(...items.map((item) => item.title).filter(Boolean));
        break;
      default: {
        const paragraphs = [content.text, ...items.map((item) => [item.title, item.subtitle, item.date].filter(Boolean).join(" · "))].filter(Boolean);
        const bullets = items.flatMap((item) => item.bullets || []);
        if (paragraphs.length || bullets.length) details.custom_sections.push({ title: title || section_type, paragraphs, bullets });
      }
    }
  }
  details.skills = Array.from(new Set(details.skills));
  return details;
}
