# Ticket 02 — Drop Routing and Target Highlighting

Status: claimed

Route drags: folder rows move the source via the existing host move API and refresh the tree; composer drops insert references; file rows, blank areas, source itself, and own subtrees are ignored. Highlight the current folder target during drag. Keep desktop and touch semantics consistent.

Gate: unit (`pnpm test`).