# NUMU decorative avatar frames — V3 (no crowns)

This update replaces the colored-ring previews with real SVG ornaments on a sample avatar. All five designs have no crowns: Sprout (leaves), Golden (laurel+medal), Amethyst (gems), Doha Skyline (buildings+dhow), NUMU Legend (emerald star+golden leaves).

## Install

1. Copy `src/shop.js` and `src/shop.css` into `frontend/numu-source/src/`, replacing those two files only.
2. Copy the entire `src/shop-frames/` folder into `frontend/numu-source/src/shop-frames/`.
3. In `frontend/numu-source/src/app.js`, change `renderShop(state, p.season)` to `renderShop(state, p.season, engagement.name)` so the Shop preview uses the user's initials. The third argument is optional, so it will still work without this edit.
4. For Vercel production builds, ensure `build.js` copies `src/shop-frames/` into `dist/src/shop-frames/` (just like you did for `src/logos/` and `src/badges/`).
5. Restart the frontend and load `http://127.0.0.1:4173/#shop`.

Your existing purchase IDs, prices, Season points balance, and saved equipment state remain compatible. Existing Royal Frame owners still own it; the visible name is now Amethyst Frame.

Tip: If the image files are missing on Vercel, look for 404 errors for `/src/shop-frames/*.svg`.
