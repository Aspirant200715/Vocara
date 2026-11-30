"""Known apps and sites for the rules interpreter. Edit here to teach Vocara new names."""

# canonical app name -> spoken aliases (lowercase). Includes common speech mishearings.
# "open code" means VS Code; "go to open code" (two words) is read as OpenCode.
KNOWN_APPS = {
    "claude": ["claude", "claud", "clawd", "cloud", "claude code"],
    "codex": ["codex"],
    "opencode": ["opencode", "open code"],
    "chatgpt": ["chatgpt", "chat gpt", "chat g p t"],
    "vscode": ["vscode", "vs code", "code", "visual studio code"],
    "chrome": ["chrome", "google chrome"],
    "edge": ["edge", "microsoft edge"],
    "firefox": ["firefox"],
    "notepad": ["notepad"],
    "terminal": ["terminal", "command prompt", "powershell"],
    "explorer": ["explorer", "file explorer", "files"],
    "settings": ["settings"],
    "calculator": ["calculator"],
    "spotify": ["spotify"],
    "slack": ["slack"],
    "discord": ["discord"],
    "whatsapp": ["whatsapp", "whats app"],
    "zoom": ["zoom"],
    "teams": ["teams", "microsoft teams"],
    "word": ["word", "microsoft word"],
    "excel": ["excel", "microsoft excel"],
    "powerpoint": ["powerpoint", "power point"],
    # Playground mock apps (Phase 3)
    "chat": ["chat", "chat app"],
    "page": ["page", "page app", "wiki app"],
    "agent": ["agent", "agent app", "coding agent"],
}

KNOWN_SITES = {
    "wikipedia": "https://en.wikipedia.org",
    "wiki": "https://en.wikipedia.org",
    "google": "https://www.google.com",
    "youtube": "https://www.youtube.com",
    "github": "https://github.com",
    "gmail": "https://mail.google.com",
    "google maps": "https://maps.google.com",
    "maps": "https://maps.google.com",
    "reddit": "https://www.reddit.com",
    "amazon": "https://www.amazon.com",
    "linkedin": "https://www.linkedin.com",
    "twitter": "https://x.com",
    "netflix": "https://www.netflix.com",
    "stack overflow": "https://stackoverflow.com",
    "claude.ai": "https://claude.ai",
}

SEARCH_URL = "https://www.google.com/search?q="

# Sites with a search page. Right after opening one, "type X (and press enter)" means "search X".
SEARCHABLE_HOSTS = ("wikipedia.org", "google.com", "youtube.com", "github.com", "amazon.com", "reddit.com",
                    "stackoverflow.com", "bing.com", "duckduckgo.com")

APP_FUZZY_CUTOFF = 85
SITE_FUZZY_CUTOFF = 88
