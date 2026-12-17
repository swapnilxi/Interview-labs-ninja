"""Skill aliases and categories ported from Job Automate."""

import re

SKILL_TAXONOMY: dict[str, list[str]] = {
    # Languages
    "Python": ["python"],
    "TypeScript": ["typescript", "type script"],
    "JavaScript": ["javascript", "java script", "es6", "node.js", "nodejs"],
    "Java": ["java"],
    "SQL": ["sql", "mysql", "postgresql", "postgres", "sqlite", "t-sql", "pl/sql"],
    "C++": ["c++", "cpp"],
    "C#": ["c#", "csharp", ".net", "dotnet"],
    "Go": ["golang", "go lang"],
    "Rust": ["rust"],
    "Kotlin": ["kotlin"],
    "Scala": ["scala"],
    "Bash": ["bash", "shell scripting"],
    # Frontend / full stack
    "React": ["react", "reactjs", "react.js", "react native"],
    "Next.js": ["next.js", "nextjs", "next js"],
    "Angular": ["angular", "angularjs"],
    "Vue": ["vue", "vue.js", "vuejs"],
    "Redux": ["redux"],
    "HTML/CSS": ["html", "css", "tailwind", "sass", "ui/ux", "ui ux"],
    "Spring Boot": ["spring boot", "springboot", "spring framework", "spring security",
                    "spring batch", "spring cloud", "spring mvc"],
    "FastAPI": ["fastapi", "fast api"],
    "Django": ["django"],
    "Flask": ["flask"],
    "Node.js": ["node.js", "nodejs", "express.js", "expressjs", "nestjs", "nest.js"],
    "GraphQL": ["graphql"],
    "REST APIs": ["rest api", "rest apis", "restful", "rest"],
    "Microservices": ["microservices", "micro-services", "microservice"],
    # AI / ML / GenAI
    "PyTorch": ["pytorch", "torch"],
    "TensorFlow": ["tensorflow", "keras"],
    "scikit-learn": ["scikit-learn", "sklearn", "scikit learn"],
    "LLM": ["llm", "large language model", "large language models", "gpt", "chatgpt",
            "claude", "llama", "mistral", "gemini"],
    "GenAI": ["genai", "gen ai", "generative ai", "generative-ai"],
    "RAG": ["rag", "retrieval-augmented", "retrieval augmented", "retrieval-augmented generation"],
    "LangChain": ["langchain", "lang chain"],
    "LangGraph": ["langgraph", "lang graph"],
    "LlamaIndex": ["llamaindex", "llama index", "llama-index"],
    "Agentic AI": ["agentic", "ai agent", "ai agents", "multi-agent", "multi agent",
                   "autonomous agent", "agent orchestration"],
    "NLP": ["nlp", "natural language processing", "text classification", "ner"],
    "Computer Vision": ["computer vision", "opencv", "open cv", "image processing",
                        "yolo", "object detection", "segmentation", "ocr"],
    "Embeddings": ["embedding", "embeddings", "vector embedding", "sentence-transformers"],
    "Vector DB": ["vector database", "vector db", "pgvector", "pinecone", "weaviate",
                  "faiss", "milvus", "chroma", "qdrant", "ann indexing", "ivfflat"],
    "Azure OpenAI": ["azure openai", "azure ai foundry", "azure ai", "azure open ai",
                     "cognitive search", "azure ai search"],
    "Gemini Vision": ["gemini vision", "gemini"],
    "CoreML": ["coreml", "core ml"],
    "MLOps": ["mlops", "ml ops", "mlflow", "model serving", "model deployment",
              "kubeflow", "sagemaker"],
    "Prompt Engineering": ["prompt engineering", "prompt design", "prompt optimization"],
    "Fine-tuning": ["fine-tuning", "fine tuning", "finetuning", "lora", "qlora", "rlhf"],
    "Hugging Face": ["hugging face", "huggingface", "transformers"],
    # Data
    "Pandas": ["pandas", "numpy"],
    "Spark": ["spark", "pyspark", "apache spark"],
    "Kafka": ["kafka", "apache kafka", "event streaming"],
    "Airflow": ["airflow", "apache airflow"],
    "dbt": ["dbt"],
    "Snowflake": ["snowflake"],
    "Databricks": ["databricks"],
    "Redis": ["redis"],
    "MongoDB": ["mongodb", "mongo db", "nosql"],
    "Elasticsearch": ["elasticsearch", "elastic search", "opensearch"],
    # Cloud / DevOps
    "Azure": ["azure", "azure functions", "azure aks", "aks", "azure monitor",
              "key vault", "azure devops"],
    "AWS": ["aws", "amazon web services", "aws ecs", "ecs", "ec2", "s3", "lambda",
            "sagemaker", "cloudformation"],
    "GCP": ["gcp", "google cloud", "google cloud platform", "bigquery", "vertex ai"],
    "Docker": ["docker", "containerization", "containers"],
    "Kubernetes": ["kubernetes", "k8s", "helm", "eks", "aks", "gke"],
    "Terraform": ["terraform", "infrastructure as code", "iac", "pulumi"],
    "CI/CD": ["ci/cd", "ci cd", "cicd", "jenkins", "github actions", "gitlab ci",
              "circleci", "continuous integration", "continuous delivery"],
    "Observability": ["opentelemetry", "observability", "prometheus", "grafana",
                      "datadog", "azure monitor", "splunk", "tracing"],
    "Linux": ["linux", "unix"],
    "Git": ["git", "github", "gitlab", "version control"],
    # Concepts / practices
    "System Design": ["system design", "distributed systems", "scalability",
                      "high availability", "load balancing", "rate limiter",
                      "circuit breaker", "lru cache", "caching",
                      "event-driven", "event driven"],
    "DSA": ["data structures", "algorithms", "dsa", "dynamic programming",
            "graphs", "trees", "trie", "hashmap"],
    "Agile": ["agile", "scrum", "kanban", "sprint"],
    "Security": ["jwt", "oauth", "oauth2", "spring security", "authentication",
                 "authorization", "sso", "rbac"],
    "Testing": ["unit testing", "pytest", "junit", "jest", "tdd", "integration testing"],
}

