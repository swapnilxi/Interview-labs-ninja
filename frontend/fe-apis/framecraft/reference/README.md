# Framecraft reference videos (nextjs-api mode)

Put reference clips here, one folder per collection:

```
reference/
  ref1/
    clip-a.mp4
    clip-b.mov
    _archive/        <- "Move to archive" puts videos here
  ref2/
    ...
```

- Used when the app runs with `NEXT_PUBLIC_BACKEND_MODE=nextjs-api` (the Next.js route
  `/api/framecraft`) and by the standalone Framecraft Vite server. In `fastapi` mode the
  folders are `backend/modules/framecraft/reference/` instead.
- Folder names: up to 60 letters, numbers, spaces, dots, dashes or underscores, starting
  with a letter or number. Videos: `.mp4`, `.webm` or `.mov`, up to 250 MiB.
- Everything here except this README is gitignored, so clips never reach git or Vercel.
  On Vercel the folders are switched off (no lasting disk).
- Override the location with `FRAMECRAFT_REFERENCE_DIR`.
- In the studio, **Reference to video** lets you tick one or more folders and pick a video.
  Editors (and admins) can also upload videos and create folders from the UI.
