# REFERENCE-DECODE.md — Measured Reverse-Engineering of `https://immersive-g.com/`

> **Methodology & Skills Used:**
> - **`rea-video` (Reverse-Engineering Workflow):** Shot-by-shot / section-by-section breakdown separating underlying canvas/3D rendering (`cg_3d` / `code_render`), DOM & WebGL overlay layers, pacing/rhythm, and technical reconstruction.
> - **`watch` (`watch.py --engine local --detail balanced`):** Frame-level inspection of recorded `1440×900` (`video_desktop`, `video_walkthrough`) and `390×844` (`video_mobile`) captures.
> - **`shot-director`:** Camera move vocabulary (`static`, `pedestal`, `push in`, `parallax`), depth staging (foreground typography/UI, midground media planes, background sculpted relief), and rhythm/clocks.
> - **`webapp-testing` (Playwright Chrome):** Live DOM, computed styles, CSS rule dump (`css_dump.css`, 148,698 bytes), virtual-scroll telemetry (`desktop_telemetry.json`, `mobile_telemetry.json`), and timing probes (`measured_timings.json`).

---

## 0. REA Shot-by-Shot Summary (Walkthrough Video Breakdown)

| Shot / Beat | Time / Scroll Window | Underlying Visual (`rea-video` class) | Overlay / DOM Layer | Camera / Motion (`shot-director`) | Key Observation from `watch` Frames |
|---|---|---|---|---|---|
| **S0: Preloader** | `0.0s – ~3.0s+` (until assets 100%) | `code_render` flat `#e8e8e8` + subtle emerging bas-relief center | IG crest SVG + `IMMERSIVE GARDEN`, `PSTimes` 28px tagline, 1px bar, `0→100` → `Scroll down` | Static locked frame; mask wipe left-to-right on logo & word opacity fade | `frame_0009.jpg`: sculpted dove/floral center subtly breathes behind tagline before scroll |
| **S1: Hero** | `y: 720px` (`margin-top: -20vh`) | `cg_3d` / `code_render` sculpted white plaster floral & dove bas-relief (`#e8e8e8`) | 56px `PSTimes` H1 (`grid-col 2/span 5`), fixed corner HUD (`Menu`, `See all projects`, sound dot), cursor `"Click to enable sound"` | Gentle mouse-driven parallax tilt + continuous subtle breathing relief | `desktop_01_hero.png`, `frame_0010.jpg`: typography blends seamlessly with soft relief shadows |
| **S2: Showreel** | `y: ~1500px – 2500px` | `cg_3d` plaster relief + centered 16:9 WebGL video plane | Centered `"Play"` cursor/label + `"▸ Showreel"` bottom-left inside frame | Vertical pedestal scroll; subtle scale-in on viewport entry | `desktop_scroll_03.png`: raw sharp 0px-radius video frame embedded in plaster wall |
| **S3: 18 Selected Projects** | `y: 2715px – 36697px` (18 staggered `projectBlock`s) | `cg_3d` continuous sculpted garden (flowers, stag, branches, dragonfly) + WebGL shader media planes | 36px `PSTimes` 3-col editorial blurb (`grid-col` offset left/right/center); DOM `<p>` hidden on desktop WebGL / visible on mobile | Vertical pedestal camera traveling down plaster wall; media enters with horizontal pixel-slit displacement (`frame_0023.jpg`) | `frame_0025.jpg`: `"Discover"` hover label + subtle parallax between relief, media, and copy |
| **S4: Archive CTA Transition** | `y: 36697px – 37597px` (`100dvh = 900px`) | `code_render` luminance crossfade `#e8e8e8` → `#555` → `#030303` | Centered 44px `PSTimes` `"See all projects (51)"` with superscript `(51)` | Static centered anchor while background darkens across 900px scroll | `d_scroll_36_w39600.png`: clean color-inversion beat before dark footer |
| **S5: Dark Garden Footer** | `y: 37597px – 38497px` (`100dvh = 900px`) | `cg_3d` low-key lit nocturnal botanical flowers on `#030303` | 44px `PSTimes` `inquiries@immersive-g.com` + `"Copy to clipboard"`, 14px Paris address (`0.5` opacity), `Newsletter` (BL), `X / Instagram / Linkedin` (BR) | Gentle mouse-light parallax over dark 3D flora | `d_99_footer.png`: moody dark-room close mirroring hero's stillness |
| **S6: Menu / Studio Hub** | Route `/the-studio/` | `code_render` FBM noise ink-wash wipe from top-right (`Menu`) → `cg_3d` dark obsidian carved flora & birds | 5 centered 52px `PSTimes` links (`The Studio`, `Our approach`, `Services`, `Awards`, `Clients`) + `Contact us` (`14px`/`20px`), `Menu` → `Close` | Diagonal ink-bleed shader wipe (`~1.5s–2.2s`), then static locked menu | `d_menu_open.png`, `frame_0035.jpg`, `d_menu_open_full.png` |

