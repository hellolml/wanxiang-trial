const paths={coin:'M3 7c0-2 18-2 18 0s-18 2-18 0m0 0v5c0 2 18 2 18 0V7M3 12v5c0 2 18 2 18 0v-5M9 8v11m6-11v11',income:'M4 20V10h4v10M10 20V5h4v15M16 20V12h4v8M2 8l5-5 5 3 7-4m-4 0h4v4',army:'M5 13a7 7 0 0 1 14 0M3 13h18v3H3zM7 16v4h10v-4M12 4v7',tank:'M3 16h18v5H3zM5 16v-5h11v5M8 11V7h7v4M15 8h7M6 19h12',flag:'M5 22V3m0 0h13l-3 4 3 4H5',target:'M12 2v4m0 12v4M2 12h4m12 0h4M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0'};
// Solid silhouettes stay legible over the terrain at phone HUD sizes.
const silhouettes={
 coin:'<g fill="currentColor" stroke="#132c36" stroke-width=".65"><ellipse cx="8" cy="17" rx="6.5" ry="3"/><path d="M1.5 12v5c0 4 13 4 13 0v-5z"/><ellipse cx="8" cy="12" rx="6.5" ry="3"/><path d="M1.5 7v5c0 4 13 4 13 0V7z"/><ellipse cx="8" cy="7" rx="6.5" ry="3"/><path d="M13 10v8c0 3 9 3 9 0v-8z"/><ellipse cx="17.5" cy="10" rx="4.5" ry="2.2"/></g>',
 income:'<path fill="currentColor" stroke="none" d="M2 11 7 5l5 6H9v10H5V11zm11-7 5-3 5 3h-3v17h-4V4z"/>',
 army:'<path fill="currentColor" stroke="none" d="M4 12a8 8 0 0 1 6.5-7.85V2h3v2.15A8 8 0 0 1 20 12h2v4h-4l-1 5H7l-1-5H2v-4zm5 4 1 3h4l1-3z"/>',
 build:'<path fill="currentColor" stroke="none" d="M4 12a8 8 0 0 1 6.5-7.85V2h3v2.15A8 8 0 0 1 20 12h2v3h-4v3c0 2-2 4-6 4s-6-2-6-4v-3H2v-3zm7-7h2v7h-2zM9 15v3h6v-3z"/>',
 map:'<path fill="currentColor" stroke="none" d="m2 5 6-2v17l-6 2zm8-2 5 3v16l-5-3zm7 3 5-2v17l-5 1z"/>',
 home:'<path fill="currentColor" stroke="none" d="m1 11 11-9 11 9-2 2-2-2v11h-5v-7h-4v7H5V11l-2 2z"/>',
 tank:'<g fill="currentColor" stroke="none"><rect x="1" y="14" width="22" height="8" rx="4"/><path d="M5 14v-4h13v4zM8 10V6h8v4z"/><rect x="14" y="6" width="10" height="2" rx="1"/></g>'
};
export const hudIcon=name=>`<svg class="hud-icon hud-${name}" viewBox="0 0 24 24" aria-hidden="true">${silhouettes[name]??`<path d="${paths[name]??paths.army}"/>`}</svg>`;
