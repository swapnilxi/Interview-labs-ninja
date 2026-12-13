export interface LatexDiagnostic {
  level: "error" | "warning" | "info";
  message: string;
  line?: number | null;
  hint?: string;
}

export interface LatexTemplateInfo {
  id: string;
  name: string;
  description: string;
  tags: string[];
}

export interface ParsedCvStats {
  section_count: number;
  word_count: number;
  bullet_count: number;
  quantified_bullets: number;
  skills_count: number;
  has_email: boolean;
  has_phone: boolean;
  has_links: boolean;
}

export interface ParsedCvModel {
  name: string;
  title: string;
  contact: { text: string; url?: string | null }[];
  email: string;
  phone: string;
  location: string;
  links: Record<string, string>;
  accent_color: string;
  base_font: number;
  margin: number;
  page_size: string;
  sections: Array<Record<string, unknown>>;
  skills: string[];
  stats: ParsedCvStats;
}

export interface CvExperienceInput {
  role: string;
  company: string;
  location: string;
  start: string;
  end: string;
  bullets: string[];
}

export interface CvProjectInput {
  name: string;
  skills: string[];
  bullets: string[];
}

export interface CvEducationInput {
  degree: string;
  institution: string;
  dates: string;
  score: string;
}

export interface CvCustomSectionInput {
  title: string;
  paragraphs: string[];
  bullets: string[];
}

export interface CvDetails {
  name: string;
  title: string;
  email: string;
  phone: string;
  location: string;
  links: Record<string, string>;
  summary: string;
  skills: string[];
  skills_grouped: Record<string, string[]>;
  experience: CvExperienceInput[];
  projects: CvProjectInput[];
  education: CvEducationInput[];
  certifications: string[];
  custom_sections: CvCustomSectionInput[];
  section_order?: string[];
  include?: Record<string, boolean>;
  one_page?: boolean;
  base_font?: number;
  margin?: number;
}

export interface CvJsonEnvelope {
  template_id: string;
  accent_color: string;
  name_stem?: string;
  details: CvDetails;
}

export interface LatexCvResult {
  valid: boolean;
  diagnostics: LatexDiagnostic[];
  parsed_cv: ParsedCvModel;
  details: CvDetails;
  stem?: string;
  tex?: string;
  page_count?: number;
  pdf_base64?: string;
  preview_html?: string;
}
