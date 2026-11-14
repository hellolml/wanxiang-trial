// Imported chassis use metre-based proportions, unlike the earlier oversized
// procedural bodies. Keep the same visible footprint in near and tactical LODs.
const imported=new Set(['tank','scout','builder','engineer','flamer']);
export const battleModelScale=(kind,structure=false)=>structure?1:imported.has(kind)?.60:.48;
