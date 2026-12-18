/** Text size is a per-device choice (a phone and a desktop often want different sizes), kept in localStorage. */
export const TEXT_SIZES = [
  { id: "normal", label: "Normal" },
  { id: "large", label: "Large" },
  { id: "larger", label: "Larger" },
] as const;
export type TextSize = (typeof TEXT_SIZES)[number]["id"];
export const TEXT_SIZE_KEY = "dx-text-size";

/** Runs before the page paints so the chosen size never flashes back to normal. */
export const TEXT_SIZE_SCRIPT = `try{var t=localStorage.getItem("${TEXT_SIZE_KEY}");if(t==="large"||t==="larger")document.documentElement.dataset.text=t}catch(e){}`;
