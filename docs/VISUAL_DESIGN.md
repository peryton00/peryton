# Peryton — Visual Design Source of Truth

## Implementation note

The tokens, SCSS components, Phosphor icons, local fonts and splash are implemented in the web/mobile interfaces. The remaining sections describe visual targets where implementation differs: generated PDFs currently use Helvetica rather than the custom display fonts/emblem. CSS also uses color/border transitions; the composite-only rule is the target for large animated surfaces, not a claim that every existing transition is composite-only.

> **Brand Mantra:** `FROM IDEA TO ALGORITHM` · `BUILD • EXPERIMENT • LEARN • REPEAT`

---

## 1. Logo & SVG System

The Peryton mark is derived from the uploaded metallic dragon/griffin emblem:
- **Geometry**: Angular, faceted left-facing mythical head/wing profile centered inside a fine orbital reticle circle (`stroke-width: 1px`) with 4 cardinal anchor dots (North, East, South, West) and subtle crosshairs.
- **Surface & Lighting**: Brushed ice-silver metallic gradient (`#E8F1FF` → `#94A8C8` → `#2C3E66`) with electric-blue rim-light (`#007FFF` / `#52E8FF`) along the lower/outer edges and a glowing `#0AFFFF` / `#007FFF` eye.
- **Deliverable SVG Assets** (to be generated in Phase 1):
  - `peryton-mark.svg` — Emblem + orbital reticle (used for app icon, favicon, sidebar, mobile splash, Tauri tray).
  - `peryton-lockup.svg` — Emblem + `PERYTON` wordmark in **Nevera** (used for login, Client Portal header, and PDF invoices).

---

## 2. Color System ("Shades of Blue" + Obsidian)

All colors are mapped directly from the uploaded *Shades of Blue Psychology Sheet* onto an obsidian dark-mode canvas.

### 2.1 Base & Surface Tokens
| Token | Hex | Role |
|---|---|---|
| `--bg-canvas` | `#04060D` | Primary obsidian app background |
| `--bg-elevated` | `#080D1A` | Deepest ambient layer |
| `--bg-navy` | `#000871` | Radial mesh anchor (trust, authority) |
| `--bg-midnight` | `#241571` | Secondary ambient depth (elegance) |

### 2.2 Brand & Accent Blue Tokens
| Token | Name (from sheet) | Hex | Usage |
|---|---|---|---|
| `--blue-core` | Blue | `#0015FF` | Primary brand fill, active indicators |
| `--blue-azure` | Azure | `#007FFF` | Primary CTAs, focus rings, active links |
| `--blue-sapphire` | Sapphire | `#0F52BA` | Secondary buttons, selected table rows |
| `--blue-persian` | Persian | `#2438BD` | Chart series, category tags |
| `--blue-cerulean` | Cerulean | `#007BA7` | Info badges, milestone progress |
| `--blue-argentina` | Argentina | `#70B8FF` | Subtle icons, secondary labels |
| `--blue-sky` | Sky | `#99CCFF` | Muted text, glass rim borders |
| `--blue-electric` | Electric | `#52E8FF` | Rim-light glow, hover highlights |
| `--blue-aqua` | Aqua | `#0AFFFF` | Live/online status, paid badges |
| `--blue-celeste` | Celeste | `#ADFFFF` | High-contrast micro-accents |

### 2.3 Semantic Status Mapping
- **Paid / Delivered / Healthy**: `#0AFFFF` (Aqua) / `#52E8FF` (Electric) on translucent `rgba(10, 255, 255, 0.12)`
- **In Progress / Active Build**: `#007FFF` (Azure) on `rgba(0, 127, 255, 0.15)`
- **Pending / Review**: `#70B8FF` (Argentina) on `rgba(112, 184, 255, 0.14)`
- **Overdue / Alert**: `#FF4D6D` (high-contrast coral-red, reserved strictly for overdue invoices & errors)

---

## 3. iOS Clear / Frosted Glass Material System

Inspired by the uploaded *iOS Clear / Frosted* glass reference:

### 3.1 Web & Tauri Desktop (CSS)
```css
.glass-clear {
  background: linear-gradient(
    135deg,
    rgba(153, 204, 255, 0.10) 0%,
    rgba(10, 18, 42, 0.42) 100%
  );
  backdrop-filter: blur(24px) saturate(160%);
  -webkit-backdrop-filter: blur(24px) saturate(160%);
  border: 1px solid rgba(153, 204, 255, 0.20);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.22),
    inset 0 -1px 0 rgba(0, 127, 255, 0.12),
    0 16px 40px rgba(0, 4, 20, 0.55);
  border-radius: 20px;
}

.glass-frosted {
  background: rgba(8, 14, 34, 0.68);
  backdrop-filter: blur(32px) saturate(140%);
  border: 1px solid rgba(112, 184, 255, 0.16);
  border-radius: 16px;
}
```
- **Ambient Backdrop**: Two soft radial blurred orbs (`#000871` and `#007FFF` at 18–25% opacity) behind the glass layers so the `backdrop-filter` produces real iOS-style refraction and depth.

### 3.2 Native Mobile (Expo / React Native)
- Uses `expo-blur` (`BlurView` with `tint="dark"` and `intensity={55}`) layered over `#04060D` + subtle blue radial gradients, with `borderColor: 'rgba(153, 204, 255, 0.22)'` and `borderWidth: 1`.