# Category grouping for the profile skills section.
SKILL_CATEGORY: dict[str, str] = {}
_CATS = {
    "languages": ["Python", "TypeScript", "JavaScript", "Java", "SQL", "C++", "C#",
                  "Go", "Rust", "Kotlin", "Scala", "Bash"],
    "frontend_fullstack": ["React", "Next.js", "Angular", "Vue", "Redux", "HTML/CSS",
                           "Spring Boot", "FastAPI", "Django", "Flask", "Node.js",
                           "GraphQL", "REST APIs", "Microservices"],
    "ai_ml_genai": ["PyTorch", "TensorFlow", "scikit-learn", "LLM", "GenAI", "RAG",
                    "LangChain", "LangGraph", "LlamaIndex", "Agentic AI", "NLP",
                    "Computer Vision", "Embeddings", "Vector DB", "Azure OpenAI",
                    "Gemini Vision", "CoreML", "MLOps", "Prompt Engineering",
                    "Fine-tuning", "Hugging Face"],
    "data": ["Pandas", "Spark", "Kafka", "Airflow", "dbt", "Snowflake", "Databricks",
             "Redis", "MongoDB", "Elasticsearch"],
    "cloud_devops": ["Azure", "AWS", "GCP", "Docker", "Kubernetes", "Terraform",
                     "CI/CD", "Observability", "Linux", "Git"],
    "concepts": ["System Design", "DSA", "Agile", "Security", "Testing"],
}
for _cat, _skills in _CATS.items():
    for _s in _skills:
        SKILL_CATEGORY[_s] = _cat

def _compile_aliases() -> list[tuple[str, re.Pattern]]:
    out = []
    for canon, aliases in SKILL_TAXONOMY.items():
        for a in aliases:
            # Word-boundary match; escape regex chars in the alias.
            pat = re.compile(r"(?<![a-z0-9])" + re.escape(a.lower()) + r"(?![a-z0-9])")
            out.append((canon, pat))
    return out


_ALIAS_PATTERNS = _compile_aliases()


def extract_skills(text: str) -> set[str]:
    """Return the set of canonical skills mentioned in a blob of text."""
    if not text:
        return set()
    low = text.lower()
    found: set[str] = set()
    for canon, pat in _ALIAS_PATTERNS:
        if canon in found:
            continue
        if pat.search(low):
            found.add(canon)
    return found


def group_skills(skills) -> dict[str, list[str]]:
    grouped: dict[str, list[str]] = {c: [] for c in _CATS}
    for s in sorted(set(skills)):
        cat = SKILL_CATEGORY.get(s, "concepts")
        grouped.setdefault(cat, []).append(s)
    return {k: v for k, v in grouped.items() if v}
