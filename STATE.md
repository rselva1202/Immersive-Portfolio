# Project State

## Current Step
FIX 7 Complete (Light-Section Reveal Contrast) — Verified locally via `npm run build` (`366ms`, `dist/assets/index-DsaEpukW.js 755.29 kB`) + Playwright desktop/mobile capture (`0` console errors, `0` horizontal overflow). Dark footer/menu (`darkCol`), motifs, layout, typography, HUD, projects, and content remain completely untouched. Ready for user review before deployment.

## Backups
- `backups/fix2-broken/`: Snapshot of Fix 2 `src/` prior to Step 2 rollback.
- `backups/fix1-working/`: Restored Fix 1 `src/` baseline.
- `backups/fix2b-working/`: Clean working `src/` snapshot saved prior to Fix 3.
- `backups/fix3-working/`: Clean working `src/` snapshot saved prior to Fix 4.
- `backups/fix4-working/`: Clean working `src/` snapshot saved immediately prior to Fix 5+6.
- `backups/fix6-working/`: Clean working `src/` snapshot saved immediately prior to Fix 7.

## FIX 7 — Light-Section Reveal Contrast Specs (`src/webgl/shaders.js` — `reliefDisplayFragmentShader`)
- **Wet-Stone Darkening Inside Flow:** Shifts light plaster base (`plasterDry` `#e8e8e8` / `~0.808` linear) down to `#cfcfcf–#c4c4c4` (`plasterWetMid 0.627` linear -> `plasterWetDeep 0.560` linear) across active fluid mask & fresh flow, drying smoothly back to `#e8e8e8` as flow decays. Zero gloss, pure monochrome matte mineral plaster.
- **Stronger Carved 3D Shading Inside Reveal (Isolated to `lightCol`):** Deepens cast shadows (`lightShadow` up to `0.76` occlusion vs `0.18` dry), crevice AO (`lightAo` down to `0.52`), and shadow valleys (`plasterDeep 0.270` linear = `~#8e8e8e` sRGB) inside the revealed zone while preserving faint `5–10%` flat ghost relief outside (`lightFloor 0.64`, `lightReliefBlend 0.12`). Separate `shadow`/`ao` variables keep nocturnal `darkCol` bit-for-bit identical to Fix 6.
- **Fluid Filament Edge & Crisp Matte Rim:** Dual-frequency curl-warped organic edge (`edgeFbm` + `edgeFine` along `fluidVel`) paired with a thin `~2–4px` matte rim (`edgeBand` `+0.036` linear) separating wet stone from dry plaster without a blurry white halo.
- **Ripple Tone Modulation:** Adds light/dark tonal wave bands (`rip.z * 3.8`, clamped `±0.14`) directly onto light-section plaster.
- **Red Thread Saturation Inside Flow:** Boosts `#e50914` crimson mix from subtle `6%` dry ghost up to `92%` saturated crimson wherever active water flow crosses the thread on light sections; dark-section blend (`0.44 * threadMask`) unchanged.

## Skills Used (FIX 7)
- **`threejs-shaders`:** Isolated `lightShadow`/`lightAo`/`edgeBand` fluid mask compositing, dual-scale curl edge warp, and `rip.z` ripple tone modulation in `reliefDisplayFragmentShader`.
- **`threejs-materials`:** Matte monochrome wet-stone albedo shift (`#e8e8e8` dry -> `#cfcfcf`/`#c4c4c4` wet) with zero specular/gloss and `#8a8a8a–#9a9a9a` shadow troughs.
- **`threejs-lighting`:** Grazing directional contrast expansion (`lightFloor 0.64 -> 0.16`, `lightGain 0.30 -> 0.84`) inside active mask vs flat dry ghost outside.
- **`threejs-postprocessing`:** Subtle 2–4px matte fluid-boundary rim highlight and light/dark thread opacity separation cleanly integrated ahead of `tonemapping_fragment` and `colorspace_fragment`.

## Verified QA Results (FIX 7)
- Production build (`npm run build`): `dist/index.html` `20.52 kB`, `dist/assets/index-CQzYsqXP.css` `17.89 kB`, `dist/assets/index-DsaEpukW.js` `755.29 kB` (`209.69 kB` gzip) in `366ms`.
- Playwright QA (`fix7_capture.py`, headless Chrome + SwiftShader CPU WebGL at `http://localhost:5173/`):
  - `OVERFLOW_DESKTOP=False` (`1440×900`), `OVERFLOW_MOBILE=False` (`390×844`), `ERROR_COUNT=0`.
  - Visual inspection confirmed clear dry-vs-wet contrast (`fix7_a_idle.png` vs `fix7_b_cursor_center.png` vs `fix7_c_scurve_mid.png`), readable `#030303` headline/project typography over darkened wet relief (`fix7_d_project1.png`), saturated `#e50914` thread where fluid crosses it, unchanged dark footer (`fix7_e_footer.png`), and clean mobile touch reveal (`fix7_m_hero.png`), plus animated `fix7_flow.gif`.

