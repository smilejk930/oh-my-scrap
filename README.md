<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/title-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/title-light.svg" />
    <img alt="Oh My Scrap" src="./docs/assets/title-light.svg" width="320" />
  </picture>
  <p>Turn links into knowledge.</p>
  <p>
    <strong>English</strong> &nbsp;·&nbsp;
    <a href="./docs/README.ko.md">한국어</a> &nbsp;·&nbsp;
    <a href="./docs/README.zh-CN.md">简体中文</a> &nbsp;·&nbsp;
    <a href="./docs/README.ja.md">日本語</a>
  </p>
</div>

---

## What is Oh My Scrap?
Oh My Scrap is an **AI-powered personal archiving tool** designed to help you capture and organize digital knowledge effortlessly. Instead of just saving links, **Oh My Scrap** reads, understands, and summarizes them for you.

## ✨ Core Features

### 1. Secure & Instant Google Login
- No more forgotten passwords. Sign in securely using your **Google account**.
- Your personal archive is synced in real time and accessible from any device.

### 2. Instant Async Scraping & Screenshot Capture
- **1-Second Background Ingest**: Paste a URL, share from mobile via the PWA share sheet, or save from desktop using the bookmarklet—the dialog closes immediately while background scraping and AI analysis complete automatically.
- **Naver Map & KakaoMap Links**: Shared places are saved with their name, details, and photo, and routes with their destination and travel mode—without AI and without using credits.
- **Screenshot / Image Multimodal Capture**: Paste, drag-and-drop, upload, or share images directly to extract structured summaries for products, places, recipes, or technical notes.

### 3. AI-Powered Analysis & Summarization
- **AI Toggle (ON/OFF)**: Choose whether to run AI analysis for each scrap—turn it OFF for quick link saving, or keep it ON for deep structured insights.
- **Multilingual Support**: Generate summaries and insights in **English, Korean, Japanese, or Simplified Chinese**.
- **Automatic Tagging, Domain Templates & Suggested Prompts**: Formats summaries cleanly by content type (`general`, `tech`, `recipe`, `video`, `place`, `product`), extracts relevant tags, and proposes content-specific follow-up prompts.

### 4. YouTube Video Understanding
- **Adaptive Multimodal Analysis**: Videos up to **3 minutes** run full multimodal video analysis; videos between **3 and 20 minutes** automatically switch to low-resolution multimodal analysis (`MEDIA_RESOLUTION_LOW`).
- **Official Long-Video Pipeline**: Videos over **20 minutes** summarize from official YouTube Data API v3 descriptions when available, or fall back cleanly to metadata-only bookmarking.

### 5. Deep Scrap AI Chat
- **In-Context Q&A**: Ask follow-up questions directly inside any scrap's detail pane, answered from the original page itself (or the summary when the page can't be read).
- **Personalized & Domain Action Chips**: Trigger AI-suggested prompts or domain-tailored 1-click action chips (e.g., recipe scaling and substitutions, architecture takeaways, product comparisons).
- **Saved Conversations**: Questions and answers are kept with each scrap across devices until you delete them.
- **1-Click Save to Note**: Append the full AI answer, exactly as shown, to your personal note.

### 6. Topic Spaces & AI Auto-Classification
- **Spaces, All & Inbox**: Group scraps into up to 30 custom **Spaces** with custom icons, color themes, and topic descriptions alongside **All** and **Inbox** filters.
- **Auto-Matching on Save**: High-confidence scraps are assigned to matching Spaces automatically, while medium-confidence matches show 1-click Accept/Dismiss suggestions.
- **Batch AI Auto-Organize**: Classify unassigned Inbox scraps into existing Spaces or preview and create AI-suggested Spaces in one click.

### 7. Space AI Synthesis & Saved Insights
- **5 Synthesis Modes**: Transform up to 30 scraps in a Space into structured Markdown reports using **Executive Briefing**, **Comparison Table**, **Action Plan / Itinerary** (with interactive checklists), **Draft Outline**, or **Custom Instruction**.
- **Verifiable Citations & Saved Artifacts**: Inline **Source N** citation badges jump directly to the underlying scrap, including on public share pages, and up to 10 insight artifacts per Space can be saved and copied as Markdown.

### 8. Public Space Sharing & Zero-Quota Cloning
- **Privacy-First Public Snapshots**: Publish any Space as a clean read-only page (`/s/:shareId`) with personal notes and screenshots excluded by default, optional curator attribution, and up to 5 selected insights—refresh or revoke anytime.
- **Zero-Quota 1-Click Clone**: Signed-in visitors can clone a shared Space (scraps and saved insights) into their own archive without spending AI quota, with automatic duplicate detection.

### 9. Personal Knowledge Archive, Scoped Ask AI & Responsive PWA
- **Space-Scoped Ask AI**: Natural-language Q&A powered by hybrid lexical retrieval across your entire archive, Inbox, or a specific Space.
- **Flexible Workspace**: Switch between **List View** and **Card View**, browse with a collapsible Space Rail and resizable split detail pane on desktop or a quick Space bar on mobile, and organize with pins, notes, interactive checklists, tag cloud filters, and the Rediscover time-capsule.

---

## 📚 Documentation
- [Architecture & Tech Stack](./docs/ARCHITECTURE.md) — Tech stack, system overview, invariants, and module boundaries.

## 📄 License
This project is licensed under the **Apache License 2.0** — see the [LICENSE](./LICENSE) file for details.

---

### Created by smilejk930
*Created with focus on visual excellence and AI productivity.*
