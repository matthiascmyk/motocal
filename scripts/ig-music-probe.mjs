// Read-only: which songs will Instagram's Audio API let @motocal69 put on a Reel? Posts nothing.
const { IG_ACCESS_TOKEN: T, IG_USER_ID: U } = process.env;
const qs = ["", "The Black Angels", "Young Men Dead", "Steppenwolf", "Born to Be Wild", "Magic Carpet Ride", "Electric Wizard", "Funeralopolis", "Wu-Tang Clan", "C.R.E.A.M.", "Black Sabbath", "Motorhead", "Fu Manchu", "Kyuss", "Sleep Dragonaut", "Link Wray", "Davie Allan", "stoner rock", "doom", "psychedelic", "fuzz", "biker", "outlaw", "highway", "garage rock", "heavy", "boom bap", "desert", "rock", "blues"];
for (const q of qs) {
  const p = { audio_type: "music", user_id: U, access_token: T }; if (q) p.search_query = q;
  const r = await fetch(`https://graph.facebook.com/v22.0/ig_audio?${new URLSearchParams(p)}`);
  const j = await r.json();
  if (j.error) { console.log(`## ${q}: ERROR ${j.error.code}/${j.error.error_subcode || ""} ${j.error.message}`); continue; }
  const a = j.data || j.audio || [];
  console.log(`## ${q || "(trending)"}: ${a.length}${a.length ? "" : " keys=" + Object.keys(j)}`);
  for (const x of a.slice(0, 12)) console.log(`${x.audio_id} | ${x.title} | ${x.display_artist} | ${Math.round(x.duration_in_ms / 1000)}s | ads=${x.is_ads_eligible} dl=${!!x.download_url}`);
}
