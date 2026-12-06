// Inline SVG markup for the palette.

export const SEARCH_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

export const MITTY_SVG =
  '<svg width="22" height="22" viewBox="0 0 54 54" fill="none" aria-hidden="true">' +
  '<path d="M12.6372 1.30273C15.1121 0.14659 17.6299 -0.249614 20.3452 0.0908203C21.7671 0.269129 23.7225 0.843448 24.8677 1.41895C27.6702 2.82754 30.3827 5.60958 31.5239 8.24512L31.8853 9.08008L32.9575 9.08301C38.3761 9.09623 43.5486 11.1808 47.4722 14.9316C50.7944 18.1079 52.9027 22.0359 53.7095 26.5527C54.1178 28.8389 54.0904 33.8689 53.6567 36.2402C52.8041 40.9024 50.9046 44.5063 47.6851 47.5703C44.1112 50.9712 39.25 53.0451 32.7241 53.9531C30.9864 54.1947 25.8296 54.1959 24.0288 53.9551C20.2932 53.4553 17.2647 52.5554 14.189 51.0312C9.16292 48.5404 5.52559 44.9889 3.15088 40.2529C1.55394 37.0681 0.938387 34.3023 0.747559 29.4512C0.427636 21.3105 2.49531 12.5943 5.99463 7.33105C8.02316 4.27994 9.89019 2.5858 12.6372 1.30273Z" fill="#FF9D52"/>' +
  '<rect x="19.1738" y="18.5449" width="7.16999" height="16.9334" rx="3.58499" fill="white"/>' +
  '<rect x="37.1753" y="18.5449" width="7.16999" height="16.9334" rx="3.58499" fill="white"/>' +
  "</svg>";

export const GOOGLE_SVG =
  '<svg width="15" height="15" viewBox="0 0 48 48" aria-hidden="true">' +
  '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>' +
  '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>' +
  '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>' +
  '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>' +
  "</svg>";

// Glyphs for the "Search Bookmarks" / "Search History" views, drawn white
// on the Mitty orange tile.
export const VIEW_SVG: Record<string, string> = {
  "mode:bookmarks":
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 2.5h12a1.5 1.5 0 0 1 1.5 1.5v17.2a.8.8 0 0 1-1.25.66L12 17.6l-6.25 4.26a.8.8 0 0 1-1.25-.66V4A1.5 1.5 0 0 1 6 2.5z"/></svg>',
  "mode:history":
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7.5V12l3 2"/></svg>',
};
