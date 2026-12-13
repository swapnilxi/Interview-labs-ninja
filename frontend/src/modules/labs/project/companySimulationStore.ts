export type SimulationDifficulty = 'Intermediate' | 'Advanced' | 'Staff';

export interface SimulationCompany {
  id: string;
  name: string;
  tagline: string;
  description: string;
  accent: 'blue' | 'sky' | 'indigo' | 'emerald' | 'amber' | 'purple';
  isCustom?: boolean;
}

export interface SimulationTask {
  id: string;
  title: string;
  completed: boolean;
}

export interface CompanySimulationProject {
  id: string;
  companyId: string;
  title: string;
  summary: string;
  difficulty: SimulationDifficulty;
  estimatedHours: number;
  techStack: string[];
  tasks: SimulationTask[];
  linkedTodoProjectId?: number | null;
  linkedTodoProjectTitle?: string | null;
  isCustom?: boolean;
}

export interface CompanySimulationState {
  companies: SimulationCompany[];
  projects: CompanySimulationProject[];
}

const STORAGE_KEY = 'labninja.company-simulations.v1';

export const DEFAULT_SIMULATION_STATE: CompanySimulationState = {
  companies: [
    {
      id: 'microsoft',
      name: 'Microsoft',
      tagline: 'Enterprise Copilot & Azure AI',
      description:
        'Simulate building within Microsoft 365 and Azure environments. Master Semantic Kernel, Microsoft Graph API integration, and enterprise-grade hybrid retrieval with Azure AI Search.',
      accent: 'blue',
    },
    {
      id: 'apple',
      name: 'Apple',
      tagline: 'Apple Intelligence & Spatial Computing',
      description:
        'Simulate building on Apple platforms. Work with on-device CoreML quantization, App Intents schema routing, zero-telemetry privacy guarantees, and visionOS spatial perception agents.',
      accent: 'sky',
    },
  ],
  projects: [
    {
      id: 'ms-copilot-graph',
      companyId: 'microsoft',
      title: 'Enterprise Copilot with Semantic Kernel & Graph API',
      summary:
        'Build an enterprise M365 Copilot plugin using Semantic Kernel planners, Microsoft Graph permissions, and citation-grounded responses.',
      difficulty: 'Advanced',
      estimatedHours: 14,
      techStack: ['Semantic Kernel', 'Azure OpenAI', 'MS Graph', 'TypeScript'],
      tasks: [
        { id: 'ms-1-1', title: 'Design Graph API permission scopes & OBO token flow', completed: false },
        { id: 'ms-1-2', title: 'Implement Semantic Kernel native plugin for mail & calendar', completed: false },
        { id: 'ms-1-3', title: 'Add grounded citation checks and PII redaction filter', completed: false },
      ],
    },
    {
      id: 'ms-azure-rag',
      companyId: 'microsoft',
      title: 'Azure Hybrid RAG & Semantic Ranker Pipeline',
      summary:
        'Architect a multi-tenant hybrid search pipeline combining BM25, HNSW vector search, and L2 semantic reranking with ACL trimming.',
      difficulty: 'Staff',
      estimatedHours: 18,
      techStack: ['Azure AI Search', 'Python', 'FastAPI', 'HNSW'],
      tasks: [
        { id: 'ms-2-1', title: 'Build document chunker with ACL security metadata', completed: false },
        { id: 'ms-2-2', title: 'Configure hybrid BM25 + vector query with semantic ranker', completed: false },
        { id: 'ms-2-3', title: 'Run retrieval recall@10 and latency benchmark suite', completed: false },
      ],
    },
    {
      id: 'apple-coreml-intents',
      companyId: 'apple',
      title: 'On-Device CoreML Quantization & App Intents Router',
      summary:
        'Quantize a 3B instruction model to 4-bit palettized CoreML weights and wire deterministic App Intents tool routing with zero telemetry.',
      difficulty: 'Advanced',
      estimatedHours: 16,
      techStack: ['CoreML', 'Swift', 'App Intents', 'Metal'],
      tasks: [
        { id: 'ap-1-1', title: 'Benchmark FP16 vs 4-bit palettized latency & memory', completed: false },
        { id: 'ap-1-2', title: 'Define typed AppEntity & AppIntent schema for Siri/Spotlight', completed: false },
        { id: 'ap-1-3', title: 'Verify offline execution with zero network egress', completed: false },
      ],
    },
    {
      id: 'apple-visionos-agent',
      companyId: 'apple',
      title: 'visionOS Spatial Perception & Multimodal Assistant',
      summary:
        'Create a spatial assistant combining RealityKit scene anchors, gaze/pinch targeting, and low-latency on-device multimodal inference.',
      difficulty: 'Staff',
      estimatedHours: 20,
      techStack: ['visionOS', 'RealityKit', 'SwiftUI', 'ARKit'],
      tasks: [
        { id: 'ap-2-1', title: 'Map ARKit plane anchors to persistent spatial context', completed: false },
        { id: 'ap-2-2', title: 'Implement gaze + pinch disambiguation for voice commands', completed: false },
        { id: 'ap-2-3', title: 'Optimize frame budget under 90Hz thermal constraints', completed: false },
      ],
    },
  ],
};

export function loadSimulationState(): CompanySimulationState {
  if (typeof window === 'undefined') return DEFAULT_SIMULATION_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SIMULATION_STATE;
    const parsed = JSON.parse(raw) as Partial<CompanySimulationState>;
    const companies = Array.isArray(parsed.companies) && parsed.companies.length > 0
      ? parsed.companies
      : DEFAULT_SIMULATION_STATE.companies;
    const projects = Array.isArray(parsed.projects)
      ? parsed.projects
      : DEFAULT_SIMULATION_STATE.projects;
    return { companies, projects };
  } catch {
    return DEFAULT_SIMULATION_STATE;
  }
}

export function saveSimulationState(state: CompanySimulationState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}
