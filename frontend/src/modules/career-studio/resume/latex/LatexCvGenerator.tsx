"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import { apiJson, resolveApiBaseUrl } from "@/lib/http/apiClient";
import { careerService } from "@/lib/services/careerService";
import type { Resume } from "../../shared/types";
import { downloadBlob } from "../../shared/exportUtils";
import type { CvDetails, CvJsonEnvelope, LatexCvResult, LatexDiagnostic, LatexTemplateInfo, ParsedCvModel } from "./types";
import { fromProfileSections, toProfileSections } from "./profileSections";
import { Button, Card, Chip, Icon, KV } from "./controls";
import PdfPreview from "./PdfPreview";
import "./latex-cv.css";

const endpoint = () => resolveApiBaseUrl() ? "/career/latex-cv" : "/api/career-latex";
const request = (body: Record<string, unknown>) =>
  apiJson<LatexCvResult>(endpoint(), { method: "POST", body: JSON.stringify(body) });

type Props = {
  profiles: Resume[];
  showToast: (message: string, type?: "success" | "error") => void;
  onProfilesChanged: () => Promise<void>;
};

type EditorMode = "form" | "json" | "tex";
type PreviewTab = "pages" | "html" | "parsed";

const EMPTY_DETAILS: CvDetails = {
  name: "",
  title: "",
  email: "",
  phone: "",
  location: "",
  links: {},
  summary: "",
  skills: [],
  skills_grouped: {},
  experience: [],
  projects: [],
  education: [],
  certifications: [],
  custom_sections: [],
  one_page: false,
  base_font: 10,
  margin: 0.5,
};

function copyText(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      resolve();
    } catch (err) {
      reject(err);
    }
  });
}

function splitLines(s: string): string[] {
  return s.split("\n").map((x) => x.trim()).filter(Boolean);
}

function splitCsv(s: string): string[] {
  return s.split(",").map((x) => x.trim()).filter(Boolean);
}

