# Framecraft

Copy this folder into an existing app to embed the video studio, call its generation API, or render a storyboard. It also runs as a standalone Vite and Vercel app.

## Embed the studio

Use Node.js 22 for the API and tooling. Install this folder as a local dependency from the host project, adjusting the path where needed.

```sh
npm install ./framecraft
```

Add a container such as `<div id="video-studio"></div>` and mount the studio after it is available. The mount handles its own DOM and styles in a shadow root. Its responsive layout follows the width of the container.

```js
import {mountStudio} from '@framecraft/studio/browser';

const studio = mountStudio(document.querySelector('#video-studio'), {
  endpoint: '/api/video/studio'
});

// Register this with your host's component cleanup.
const unmount = () => studio.destroy();
```

The browser entry assumes a Vite-compatible build that supports raw text `?raw` imports and bundled font assets. Supply `fetcher(url, init)` in the mount options if your host needs to add authentication headers or use its own request wrapper. It returns a standard `Response`.

The mounted instance also exposes these methods:

- `getStoryboard()` returns a copy of the current storyboard.
- `loadStoryboard(story)` imports a storyboard into the preview.
- `plan(input)` calls the selected planning provider.
- `exportVideo(story, options)` returns `{blob, extension, story}`; the host decides where to save the file. Optional narration settings are `provider`, `voice`, `language`, and `key`. Pass `includeSound: true` to include a separate WAV Blob as `sound`.

## Wire the API

Mount the same endpoint you pass to the browser. Use the Node handler with Express or Vercel, or use the Web adapter in a Node-runtime route that accepts a Web `Request`.

```js
// Express
import studio from '@framecraft/studio/server';
app.post('/api/video/studio', studio);
```

```js
// Web Request/Response route, for example a Next.js route.js
import {handleStudioRequest} from '@framecraft/studio/server';
export const runtime = 'nodejs';
export const POST = handleStudioRequest;
```

For local Vite development use `framecraftApi({endpoint: '/api/video/studio'})` from `@framecraft/studio/vite` in the host's plugins. In production, route the endpoint through your server or serverless platform. If you configure shared provider keys, protect the route with your host's authentication and usage controls. See `.env.example` for provider variables.

The endpoint accepts POST JSON. The client entry point `@framecraft/studio/client` provides `createStudioClient({endpoint, fetcher})` for custom UIs. Its `plan(input)` returns storyboard JSON and `speech(input)` returns an audio Blob.

## Source map

| Path | Responsibility |
| --- | --- |
| `browser/mount.js` | UI state, preview playback, scene editing, and mount lifecycle |
| `browser/view.js` and `browser/styles.css.txt` | Dashboard markup and isolated styles |
| `browser/client.js` | Browser HTTP interface |
| `browser/narration.js` | Fetch scene speech and align scene durations to the audio |
| `browser/render.js` | Canvas drawing and scene timing |
| `browser/media.js` | Reference frame sampling and MP4 or WebM capture |
| `browser/project-export.js` and `browser/project-pages.js` | ZIP packaging and standalone HTML files |
| `browser/soundtrack.js` | Shared narration timing and WAV encoding |
| `shared/story.js` | Storyboard schema, normalization, import validation, and sample data |
| `server/studio.js` | Planning, narration, provider routing, and HTTP adapters |
| `server/vite.js` | Vite development and preview middleware |
| `scripts/render.mjs` | CLI rendering through the same browser implementation |

For renderer-only use, import `render(canvas, story, seconds)` from `@framecraft/studio/renderer` and `record(canvas, story, audioClips)` from `@framecraft/studio/media`. Both run in a browser. Call `prepareVideoFonts()` before drawing your first Hindi frame. Use `importStory(raw)` from `@framecraft/studio/story` to validate imported JSON.

## Run by itself

Use Node.js 22. From this folder, install the locked dependencies and start the dashboard.

```sh
npm ci
npm run dev
```

