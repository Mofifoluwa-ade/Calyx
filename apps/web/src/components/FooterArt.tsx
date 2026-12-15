export function FooterArt() {
  return (
    <svg
      viewBox="0 0 480 240"
      className="sf-art-svg"
      role="img"
      aria-label="Calyx illustration: ticket slips leading to a calyx bud with a seed"
    >
      <defs>
        <radialGradient id="fa-glow" cx="66%" cy="52%" r="62%">
          <stop offset="0%" stopColor="#2b6e5d" stopOpacity=".55" />
          <stop offset="100%" stopColor="#12352e" stopOpacity="0" />
        </radialGradient>
        <pattern id="fa-dots" width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="1" fill="#b7efc8" fillOpacity=".16" />
        </pattern>
        <linearGradient id="fa-petal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#d9f8e2" />
          <stop offset="100%" stopColor="#86e0a8" />
        </linearGradient>
      </defs>

      <rect x="1" y="1" width="478" height="238" rx="26" fill="rgba(255,255,255,0.02)" stroke="#b7efc8" strokeOpacity=".14" />
      <rect x="1" y="1" width="478" height="238" rx="26" fill="url(#fa-glow)" />
      <rect x="14" y="14" width="452" height="212" rx="20" fill="url(#fa-dots)" />

      {/* Orbits */}
      <g stroke="#b7efc8" fill="none">
        <circle cx="322" cy="124" r="146" strokeOpacity=".08" />
        <circle cx="322" cy="124" r="114" strokeOpacity=".13" />
        <circle cx="322" cy="124" r="86" strokeOpacity=".22" strokeDasharray="2 8" />
        <circle cx="322" cy="124" r="58" strokeOpacity=".12" />
      </g>

      {/* Outer soft sepals */}
      <g transform="translate(322 128) rotate(-36) scale(2.55) translate(-32 -32)" opacity=".2">
        <path d="M32 47 C19 47 10 38 7 22 C18 25 27 33 32 47 Z" fill="#b7efc8" />
      </g>
      <g transform="translate(322 128) rotate(36) scale(2.55) translate(-32 -32)" opacity=".2">
        <path d="M32 47 C45 47 54 38 57 22 C46 25 37 33 32 47 Z" fill="#b7efc8" />
      </g>

      {/* Stems and leaves */}
      <path d="M322 194 C302 206 272 214 236 216" stroke="#86e0a8" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M292 207 C280 190 262 183 242 183 C251 198 268 209 292 207 Z" fill="#86e0a8" fillOpacity=".24" />
      <path d="M342 202 C358 190 376 186 394 190 C382 204 362 211 342 202 Z" fill="#86e0a8" fillOpacity=".18" />

      {/* Main Calyx mark */}
      <g transform="translate(322 128) scale(2.6) translate(-32 -32)">
        <path d="M32 47 C21 45 14 36 12 22 C21 25 28 34 32 47 Z" fill="#86e0a8" />
        <path d="M32 47 C43 45 50 36 52 22 C43 25 36 34 32 47 Z" fill="#86e0a8" />
        <path d="M32 12 C38.5 20 39.5 32 32 45 C24.5 32 25.5 20 32 12 Z" fill="url(#fa-petal)" />
        <path d="M32 27.2 L35 31.5 L32 35.8 L29 31.5 Z" fill="#12352e" />
      </g>
      <path d="M326 66 L327.4 69.6 L331 71 L327.4 72.4 L326 76 L324.6 72.4 L321 71 L324.6 69.6 Z" fill="#d9f8e2" fillOpacity=".9" />

      {/* Ticket slips */}
      <g transform="translate(26 36) rotate(-8)">
        <rect x="3" y="5" width="132" height="78" rx="14" fill="#04120f" fillOpacity=".25" />
        <rect width="132" height="78" rx="14" fill="#fffefa" />
        <rect x="13" y="13" width="44" height="10" rx="5" fill="#ddeafe" />
        <circle cx="20" cy="18" r="2" fill="#315fa0" />
        <rect x="14" y="34" width="84" height="8" rx="4" fill="#12352e" />
        <rect x="14" y="48" width="58" height="6" rx="3" fill="#758078" fillOpacity=".5" />
        <line x1="14" y1="62" x2="118" y2="62" stroke="#dcdcd1" strokeDasharray="3 4" />
        <circle cx="112" cy="21" r="10" fill="#12352e" />
        <path d="M112 16.5 L114.7 21 L112 25.5 L109.3 21 Z" fill="#b7efc8" />
      </g>

      <g transform="translate(176 8) rotate(7)">
        <rect x="2" y="4" width="94" height="54" rx="12" fill="#04120f" fillOpacity=".2" />
        <rect width="94" height="54" rx="12" fill="#ddeafe" />
        <rect x="11" y="10" width="34" height="7" rx="3.5" fill="#315fa0" fillOpacity=".7" />
        <rect x="11" y="25" width="58" height="6" rx="3" fill="#315fa0" fillOpacity=".35" />
        <rect x="11" y="37" width="38" height="5" rx="2.5" fill="#315fa0" fillOpacity=".22" />
        <circle cx="77" cy="38" r="5" fill="#315fa0" fillOpacity=".32" />
      </g>

      <g transform="translate(6 132) rotate(5)">
        <rect x="3" y="5" width="128" height="70" rx="14" fill="#04120f" fillOpacity=".22" />
        <rect width="128" height="70" rx="14" fill="#b7efc8" />
        <rect x="13" y="13" width="38" height="8" rx="4" fill="#12352e" fillOpacity=".8" />
        <rect x="13" y="31" width="76" height="7" rx="3.5" fill="#12352e" fillOpacity=".5" />
        <rect x="13" y="45" width="46" height="6" rx="3" fill="#12352e" fillOpacity=".32" />
        <circle cx="103" cy="38" r="10" fill="#12352e" fillOpacity=".12" />
        <path d="M99 38 H107 M103 34 V42" stroke="#12352e" strokeOpacity=".6" strokeWidth="1.6" strokeLinecap="round" />
      </g>

      {/* Coral seed + dotted path */}
      <circle cx="150" cy="121" r="11" fill="#f7c6b7" fillOpacity=".92" />
      <path d="M150 115 L153.6 121 L150 127 L146.4 121 Z" fill="#12352e" fillOpacity=".75" />
      <path d="M164 124 C204 118 212 170 258 154" stroke="#b7efc8" strokeOpacity=".42" strokeWidth="1.4" strokeLinecap="round" strokeDasharray="3 7" fill="none" />
      <circle cx="258" cy="154" r="4" fill="#b7efc8" />

      {/* Sparkles */}
      <path d="M430 34 L432.2 39.2 L437.5 41.5 L432.2 43.8 L430 49 L427.8 43.8 L422.5 41.5 L427.8 39.2 Z" fill="#b7efc8" fillOpacity=".7" />
      <path d="M58 198 L59.5 201.4 L63 203 L59.5 204.6 L58 208 L56.5 204.6 L53 203 L56.5 201.4 Z" fill="#f7c6b7" fillOpacity=".75" />
      <circle cx="442" cy="190" r="3" fill="#b7efc8" fillOpacity=".45" />
      <circle cx="386" cy="26" r="2.3" fill="#d9f8e2" fillOpacity=".6" />
    </svg>
  );
}
