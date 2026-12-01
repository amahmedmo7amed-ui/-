$('#size').value = new URLSearchParams(location.search).get('size') || '';
window.render = () => {
  chips();
  const s = $('#q').value.trim().toLowerCase(), size = $('#size').value, sort = $('#sort').value;
  const list = products.filter(p => live(p) && (!activeCat || p.category_id == activeCat) && (!size || p.size === size) && `${p.name} ${p.color || ''}`.toLowerCase().includes(s));
  if (sort !== 'new') list.sort((a, b) => sort === 'low' ? a.price - b.price : b.price - a.price);
  grid(list, products.length ? 'مفيش نتيجة. جرّبي تغيّري البحث أو الفلتر.' : 'مفيش شنط لسه. ارجعي لنا قريب.');
};
['q', 'size', 'sort'].forEach(id => $('#' + id).oninput = () => render());
ready.then(() => render());
