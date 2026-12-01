const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => `${Number(n).toLocaleString('en-US')} ج.م`;
const SIZES = {mini:'ميني', medium:'وسط', large:'كبيرة'};
const STATUS = {new:'جديد', preparing:'بيتجهّز', shipped:'خرج للتوصيل', delivered:'اتسلّم', cancelled:'ملغي'};
const cfg = window.VELORA_CONFIG || {};
let db = null, user = null, profile = null, settings = {}, products = [], categories = [], offers = [], offersError = '';
try { if (cfg.url && cfg.anonKey && window.supabase) db = window.supabase.createClient(cfg.url, cfg.anonKey); } catch (e) { console.error(e); }

const store = {
  get() { try { return JSON.parse(localStorage.getItem('velora-cart')) || this.mem; } catch { return this.mem; } },
  set(v) { this.mem = v; try { localStorage.setItem('velora-cart', JSON.stringify(v)); } catch {} badge(); },
  mem: []
};
const badge = () => $('#cartCount').textContent = store.get().reduce((a, i) => a + i.qty, 0);
function toast(msg) {
  const t = $('#toast'), m = $('#modal'); (m.open ? m : document.body).append(t);
  t.textContent = msg; t.classList.add('show'); clearTimeout(t.timer); t.timer = setTimeout(() => t.classList.remove('show'), 3500);
}
async function q(promise) { const {data, error} = await promise; if (error) { toast(error.message); throw error; } return data; }
function need() { if (!db) { toast('المتجر لسه مش متوصل بقاعدة البيانات'); return false; } return true; }
function modal(html) { const m = $('#modal'); $('#modalBody').innerHTML = html; if (!m.open) m.showModal(); }
function onForm(sel, fn) {
  const f = $(sel); if (!f) return;
  f.onsubmit = async e => { e.preventDefault(); const b = $('button[type=submit]', f); b.disabled = true;
    try { await fn(Object.fromEntries(new FormData(f)), f); } catch (err) { console.error(err); } finally { b.disabled = false; } };
}

// ---- العروض والأسعار ----
const T = d => new Date(d).getTime();
const live = p => p.is_active;
function offerOf(p) {
  const n = Date.now(); let best = null;
  for (const o of offers) if (o.product_id == p.id && o.is_active && T(o.starts_at) <= n && T(o.ends_at) > n && (!best || +o.offer_price < +best.offer_price)) best = o;
  return best;
}
const unit = p => { const o = offerOf(p); return o ? Number(o.offer_price) : Number(p.price); };
const pct = o => Math.round((1 - o.offer_price / o.old_price) * 100);
const priceHtml = p => { const o = offerOf(p); return o ? `<span class="price"><b>${money(o.offer_price)}</b><s>${money(o.old_price)}</s></span>` : `<span class="price"><b>${money(p.price)}</b></span>`; };
const activeOffers = () => products.filter(live).map(p => ({p, o: offerOf(p)})).filter(x => x.o).sort((a, b) => T(a.o.ends_at) - T(b.o.ends_at));
const upcomingOffers = () => offers.filter(o => o.is_active && T(o.starts_at) > Date.now()).map(o => ({o, p: products.find(p => p.id == o.product_id)})).filter(x => x.p && live(x.p) && !offerOf(x.p)).sort((a, b) => T(a.o.starts_at) - T(b.o.starts_at));
const secs = d => Math.ceil((T(d) - Date.now()) / 1000);
const cd = s => { const d = s / 86400 | 0; return `${d ? d + ' يوم و ' : ''}${[s / 3600 % 24 | 0, s / 60 % 60 | 0, s % 60 | 0].map(n => String(n).padStart(2, '0')).join(':')}`; };
const timer = (d, kind = 'ends') => { const pre = kind === 'ends' ? 'ينتهي بعد ' : 'يبدأ بعد '; return `<span class="timer" data-${kind}="${esc(d)}" data-pre="${pre}">${pre}${cd(Math.max(0, secs(d)))}</span>`; };
setInterval(() => {
  let refresh = false;
  $$('[data-ends],[data-starts]').forEach(e => { const s = secs(e.dataset.ends || e.dataset.starts); if (s <= 0) refresh = true; else e.textContent = (e.dataset.pre || '') + cd(s); });
  if (refresh && !window.__rr) { window.__rr = 1; setTimeout(() => { window.__rr = 0; window.render?.(); }, 1200); }
}, 1000);

