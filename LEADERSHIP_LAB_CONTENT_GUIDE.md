# Leadership Lab content guide

Leadership Lab lives under **Labs → Learning Labs**, at `/leadership-lab`. The 90-day workbook ships with 90 lessons and 90 practice scenarios.

## Catalogue contract

The source is [catalogue.json](frontend/src/modules/leadership-lab/content/catalogue.json). [catalogue.ts](frontend/src/modules/leadership-lab/catalogue.ts) defines and validates the contract. Every collection uses stable, globally unique IDs consisting of lowercase letters, digits, and hyphens, starting with a letter. Keep IDs stable after publication, even when titles or wording change. Every record requires a nonempty `title`.

| Field | Required record fields beyond `id` and `title` | Optional fields |
| --- | --- | --- |
| `phases` | Inclusive integers `startDay` and `endDay` (also accepts `start` and `end`). Ranges must cover days 1–90 exactly once. | |
| `competencies` | | |
| `lessons` | `day` unique integer within its phase, `phaseId`, `estimatedMinutes` positive integer, `competencies` array of competency IDs, `concept` text | `objective`, `framework`, `example`, `scenarioId`, `challenge`, `assessment` (open-ended prompt), `reflection` string array, `milestone` boolean, `sections` array of `{title, paragraphs: string[]}` |
| `scenarios` | `mode`, `context`, `dilemma`, `criteria` string array, `example` response text | `characters`, `constraints`, `choices` string arrays, `followUps` array of `{id, label, prompt}` |
| `assessments` | `prompt` | |
| `books` | `author` | `exercise` text |

The stored file uses `schemaVersion: "1.0.0"`, `manifest.phases` and `readingList` instead of root-level `phases` and `books`. The table describes the fields used by the UI; the stored catalogue can also contain richer content such as competency levels and structured concepts. Supported scenario modes are `written`, `choice` (at least two choices), `branching` (one or more follow-ups), `role-play`, and `behavioral`. Branch IDs must be unique within a scenario. Exemplary answers and rubric guidance appear after submission. The assessment view uses the catalogue competencies with a 1–5 self-rating and optional evidence and commitment fields. Lesson steps with missing optional content are omitted.

Use optional sections for longer case studies, framework walkthroughs, and exercises expressed as paragraph content. Structured diagram rendering and automatically graded lesson quizzes are outside schema 1.0.0. Author only scenarios and examples that are safe to share with learners.

## Import

From `frontend/`, validate the current catalogue, then dry-run the incoming file before writing it.

```sh
node scripts/leadership-content.mjs
node scripts/leadership-content.mjs /path/to/incoming.json
node scripts/leadership-content.mjs /path/to/incoming.json --write
```

An import includes the schema version and only the collections being updated. It inserts new records or updates the supplied fields of existing records by ID. Omitted fields are retained; supplied arrays and objects replace the corresponding field rather than merging their contents. Imports may use `phases` or `manifest: { "phases": [...] }`, and `books` or `readingList`, but not both spellings for the same collection. The script validates the app’s normalized view, then writes the original rich format atomically only with `--write`. Duplicate IDs and invalid cross-references stop the import. Applying the same input twice gives the same catalogue. To change phase boundaries, include the corresponding phase and lesson updates in the same file. Run the importer regression tests with `node --test scripts/leadership-content.test.mjs`, review the diff, and deploy via the app’s normal build.

```json
{
  "schemaVersion": "1.0.0",
  "lessons": [
    {
      "id": "leadership-day-063",
      "sections": [
        {
          "title": "Release gate exercise",
          "paragraphs": ["Explain what evidence would change your release decision."]
        }
      ]
    }
  ]
}
```

## Learner data

Both app backends create `leadership_records` in the existing app database on first use. Records are keyed by authenticated user ID, record kind, and stable ID. Progress, attempts and feedback, journal entries, assessments, reading notes, and bookmarks are separate from content. Imports update the catalogue file only. Saves are per record and use last-write-wins if a record is edited concurrently from two devices.

AI coaching uses the app’s configured text model when requested. If the provider fails or the browser times out, the saved response and static guide remain available. AI scores describe the practice response. Self-ratings and lesson completion are displayed separately.
