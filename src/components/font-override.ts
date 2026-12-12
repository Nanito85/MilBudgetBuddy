import { createContext } from 'react';

/** Font files to use for each weight. Custom fonts cannot be weighted by fontWeight alone. */
export interface FontSet {
  medium: string;
  semibold: string;
  bold: string;
  sizeScale: number;   // makes a small-looking typeface match the system font
}

/** When set, every ThemedText below uses this typeface. null means the system font. */
export const FontOverride = createContext<FontSet | null>(null);