function card(p) {
  const o = offerOf(p);
  return `<article class="card${o ? ' has-offer' : ''}"><button class="pic" data-view="${p.id}" aria-label="تفاصيل ${esc(p.name)}">${p.images[0] ? `<img src="${esc(p.images[0])}" alt="${esc(p.name)}" loading="lazy">` : 'من غير صورة'}${o ? `<span class="badge">وفّري <bdi dir="ltr">${pct(o)}%</bdi></span>` : ''}</button>
  <h3>${esc(p.name)}</h3><span class="meta">${esc([p.color, SIZES[p.size]].filter(Boolean).join('، '))}</span>${priceHtml(p)}
  ${o ? timer(o.ends_at) : ''}
  <button class="btn small" data-add="${p.id}" ${p.stock ? '' : 'disabled'}>${p.stock ? 'ضيفي للسلة' : 'خلصت'}</button></article>`;
}
function view(id) {
  const p = products.find(x => x.id == id); if (!p) return;
  const o = offerOf(p);
  modal(`<div class="gallery">${p.images.map(u => `<img src="${esc(u)}" alt="${esc(p.name)}">`).join('')}</div><h2>${esc(p.name)}</h2>${priceHtml(p)} ${o ? timer(o.ends_at) : ''}
  <p style="white-space:pre-line">${esc(p.description)}</p><p>${p.color ? `اللون: ${esc(p.color)}<br>` : ''}${p.size ? `المقاس: ${SIZES[p.size]}<br>` : ''}${p.stock ? `المتاح: ${p.stock}` : 'خلصت'}</p>
  <button class="btn" data-add="${p.id}" ${p.stock ? '' : 'disabled'}>ضيفي للسلة</button>`);
}
function add(id) {
  const p = products.find(x => x.id == id), c = store.get(), i = c.find(x => x.id == id);
  if (!p) return; if ((i?.qty || 0) >= p.stock) return toast('دي كل الكمية المتاحة');
  i ? i.qty++ : c.push({id: p.id, qty: 1}); store.set(c); toast('اتضافت للسلة');
}

function cart() {
  const items = store.get().map(i => ({...i, p: products.find(p => p.id == i.id && live(p))})).filter(i => i.p);
  if (!items.length) return modal('<h2>سلة التسوق</h2><p class="empty">السلة فاضية. <a href="shop.html">تصفّحي الشنط</a></p>');
  const sub = items.reduce((a, i) => a + i.qty * unit(i.p), 0), fee = Number(settings.shipping_fee || 0);
  modal(`<h2>سلة التسوق</h2>${items.map(i => `<div class="row"><span class="grow">${esc(i.p.name)}<br>${priceHtml(i.p)}</span><span><button class="btn small ghost" data-qty="${i.id}" data-d="-1" aria-label="قلّلي">−</button> ${i.qty} <button class="btn small ghost" data-qty="${i.id}" data-d="1" aria-label="زوّدي">+</button></span></div>`).join('')}
  <p><b id="total"></b></p><form id="checkout"><label>طريقة الاستلام<select name="method"><option value="delivery">توصيل للعنوان</option><option value="pickup">استلام من المتجر</option></select></label>
  <label>الاسم<input name="name" required value="${esc(profile?.full_name)}"></label><label>رقم الموبايل<input name="phone" type="tel" required value="${esc(profile?.phone)}"></label>
  <label id="addr">العنوان بالتفصيل<textarea name="address" required>${esc(profile?.address)}</textarea></label><label>ملاحظات (اختياري)<textarea name="notes"></textarea></label>
  <p>الدفع نقدًا عند الاستلام. السعر النهائي بيتحسب وقت التأكيد.</p><button class="btn" type="submit">${user ? 'تأكيد الطلب' : 'سجّلي الدخول لتأكيد الطلب'}</button></form>`);
  const sel = $('[name=method]'), upd = () => { const d = sel.value === 'delivery'; $('#addr').hidden = !d; $('[name=address]').required = d;
    $('#total').textContent = `الإجمالي: ${money(sub + (d ? fee : 0))}${d && fee ? ` (منها التوصيل ${money(fee)})` : ''}`; };
  sel.onchange = upd; upd();
  if (!user) $('#checkout').noValidate = true;
  onForm('#checkout', async f => {
    if (!need()) return; if (!user) return account();
    const id = await q(db.rpc('place_order', {p_items: items.map(i => ({id: i.id, qty: i.qty})), p_method: f.method, p_name: f.name, p_phone: f.phone, p_address: f.address, p_notes: f.notes}));
    store.set([]); await loadData(); window.render?.(); modal(`<h2>طلبك اتأكد</h2><p>رقم الطلب ${id}. تقدري تتابعيه من «طلباتي».</p>`);
  });
}

