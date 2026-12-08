import type { Request, Response } from 'express';

export type PortraitRoleStyle =
  | 'student'
  | 'teacher'
  | 'admin'
  | 'bursar'
  | 'librarian'
  | 'nurse'
  | 'canteen'
  | 'driver'
  | 'security'
  | 'estate'
  | 'matron'
  | 'parent';

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const SKIN_TONES = [
  { base: '#6f422b', shadow: '#56301d' },
  { base: '#8c5538', shadow: '#6f4027' },
  { base: '#a56947', shadow: '#845032' },
  { base: '#5a321f', shadow: '#422214' },
  { base: '#c58c65', shadow: '#a16b47' },
  { base: '#7c4b32', shadow: '#603722' },
  { base: '#d9a47f', shadow: '#b57f5b' },
];

const BACKDROPS = [
  ['#eef7f4', '#d1fae5'],
  ['#faf8f3', '#e2e8f0'],
  ['#f0f9ff', '#dbeafe'],
  ['#fefce8', '#fef3c7'],
  ['#f5f3ff', '#ede9fe'],
  ['#ecfdf5', '#ccfbf1'],
];

const HAIR_COLORS = ['#111827', '#1e1b18', '#292524', '#1f2937', '#3f2e21'];

export function buildPortraitPath(params: {
  role: PortraitRoleStyle;
  gender?: 'Male' | 'Female' | string;
  code: string;
}): string {
  const g = String(params.gender || '').toLowerCase().startsWith('f') ? 'F' : 'M';
  const cleanCode = encodeURIComponent(String(params.code || '001').replace(/[^a-zA-Z0-9_-]/g, '-'));
  const cleanRole = encodeURIComponent(params.role);
  return `/assets/portraits/${cleanRole}-${g}-${cleanCode}.svg`;
}

export function inferStaffPortraitRole(designation: string, department: string, staffType: string): PortraitRoleStyle {
  const text = `${designation} ${department}`.toLowerCase();
  if (text.includes('nurse') || text.includes('infirmary') || text.includes('clinic') || text.includes('health')) {
    return 'nurse';
  }
  if (text.includes('canteen') || text.includes('chef') || text.includes('cook') || text.includes('catering') || text.includes('kitchen')) {
    return 'canteen';
  }
  if (text.includes('driver') || text.includes('transport') || text.includes('bus') || text.includes('fleet')) {
    return 'driver';
  }
  if (text.includes('security') || text.includes('gate') || text.includes('guard') || text.includes('patrol')) {
    return 'security';
  }
  if (text.includes('matron') || text.includes('warden') || text.includes('hostel') || text.includes('boarding')) {
    return 'matron';
  }
  if (text.includes('clean') || text.includes('janitor') || text.includes('garden') || text.includes('electric') || text.includes('plumb') || text.includes('estate') || text.includes('maintenance')) {
    return 'estate';
  }
  if (text.includes('librar')) {
    return 'librarian';
  }
  if (text.includes('bursar') || text.includes('account') || text.includes('cashier') || text.includes('finance')) {
    return 'bursar';
  }
  if (staffType === 'Non-Teaching' || text.includes('headteacher') || text.includes('registrar') || text.includes('admin')) {
    return 'admin';
  }
  return 'teacher';
}

