// Shown as text so markup in a document name or link can't run; <br> is honored because translated strings use it.
export const dialogMessageText = (message: unknown) => String(message ?? '').replace(/<br\s*\/?>/gi, '\n')
