// Dialog messages are shown as text, so markup in a document name or link can't run.
// Translated messages use <br> for line breaks, so it is the one tag honored.
export const dialogMessageText = (message: unknown) => String(message ?? '').replace(/<br\s*\/?>/gi, '\n')
