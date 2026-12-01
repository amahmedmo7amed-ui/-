const soonCard = ({o, p}) => `<article class="card"><div class="pic">${p.images[0] ? `<img src="${esc(p.images[0])}" alt="${esc(p.name)}" loading="lazy">` : 'من غير صورة'}<span class="badge soon">وفّري <bdi dir="ltr">${pct(o)}%</bdi></span></div>
  <h3>${esc(p.name)}</h3><span class="price"><b>${money(o.offer_price)}</b><s>${money(o.old_price)}</s></span>${timer(o.starts_at, 'starts')}<button class="btn small" disabled>قريبًا</button></article>`;
window.render = () => {
  const act = activeOffers(), soon = upcomingOffers();
  $('#offersLead').innerHTML = act.length ? `${act.length} عرض شغال دلوقتي. أقربهم ينتهي بعد <b class="tick" data-ends="${esc(act[0].o.ends_at)}">${cd(Math.max(0, secs(act[0].o.ends_at)))}</b>` : 'مفيش عروض شغالة دلوقتي.';
  $('#grid').innerHTML = act.map(x => card(x.p)).join('') || `<p class="empty">مفيش عروض دلوقتي. ${soon.length ? 'بصّي على اللي جاي تحت.' : 'ارجعي لنا قريب.'} <a href="shop.html">تصفّحي كل الشنط</a></p>`;
  $('#soonSec').hidden = !soon.length;
  $('#soonGrid').innerHTML = soon.map(soonCard).join('');
  offerNav();
};
ready.then(() => render());
