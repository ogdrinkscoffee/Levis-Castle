# Levi's Castle Icon Assets (`assets/icons/`)

- **Master Vector:** [`levis-castle-master.svg`](levis-castle-master.svg) — `108×108` viewport with the crescent-finial King/Castle silhouette strictly inside the `66×66` Android adaptive icon safe zone (`21..87`). Zero cross finials.
- **Android Adaptive Resources:** `apps/android/app/src/main/res/drawable/ic_launcher_{background,foreground,monochrome}.xml` and `apps/android/app/src/main/res/mipmap-anydpi-v26/ic_launcher{,_round}.xml`.
- **Desktop Binary Icons (`.ico`, `.icns`, Linux PNGs):** **`Blocked (Manual)` / `Unverified`** — rasterizer tools (`resvg`, `icnsutil`, `imagemagick`) are absent in this sandbox. Never commit empty or fabricated binary icon files. Generate multi-resolution outputs from `levis-castle-master.svg` during release packaging (`M5`).
