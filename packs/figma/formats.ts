// Which writing format the model uses. Lines for everything: about twice as fast as HTML and more reliable.
// HTML stays available for comparisons (bench/run.ts --tool html).
import { compile, formatGuide, type Layout } from './layout.ts';
import { compileHtml, htmlGuide } from './html.ts';
import type { Style } from './style.ts';

export type Format = 'lines' | 'html';
export const formats: Record<Format, { read: (source: string, style?: Style) => Layout; guide: (style?: Style) => string }> = {
  lines: { read: compile, guide: formatGuide },
  html: { read: compileHtml, guide: htmlGuide },
};
export const defaultFormat: Format = 'lines';
