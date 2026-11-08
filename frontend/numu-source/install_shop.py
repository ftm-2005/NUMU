#!/usr/bin/env python3
"""Safely insert NUMU's new Shop into the existing vanilla-JS SPA.
Run from frontend/numu-source after copying src/shop.js and src/shop.css.
Creates app.js.bak-numu-shop and icons.js.bak-numu-shop on first run.
"""
from pathlib import Path

root = Path.cwd()
app_path = root / 'src/app.js'
icon_path = root / 'src/icons.js'
html_path = root / 'index.html'
for f in [app_path, icon_path, html_path, root / 'src/shop.js', root / 'src/shop.css']:
    if not f.exists(): raise SystemExit(f'Missing {f}. Run this from frontend/numu-source and copy the shop files first.')

s = app_path.read_text()
if "from './shop.js'" in s:
    print('Shop is already installed in src/app.js; skipped to prevent duplicates.')
else:
    def once(before, after):
        global s
        count = s.count(before)
        if count != 1: raise SystemExit(f'Expected exactly one occurrence ({count}): {before[:90]!r}. No changes saved.')
        s = s.replace(before, after, 1)

    # Fail fast if the essential insertion points do not look like the existing NUMU source.
    checks = [
        "const routes = [", "const nav = [", "['agents', 'Agents', 'sparkles']",
        "const page = r === 'home'", "const links = mobile =>", "<div class=\"points-card\">",
        "function render() {", "document.addEventListener('click', async e => {",
        "if (a === 'close-modal') closeModal();", "function persist() {"
    ]
    for token in checks:
        if token not in s: raise SystemExit(f'Could not find {token!r} in app.js. No changes saved.')

    once("import { getCollectibleBadges } from './badge-collection.js';", "import { getCollectibleBadges } from './badge-collection.js';\nimport { renderShop, shopBalance, buyShopItem, equipShopItem, unequipShopCategory, applyShopCosmetics, shopTitle } from './shop.js';") if "import { getCollectibleBadges } from './badge-collection.js';" in s else once("import { stocks,", "import { renderShop, shopBalance, buyShopItem, equipShopItem, unequipShopCategory, applyShopCosmetics, shopTitle } from './shop.js';\nimport { stocks,")
    once("  'leaderboard',\n  'agents'", "  'leaderboard',\n  'shop',\n  'agents'")
    once("  ['leaderboard', 'Leaderboard', 'trophy'],", "  ['leaderboard', 'Leaderboard', 'trophy'],\n  ['shop', 'Shop', 'gift'],")
    once("  const r = route(), p = progress();", "  const r = route(), p = progress();\n  applyShopCosmetics(state);")
    once("    : r === 'learn' ? renderLearn(state, p)", "    : r === 'shop' ? renderShop(state, p.season)\n    : r === 'learn' ? renderLearn(state, p)")
    once("<div class=\"points-card\"><span>Season points</span><strong>${p.season.toLocaleString('en-US')}</strong></div>", "<a href=\"#shop\" class=\"points-card\" title=\"Spend your Season points in the Shop\"><span>Season points</span><strong>${shopBalance(state, p.season).toLocaleString('en-US')}</strong></a>")
    once("<small>Level ${p.level.number}, ${esc(p.level.name)}</small>", "<small>Level ${p.level.number}, ${esc(shopTitle(state, p.level.name))}</small>")
    once("  if (a === 'close-modal') closeModal();", """  if (a === 'shop-buy') {
    const result = buyShopItem(state, id, progress().season);
    if (result.ok) persist();
    render(); toast(result.message);
    return;
  }
  else if (a === 'shop-equip') {
    const result = equipShopItem(state, id);
    if (result.ok) persist();
    render(); toast(result.message);
    return;
  }
  else if (a === 'shop-unequip') {
    const result = unequipShopCategory(state, id);
    if (result.ok) persist();
    render(); toast(result.message);
    return;
  }
  else if (a === 'close-modal') closeModal();""")
    (app_path.with_name('app.js.bak-numu-shop')).write_text(app_path.read_text())
    app_path.write_text(s)
    print('Updated src/app.js (backup: src/app.js.bak-numu-shop)')

icons = icon_path.read_text()
if '  gift:' not in icons:
    before = "  trophy:"
    if before not in icons: raise SystemExit('Could not locate trophy icon in icons.js')
    icons = icons.replace(before, "  gift: '<rect x=\"3\" y=\"8\" width=\"18\" height=\"13\" rx=\"2\"/><path d=\"M2 8h20M12 8v13M12 8H8a2.5 2.5 0 1 1 2.5-2.5L12 8Zm0 0h4a2.5 2.5 0 1 0-2.5-2.5L12 8Z\"/>',\n" + before, 1)
    (icon_path.with_name('icons.js.bak-numu-shop')).write_text(icon_path.read_text())
    icon_path.write_text(icons)
    print('Updated src/icons.js (added gift icon)')

html = html_path.read_text()
if '/src/shop.css' not in html:
    target = '    <link rel="stylesheet" href="/src/styles.css" />'
    if target not in html: raise SystemExit('Could not find styles.css link in index.html')
    html = html.replace(target, target + '\n    <link rel="stylesheet" href="/src/shop.css" />', 1)
    html_path.write_text(html)
    print('Updated index.html (added shop.css)')
print('Shop installation complete. Run node --check src/app.js && npm run dev')
