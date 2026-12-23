const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const MOD = mac ? "⌘" : "Ctrl";
export const DEL = mac ? "⌫" : "Supr";
export const ALT = mac ? "⌥" : "Alt";
/** "⌘Z" en Mac, "Ctrl+Z" en el resto */
export const combo = (key: string) => (mac ? `⌘${key}` : `Ctrl+${key}`);