The sample preview and export work without credentials.

1. Configure provider keys in **Settings** or in the local environment. The dashboard defaults to DeepSeek thinking for planning and Sarvam Bulbul for Hindi narration. Choose Google Gemini for quick planning or reference clips. You can override a planning model ID in **Settings**.
2. Choose **Topic to video** for a short subject, **Script to video** to use your narration, **Prompt to video** for a creative brief, or **Reference to video** to start from an uploaded clip. Choose flat illustration, whiteboard, data dashboard, or kinetic typography, then set the aspect ratio, target duration, and language.
3. Generate, preview, edit individual scenes, and export. You can also download the storyboard JSON, import a previously authored storyboard, or generate narration for an imported storyboard.

Choose **English**, **Hindi**, or **Hinglish** under **Language**. Generated Hindi uses Devanagari. Hinglish mixes Devanagari Hindi with Latin-script English, and Sarvam’s **Auto** voice selects a bilingual Bulbul persona. In **Script to video**, paste your narration in the language you want spoken. Use `--language hinglish` for the CLI.

Reference clips are decoded in the browser. Up to four compressed frames are sent to a vision planner. With the default Sarvam model and a reference, planning switches to Token Factory’s GLM Flash vision model. Gemini and OpenAI also accept frames. Text-only models use the written brief, with the sampled colors applied by the renderer. The app generates a new storyboard and uses no audio track from the reference.

