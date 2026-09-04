---
name: Assignment answer finalization
description: Durable data-integrity rule for graded freeform answers with autosave
---

Graded assignment submission must carry the complete current answers and keystroke traces as an authoritative final snapshot. The server must serialize that snapshot against autosaves and reject later stale writes. While the attempt is open, every edit must also be written synchronously to an on-device draft, and navigation must force a server save before leaving the question.

**Why:** Saving on every edit can produce out-of-order requests; an older short fragment may arrive after a newer multi-paragraph answer and silently overwrite it before grading. Debounced server saves alone also leave a loss window during immediate reloads or navigation.

**How to apply:** Do not enable the answer box until an attempt exists. Debounce and sequence ordinary autosaves, show the confirmed character count, keep the local draft until the server confirms the same current text, and force saves before question navigation. Never depend on autosave completion for grading: lock the attempt, persist the submitted snapshot, close it to further saves, and only then grade the stored text.