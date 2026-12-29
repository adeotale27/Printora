export const COLOUR_HEX = {
  ivory: "#F3EEE3", sand: "#D9CBB9", charcoal: "#2B2C29", olive: "#7B8065", terracotta: "#C46A4A", white: "#FFFFFF",
  black: "#111111", grey: "#9A9A96", gray: "#9A9A96", blue: "#4A6A8A", green: "#5F7F5A", red: "#B0413E", pink: "#E3B5B0",
  beige: "#E4D6C1", brown: "#7A5A42", gold: "#C9A45C", yellow: "#E8C766", orange: "#D98C4A", navy: "#26354A",
};
export const PRESET_COLOURS = ["Ivory", "Sand", "Charcoal", "Olive", "Terracotta", "White", "Black", "Grey", "Blue", "Pink"];
export const colourHex = (name) => COLOUR_HEX[String(name || "").toLowerCase()] || "#CFC6B8";

export const Swatch = ({ name, size = "h-3.5 w-3.5" }) => (
  <span title={name} aria-label={name} className={`inline-block shrink-0 rounded-full border border-black/10 ${size}`} style={{ background: colourHex(name) }} />
);
