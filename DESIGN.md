---
name: Warm Tactile Editorial Desk
colors:
  surface: '#fff8f5'
  surface-dim: '#e3d8d3'
  surface-bright: '#fff8f5'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#fdf1ec'
  surface-container: '#f7ece6'
  surface-container-high: '#f1e6e1'
  surface-container-highest: '#ebe0db'
  on-surface: '#201b18'
  on-surface-variant: '#5a4139'
  inverse-surface: '#352f2c'
  inverse-on-surface: '#faeee9'
  outline: '#8e7167'
  outline-variant: '#e2bfb4'
  surface-tint: '#aa3600'
  primary: '#a63500'
  on-primary: '#ffffff'
  primary-container: '#ce4709'
  on-primary-container: '#fffbff'
  inverse-primary: '#ffb59c'
  secondary: '#2f694a'
  on-secondary: '#ffffff'
  secondary-container: '#b0eec6'
  on-secondary-container: '#346e4e'
  tertiary: '#795600'
  on-tertiary: '#ffffff'
  tertiary-container: '#986d00'
  on-tertiary-container: '#fffbff'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#ffdbcf'
  primary-fixed-dim: '#ffb59c'
  on-primary-fixed: '#380c00'
  on-primary-fixed-variant: '#822800'
  secondary-fixed: '#b3f0c9'
  secondary-fixed-dim: '#97d4ae'
  on-secondary-fixed: '#002111'
  on-secondary-fixed-variant: '#145134'
  tertiary-fixed: '#ffdea7'
  tertiary-fixed-dim: '#f8bd45'
  on-tertiary-fixed: '#271900'
  on-tertiary-fixed-variant: '#5e4200'
  background: '#fff8f5'
  on-background: '#201b18'
  surface-variant: '#ebe0db'
typography:
  display-lg:
    fontFamily: Outfit
    fontSize: 56px
    fontWeight: '800'
    lineHeight: 60px
    letterSpacing: -0.03em
  display-lg-mobile:
    fontFamily: Outfit
    fontSize: 38px
    fontWeight: '800'
    lineHeight: 42px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Outfit
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 46px
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Outfit
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 34px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Outfit
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 34px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Outfit
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: 0em
  title-md:
    fontFamily: Outfit
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: 0em
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 17px
    fontWeight: '500'
    lineHeight: 26px
    letterSpacing: -0.01em
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 22px
    letterSpacing: 0em
  body-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
    letterSpacing: 0.01em
  label-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '700'
    lineHeight: 18px
    letterSpacing: 0.02em
  label-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: '700'
    lineHeight: 16px
    letterSpacing: 0.04em
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 10px
    fontWeight: '800'
    lineHeight: 14px
    letterSpacing: 0.06em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-mobile: 1rem
  margin: 2rem
  margin-mobile: 1rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

This design system blends warm mid-century stationery, tactile neo-brutalism, and editorial efficiency. It serves appointment-based businesses—salons, boutique clinics, physical therapy studios, and craft workshops—by translating the intimacy of a front-desk diary, paper receipts, and perforated tickets into an intelligent digital receptionist.

The interface prioritizes tangible presence over sterile software conventions. Visual weight is earned through crisp ink contours, hard physical drop-offsets, and tangible paper layering. Interactions simulate physical desk accessories: cards behave like cardstock indices, status alerts echo printed register tapes, and reminders appear as pinned memo sheets.

- **Aesthetic Movement:** Warm Editorial Neo-Brutalism meets Tactile Analog Desk.
- **Tone:** Grounded, punctual, welcoming, and deliberate.
- **Strict Guidelines:** Zero diffuse blurs, zero glassmorphic transparencies, zero floating ambient drops, and zero smooth digital gradients. All boundaries must feel sheared, inked, or stamped.

## Colors

The palette is rooted in stationery materials and vintage print inks. The canvas never falls back to pure digital `#FFFFFF`.

### Color Roles & Application
- **Canvas Base (`#FFF3DC` - Cream):** Primary structural surface for page canvas and parent viewport backgrounds.
- **Surface Elevation (`#FFD9B8` - Peach):** Layered sheet base, nested workspace modules, and callout card containers.
- **Ink Primary (`#1F1A17` - Crisp Ink):** The universal stroke, heavy typography, icon fill, and physical cast-shadow token. All borders measure exactly `2.5px solid #1F1A17`.
- **Hot Accent (`#E8591F` - Terracotta Orange):** Primary call-to-action surfaces, live call badges, and critical booking conflicts.
- **Secondary Accent (`#1F5A3C` - Forest Green):** Confirmation stamps, confirmed appointments, completed caller interactions, and online system states.
- **Tertiary Accent (`#F4B942` - Mustard):** Pending reservations, operator notes, highlighted caller transcripts, and reminder tabs.
- **Soft Muting (`#E8E0F0` - Lilac Tint):** AI transcript blocks, automated voice logs, archived records, and secondary utility badges.

## Typography

Typography balances chunky mid-century commercial display weight with crisp structural body text.

- **Display & Headlines (`Outfit`):** Tight kerning, chunky geometry, and heavy weight simulate stamped press type. Used strictly for section titles, numerical KPI tickers, appointment time blocks, and dialog headings.
- **Body & Metadata (`Plus Jakarta Sans`):** Clean, open letterforms that remain sharp when bounded within 2.5px ink containers, speech transcription logs, and tabular appointment grids.
- **Case Rule:** `label-md` and `label-sm` should be styled in uppercase with a `0.04em` to `0.06em` letter spacing for badge stamps, day-of-week headers, and call statuses.