---

## 4. Typography System

| Role | Font Family | Source / Location | Usage |
|---|---|---|---|
| **Brand & Display** | **Nevera** | `assets/fonts/nevera/` | `PERYTON` logo wordmark, login hero, page titles |
| **UI, Tables & Body** | **IBM Plex Sans** | Google Fonts / `@expo-google-fonts/ibm-plex-sans` | Navigation, forms, customer tables, financial numbers (`tabular-nums`), Client Portal |
| **Tech IDs & Badges** | **Croparo** | `assets/fonts/croparo/` | Project codes (`PRY-001`), invoice numbers (`PRY-2026-001`), uppercase status pills |

> [!IMPORTANT]
> **Font Licensing**: Both **Nevera** and **Croparo** are downloaded as *Free for Personal Use* demos. If Peryton is later distributed commercially, purchase commercial licenses from their respective foundries or swap Croparo for `IBM Plex Mono`.

---

## 5. Iconography & Zero-Emoji Policy

- **Strict Rule**: **No emojis anywhere** in the UI, navigation, status pills, notifications, or generated PDFs.
- **Icon Library**: **Phosphor Icons**
  - Web & Tauri Desktop: `@phosphor-icons/react`
  - Native Mobile (Expo): `phosphor-react-native`
- **Style & Weights**: Use `regular` (1.5px stroke) for navigation/tables and `duotone` with `--blue-azure` (`#007FFF`) / `--blue-electric` (`#52E8FF`) accents for glass KPI cards and empty states.

---

## 6. Styling Architecture (No CSS Frameworks)

- **Strict Rule**: **No CSS frameworks** (no Tailwind CSS, Bootstrap, Chakra, MUI, etc.).
- **Tech**: **Pure CSS & SCSS** (`sass` + CSS Modules `*.module.scss` + global CSS custom properties in `_tokens.scss`).
- **Structure**:
  - `_tokens.scss`: Shades of Blue hex variables, glass blur/border tokens, spacing, and typography scales.
  - `_glass.scss`: Reusable `@mixin glass-clear` and `@mixin glass-frosted` mixins for iOS-style translucent surfaces.
  - Component-scoped `*.module.scss` files for zero class-name collisions and clean bundle output.

---

## 7. Motion, Animations & Loading States

### 7.1 Animation Rules (60fps / Composite-Only)
- **Strict Performance Rule**: Animate **only** `transform` and `opacity` (never `backdrop-filter`, `width`, `height`, or `box-shadow` in keyframes, so iOS glass surfaces never stutter).
- **Easing & Timing**:
  - Glass modals, drawers & popovers: `220ms cubic-bezier(0.22, 1, 0.36, 1)` (iOS-like smooth deceleration).
  - Hover & interactive press: `120ms ease-out` (`transform: scale(0.98)` on `:active`).
  - **Reduced Motion**: Global `@media (prefers-reduced-motion: reduce)` disables non-essential transitions and shimmers.
- **Mobile (Expo)**: `react-native-reanimated` springs for bottom sheets and card presses.

### 7.2 Loading Bars & Skeletons
- **Top Navigation / Fetch Progress Bar**: `2px` fixed top bar with `--blue-azure` (`#007FFF`) → `--blue-aqua` (`#0AFFFF`) gradient and subtle glow, shown during route transitions and API mutations.
- **Glass Shimmer Skeletons**: Translucent `#080D1A` blocks with a composite `transform: translateX(...)` shimmer sweep (`rgba(153, 204, 255, 0.08)`) matching KPI cards, tables, and Kanban columns to prevent layout shift.
- **Determinate Progress Bars**: Used for PDF generation/R2 uploads and milestone completion (`0–100%` bar in `--blue-azure` / `--blue-electric`).

### 7.3 Peryton Logo Opening Animation (All 4 Surfaces)
A unified, ~1.1s signature splash sequence across **Admin Web**, **Customer Portal**, **Tauri Desktop**, and **Expo Mobile**:
1. **Obsidian Stage (`0ms`)**: `#04060D` canvas with a soft `#000871` / `#007FFF` radial glow.
2. **Reticle Trace (`0–450ms`)**: The orbital reticle circle and 4 cardinal anchor dots draw in via `stroke-dashoffset`.
3. **Emblem Ignition (`250–750ms`)**: The Peryton SVG mark scales in (`0.92` → `1.0`, `opacity: 0` → `1`) with its `#0AFFFF` electric-blue eye pulse.
4. **Wordmark & Glass Handoff (`650–1100ms`)**: `PERYTON` (Nevera) + `FROM IDEA TO ALGORITHM` fade up (`translateY(8px)` → `0`), then the overlay dissolves cleanly into the iOS glass workspace.

- **Smart Playback**:
  - **Web (Admin & Customer Portal)**: Plays once per browser session (`sessionStorage`) so daily navigation stays fast; skippable on click/`Esc`.
  - **Tauri Desktop**: Plays on cold launch while verifying session & backend health.
  - **Expo Mobile**: Seamless handoff from `expo-splash-screen` into `react-native-reanimated` + `react-native-svg` while hydrating tokens from `expo-secure-store`.
  - **Reduced Motion**: `prefers-reduced-motion: reduce` collapses the sequence to a `150ms` static fade.
