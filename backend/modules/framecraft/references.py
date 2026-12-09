"""Reference video folders: <root>/<folder>/<video>, each folder with its own _archive/.

Twin of `frontend/fe-apis/framecraft/server/references.js` (same rules, error texts and JSON). Change both.
The FastAPI server's root is `backend/modules/framecraft/reference/` (gitignored), or FRAMECRAFT_REFERENCE_DIR.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import re
import stat
import time
import uuid
from pathlib import Path
from typing import AsyncIterator, Optional

from . import jsutil as js

TYPES = {".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime"}
MAX_SIZE = 250 * 1024 * 1024
TOKEN_SECONDS = 6 * 60 * 60
FOLDER = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9 _.-]{0,58}[A-Za-z0-9_-])?")
UNSAFE = re.compile(r"[\\/:\x00-\x1f\x7f]")
TOO_LARGE = "Choose a reference video under 250 MiB."
MISSING_FOLDER = "The reference folder was not found. Refresh the list."


def type_of(name: str) -> Optional[str]:
    return TYPES.get(os.path.splitext(name)[1].lower())


def file_name(value) -> str:
    name = value if isinstance(value, str) else ""
    if not name or name.startswith(".") or js.len16(name) > 180 or UNSAFE.search(name) or not type_of(name):
        raise ValueError("Use a filename ending in .mp4, .webm or .mov.")
    return name


def folder_name(value) -> str:
    name = value if isinstance(value, str) else ""
    if not FOLDER.fullmatch(name):
        raise ValueError("Use a folder name of up to 60 letters, numbers, spaces, dots, dashes or underscores.")
    return name


def split_path(value) -> tuple[str, str]:
    text = value if isinstance(value, str) else ""
    index = text.find("/")
    if index < 1:
        raise ValueError("Choose a video from a reference folder.")
    return folder_name(text[:index]), file_name(text[index + 1:])


def _lstat(path: Path):
    try:
        return path.lstat()
    except OSError:
        return None


def _is_dir(path: Path) -> bool:
    info = _lstat(path)
    return info is not None and stat.S_ISDIR(info.st_mode)


class ReferenceLibrary:
    def __init__(self, root: Path, secret: Optional[str] = None):
        self.root = Path(root)
        self.secret = secret

    # signed preview links (a <video> element cannot send the Bearer token)
    def _signature(self, path: str, expires) -> str:
        digest = hmac.new(self.secret.encode(), f"framecraft-reference:{path}:{expires}".encode(), hashlib.sha256).digest()
        return base64.urlsafe_b64encode(digest).decode().rstrip("=")

    def _token(self, path: str) -> str:
        expires = int(time.time()) + TOKEN_SECONDS
        return f"{expires}.{self._signature(path, expires)}"

    def _verified(self, path: str, value) -> bool:
        if not self.secret:
            return True
        parts = value.split(".") if isinstance(value, str) else []
        expires = parts[0] if parts else ""
        given = parts[1] if len(parts) > 1 else ""
        if not re.fullmatch(r"\d{1,12}", expires) or int(expires) < time.time() or not given:
            return False
        return hmac.compare_digest(self._signature(path, expires), given)

    def _base(self) -> Path:
        self.root.mkdir(parents=True, exist_ok=True)
        if not _is_dir(self.root):
            raise ValueError("The reference root must be a folder.")
        return self.root

    def _directory(self, folder: str, archived: bool = False) -> Path:
        parent = self._base() / folder_name(folder)
        if not _is_dir(parent):
            raise ValueError(MISSING_FOLDER)
        if not archived:
            return parent
        archive = parent / "_archive"
        archive.mkdir(exist_ok=True)
        if not _is_dir(archive):
            raise ValueError("_archive must be a folder.")
        return archive

    def _files(self, folder: str, archived: bool) -> list[dict]:
        location = self.root / folder / "_archive" if archived else self.root / folder
        if not _is_dir(location):
            return []
        rows = []
        for entry in os.scandir(location):
            if not entry.is_file(follow_symlinks=False):
                continue
            try:
                file_name(entry.name)
            except ValueError:
                continue
            info = _lstat(location / entry.name)
            if info is None or not stat.S_ISREG(info.st_mode):
                continue
            path = f"{folder}/{entry.name}"
            row = {"name": entry.name, "path": path, "size": info.st_size,
                   "modified": info.st_mtime_ns // 1_000_000, "archived": archived}
            if self.secret and not archived:
                row["token"] = self._token(path)
            rows.append(row)
        return sorted(rows, key=lambda row: row["name"])

    @staticmethod
    def _move(source: Path, destination: Path) -> None:
        try:
            os.link(source, destination)
        except FileExistsError:
            raise ValueError("A video with that name already exists.")
        try:
            os.unlink(source)
        except OSError:
            try:
                os.unlink(destination)
            except OSError:
                pass
            raise

    def list(self) -> dict:
        names = sorted(entry.name for entry in os.scandir(self._base())
                       if entry.is_dir(follow_symlinks=False) and FOLDER.fullmatch(entry.name))
        return {"folders": [{"name": name, "videos": self._files(name, False), "archived": self._files(name, True)}
                            for name in names]}

    async def upload(self, body: AsyncIterator[bytes], folder, name, length) -> dict:
        name = file_name(name)
        folder = folder_name(folder)
        location = self._directory(folder)
        if js.number(length) > MAX_SIZE:
            raise ValueError(TOO_LARGE)
        temporary = location / f".upload-{uuid.uuid4()}"
        total = 0
        try:
            descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, "wb") as handle:
                async for chunk in body:
                    total += len(chunk)
                    if total > MAX_SIZE:
                        raise ValueError(TOO_LARGE)
                    handle.write(chunk)
            with open(temporary, "rb") as handle:
                header = handle.read(12)
            webm = header[:4] == bytes([26, 69, 223, 163])
            quicktime = header[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free")
            if total < 12 or not (webm if type_of(name) == "video/webm" else quicktime):
                raise ValueError("The file does not match its video format.")
            self._move(temporary, location / name)
            return {"name": name, "path": f"{folder}/{name}"}
        finally:
            try:
                os.unlink(temporary)
            except OSError:
                pass

    def change(self, body: dict) -> dict:
        operation = js.get(body, "operation")
        if operation == "createFolder":
            folder = folder_name(js.get(body, "folder"))
            try:
                (self._base() / folder).mkdir()
            except FileExistsError:
                raise ValueError("A folder with that name already exists.")
            return {"folder": folder}
        folder, name = split_path(js.get(body, "path"))
        source = self._directory(folder, operation == "restore") / name
        info = _lstat(source)
        if info is None or not stat.S_ISREG(info.st_mode):
            raise ValueError("The reference video is no longer in the folder. Refresh the list.")
        target = file_name(js.get(body, "newName")) if operation == "rename" else name
        if operation == "rename" and type_of(target) != type_of(name):
            raise ValueError("Keep the existing file extension.")
        if operation == "rename" and name == target:
            return {"name": name, "path": f"{folder}/{name}"}
        self._move(source, self._directory(folder, operation == "archive") / target)
        return {"name": target, "path": f"{folder}/{target}"}

    def locate(self, path, token) -> Optional[tuple[Path, str]]:
        """The file to stream for a signed preview link, or None (answered with 404)."""
        try:
            folder, name = split_path(path)
        except ValueError:
            return None
        if not self._verified(f"{folder}/{name}", token):
            return None
        try:
            return self._directory(folder) / name, type_of(name)
        except ValueError:
            return None
