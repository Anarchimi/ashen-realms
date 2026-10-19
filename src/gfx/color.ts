/**
 * Colours are packed as uint32 in ImageData byte order (little-endian ABGR):
 * value = (a << 24) | (b << 16) | (g << 8) | r.
 */
export type Packed = number;

export const TRANSPARENT: Packed = 0;

export function rgba(r: number, g: number, b: number, a = 255): Packed {
  return ((a & 255) << 24 | (b & 255) << 16 | (g & 255) << 8 | (r & 255)) >>> 0;
}

/** Parse '#rrggbb', '#rgb' or 0xRRGGBB into a packed colour. */
export function hex(h: string | number, a = 255): Packed {
  let n: number;
  if (typeof h === 'number') n = h;
  else {
    let s = h.startsWith('#') ? h.slice(1) : h;
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    n = parseInt(s, 16);
  }
  return rgba((n >> 16) & 255, (n >> 8) & 255, n & 255, a);
}

export function R(c: Packed): number { return c & 255; }
export function G(c: Packed): number { return (c >>> 8) & 255; }
export function B(c: Packed): number { return (c >>> 16) & 255; }
export function A(c: Packed): number { return (c >>> 24) & 255; }

export function mix(c1: Packed, c2: Packed, t: number): Packed {
  return rgba(
    Math.round(R(c1) + (R(c2) - R(c1)) * t),
    Math.round(G(c1) + (G(c2) - G(c1)) * t),
    Math.round(B(c1) + (B(c2) - B(c1)) * t),
    Math.round(A(c1) + (A(c2) - A(c1)) * t),
  );
}

/** Multiply brightness (factor < 1 darkens, > 1 brightens). */
export function shade(c: Packed, f: number): Packed {
  return rgba(
    Math.min(255, Math.round(R(c) * f)),
    Math.min(255, Math.round(G(c) * f)),
    Math.min(255, Math.round(B(c) * f)),
    A(c),
  );
}

export function withAlpha(c: Packed, a: number): Packed {
  return ((c & 0x00ffffff) | ((a & 255) << 24)) >>> 0;
}

/** Packed (ABGR) to 0xRRGGBB for Pixi tints. */
export function toRGB(c: Packed): number {
  return (R(c) << 16) | (G(c) << 8) | B(c);
}

export function rgbToCss(n: number): string {
  return '#' + n.toString(16).padStart(6, '0');
}

/** Build an n-step ramp from dark to light around a base hue. */
export function ramp(dark: string, light: string, n: number): Packed[] {
  const a = hex(dark), b = hex(light);
  const out: Packed[] = [];
  for (let i = 0; i < n; i++) out.push(mix(a, b, n === 1 ? 0 : i / (n - 1)));
  return out;
}

/** Multi-stop ramp from an explicit list of hex strings. */
export function rampOf(...stops: string[]): Packed[] {
  return stops.map((s) => hex(s));
}

