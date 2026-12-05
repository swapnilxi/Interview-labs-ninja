# Leadership Lab content guide

Leadership Lab lives under **Labs → Learning Labs**, at `/leadership-lab`. The 90-day workbook currently ships with three published lessons and five practice scenarios. Unpublished days appear as Coming soon and do not earn completion.

## Catalogue contract

The source is [catalogue.json](frontend/src/modules/leadership-lab/content/catalogue.json). [catalogue.ts](frontend/src/modules/leadership-lab/catalogue.ts) defines and validates the contract. Every collection uses stable, globally unique IDs consisting of lowercase letters, digits, and hyphens, starting with a letter. Keep IDs stable after publication, even when titles or wording change. Every record requires a nonempty `title`.

| Field | Required record fields beyond `id` and `title` | Optional fields |
| --- | --- | --- |
| `phases` | `start`, `end` inclusive integers, `focus` string array. The ranges must cover days 1–90 exactly once. | |
| `competencies` | | |
| `lessons` | `day` unique integer within its phase, `phaseId`, `estimatedMinutes` positive integer, `competencies` array of competency IDs, `concept` text | `objective`, `framework`, `example`, `scenarioId`, `challenge`, `assessment` (open-ended prompt), `reflection` string array, `milestone` boolean, `sections` array of `{title, paragraphs: string[]}` |
| `scenarios` | `mode`, `context`, `dilemma`, `criteria` string array, `example` response text | `characters`, `constraints`, `choices` string arrays, `followUps` array of `{id, label, prompt}` |
| `assessments` | `prompt` | |
| `books` | `author` | `exercise` text |

The root requires `schemaVersion: "1.0.0"` and all six arrays. Supported scenario modes are `written`, `choice` (at least two choices), `branching` (one or more follow-ups), `role-play`, and `behavioral`. Branch IDs must be unique within a scenario. Exemplary answers and rubric guidance appear after submission. The assessment view uses the catalogue competencies with a 1–5 self-rating and optional evidence and commitment fields. Lesson steps with missing optional content are omitted.

Use optional sections for longer case studies, framework walkthroughs, and exercises expressed as paragraph content. Structured diagram rendering and automatically graded lesson quizzes are outside schema 1.0.0. Author only scenarios and examples that are safe to share with learners.

## Import

From `frontend/`, validate the current catalogue, then dry-run the incoming file before writing it.

```sh
node scripts/leadership-content.mjs
node scripts/leadership-content.mjs /path/to/incoming.json
node scripts/leadership-content.mjs /path/to/incoming.json --write
```

An import includes the schema version and only the collections being updated. It inserts or replaces complete records by ID and validates the merged catalogue before an atomic file replacement. Duplicate IDs and invalid cross-references stop the import. Applying the same input twice gives the same catalogue. To change phase boundaries, include the corresponding phase and lesson updates in the same file. Review the diff and deploy via the app’s normal build.

```json
{
  "schemaVersion": "1.0.0",
  "lessons": [
    {
      "id": "leadership-day-002",
      "day": 2,
      "phaseId": "lead-yourself",
      "title": "Listen Before Solving",
      "estimatedMinutes": 20,
      "competencies": ["communication", "empathy"],
      "concept": "Summarise the other person's constraints before offering a solution.",
      "challenge": "In one conversation, summarise what matters before offering advice.",
      "reflection": ["What changed once you checked your understanding?"]
    }
  ]
}
```

## Learner data

Both app backends create `leadership_records` in the existing app database on first use. Records are keyed by authenticated user ID, record kind, and stable ID. Progress, attempts and feedback, journal entries, assessments, reading notes, and bookmarks are separate from content. Imports update the catalogue file only. Saves are per record and use last-write-wins if a record is edited concurrently from two devices.

AI coaching uses the app’s configured text model when requested. If the provider fails or the browser times out, the saved response and static guide remain available. AI scores describe the practice response. Self-ratings and lesson completion are displayed separately.
