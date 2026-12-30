/* ==========================================================================
   アトリエ・オークション — 🖍️ 新人画伯モード（事前登録 5人の画伯プリセット）
   ※友達5人の絵が揃ったら、assets/gahaku/ に画像を置いてここを差し替えるだけでOK！
   ========================================================================== */
(function (root) {
  "use strict";

  function svgToDataUrl(svg) {
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.trim());
  }

  /**
   * 5人の画伯プロフィール（左の枠ほど同数時タイブレーク上位）
   * id は固定スロット名（hokusai / gogh / monet / renoir / degas）に対応
   */
  const GAHAKU_ARTISTS = {
    hokusai: { name: "画伯A（仮）", short: "画伯A", emoji: "💙", years: "画伯コレクション" },
    gogh:    { name: "画伯B（仮）", short: "画伯B", emoji: "💛", years: "画伯コレクション" },
    monet:   { name: "画伯C（仮）", short: "画伯C", emoji: "💚", years: "画伯コレクション" },
    renoir:  { name: "画伯D（仮）", short: "画伯D", emoji: "❤️", years: "画伯コレクション" },
    degas:   { name: "画伯E（仮）", short: "画伯E", emoji: "💜", years: "画伯コレクション" }
  };

  /**
   * 各画伯の作品リスト（1人につき1枚〜最大16枚まで自由に登録可能！
   * カード枚数より少ない場合は自動でローテーション表示されます）
   *
   * 実画像を登録する場合の例：
   *   { file: "assets/gahaku/friend1_01.webp", title: "作品タイトル", date: "2026年作", source: "○○画伯" }
   */
  const GAHAKU_PAINTINGS = {
    hokusai: [
      {
        title: "たぶん大波と富士",
        date: "仮イラスト",
        source: "画伯A アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#f7f1df"/>
          <circle cx="265" cy="48" r="24" fill="#ef4444" stroke="#222" stroke-width="4"/>
          <path d="M165 180 L225 90 L285 180 Z" fill="#3b82f6" stroke="#1e3a8a" stroke-width="5" stroke-linejoin="round"/>
          <path d="M206 118 L225 90 L244 118 Q225 128 206 118 Z" fill="#fff" stroke="#1e3a8a" stroke-width="3"/>
          <path d="M12 205 Q65 85 145 125 Q105 140 120 175 Q175 145 215 190 L310 205 L310 240 L0 240 Z" fill="#1d4ed8" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>
          <circle cx="92" cy="112" r="7" fill="#fff"/><circle cx="122" cy="100" r="9" fill="#fff"/><circle cx="154" cy="118" r="6" fill="#fff"/>
        </svg>`)
      },
      {
        title: "すごく丸いタコ",
        date: "仮イラスト",
        source: "画伯A アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#e0f2fe"/>
          <path d="M90 155 Q70 210 50 205 M120 165 Q115 220 95 218 M160 170 Q165 225 185 218 M195 162 Q220 215 245 205 M220 150 Q260 190 278 175" fill="none" stroke="#dc2626" stroke-width="14" stroke-linecap="round"/>
          <ellipse cx="160" cy="105" rx="68" ry="62" fill="#ef4444" stroke="#7f1d1d" stroke-width="5"/>
          <circle cx="136" cy="102" r="10" fill="#fff" stroke="#111" stroke-width="3"/><circle cx="138" cy="102" r="4" fill="#111"/>
          <circle cx="184" cy="102" r="10" fill="#fff" stroke="#111" stroke-width="3"/><circle cx="182" cy="102" r="4" fill="#111"/>
          <ellipse cx="160" cy="128" rx="14" ry="10" fill="#fca5a5" stroke="#7f1d1d" stroke-width="4"/>
        </svg>`)
      },
      {
        title: "おにぎりの山脈",
        date: "仮イラスト",
        source: "画伯A アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#fefce8"/>
          <path d="M55 200 Q110 60 165 200 Z" fill="#fff" stroke="#1f2937" stroke-width="6" stroke-linejoin="round"/>
          <rect x="85" y="150" width="50" height="50" rx="6" fill="#111827"/>
          <path d="M155 205 Q215 78 275 205 Z" fill="#fff" stroke="#1f2937" stroke-width="6" stroke-linejoin="round"/>
          <rect x="190" y="158" width="50" height="47" rx="6" fill="#111827"/>
          <circle cx="110" cy="112" r="10" fill="#ef4444"/>
          <path d="M30 206 L295 206" stroke="#15803d" stroke-width="7" stroke-linecap="round"/>
        </svg>`)
      }
    ],
    gogh: [
      {
        title: "まぶしすぎる太陽",
        date: "仮イラスト",
        source: "画伯B アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#1e3a8a"/>
          <path d="M25 60 Q75 25 125 60 T225 60 T305 50" fill="none" stroke="#93c5fd" stroke-width="7" stroke-linecap="round" stroke-dasharray="14 10"/>
          <circle cx="160" cy="115" r="52" fill="#facc15" stroke="#d97706" stroke-width="6"/>
          <circle cx="143" cy="108" r="5" fill="#78350f"/><circle cx="177" cy="108" r="5" fill="#78350f"/>
          <path d="M142 132 Q160 148 178 132" fill="none" stroke="#78350f" stroke-width="5" stroke-linecap="round"/>
        </svg>`)
      },
      {
        title: "元気なひまわり",
        date: "仮イラスト",
        source: "画伯B アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#fef3c7"/>
          <path d="M160 230 Q152 170 160 120" fill="none" stroke="#15803d" stroke-width="10" stroke-linecap="round"/>
          <g fill="#facc15" stroke="#b45309" stroke-width="4">
            <ellipse cx="160" cy="48" rx="14" ry="26"/><ellipse cx="160" cy="148" rx="14" ry="26"/>
            <ellipse cx="110" cy="98" rx="26" ry="14"/><ellipse cx="210" cy="98" rx="26" ry="14"/>
            <ellipse cx="124" cy="62" rx="14" ry="24" transform="rotate(-45 124 62)"/>
            <ellipse cx="196" cy="62" rx="14" ry="24" transform="rotate(45 196 62)"/>
            <ellipse cx="124" cy="134" rx="14" ry="24" transform="rotate(45 124 134)"/>
            <ellipse cx="196" cy="134" rx="14" ry="24" transform="rotate(-45 196 134)"/>
          </g>
          <circle cx="160" cy="98" r="32" fill="#78350f" stroke="#451a03" stroke-width="5"/>
          <circle cx="150" cy="94" r="3.5" fill="#fef3c7"/><circle cx="170" cy="94" r="3.5" fill="#fef3c7"/>
          <path d="M150 108 Q160 116 170 108" fill="none" stroke="#fef3c7" stroke-width="3.5" stroke-linecap="round"/>
        </svg>`)
      },
      {
        title: "高級そうなバナナ",
        date: "仮イラスト",
        source: "画伯B アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#fffbeb"/>
          <path d="M78 168 Q175 195 245 78 Q255 62 242 54 Q225 65 215 88 Q165 152 86 142 Q68 145 78 168 Z" fill="#facc15" stroke="#a16207" stroke-width="6" stroke-linejoin="round"/>
          <path d="M238 56 L252 40" stroke="#78350f" stroke-width="8" stroke-linecap="round"/>
          <path d="M115 70 L205 170" stroke="#94a3b8" stroke-width="24" opacity="0.72"/>
        </svg>`)
      }
    ],
    monet: [
      {
        title: "池のカエル様",
        date: "仮イラスト",
        source: "画伯C アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#a7f3d0"/>
          <ellipse cx="160" cy="170" rx="115" ry="42" fill="#10b981" stroke="#065f46" stroke-width="5"/>
          <ellipse cx="160" cy="135" rx="54" ry="42" fill="#4ade80" stroke="#14532d" stroke-width="5"/>
          <circle cx="132" cy="95" r="18" fill="#4ade80" stroke="#14532d" stroke-width="5"/>
          <circle cx="188" cy="95" r="18" fill="#4ade80" stroke="#14532d" stroke-width="5"/>
          <circle cx="132" cy="95" r="8" fill="#fff"/><circle cx="134" cy="95" r="4" fill="#111"/>
          <circle cx="188" cy="95" r="8" fill="#fff"/><circle cx="186" cy="95" r="4" fill="#111"/>
          <path d="M132 142 Q160 158 188 142" fill="none" stroke="#14532d" stroke-width="5" stroke-linecap="round"/>
        </svg>`)
      },
      {
        title: "謎のきのこ森",
        date: "仮イラスト",
        source: "画伯C アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#ecfdf5"/>
          <rect x="136" y="128" width="48" height="82" rx="14" fill="#fef3c7" stroke="#78350f" stroke-width="5"/>
          <path d="M75 135 Q160 25 245 135 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="6" stroke-linejoin="round"/>
          <circle cx="128" cy="98" r="12" fill="#fff"/><circle cx="176" cy="84" r="14" fill="#fff"/><circle cx="204" cy="116" r="9" fill="#fff"/>
          <path d="M20 212 Q160 198 300 212" fill="none" stroke="#059669" stroke-width="10" stroke-linecap="round"/>
        </svg>`)
      },
      {
        title: "すごく眠いネコ",
        date: "仮イラスト",
        source: "画伯C アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#d1fae5"/>
          <path d="M98 92 L106 42 L144 76 Z M222 92 L214 42 L176 76 Z" fill="#fdba74" stroke="#7c2d12" stroke-width="5" stroke-linejoin="round"/>
          <ellipse cx="160" cy="135" rx="74" ry="62" fill="#fed7aa" stroke="#7c2d12" stroke-width="5"/>
          <path d="M122 128 Q134 136 146 128 M174 128 Q186 136 198 128" fill="none" stroke="#1f2937" stroke-width="5" stroke-linecap="round"/>
          <path d="M150 146 Q160 156 170 146" fill="none" stroke="#7c2d12" stroke-width="4" stroke-linecap="round"/>
          <text x="235" y="72" font-size="28" font-weight="800" fill="#047857" font-family="sans-serif">Zzz</text>
        </svg>`)
      }
    ],
    renoir: [
      {
        title: "絶対に美味しいケーキ",
        date: "仮イラスト",
        source: "画伯D アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#fff1f2"/>
          <path d="M75 110 L245 110 L245 192 L75 192 Z" fill="#fef3c7" stroke="#92400e" stroke-width="5"/>
          <rect x="75" y="142" width="170" height="18" fill="#fb7185"/>
          <path d="M75 110 Q95 130 115 110 Q135 130 155 110 Q175 130 195 110 Q215 130 245 110 L245 96 L75 96 Z" fill="#fff" stroke="#e11d48" stroke-width="4"/>
          <circle cx="160" cy="76" r="22" fill="#e11d48" stroke="#881337" stroke-width="4"/>
        </svg>`)
      },
      {
        title: "ほほえむ誰か",
        date: "仮イラスト",
        source: "画伯D アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#ffe4e6"/>
          <path d="M96 240 Q100 175 160 175 Q220 175 224 240 Z" fill="#be123c" stroke="#4c0519" stroke-width="5"/>
          <path d="M108 110 Q104 42 160 42 Q216 42 212 110 L220 175 L100 175 Z" fill="#451a03"/>
          <ellipse cx="160" cy="116" rx="44" ry="52" fill="#fde68a" stroke="#78350f" stroke-width="4"/>
          <circle cx="144" cy="108" r="5" fill="#111"/><circle cx="176" cy="108" r="5" fill="#111"/>
          <circle cx="134" cy="126" r="7" fill="#fda4af"/><circle cx="186" cy="126" r="7" fill="#fda4af"/>
          <path d="M148 136 Q160 144 174 134" fill="none" stroke="#9f1239" stroke-width="4" stroke-linecap="round"/>
        </svg>`)
      },
      {
        title: "全力のリンゴ",
        date: "仮イラスト",
        source: "画伯D アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#fef2f2"/>
          <path d="M160 88 C110 62 72 115 96 168 C114 205 148 206 160 192 C172 206 206 205 224 168 C248 115 210 62 160 88 Z" fill="#e11d48" stroke="#881337" stroke-width="6"/>
          <path d="M160 84 Q165 52 182 44" fill="none" stroke="#78350f" stroke-width="7" stroke-linecap="round"/>
          <ellipse cx="195" cy="60" rx="22" ry="10" transform="rotate(-22 195 60)" fill="#22c55e" stroke="#14532d" stroke-width="4"/>
        </svg>`)
      }
    ],
    degas: [
      {
        title: "棒人間の舞踏会",
        date: "仮イラスト",
        source: "画伯E アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#f5f3ff"/>
          <circle cx="160" cy="62" r="22" fill="#fde68a" stroke="#4c1d95" stroke-width="5"/>
          <path d="M160 84 L160 140 M102 98 Q160 116 218 82" fill="none" stroke="#4c1d95" stroke-width="6" stroke-linecap="round"/>
          <path d="M115 145 L205 145 L186 118 L134 118 Z" fill="#c084fc" stroke="#581c87" stroke-width="5" stroke-linejoin="round"/>
          <path d="M148 145 L130 205 M172 145 L212 186" fill="none" stroke="#4c1d95" stroke-width="6" stroke-linecap="round"/>
          <text x="65" y="70" font-size="24">✨</text><text x="230" y="130" font-size="24">🎵</text>
        </svg>`)
      },
      {
        title: "叫んでない宇宙人",
        date: "仮イラスト",
        source: "画伯E アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#ede9fe"/>
          <path d="M126 70 L110 38 M194 70 L210 38" stroke="#6d28d9" stroke-width="6" stroke-linecap="round"/>
          <circle cx="110" cy="36" r="8" fill="#a855f7"/><circle cx="210" cy="36" r="8" fill="#a855f7"/>
          <ellipse cx="160" cy="126" rx="58" ry="66" fill="#a78bfa" stroke="#4c1d95" stroke-width="5"/>
          <ellipse cx="136" cy="116" rx="16" ry="22" transform="rotate(-12 136 116)" fill="#1e1b4b"/>
          <ellipse cx="184" cy="116" rx="16" ry="22" transform="rotate(12 184 116)" fill="#1e1b4b"/>
          <circle cx="132" cy="110" r="4" fill="#fff"/><circle cx="180" cy="110" r="4" fill="#fff"/>
          <path d="M148 160 L172 160" stroke="#1e1b4b" stroke-width="5" stroke-linecap="round"/>
        </svg>`)
      },
      {
        title: "足が気になるイヌ",
        date: "仮イラスト",
        source: "画伯E アトリエ",
        file: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
          <rect width="320" height="240" fill="#faf5ff"/>
          <ellipse cx="165" cy="142" rx="68" ry="34" fill="#d8b4fe" stroke="#581c87" stroke-width="5"/>
          <circle cx="96" cy="108" r="32" fill="#d8b4fe" stroke="#581c87" stroke-width="5"/>
          <ellipse cx="76" cy="114" rx="10" ry="22" fill="#9333ea" stroke="#581c87" stroke-width="4"/>
          <circle cx="96" cy="102" r="4.5" fill="#111"/><circle cx="72" cy="106" r="6" fill="#111"/>
          <path d="M118 172 L112 214 M142 175 L142 214 M185 175 L185 214 M210 172 L218 214 M232 136 Q262 114 256 96" fill="none" stroke="#581c87" stroke-width="7" stroke-linecap="round"/>
        </svg>`)
      }
    ]
  };

  root.ATELIER_GAHAKU_ARTISTS = GAHAKU_ARTISTS;
  root.ATELIER_GAHAKU_PAINTINGS = GAHAKU_PAINTINGS;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { GAHAKU_ARTISTS: GAHAKU_ARTISTS, GAHAKU_PAINTINGS: GAHAKU_PAINTINGS };
  }
})(typeof window !== "undefined" ? window : globalThis);
