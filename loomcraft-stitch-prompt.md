# LoomCraft Redesign — Google Stitch Prompt

Paste the block below into Stitch. It's written as one prompt but covers the three screens you'll likely want to generate (main workspace, add-connector flow, pin editor) — generate them one at a time if Stitch handles multi-screen better that way.

---

## Main prompt

Redesign a web app called **LoomCraft** — a technical tool for electricians and technicians to build cable/wiring harness assemblies by connecting multiple connectors (D-Sub, JST, USB, 3.5mm jacks, power connectors) and mapping pin-to-pin wiring between them.

**Platform:** desktop web app, dark theme, technical/industrial aesthetic — think avionics or lab equipment software, not consumer SaaS. Monospace type. Keep the existing color system: near-black background (#0f1419), slate panels (#1a2332), blue accent (#58a6ff), and standard wire-color coding (red = live, black = ground, blue/cyan = CAN bus, orange/green = TX/RX, purple = signal).

**Core layout:** a large central canvas showing connectors as horizontal rows of pin blocks, connected left-to-right by cable segments — supporting an arbitrary number of connectors in one assembly (not just two), with wires/links drawn as curved lines between pins on different connectors. A collapsible right-hand side panel opens when a pin is selected, for editing that pin's label, wire color (presets + custom hex), and its link to another connector's pin.

**Fix these specific UX problems in the redesign:**
- The current top toolbar crams mode toggle, connector type dropdowns, reset, save/load, and import/export into one dense row — it overflows and controls are easy to misclick. Redesign as a cleaner, grouped toolbar or split into a top bar (project-level actions: save/load/export) plus a left sidebar (connector list/add).
- Adding a connector currently means picking from a long plain `<select>` dropdown with no visual preview — redesign as a visual connector picker (small icon/shape preview per connector type, grouped by category: D-Sub, jacks, USB, JST, power).
- Linking a pin to another connector's pin currently uses one giant dropdown listing every pin on every other connector in the assembly — unusable once you have 3+ connectors. Redesign as a more direct interaction: click a pin, then click the target pin on another connector to link them (with a visual "linking mode" cursor/highlight state), instead of a dropdown.
- Pin click targets on the canvas are small and imprecise, especially once several connectors are laid out side by side — make pins larger, clearly hoverable, with a visible focus/selected state and generous spacing.
- No zoom/pan on the canvas — large assemblies (4+ connectors, 25-pin D-Subs) get cramped. Add pan/zoom controls or a minimap.
- No indication of assembly-level metadata — add a place to name the overall cable assembly / harness and add a part number or notes.

**Key screens to design:**
1. **Main workspace** — canvas with 2-4 connectors chained together, wires drawn between linked pins, side panel open showing a selected pin's editor (label, color presets, custom color, link-to-connector control), lightweight top bar with assembly name, save/load, export.
2. **Add connector flow** — a visual palette/drawer for choosing a new connector type to append to the assembly, grouped by category with small shape previews.
3. **Pin link mode** — the canvas in an active "click source pin, then click target pin" linking state, with the source pin highlighted and valid target pins glowing/highlighted on other connectors.

Keep the overall feel dense-but-organized and data-forward — this is a tool for people who wire harnesses professionally, not a marketing site. Prioritize clarity of what's connected to what over decoration.

---

Want me to generate a couple of variant prompts (e.g. a lighter "just fix the toolbar + pin picker" scope vs. this full workspace redesign) or turn this into a doc you can hand off alongside it?