---

## 1. Structure, Grid & Spatial System

- **Document Architecture:** Nuxt 3 SPA (`#__nuxt`) with `html.lenis` virtual/smooth scroll.
  - **Desktop (`1440×900`):** Total `.page__wrapper` height = **`38,497px`** (`42.77×` viewport height).
  - **Mobile (`390×844`):** Total `.page__wrapper` height = **`22,687px`** (`26.88×` viewport height).
- **12-Column CSS Grid (`.gridWrapper`):**
  - `display: grid; grid-template-columns: repeat(12, 1fr); column-gap: 16px;`
  - Outer margins (`.gridWrapper.padding`): `padding: 0 16px` desktop (`max-width: 2088px` centered), `padding: 0 32px` at `<= 1024px`.
  - At `1440px` width: inner width = `1408px`; 11 gutters × `16px` = `176px`; **each column = `102.67px`**.
  - Verified column starts at `1440px`: col 2 = `135px`, col 3 = `253px`, col 4 = `372px`, col 8 = `847px`, col 9 = `965px`; 3-col text span = `340px`; 5-col hero span = `577px`.
  - Row gap (`.gridWrapper.rowGap`): `3.33333vw` (`48px` at 1440px; max `63.84px`; min `33.6px` at `<=1008px`).
- **Section Order on Homepage (`/`):**
  1. **Preloader (`.introLoader`):** `100vh` (`900px`) fixed overlay (`z-index: 1010`).
  2. **Hero (`.hero.hasFitHeight.left`):** `margin-top: -20vh` (`y: 720px`, `h: 678px`), `padding-bottom: 30vmax` (`432px` at 1440px) inside `.homePage .hero`.
  3. **Showreel Block:** Centered 16:9 media panel (`~y: 1500–2400px`).
  4. **18 Selected Projects (`.projectBlock`):** From `y: 2715px` (`Louis Vuitton VIA`) to `y: 36697px` (`Hatom`).
     - Inter-project vertical spacing: `.projectBlock + .projectBlock { margin-top: 36.1111vw; }` = **`520px` at 1440px** (max `691.6px`, min `156px` at `<=432px`).
     - Intra-project vertical gap (media ↔ blurb / media ↔ media): `gap: 11.1111vw` = **`160px` at 1440px** (max `212.8px`, min `48px` at `<=432px`).
     - Negative-space ratio: **~65%–75%** open plaster canvas per viewport, keeping only 1 media frame + 1 short serif blurb in view at a time.
  5. **Footer Projects Transition (`.footer__projects`):** `100dvh` (`900px`, `y: 36697–37597px`), centered `"See all projects (51)"`.
  6. **Footer Contacts (`.footer__contacts`):** `100dvh` (`900px`, `y: 37597–38497px`), dark botanical scene.
