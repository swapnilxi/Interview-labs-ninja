import {languages,providers,styles,visuals} from "../shared/story.js";
import {lcb} from '../shared/campaigns.js';
import {promptStyles,promptTones,videoPromptTemplates} from '../shared/video-prompts.js';
import {Clapperboard, PanelsTopLeft, Settings2, Sparkles, Film, Upload, Play, Pause, Download, Volume2, VolumeX, Check, PenTool, ChartNoAxesColumn, Type, Layers, FolderOpen, CodeXml} from 'lucide-static';

const icons={'clapperboard':Clapperboard, 'panels-top-left':PanelsTopLeft, 'settings-2':Settings2, 'sparkles':Sparkles, 'film':Film, 'upload':Upload, 'play':Play, 'pause':Pause, 'download':Download, 'volume-2':Volume2, 'volume-x':VolumeX, 'check':Check, 'pen-tool':PenTool, 'chart-no-axes-column':ChartNoAxesColumn, 'type':Type, 'layers':Layers, 'folder-open':FolderOpen, 'code-xml':CodeXml};
export const icon=name=>icons[name]||'';

export const creationModes={
  topic:{title:'Topic to video',label:'Topic',placeholder:'How small daily habits compound over time'},
  script:{title:'Script to video',label:'Narration script',placeholder:'Paste the exact words you want spoken.'},
  brief:{title:'Prompt to video',label:'Creative prompt',placeholder:'Explain how habits compound. Use simple graphics, a warm tone, and end with a practical tip.'},
  reference:{title:'Reference to video',label:'Creative direction (optional)',placeholder:'Use this pacing to explain a different topic, or leave blank to use the clip as inspiration.'}
};
const titles={ugc:'Hook, demo & captions',flat:'Colorful shapes',whiteboard:'Hand-drawn sketch',dashboard:'Charts & metrics',kinetic:'Expressive type'};
const names={ugc:'film',flat:'layers',whiteboard:'pen-tool',dashboard:'chart-no-axes-column',kinetic:'type'};
export const options=entries=>entries.map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join('');

