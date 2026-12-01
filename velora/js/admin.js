let tab = 'overview';
const opt = (v, t, cur) => `<option value="${v}" ${String(cur ?? '') === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
const local = d => { if (!d) return ''; const x = new Date(d); return new Date(x - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const fmt = d => new Date(d).toLocaleString('ar-EG', {dateStyle: 'medium', timeStyle: 'short'});
function offerState(o) {
  const n = Date.now();
  if (!o.is_active) return ['off', 'متوقف'];
  if (T(o.starts_at) > n) return ['soon', 'قريبًا'];
  if (T(o.ends_at) <= n) return ['done', 'انتهى'];
  return ['on', 'جارٍ'];
}
async function show() {
  await loadData(); const v = $('#view');
  if (tab === 'overview') {
    const o = await q(db.from('orders').select('status,total'));
    const done = o.filter(x => x.status === 'delivered');
    v.innerHTML = [['المنتجات', products.length], ['خلصت من المخزون', products.filter(p => !p.stock).length], ['عروض جارية', offers.filter(x => offerState(x)[0] === 'on').length], ['طلبات جديدة', o.filter(x => x.status === 'new').length], ['كل الطلبات', o.length], ['إيراد الطلبات المسلّمة', money(done.reduce((a, x) => a + +x.total, 0))]].map(([a, b]) => `<div class="row"><span>${a}</span><b>${b}</b></div>`).join('');
  }
  if (tab === 'products') {
    v.innerHTML = `<p><button class="btn" id="new">منتج جديد</button></p>${products.map(p => `<div class="row">${p.images[0] ? `<img src="${esc(p.images[0])}" alt="">` : ''}<span class="grow"><b>${esc(p.name)}</b><br>${money(p.price)}، المخزون ${p.stock}${p.is_active ? '' : '، مخفي'}${offerOf(p) ? '، عليه عرض جارٍ' : ''}</span><button class="btn small ghost" data-edit="${p.id}">تعديل</button><button class="btn small ghost" data-del="${p.id}">حذف</button></div>`).join('') || '<p class="empty">قاعدة البيانات فاضية. ابدئي بإضافة التصنيفات وبعدها المنتجات.</p>'}`;
    $('#new').onclick = () => edit();
    $$('[data-edit]').forEach(b => b.onclick = () => edit(products.find(p => p.id == b.dataset.edit)));
    $$('[data-del]').forEach(b => b.onclick = async () => { if (!confirm('تحذف المنتج نهائيًا؟ وبتتحذف عروضه كمان.')) return; const p = products.find(x => x.id == b.dataset.del); await q(db.from('products').delete().eq('id', p.id)); await removeFiles(p.images); show(); });
  }
  if (tab === 'offers') {
    if (offersError) { v.innerHTML = '<p class="empty">جدول العروض مش موجود لسه. افتح Supabase، وشغّل ملف <b dir="ltr">supabase/migration_offers.sql</b> في SQL Editor، وبعدين حدّث الصفحة.</p>'; return; }
    const rows = [...offers].sort((a, b) => T(b.starts_at) - T(a.starts_at));
    v.innerHTML = `<p><button class="btn" id="newOffer" ${products.length ? '' : 'disabled'}>عرض جديد</button>${products.length ? '' : ' ضيفي منتج الأول.'}</p>${rows.map(o => {
      const p = products.find(x => x.id == o.product_id), [k, label] = offerState(o);
      return `<div class="row">${p?.images[0] ? `<img src="${esc(p.images[0])}" alt="">` : ''}<span class="grow"><b>${esc(p?.name)}</b> <span class="st st-${k}">${label}</span><br>${money(o.old_price)} ← <b>${money(o.offer_price)}</b> (خصم <bdi dir="ltr">${pct(o)}%</bdi>)<br><small>من ${fmt(o.starts_at)} إلى ${fmt(o.ends_at)}</small></span>
      <button class="btn small ghost" data-oedit="${o.id}">تعديل</button><button class="btn small ghost" data-otoggle="${o.id}">${o.is_active ? 'إيقاف' : 'تشغيل'}</button><button class="btn small ghost" data-odel="${o.id}">حذف</button></div>`; }).join('') || '<p class="empty">مفيش عروض لسه. اضغطي «عرض جديد»، واختاري المنتج، وحددي السعر قبل وبعد ووقت البداية والنهاية.</p>'}`;
    $('#newOffer').onclick = () => editOffer();
    $$('[data-oedit]').forEach(b => b.onclick = () => editOffer(offers.find(o => o.id == b.dataset.oedit)));
    $$('[data-otoggle]').forEach(b => b.onclick = async () => { const o = offers.find(x => x.id == b.dataset.otoggle); await q(db.from('offers').update({is_active: !o.is_active}).eq('id', o.id)); show(); });
    $$('[data-odel]').forEach(b => b.onclick = async () => { if (confirm('تحذف العرض؟')) { await q(db.from('offers').delete().eq('id', b.dataset.odel)); show(); } });
  }
  if (tab === 'categories') {
    v.innerHTML = `<form id="cat"><label>اسم التصنيف<input name="name" required placeholder="مثال: شنط كتف"></label><button class="btn" type="submit">إضافة التصنيف</button></form>${categories.map(c => `<div class="row"><span>${esc(c.name)}</span><button class="btn small ghost" data-del="${c.id}">حذف</button></div>`).join('')}`;
    onForm('#cat', async f => { await q(db.from('categories').insert({name: f.name.trim()})); show(); });
    $$('[data-del]').forEach(b => b.onclick = async () => { if (confirm('تحذف التصنيف؟')) { await q(db.from('categories').delete().eq('id', b.dataset.del)); show(); } });
  }
  if (tab === 'orders') {
    const o = await q(db.from('orders').select('*, order_items(*), reviews(rating,comment)').order('id', {ascending: false}));
    v.innerHTML = o.map(x => { const r = [].concat(x.reviews || []).filter(Boolean)[0];
      return `<div class="row"><span class="grow"><b>طلب ${x.id}</b>، ${new Date(x.created_at).toLocaleString('ar-EG')}<br>${esc(x.customer_name)}، <span dir="ltr">${esc(x.phone)}</span><br>${x.delivery_method === 'delivery' ? esc(x.address) : 'استلام من المتجر'}${x.notes ? `<br>ملاحظات: ${esc(x.notes)}` : ''}<br>${x.order_items.map(i => `${esc(i.name)} × ${i.qty} (${money(i.price)})`).join('، ')}<br><b>${money(x.total)}</b>${r ? `<br>التقييم ${r.rating} من 5 ${esc(r.comment)}` : ''}</span>
      <label>الحالة<select data-order="${x.id}" ${x.status === 'cancelled' ? 'disabled' : ''}>${Object.entries(STATUS).map(([k, t]) => opt(k, t, x.status)).join('')}</select></label></div>`; }).join('') || '<p class="empty">مفيش طلبات لسه.</p>';
    $$('[data-order]').forEach(s => s.onchange = async () => { try { if (s.value !== 'cancelled' || confirm('تلغي الطلب وترجّع الكمية للمخزون؟')) await q(db.rpc('set_order_status', {p_order: +s.dataset.order, p_status: s.value})); } finally { show(); } });
  }
  if (tab === 'settings') {
    v.innerHTML = `<form id="set"><label>مصاريف التوصيل (ج.م)<input name="shipping_fee" type="number" min="0" step="0.01" value="${settings.shipping_fee || 0}"></label><label>رقم واتساب بكود الدولة (اختياري)<input name="whatsapp" dir="ltr" placeholder="2010xxxxxxxx" value="${esc(settings.whatsapp)}"></label><label>تغيير صورة الواجهة (اختياري)<input type="file" name="hero" accept="image/jpeg,image/png,image/webp"></label><button class="btn" type="submit">حفظ الإعدادات</button></form>`;
    onForm('#set', async (f, el) => { const row = {id: 1, shipping_fee: +f.shipping_fee || 0, whatsapp: f.whatsapp.trim() || null}; const file = el.hero.files[0]; if (file) row.hero_image = await upload(file); await q(db.from('settings').upsert(row)); toast('اتحفظت'); show(); });
  }
}
async function upload(file) {
  const name = `${crypto.randomUUID()}.${{'image/png': 'png', 'image/webp': 'webp'}[file.type] || 'jpg'}`;
  await q(db.storage.from('product-images').upload(name, file, {contentType: file.type}));
  return db.storage.from('product-images').getPublicUrl(name).data.publicUrl;
}
async function removeFiles(urls) { const names = urls.map(u => u.split('/product-images/')[1]).filter(Boolean); if (names.length) await db.storage.from('product-images').remove(names); }

function editOffer(o = {}) {
  modal(`<h2>${o.id ? 'تعديل العرض' : 'عرض جديد'}</h2><form id="of">
  <label>المنتج<select name="product_id" required>${opt('', 'اختاري المنتج', o.product_id)}${products.map(p => opt(p.id, `${p.name} (${money(p.price)})`, o.product_id)).join('')}</select></label>
  <label>السعر قبل العرض (ج.م)<input name="old_price" type="number" min="1" step="0.01" required value="${o.old_price || ''}"></label>
  <label>السعر بعد العرض (ج.م)<input name="offer_price" type="number" min="1" step="0.01" required value="${o.offer_price || ''}"></label>
  <output id="pctOut"></output>
  <label>بداية العرض<input name="starts_at" type="datetime-local" required value="${local(o.starts_at || new Date())}"></label>
  <label>نهاية العرض<input name="ends_at" type="datetime-local" required value="${local(o.ends_at || Date.now() + 864e5)}"></label>
  <div class="chips" id="dur" role="group" aria-label="مدة العرض من وقت البداية">${[[1, 'ساعة'], [6, '6 ساعات'], [24, 'يوم'], [72, '3 أيام'], [168, 'أسبوع']].map(([h, t]) => `<button type="button" data-h="${h}">${t}</button>`).join('')}</div>
  <label class="check"><input type="checkbox" name="is_active" ${o.id && !o.is_active ? '' : 'checked'}> العرض مفعّل</label>
  <button class="btn" type="submit">حفظ العرض</button></form>`);
  const f = $('#of'), calc = () => { const a = +f.old_price.value, b = +f.offer_price.value; $('#pctOut').innerHTML = a && b && b < a ? `خصم <bdi dir="ltr">${Math.round((1 - b / a) * 100)}%</bdi>` : ''; };
  f.product_id.onchange = () => { const p = products.find(x => x.id == f.product_id.value); if (p && !f.old_price.value) { f.old_price.value = p.price; calc(); } };
  f.old_price.oninput = f.offer_price.oninput = calc; calc();
  $$('#dur button').forEach(b => b.onclick = () => { const s = f.starts_at.value ? new Date(f.starts_at.value) : new Date(); f.ends_at.value = local(s.getTime() + b.dataset.h * 3600e3); });
  onForm('#of', async (d, el) => {
    if (!(+d.offer_price < +d.old_price)) return toast('السعر بعد العرض لازم يكون أقل من السعر قبله');
    if (!(new Date(d.ends_at) > new Date(d.starts_at))) return toast('نهاية العرض لازم تكون بعد بدايته');
    const row = {product_id: +d.product_id, old_price: +d.old_price, offer_price: +d.offer_price, starts_at: new Date(d.starts_at).toISOString(), ends_at: new Date(d.ends_at).toISOString(), is_active: el.is_active.checked};
    await q(o.id ? db.from('offers').update(row).eq('id', o.id) : db.from('offers').insert(row));
    $('#modal').close(); toast('العرض اتحفظ'); show();
  });
}

function edit(p = {images: [], stock: 1, is_active: true}) {
  let images = [...p.images];
  modal(`<h2>${p.id ? 'تعديل المنتج' : 'منتج جديد'}</h2><form id="pf"><label>اسم المنتج<input name="name" required value="${esc(p.name)}"></label><label>الوصف (الخامة والمقاسات)<textarea name="description" rows="3">${esc(p.description)}</textarea></label>
  <label>التصنيف<select name="category_id">${opt('', 'من غير تصنيف', p.category_id)}${categories.map(c => opt(c.id, c.name, p.category_id)).join('')}</select></label>
  <label>السعر العادي (ج.م)<input name="price" type="number" min="1" step="0.01" required value="${p.price || ''}"></label>
  <small>الخصومات المؤقتة بتتضاف من تبويب «العروض».</small>
  <label>الكمية<input name="stock" type="number" min="0" step="1" required value="${p.stock}"></label><label>اللون<input name="color" value="${esc(p.color)}"></label>
  <label>المقاس<select name="size">${opt('', 'غير محدد', p.size)}${Object.entries(SIZES).map(([k, t]) => opt(k, t, p.size)).join('')}</select></label>
  <div class="thumbs" id="thumbs"></div><label>صور المنتج (لحد 5 ميجا للصورة)<input type="file" name="files" multiple accept="image/jpeg,image/png,image/webp"></label>
  <label class="check"><input type="checkbox" name="is_active" ${p.is_active ? 'checked' : ''}> ظاهر في المتجر</label><button class="btn" type="submit">حفظ المنتج</button></form>`);
  const thumbs = () => { $('#thumbs').innerHTML = images.map((u, i) => `<figure><img src="${esc(u)}" alt=""><br><button type="button" class="btn small ghost" data-i="${i}">شيلي</button></figure>`).join(''); $$('#thumbs button').forEach(b => b.onclick = () => { images.splice(+b.dataset.i, 1); thumbs(); }); };
  thumbs();
  onForm('#pf', async (f, el) => {
    const added = []; for (const file of el.files.files) added.push(await upload(file));
    const row = {name: f.name.trim(), description: f.description || null, category_id: f.category_id || null, price: +f.price, stock: +f.stock, color: f.color || null, size: f.size || null, images: [...images, ...added], is_active: el.is_active.checked};
    await q(p.id ? db.from('products').update(row).eq('id', p.id) : db.from('products').insert(row));
    await removeFiles(p.images.filter(u => !images.includes(u)));
    $('#modal').close(); toast('المنتج اتحفظ'); show();
  });
}
$$('#tabs button').forEach(b => b.onclick = () => { tab = b.dataset.tab; $$('#tabs button').forEach(x => x.classList.toggle('on', x === b)); show(); });
ready.then(() => {
  if (!db) return $('#gate').textContent = 'وصّل قاعدة البيانات الأول.';
  if (!user) { $('#gate').textContent = 'سجّل دخولك بحساب الإدارة.'; return account(); }
  if (!profile?.is_admin) return $('#gate').textContent = 'الحساب ده مالوش صلاحية إدارة.';
  $('#gate').hidden = true; $('#panel').hidden = false; show();
});
