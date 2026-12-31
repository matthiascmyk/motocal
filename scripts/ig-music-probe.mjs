const { IG_ACCESS_TOKEN: T, IG_USER_ID: U } = process.env;
const want = { "888166387285417":"Thunder Train","886553954844427":"Fuzzy Garage","529190960794722":"Full Throttle","2192594597682876":"DOOM","214630253787771":"Game On!","386916323729486":"Psychedelic Party","1035303666061396":"Boom Bap","1002301281035074":"Dipped In Grease" };
for (const [id, q] of Object.entries(want)) {
  const r = await fetch(`https://graph.facebook.com/v22.0/${id}?${new URLSearchParams({ user_id: U, access_token: T })}`);
  const x = await r.json();
  console.log(x.error ? `${q} | ERROR ${x.error.message}` : `${id} | ${x.title} | ${x.display_artist} | ${x.duration_in_ms} | ${x.on_platform_audio_preview_link}`);
}