function account(mode = 'in') {
  if (!need()) return;
  if (user) {
    modal(`<h2>حسابي</h2><p dir="ltr">${esc(user.email)}</p><form id="prof"><label>الاسم<input name="full_name" value="${esc(profile?.full_name)}"></label><label>رقم الموبايل<input name="phone" value="${esc(profile?.phone)}"></label><label>العنوان<textarea name="address">${esc(profile?.address)}</textarea></label><button class="btn" type="submit">حفظ التعديلات</button></form>
    <h3>تغيير كلمة المرور</h3><form id="pass"><label>كلمة المرور الجديدة<input type="password" name="password" minlength="8" required autocomplete="new-password"></label><button class="btn ghost" type="submit">تغيير كلمة المرور</button></form><p><button class="btn ghost" id="logout">تسجيل الخروج</button></p>`);
    onForm('#prof', async f => { await q(db.from('profiles').update(f).eq('id', user.id)); Object.assign(profile ||= {}, f); toast('اتحفظت'); });
    onForm('#pass', async (f, el) => { await q(db.auth.updateUser(f)); el.reset(); toast('كلمة المرور اتغيّرت'); });
    $('#logout').onclick = async () => { await db.auth.signOut(); location.reload(); };
    return;
  }
  const up = mode === 'up';
  modal(`<h2>${up ? 'إنشاء حساب' : 'تسجيل الدخول'}</h2><form id="auth">${up ? '<label>الاسم الكامل<input name="name" required></label>' : ''}<label>البريد الإلكتروني<input type="email" name="email" required autocomplete="email"></label><label>كلمة المرور<input type="password" name="password" required minlength="8" autocomplete="${up ? 'new' : 'current'}-password"></label><button class="btn" type="submit">${up ? 'إنشاء الحساب' : 'دخول'}</button></form><p><button class="btn ghost small" id="swap">${up ? 'عندي حساب' : 'حساب جديد'}</button></p>`);
  $('#swap').onclick = () => account(up ? 'in' : 'up');
  onForm('#auth', async f => {
    const r = await q(up ? db.auth.signUp({email: f.email, password: f.password, options: {data: {full_name: f.name}, emailRedirectTo: location.origin}}) : db.auth.signInWithPassword({email: f.email, password: f.password}));
    if (r.session) location.reload(); else modal('<h2>راجعي بريدك</h2><p>بعتنا لك رابط تأكيد. اضغطي عليه وبعدين سجّلي دخولك.</p>');
  });
}

