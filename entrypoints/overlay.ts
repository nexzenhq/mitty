import { startPalette } from "@/lib/palette/palette";

// Injected into the active tab by the background worker on the shortcut.
// Running it again toggles the palette.
export default defineUnlistedScript(() => {
  startPalette();
});