## Next
- Wait for user review/approval of FIX 7 screenshots and flow capture. Do NOT deploy or publish publicly.

## Part 1 — Water-Flow Motion Specs
- **Fluid Simulation FBO (`maskRTs[0..1]`):** Half-resolution `RGBA8` ping-pong render target (**`720×450`** on `1440×900` desktop, **`195×422`** on `390×844` mobile) encoding `R = reveal mask`, `GB = 2D velocity`, `A = fresh wet flow`.
- **Semi-Lagrangian Advection & Curl Vorticity:** Advects stored mask along cursor-splatted velocity + curl-noise turbulence (`curl * 0.95 * uDt`) + downward scroll river feed; applies light 4-tap diffusion strictly inside the mask FBO while keeping `uReliefMap` carving razor-sharp inside reveal and nocturnal footer.
- **Timing Preserved:** Fast `~150ms` arrival (`τ_attack = 0.042s`), `τ_decay = 0.45s` (`~1.0s` smooth fade to ghost), continuous `sdSegment` capsule stamping.
- **Speed-Driven Ripples & Ambient Current:** Pointer speed `> 320 px/s` spawns damped circular water rings (`~76px` wavelength, `~1.2s` decay, stronger on fast flicks); `~25s`-period ambient current gently undulates ghosted stone under ice.
- **Matte Wet-Stone Lift & Thread Glow:** Fresh flow adds a subtle matte tonal lift (`+0.032` light / `+0.025` dark, zero gloss) and amplifies red story-thread luminescence (`+65%`).
- **Fallbacks:** Mobile uses touch velocity splats + slow idle Lissajous flow; `prefers-reduced-motion` renders static `35%` relief; FBO creation/render errors fall back cleanly to `uUseMask = 0.0`.

## Part 2 — Full Story-Filled Mural (`896×3168` Desktop / `512×1920` Mobile Single Bake RT)
- **3 Filled Layers Everywhere:**
  - *Far backdrop (`0.14–0.25`):* Continuous mountain ridge contours & flowing water stream waves spanning across chapter seams.
  - *Mid chapters (`0..9`):* All 10 Ancient Legacy chapters populated into open negative-space columns & all 4 viewport corners with calm readability pockets strictly behind Hero H1 (`0.24`), About (`0.42`), and Footer center (`0.36`).
  - *Near scatter (`O(1)` jittered cell grid):* Randomized leaves, berry trios, half-emerged buds/ripples, mini birds, and diamond stars/glyphs across every `~200px` tile so no wall region sits blank.
- **Connectors:** Dual continuous braided vines (`xL`, `xR`) + continuous red story thread weaving unbroken across all 10 chapter boundaries.

## Skills Used
- **`threejs-shaders`:** Fluid velocity/mask ping-pong FBO shader, curl vorticity, damped ripple waves, and $O(1)$ tiled mural scatter heightfield.
- **`threejs-materials`, `threejs-lighting`, `threejs-postprocessing`:** Razor-sharp carved relief shadows/AO inside fluid filaments, matte wet-stone lift, cloudy marbling, red-thread flow glow, IGN grain.
- **`shot-director`:** 100% mural framing with calm readability pockets strictly behind text and un-occluded chapter hero silhouettes.
- **`gsap-core`:** Cursor velocity damping, 1.6s discovery sweep, and DOM zone anchor sync.

## Decisions & Verified QA Results (FIX 5+6)
- Production build (`npm run build`): `dist/index.html` 20.52 kB, `dist/assets/index-CQzYsqXP.css` 17.89 kB, `dist/assets/index-B0QHF3l8.js` 753.51 kB (`209.14 kB` gzip) in `400ms`.
- Playwright QA (`fix56_verify.py`, headless Chrome + SwiftShader CPU WebGL):
  - **Simulation Resolution:** Half-res **`720×450`** desktop / **`195×422`** mobile.
  - **Measured FPS:** `5 fps` (`198.3ms`) under headless SwiftShader CPU software rasterizer *(hardware GPU targets 60fps with 0.1ms half-res FBO pass + single 2D texture display pass)*.
  - **0 console errors / warnings** (`d_errors: []`, `m_errors: []`), **0 horizontal overflow** (`d_overflow: 0`, `m_overflow: 0`).
  - **Proof files:** `qa-screenshots/fix56_water_flow.gif`, `fix56_idle_ghost_hero.png`, `fix56_00_hero.png`..`fix56_09_footer.png`, `fix56_m_hero.png`.

## Next (Archive / Prior Steps 5+6 History Above)
- FIX 5+6 verified prior to FIX 7; `backups/fix6-working/` holds the exact Fix 5+6 `src/` snapshot.