- **Secondary Pages Inspected:**
  - `/projects/` (`d_spa_projects_archive.png`): Top-center `Back`; 2-column vertical archive list (`padding-top: 25vh`), muted type label left + serif title right.
  - `/projects/<slug>` (`d_spa_project_detail_1/2/3.png`): Top-center `Back`, centered serif title + underlined `Launch website`, right-edge `See backstage`, full-bleed/wide hero media, 2-col editorial brief + muted deliverables stack, `split` 5-col + 5-col (`2/7` and `7/12`) media pairs.
  - `/the-studio/` (`d_menu_open_full.png`): Full-screen dark menu hub linking `/the-studio/the-studio`, `/our-approach`, `/services`, `/awards`, `/clients`, and `/contact-us`.

---

## 2. Typography (Measured & Viewport-Scaled)

- **Font Families (`@font-face`, `font-display: swap`):**
  1. `PSTimes` (`PSTimes-Regular.woff2`, weight `400`) — display & editorial serif.
  2. `HelveticaNeueRegular` (`HelveticaNeue-Regular.woff2`, weight `400`) — UI, labels, metadata, links, cursor text.
  3. `HelveticaNeueLight` (`HelveticaNeue-Light.woff2`, weight `300`) — newsletter input (`2.91667vw` = `42px` at 1440px) and studio bottom CTA (`20px`).
- **Exact Type Scale (`1440×900` Desktop vs `390×844` Mobile):**

| Role | Font | Desktop Size (`1440px`) | Clamp Min / Max | Mobile Size (`390px`) | Line Height | Letter Spacing |
|---|---|---|---|---|---|---|
| **Hero H1 (`.hero__text1`)** | `PSTimes` (400) | `3.88889vw` (**`56px`**) | min `44px` (`<=1131px`) / max `74.48px` (`>=1915.2px`) | `44px` | `1.1` (`61.6px`) | `0` |
| **Menu Hub Links (`.aboutSectionBttn`)** | `PSTimes` (400) | `3.61111vw` (**`52px`**) | — | scaled down | `1.1` (`57.2px`) | `0` |
| **Footer CTA & Email (`.footer__projectsCta`, `.footer__email`)** | `PSTimes` (400) | `3.05556vw` (**`44px`**) | CTA min `34px` (`<=1113px`); Email min `24px` (`<=785px`); max `58.52px` | `34px` CTA / `24px` Email | `1.1` (`48.4px`) / `1.2` (`52.8px`) | `0` |
| **Project Blurb (`.mediaBlock__image.text`)** | `PSTimes` (400) | `2.5vw` (**`36px`**) | min `28px` (`<=1120px`) / max `47.88px` | `28px` | `1.2` (`43.2px`) | `0` |
| **Preloader Tagline (`.introLoader__progressWrapper`)** | `PSTimes` (400) | `1.94444vw` (**`28px`**) | `28px` (`<=1440px`) / max `37.24px` | `28px` | `1.2` (`33.6px`) | `0` |
| **Superscript Count (`(51)` `::after`)** | `PSTimes` (400) | `1.11111vw` (**`16px`**) | min `13px` (`<=1170px`) / max `21.28px` | `13px` | `1.5` | `0.01em` |
| **UI / Nav / Footer Links / Mobile Project Link** | `HelveticaNeueRegular` (400) | `0.972222vw` (**`14px`**) | fixed `14px` | `14px` | `1.1` (`15.4px`) | `0` (`IMMERSIVE GARDEN` logo wordmark uses wide tracking) |
| **Cursor Label (`.cursor__text`)** | `HelveticaNeueRegular` (400) | `0.833333vw` (**`12px`**) | fixed `12px` | hidden (`isTouch`) | `1.1` (`13.2px`) | `0` |

- **Uppercase Usage:** Almost zero uppercase; sentence-case editorial phrasing throughout (`Menu`, `See all projects`, `Copy to clipboard`, `Click to enable sound`). Only the preloader crest wordmark `IMMERSIVE GARDEN` uses uppercase with wide tracking.