async function orders() {
  if (!need()) return; if (!user) return account();
  const list = await q(db.from('orders').select('*, order_items(*), reviews(rating)').eq('user_id', user.id).order('id', {ascending: false}));
  modal(`<h2>طلباتي</h2>${list.map(o => { const rated = [].concat(o.reviews || []).length;
    return `<div class="row"><span class="grow"><b>طلب ${o.id}</b>، ${STATUS[o.status]}<br>${o.order_items.map(i => `${esc(i.name)} × ${i.qty}`).join('، ')}<br>${money(o.total)}</span>${o.status === 'new' ? `<button class="btn small ghost" data-cancel="${o.id}">إلغاء الطلب</button>` : ''}${o.status === 'delivered' && !rated ? `<button class="btn small" data-rate="${o.id}">قيّمي الطلب</button>` : ''}</div>`; }).join('') || '<p class="empty">لسه معملتيش طلبات.</p>'}`);
}
function rate(id) {
  modal(`<h2>قيّمي الطلب</h2><form id="rev"><label>تقييمك<select name="rating"><option value="5">5 ممتاز</option><option value="4">4</option><option value="3">3</option><option value="2">2</option><option value="1">1</option></select></label><label>تعليقك (اختياري)<textarea name="comment"></textarea></label><button class="btn" type="submit">إرسال التقييم</button></form>`);
  onForm('#rev', async f => { await q(db.from('reviews').insert({order_id: id, rating: +f.rating, comment: f.comment})); toast('شكرًا على تقييمك'); orders(); });
}

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-open],[data-view],[data-add],[data-qty],[data-cancel],[data-rate],.close'); if (!t) return;
  const d = t.dataset;
  if (t.classList.contains('close')) $('#modal').close();
  else if (d.open) ({cart, account, orders})[d.open]();
  else if (d.view) view(d.view);
  else if (d.add) add(d.add);
  else if (d.qty) { const c = store.get(), i = c.find(x => x.id == d.qty), p = products.find(x => x.id == d.qty); i.qty = Math.min(i.qty + +d.d, p.stock); store.set(c.filter(x => x.qty > 0)); cart(); }
  else if (d.cancel && confirm('تلغي الطلب؟')) { await q(db.rpc('set_order_status', {p_order: +d.cancel, p_status: 'cancelled'})); await loadData(); window.render?.(); orders(); }
  else if (d.rate) rate(+d.rate);
});

async function loadData() {
  if (!db) return;
  const [p, c, s, o] = await Promise.all([q(db.from('products').select('*').order('created_at', {ascending: false})), q(db.from('categories').select('*').order('id')), q(db.from('settings').select('*').maybeSingle()), db.from('offers').select('*')]);
  products = p; categories = c; settings = s || {};
  offers = o.error ? [] : o.data || []; offersError = o.error ? o.error.message : '';
}
function offerNav() { const n = activeOffers().length, d = $('#offerDot'); if (d) { d.hidden = !n; d.textContent = n; } }
const ready = (async () => {
  badge();
  if (!db) { const n = $('#notice'); n.hidden = false; n.textContent = 'المتجر لسه مش متوصل بقاعدة البيانات. حط بيانات Supabase في الملف js/config.js'; return; }
  try {
    user = (await db.auth.getSession()).data.session?.user || null;
    if (user) { profile = await q(db.from('profiles').select('*').eq('id', user.id).maybeSingle()); $('#accBtn').textContent = 'حسابي'; $('#adminLink').hidden = !profile?.is_admin; }
    await loadData(); offerNav();
    if (settings.whatsapp) { const a = $('#waLink'); a.href = 'https://wa.me/' + settings.whatsapp.replace(/\D/g, ''); a.hidden = false; }
  } catch (e) { console.error(e); toast('حصلت مشكلة في تحميل البيانات. حدّثي الصفحة.'); }
})();

// التصنيفات وشبكة المنتجات المشتركة
let activeCat = new URLSearchParams(location.search).get('cat') || '';
function chips() {
  $('#chips').innerHTML = [{id: '', name: 'الكل'}, ...categories].map(c => `<button data-cat="${c.id}" class="${String(c.id) === activeCat ? 'on' : ''}" aria-pressed="${String(c.id) === activeCat}">${esc(c.name)}</button>`).join('');
  $$('#chips button').forEach(b => b.onclick = () => { activeCat = b.dataset.cat; window.render(); });
}
function grid(list, emptyText) { $('#grid').innerHTML = list.map(card).join('') || `<p class="empty">${emptyText}</p>`; }
