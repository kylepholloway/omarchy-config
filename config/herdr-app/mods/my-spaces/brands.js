// Kyle's brands: which spaces get a logo instead of a letter tile.
// A space matches a brand when its name (or the folder its first terminal is in)
// contains one of `match`, or its folder is under `folder`. First match wins.
// `color` is the brand's primary (from its repo's tokens/logo); it outlines the
// selected project and its agent cards. Logos live next to this file in brands/ (72px rounded PNG tiles).
// Anything that matches nothing (or has no logo) keeps Herdr's colored letter tile.

export const BRANDS = [
  { name: "Holloway Network", logo: "holloway.png", color: "#F7A26A", folder: "Work/Holloway Network", match: ["holloway", "family-cookbook", "deploy-session"] },
  { name: "Archway", logo: "archway.png", color: "#6B8AFD", folder: "Work/Archway", match: ["archway"] },
  { name: "Rockefeller", logo: "rockefeller.png", color: "#47A664", folder: "Work/Rockefeller", match: ["rockefeller"] },
  { name: "Nessi", logo: "nessi.png", color: "#6BAD99", folder: "Work/Nessi", match: ["nessi"] },
  { name: "SoCo", logo: "soco.png", color: "#CC3333", folder: "Work/SoCo", match: ["soco"] },
  { name: "Personal", logo: "personal.png", color: "#FF6A00", folder: "Work/Personal", match: ["ai-rag-portfolio", "portfolio", "kph"] },
  // The all-purpose home space (system setup, Omarchy, sessions like this one). Last, so
  // Personal's omarchy-config repo still matches Personal by its folder first. A space at
  // home ("~") takes this computer's brand (MACHINES below), so on the Mac it's Mac, not this.
  { name: "Omarchy", logo: "omarchy.png", color: "#9ECE6A", folder: null, match: ["omarchy"] },
  // The Mac's home-folder space, its counterpart to Omarchy there. No match words ("mac" is
  // in too many names): the space is named "Mac".
  { name: "Mac", logo: "mac.png", color: "#A2AAAD", folder: null, match: [] },
];

// Kyle's computers: short hostname (`hostname -s`, lowercase) -> the name the sidebar's
// machine header shows for this computer. Herdr has no account; each computer names the
// machines it adds (`hc machine add <ssh host> --name Omarchy`), so use the same names there.
export const MACHINES = {
  omarchy: "Omarchy",
  kyle: "Mac",
};

// The display name for a hostname, or null to keep "This computer".
export const machineLabel = (host) => MACHINES[(host ?? "").toLowerCase()] ?? null;

const DIR = "mods/my-spaces/brands/";

// This computer's short hostname, once the sidebar has asked (setHost).
let HOST = null;
export const setHost = (host) => { HOST = (host ?? "").toLowerCase() || null; };

// The brand for a space name, (optionally) a live folder and its machine (null: this computer), or null.
export function brandFor(name, folder, machine = null) {
  const n = (name ?? "").toLowerCase();
  const f = (folder ?? "").toLowerCase();
  if (n === "~") return machine ? null : BRANDS.find((b) => b.name === MACHINES[HOST]) ?? null;
  for (const b of BRANDS) {
    if (n === b.name.toLowerCase() || (b.also ?? []).includes(n)) return b;
    if (b.match.some((m) => n.includes(m))) return b;
  }
  for (const b of BRANDS) {
    if (b.folder && f.includes("/" + b.folder.toLowerCase())) return b;
    if (b.match.some((m) => f.split("/").pop().includes(m))) return b;
  }
  return null;
}

export const logoPath = (b) => DIR + b.logo;

// Kyle's other machines (the names `hc machine ls` shows) and how the sidebar marks them:
// `label` is the header's name (the machine's own name otherwise), `note` optional text after it,
// and an optional `color` (hex or theme token) tints its icon, name and card
// border. Left out, the card uses the theme's border like this computer's.
export const REMOTES = {
  "vm-ai": { label: "Homelab" },
};

export const remoteFor = (name) => (name ? REMOTES[name] ?? null : null);
