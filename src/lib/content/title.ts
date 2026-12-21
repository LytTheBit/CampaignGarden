/**
 * How a page title is shown: folder indexes are written "(Mesi)" in the vault (the brackets keep them
 * first in the file list and make them easy to spot), but readers see "Mesi". A title that merely
 * starts with a bracket, like "(Falsa) Lettera…", is left alone.
 */
export const displayTitle = (title: string): string => title.replace(/^\(([^()]+)\)$/, "$1");
