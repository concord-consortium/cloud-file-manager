// Shown as text so markup in a document name or link can't run; <br> is honored because translated strings use it.
export const dialogMessageLines = (message: unknown) => String(message ?? '').trimEnd().split(/\r?\n|<br\s*\/?>/i)
