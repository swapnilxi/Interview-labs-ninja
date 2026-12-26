---
name: framecraft-video
description: Create narrated flat illustration, whiteboard, data-dashboard, or kinetic typography videos in Framecraft from a written brief or reference video. Use to write a storyboard, render an MP4 or WebM, or hand a storyboard to the Framecraft dashboard.
---

# Framecraft video

Use the Framecraft README in the copied module folder for setup and commands. A running coding agent can author storyboard JSON directly without a planning API key. For provider-driven planning or visual analysis of a reference clip, use the CLI with a prompt or local video path. The configured planner receives up to four sampled frames for visual analysis. Sarvam switches to its vision model when the default planner is selected with a reference.

## Write and render a storyboard

1. Create a JSON file with `title`, `style`, `ratio`, optional `language`, and `scenes`. Style values are `flat`, `whiteboard`, `dashboard`, `kinetic`, and `ugc`. Ratios are `16:9`, `9:16`, and `1:1`.
2. Make 2–8 scenes. Each has a short `heading`, a one-line `caption`, spoken `narration`, a number of `seconds` from 0.5–60, a `visual` from `orbit`, `bars`, `steps`, `focus`, `network`, or `spark`, and up to three short `labels`. For a `bars` scene with real data in the brief, provide 2–3 nonnegative `values` with matching labels. Keep total time at 180 seconds or less. Give each scene a distinct beat and fit about two spoken words per planned second. Narration may extend scene durations. For an example, read the sample in `shared/story.js` inside that folder.
3. Run `npm run render -- --story path/to/story.json --out output/topic`. Use `--speech sarvam` or `--speech openai` for narration when the corresponding key is available in the environment or `.env.local`. Keep keys out of storyboards, prompts, CLI arguments, and logs.
4. Confirm the output folder contains the video, soundtrack, script, asset page, video player, storyboard, captions, and manifest. Return links to the project folder and video. A user can import the storyboard in the dashboard to preview it or regenerate narration. Report the actual video format from the command output.

For provider-driven planning, use `npm run render -- --prompt "your brief" --provider sarvam --speech sarvam --out output/topic` and optionally `--reference path/to/video.mp4`. A reference alone can drive generation with a vision-capable planner. A text-only planner needs a brief and uses the reference colors in the renderer.