---

## 3. Colour Palette (Sampled Exact Values)

| Token / Role | Hex / RGB | Where Used | Sparingness / Contrast |
|---|---|---|---|
| **Primary Light Surface** | `#e8e8e8` / `rgb(232, 232, 232)` | `body.bg--grey`, preloader bg, plaster canvas base, text on dark surfaces (`--cursor-color`, `--sound-color`, footer email/address) | Covers ~95% of homepage surface |
| **Primary Dark Surface / Ink** | `#030303` / `rgb(3, 3, 3)` | All serif & UI text on light canvas, `body.bg--black`, dark footer bg, `/the-studio/` obsidian menu bg | High-contrast monochrome ink |
| **Muted / Secondary Text** | `rgba(3, 3, 3, 0.5–0.6)` or `rgba(232, 232, 232, 0.5)` (`#a6a6a6` on `.scrollCursor`) | `"Scroll down"` (`0.6`), category labels (`Web Experience` `0.5`), `footer__address` (`0.5`), inactive menu items | Subtle hierarchy without introducing new hues |
| **Hairlines & Rules** | `currentColor` at `opacity: 0.2` (`1px`) / `rgba(232,232,232,0.5)` (`1px`) | Preloader horizontal progress line (`height: 1px; opacity: 0.2`), mobile project title underline (`height: 1px`), newsletter input underline | Always `1px` crisp hairlines |
| **Accent Usage** | **None in UI chrome** (pure monochrome `#e8e8e8` / `#030303`); color appears exclusively inside project photography/video | Notice `GP Casquette` panel (`d_scroll_34_w37400.png`) pops against the monochrome plaster purely because the surrounding UI is 100% achromatic | Guides our portfolio: keep UI strictly monochrome and let `#e50914` deep red live sparingly inside the 3D crystal core, status dot, hairlines, and hover cues |

---

## 4. Preloader (`.introLoader`)

- **Layout:** Centered vertically (`align-content: center`) on the 12-col grid (`100vh`, `z-index: 1010`).
  - Left (`grid-column: 2 / 4`, mobile `1 / 5`): IG shield crest SVG + `IMMERSIVE GARDEN` (`min-width: 180px`, `width: 76%`), revealed via an SVG `<mask><rect>` horizontal wipe.
  - Center (`grid-column: 4 / 10` / `5 / 10` `<=1440px`, mobile `1 / 12`): `PSTimes` `28px` tagline `"Innovative digital experiences studio"`, words wrapped individually with staggered opacity reveal. Directly over its midpoint (`top: 0.5em`): `1px` horizontal progress bar (`opacity: 0.2`, `transform-origin: left`, `scaleX(0→1)`).
  - Right (`grid-column: 10 / 13`, mobile `1 / 12`): `14px` counter `0 → 100` (`opacity: 0.6`), which crossfades out at `100` as `"Scroll down"` (`introLoader__scrollDown`) fades in.
- **Duration & Behaviour:** `DOMContentLoaded` at `~780ms`; `.introLoader.hidden` removed at `~1.8s`; counter tracks real WebGL/texture asset preload to `100`; `.headerBlock` fades in over `1.5s linear 1s` delay (`projectsBttnWrapper` `1.5s linear`). Subtle sculpted relief begins fading up behind the center tagline once loaded (`frame_0009.jpg`).

---

## 5. Hero