export function renderStudioPortraitSvg(slug: string): string {
  const clean = slug.replace(/\.svg$/i, '');
  const parts = clean.split('-');
  const roleRaw = (parts[0] || 'student') as PortraitRoleStyle;
  const genderFlag = (parts[1] || 'M').toUpperCase();
  const isFemale = genderFlag === 'F';
  const seed = hashString(clean);

  const skin = SKIN_TONES[seed % SKIN_TONES.length];
  const backdrop = BACKDROPS[(seed >>> 3) % BACKDROPS.length];
  const hairColor = HAIR_COLORS[(seed >>> 6) % HAIR_COLORS.length];
  const hasGlasses = (seed >>> 9) % 5 === 0;
  const hairStyleIdx = (seed >>> 11) % 4;
  const hijabOption = isFemale && (seed >>> 14) % 9 === 0;

  let attirePrimary = '#047857';
  let attireSecondary = '#065f46';
  let shirtFill = '#ffffff';
  let tieOrAccent = '#d97706';

  switch (roleRaw) {
    case 'student':
      attirePrimary = '#047857';
      attireSecondary = '#064e3b';
      shirtFill = '#ffffff';
      tieOrAccent = '#eab308';
      break;
    case 'teacher':
      attirePrimary = '#1e293b';
      attireSecondary = '#0f172a';
      shirtFill = '#f8fafc';
      tieOrAccent = '#047857';
      break;
    case 'nurse':
      attirePrimary = '#0d9488';
      attireSecondary = '#115e59';
      shirtFill = '#ccfbf1';
      tieOrAccent = '#f43f5e';
      break;
    case 'canteen':
      attirePrimary = '#f8fafc';
      attireSecondary = '#cbd5e1';
      shirtFill = '#ffffff';
      tieOrAccent = '#047857';
      break;
    case 'security':
      attirePrimary = '#172554';
      attireSecondary = '#0f172a';
      shirtFill = '#dbeafe';
      tieOrAccent = '#eab308';
      break;
    case 'driver':
      attirePrimary = '#1d4ed8';
      attireSecondary = '#1e3a8a';
      shirtFill = '#eff6ff';
      tieOrAccent = '#f59e0b';
      break;
    case 'estate':
      attirePrimary = '#3f6212';
      attireSecondary = '#365314';
      shirtFill = '#ecfccb';
      tieOrAccent = '#f59e0b';
      break;
    case 'matron':
      attirePrimary = '#6d28d9';
      attireSecondary = '#4c1d95';
      shirtFill = '#f5f3ff';
      tieOrAccent = '#f472b6';
      break;
    case 'bursar':
    case 'admin':
      attirePrimary = '#0f172a';
      attireSecondary = '#020617';
      shirtFill = '#ffffff';
      tieOrAccent = '#047857';
      break;
    case 'librarian':
      attirePrimary = '#7c2d12';
      attireSecondary = '#431407';
      shirtFill = '#fff7ed';
      tieOrAccent = '#047857';
      break;
    case 'parent':
      attirePrimary = '#334155';
      attireSecondary = '#1e293b';
      shirtFill = '#f8fafc';
      tieOrAccent = '#059669';
      break;
  }

  let hairBack = '';
  let hairFront = '';

  if (hijabOption) {
    hairBack = `<path d="M56 128 C54 64 80 34 120 34 C160 34 186 64 184 128 L188 182 L52 182 Z" fill="${attirePrimary}" />`;
    hairFront = `<path d="M68 88 C74 52 96 42 120 42 C144 42 166 52 172 88 C158 68 140 62 120 62 C100 62 82 68 68 88 Z" fill="${attireSecondary}" />`;
  } else if (isFemale) {
    if (hairStyleIdx === 0) {
      // Twin puffs / afro buns
      hairBack = `<circle cx="72" cy="64" r="24" fill="${hairColor}" /><circle cx="168" cy="64" r="24" fill="${hairColor}" /><ellipse cx="120" cy="84" rx="52" ry="44" fill="${hairColor}" />`;
      hairFront = `<path d="M74 86 C82 54 158 54 166 86 C150 66 90 66 74 86 Z" fill="${hairColor}" />`;
    } else if (hairStyleIdx === 1) {
      // Braided bob
      hairBack = `<path d="M64 86 C64 42 176 42 176 86 L180 156 L60 156 Z" fill="${hairColor}" />`;
      hairFront = `<path d="M72 86 C80 54 160 54 168 86 C144 68 96 68 72 86 Z" fill="${hairColor}" />`;
    } else if (hairStyleIdx === 2) {
      // High top bun
      hairBack = `<circle cx="120" cy="38" r="24" fill="${hairColor}" /><ellipse cx="120" cy="82" rx="49" ry="40" fill="${hairColor}" />`;
      hairFront = `<path d="M74 84 C84 52 156 52 166 84 C146 66 94 66 74 84 Z" fill="${hairColor}" />`;
    } else {
      // Sleek curly shoulder hair
      hairBack = `<ellipse cx="120" cy="88" rx="54" ry="48" fill="${hairColor}" /><circle cx="70" cy="116" r="18" fill="${hairColor}" /><circle cx="170" cy="116" r="18" fill="${hairColor}" />`;
      hairFront = `<path d="M72 82 C88 50 152 50 168 82 C142 64 98 64 72 82 Z" fill="${hairColor}" />`;
    }
  } else {
    if (hairStyleIdx === 0) {
      // Crisp fade
      hairBack = `<path d="M73 92 C72 48 168 48 167 92 Z" fill="${hairColor}" />`;
      hairFront = `<path d="M75 84 C82 52 158 52 165 84 C148 68 92 68 75 84 Z" fill="${hairColor}" />`;
    } else if (hairStyleIdx === 1) {
      // Short curly afro top
      hairBack = `<path d="M70 90 C66 44 174 44 170 90 Z" fill="${hairColor}" />`;
      hairFront = `<circle cx="92" cy="54" r="13" fill="${hairColor}" /><circle cx="112" cy="48" r="14" fill="${hairColor}" /><circle cx="134" cy="49" r="14" fill="${hairColor}" /><circle cx="150" cy="57" r="12" fill="${hairColor}" />`;
    } else if (hairStyleIdx === 2) {
      // Side part neat cut
      hairBack = `<path d="M73 90 C73 46 167 46 167 90 Z" fill="${hairColor}" />`;
      hairFront = `<path d="M74 84 C80 50 156 46 166 80 C142 66 98 70 74 84 Z" fill="${hairColor}" />`;
    } else {
      // Low brush cut
      hairBack = `<path d="M74 92 C74 52 166 52 166 92 Z" fill="${hairColor}" />`;
      hairFront = `<path d="M76 80 C90 58 150 58 164 80 C146 70 94 70 76 80 Z" fill="${hairColor}" />`;
    }
  }

  const glassesSvg = hasGlasses
    ? `<g stroke="#1e293b" stroke-width="2.4" fill="rgba(255,255,255,0.16)">
         <rect x="85" y="96" width="27" height="17" rx="5" />
         <rect x="128" y="96" width="27" height="17" rx="5" />
         <line x1="112" y1="103" x2="128" y2="103" />
       </g>`
    : '';

  const chefHatSvg =
    roleRaw === 'canteen'
      ? `<path d="M84 54 C76 34 94 22 120 22 C146 22 164 34 156 54 Z" fill="#ffffff" stroke="#cbd5e1" stroke-width="2" />
         <rect x="86" y="48" width="68" height="12" rx="3" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5" />`
      : '';

  const securityBadges =
    roleRaw === 'security'
      ? `<rect x="64" y="182" width="18" height="7" rx="2" fill="#eab308" />
         <rect x="158" y="182" width="18" height="7" rx="2" fill="#eab308" />`
      : '';

  const nurseStetho =
    roleRaw === 'nurse'
      ? `<path d="M98 164 C96 196 106 212 120 212 C134 212 144 196 142 164" fill="none" stroke="#e2e8f0" stroke-width="3.5" stroke-linecap="round" />
         <circle cx="120" cy="216" r="6" fill="#f8fafc" stroke="#64748b" stroke-width="2" />`
      : '';

  const tieSvg =
    roleRaw === 'student' || roleRaw === 'teacher' || roleRaw === 'admin' || roleRaw === 'bursar'
      ? `<polygon points="115,172 125,172 128,218 120,228 112,218" fill="${tieOrAccent}" />
         <polygon points="113,166 127,166 124,174 116,174" fill="${tieOrAccent}" />`
      : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${backdrop[0]}"/>
      <stop offset="100%" stop-color="${backdrop[1]}"/>
    </linearGradient>
    <linearGradient id="coat" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${attirePrimary}"/>
      <stop offset="100%" stop-color="${attireSecondary}"/>
    </linearGradient>
  </defs>
  <rect width="240" height="240" rx="28" fill="url(#bg)"/>
  <circle cx="120" cy="118" r="88" fill="#ffffff" fill-opacity="0.45"/>
  ${hairBack}
  <!-- Neck & Ears -->
  <circle cx="72" cy="110" r="9" fill="${skin.shadow}"/>
  <circle cx="168" cy="110" r="9" fill="${skin.shadow}"/>
  <rect x="104" y="138" width="32" height="36" rx="14" fill="${skin.shadow}"/>
  <!-- Shoulders & Uniform -->
  <path d="M36 240 C38 186 72 164 120 164 C168 164 202 186 204 240 Z" fill="url(#coat)"/>
  <polygon points="94,166 120,224 146,166" fill="${shirtFill}"/>
  <polygon points="96,164 116,178 106,184" fill="${shirtFill}" stroke="#cbd5e1" stroke-width="1"/>
  <polygon points="144,164 124,178 134,184" fill="${shirtFill}" stroke="#cbd5e1" stroke-width="1"/>
  ${tieSvg}
  ${securityBadges}
  ${nurseStetho}
  <!-- Face -->
  <rect x="76" y="64" width="88" height="94" rx="44" fill="${skin.base}"/>
  ${hairFront}
  ${chefHatSvg}
  <!-- Eyebrows & Eyes -->
  <path d="M90 94 Q99 89 108 93" fill="none" stroke="#1e1b18" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M132 93 Q141 89 150 94" fill="none" stroke="#1e1b18" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="99" cy="105" r="4.5" fill="#111827"/>
  <circle cx="141" cy="105" r="4.5" fill="#111827"/>
  <circle cx="100.5" cy="103.5" r="1.4" fill="#ffffff"/>
  <circle cx="142.5" cy="103.5" r="1.4" fill="#ffffff"/>
  ${glassesSvg}
  <!-- Nose & Smile -->
  <path d="M120 108 L117 121 Q120 124 124 121" fill="none" stroke="${skin.shadow}" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M105 132 Q120 143 135 132" fill="none" stroke="#3f1d14" stroke-width="2.8" stroke-linecap="round"/>
  <path d="M109 134 Q120 140 131 134" fill="#ffffff" fill-opacity="0.88"/>
</svg>`;
}

export function handlePortraitRequest(req: Request, res: Response) {
  const rawName = String(req.params.filename || 'student-M-1001.svg').slice(0, 120);
  const svg = renderStudioPortraitSvg(rawName);
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(svg);
}