/** The master palette: an ashen world where ember light is the saturated accent. */
export const PAL = {
  ink: hex('#0d0a0e'),
  ink2: hex('#18131b'),
  ash: rampOf('#1c1a1e', '#2a272c', '#3b373d', '#4f4a50', '#67626a', '#827c84', '#a19ba2', '#c3bec3', '#e2dee0'),
  earth: rampOf('#21170f', '#322216', '#47301f', '#5c3f29', '#735235', '#8b6845', '#a6825a', '#c09f76'),
  moss: rampOf('#161d13', '#1f2a1a', '#2a3822', '#36472b', '#445834', '#566b3e', '#6c814c', '#86995e'),
  pine: rampOf('#0f1914', '#16241b', '#1e3024', '#283d2e', '#334b38'),
  cold: rampOf('#10161f', '#17202d', '#1f2c3d', '#2b3c50', '#3c5166', '#536c80', '#728b9d', '#97aebd'),
  water: rampOf('#0b1622', '#102032', '#162c43', '#1e3a55', '#284b69', '#356080', '#4d7a98'),
  swamp: rampOf('#141c16', '#1b261d', '#243226', '#2e3f2f', '#3b4e39', '#4d5f45'),
  snow: rampOf('#7f909e', '#9cacb9', '#b8c6d0', '#d3dde4', '#e9eff2', '#f7fafb'),
  ember: rampOf('#2a0d05', '#561a08', '#8a2c0d', '#c04614', '#e86d22', '#ff9a3c', '#ffc66b', '#ffe8a8', '#fff8e0'),
  blood: rampOf('#220709', '#3d0d11', '#5e1519', '#842224', '#ab3532', '#cf5545'),
  gloam: rampOf('#0d0712', '#170c1f', '#22112e', '#311741', '#441f59', '#5c2a73', '#7a3a90', '#9f52b0', '#cf7ad6'),
  gold: rampOf('#2e2109', '#54400f', '#806016', '#ab8424', '#d2aa3b', '#ecc962', '#fbe7a1'),
  bone: rampOf('#4a4339', '#666052', '#857d6c', '#a69d88', '#c6bea7', '#e3dcc6'),
  frost: rampOf('#1f3346', '#2d4c66', '#3f6888', '#5a8aab', '#80aecb', '#acd2e6', '#dff1fa'),
  storm: rampOf('#1d2448', '#2c3a78', '#4458b0', '#6c86e0', '#a3baff', '#dbe5ff'),
  venom: rampOf('#16220c', '#233812', '#345218', '#4b711e', '#6a9628', '#97c23e', '#c8ea6a'),
  sand: rampOf('#4a3f2c', '#64563b', '#7f6f4d', '#9b8a62', '#b5a57b', '#cdbf96'),
  basalt: rampOf('#0e0c0d', '#171415', '#211d1e', '#2d2829', '#3b3536', '#4b4445'),
  rust: rampOf('#2b130a', '#4a2310', '#6b3416', '#8c4a20', '#a9632c'),
  steel: rampOf('#1f2329', '#323840', '#4a525c', '#66707b', '#87919b', '#aab3bb', '#d3d9de'),
  iron: rampOf('#24221f', '#38352f', '#4f4b43', '#69645a', '#857f73', '#a39d90'),
  blacksteel: rampOf('#0f1013', '#18191e', '#23252c', '#30333c', '#40444f', '#565b68'),
  starmetal: rampOf('#1a2233', '#26334d', '#384c6e', '#52709a', '#7699c4', '#a7c4e6', '#e0ecff'),
  sunsteel: rampOf('#3a2408', '#664010', '#94621c', '#c58d2c', '#e9b847', '#ffdd7a', '#fff3c4'),
  leather: rampOf('#1e130c', '#2e1d12', '#43291a', '#5a3824', '#714a31', '#8a5f40'),
  cloth: rampOf('#1a1717', '#2a2524', '#3d3634', '#524845', '#6a5e59'),
  wood: rampOf('#1c120b', '#2b1c11', '#3d2817', '#51361f', '#674629', '#7f5a36', '#9a7248'),
  heather: rampOf('#1d141c', '#2b1d29', '#3b2737', '#4e3346', '#644257', '#7c5468'),
  saltglass: rampOf('#2a3a3f', '#3e555b', '#5a777d', '#7fa0a3', '#a9c7c6', '#d6ecea'),
  lava: rampOf('#3b0a03', '#7a1904', '#b83207', '#ef5d0f', '#ff9524', '#ffd05a'),
  skin: [
    rampOf('#2b1912', '#4a2c1e', '#6d4430', '#91603f', '#b17d55', '#cfa07a'), // warm
    rampOf('#2a2020', '#493836', '#6c5550', '#8f7369', '#b09384', '#cfb3a3'), // ashen fair
    rampOf('#1c1311', '#2f201a', '#473126', '#614434', '#7c5843', '#966e55'), // deep
    rampOf('#1d1a20', '#302b35', '#46404d', '#5d5767', '#7a7486', '#9a95a6'), // grey (ashborn)
    rampOf('#151520', '#232333', '#353549', '#4b4b63', '#646582', '#8384a3'), // dusk-blue (duskborn)
    rampOf('#1c1a10', '#2e2c18', '#433f22', '#5a542d', '#716a39', '#8b8349'), // bark (thornkin)
  ],
  hair: [
    rampOf('#140f0c', '#241a14', '#38291e'), // black-brown
    rampOf('#2a1a0e', '#4a2e18', '#6c4626'), // brown
    rampOf('#4a2a10', '#7a4a1e', '#a86b30'), // auburn
    rampOf('#5a4a30', '#8a7650', '#b8a37a'), // blond-ash
    rampOf('#3a3a3e', '#6a6a70', '#a0a0a8'), // grey
    rampOf('#a8a8ae', '#d0d0d4', '#f0f0f2'), // white
    rampOf('#2a1838', '#46285c', '#6a3e86'), // gloam-violet
  ],
};

export const RARITY_COLORS: Record<string, string> = {
  worn: '#8a8580',
  common: '#d9d4cc',
  tempered: '#7ec46a',
  runed: '#5f9cf0',
  exalted: '#b87af0',
  relic: '#f0a030',
  cursed: '#e0454a',
  quest: '#e8d07a',
};