- **Composition:** `.hero` sits at `margin-top: -20vh` (`y: 720px` at `1440×900`) below the preloader, with `H1.hero__text1` occupying **`grid-column: 2 / span 5`** (`x: 135px, w: 577px, h: 246px`, 4 lines at `56px` / `line-height: 1.1`).
- **3D / Visual Element:** Full-viewport (`1440×900`, `touch-action: none`) WebGL canvas rendering a **monochrome bas-relief sculpted garden** (flying dove wings, peony/rose petals, botanical stems) protruding seamlessly from an `#e8e8e8` fine-grained plaster plane.
  - **Material & Lighting:** Matte plaster/stucco PBR/custom shader with soft upper-left directional grazing key light (`~45°`) + soft ambient fill producing smooth self-shadowed crevices without harsh specular highlights.
  - **Movement & Mouse Reaction:** Subtle sinusoidal breathing/undulation on the relief heightfield + smooth damped mouse parallax tilting camera/light slightly.
  - **Typography Integration:** `.hero__text1` has `visibility: hidden` on desktop when WebGL is active (`.hero.domOnly` restores DOM visibility), because the serif copy is composited into the WebGL layer so petals/shadows softly overlap/interact with letterforms (`desktop_01_hero.png`).
- **Meta / Scroll Cue:** `"Scroll down"` (`14px`, `opacity: 0.6`) on right (`grid-col 10/13`) during idle load; floating `"Click to enable sound"` (`12px`) attached to cursor with a `3px` square dot (`desktop_01_hero.png`).

---

## 6. Navigation + Full-Screen Menu

- **Fixed Corner HUD (`z-index: 1000`–`100000`):**
  - **Top-Right (`.headerBlock__menu`):** `padding: 40px` (`32px` `<=1024px`, `60px` `>=2560px`). Label `"Menu"` (`14px`) + `15px` IG crest (`margin-left: 0.9rem`), `margin: -40px; padding: 40px` for generous hit area (`145×96px`).
  - **Bottom-Left (`.projectsBttnWrapper`):** `"See all projects"` (`14px`) + `22×22px` canvas dot-cluster icon (`right: -26px`, dual `.icon__black` / `.icon__white` layers for dark-mode inversion).
  - **Bottom-Right (`.soundWrapper`):** Circular audio ring / `3px` dot (`--sound-color: #000` / `#e8e8e8`), plus `"Off"` / `"On"` text on mobile (`m_04_scroll.png`).
- **Menu Overlay (`/the-studio/`, `d_menu_open_full.png`):**
  - **Open Transition:** Clicking `Menu` triggers a **WebGL FBM noise / ink-bleed shader wipe** originating from the top-right corner (`d_menu_open.png`, `frame_0035.jpg`), transforming the `#e8e8e8` plaster garden into `#030303` carved black obsidian floral & bird bas-relief (`~1.5s–2.2s`).
  - **Menu Links (`.aboutPage__nav`):** Vertically & horizontally centered column of 5 `PSTimes` `52px` (`3.61111vw`, `lh: 57.2px`) items: `The Studio`, `Our approach`, `Services`, `Awards`, `Clients` (`#e8e8e8` dimmed when inactive, bright `#e8e8e8` on hover), followed `60px` below (`y: 657px`) by `"Contact us"` (`14px`/`20px` `.ctaButton--white`).
  - Top-right `Menu` label switches to `Close` (`href="/"`), and bottom-left/bottom-right HUD invert to `#e8e8e8`.

---

## 7. Scroll Experience

- **Smooth Scroll Feel:** Lenis (`html.lenis`) driving a `38,497px` virtual scroll timeline (body `scrollHeight` stays `900px` while `.page__wrapper` / WebGL camera translates smoothly). Medium-heavy viscous inertia (`lerp ~0.07–0.09`).
- **Section Entrance & Image Reveal:**
  - Media panels enter via a **custom WebGL horizontal pixel-slit / block-displacement shader** (`frame_0023.jpg`: horizontal stepped bands slide and snap cleanly into the crisp image/video frame) combined with subtle `opacity` ease (`1.9s ease-in-out` on `.mediaBlock`).
  - Editorial serif blocks (`PSTimes` 36px) enter via masked line/word fade-up as they approach viewport center.
