// Player profile, coins and the cosmetics catalog (persisted per browser)
export const CATALOG = {
  color: [
    { id: '#3fb7ff', name: 'Sky', price: 0 }, { id: '#57d68d', name: 'Mint', price: 0 }, { id: '#ff7aa8', name: 'Bubblegum', price: 0 },
    { id: '#ffb347', name: 'Mango', price: 0 }, { id: '#a98bff', name: 'Lavender', price: 0 }, { id: '#f4f4f4', name: 'Pearl', price: 0 },
    { id: '#ff5a5a', name: 'Cherry', price: 0 }, { id: '#2fd6c9', name: 'Lagoon', price: 0 }, { id: '#ffd84a', name: 'Sunbeam', price: 100 },
    { id: '#3b3f6b', name: 'Midnight', price: 250 }, { id: '#c0c8d4', name: 'Chrome', price: 600 }, { id: '#ffcf33', name: 'Solid Gold', price: 2500, metal: true },
  ],
  skin: [{ id: '#ffe0c8', name: 'Peach', price: 0 }, { id: '#f1c19a', name: 'Honey', price: 0 }, { id: '#c98d62', name: 'Caramel', price: 0 }, { id: '#8d5a3b', name: 'Cocoa', price: 0 }, { id: '#5b3a28', name: 'Espresso', price: 0 }, { id: '#bfe9ff', name: 'Ice', price: 400 }],
  eyes: [{ id: 'dot', name: 'Classic', price: 0 }, { id: 'happy', name: 'Joyful', price: 0 }, { id: 'sleepy', name: 'Sleepy', price: 80 }, { id: 'sparkle', name: 'Sparkle', price: 300 }, { id: 'shades', name: 'Aero Shades', price: 700 }],
  hat: [
    { id: 'none', name: 'None', price: 0 }, { id: 'cap', name: 'Aqua Cap', price: 0 }, { id: 'beanie', name: 'Cozy Beanie', price: 150 },
    { id: 'party', name: 'Party Cone', price: 200 }, { id: 'headphones', name: 'Studio Cans', price: 450 }, { id: 'tophat', name: 'Top Hat', price: 600 },
    { id: 'propeller', name: 'Propeller Cap', price: 800 }, { id: 'horns', name: 'Viking Horns', price: 900 }, { id: 'crown', name: 'Royal Crown', price: 2000 },
    { id: 'bubble', name: 'Bubble Helmet', price: 3000 }, { id: 'halo', name: 'Golden Halo', price: 5000 },
  ],
  shirt: [
    { id: 'plain', name: 'Plain', price: 0 }, { id: 'stripes', name: 'Sailor Stripes', price: 120 }, { id: 'dots', name: 'Polka Pop', price: 180 },
    { id: 'aero', name: 'Aero Wave', price: 350 }, { id: 'checker', name: 'Checkerboard', price: 400 }, { id: 'stars', name: 'Starfield', price: 650 },
    { id: 'tropic', name: 'Tropical', price: 900 }, { id: 'gold', name: 'Gold Lamé', price: 2400 },
  ],
  ball: [{ id: 'azure', name: 'Azure', price: 0, colors: ['#1f7bff', '#7fd0ff'] }, { id: 'cherry', name: 'Cherry Swirl', price: 250, colors: ['#ff2d55', '#ffd1dc'] }, { id: 'galaxy', name: 'Galaxy', price: 900, colors: ['#1b1040', '#b38cff'] }, { id: 'lava', name: 'Lava Flow', price: 1200, colors: ['#ff4500', '#ffd000'] }, { id: 'glass', name: 'Crystal', price: 2500, colors: ['#bff8ff', '#ffffff'], glass: true }],
  cue: [{ id: 'maple', name: 'Maple', price: 0, colors: ['#e6c18a', '#5b3a1a'] }, { id: 'carbon', name: 'Carbon', price: 400, colors: ['#2a2d33', '#9aa3ad'] }, { id: 'neon', name: 'Neon Aqua', price: 900, colors: ['#00e5ff', '#ff3df2'] }, { id: 'candy', name: 'Candy Cane', price: 700, colors: ['#ffffff', '#ff3355'] }, { id: 'goldcue', name: 'Gilded', price: 2200, colors: ['#ffd24a', '#3a2a10'] }],
  paddle: [{ id: 'red', name: 'Classic Red', price: 0, colors: ['#e33', '#8a5a2b'] }, { id: 'ocean', name: 'Ocean', price: 300, colors: ['#1a8cff', '#d9f1ff'] }, { id: 'lime', name: 'Lime Zest', price: 300, colors: ['#8bea2b', '#ffffff'] }, { id: 'chrome', name: 'Chrome Pro', price: 1500, colors: ['#d0d8e0', '#333'] }],
  club: [{ id: 'steel', name: 'Steel', price: 0, colors: ['#c7ced6', '#222'] }, { id: 'rose', name: 'Rose Gold', price: 500, colors: ['#f3b3a6', '#fff'] }, { id: 'obsidian', name: 'Obsidian', price: 800, colors: ['#1a1a22', '#7af'] }, { id: 'aqua', name: 'Aqua Glass', price: 1600, colors: ['#5ff', '#fff'] }],
};
export const CAT_LABEL = { color: 'Body', skin: 'Skin', eyes: 'Eyes', hat: 'Hats', shirt: 'Shirts', ball: 'Bowling Ball', cue: 'Pool Cue', paddle: 'Paddle', club: 'Golf Clubs' };
export const DEFAULT_LOOK = { color: '#3fb7ff', skin: '#ffe0c8', eyes: 'dot', hat: 'cap', shirt: 'plain', ball: 'azure', cue: 'maple', paddle: 'red', club: 'steel' };

