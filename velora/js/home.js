window.render = () => {
  const list = products.filter(live), act = activeOffers();
  $('#sCount').textContent = list.filter(p => p.stock).length;
  const max = Math.max(0, ...act.map(x => pct(x.o))); $('#sOff').textContent = max ? max + '%' : '—';
  $('#sCats').textContent = categories.length;
  chips();
  grid(list.filter(p => !activeCat || p.category_id == activeCat).slice(0, 8), 'مفيش شنط هنا لسه. ارجعي لنا قريب.');
  $('#offersSec').hidden = !act.length;
  $('#offerGrid').innerHTML = act.slice(0, 4).map(x => card(x.p)).join('');
  const hp = $('#heroOffer'); hp.hidden = !act.length;
  if (act.length) { const t = $('#heroTimer'); t.dataset.ends = act[0].o.ends_at; t.textContent = cd(Math.max(0, secs(act[0].o.ends_at))); }
  offerNav();
  const m = $('#marquee'); m.hidden = !categories.length;
  if (categories.length) { const once = Array(Math.ceil(10 / categories.length)).fill(categories).flat().map(c => `<span dir="rtl">${esc(c.name)}</span>`).join(''); m.firstElementChild.innerHTML = once + once; }
};
$$('#finder input').forEach(i => i.onchange = () => {
  const picked = $$('#finder input:checked'), score = picked.reduce((a, x) => a + +x.value, 0);
  const size = score >= 6 ? 'large' : score >= 3 ? 'medium' : 'mini';
  $('#fit').innerHTML = picked.length ? `يناسبك مقاس ${SIZES[size]}<a href="shop.html?size=${size}">شوفي شنط المقاس ده</a>` : 'اختاري حاجة من القايمة.';
});
ready.then(() => { if (settings.hero_image) { $('#heroImg').src = settings.hero_image; $('#heroImg').hidden = false; } render(); });