- **Parallax & 3D Camera Journey:**
  - As scroll progresses through `38,497px`, the WebGL camera executes a continuous **vertical pedestal** down an endless sculpted plaster wall—passing dove (`y~720`), peonies (`y~4500`), running stag (`y~6500–9000`), branches & leaves (`y~12000–25000`), dragonfly (`y~15000`), and finally descending into a **nocturnal `#030303` botanical bloom** (`y~37597–38497`).
  - Asymmetric vertical parallax between media panels (`offsetY__negative: -27.78vw`, `offsetY__positive: +27.78vw`) and 3-col text blurbs (`margin-top: 11.11vw`).

---

## 8. Project / Work Presentation

- **Staggered 12-Col Layout (18 Panels on Homepage):**
  - Each `.projectBlock` pairs 1–3 `.mediaBlock__image` frames (landscape 16:9, square, or portrait, sharp `0px` corners, zero border, zero drop shadow) with a single `3-col` (`340px`) `PSTimes` `36px` description (`margin-top: 11.1111vw` = `160px`).
  - Column positions rotate asymmetrically across projects: e.g., LV VIA (media left + text col 9), David Whyte (media top-right + text col 9), Cartier EOY (text col 3 + portrait media right), Chartogne Taillet (centered wide media + text col 8), Longines (text col 2 + media right).
- **Hover & Click:**
  - Desktop DOM `<img>`/`<video>` stays `opacity: 0; pointer-events: none` while WebGL draws the plane; hovering switches custom cursor label to **`"Discover"`** (`12px` `HelveticaNeueRegular`) and triggers subtle WebGL hover scale/ripple (`frame_0025.jpg`).
  - Clicking navigates via SPA transition to `/projects/<slug>` (`d_spa_project_detail_1/2/3.png`).

---

## 9. Cursor & Scroll Indicator

- **Main Custom Cursor (`.cursor`):** Dual-element fixed system (`pointer-events: none`):
  - `.cursor__follow`: `10×10px` wrapper (`margin: -5px; padding: 5px`) with tiny `3px` core dot tracking pointer immediately.
  - `.cursor__ease`: smoothly lerped follower carrying `.cursor__text` (`12px` `HelveticaNeueRegular`, `left: 35px; top: 15px`, `white-space: nowrap`) displaying `"Click to enable sound"`, `"Discover"`, or `"Play"`.
  - Color auto-switches via `--cursor-color: #030303` (light canvas) ↔ `#e8e8e8` (`.cursor.isDark` over dark media/footer/menu).
- **Scroll Cursor (`.scrollCursor`):** Fixed `z-index: 10`, hidden at `<= 1024px`. Renders **three `3px` vertical dots** (`frame_0023.jpg`, `frame_0027.jpg`) that fade in (`transition: opacity 1s` active / `0.25s` fast) and spread slightly with scroll velocity.

---

## 10. Micro-Interactions

- **Generous Hit Areas:** `.navButton` (`margin: -40px; padding: 40px`), `.projectsBttn` (`margin: -40px; padding: 40px`), `.ctaButton` (`margin: -20px; padding: 20px`).
- **Nav Hover (`.navButton.isOver`):** Label nudges right `translate(4px)` (`0.8s cubic-bezier(0.2, 0, 0, 1)`) while crest swaps black/white layer opacity (`0.5s cubic-bezier(0.39, 0.575, 0.565, 1)`).
- **Underlined Buttons / Links (`.underlinedButton`, `.text__mobileLink`):** `1px` bottom hairline (`bottom: -5px`) animating across on hover; email link dims to `opacity: 0.6` (`0.5s`) and copies on click (`"Copy to clipboard"`).
- **Canvas Dot Icons:** `22×22px` (`360×360` backing) animated dot swarms next to `See all projects` and `See backstage` that scatter/orbit gently on hover.

---

## 11. Transitions & Extracted Easing Curves

