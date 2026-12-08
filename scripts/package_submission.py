"""Package the current working source and submission documents."""
import argparse
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE_ROOT = "smart-laundromat"
ROOT_FILES = {".gitignore", "README.md"}
SUBMISSION_FILES = {
    "backend/.env.example", "frontend/.env.example",
    "docs/AI_LIVE_EVALUATION.json", "docs/AI_USAGE.md", "docs/API.md",
    "docs/ARCHITECTURE.md", "docs/DATABASE.md", "docs/DEPLOYMENT.md",
    "docs/LAUNDRY_AI.md", "docs/TESTING.md", "scripts/package_submission.py",
}
SOURCE_DIRS = {"backend", "docs", "frontend", "scripts", "supabase"}
EXCLUDED_DIRS = {
    ".git", ".next", ".pytest_cache", ".temp", ".venv", "__pycache__",
    "build", "coverage", "dist", "env", "node_modules", "out", "venv",
}
SOURCE_SUFFIXES = {".css", ".ico", ".json", ".md", ".mjs", ".py", ".sql",
                   ".ts", ".tsx", ".txt", ".yaml", ".yml"}
CONFIG_FILES = {".env.example", ".gitignore", "pytest.ini"}
CREDENTIAL_PATTERNS = {
    "Supabase API key": rb"\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{20,}\b",
    "JWT": rb"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}\b",
    "Google API key": rb"\bAIza[0-9A-Za-z_-]{35}\b",
    "GitHub token": rb"\b(?:gh[pousr]_[0-9A-Za-z]{30,}|github_pat_[0-9A-Za-z_]{30,})\b",
    "Render API key": rb"\brnd_[A-Za-z0-9]{20,}\b",
    "AWS access key": rb"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b",
    "Private key": rb"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----",
    "Database password in URI": rb"\bpostgres(?:ql)?://[^\s:/@]+:[^\s/@]+@",
    "Secret assignment": (
        rb"""(?mi)^[ \t]*(?:export[ \t]+)?["']?(?:SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|"""
        rb"""SERVICE_ROLE_KEY|GEMINI_API_KEY|RENDER_API_KEY|DATABASE_PASSWORD)["']?[ \t]*[:=][ \t]*"""
        rb"""["']?(?!your_google_ai_studio_api_key\b)[A-Za-z0-9_./+\-=]{16,}["']?[ \t]*(?:[,#]|$)"""
    ),
}


def credential_findings(data):
    return [label for label, pattern in CREDENTIAL_PATTERNS.items() if re.search(pattern, data)]


def included(path):
    if path.as_posix() in ROOT_FILES:
        return True
    if path.parts[0] not in SOURCE_DIRS or EXCLUDED_DIRS.intersection(path.parts):
        return False
    if any(part.startswith(".") for part in path.parts[:-1]):
        return False
    if path.name.startswith(".env"):
        return (path.parent.as_posix() in {"backend", "frontend"}
                and path.name == ".env.example")
    if path.name.startswith("."):
        return path.name in CONFIG_FILES
    return path.name in CONFIG_FILES or path.suffix in SOURCE_SUFFIXES


def read_sources():
    candidates = subprocess.check_output(
        ["git", "ls-files", "-z", "--cached"], cwd=ROOT
    )
    sources = {}
    tracked = {os.fsdecode(item) for item in candidates.split(b"\0") if item}
    for name in sorted(tracked | SUBMISSION_FILES | ROOT_FILES):
        relative = PurePosixPath(name)
        if not included(relative):
            continue
        source = ROOT / relative
        if source.resolve() != source or source.is_symlink():
            raise SystemExit(f"Refusing to package a symbolic link: {name}")
        if not source.is_file():
            continue  # A tracked file can have an unstaged deletion.
        data = source.read_bytes()
        findings = credential_findings(data)
        if findings:
            raise SystemExit(f"Potential credential in {name} ({', '.join(findings)}); review before packaging.")
        sources[name] = data
    return sources


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new .zip path; existing files are preserved")
    output = parser.parse_args().output
    if output.suffix.lower() != ".zip" or output.exists():
        parser.error("provide a new .zip output path")
    sources = read_sources()
    required = SUBMISSION_FILES | ROOT_FILES
    if missing := required.difference(sources):
        raise SystemExit(f"Missing submission files: {', '.join(sorted(missing))}")
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "x", compression=ZIP_DEFLATED) as archive:
        for name, data in sources.items():
            entry = ZipInfo(f"{ARCHIVE_ROOT}/{name}", date_time=(1980, 1, 1, 0, 0, 0))
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED)
    print(f"Wrote {output} with {len(sources)} files")


if __name__ == "__main__":
    main()