export function item(cat, id) { return (CATALOG[cat] || []).find(i => i.id === id) || CATALOG[cat][0]; }

const KEY = 'aero.profile.v1';
export class Profile {
  constructor() {
    let p = null; try { p = JSON.parse(localStorage.getItem(KEY)); } catch { }
    this.name = p?.name || 'Player' + Math.floor(Math.random() * 900 + 100);
    this.coins = p?.coins ?? 500;
    this.owned = new Set(p?.owned || []);
    this.look = { ...DEFAULT_LOOK, ...(p?.look || {}) };
    this.stats = p?.stats || { games: 0, wins: 0, strikes: 0, birdies: 0, goals: 0, biggestWin: 0 };
    this.lastLifeline = p?.lastLifeline || 0;
    this.listeners = [];
  }
  owns(cat, id) { const it = item(cat, id); return it.price === 0 || this.owned.has(cat + ':' + id); }
  buy(cat, id) { const it = item(cat, id); if (this.owns(cat, id)) return true; if (this.coins < it.price) return false; this.coins -= it.price; this.owned.add(cat + ':' + id); this.save(); return true; }
  equip(cat, id) { if (!this.owns(cat, id)) return false; this.look[cat] = id; this.save(); return true; }
  add(n, why) { this.coins = Math.max(0, Math.round(this.coins + n)); this.save(); this.listeners.forEach(f => f(n, why)); }
  onChange(f) { this.listeners.push(f); }
  lifeline() { const now = Date.now(); if (this.coins >= 25 || now - this.lastLifeline < 5 * 60e3) return false; this.lastLifeline = now; this.add(100, 'Lifeline'); return true; }
  save() { try { localStorage.setItem(KEY, JSON.stringify({ name: this.name, coins: this.coins, owned: [...this.owned], look: this.look, stats: this.stats, lastLifeline: this.lastLifeline })); } catch { } }
}

// Coins awarded after a match, by finishing place (0-based) and field size
export function matchPayout(place, n) {
  const base = [300, 200, 150, 120, 100, 100, 100, 100][place] ?? 100;
  return Math.round(base * (0.7 + 0.1 * Math.min(n, 4)));
}