Extracted verbatim from `css_dump.css`:
- **Smooth Sine In-Out:** `cubic-bezier(0.445, 0.05, 0.55, 0.95)` — opacity fades, cursor visibility, color inversions (`0.3s–1.0s`).
- **Smooth Sine Out:** `cubic-bezier(0.39, 0.575, 0.565, 1)` — hover text & opacity settles (`0.5s–0.7s`).
- **Snappy Expo-Style Out:** `cubic-bezier(0.2, 0, 0, 1)` and `cubic-bezier(0.4, 0, 0, 1)` — `0.8s` transform shifts (`.navButton__label`, `.ctaButton`).
- **Dramatic Quart In-Out:** `cubic-bezier(0.77, 0, 0.175, 1)` — `0.4s` menu container transitions.
- **Quart Out:** `cubic-bezier(0.165, 0.84, 0.44, 1)` — `0.3s` micro-opacity/color snaps.
- **Route / Menu Transition:** `~1.5s–2.25s` (`pointer-events linear 2.25s` lock during transition) WebGL FBM ink-mask wipe + luminance crossfade (`#e8e8e8` ↔ `#030303`).

---

## 12. Atmosphere

- **Surface Grain:** Subtle monochrome mineral/plaster noise texture baked across the `#e8e8e8` WebGL background so flat grey never looks digital or plastic.
- **Lighting & Shadows:** Soft grazing directional light casting realistic ambient occlusion and smooth self-shadowing across the bas-relief flowers, stag, and birds.
- **Dark Mode Shift:** Footer (`y: 36697→38497`) and Menu (`/the-studio/`) invert the entire atmosphere from **daylight alabaster gallery (`#e8e8e8`)** to **nocturnal spotlighted obsidian conservatory (`#030303`)**, with zero glowing neon bloom or rainbow gradients.

---

## 13. Mobile Version (`390×844` Measured Differences)

- **Canvas & DPR:** Main WebGL canvas renders at `780×1688` (`390×844` CSS, DPR 2); `scrollCursor` hidden (`display: none` `<=1024px`); custom `.cursor` switches to static centered `.isTouch` prompt (and `importantHidden` once dismissed).
- **DOM Typography & Project Cards:** Since desktop WebGL hover (`"Discover"`) isn't available on touch, mobile displays:
  - `.mediaBlock__image.text` directly in DOM (`28px` `PSTimes`, `margin: 110px 0`, `grid-column: 1 / span 12`, `w: 326px` inside `32px` side padding).
  - Explicit `.text__mobileLink` below each blurb (`14px` `HelveticaNeueRegular`): underlined project title + `24px` gap + `0.5`-opacity category (`Louis Vuitton VIA   Web Experience`), `padding: 30px; margin-left: -30px` for large tap target (`h: 75px`).
  - All media becomes full-width (`grid-column: 1 / 13`) or portrait (`1 / 8`), stacked vertically; `.projectBlock + .projectBlock` margin drops from `520px` to `156px` (`<=432px`), `gap` drops from `160px` to `48px`.
- **HUD Adjustments (`m_04_scroll.png`):** Padding `32px`; bottom-right adds explicit `"Off"` text beside the sound dot; footer email shrinks to `24px`, CTA to `34px`, address lifts to `margin-bottom: 100px` (`<=768px`) to clear bottom links.

---

## 14. Verified Timing Table