## Layout & Spacing

Layout follows an architectural desk-grid model. Surfaces nest tightly rather than drifting in loose whitespace.

### Grid & Breakpoints
- **Desktop (1280px+):** 12-column structured grid, `margin: 2.5rem`, `gutter: 1.5rem`. Calendar spreads, call audio waveforms, and customer profiles sit in side-by-side modular panes.
- **Tablet (768px - 1279px):** 8-column layout, `margin: 1.5rem`, `gutter: 1.25rem`. Two-column desk drawer reflows vertically; appointment side-sheets become full modals.
- **Mobile (Below 768px):** 4-column layout, `margin: 1rem`, `gutter: 1rem`. Panels stack vertically into singular punch-card tabs.

### Rhythm
Components snap strictly to 4px increments. Dense interior card spacing preserves the feel of ledger sheets, index cards, and printed schedule books.

## Elevation & Depth

Depth is tactile and mechanical. This design system rejects ambient multi-layer blurs and directional gradients entirely.

### Offset Shadow System
- **Level 0 (Flat/Flush):** No shadow. Used for base canvas surfaces, passive ledger lines, and disabled slots.
- **Level 1 (Cardstock / Note):** `box-shadow: 4px 4px 0px 0px #1F1A17;`. Applied to interactive cards, inputs, calendar chips, and segmented controls.
- **Level 2 (Lifted / Modal):** `box-shadow: 8px 8px 0px 0px #1F1A17;`. Applied to floating scheduling drawers, live call popups, and dropdown menus.
- **Active State (Pressed):** Transforms to `translate(4px, 4px)` with `box-shadow: 0px 0px 0px 0px #1F1A17;` to provide an instant physical click-down response.

### Tactile Metaphors
- **Masking Tape Strips:** Diagonal or horizontal overlays styled in `#FFF3DC` or `#F4B942` with 50% opacity, affixed to card corners.
- **Perforated Edges:** Visual notch cuts implemented using repeating SVG masks or saw-tooth CSS clip-paths along bottom borders of receipts and completed tickets.
- **Ink Stamp Accents:** Outlined rectangular badges rotated slightly (`transform: rotate(-1.5deg)`) to indicate confirmation status.

## Shapes

The design system employs a soft corner radius (`0.25rem` / `4px`) for primary cards and input elements. This mirrors machine-cut heavy paper stock rather than high-gloss plastic or pill geometry.

- **Base Radius:** `4px` (`roundedness: 1`). Softens sharp neo-brutalist harshness into warm papercraft.
- **Chips & Badges:** `4px` with continuous `2.5px solid #1F1A17` outlines.
- **Tags & Sticky Notes:** Asymmetrical corners (e.g., `border-radius: 4px 4px 0px 4px`) to reinforce folded or pinned paper qualities.
- **Outlines:** A uniform stroke width of `2.5px solid #1F1A17` must be applied to all boundaries, dividers, inputs, and button frames.

## Components

### Buttons
- **Primary Action:** Background `#E8591F`, text `#FFF3DC`, border `2.5px solid #1F1A17`, shadow `4px 4px 0 #1F1A17`, radius `4px`, padding `0.75rem 1.5rem`. On hover: `translate(-1px, -1px)` with shadow `5px 5px 0 #1F1A17`. On active: `translate(4px, 4px)` with shadow `0 0 0 #1F1A17`.
- **Secondary Action:** Background `#FFF3DC`, text `#1F1A17`, border `2.5px solid #1F1A17`, shadow `4px 4px 0 #1F1A17`.
- **Destructive/Cancel:** Background `#FFF3DC`, text `#E8591F`, border `2.5px dashed #1F1A17`.

### Inputs & Selectors
- **Text Fields:** Background `#FFF3DC`, border `2.5px solid #1F1A17`, text `#1F1A17`, placeholder `#1F1A17` (at 45% opacity), radius `4px`, padding `0.75rem 1rem`. Focus state triggers background `#FFD9B8` and a hard shadow `4px 4px 0 #1F1A17`.
- **Checkboxes:** Square 20x20px, background `#FFF3DC`, border `2.5px solid #1F1A17`, radius `2px`. Checked state displays a solid `#1F5A3C` interior with a thick `#FFF3DC` check glyph.

### Cards & Surfaces
- **Appointment Card:** Background `#FFD9B8`, border `2.5px solid #1F1A17`, shadow `4px 4px 0 #1F1A17`, radius `4px`, padding `1.25rem`. Includes a perforated bottom edge when displaying confirmed bookings.
- **Sticky Memo / Internal Note:** Background `#F4B942`, border `2.5px solid #1F1A17`, shadow `4px 4px 0 #1F1A17`, text `#1F1A17`, tilted `rotate(0.75deg)`.

### Chips & Badges
- **Status Chips:** Solid fill matching the state palette (`#1F5A3C` for Confirmed, `#F4B942` for Pending, `#E8E0F0` for AI Handling), text `#1F1A17` or `#FFF3DC` depending on contrast, border `2px solid #1F1A17`, uppercase `label-sm`.

### Specialized AI Receptionist Components
- **Voice Transcription Bubble:** Background `#E8E0F0`, border `2.5px solid #1F1A17`, shadow `3px 3px 0 #1F1A17`, radius `4px`. Caller audio transcripts sit within monospace-style micro ledger lines.
- **Desk Ledger (Calendar View):** Continuous grid cells framed by `1.5px solid #1F1A17`. Booked time slots snap in as solid color-blocked paper blocks with full `2.5px` ink bounds and `2px 2px 0 #1F1A17` mini shadows.