Narration is synthesized per scene by Sarvam Bulbul or OpenAI Speech. Sarvam’s Auto voice selects a language-matched Bulbul v4 Flash voice where available and uses Bulbul v3 for Malayalam and Odia. The renderer extends scenes when their narration runs longer than the target. Export records the animation and generated narration as MP4 where supported, with WebM as a fallback. Keep the tab visible until the download starts. **Export project** delivers a ZIP with the video, soundtrack, script, HTML player, assets, captions, and storyboard. See the [project file guide](#exported-project-files). Storyboard JSON stores the script and timing. Use **Generate voiceover** after importing it to produce audio.

Settings keys are held in page memory and sent through the backend only when making a provider request. A page refresh clears them. The app keeps project files through explicit downloads and imports.

Use **Save settings** to remember your default planning provider, model IDs, DeepSeek reasoning level, language, format, duration, and voiceover choices in this browser. You can override the provider, language, format, and duration for individual videos in **Studio**.

### Local creative workspace

Run the workspace launcher or start the app on the loopback interface with Node.js 22.13 or newer in the Node.js 22 series. The local workspace stores brands, versions, knowledge, assets, styles, feedback and video history in `.framecraft/workspace.sqlite`. The launcher puts that directory at the workspace root. Preserve it to retain these records. The workspace API accepts same-origin loopback requests. The hosted and embedded studio retain their existing planning and export APIs. A shared workspace deployment requires authenticated tenant and storage services.

- **Audio** generates a downloadable WAV using Sarvam or OpenAI. Paste up to 6,000 characters, select a language and voice, and preview the result.
- **Script** drafts narration from a topic or accepts a pasted script. Edit it directly, regenerate with optional revision notes, or undo the last rewrite. Use the current draft to generate a video or separate audio. **Edit full script** opens an existing storyboard's narration in the editor.
- Use **Additional context** when generating a video to specify the audience, tone, pacing, visual direction, or constraints. For a video based on your script, the context guides the storyboard while the script supplies the spoken words.
- **Video Editor** saves JPG, PNG and WebP images in `.framecraft/footage`. Select and order up to eight saved images, choose a vision planner and narrator, and generate a video. The planner receives up to four evenly sampled images. The rendered video uses all the selected originals in order. Preview, revise or export it in **Studio**. The editor also supports non-destructive timestamp cuts, center cropping, speed and volume for local MP4 and WebM footage, with FFmpeg and FFprobe installed. AI edit suggestions use the source metadata and your instructions.
- After generating a project, choose **Edit generated video** in **Studio** to render a copy with its current voiceover and open it in **Video Editor**. Keep the tab visible while recording. The storyboard remains available for scene and script edits.
- In **Video Editor**, use **AI edit scope** to trim an individual chunk of about 30 seconds with instructions measured from the start of that chunk. The AI receives only the chunk duration and your instructions. Source ranges outside the chunk, format, speed and volume are preserved. Use **Whole video** for project-wide changes.
- **Brand Factory** stores multiple brands and supports profile versions, duplication, archiving, a default brand, searchable assets and separate records for each brand. Add plain text, Markdown, DOCX or PDF knowledge. PDFs are sent to Gemini for extraction when selected. Review extracted content before saving it. Planning retrieves the most relevant passages from the selected brand with keyword matching.
- **Studio** supports automatic brand matching, manual selection and brand-free projects. Strict brands can set the aspect ratio, target duration and narration language. Spoken content may extend a scene. Other profile instructions guide the planner. Brand colours, available fonts, original logos and matched still images are used in the renderer. Branded storyboard exports include a versioned snapshot and relevant excerpts. Assets referenced by the snapshot live in the local workspace.
- **Research** looks up Wikipedia background material for approval, loads public YouTube metadata, and analyzes sampled frames from authorized local video uploads using a vision provider. You can supply a script or notes for analysis. References can yield an editable **Creative Styles** blueprint for script, visuals, audio and editing direction. Approved sources are included in planning and linked from the exported assets page when the planner cites them.
- **Research → Reference video folder** uses the same `reference-videos/` directory you see in the IDE. Add MP4, WebM or MOV files through the IDE or the UI. Refresh the folder after changes in the IDE. Preview, rename, archive or restore saved clips in the UI, and choose one to create a style blueprint. You can also pick a saved clip in **Studio → Reference to video**. Style analysis uses four frames with timestamps, the video dimensions and any notes you provide. Add notes when you want the blueprint to capture audio or pacing details.
- **Asset Finder** accepts a keyword, topic or script and groups results into images, video clips, audio and sound effects. Choose a brand to include its local assets and use its creative preferences when generating search terms. The finder searches Wikimedia Commons and combines audio results with Openverse, including Freesound previews. It displays source and licence links, and you can keep a shortlist in your browser. Check each source's current licence before using an asset.
- **Manage source websites** in Asset Finder opens the Internet Access settings. Add `PEXELS_API_KEY`, `UNSPLASH_ACCESS_KEY`, and `PIXABAY_API_KEY` to your local `.env` and restart to enable their photo results. Unsplash and other stock results keep their source and creator credits and link to the provider for downloading. Add up to 20 custom public domains to get site-specific search shortcuts for the current image keywords.
- **Internet Access & Integrations** in **Settings** controls Wikipedia, YouTube metadata, Wikimedia Commons and Openverse. Automatic image placement in Studio uses Commons images marked public domain or CC0. Asset Finder can also show CC BY and CC BY-SA results for review. The project assets page links to each Commons source used in a video.
- **Review project** checks pacing, generated narration, source links and configured restricted phrases. You can revise one generated scene with AI, undo that revision, and save brand feedback for future profile suggestions.

The local workspace supports Wikipedia research, public YouTube metadata, Wikimedia Commons media, Openverse audio discovery and authenticated Pexels, Unsplash and Pixabay photo search. Social video downloads, arbitrary website ingestion, automatic stock imports, avatar generation and scheduled production are outside the implemented features.

### CLI and agents

Open this folder in Codex or Antigravity to discover the bundled Framecraft and Sarvam skills. For Framecraft videos, use `skills/framecraft-video/SKILL.md`. An agent can write its own storyboard JSON and render it without a planning key.

Use installed Google Chrome or run `npx playwright install chromium`. Copy `.env.example` to `.env.local` if you want provider keys available to the local CLI.

```sh
npm run render -- --story storyboard.json
npm run render -- --prompt "Explain why delivery times vary" --style dashboard --provider sarvam --speech sarvam
npm run render -- --reference reference-videos/clip.mp4 --provider gemini --speech sarvam
npm run render -- --prompt "Explain composting" --provider deepseek --speech sarvam --commons
```

### Vercel

Set the Vercel Root Directory to `framecraft` when deploying from this repository, or use the copied folder as the project root. The Vite preset builds the frontend to `dist` and deploys `api/studio.js` as a Node.js function. The browser handles video export.

Visitors enter their own keys on public deployments. For protected deployments, set `ALLOW_SERVER_KEYS=1` and the desired provider variables to enable shared credentials.

## Exported project files

Hosts can call `packageProject(story, media)` from `@framecraft/studio/project` with the result of `exportVideo(story, {includeSound: true})`. The dashboard's **Export project** button downloads a ZIP with a video-named folder. Extract it before opening `video.html`. The CLI writes the same files directly to `output/<video-title>/` by default. Use `--out` to choose a different folder. Repeated CLI exports get a numeric suffix.

- `video.mp4` or `video.webm` contains the rendered animation and any narration.
- `sound.wav` is the separate, timeline-aligned audio track. Videos without narration include a silent WAV of the same planned duration.
- `script.txt` contains the spoken script by scene. `captions.srt` contains scene-level caption timing.
- `asset.html` embeds stills of each generated scene and links to the project files. Framecraft draws its illustrations from the scene instructions in `storyboard.json`.
- `video.html` plays the video with its embedded audio and opens companion files through relative links. To share the project, send the ZIP and ask the recipient to extract the whole folder before opening `video.html`. Customize playback in the player or select the video file under **Share** to export a single HTML file with the media and settings embedded.
- `storyboard.json` can be re-imported for scene edits and re-rendering. `manifest.json` describes the files and timeline for editors and agents.

## UGC creator videos

In Studio choose **UGC creator** under Visual style. Portrait (9:16) is selected automatically and can be changed. Describe a viewer problem, a demonstration, verified product details and the next step. Use Script to video for exact wording. Select a speech provider for voiceover. Captions are grouped into short phrases and timed proportionally across each scene, without word-level audio alignment.

Use Commons for public-domain imagery, or select **Video Editor → Edited image shelf → UGC creator** on the standalone server to sequence your own photos. Scenes without images use animated text and shapes.

Enable **Add an animated presenter** to include an illustrated avatar. With Sarvam or OpenAI voiceover, its mouth follows the speech audio level. The presenter appears beside photos and takes center stage in scenes without one. Add `"avatar": true` to a UGC storyboard or pass `--avatar` to the CLI.

For an offline sample with dependencies and Chrome installed, run `npm run render -- --story examples/ugc.json --browser chrome --out output/ugc`. For provider planning use `--style ugc` with `--prompt`. Run `node --test tests/ugc.test.mjs` to check planning and storyboard import.

## LCB Fertilizers templates

Choose an LCB template under **Project template** in Studio. The educational infographic exports a 1080 × 1350 PNG. The product explainer starts in landscape. The mascot-led explainer starts in 9:16 and uses spring entrances, staggered perspective cards, short punch-ins, and active-word captions. Use **UGC creator → Presenter → Kinetic mascot (portrait)** for the same motion on an unbranded project.

The mascot uses a flat illustration and an audio-driven mouth. Active-word timing is estimated from the voiceover's speech activity and word lengths. Select Sarvam or OpenAI for generated narration, including Hindi and Hinglish where supported by the selected voice.

Import [the fertilizer label storyboard](examples/lcb-fertilizer-label-reel.json) for an editable sample. The bundled LCB logo and optional Navyakosh Organic Manure pack are from the [LCB Fertilizers website](https://www.lcbfertilizers.com/). The pack is for the pictured product. Leave it off for other products. Supply approved sources for quantified claims or product-specific directions before publishing.