| Element / Animation | Duration | Delay | Easing (Extracted CSS / Measured) | Trigger |
|---|---|---|---|---|
| **Preloader Logo Mask & Word Stagger** | `~1.0s–1.4s` | `0s` | `cubic-bezier(0.445, 0.05, 0.55, 0.95)` | Page mount (`introLoader` active at `~1.8s` post-start) |
| **Preloader Progress Bar (`scaleX`)** | Real load (`~1.5s–3.0s`) | `0s` | Linear progress lerp to `100` | Asset queue load |
| **Preloader → Hero / Header Reveal** | `1.5s` (header/CTA), `0.6s` (cue) | `1.0s` (`.headerBlock`) | `linear` / `cubic-bezier(0.445, 0.05, 0.55, 0.95)` | Load hits `100` + first interaction/scroll |
| **Hero / Editorial Mask Reveal** | `~0.8s–1.2s` | `0.04s–0.08s` per line/word | `cubic-bezier(0.2, 0, 0, 1)` | ScrollTrigger / viewport entry |
| **Media Block Slit-Shader + Fade Reveal** | `1.9s` CSS / `~0.9s` shader | `0s` | `ease-in-out` / expo-out shader | `.mediaBlock` enters viewport |
| **Nav Button Hover Shift (`translate 4px`)** | `0.8s` transform / `0.5s` color | `0s` (`0.2s` leave) | `cubic-bezier(0.2, 0, 0, 1)` / `(0.39, 0.575, 0.565, 1)` | `mouseenter` on `Menu` |
| **Custom Cursor Follow / Fade** | `~0.12s` lerp / `0.5s` opacity | `0s` | `cubic-bezier(0.445, 0.05, 0.55, 0.95)` | `mousemove` / hover target |
| **Scroll Cursor 3-Dot Fade** | `1.0s` active / `0.25s` idle | `0s` | CSS opacity ease | Active wheel / Lenis velocity |
| **Menu Open / Close (FBM Ink Wipe)** | `~1.5s` wipe / `2.25s` lock | `0.75s` link fade-in | `cubic-bezier(0.445, 0.05, 0.55, 0.95)` + `linear 2.25s` lock | Click `Menu` / `Close` |
| **Footer Background Dark Crossfade** | Scroll-scrubbed (`900px` span) | `0s` | Linear scrub over `footer__projects` | Scroll into `y: 36697→37597` |
| **Footer Email Hover / Copy Feedback** | `0.5s` | `0s` | `opacity: 1 → 0.6` | Hover / Click email |

---

## 15. Tech Stack Analysis & Our Portfolio Translation Plan

- **How `immersive-g.com` Implements It:**
  - Nuxt 3 + Vue 3 SPA (`entry.DyxL_KXi.js`) + **Lenis** smooth scroll + **Three.js** single full-screen WebGL renderer (pre-baked sculpted 3D relief scenes/normal maps + video/image planes with GLSL pixel-slit reveal & FBM ink-bleed transition shaders + MSDF/texture-composited typography) + custom **GSAP**-like/CSS cubic-bezier choreography + `<canvas>` 22px dot-swarm micro-icons.
- **How We Will Rebuild This Experience (Step 2–4 Preview):**
  - **Stack:** Vite (vanilla ES modules) + **Three.js** (1 single WebGL renderer) + **GSAP** (`ScrollTrigger`, `SplitText`, `CustomEase`, `quickTo`) + **Lenis**.
  - **Palette & Restraint Adaptation:** Keep `immersive-g.com`'s ultra-disciplined **12-column editorial grid**, **`PSTimes`-inspired editorial serif + clean grotesque sans**, **monochrome `#e8e8e8` / `#030303` polarity** (or dark-to-light / alabaster-to-obsidian contrast as specified in Step 4: near-black `#08080a` / off-white `#edeae4` / grey `#8a8a8e` with **deep red `#e50914`** used as sparingly as the reference uses saturation — inside the 3D crystal core, 1px hairlines, status dot, and `"Discover"` hover cues).
  - **3D Hero & Scroll Camera Journey:** Replace external sculpted meshes with a **procedural Three.js glass/crystal sculpture with a glowing deep-red `#e50914` core**, studio 3-point + rim lighting, atmospheric dust particles, damped mouse parallax, and a scroll-driven camera journey across all 5 portfolio sections.
  - **Project Panels (6 original procedural GLSL shader planes):** Implement the reference's staggered 12-col asymmetric media+serif-blurb cadence and **horizontal pixel-slit reveal + hover distortion shader** over original procedural WebGL surfaces for the 6 projects (`WelfareX` featured largest first, `ZEURALABZ`, `Chaos Beyond the Truth`, `Aurelia Hotel`, `God's Own Country Kitchen`, `AutoFilter Bot`).