export default function LatexCvGenerator({ profiles, showToast, onProfilesChanged }: Props) {
  const [editorMode, setEditorMode] = useState<EditorMode>("form");
  const [templates, setTemplates] = useState<LatexTemplateInfo[]>([]);
  const [profileId, setProfileId] = useState("");
  const [templateId, setTemplateId] = useState("classic");
  const [accent, setAccent] = useState("#1F6FEB");
  const [outputName, setOutputName] = useState("my-cv");
  const [details, setDetails] = useState<CvDetails>(EMPTY_DETAILS);
  const [skillsText, setSkillsText] = useState("");
  const [jsonText, setJsonText] = useState("");
  const [jsonEdited, setJsonEdited] = useState(false);
  const [sampleJson, setSampleJson] = useState<CvJsonEnvelope | null>(null);
  const [tex, setTex] = useState("");

  const [diagnostics, setDiagnostics] = useState<LatexDiagnostic[]>([]);
  const [parsedPreview, setParsedPreview] = useState<ParsedCvModel | null>(null);
  const [result, setResult] = useState<LatexCvResult | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewTab>("pages");
  const [loadingTpl, setLoadingTpl] = useState(false);
  const [validating, setValidating] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const gutterRef = useRef<HTMLPreElement | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  const lineCount = useMemo(() => tex.split("\n").length, [tex]);
  const lineNumbers = useMemo(
    () => Array.from({ length: lineCount }, (_, i) => String(i + 1)).join("\n"),
    [lineCount]
  );

  const jumpToLine = useCallback(
    (lineNum: number) => {
      setEditorMode("tex");
      requestAnimationFrame(() => {
        const el = editorRef.current;
        if (!el) return;
        const lines = tex.split("\n");
        const targetIdx = Math.max(0, Math.min(lines.length - 1, lineNum - 1));
        const startOffset = lines.slice(0, targetIdx).reduce((acc, l) => acc + l.length + 1, 0);
        const endOffset = startOffset + (lines[targetIdx]?.length || 0);
        el.focus();
        el.setSelectionRange(startOffset, endOffset);
        el.scrollTop = Math.max(0, targetIdx * 20 - el.clientHeight / 3);
      });
    },
    [tex]
  );


  const [pdfUrl, setPdfUrl] = useState<string>();

  useEffect(() => {
    let active = true;
    apiJson<{ templates: LatexTemplateInfo[]; sample: CvJsonEnvelope }>(endpoint())
      .then(({ templates, sample }) => {
        if (active) {
          setTemplates(templates);
          setSampleJson(sample);
        }
      })
      .catch((error: Error) => {
        if (active) showToast(error.message, "error");
      });
    return () => { active = false; };
  }, [showToast]);

  useEffect(() => {
    if (!result?.pdf_base64) {
      setPdfUrl(undefined);
      return;
    }
    const bytes = Uint8Array.from(atob(result.pdf_base64), (character) => character.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    setPdfUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  const loadFile = async (file?: File) => {
    if (!file || busy) return;
    if (!/\.(tex|txt|json)$/i.test(file.name) || file.size > 500_000) {
      showToast("Choose a .tex, .txt, or .json file under 500 KB.", "error");
      return;
    }
    try {
      const text = await file.text();
      if (/\.json$/i.test(file.name)) {
        setJsonText(text);
        setJsonEdited(true);
        setEditorMode("json");
      } else {
        setTex(text);
        setEditorMode("tex");
      }
      setOutputName(file.name.replace(/\.[^.]+$/, ""));
      setResult(null);
      setDiagnostics([]);
      setParsedPreview(null);
      showToast("Loaded " + file.name);
    } catch {
      showToast("Could not read this file.", "error");
    }
  };

  const syncEnvelopeJson = useCallback(
    (d: CvDetails, tid: string, hexAccent: string, stem: string) => {
      const env: CvJsonEnvelope = {
        template_id: tid,
        accent_color: hexAccent.replace("#", "") || "1F6FEB",
        name_stem: stem || undefined,
        details: d,
      };
      setJsonText(JSON.stringify(env, null, 2));
      setJsonEdited(false);
    },
    []
  );

  const applyDetails = useCallback(
    (next: CvDetails, tid = templateId, hexAccent = accent, stem = outputName) => {
      setDetails(next);
      setSkillsText((next.skills || []).join(", "));
      syncEnvelopeJson(next, tid, hexAccent, stem);
    },
    [templateId, accent, outputName, syncEnvelopeJson]
  );

  const loadTemplate = async () => {
    setLoadingTpl(true);
    try {
      const response = await request({ action: "template", template_id: templateId, accent_color: accent });
      setTex(response.tex || "");
      setResult(null);
      setDiagnostics(response.diagnostics);
      setParsedPreview(response.parsed_cv);
      applyDetails(response.details);
      setEditorMode("form");
      showToast("Loaded the starter template with sample content.");
    } catch (error) {
      showToast((error as Error).message, "error");
    } finally {
      setLoadingTpl(false);
    }
  };

  const handleCopySampleJson = useCallback(async () => {
    try {
      if (!sampleJson) throw new Error("The sample is still loading.");
      const sample = sampleJson;
      await copyText(JSON.stringify(sample, null, 2));
      showToast("Sample JSON copied to clipboard");
    } catch (e) {
      showToast(`Copy failed: ${(e as Error).message}`);
    }
  }, [sampleJson, showToast]);

  const handleLoadSampleJson = useCallback(async () => {
    try {
      if (!sampleJson) throw new Error("The sample is still loading.");
      const sample = sampleJson;
      setTemplateId(sample.template_id || "classic");
      setAccent("#" + (sample.accent_color || "1F6FEB"));
      setOutputName(sample.name_stem || "alex-mercer-cv");
      applyDetails(sample.details, sample.template_id, "#" + sample.accent_color, sample.name_stem || "alex-mercer-cv");
      setEditorMode("json");
      showToast("Loaded sample JSON");
    } catch (e) {
      showToast(`Load sample failed: ${(e as Error).message}`);
    }
  }, [sampleJson, applyDetails, showToast]);

  const parseJsonPayload = useCallback((): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(jsonText) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("JSON must be an object");
      return parsed;
    } catch (e) {
      showToast(`Invalid JSON: ${(e as Error).message}`);
      return null;
    }
  }, [jsonText, showToast]);

  const handleApplyJsonToForm = async () => {
    const cv = parseJsonPayload();
    if (!cv) return;
    setValidating(true);
    try {
      const response = await request({ action: "from-json", cv, preview_only: true });
      setDiagnostics(response.diagnostics);
      if (!response.valid) {
        showToast("Check the LaTeX diagnostics.", "error");
        return;
      }
      const id = templates.some((item) => item.id === cv.template_id) ? String(cv.template_id) : "classic";
      const color = "#" + response.parsed_cv.accent_color;
      const name = typeof cv.name_stem === "string" ? cv.name_stem : outputName;
      setTemplateId(id);
      setAccent(color);
      setOutputName(name);
      applyDetails(response.details, id, color, name);
      setTex(response.tex || "");
      setParsedPreview(response.parsed_cv);
      setResult(null);
      setEditorMode("form");
      showToast("Applied JSON to the form.");
    } catch (error) {
      showToast((error as Error).message, "error");
    } finally {
      setValidating(false);
    }
  };

  const loadProfile = async () => {
    if (!profileId) return;
    setLoadingTpl(true);
    try {
      const profile = await careerService.getProfile(profileId);
      const imported = fromProfileSections(profile.sections);
      applyDetails({ ...EMPTY_DETAILS, ...imported });
      setEditorMode("form");
      setTex("");
      setResult(null);
      setParsedPreview(null);
      setDiagnostics([]);
      showToast("Loaded " + profile.title + ".");
    } catch (error) {
      showToast((error as Error).message, "error");
    } finally {
      setLoadingTpl(false);
    }
  };

  const analyzeTex = async (syncForm = false) => {
    setValidating(true);
    try {
      const response = await request({ action: "validate", tex });
      setResult(null);
      setDiagnostics(response.diagnostics);
      setParsedPreview(response.valid ? response.parsed_cv : null);
      if (!response.valid) {
        showToast("Check the LaTeX diagnostics.", "error");
        return;
      }
      if (syncForm) {
        applyDetails(response.details);
        setAccent("#" + response.parsed_cv.accent_color);
        setEditorMode("form");
      }
      setPreviewTab("parsed");
      showToast(syncForm ? "LaTeX copied into the form." : "LaTeX validation passed.");
    } catch (error) {
      showToast((error as Error).message, "error");
    } finally {
      setValidating(false);
    }
  };

  const payloadFor = (mode: EditorMode) => {
    if (mode === "tex") return { action: "generate", tex, name: outputName.trim() };
    const cv: Record<string, unknown> | null = mode === "json" ? parseJsonPayload() : {
      template_id: templateId,
      accent_color: accent,
      details: { ...details, skills: splitCsv(skillsText) },
    };
    return cv && { action: "from-json", cv, name: typeof cv.name_stem === "string" ? cv.name_stem : outputName.trim() };
  };

  const handleGenerate = async (mode = editorMode) => {
    if (busy) return;
    const payload = payloadFor(mode);
    if (!payload) return;
    setGenerating(true);
    setResult(null);
    try {
      const response = await request(payload);
      setDiagnostics(response.diagnostics);
      setParsedPreview(response.valid ? response.parsed_cv : null);
      if (!response.valid) {
        showToast("Check the LaTeX diagnostics.", "error");
        return;
      }
      setResult(response);
      if (response.tex && mode !== "tex") setTex(response.tex);
      setPreviewTab("pages");
      showToast("Generated a " + response.page_count + "-page CV.");
    } catch (error) {
      showToast((error as Error).message, "error");
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveProfile = async () => {
    const payload = payloadFor(editorMode);
    if (!payload) return;
    setSavingProfile(true);
    try {
      let profileDetails = { ...details, skills: splitCsv(skillsText) };
      if (editorMode !== "form") {
        const response = await request(editorMode === "tex"
          ? { action: "validate", tex }
          : { ...payload, preview_only: true });
        setDiagnostics(response.diagnostics);
        if (!response.valid) {
          showToast("Fix the LaTeX errors before saving.", "error");
          return;
        }
        profileDetails = response.details;
      }
      const sections = toProfileSections(profileDetails);
      if (!sections.length) {
        showToast("Enter CV details before saving a profile.", "error");
        return;
      }
      const profile = await careerService.createProfileFromImport(
        { source: "json", sections }, profileDetails.name || outputName.trim() || "LaTeX CV"
      );
      await onProfilesChanged();
      showToast('Saved "' + profile.title + '" to Profiles.');
    } catch (error) {
      showToast((error as Error).message, "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUploadTex = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    void loadFile(file);
  };

  const handleDownloadJson = () => {
    const model = result?.parsed_cv || parsedPreview;
    if (model) downloadBlob(new Blob([JSON.stringify(model, null, 2)], { type: "application/json" }), (result?.stem || "cv") + ".json");
  };

  const updateForm = (patch: Partial<CvDetails>) => {
    const next = { ...details, ...patch };
    setDetails(next);
  };

  const updateLink = (key: string, val: string) => {
    const links = { ...details.links };
    if (val.trim()) links[key] = val;
    else delete links[key];
    updateForm({ links });
  };

  const syncScroll = () => {
    if (gutterRef.current && editorRef.current) {
      gutterRef.current.scrollTop = editorRef.current.scrollTop;
    }
  };

  const onEditorKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void handleGenerate("tex");
    }
  };

  const activeParsed = result?.parsed_cv || parsedPreview;
  const busy = loadingTpl || validating || generating || savingProfile;

  return (
    <div className="lcv">
      <Card>
        <div className="lcv-toolbar">
          {profiles.length > 0 && (
            <div className="lcv-field">
              <label htmlFor="lcv-profile">Career Studio profile</label>
              <div className="flex flex-wrap gap-2">
                <select id="lcv-profile" value={profileId} onChange={(event) => setProfileId(event.target.value)}>
                  <option value="">Choose a profile</option>
                  {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.title}</option>)}
                </select>
                <Button size="sm" variant="ghost" disabled={!profileId || busy} onClick={() => void loadProfile()}>
                  Load Profile
                </Button>
              </div>
            </div>
          )}
          <div className="lcv-field">
            <label htmlFor="lcv-tpl">Starter Template</label>
            <select
              id="lcv-tpl"
              value={templateId}
              onChange={(e) => {
                const next = e.target.value;
                setTemplateId(next);
              }}
            >
              {(templates.length ? templates : [{ id: "classic", name: "Classic ATS", description: "", tags: [] }]).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lcv-field lcv-accent">
            <label htmlFor="lcv-accent">Accent</label>
            <input
              id="lcv-accent"
              type="color"
              value={accent}
              onChange={(e) => {
                setAccent(e.target.value);
              }}
            />
          </div>

          <div className="lcv-field">
            <label htmlFor="lcv-name">File name</label>
            <input
              id="lcv-name"
              type="text"
              value={outputName}
              onChange={(e) => setOutputName(e.target.value)}
              placeholder="my-cv"
            />
          </div>

          <div className="lcv-toolbar-actions">
            <Button
              size="sm"
              variant="ghost"
              loading={loadingTpl} disabled={busy}
              onClick={() => void loadTemplate()}
              title="Replace the editor contents with this template’s sample CV"
            >
              <Icon name="refresh" size={14} /> Load Starter
            </Button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".tex,.txt,.json"
              onChange={handleUploadTex}
              style={{ display: "none" }}
            />
            <Button size="sm" variant="ghost" onClick={() => fileInputRef.current?.click()}>
              <Icon name="plus" size={14} /> Upload .tex or JSON
            </Button>

            <Button size="sm" variant="ghost" loading={savingProfile} disabled={busy} onClick={() => void handleSaveProfile()}>
              <Icon name="briefcase" size={14} /> Save as Profile
            </Button>

            <Button loading={generating} disabled={busy} onClick={() => void handleGenerate()}>
              <Icon name="spark" size={15} /> Generate CV
            </Button>
          </div>
        </div>

      </Card>

      <div
        className="lcv-split"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(event) => { event.preventDefault(); void loadFile(event.dataTransfer.files[0]); }}
      >
        <div className="lcv-editor-col">
          <Card
            title="CV input"
            action={
              <div className="lcv-mode-tabs" role="group" aria-label="Input format">
                <button
                  type="button"
                  aria-pressed={editorMode === "form"}
                  className={`lcv-tab ${editorMode === "form" ? "active" : ""}`}
                  onClick={() => setEditorMode("form")}
                >
                  Form Builder
                </button>
                <button
                  type="button"
                  aria-pressed={editorMode === "json"}
                  className={`lcv-tab ${editorMode === "json" ? "active" : ""}`}
                  onClick={() => {
                    if (!jsonEdited) syncEnvelopeJson({ ...details, skills: splitCsv(skillsText) }, templateId, accent, outputName);
                    setEditorMode("json");
                  }}
                >
                  JSON
                </button>
                <button
                  type="button"
                  aria-pressed={editorMode === "tex"}
                  className={`lcv-tab ${editorMode === "tex" ? "active" : ""}`}
                  onClick={() => setEditorMode("tex")}
                >
                  LaTeX (.tex)
                </button>
              </div>
            }
          >
            {editorMode === "form" && (
              <div className="lcv-form">
                <div className="lcv-form-sec">
                  <h4>Identity & Contact</h4>
                  <div className="lcv-grid-2">
                    <div>
                      <label><span>Full Name</span>
                      <input type="text" value={details.name} onChange={(e) => updateForm({ name: e.target.value })} placeholder="Alex Mercer" /></label>
                    </div>
                    <div>
                      <label><span>Headline / Target Role</span>
                      <input type="text" value={details.title} onChange={(e) => updateForm({ title: e.target.value })} placeholder="Senior Software & AI Engineer" /></label>
                    </div>
                    <div>
                      <label><span>Email</span>
                      <input type="text" value={details.email} onChange={(e) => updateForm({ email: e.target.value })} placeholder="alex@example.com" /></label>
                    </div>
                    <div>
                      <label><span>Phone</span>
                      <input type="text" value={details.phone} onChange={(e) => updateForm({ phone: e.target.value })} placeholder="+44 7700 900123" /></label>
                    </div>
                    <div>
                      <label><span>Location</span>
                      <input type="text" value={details.location} onChange={(e) => updateForm({ location: e.target.value })} placeholder="London, UK" /></label>
                    </div>
                    <div>
                      <label><span>LinkedIn URL</span>
                      <input type="text" value={details.links?.linkedin || ""} onChange={(e) => updateLink("linkedin", e.target.value)} placeholder="https://linkedin.com/in/..." /></label>
                    </div>
                    <div>
                      <label><span>GitHub URL</span>
                      <input type="text" value={details.links?.github || ""} onChange={(e) => updateLink("github", e.target.value)} placeholder="https://github.com/..." /></label>
                    </div>
                    <div>
                      <label><span>Website / Portfolio</span>
                      <input type="text" value={details.links?.website || ""} onChange={(e) => updateLink("website", e.target.value)} placeholder="https://..." /></label>
                    </div>
                  </div>
                </div>

                <div className="lcv-form-sec">
                  <label><span>Professional summary</span>
                  <textarea
                    rows={3}
                    value={details.summary}
                    onChange={(e) => updateForm({ summary: e.target.value })}
                    placeholder="Concise summary of experience, core technologies, and measurable impact..."
                  /></label>
                </div>

                <div className="lcv-form-sec">
                  <label><span>Skills, comma-separated</span>
                  <input
                    type="text"
                    value={skillsText}
                    onChange={(e) => {
                      setSkillsText(e.target.value);
                      updateForm({ skills: splitCsv(e.target.value), skills_grouped: {} });
                    }}
                    placeholder="Python, TypeScript, React, FastAPI, RAG, LLM, Docker, Kubernetes"
                  /></label>
                </div>

                <div className="lcv-form-sec">
                  <div className="lcv-sec-head">
                    <h4>Experience ({details.experience.length})</h4>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        updateForm({
                          experience: [
                            ...details.experience,
                            { role: "", company: "", location: "", start: "", end: "Present", bullets: [""] },
                          ],
                        })
                      }
                    >
                      <Icon name="plus" size={13} /> Add Role
                    </Button>
                  </div>
                  {details.experience.map((exp, idx) => (
                    <div key={idx} className="lcv-item-card">
                      <div className="lcv-item-head">
                        <b>Role #{idx + 1}</b>
                        <button
                          type="button"
                          className="lcv-rm-btn"
                          onClick={() =>
                            updateForm({ experience: details.experience.filter((_, i) => i !== idx) })
                          }
                        >
                          Remove
                        </button>
                      </div>
                      <div className="lcv-grid-2">
                        <input
                          type="text"
                          value={exp.role}
                          placeholder="Job Title"
                          onChange={(e) => {
                            const next = [...details.experience];
                            next[idx] = { ...exp, role: e.target.value };
                            updateForm({ experience: next });
                          }}
                        />
                        <input
                          type="text"
                          value={exp.company}
                          placeholder="Company"
                          onChange={(e) => {
                            const next = [...details.experience];
                            next[idx] = { ...exp, company: e.target.value };
                            updateForm({ experience: next });
                          }}
                        />
                        <input
                          type="text"
                          value={exp.location}
                          placeholder="Location"
                          onChange={(e) => {
                            const next = [...details.experience];
                            next[idx] = { ...exp, location: e.target.value };
                            updateForm({ experience: next });
                          }}
                        />
                        <div className="lcv-grid-2">
                          <input
                            type="text"
                            value={exp.start}
                            placeholder="Start (e.g. 03/2023)"
                            onChange={(e) => {
                              const next = [...details.experience];
                              next[idx] = { ...exp, start: e.target.value };
                              updateForm({ experience: next });
                            }}
                          />
                          <input
                            type="text"
                            value={exp.end}
                            placeholder="End (Present)"
                            onChange={(e) => {
                              const next = [...details.experience];
                              next[idx] = { ...exp, end: e.target.value };
                              updateForm({ experience: next });
                            }}
                          />
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        value={exp.bullets.join("\n")}
                        aria-label="Impact bullets, one per line"
                        placeholder="Impact bullets (one per line)..."
                        onChange={(e) => {
                          const next = [...details.experience];
                          next[idx] = { ...exp, bullets: e.target.value.split("\n") };
                          updateForm({ experience: next });
                        }}
                      />
                    </div>
                  ))}
                </div>

                <div className="lcv-form-sec">
                  <div className="lcv-sec-head">
                    <h4>Projects ({details.projects.length})</h4>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        updateForm({
                          projects: [...details.projects, { name: "", skills: [], bullets: [""] }],
                        })
                      }
                    >
                      <Icon name="plus" size={13} /> Add Project
                    </Button>
                  </div>
                  {details.projects.map((proj, idx) => (
                    <div key={idx} className="lcv-item-card">
                      <div className="lcv-item-head">
                        <b>Project #{idx + 1}</b>
                        <button
                          type="button"
                          className="lcv-rm-btn"
                          onClick={() => updateForm({ projects: details.projects.filter((_, i) => i !== idx) })}
                        >
                          Remove
                        </button>
                      </div>
                      <input
                        type="text"
                        value={proj.name}
                        aria-label="Project name"
                        placeholder="Project Name"
                        onChange={(e) => {
                          const next = [...details.projects];
                          next[idx] = { ...proj, name: e.target.value };
                          updateForm({ projects: next });
                        }}
                      />
                      <textarea
                        rows={2}
                        value={proj.bullets.join("\n")}
                        aria-label="Project bullets, one per line"
                        placeholder="Project bullets (one per line)..."
                        onChange={(e) => {
                          const next = [...details.projects];
                          next[idx] = { ...proj, bullets: e.target.value.split("\n") };
                          updateForm({ projects: next });
                        }}
                      />
                    </div>
                  ))}
                </div>

                <div className="lcv-form-sec">
                  <div className="lcv-sec-head">
                    <h4>Education ({details.education.length})</h4>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        updateForm({
                          education: [...details.education, { degree: "", institution: "", dates: "", score: "" }],
                        })
                      }
                    >
                      <Icon name="plus" size={13} /> Add Education
                    </Button>
                  </div>
                  {details.education.map((ed, idx) => (
                    <div key={idx} className="lcv-item-card">
                      <div className="lcv-item-head">
                        <b>Education #{idx + 1}</b>
                        <button
                          type="button"
                          className="lcv-rm-btn"
                          onClick={() => updateForm({ education: details.education.filter((_, i) => i !== idx) })}
                        >
                          Remove
                        </button>
                      </div>
                      <div className="lcv-grid-2">
                        <input
                          type="text"
                          value={ed.degree}
                          placeholder="Degree"
                          onChange={(e) => {
                            const next = [...details.education];
                            next[idx] = { ...ed, degree: e.target.value };
                            updateForm({ education: next });
                          }}
                        />
                        <input
                          type="text"
                          value={ed.institution}
                          placeholder="Institution"
                          onChange={(e) => {
                            const next = [...details.education];
                            next[idx] = { ...ed, institution: e.target.value };
                            updateForm({ education: next });
                          }}
                        />
                        <input
                          type="text"
                          value={ed.dates}
                          placeholder="Dates (e.g. 2018 -- 2022)"
                          onChange={(e) => {
                            const next = [...details.education];
                            next[idx] = { ...ed, dates: e.target.value };
                            updateForm({ education: next });
                          }}
                        />
                        <input
                          type="text"
                          value={ed.score}
                          placeholder="Score / GPA"
                          onChange={(e) => {
                            const next = [...details.education];
                            next[idx] = { ...ed, score: e.target.value };
                            updateForm({ education: next });
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="lcv-form-sec">
                  <label><span>Certifications, one per line</span>
                  <textarea
                    rows={2}
                    value={details.certifications.join("\n")}
                    onChange={(e) => updateForm({ certifications: splitLines(e.target.value) })}
                    placeholder="Microsoft Certified: Azure AI Engineer Associate (AI-102)"
                  /></label>
                </div>

                <div className="lcv-form-sec">
                  <div className="lcv-sec-head">
                    <h4>Custom Sections ({details.custom_sections.length})</h4>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        updateForm({
                          custom_sections: [...details.custom_sections, { title: "", paragraphs: [], bullets: [] }],
                        })
                      }
                    >
                      <Icon name="plus" size={13} /> Add Section
                    </Button>
                  </div>
                  {details.custom_sections.map((cs, idx) => (
                    <div key={idx} className="lcv-item-card">
                      <div className="lcv-item-head">
                        <b>Custom Section #{idx + 1}</b>
                        <button
                          type="button"
                          className="lcv-rm-btn"
                          onClick={() =>
                            updateForm({ custom_sections: details.custom_sections.filter((_, i) => i !== idx) })
                          }
                        >
                          Remove
                        </button>
                      </div>
                      <input
                        type="text"
                        value={cs.title}
                        aria-label="Section title"
                        placeholder="Section Title (e.g. Publications, Awards, Languages)"
                        onChange={(e) => {
                          const next = [...details.custom_sections];
                          next[idx] = { ...cs, title: e.target.value };
                          updateForm({ custom_sections: next });
                        }}
                      />
                      <textarea
                        rows={2}
                        aria-label="Section paragraphs, one per line"
                        value={cs.paragraphs.join("\n")}
                        placeholder="Paragraphs, one per line"
                        onChange={(event) => {
                          const next = [...details.custom_sections];
                          next[idx] = { ...cs, paragraphs: event.target.value.split("\n") };
                          updateForm({ custom_sections: next });
                        }}
                      />
                      <textarea
                        rows={2}
                        value={cs.bullets.join("\n")}
                        aria-label="Section bullets, one per line"
                        placeholder="Items / bullets (one per line)..."
                        onChange={(e) => {
                          const next = [...details.custom_sections];
                          next[idx] = { ...cs, bullets: e.target.value.split("\n") };
                          updateForm({ custom_sections: next });
                        }}
                      />
                    </div>
                  ))}
                </div>

                <div className="lcv-form-sec">
                  <div className="lcv-grid-3">
                    <div>
                      <label><span>Font Size (pt)</span>
                      <input
                        type="number"
                        step={0.5}
                        min={8}
                        max={13}
                        value={details.base_font ?? 10}
                        onChange={(e) => updateForm({ base_font: Number(e.target.value) || 10 })}
                      /></label>
                    </div>
                    <div>
                      <label><span>Margin (in)</span>
                      <input
                        type="number"
                        step={0.05}
                        min={0.3}
                        max={1.2}
                        value={details.margin ?? 0.5}
                        onChange={(e) => updateForm({ margin: Number(e.target.value) || 0.5 })}
                      /></label>
                    </div>
                    <div style={{ display: "flex", alignItems: "flex-end" }}>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={Boolean(details.one_page)}
                          onChange={(e) => updateForm({ one_page: e.target.checked })}
                        />
                        Compact layout
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {editorMode === "json" && (
              <div className="lcv-json-pane">
                <div className="lcv-json-actions">
                  <Button size="sm" variant="ghost" onClick={() => void handleCopySampleJson()}>
                    <Icon name="doc" size={14} /> Copy Sample JSON
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void handleLoadSampleJson()}>
                    <Icon name="refresh" size={14} /> Load Sample JSON
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleApplyJsonToForm()}>
                    <Icon name="arrow" size={14} /> Apply JSON → Form
                  </Button>
                  <Button size="sm" loading={generating} disabled={busy} onClick={() => void handleGenerate("json")}>
                    <Icon name="spark" size={14} /> Generate from JSON
                  </Button>
                </div>

                <textarea
                  className="lcv-json-textarea"
                  value={jsonText}
                  onChange={(e) => { setJsonText(e.target.value); setJsonEdited(true); }}
                  spellCheck={false}
                  aria-label="CV JSON payload editor"
                />

              </div>
            )}

            {editorMode === "tex" && (
              <>
                <div className="lcv-json-actions">
                  <Button size="sm" variant="ghost" loading={validating} disabled={busy} onClick={() => void analyzeTex()}>
                    <Icon name="check" size={14} /> Validate LaTeX
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void analyzeTex(true)}>
                    <Icon name="arrow" size={14} /> Sync LaTeX → Form
                  </Button>
                  <span className="muted small" style={{ marginLeft: "auto" }}>
                    {lineCount} lines · {tex.length.toLocaleString()} chars · Ctrl/⌘+Enter to generate
                  </span>
                </div>
                <div className="lcv-editor-wrap">
                  <pre ref={gutterRef} className="lcv-gutter" aria-hidden="true">
                    {lineNumbers}
                  </pre>
                  <textarea
                    ref={editorRef}
                    className="lcv-textarea"
                    value={tex}
                    onChange={(e) => setTex(e.target.value)}
                    onScroll={syncScroll}
                    onKeyDown={onEditorKeyDown}
                    spellCheck={false}
                    placeholder="Paste your LaTeX CV source here..."
                    aria-label="LaTeX CV source editor"
                  />
                </div>
              </>
            )}

            {diagnostics.length > 0 && (
              <div className="lcv-diags">
                {diagnostics.map((d, idx) => (
                  <div key={idx} className={`lcv-diag lcv-diag-${d.level}`}>
                    <span className="lcv-diag-badge">{d.level.toUpperCase()}</span>
                    <div className="lcv-diag-body">
                      <div>
                        {d.line ? (
                          <button
                            type="button"
                            onClick={() => jumpToLine(d.line!)}
                            style={{
                              background: "none",
                              border: "none",
                              padding: 0,
                              marginRight: 4,
                              fontWeight: 700,
                              color: "var(--accent)",
                              cursor: "pointer",
                              textDecoration: "underline",
                            }}
                            title={`Jump to line ${d.line}`}
                          >
                            Line {d.line}:
                          </button>
                        ) : null}
                        {d.message}
                      </div>
                      {d.hint && <div className="muted small">{d.hint}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="lcv-preview-col">
          <Card
            title={activeParsed?.name || "CV preview"}
            action={
              <div className="lcv-dl-row">
                {pdfUrl && (
                  <Button size="sm" href={pdfUrl} download={(result?.stem || "cv") + ".pdf"}>
                    <Icon name="download" size={14} /> PDF
                  </Button>
                )}
                {result?.tex && (
                  <Button size="sm" variant="ghost" onClick={() => downloadBlob(new Blob([result.tex], { type: "application/x-tex" }), result.stem + ".tex")}>
                    <Icon name="download" size={14} /> .tex
                  </Button>
                )}
                {activeParsed && (
                  <Button size="sm" variant="ghost" onClick={handleDownloadJson}>
                    <Icon name="download" size={14} /> JSON
                  </Button>
                )}
              </div>
            }
          >
            <div className="lcv-tabs" role="group" aria-label="Preview format">
              <button
                type="button"
                aria-pressed={previewTab === "pages"}
                className={`lcv-tab ${previewTab === "pages" ? "active" : ""}`}
                onClick={() => setPreviewTab("pages")}
              >
                PDF Pages {result?.page_count ? `(${result.page_count})` : ""}
              </button>
              <button
                type="button"
                aria-pressed={previewTab === "html"}
                className={`lcv-tab ${previewTab === "html" ? "active" : ""}`}
                onClick={() => setPreviewTab("html")}
              >
                HTML Preview
              </button>
              <button
                type="button"
                aria-pressed={previewTab === "parsed"}
                className={`lcv-tab ${previewTab === "parsed" ? "active" : ""}`}
                onClick={() => setPreviewTab("parsed")}
              >
                Parsed Structure & ATS
              </button>
            </div>

            {previewTab === "pages" && (
              pdfUrl ? (
                <PdfPreview key={pdfUrl} url={pdfUrl} pages={result?.page_count || 1} />
              ) : <p className="preview-placeholder">Generate a CV to preview the PDF here.</p>
            )}

            {previewTab === "html" && (
              result?.preview_html
                ? <iframe className="lcv-preview" title="CV HTML preview" srcDoc={result.preview_html} sandbox="" />
                : <p className="preview-placeholder">Generate a CV to preview the HTML here.</p>
            )}

            {previewTab === "parsed" &&
              (activeParsed ? (
                <div className="lcv-parsed">
                  <KV
                    rows={[
                      ["Name", activeParsed.name],
                      ["Headline", activeParsed.title],
                      ["Email", activeParsed.email],
                      ["Phone", activeParsed.phone],
                      ["Location", activeParsed.location],
                      [
                        "Page Layout",
                        `${activeParsed.page_size.toUpperCase()} · ${activeParsed.base_font}pt · ${activeParsed.margin}in margin`,
                      ],
                      [
                        "ATS Metrics",
                        `${activeParsed.stats.section_count} sections · ${activeParsed.stats.word_count} words · ${activeParsed.stats.bullet_count} bullets (${activeParsed.stats.quantified_bullets} quantified)`,
                      ],
                    ]}
                  />
                  {activeParsed.skills.length > 0 && (
                    <div style={{ marginTop: 14 }}>
                      <div className="small muted" style={{ fontWeight: 700, marginBottom: 6 }}>
                        EXTRACTED SKILLS ({activeParsed.skills.length})
                      </div>
                      <div className="chips">
                        {activeParsed.skills.map((s) => (
                          <Chip key={s} tone="accent">
                            {s}
                          </Chip>
                        ))}
                      </div>
                    </div>
                  )}
                  <div style={{ marginTop: 14 }}>
                    <div className="small muted" style={{ fontWeight: 700, marginBottom: 6 }}>
                      PARSED SECTIONS ({activeParsed.sections.length})
                    </div>
                    <div className="lcv-sec-list">
                      {activeParsed.sections.map((sec, idx) => (
                        <div key={idx} className="lcv-sec-pill">
                          <b>{String(sec.title || sec.type)}</b>
                          <span className="muted small"> · {String(sec.type)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="preview-placeholder">
                  <Icon name="doc" size={34} />
                  <p>Validate or generate a CV to inspect extracted sections and ATS metrics.</p>
                </div>
              ))}
          </Card>
        </div>
      </div>
    </div>
  );
}
