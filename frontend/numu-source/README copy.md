# NUMU Rewards Shop — install into existing frontend

This package adds a `Shop` sidebar tab, working purchase/unlock/equip controls, and a wallet showing **available Season points**. It **does not** alter NUMU's `seasonPoints()` or level XP. Your existing leaderboard and lifetime achievements continue counting full earned points.

## Installation on your Mac

Open Terminal and run:

```bash
cd "/Users/tami/Desktop/fall 2026/tech_startup/NUMU/frontend/numu-source"
```

Unzip `numu-shop-implementation.zip` on your Mac, then copy these files:

- `src/shop.js` → `frontend/numu-source/src/shop.js`
- `src/shop.css` → `frontend/numu-source/src/shop.css`
- `install_shop.py` → `frontend/numu-source/install_shop.py`

From `frontend/numu-source` run:

```bash
python3 install_shop.py
node --check src/shop.js
node --check src/app.js
npm run dev
```

Open **http://127.0.0.1:4173/#shop**. The `Shop` menu item appears between Leaderboard and Agents; clicking the existing Season points card also opens Shop.

## How the wallet works

NUMU currently calculates earned Season points from `state.events`. The Shop calculates available points as:

`available = seasonPoints(state.events) - sum(cost of unlocked shop rewards)`

Shop purchases are saved as `state.shopPurchases` in the same existing NUMU localStorage key. Equipped cosmetics are saved as `state.shopEquipped` there too. A successful purchase unlocks and equips the item; switching to another owned item in a category is free. A purchase is denied if points are insufficient or the item is already owned. These are **client-side demo credits**, not real money or server-secured balances.

## Rewards

- Sprout Frame: 75
- Golden Frame: 200
- Royal Frame: 300
- Fresh Mint theme: 120
- Deep Forest theme: 250
- Market Explorer profile title: 100

The profile frames are visible on the sidebar and header avatars. The themes visibly change shared CSS variables. The title updates the sidebar's profile label. Each category can be reset to the default appearance without losing the unlock.

## Notes

The installer makes a backup of existing `src/app.js` and `src/icons.js` before modifying them. It does not overwrite your badges, research agents, portfolio, markets page, or existing code modules. If it cannot find a required insertion marker, it exits before editing `app.js`. The installer is idempotent (safe to run again) for the target NUMU frontend format.

If your `build.js` already copies all `.js` and `.css` files under `src/`, the new Shop files will be copied to `dist` automatically. Run `npm run build` before deploying to Vercel.

If you want the Shop title to appear in the profile modal as well, pass `shopTitle(state,p.level.name)` through the profile rendering logic in `engagement-views.js`. The initial version deliberately limits this to the sidebar to avoid changing unrelated profile code.