export function studioMarkup() {
  return `
<div class="studio-layout">
<aside class="sidebar">
  <div class="brand"><span class="brand-icon">${icon('clapperboard')}</span><span>Framecraft<small>VIDEO STUDIO</small></span></div>
  <nav aria-label="Workspace"><button class="nav active" id="studio-tab">${icon('panels-top-left')} Studio</button><button class="nav" id="prompt-studio-tab">${icon('sparkles')} Prompt Studio</button><button class="nav" id="script-tab">Script</button><button class="nav" id="library-tab">Library</button><button class="nav" id="audio-tab">${icon('volume-2')} Audio</button><button class="nav" id="brand-tab" hidden>Brand Factory</button><button class="nav" id="research-tab" hidden>Research</button><button class="nav" id="assets-tab" hidden>Asset Finder</button><button class="nav" id="styles-tab" hidden>Creative Styles</button><button class="nav" id="footage-tab" hidden>Video Editor</button><button class="nav" id="settings-tab">${icon('settings-2')} Settings</button></nav>
  <div class="sidebar-foot"><span class="avatar">F</span><span>My workspace<small>Local projects</small></span></div>
</aside>
<main>
  <header class="topbar"><span>${icon('film')} <strong id="breadcrumb">Studio</strong></span><label class="button secondary import">${icon('folder-open')} Import storyboard<input type="file" id="import" accept=".json,application/json"></label></header>
  <div class="page" id="studio">
    <div class="page-head"><div><h1>Create a video</h1><p>Start with a topic, script, prompt, or reference clip.</p></div></div>
    <div class="workspace">
      <form class="card brief" id="brief">
        <div class="card-head"><span class="section-icon">${icon('sparkles')}</span><div><h2>Video brief</h2><p>Choose what to start with.</p></div></div>
        <fieldset id="source-modes"><legend>Creation mode</legend><div class="source-modes">${Object.entries(creationModes).map(([id,mode])=>`<label class="source-mode"><input type="radio" name="mode" value="${id}" ${id==='topic'?'checked':''}><span>${mode.title}</span></label>`).join('')}</div></fieldset>
        <div id="reference-fields" hidden>
          <div id="studio-reference-library" class="reference-picker" hidden>
            <fieldset><legend>Reference folders</legend>
              <div id="studio-reference-folders" class="reference-folders"></div>
              <p id="studio-reference-empty" class="mode-hint" hidden>No folders yet. Add one below or create a folder inside <code>framecraft/reference/</code>.</p>
            </fieldset>
            <div class="fields">
              <label>Reference video<select id="studio-reference-select" aria-label="Reference folder video"></select></label>
              <button id="studio-reference-refresh" class="text-button" type="button">Refresh folders</button>
            </div>
            <details id="studio-reference-manage" hidden><summary>Add videos or folders</summary>
              <div class="fields">
                <label>Folder<select id="studio-reference-upload-folder" aria-label="Upload folder"></select></label>
                <label>Upload videos<input type="file" id="studio-reference-upload" accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime" multiple></label>
              </div>
              <div id="studio-reference-new-folder" class="scene-tools"><input type="text" id="studio-reference-new-folder-name" maxlength="60" placeholder="New folder name" aria-label="New folder name"><button id="studio-reference-new-folder-submit" type="button" class="button secondary">Create folder</button></div>
            </details>
            <p id="studio-reference-status" class="mode-hint" role="status"></p>
          </div>
          <label class="upload" id="reference-label">${icon('upload')}<span><strong id="reference-title">Add a reference video</strong><small>MP4, WebM, or MOV</small></span><input type="file" id="reference" accept="video/*,.mov"></label>
          <button id="remove-reference" class="text-button" type="button" hidden>Remove reference</button>
        </div>
        <label class="workspace-field">Project template<select id="lcb-preset">
          <option value="">Standard Framecraft project</option>
          ${options(Object.entries(lcb.presets).map(([key,preset])=>[key,'LCB Fertilizers · '+preset.label]))}
        </select></label>
        <label class="media-option" id="lcb-pack-option" hidden><input id="lcb-pack" type="checkbox"> Show the official Navyakosh Organic Manure pack</label>
        <label class="field-label" for="prompt" id="prompt-label">Topic</label>
        <textarea id="prompt" maxlength="2500" aria-describedby="mode-hint"></textarea>
        <p id="mode-hint" class="mode-hint" hidden>Use the script’s language for voiceover. Longer scripts may extend the video.</p>
        <label class="workspace-field">Additional context <small>Optional</small><textarea id="video-context" maxlength="1500" placeholder="Audience, tone, pacing, visual direction, or details to include or avoid."></textarea></label>
        <fieldset><legend>Visual style</legend><div class="styles">${Object.entries(styles).map(([key,label])=>`<label class="style ${key}"><input type="radio" name="style" value="${key}" ${key==='flat'?'checked':''}><span class="style-icon">${icon(names[key])}</span><strong>${label}</strong><small>${titles[key]}</small></label>`).join('')}</div></fieldset>
        <p class="mode-hint" id="ugc-tip" hidden>Describe the audience, problem, demo and next step. Enable Commons images for photos or use UGC creator in the standalone Video Editor with your own images. Captions follow the narration.</p>
        <label class="workspace-field" id="avatar-option" hidden>Presenter<select id="presenter">
          <option value="">None</option><option value="avatar">Illustrated presenter</option>
          <option value="mascot">Kinetic mascot (portrait)</option>
        </select></label>
        <div class="fields"><label>Format<select id="ratio">${options([['16:9','16:9 Landscape'],['9:16','9:16 Portrait'],['1:1','1:1 Square']])}</select></label><label>Target duration<select id="duration">${options([[15,'15 seconds'],[30,'30 seconds'],[60,'60 seconds']])}</select></label></div>
        <div class="fields"><label>Planning model<select id="provider">${options(Object.entries(providers).map(([id,p])=>[id,p.label]))}</select></label><label>Language<select id="language" aria-label="Language">${options(Object.entries(languages))}</select></label></div>
        <div id="brand-controls" hidden>
          <div class="fields"><label>Brand selection<select id="brand-mode">${options([['auto','Automatic'],['manual','Manual'],['none','Brand-free']])}</select></label><label>Creative style<select id="creative-select"></select></label></div>
          <select id="brand-select" aria-label="Brand"></select>
          <input type="text" id="brand-overrides" aria-label="Project brand overrides" placeholder="Optional preference override" maxlength="600">
          <p id="active-brand" class="mode-hint">Brand-free</p>
        </div>
        <button class="text-button research-badge" type="button" id="research-badge" title="Clear approved research" hidden></button>
        <label class="media-option"><input id="commons-images" type="checkbox" checked> Add public-domain and CC0 images from Wikimedia Commons</label>
        <button id="generate" class="button primary" type="submit">${icon('sparkles')} Generate video</button>
        <div id="status" class="status" role="status" hidden></div>
      </form>
      <div class="output">
        <section class="card preview"><div class="card-head preview-head"><div class="head-group"><span class="section-icon">${icon('film')}</span><div><h2>Preview</h2><p id="project-name">The power of small steps</p></div></div><span id="preview-badge" class="badge">Sample video</span></div>
          <div class="screen"><canvas id="canvas" aria-label="Animated storyboard preview"></canvas><button id="overlay-play" class="play-overlay" aria-label="Play preview">${icon('play')}</button></div>
          <div class="transport"><button id="play" class="icon-button" aria-label="Play">${icon('play')}</button><span id="time">0:00</span><input id="scrub" type="range" aria-label="Playback position" min="0" max="20" step=".01" value="0"><span id="total">0:20</span><button id="mute" class="icon-button" aria-label="Mute">${icon('volume-2')}</button></div>
          <div class="export-row"><button class="button secondary" id="story-download">${icon('code-xml')} Storyboard JSON</button><button class="button secondary" id="export-infographic" type="button" hidden>Download infographic PNG</button><button class="button secondary" id="edit-generated-video" type="button" hidden>Edit generated video</button><button class="button primary" id="export">${icon('download')} Export project</button></div><div class="status" id="export-status" role="status" hidden></div>
        </section>
        <section class="card timeline"><div class="card-head"><span class="section-icon">${icon('layers')}</span><div><h2>Storyboard</h2><p id="scene-count"></p></div></div><div id="scenes"></div><div class="scene-tools"><button class="text-button" id="edit-scene" type="button">Edit selected scene</button><button class="text-button" id="narrate" type="button">Generate voiceover</button><button class="text-button" id="find-photos" type="button">Find Commons images</button><button class="text-button" id="review-project" type="button">Review project</button></div>
        <button class="text-button" id="edit-full-script" type="button">Edit full script</button>
        <details class="workspace-card" id="ai-edit" hidden><summary>Revise selected scene with AI</summary><label class="workspace-field">Revision instructions<textarea id="revision-text" maxlength="1400"></textarea></label><div class="scene-tools"><button class="button secondary" id="revise-scene" type="button">Generate revision</button><button class="button secondary" id="undo-scene" type="button" disabled>Undo AI revision</button></div></details>
        <section id="quality-result" class="workspace-card" hidden><h2>Project checks</h2><ul id="quality-list"></ul><div id="quality-feedback" hidden><label class="workspace-field">Brand feedback<textarea id="feedback-note" maxlength="800"></textarea></label><div class="scene-tools"><button class="button secondary" id="feedback-approve" type="button">Approve with feedback</button><button class="button secondary" id="feedback-reject" type="button">Request changes</button></div></div></section></section>
      </div>
    </div>
  </div>
  <section class="page" id="prompt-studio" hidden>
    <div class="page-head"><h1>Prompt Studio</h1><p>Copy a ready-to-use video brief or build one from your own idea.</p></div>
    <div class="prompt-workspace">
      <section class="card prompt-library" aria-labelledby="prompt-library-title">
        <h2 id="prompt-library-title">Ready-to-use prompts</h2>
        <div class="prompt-templates">
          ${videoPromptTemplates.map(template=>`
            <article class="prompt-template">
              <div class="prompt-template-heading"><h3>${template.title}</h3><span>${template.ratio} / ${template.duration}s</span></div>
              <p>${template.description}</p>
              <div class="prompt-actions">
                <button class="button secondary" type="button" data-prompt-copy="${template.id}" aria-label="Copy ${template.title}">Copy prompt</button>
                <button class="text-button" type="button" data-prompt-customize="${template.id}" aria-label="Customize ${template.title}">Customize</button>
              </div>
              <p class="mode-hint" id="prompt-template-${template.id}" role="status"></p>
            </article>
          `).join('')}
        </div>
      </section>
      <div class="prompt-build-column">
        <form class="card" id="prompt-builder">
          <h2>Build a prompt</h2>
          <label class="workspace-field">Video idea<textarea id="prompt-idea" maxlength="600" required placeholder="What should viewers see or learn?"></textarea></label>
          <div class="fields">
            <label>Visual style<select id="prompt-look">${options(Object.entries(promptStyles).map(([id,item])=>[id,item.label]))}</select></label>
            <label>Project template<select id="prompt-project"><option value="">Standard project</option>${options(Object.entries(lcb.presets).map(([id,item])=>[id,'LCB · '+item.label]))}</select></label>
            <label>Format<select id="prompt-ratio">${options([['9:16','9:16 Portrait'],['16:9','16:9 Landscape'],['1:1','1:1 Square']])}</select></label>
            <label>Duration<select id="prompt-duration">${options([[15,'15 seconds'],[30,'30 seconds'],[60,'60 seconds']])}</select></label>
            <label>Narration language<select id="prompt-language">${options(Object.entries(languages))}</select></label>
            <label>Tone<select id="prompt-tone">${options(Object.entries(promptTones))}</select></label>
          </div>
          <label class="workspace-field">Audience <small>Optional</small><input type="text" id="prompt-audience" maxlength="100" placeholder="Who is watching?"></label>
          <label class="workspace-field">Call to action <small>Optional</small><input type="text" id="prompt-cta" maxlength="140" placeholder="What should they do next?"></label>
          <label class="workspace-field">Details to include <small>Optional</small><textarea id="prompt-notes" maxlength="400" placeholder="Approved facts, specific shots, product details, or things to avoid."></textarea></label>
          <button class="button primary" type="submit">${icon('sparkles')} Build prompt</button>
        </form>
        <section class="card" id="prompt-result" aria-labelledby="prompt-result-title" hidden>
          <label class="field-label" for="prompt-output" id="prompt-result-title">Your video prompt</label>
          <textarea id="prompt-output" maxlength="2500"></textarea>
          <div class="prompt-actions">
            <button class="button secondary" type="button" id="prompt-result-copy">Copy prompt</button>
            <button class="button primary" type="button" id="prompt-use">Use in Studio</button>
          </div>
          <p class="mode-hint" id="prompt-result-status" role="status"></p>
        </section>
      </div>
    </div>
  </section>
  <div class="page settings" id="brand" hidden>
    <div class="page-head"><div><h1>Brand Factory</h1><p>Manage the identity, knowledge, and assets used to generate brand-aware videos.</p></div></div>
    <button class="button primary" type="button" id="brand-new">New brand</button>
    <div id="brand-list" class="brand-grid"></div>
    <p id="brand-status" class="mode-hint" role="status"></p>
    <section id="brand-detail" class="card workspace-card" hidden>
      <h2 id="brand-title"></h2><div id="brand-tabs" class="scene-tools"></div>
      <form id="brand-form">
        <div id="brand-fields" class="workspace-card"></div>
        <button class="button primary" type="submit" id="brand-save">Save brand</button>
      </form>
    </section>
  </div>
  <div class="page settings" id="research" hidden>
    <div class="page-head"><div><h1>Research & references</h1><p>Approve background sources or turn a reference into an editable creative style.</p></div></div>
    <form class="card settings-card" id="research-form"><h2>Topic research</h2>
      <label class="workspace-field">Topic<input type="text" id="research-topic" required maxlength="160"></label>
      <div class="scene-tools"><button class="button primary" id="research-submit">Search Wikipedia</button><button type="button" class="button secondary" id="research-use" hidden>Use selected sources</button></div>
      <p id="research-status" class="mode-hint" role="status"></p><div id="research-results" class="brand-grid"></div>
    </form>
    <section class="card settings-card"><h2>Reference analysis</h2>
      <form id="reference-link-form" class="scene-tools"><input type="url" id="reference-url" placeholder="Public YouTube or Shorts URL" aria-label="YouTube URL" required><button class="button secondary">Load public details</button></form>
      <p id="reference-link-result" class="mode-hint"></p>
      <section id="reference-library" class="workspace-card" hidden>
        <h2>Reference video folder</h2>
        <p class="mode-hint">Each folder inside <code>framecraft/reference/</code> on the server is listed here. Refresh after adding or renaming files in the IDE.</p>
        <div class="fields workspace-card">
          <label>Folder<select id="reference-library-folder" aria-label="Reference folder"></select></label>
          <label>Saved reference video<select id="reference-library-select" aria-label="Saved reference video"></select></label>
          <button id="reference-library-refresh" type="button" class="text-button">Refresh folders</button>
        </div>
        <div id="reference-library-manage" hidden>
          <label id="reference-library-drop" class="workspace-field upload-drop">Upload to this folder<input class="workspace-upload" type="file" id="reference-library-upload" accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime" multiple></label>
          <form id="reference-library-new-folder" class="scene-tools"><input type="text" id="reference-library-new-folder-name" maxlength="60" placeholder="New folder name" aria-label="New folder name" required><button class="button secondary">Create folder</button></form>
        </div>
        <div id="reference-library-details" hidden>
          <video id="reference-library-preview" controls playsinline preload="metadata"></video>
          <form id="reference-library-rename" class="fields workspace-card">
            <label>Filename<input type="text" id="reference-library-name" maxlength="180" required></label>
            <div class="scene-tools"><button class="button secondary">Rename</button><button type="button" class="button secondary" id="reference-library-archive">Move to archive</button></div>
          </form>
        </div>
        <details id="reference-library-archived" hidden><summary>Archived videos</summary>
          <div class="fields workspace-card"><label>Archived reference<select id="reference-archive-select"></select></label><button id="reference-library-restore" class="button secondary" type="button">Restore</button></div>
        </details>
        <p id="reference-library-status" class="mode-hint" role="status"></p>
      </section>
      <label class="workspace-field">Analyze a video without saving it<input class="workspace-upload" type="file" id="analysis-video" accept="video/*,.mp4,.webm,.mov"></label>
      <label class="workspace-field">Reference notes or script<textarea id="analysis-text" maxlength="6000"></textarea></label>
      <label class="workspace-field">Analysis provider<select id="analysis-provider">${options([['sarvam','Sarvam Token Factory'],['gemini','Google Gemini'],['openai','OpenAI'],['deepseek','DeepSeek · text only']])}</select></label>
      <p class="mode-hint">Style analysis uses four frames and any notes you provide. Save the blueprint in Creative Styles to reuse it in Studio.</p>
      <button type="button" class="button primary" id="reference-analyze">Create style blueprint</button>
      <p id="reference-status" class="mode-hint" role="status"></p>
    </section>
  </div>
  <div class="page" id="assets" hidden>
    <div class="page-head"><div><h1>Asset Finder</h1><p>Search public media and your brand library from a keyword, topic or script.</p><button class="text-button" id="asset-source-settings" type="button">Manage source websites</button></div></div>
    <form class="card settings-card" id="assets-form">
      <label class="workspace-field">Keyword, topic or script<textarea id="assets-text" maxlength="6000" required placeholder="Example: rain on a forest trail"></textarea></label>
      <div class="fields"><label>Brand context<select id="assets-brand"></select></label></div>
      <fieldset><legend>Media types</legend><div class="scene-tools asset-kinds">
        <label><input type="checkbox" name="kind" value="images" checked> Images</label>
        <label><input type="checkbox" name="kind" value="videos" checked> Video clips</label>
        <label><input type="checkbox" name="kind" value="audio" checked> Audio clips</label>
        <label><input type="checkbox" name="kind" value="effects" checked> Sound effects</label>
      </div></fieldset>
      <label class="media-option"><input type="checkbox" id="assets-ai" checked> Use AI to extract search keywords and apply brand preferences</label>
      <button class="button primary" id="assets-submit">Find assets</button>
      <p id="assets-status" class="status" role="status" hidden></p>
    </form>
    <details class="card settings-card" id="assets-saved"><summary>Saved assets <span id="assets-count"></span></summary>
      <div class="brand-grid" id="assets-shortlist"></div>
    </details>
    <div id="assets-results"></div>
  </div>
  <div class="page settings" id="styles" hidden>
    <div class="page-head"><div><h1>Creative Styles</h1><p>Save reusable script, visual, audio, and editing directions.</p></div></div>
    <button class="button primary" id="style-new">New style</button><div id="style-list" class="brand-grid"></div>
    <p id="style-status" class="mode-hint" role="status"></p>
    <form id="style-form" class="card workspace-card" hidden><div id="style-fields"></div>
      <div class="scene-tools"><button class="button primary">Save style</button><button type="button" class="button secondary" id="style-duplicate">Duplicate style</button></div>
    </form>
  </div>
  <div class="page settings" id="footage" hidden>
    <div class="page-head"><div><h1>Video Editor</h1></div></div>
    <section class="card settings-card"><h2>Edited image shelf</h2><p class="mode-hint">Save PNG, JPG or WebP images up to 8 MiB each. Pick up to eight and arrange the order for your video.</p>
      <label class="workspace-field upload-drop" id="shelf-drop">Choose or drop edited images<input id="shelf-files" type="file" class="workspace-upload" accept="image/png,image/jpeg,image/webp" multiple></label>
      <div id="shelf-cards" class="brand-grid"></div>
      <form id="shelf-form">
        <label class="workspace-field">Video style<select id="shelf-style"><option value="flat">Image sequence</option><option value="ugc">UGC creator</option></select></label>
        <label class="media-option" id="shelf-avatar-option" hidden><input id="shelf-avatar" type="checkbox"> Add an animated presenter</label>
        <label class="workspace-field">Video direction<textarea id="shelf-prompt" maxlength="2500" placeholder="Tell a short story about these images."></textarea></label>
        <label class="workspace-field">Additional context <small>Optional</small><textarea id="shelf-context" maxlength="1500" placeholder="Where will this video be shown? What should it emphasize?"></textarea></label>
        <div class="fields"><label>Vision model<select id="shelf-provider">${options([['sarvam','Sarvam Token Factory'],['gemini','Google Gemini'],['openai','OpenAI']])}</select></label>
        <label>Narration language<select id="shelf-language">${options(Object.entries(languages))}</select></label></div>
        <div class="fields"><label>Speech provider<select id="shelf-speech">${options([['sarvam','Sarvam Bulbul'],['openai','OpenAI Speech']])}</select></label>
        <label>Target duration<select id="shelf-duration">${options([[15,'15 seconds'],[30,'30 seconds'],[60,'60 seconds']])}</select></label></div>
        <div class="fields"><label>Format<select id="shelf-ratio">${options([['16:9','16:9 Landscape'],['9:16','9:16 Portrait'],['1:1','1:1 Square']])}</select></label></div>
        <button class="button primary" id="shelf-generate" disabled>Generate narrated video</button>
      </form>
      <p id="shelf-status" class="mode-hint" role="status"></p>
    </section>
    <section class="card settings-card"><h2>Trim and reframe footage</h2><p class="mode-hint">Use an MP4 or WebM up to 60 MiB and three minutes.</p>
      <label class="workspace-field">Source video<input id="footage-file" type="file" class="workspace-upload" accept="video/mp4,video/webm"></label>
      <p id="footage-details" class="mode-hint"></p><p id="footage-status" class="mode-hint" role="status"></p>
      <div class="footage-previews" id="footage-preview" hidden>
        <div><h2>Original</h2><video id="footage-original" controls preload="metadata"></video></div>
        <div id="footage-output" hidden><h2>Edited</h2><video id="footage-edited" controls preload="metadata"></video><a class="button secondary" id="footage-download">Download MP4</a></div>
      </div>
    </section>
    <form id="footage-controls" class="card settings-card" hidden>
      <label class="workspace-field">AI edit scope<select id="footage-scope" aria-describedby="footage-scope-hint"><option value="">Whole video</option></select></label>
      <p class="mode-hint" id="footage-scope-hint"></p>
      <label class="workspace-field">AI edit instructions<textarea id="footage-instruction" maxlength="1600" placeholder="Keep seconds 2 to 8 and 11 to 15, crop to 9:16, and mute the audio."></textarea></label>
      <div class="scene-tools"><button type="button" class="button secondary" id="footage-suggest">Suggest edit</button><button type="button" class="button secondary" id="footage-undo">Undo edit</button></div>
      <div id="footage-cuts" class="workspace-card"></div>
      <button type="button" class="text-button" id="footage-add-cut">Add cut</button>
      <div class="fields workspace-card"><label>Format<select id="footage-format">${options([['source','Original'],['16:9','16:9'],['9:16','9:16'],['1:1','1:1']])}</select></label>
      <label>Speed<input id="footage-speed" type="number" min="0.5" max="2" step="any" required></label>
      <label>Volume<input id="footage-volume" type="number" min="0" max="2" step="any" required></label></div>
      <button class="button primary" id="footage-export">Render MP4</button>
    </form>
  </div>
  <div class="page settings" id="script" hidden>
    <div class="page-head"><div><h1>Script</h1><p>Start with a topic or paste your own script. Review the wording before you make a video or voiceover.</p></div></div>
    <form class="card settings-card" id="script-form">
      <label class="workspace-field">Topic or brief<textarea id="script-topic" maxlength="2500" placeholder="Organic farming vs. chemical farming"></textarea></label>
      <div class="fields"><label>Writing provider<select id="script-provider">${options(Object.entries(providers).map(([id,p])=>[id,p.label]))}</select></label><label>Script language<select id="script-language">${options(Object.entries(languages))}</select></label></div>
      <div class="fields"><label>Target duration<select id="script-duration">${options([[15,'15 seconds'],[30,'30 seconds'],[60,'60 seconds']])}</select></label></div>
      <button class="button primary" id="script-generate">Generate script</button>
    </form>
    <section class="card">
      <label class="workspace-field">Script draft<textarea id="script-draft" maxlength="6000" placeholder="Edit your generated draft or paste a script."></textarea></label>
      <label class="workspace-field">Revision notes <small>Optional</small><textarea id="script-notes" maxlength="1000" placeholder="Make the opening shorter and the comparison clearer."></textarea></label>
      <label class="workspace-field">Additional context for video <small>Optional</small><textarea id="script-video-context" maxlength="1500" placeholder="Guide the visuals and pacing for this script."></textarea></label>
      <div class="scene-tools"><button class="button secondary" id="script-regenerate" type="button">Regenerate script</button><button class="button secondary" id="script-undo" type="button" disabled>Undo rewrite</button></div>
      <div class="scene-tools workspace-card"><button class="button primary" id="script-video" type="button">Generate video from script</button><button class="button secondary" id="script-audio" type="button">Generate audio from script</button></div>
      <button class="text-button" id="script-assets" type="button" hidden>Find assets for this script</button>
      <p id="script-status" class="status" role="status" hidden></p>
    </section>
  </div>
  <div class="page settings" id="library" hidden>
    <div class="page-head"><div><h1>Video Library</h1><p>Connect the video output folder you use in your IDE. Exports will save a playable copy there.</p></div></div>
    <div class="scene-tools">
      <button id="library-choose" type="button" class="button secondary">Connect folder</button>
      <button id="library-refresh" type="button" class="button secondary" disabled>Refresh</button>
    </div>
    <p id="library-status" class="mode-hint" role="status"></p>
    <video id="library-preview" class="library-preview" controls playsinline hidden></video>
    <ul id="library-videos" class="library-videos"></ul>
  </div>
  <div class="page settings" id="audio" hidden>
    <div class="page-head"><div><h1>Script to audio</h1><p>Generate a voiceover from up to 6,000 characters and download it as a WAV file.</p></div></div>
    <form id="audio-form" class="card settings-card">
      <label class="field-label" for="audio-script">Script</label>
      <textarea id="audio-script" required maxlength="6000" rows="8"></textarea>
      <div class="fields"><label>Speech provider<select id="audio-provider">${options([['sarvam','Sarvam Bulbul'],['openai','OpenAI Speech']])}</select></label><label>Voice<select id="audio-voice"></select></label></div>
      <div class="fields"><label>Language<select id="audio-language">${options(Object.entries(languages))}</select></label></div>
      <button class="button primary" id="audio-generate" type="submit">${icon('volume-2')} Generate audio</button>
      <p id="audio-status" class="status" role="status" hidden></p>
    </form>
    <section class="card audio-result" id="audio-result" hidden>
      <audio id="audio-preview" controls preload="metadata" aria-label="Generated narration"></audio>
      <a id="audio-download" class="button secondary" download="voiceover.wav">${icon('download')} Download WAV</a>
    </section>
  </div>
  <div class="page settings" id="settings" hidden>
    <div class="page-head"><div><h1>Settings</h1></div></div>
    <section class="card settings-card"><div class="card-head"><span class="section-icon">${icon('sparkles')}</span><div><h2>Video defaults</h2><p>Set the starting options for new videos.</p></div></div>
    <div class="fields"><label>Planning provider<select id="default-provider"></select></label><label>Language<select id="default-language"></select></label></div>
    <div class="fields"><label>Format<select id="default-ratio"></select></label><label>Target duration<select id="default-duration"></select></label></div>
    <div class="fields"><label>DeepSeek reasoning<select id="deepseek-effort">${options([['low','Low'],['high','High'],['max','Maximum'],['none','Off']])}</select></label></div></section>
    <section class="card settings-card"><div class="card-head"><span class="section-icon">${icon('settings-2')}</span><div><h2>Provider credentials</h2><p>Keys entered here stay in memory until this page closes or reloads.</p></div></div>
    ${Object.entries(providers).map(([id,p])=>`<div class="fields provider-fields"><label>${p.label} API key<input id="key-${id}" type="password" autocomplete="off" placeholder="Enter API key"></label><label>Planning model ID<input id="model-${id}" type="text" maxlength="100" value="${p.model}"></label></div>`).join('')}</section>
    <section class="card settings-card"><div class="card-head"><span class="section-icon">${icon('volume-2')}</span><div><h2>Voiceover</h2><p>Choose a synthetic narrator for generated videos.</p></div></div>
    <div class="fields"><label>Speech provider<select id="voice-provider">${options([['sarvam','Sarvam Bulbul'],['openai','OpenAI Speech'],['none','No voiceover']])}</select></label><label>Voice<select id="voice"></select></label></div></section>
    <button class="button primary" id="save-settings">${icon('check')} Save settings</button>
    <button class="button secondary" type="button" id="internet-open" hidden>Internet Access & Integrations</button>
  </div>
  <div class="page settings" id="internet" hidden>
    <div class="page-head"><div><h1>Internet Access & Integrations</h1><p>Control the public sources the local studio can contact.</p></div></div>
    <form class="card" id="internet-form">
      <label class="media-option"><input type="checkbox" name="wikipedia"> Wikipedia topic research</label>
      <label class="media-option"><input type="checkbox" name="youtube"> YouTube public metadata</label>
      <label class="media-option"><input type="checkbox" name="commons"> Wikimedia Commons media search</label>
      <label class="media-option"><input type="checkbox" name="openverse"> Openverse audio and sound effects</label>
      <label class="media-option"><input type="checkbox" name="pexels"> Pexels photos <small id="stock-pexels"></small></label>
      <label class="media-option"><input type="checkbox" name="unsplash"> Unsplash photos <small id="stock-unsplash"></small></label>
      <label class="media-option"><input type="checkbox" name="pixabay"> Pixabay photos <small id="stock-pixabay"></small></label>
      <div class="scene-tools"><button class="button primary">Save integrations</button><button type="button" class="button secondary" id="internet-test">Test Wikipedia</button></div>
      <p id="internet-status" class="mode-hint" role="status"></p>
    </form>
    <section class="card workspace-card"><h2>Additional websites</h2>
      <p class="mode-hint">Add up to 20 public websites. Asset Finder shows a shortcut to search each site with your image keywords.</p>
      <form id="asset-sites-form">
        <div class="fields workspace-card"><label>Website address<input id="asset-site-host" type="text" placeholder="example.com" maxlength="200" required></label>
        <label>Display name <small>Optional</small><input id="asset-site-name" type="text" maxlength="60"></label></div>
        <button class="button secondary" id="asset-site-add">Add website</button>
      </form>
      <div id="asset-sites-list" class="scene-tools"></div>
      <p id="asset-sites-status" class="mode-hint" role="status"></p>
    </section>
    <section class="card workspace-card"><h2>Public resource websites</h2>
      <p class="mode-hint">Framecraft searches <a href="https://commons.wikimedia.org/" target="_blank" rel="noopener">Wikimedia Commons</a> for public-domain and CC0 images, uses <a href="https://www.wikipedia.org/" target="_blank" rel="noopener">Wikipedia</a> for research, and reads public <a href="https://www.youtube.com/" target="_blank" rel="noopener">YouTube</a> metadata.</p>
      <p class="mode-hint">Asset Finder uses <a href="https://openverse.org/" target="_blank" rel="noopener">Openverse</a> for audio. Photo previews from Pexels, Unsplash and Pixabay use the API keys in your local .env file. Check each asset’s licence before using it.</p>
    </section>
  </div>
</main>
</div>
<dialog id="scene-editor">
  <form id="scene-form">
    <div class="card-head"><div><h2 id="editor-title">Edit scene</h2><p>Update the on-screen copy and spoken script.</p></div></div>
    <label>Heading<input id="edit-heading" type="text" maxlength="55" required></label>
    <label>Caption<input id="edit-caption" type="text" maxlength="90"></label>
    <div class="fields"><label>Illustration<select id="edit-visual">${options(visuals.map(value=>[value,value[0].toUpperCase()+value.slice(1)]))}</select></label><label>Seconds<input id="edit-seconds" type="number" min=".5" max="60" step="any" required></label></div>
    <label>Narration<textarea id="edit-narration" maxlength="450" required></textarea></label>
    <label>Photo search keywords<input id="edit-image-query" type="text" maxlength="85" placeholder="e.g. compost pile vegetable farm"></label>
    <label class="media-option"><span><input id="edit-skip-image" type="checkbox"> Use graphics only for this scene</span></label>
    <div class="export-row"><button class="button secondary" id="cancel-edit" type="button">Cancel</button><button class="button primary" type="submit">Save scene</button></div>
  </form>
</dialog>`;
}
