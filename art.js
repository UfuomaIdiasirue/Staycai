// Staycai art: generative postcard artwork and NFT-standard metadata for Postcard Gallery cards.
// Every card's picture is drawn by code from its ID, so each one is unique and always the same.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function hashBytes(s) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("staycai-art|" + s)));
}
function rng(bytes) {
  let s = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const SCENES = ["Beach", "Mountains", "City", "Desert", "Lagoon"];
export const TIMES = ["Dawn", "Noon", "Dusk", "Night"];
// Flat colour palettes: [name, sky top, sky mid, sky low, sun, water, land, land dark, accent]
const PALETTES = {
  Dawn: [["Peach Tide", "#F6D7C3", "#F2BFA6", "#EFA58C", "#FFF4E0", "#7FB3C8", "#E8CFA0", "#9C7A55", "#2F5D73"], ["Rose Quartz", "#EAD6E6", "#E3BFD4", "#DBA8C0", "#FFF1F5", "#88A9C9", "#DCC4A4", "#8B6F60", "#3C4F7A"], ["Lilac Mist", "#DCD9F0", "#CFC6EA", "#BFB2E0", "#FFFBEA", "#8FB0C2", "#D9CBB0", "#7D7262", "#424A7D"]],
  Noon: [["Clear Blue", "#9FD3F0", "#B7DFF4", "#CFEAF7", "#FFFFFF", "#2E8FB8", "#F1DDB0", "#B08A55", "#11506E"], ["Mint Sky", "#A9E3DA", "#BEEAE2", "#D4F1EB", "#FFFFF2", "#2C9A93", "#EEDDB4", "#A88457", "#0F5C57"], ["Lagos Blue", "#8EC5EC", "#A8D3F0", "#C3E1F4", "#FFFFFF", "#1F7AAE", "#E8D3A4", "#9B7A4C", "#163F66"]],
  Dusk: [["Ember", "#3B2E5A", "#8A4C6E", "#E0795E", "#FFD08A", "#4D4E7A", "#8D5A55", "#3A2A3C", "#FFB36B"], ["Violet Hour", "#2D2A55", "#6D4A86", "#C56D8C", "#FFD6A0", "#3E4675", "#6E4E63", "#2B2340", "#F5A3B5"], ["Copper", "#40324A", "#9A5A4E", "#E39A5F", "#FFE0A3", "#5A5470", "#8E6449", "#3E2C2A", "#FFC27A"]],
  Night: [["Ink", "#0B1630", "#13244A", "#1D3463", "#F2F0E6", "#0F2447", "#1C2B3F", "#0A1424", "#7DD8BB"], ["Aurora", "#08201F", "#0E3535", "#144B47", "#EAF6F0", "#0B2E33", "#14302C", "#071A18", "#7DD8BB"], ["Midnight Plum", "#1A1030", "#291A49", "#3A2663", "#F7F0FF", "#1C1A40", "#231C33", "#110C1E", "#C7A6FF"]],
};
export function rarityOf(edition, of) {
  if (of === 1) return "Unique";
  if (edition === 1) return "First Edition";
  if (of <= 3) return "Limited";
  return "Open Edition";
}
const FRAME = { Unique: "#C9A227", "First Edition": "#B8C2CC", Limited: "#16735C", "Open Edition": "#F2F6F5" };

export async function traitsFor(id) {
  const b = await hashBytes(id);
  const time = TIMES[b[5] % 4];
  const pal = PALETTES[time][b[6] % 3];
  return { bytes: b, scene: SCENES[b[4] % 5], time, palette: pal[0], colors: pal.slice(1) };
}

export async function cardSVG(item) {
  const t = await traitsFor(item.id);
  const r = rng(t.bytes.slice(8));
  const [top, mid, low, sun, water, land, landDark, accent] = t.colors;
  const rarity = rarityOf(item.edition, item.of);
  const W = 600, X0 = 14, Y0 = 14, AW = 572, AH = 300, HZ = Y0 + 205;
  const p = [];
  const R = (a, b) => a + r() * (b - a);
  // sky in three flat bands
  p.push(`<rect x="${X0}" y="${Y0}" width="${AW}" height="${AH}" fill="${low}"/>`, `<rect x="${X0}" y="${Y0}" width="${AW}" height="140" fill="${mid}"/>`, `<rect x="${X0}" y="${Y0}" width="${AW}" height="70" fill="${top}"/>`);
  // stars
  if (t.time === "Night") for (let i = 0; i < 28; i++) p.push(`<circle cx="${R(X0 + 6, X0 + AW - 6).toFixed(1)}" cy="${R(Y0 + 6, HZ - 40).toFixed(1)}" r="${R(0.6, 1.8).toFixed(1)}" fill="#FFFFFF" opacity="${R(0.5, 1).toFixed(2)}"/>`);
  // sun or moon
  const sx = R(X0 + 90, X0 + AW - 90), sy = t.time === "Noon" ? R(Y0 + 40, Y0 + 80) : t.time === "Night" ? R(Y0 + 40, Y0 + 90) : HZ - R(10, 40), sr = t.time === "Noon" ? 26 : 34;
  p.push(`<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${sr}" fill="${sun}"/>`);
  if (t.time === "Night") p.push(`<circle cx="${(sx + 12).toFixed(1)}" cy="${(sy - 6).toFixed(1)}" r="${sr - 2}" fill="${top}"/>`);
  if (t.time === "Dusk" || t.time === "Dawn") p.push(`<rect x="${(sx - 60).toFixed(1)}" y="${(sy - 4).toFixed(1)}" width="120" height="3" fill="${mid}"/><rect x="${(sx - 45).toFixed(1)}" y="${(sy + 8).toFixed(1)}" width="90" height="3" fill="${mid}"/>`);
  // birds by day
  if (t.time !== "Night") for (let i = 0; i < 3; i++) { const bx = R(X0 + 40, X0 + AW - 60), by = R(Y0 + 30, Y0 + 110); p.push(`<path d="M${bx.toFixed(1)} ${by.toFixed(1)}q6 -6 12 0q6 -6 12 0" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>`); }
  const ground = (y, c) => `<rect x="${X0}" y="${y}" width="${AW}" height="${Y0 + AH - y}" fill="${c}"/>`;
  const waves = (y0, y1, c) => { for (let y = y0; y < y1; y += 12) { const off = R(0, 30); let d = `M${(X0 + off).toFixed(1)} ${y}`; for (let x = X0 + off; x < X0 + AW - 24; x += 24) d += ` q6 -4 12 0 q6 4 12 0`; p.push(`<path d="${d}" fill="none" stroke="${c}" stroke-width="1.5" opacity="0.55"/>`); } };
  const palm = (x, base, dir) => {
    p.push(`<path d="M${x} ${base} q${dir * 10} -50 ${dir * 4} -105" fill="none" stroke="${landDark}" stroke-width="7" stroke-linecap="round"/>`);
    const tx = x + dir * 4, ty = base - 105;
    for (const [dx, dy] of [[-48, 10], [-34, 28], [44, 8], [30, 30], [-4, -26], [10, 34]]) p.push(`<path d="M${tx} ${ty} q${dx / 2} ${dy / 2 - 18} ${dx} ${dy}" fill="none" stroke="${accent}" stroke-width="6" stroke-linecap="round"/>`);
  };
  if (t.scene === "Beach") {
    p.push(ground(HZ, water)); waves(HZ + 10, HZ + 60, "#FFFFFF");
    p.push(`<path d="M${X0} ${HZ + 58} q${AW / 2} -24 ${AW} 6 V${Y0 + AH} H${X0}z" fill="${land}"/>`);
    palm(r() < 0.5 ? X0 + 80 : X0 + AW - 80, Y0 + AH - 8, r() < 0.5 ? 1 : -1);
  } else if (t.scene === "Mountains") {
    let d = `M${X0} ${HZ}`; for (let x = X0; x <= X0 + AW; x += 70) d += ` L${x + 35} ${HZ - R(60, 130)} L${x + 70} ${HZ - R(10, 40)}`;
    p.push(`<path d="${d} V${HZ} H${X0}z" fill="${landDark}"/>`);
    let d2 = `M${X0} ${HZ}`; for (let x = X0; x <= X0 + AW; x += 90) d2 += ` L${x + 45} ${HZ - R(30, 75)} L${x + 90} ${HZ - R(5, 20)}`;
    p.push(`<path d="${d2} V${HZ} H${X0}z" fill="${accent}" opacity="0.85"/>`);
    p.push(ground(HZ, water)); waves(HZ + 12, Y0 + AH - 8, "#FFFFFF");
  } else if (t.scene === "City") {
    p.push(ground(HZ + 30, water)); waves(HZ + 40, Y0 + AH - 8, sun);
    let x = X0;
    while (x < X0 + AW) {
      const w = R(26, 56), h = R(50, 150);
      p.push(`<rect x="${x.toFixed(1)}" y="${(HZ + 30 - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${r() < 0.5 ? landDark : accent}"/>`);
      if (t.time === "Dusk" || t.time === "Night") for (let wy = HZ + 30 - h + 8; wy < HZ + 22; wy += 12) for (let wx = x + 5; wx < x + w - 6; wx += 9) if (r() < 0.35) p.push(`<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="4" height="5" fill="${sun}"/>`);
      x += w + R(2, 8);
    }
  } else if (t.scene === "Desert") {
    p.push(`<path d="M${X0} ${HZ} q${AW * 0.3} -40 ${AW * 0.6} 0 t${AW * 0.4} -10 V${Y0 + AH} H${X0}z" fill="${landDark}"/>`);
    p.push(`<path d="M${X0} ${HZ + 40} q${AW * 0.25} -50 ${AW * 0.55} -5 t${AW * 0.45} 0 V${Y0 + AH} H${X0}z" fill="${land}"/>`);
    const cx = R(X0 + 80, X0 + AW - 80), cb = Y0 + AH - 30;
    p.push(`<path d="M${cx} ${cb} V${cb - 80} M${cx} ${cb - 40} h-18 v-22 M${cx} ${cb - 55} h16 v-20" fill="none" stroke="${accent}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`);
  } else {
    p.push(ground(HZ, water));
    for (let i = 0; i < 7; i++) p.push(`<rect x="${(sx - 40 + R(-10, 10)).toFixed(1)}" y="${(HZ + 8 + i * 11).toFixed(1)}" width="${R(30, 80).toFixed(1)}" height="3" fill="${sun}" opacity="0.7"/>`);
    const ix = r() < 0.5 ? X0 + 70 : X0 + AW - 200;
    p.push(`<ellipse cx="${ix + 65}" cy="${HZ + 4}" rx="80" ry="12" fill="${landDark}"/>`);
    for (let i = 0; i < 5; i++) p.push(`<circle cx="${ix + 15 + i * 25}" cy="${HZ - R(10, 22)}" r="${R(14, 22).toFixed(1)}" fill="${accent}"/>`);
    waves(HZ + 30, Y0 + AH - 8, "#FFFFFF");
  }
  const title = esc(item.title || "Untitled");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 400" width="${W}" height="400" role="img" aria-label="${title}, ${t.scene.toLowerCase()} at ${t.time.toLowerCase()}, edition ${item.edition} of ${item.of}">
<rect width="${W}" height="400" fill="${FRAME[rarity]}"/>
<rect x="8" y="8" width="${W - 16}" height="384" fill="#FFFFFF"/>
<clipPath id="a"><rect x="${X0}" y="${Y0}" width="${AW}" height="${AH}"/></clipPath>
<g clip-path="url(#a)">${p.join("")}</g>
<text x="${X0 + 4}" y="352" font-family="Georgia, 'Times New Roman', serif" font-size="24" fill="#10201B">${title}</text>
<text x="${X0 + 4}" y="378" font-family="Verdana, Arial, sans-serif" font-size="12" fill="#475955">${t.scene} at ${t.time}, ${esc(t.palette)}, ${rarity}</text>
<text x="${W - X0 - 4}" y="352" text-anchor="end" font-family="Verdana, Arial, sans-serif" font-size="16" fill="#10201B">#${item.edition}/${item.of}</text>
<text x="${W - X0 - 4}" y="378" text-anchor="end" font-family="Verdana, Arial, sans-serif" font-size="12" fill="#16735C" letter-spacing="2">STAYCAI</text>
</svg>`;
}

// ERC-721 / OpenSea metadata standard: name, description, image, external_url, attributes.
export async function nftMetadata(item, base) {
  const t = await traitsFor(item.id);
  return {
    name: `${item.title} #${item.edition}/${item.of}`,
    description: `A Staycai Postcard Gallery card: "${item.title}", edition ${item.edition} of ${item.of}, created by ${item.creator.nickname}. Generative artwork drawn from the card's ID. Kept off-chain; this file follows the ERC-721 metadata standard.`,
    image: `${base}/card/${item.id}.svg`,
    external_url: `https://staycai.lifestyle/gallery.html#${item.id}`,
    background_color: "F2F6F5",
    attributes: [
      { trait_type: "Scene", value: t.scene },
      { trait_type: "Time of day", value: t.time },
      { trait_type: "Palette", value: t.palette },
      { trait_type: "Rarity", value: rarityOf(item.edition, item.of) },
      { trait_type: "Creator", value: item.creator.nickname },
      { trait_type: "Owners", display_type: "number", value: item.history.filter((h) => h.event !== "listed").length },
      { trait_type: "Edition", display_type: "number", value: item.edition, max_value: item.of },
    ],
  };
}
