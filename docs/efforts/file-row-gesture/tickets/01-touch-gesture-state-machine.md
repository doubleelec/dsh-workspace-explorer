# Ticket 01 — Touch Gesture State Machine

Status: claimed

Implement time-gated file-row touch behavior: before 400ms only tap; at 400ms arm drag with vibration and visual lift; tolerate isotropic small movement; at 1200ms static hold open the existing context menu and suppress drag/reference emission; significant movement arms actual drag. Do not change drop targets in this ticket.

Gate: unit (`pnpm test`).