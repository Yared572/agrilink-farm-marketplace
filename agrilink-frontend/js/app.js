const state = { token: localStorage.getItem('agrilink_server_token'), user: null, productCategory: 'all', productQuery: '', equipmentQuery: '', authMode: 'register', listingType: 'product', dashboardTab: 'overview', productCategories: [], equipmentCategories: [], editingListing: null, cart: null };
const API_BASE = window.AGRILINK_API_BASE || (['5500', '5501'].includes(location.port) ? `http://${location.hostname}:8081/api` : '/api');
const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const money = n => `ETB ${Number(n || 0).toLocaleString('en-ET', {maximumFractionDigits:2})}`;
const localDateTime = (daysAhead, hour) => { const d=new Date(); d.setDate(d.getDate()+daysAhead); d.setHours(hour,0,0,0); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}T${String(d.getHours()).padStart(2,'0')}:00`; };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const productImages = [
 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=900&q=80',
 'https://images.unsplash.com/photo-1560493676-04071c5f467b?auto=format&fit=crop&w=900&q=80',
 'https://images.unsplash.com/photo-1595841696677-6489ff3f8cd1?auto=format&fit=crop&w=900&q=80',
 'https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&w=900&q=80',
 'https://images.unsplash.com/photo-1501436513145-30f24e19fcc4?auto=format&fit=crop&w=900&q=80'
];
const equipmentImages = [
 'https://images.unsplash.com/photo-1530267981375-f0de937f5f13?auto=format&fit=crop&w=900&q=80',
 'https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&w=900&q=80',
 'https://images.unsplash.com/photo-1589923188900-85dae523342b?auto=format&fit=crop&w=900&q=80'
];
async function apiRequest(path, options={}) {
  const headers = new Headers(options.headers || {});
  if (state.token) headers.set('Authorization', `Bearer ${state.token}`);
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${API_BASE}${path}`, {...options, headers});
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Request failed (${response.status}).`);
  if (state.user && options.method && !['GET', 'HEAD'].includes(options.method.toUpperCase()) && path !== '/auth/logout') {
    window.dispatchEvent(new Event('agrilink:updated'));
  }
  return data;
}
function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),3000)}
function openModal(id){const el=$('#'+id);el.classList.add('open');el.setAttribute('aria-hidden','false');document.body.style.overflow='hidden'}
function closeModals(){ $$('.modal-backdrop').forEach(m=>{m.classList.remove('open');m.setAttribute('aria-hidden','true')});document.body.style.overflow=''}
function imageFallback(img, fallback){img.onerror=()=>{img.onerror=null;img.src=fallback}}
function listingSellerId(item){return item.sellerNationalId||'Full ID not saved; owner must edit this listing'}
function publicImageUrl(path){const value=String(path||'');return value.startsWith('/uploads/')?`${new URL(API_BASE,location.href).origin}${value}`:value}
function updateHeader(){const host=$('#headerActions');if(!host)return;if(state.user){host.innerHTML=`<button class="btn btn-quiet" id="openCartBtn">Cart <span id="cartCount">0</span></button><button class="btn btn-quiet" id="openInboxBtn">Inbox <span class="inbox-count" id="inboxCount" hidden>0</span></button><button class="btn btn-quiet" id="openDashboard">Hi, ${esc((state.user.fullName||'Account').split(' ')[0])}</button><button class="btn btn-primary" id="openDashboard2">My dashboard <span>â†—</span></button>`;$('#openDashboard').onclick=openDashboard;$('#openDashboard2').onclick=openDashboard;$('#openCartBtn').onclick=openCart;loadCartCount();loadInboxCount()}else{host.innerHTML='<button class="btn btn-quiet" id="openCartBtn">Cart</button><button class="btn btn-quiet" id="openInboxBtn">Inbox</button><button class="btn btn-quiet" data-open-auth="login">Log in</button><button class="btn btn-primary" data-open-auth="register">Get started <span>â†—</span></button>';$('#openCartBtn').onclick=openCart;}}
function openAuth(mode='register'){state.authMode=mode;const isReg=mode==='register';$('#authTitle').textContent=isReg?'Create your account':'Welcome back';$('#authSubtitle').textContent=isReg?'Join a better connected agricultural community.':'Sign in to continue to your AgriLink account.';$('#registerFields').hidden=!isReg;$('#authForm').elements.fullName.required=isReg;$('#authForm').elements.phone.required=isReg;$('#authSubmit').innerHTML=isReg?'Create account <span>â†’</span>':'Log in <span>â†’</span>';$('#switchText').textContent=isReg?'Already have an account?':"Don't have an account?";$('#switchAuth').textContent=isReg?'Log in':'Create account';$('#authMessage').textContent=isReg?'':'Demo farmer: farmer@agrilink.demo / agrilink123; demo customer: customer@agrilink.demo / agrilink123';const form=$('#authForm');form.password.required=true;form.fullName.required=isReg;form.phone.required=isReg;openModal('authModal')}
async function loadCategories(){try{state.productCategories=await apiRequest('/product-categories');state.equipmentCategories=await apiRequest('/equipment-categories');renderCategoryFilters();const select=$('#equipmentCategoryFilter');if(select)select.innerHTML='<option value="">All equipment types</option>'+state.equipmentCategories.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}catch(e){console.warn(e)}}
function renderCategoryFilters(){const host=$('#productFilters');const cats=state.productCategories||[];host.innerHTML='<button class="filter active" data-category="all">All products</button>'+cats.map(c=>`<button class="filter" data-category="${c.id}">${esc(c.name)}</button>`).join('');$$('[data-category]',host).forEach(b=>b.onclick=()=>{state.productCategory=b.dataset.category;$$('[data-category]',host).forEach(x=>x.classList.toggle('active',x===b));loadProducts()})}
function productCard(p,i){const img=publicImageUrl((p.images&&p.images[0])||productImages[i%productImages.length]);const own=state.user&&Number(state.user.id)===Number(p.farmerId);return `<article class="product-card"><div class="card-image"><img loading="lazy" src="${esc(img)}" alt="${esc(p.name)}" onerror="this.src='${productImages[i%productImages.length]}'"><span class="tag">${esc(p.category||'Farm produce')}</span><div class="listing-contact"><span>Phone: ${esc(p.farmerPhone||"Not provided")}</span><span>National ID: ${esc(listingSellerId(p))}</span></div></div><div class="card-body"><div class="card-meta"><span>âŒ– ${esc(p.location||'Ethiopia')}</span><span>${esc(p.status||'AVAILABLE')}</span></div><h3>${esc(p.name)}</h3><p class="card-description">${esc(p.description||'Fresh agricultural product, available directly from the farmer.')}</p><div class="card-bottom"><div class="price">${money(p.price)} <small>/ ${esc((p.unit||'KG').toLowerCase())}</small></div><button class="card-action" data-add-cart="${p.id}" ${own?'disabled':''}>${own?'Your listing':'Add to cart +'}</button></div><div class="farmer-line"><span class="farmer-avatar">${esc((p.farmerName||'F')[0].toUpperCase())}</span>${esc(p.farmerName||'Local farmer')} Â· ${esc(p.farmerLocation||p.location||'')}</div><button type="button" class="message-listing-btn" data-message-user="${p.farmerId}" data-message-name="${esc(p.farmerName||"Farmer")}"${own?" disabled":""}>${own?"Your listing":"Message farmer"}</button></div></article>`}
async function loadProducts(){const host=$('#productGrid');host.innerHTML='<div class="loading-card">Finding fresh productsâ€¦</div>';try{const q=new URLSearchParams();if(state.productQuery)q.set('q',state.productQuery);if(state.productCategory!=='all')q.set('categoryId',state.productCategory);const location=$('#productLocationFilter')?.value.trim();const maxPrice=$('#productMaxPrice')?.value;if(location)q.set('location',location);if(maxPrice)q.set('maxPrice',maxPrice);const data=await apiRequest('/products?'+q.toString());window._agrilinkMarketplaceProducts=data;host.innerHTML=data.length?data.map(productCard).join(''):'<div class="loading-card">No products match this search yet. Farmer? Sign in and publish your first listing.</div>';$$('[data-add-cart]').forEach(b=>b.onclick=()=>addToCart(Number(b.dataset.addCart)))}catch(e){host.innerHTML=`<div class="loading-card">${esc(e.message)}<br><small>Check that the AgriLink server is running.</small></div>`}}
function equipmentCard(e,i){const img=publicImageUrl((e.images&&e.images[0])||equipmentImages[i%equipmentImages.length]);const own=state.user&&Number(state.user.id)===Number(e.ownerId);return `<article class="equipment-card"><div class="card-image"><img loading="lazy" src="${esc(img)}" alt="${esc(e.name)}" onerror="this.src='${equipmentImages[i%equipmentImages.length]}'"><span class="tag">${esc(e.category||'Equipment')}</span><div class="listing-contact"><span>Phone: ${esc(e.ownerPhone||"Not provided")}</span><span>National ID: ${esc(listingSellerId(e))}</span></div></div><div class="card-body"><div class="card-meta"><span>âŒ– ${esc(e.location||'Ethiopia')}</span><span>${esc(e.condition||'GOOD')}</span></div><h3>${esc(e.name)}</h3><p class="card-description">${esc(e.description||'Reliable equipment offered by a local provider.')}</p><div class="card-bottom"><div class="price">${money(e.rentalPrice)} <small>/ ${esc((e.priceUnit||'DAILY').toLowerCase())}</small></div><button class="card-action" data-rent="${e.id}" ${own?'disabled':''}>${own?'Your equipment':'Add rental to cart +'}</button></div><div class="farmer-line"><span class="farmer-avatar">${esc((e.ownerName||'P')[0].toUpperCase())}</span>${esc(e.ownerName||'Equipment provider')}</div><button type="button" class="message-listing-btn" data-message-user="${e.ownerId}" data-message-name="${esc(e.ownerName||"Provider")}"${own?" disabled":""}>${own?"Your equipment":"Message provider"}</button></div></article>`}
async function loadEquipment(){const host=$('#equipmentGrid');host.innerHTML='<div class="loading-card dark">Finding available equipmentâ€¦</div>';try{const q=new URLSearchParams();if(state.equipmentQuery)q.set('q',state.equipmentQuery);const category=$('#equipmentCategoryFilter')?.value;const location=$('#equipmentLocationFilter')?.value.trim();const maxPrice=$('#equipmentMaxPrice')?.value;if(category)q.set('categoryId',category);if(location)q.set('location',location);if(maxPrice)q.set('maxPrice',maxPrice);const data=await apiRequest('/equipment?'+q.toString());host.innerHTML=data.length?data.map(equipmentCard).join(''):'<div class="loading-card dark">No equipment listings yet. Providers can sign in and list equipment here.</div>';$$('[data-rent]').forEach(b=>b.onclick=()=>addRentalToCart(data.find(e=>Number(e.id)===Number(b.dataset.rent))))}catch(e){host.innerHTML=`<div class="loading-card dark">${esc(e.message)} â€” check that the AgriLink server is running.</div>`}}
async function addToCart(id){if(!state.user){openAuth('login');toast('Sign in as a buyer to add products to your cart.');return}const product=(window._agrilinkMarketplaceProducts||[]).find(item=>Number(item.id)===Number(id));const qty=Math.min(1,Number(product?.quantity)||1);const button=$(`[data-add-cart="${id}"]`);if(button)button.disabled=true;try{await apiRequest('/cart/items',{method:'POST',body:JSON.stringify({productId:id,quantity:qty})});toast('Added to your cart.');await openCart()}catch(e){toast(e.message)}finally{if(button)button.disabled=false}}
async function addRentalToCart(e) {
  if (!e) return;
  if (!state.user) {
    openAuth('login');
    toast('Sign in to add an equipment rental to your cart.');
    return;
  }
  if (Number(e.ownerId) === Number(state.user.id)) {
    toast('You cannot rent your own equipment.');
    return;
  }
  state.selectedRental = e;
  $('#rentalTitle').textContent = `Rent ${e.name}`;
  $('#rentalStartAt').value = localDateTime(1, 8);
  $('#rentalEndAt').value = localDateTime(2, 17);
  $('#rentalFormStatus').textContent = '';
  openModal('rentalModal');
}
async function submitRentalToCart(event) {
  event.preventDefault();
  const equipment = state.selectedRental;
  if (!equipment) return;
  const startAt = $('#rentalStartAt').value;
  const endAt = $('#rentalEndAt').value;
  const status = $('#rentalFormStatus');
  const button = $('#addRentalSubmit');
  if (new Date(startAt) >= new Date(endAt)) {
    status.textContent = 'Choose an end date and time after the start.';
    return;
  }
  button.disabled = true;
  status.textContent = 'Checking dates and calculating the estimate...';
  try {
    const quote = await apiRequest(`/rentals/quote?equipmentId=${equipment.id}&startAt=${encodeURIComponent(startAt)}&endAt=${encodeURIComponent(endAt)}`);
    status.textContent = `Estimated rental total: ${money(quote.estimatedCost)}.`;
    await apiRequest('/cart/rentals', {method: 'POST', body: JSON.stringify({equipmentId: equipment.id, startAt, endAt})});
    closeModals();
    toast(`Rental added to your cart. Estimated total: ${money(quote.estimatedCost)}.`);
    await openCart();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}
async function loadCartCount(){if(!state.user)return;try{const c=await apiRequest('/cart');state.cart=c;const el=$('#cartCount');if(el)el.textContent=String(c.items.length+(c.rentals||[]).length)}catch(e){console.warn(e)}}
async function openCart(){if(!state.user){openAuth('login');toast('Sign in to view your cart.');return}openModal('cartModal');await renderCart()}
async function renderCart() {
  const host = $('#cartContent');
  host.innerHTML = '<div class="loading-card">Loading your cart…</div>';
  try {
    const cart = await apiRequest('/cart');
    state.cart = cart;
    const rentals = cart.rentals || [];
    if (!cart.items.length && !rentals.length) {
      host.innerHTML = '<p class="empty-state">Your cart is empty. Add products or equipment rentals to get started.</p>';
      $('#checkoutCartBtn').disabled = true;
      $('#productCheckoutFields').hidden = true;
      const count = $('#cartCount');
      if (count) count.textContent = '0';
      return;
    }
    $('#checkoutCartBtn').disabled = false;
    $('#productCheckoutFields').hidden = cart.items.length === 0;
    if (cart.items.length && rentals.length) $('#checkoutCartBtn').innerHTML = 'Place orders & rental requests <span>→</span>';
    else if (rentals.length) $('#checkoutCartBtn').innerHTML = 'Send rental requests <span>→</span>';
    else $('#checkoutCartBtn').innerHTML = 'Place product orders <span>→</span>';

    let html = '';
    if (cart.items.length) {
      html += `<h3>Products</h3><div class="cart-lines">${cart.items.map(item => `<div class="cart-line"><img src="${esc(publicImageUrl(item.imageUrl || productImages[0]))}" alt="${esc(item.productName)}"><div class="cart-line-info"><strong>${esc(item.productName)}</strong><small>${esc(item.farmerName)} · ${money(item.price)} / ${esc(item.unit)}</small><label>Quantity <input type="number" min="0.01" step="0.01" value="${item.quantity}" data-cart-qty="${item.id}"></label></div><div class="cart-line-total"><strong>${money(item.subtotal)}</strong><button class="small-action danger-action" data-remove-cart="${item.id}">Remove</button></div></div>`).join('')}</div><div class="cart-total"><span>Product total</span><strong>${money(cart.total)}</strong></div>`;
    }
    if (rentals.length) {
      html += `<h3>Equipment rentals</h3><div class="cart-lines">${rentals.map(item => `<div class="cart-line"><div class="cart-line-info"><strong>${esc(item.equipmentName)}</strong><small>${esc(item.ownerName)} · ${esc(item.startAt)} – ${esc(item.endAt)}</small><small>Estimate: ${money(item.estimatedCost)} (${esc((item.priceUnit||'DAILY').toLowerCase())})</small></div><div class="cart-line-total"><button class="small-action danger-action" data-remove-rental="${item.id}">Remove</button></div></div>`).join('')}</div>`;
    }
    host.innerHTML = html;
    $$('[data-cart-qty]').forEach(input => input.onchange = async () => {
      const quantity = Number(input.value);
      try {
        await apiRequest(`/cart/items/${input.dataset.cartQty}`, {method:'PATCH', body:JSON.stringify({quantity})});
        await renderCart();
        loadCartCount();
      } catch (error) { toast(error.message); renderCart(); }
    });
    $$('[data-remove-cart]').forEach(button => button.onclick = async () => {
      try {
        await apiRequest(`/cart/items/${button.dataset.removeCart}`, {method:'DELETE'});
        await renderCart();
        loadCartCount();
      } catch (error) { toast(error.message); }
    });
    $$('[data-remove-rental]').forEach(button => button.onclick = async () => {
      try { await apiRequest(`/cart/rentals/${button.dataset.removeRental}`, {method:'DELETE'}); await renderCart(); loadCartCount(); }
      catch (error) { toast(error.message); }
    });
    const count = $('#cartCount');
    if (count) count.textContent = String(cart.items.length + rentals.length);
  } catch (error) {
    host.innerHTML = `<p class="empty-state">${esc(error.message)}</p>`;
  }
}
async function checkoutCart(){const products=state.cart?.items||[];const rentals=state.cart?.rentals||[];if(!products.length&&!rentals.length)return;let orders=[];const button=$('#checkoutCartBtn');button.disabled=true;try{if(products.length){const address=$('#cartAddress').value.trim();if(!address){toast('Enter a delivery or pickup location.');$('#cartAddress').focus();return}const nationalId=$('#cartNationalId').value.trim();if(nationalId.length<4){toast('Enter your national ID to place product orders.');$('#cartNationalId').focus();return}orders=await apiRequest('/cart/checkout',{method:'POST',body:JSON.stringify({deliveryAddress:address,notes:$('#cartNotes').value.trim(),nationalId})})}const failed=[];for(const item of rentals){try{await apiRequest('/rentals',{method:'POST',body:JSON.stringify({equipmentId:item.equipmentId,startAt:item.startAt,endAt:item.endAt,notes:$('#cartNotes').value.trim()})});await apiRequest(`/cart/rentals/${item.id}`,{method:'DELETE'})}catch(err){failed.push(`${item.equipmentName}: ${err.message}`)}}if(failed.length){await renderCart();loadCartCount();toast(`Some rentals could not be requested: ${failed.join('; ')}`);return}closeModals();const count=orders.length+rentals.length;toast(`${count} product order(s) and rental request(s) sent.`);loadCartCount();openDashboard(rentals.length?'rentals':'orders')}catch(e){toast(e.message)}finally{button.disabled=false}}
async function buyProduct(id){if(!state.user){openAuth('login');toast('Please sign in to place an order.');return}const qty=prompt('How much would you like to order? Enter the quantity shown on the listing:','1');if(qty===null)return;const amount=Number(qty);if(!Number.isFinite(amount)||amount<=0){toast('Enter a valid quantity.');return}const address=prompt('Enter your delivery or pickup location:','Debre Berhan, Ethiopia');if(address===null)return;const nationalId=prompt('Enter your national ID to place this order. AgriLink does not verify ID numbers.');if(!nationalId)return;try{await apiRequest('/orders',{method:'POST',body:JSON.stringify({productId:id,quantity:amount,deliveryAddress:address,nationalId})});toast('Your order request was sent to the farmer.');openDashboard('orders')}catch(e){toast(e.message)}}
async function requestRental(id){if(!state.user){openAuth('login');toast('Please sign in to request equipment.');return}const start=prompt('Rental start date and time (YYYY-MM-DDTHH:mm):',localDateTime(1,8));if(!start)return;const end=prompt('Rental end date and time (YYYY-MM-DDTHH:mm):',localDateTime(2,17));if(!end)return;try{const quote=await apiRequest(`/rentals/quote?equipmentId=${id}&startAt=${encodeURIComponent(start)}&endAt=${encodeURIComponent(end)}`);if(!confirm(`Estimated rental cost: ${money(quote.estimatedCost)}. Send request?`))return;await apiRequest('/rentals',{method:'POST',body:JSON.stringify({equipmentId:id,startAt:start,endAt:end})});toast('Rental request sent to the equipment provider.');openDashboard('rentals')}catch(e){toast(e.message)}}
async function uploadFiles(input){const files=[...(input.files||[])];if(files.length>6)throw new Error('Choose up to six photos.');const allowed=['image/jpeg','image/png','image/webp','image/gif'];for(const file of files){if(!allowed.includes(file.type))throw new Error(`${file.name} is not a supported image. Choose JPG, PNG, WEBP, or GIF.`);if(file.size>5*1024*1024)throw new Error(`${file.name} is larger than 5 MB.`)}return Promise.all(files.map(async file=>{const form=new FormData();form.append('file',file);const result=await apiRequest('/media',{method:'POST',body:form});return result.url}))}
function openListing(type,item=null){if(!state.user){openAuth('login');return}if(state.user.accountType!=='FARMER'){toast('Only farmer accounts can publish products and equipment.');return}state.listingType=type;state.editingListing=item;const v=item||{};$('#listingTitle').textContent=item?(type==='product'?'Edit product listing':'Edit equipment listing'):(type==='product'?'Add an agricultural product':'List agricultural equipment');$('#listingFields').innerHTML=type==='product'?`
<label>Product name<input name="name" required value="${esc(v.name||'')}" placeholder="e.g. Red teff"></label><label>Category<select name="categoryId" required>${state.productCategories.map(c=>`<option value="${c.id}" ${String(c.id)===String(v.categoryId)?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><label>Description<textarea name="description" rows="3">${esc(v.description||'')}</textarea></label><div class="two-fields"><label>Price (ETB)<input name="price" type="number" min="0.01" step="0.01" required value="${esc(v.price||'')}"></label><label>Available quantity<input name="quantity" type="number" min="0.01" step="0.01" required value="${esc(v.quantity||'')}"></label></div><div class="two-fields"><label>Unit<select name="unit">${['KG','QUINTAL','TON','PIECE','LITRE','BUNCH'].map(x=>`<option ${x===(v.unit||'KG')?'selected':''}>${x}</option>`).join('')}</select></label><label>Location<input name="location" required value="${esc(v.location||'')}" placeholder="Town, Zone"></label></div><label>Seller National ID<input name="nationalId" type="text" required minlength="4" maxlength="40" autocomplete="off" value="${esc(v.sellerNationalId||'')}" placeholder="Enter full seller ID"></label><small class="form-hint">Your phone and full National ID appear publicly on this listing. Older listings need the full ID entered again before saving.</small><label>Product photos<input name="images" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple></label>${item?`<small class="form-hint">Leave photos empty to keep the current ${v.images?.length||0} image(s).</small>`:''}`:`
<label>Equipment name<input name="name" required value="${esc(v.name||'')}" placeholder="e.g. Massey Ferguson tractor"></label><label>Category<select name="categoryId" required>${state.equipmentCategories.map(c=>`<option value="${c.id}" ${String(c.id)===String(v.categoryId)?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><label>Description<textarea name="description" rows="3">${esc(v.description||'')}</textarea></label><div class="two-fields"><label>Rental price (ETB)<input name="rentalPrice" type="number" min="0.01" step="0.01" required value="${esc(v.rentalPrice||'')}"></label><label>Price unit<select name="priceUnit">${['DAILY','HOURLY','WEEKLY'].map(x=>`<option ${x===(v.priceUnit||'DAILY')?'selected':''}>${x}</option>`).join('')}</select></label></div><div class="two-fields"><label>Condition<select name="condition">${['GOOD','EXCELLENT','FAIR'].map(x=>`<option ${x===(v.condition||'GOOD')?'selected':''}>${x}</option>`).join('')}</select></label><label>Location<input name="location" required value="${esc(v.location||'')}" placeholder="Town, Zone"></label></div><div class="two-fields"><label>Available from<input name="availableFrom" type="date" value="${esc(v.availableFrom||'')}"></label><label>Available to<input name="availableTo" type="date" value="${esc(v.availableTo||'')}"></label></div><label>Rental instructions<textarea name="instructions" rows="2">${esc(v.instructions||'')}</textarea></label><label>Seller National ID<input name="nationalId" type="text" required minlength="4" maxlength="40" autocomplete="off" value="${esc(v.sellerNationalId||'')}" placeholder="Enter full seller ID"></label><small class="form-hint">Your phone and full National ID appear publicly on this listing. Older listings need the full ID entered again before saving.</small><label>Equipment photos<input name="images" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple></label>${item?`<small class="form-hint">Leave photos empty to keep the current ${v.images?.length||0} image(s).</small>`:''}`;const nationalIdInput=$('#listingFields [name="nationalId"]');if(nationalIdInput)nationalIdInput.required=!item||!item.sellerNationalId;$('#listingMessage').textContent='';const saveButton=$('#listingForm').querySelector('button.btn');if(saveButton)saveButton.innerHTML=item?'Save changes <span>â†—</span>':'Publish listing <span>â†—</span>';openModal('listingModal')}
async function submitListing(e){e.preventDefault();const form=e.currentTarget;const fd=new FormData(form);const button=form.querySelector('button[type="submit"]')||form.querySelector('button.btn');button.disabled=true;button.textContent='Uploading and savingâ€¦';try{const uploaded=await uploadFiles(form.elements.images);const imageUrls=uploaded.length?uploaded:(state.editingListing?.images||[]);let payload;if(state.listingType==='product')payload={name:fd.get('name'),description:fd.get('description'),categoryId:Number(fd.get('categoryId')),price:Number(fd.get('price')),quantity:Number(fd.get('quantity')),unit:fd.get('unit'),location:fd.get('location'),nationalId:fd.get('nationalId'),imageUrls};else payload={name:fd.get('name'),description:fd.get('description'),categoryId:Number(fd.get('categoryId')),rentalPrice:Number(fd.get('rentalPrice')),priceUnit:fd.get('priceUnit'),condition:fd.get('condition'),location:fd.get('location'),nationalId:fd.get('nationalId'),availableFrom:fd.get('availableFrom')||null,availableTo:fd.get('availableTo')||null,instructions:fd.get('instructions'),imageUrls};const base=state.listingType==='product'?'/products':'/equipment';const path=state.editingListing?`${base}/${state.editingListing.id}`:base;await apiRequest(path,{method:state.editingListing?'PUT':'POST',body:JSON.stringify(payload)});state.editingListing=null;closeModals();toast('Your listing has been saved.');state.listingType==='product'?loadProducts():loadEquipment();openDashboard('listings')}catch(err){$('#listingMessage').textContent=err.message}finally{button.disabled=false;button.textContent=state.editingListing?'Save changes â†—':'Publish listing â†—'}}
async function openDashboard(tab='overview'){if(!state.user){openAuth('login');return}state.dashboardTab=tab;$('#dashboardTitle').textContent=state.user.accountType==='FARMER'?'Farmer dashboard':'Customer dashboard';$('#dashboardWelcome').textContent=`Welcome back, ${state.user.fullName}. Manage your activity on AgriLink.`;$$('#dashboardTabs button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));openModal('dashboardModal');await renderDashboard()}
async function renderDashboard(){const host=$('#dashboardContent');host.innerHTML='<div class="loading-card">Loading your dashboardâ€¦</div>';try{let html='';if(state.dashboardTab==='overview'){const [products,equipment,orders,sales,rentals,received]=await Promise.all([apiRequest('/my/products').catch(()=>[]),apiRequest('/my/equipment').catch(()=>[]),apiRequest('/orders/mine').catch(()=>[]),apiRequest('/orders/sales').catch(()=>[]),apiRequest('/rentals/mine').catch(()=>[]),apiRequest('/rentals/received').catch(()=>[])]);html=`<div class="stats-grid"><div class="stat-card"><span>My products</span><strong>${products.length}</strong></div><div class="stat-card"><span>My equipment</span><strong>${equipment.length}</strong></div><div class="stat-card"><span>Purchases</span><strong>${orders.length}</strong></div><div class="stat-card"><span>Rental requests</span><strong>${rentals.length+received.length}</strong></div></div><p class="dashboard-hint">Your account can buy products and rent equipment as well as publish listings (for farmer accounts).</p>`}
else if(state.dashboardTab==='listings'){const [p,e]=await Promise.all([apiRequest('/my/products').catch(()=>[]),apiRequest('/my/equipment').catch(()=>[])]);window._agrilinkProducts=p;window._agrilinkEquipment=e;html=`<h3>My products</h3>${listingTable(p,'product')}<h3>My equipment</h3>${listingTable(e,'equipment')}`}
else if(state.dashboardTab==='orders'){const [o,s]=await Promise.all([apiRequest('/orders/mine').catch(()=>[]),apiRequest('/orders/sales').catch(()=>[])]);html=`<h3>My purchases</h3>${orderTable(o,false)}<h3>Sales received</h3>${orderTable(s,true)}`}
else if(state.dashboardTab==='rentals'){const [r,received]=await Promise.all([apiRequest('/rentals/mine').catch(()=>[]),apiRequest('/rentals/received').catch(()=>[])]);html=`<h3>Equipment I rent</h3>${rentalTable(r,false)}<h3>Requests for my equipment</h3>${rentalTable(received,true)}`}
else if(state.dashboardTab==='messages'){const [messages,notifications]=await Promise.all([apiRequest('/messages').catch(()=>[]),apiRequest('/notifications').catch(()=>[])]);html=`<div class="dashboard-section-head"><h3>Messages</h3><button class="small-action" id="sendMessageBtn">ï¼‹ Send message</button></div>${messages.length?messages.map(m=>`<div class="activity-row"><strong>${esc(m.senderName)} â†’ ${esc(m.recipientName)}</strong><p>${esc(m.body)}</p><small>${esc(m.createdAt||'')}</small></div>`).join(''):'<p class="empty-state">No messages yet. You can message any other AgriLink account.</p>'}<h3>Notifications</h3>${notifications.length?notifications.map(n=>`<div class="activity-row"><strong>${esc(n.title)}</strong><p>${esc(n.body)}</p><small>${esc(n.createdAt||'')}</small></div>`).join(''):'<p class="empty-state">You have no notifications.</p>'}`}
else if(state.dashboardTab==='payments'){const payments=await apiRequest('/payments').catch(()=>[]);html=payments.length?`<table class="dashboard-list"><thead><tr><th>Payment</th><th>Amount</th><th>Method</th><th>Status</th><th>Reference</th></tr></thead><tbody>${payments.map(p=>`<tr><td>#${p.id}</td><td>${money(p.amount)}</td><td>${esc(p.method)}</td><td><span class="status">${esc(p.status)}</span></td><td>${esc(p.referenceCode||'â€”')}</td></tr>`).join('')}</tbody></table><p class="dashboard-hint">Payment records stay pending until a payment is verified; no payment is taken here.</p>`:'<p class="empty-state">No payment records yet.</p>'}
host.innerHTML=html;wireStatusActions();$$('[data-edit-listing]').forEach(b=>b.onclick=()=>{const rows=b.dataset.type==='product'?window._agrilinkProducts:window._agrilinkEquipment;const item=rows.find(x=>x.id===Number(b.dataset.editListing));if(item)openListing(b.dataset.type,item)});$$('[data-delete-listing]').forEach(b=>b.onclick=async()=>{if(!confirm('Delete this listing?'))return;const type=b.dataset.type,id=b.dataset.deleteListing;try{await apiRequest(`${type==='product'?'/products':'/equipment'}/${id}`,{method:'DELETE'});toast('Listing removed.');renderDashboard();type==='product'?loadProducts():loadEquipment()}catch(e){toast(e.message)}});const send=$('#sendMessageBtn');if(send)send.onclick=sendMessage}catch(e){host.innerHTML=`<div class="loading-card">${esc(e.message)}</div>`}}
function listingTable(rows,type){if(!rows.length)return '<p class="empty-state">Nothing here yet.</p>';const isProduct=type==='product';return `<table class="dashboard-list"><thead><tr><th>Name</th><th>${isProduct?'Price':'Rental price'}</th><th>${isProduct?'Quantity':'Price unit'}</th><th>Location</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.name)}</td><td>${money(isProduct?r.price:r.rentalPrice)}</td><td>${esc(isProduct?`${r.quantity} ${r.unit}`:r.priceUnit)}</td><td>${esc(r.location)}</td><td>${esc(r.status)}</td><td><button class="small-action" data-edit-listing="${r.id}" data-type="${type}">Edit</button> <button class="small-action danger-action" data-delete-listing="${r.id}" data-type="${type}">Delete</button></td></tr>`).join('')}</tbody></table>`}
function simpleTable(rows,keys){if(!rows.length)return '<p class="empty-state">Nothing here yet.</p>';return `<table class="dashboard-list"><thead><tr>${keys.map(k=>`<th>${k}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${keys.map(k=>`<td>${esc(r[k]??'â€”')}</td>`).join('')}</tr>`).join('')}</tbody></table>`}
function orderTable(rows,farmer){if(!rows.length)return '<p class="empty-state">No orders yet.</p>';return `<table class="dashboard-list"><thead><tr><th>Order</th><th>${farmer?'Buyer':'Farmer'}</th><th>Total</th><th>Status</th>${farmer?'<th>Buyer ID</th><th>Update</th><th>Message</th>':'<th>Review</th><th>Message</th>'}</tr></thead><tbody>${rows.map(o=>`<tr><td>#${o.id}</td><td>${esc(farmer?o.customerName:o.farmerName)}</td><td>${money(o.total)}</td><td><span class="status">${esc(o.status)}</span></td>${farmer?`<td>${o.buyerIdentityProvided?'Provided Â· unverified':'Not provided'}</td><td>${statusSelect(o.id,'order',o.status,['ACCEPTED','PROCESSING','READY','COMPLETED','REJECTED'])}</td><td><button class="small-action" data-order-message="${o.customerId}" data-name="${esc(o.customerName)}">Message buyer</button></td>`:`<td><button class="small-action" data-pay-order="${o.id}">Record payment</button> ${o.status==='COMPLETED'?`<button class="small-action" data-review-order="${o.id}">Review</button>`:''}</td><td><button class="small-action" data-order-message="${o.farmerId}" data-name="${esc(o.farmerName)}">Message farmer</button></td>`}</tr>`).join('')}</tbody></table>`}
function rentalTable(rows,owner){if(!rows.length)return '<p class="empty-state">No rental activity yet.</p>';return `<table class="dashboard-list"><thead><tr><th>Equipment</th><th>${owner?'Renter':'Provider'}</th><th>Period</th><th>Cost</th><th>Status</th><th>Update</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.equipmentName)}</td><td>${esc(owner?r.renterName:r.ownerName)}</td><td>${esc(r.startAt)} â€“ ${esc(r.endAt)}</td><td>${money(r.estimatedCost)}</td><td><span class="status">${esc(r.status)}</span></td><td>${statusSelect(r.id,'rental',r.status,owner?['APPROVED','REJECTED','ACTIVE','RETURNED','COMPLETED']:['CANCELLED'])} ${owner?'':`<button class="small-action" data-pay-rental="${r.id}">Pay</button> ${r.status==='COMPLETED'?`<button class="small-action" data-review-rental="${r.id}">Review</button>`:''}`}</td></tr>`).join('')}</tbody></table>`}
function statusSelect(id,type,current,options){return `<select class="status-change" data-id="${id}" data-type="${type}"><option value="">${esc(current)}</option>${options.map(x=>`<option value="${x}">${x}</option>`).join('')}</select>`}
function wireStatusActions(){$$('.status-change').forEach(s=>s.onchange=async()=>{if(!s.value)return;try{await apiRequest(s.dataset.type==='order'?`/orders/${s.dataset.id}/status`:`/rentals/${s.dataset.id}/status`,{method:'PATCH',body:JSON.stringify({status:s.value})});toast('Status updated.');renderDashboard()}catch(e){toast(e.message);s.value=''}});$$('[data-order-message]').forEach(b=>b.onclick=()=>openMessageComposer(Number(b.dataset.orderMessage),b.dataset.name));$$('[data-review-order]').forEach(b=>b.onclick=()=>submitReview('order',Number(b.dataset.reviewOrder)));$$('[data-pay-order]').forEach(b=>b.onclick=()=>recordPayment('order',Number(b.dataset.payOrder)));$$('[data-pay-rental]').forEach(b=>b.onclick=()=>recordPayment('rental',Number(b.dataset.payRental)));$$('[data-review-rental]').forEach(b=>b.onclick=()=>submitReview('rental',Number(b.dataset.reviewRental)))}
async function submitReview(type,id){const rating=Number(prompt('Rate this farmer or equipment provider from 1 to 5 stars:','5'));if(!Number.isInteger(rating)||rating<1||rating>5){toast('Rating must be between 1 and 5.');return}const comment=prompt('Write a short review:');if(!comment)return;try{await apiRequest('/reviews',{method:'POST',body:JSON.stringify(type==='rental'?{rentalId:id,rating,comment}:{orderId:id,rating,comment})});toast('Thank you for your review.')}catch(e){toast(e.message)}}
async function recordPayment(type,id){const method=prompt('Payment method: TELEBIRR, BANK_TRANSFER, or CASH_ON_DELIVERY','TELEBIRR');if(!method)return;const referenceCode=prompt('Enter payment reference if you have one (optional):','')||'';try{await apiRequest(`/payments/${type}/${id}`,{method:'POST',body:JSON.stringify({method:method.trim().toUpperCase(),referenceCode})});toast('Payment record created as PENDING. It is not marked paid until verified.');}catch(e){toast(e.message)}}
let contactSearchSequence = 0;
async function loadMessageContacts(query = '', selectedId = '') {
  const select = $('#messageRecipient');
  const status = $('#messageFormStatus');
  const requestNumber = ++contactSearchSequence;
  select.disabled = true;
  select.innerHTML = '<option value="">Searching accounts...</option>';
  status.textContent = '';
  try {
    let contacts = await apiRequest(`/messages/contacts?q=${encodeURIComponent(query.trim())}`);
    if (selectedId && !contacts.some(person => Number(person.id) === Number(selectedId)) && query.trim()) {
      contacts = await apiRequest('/messages/contacts?q=');
    }
    if (requestNumber !== contactSearchSequence) return;
    select.innerHTML = '<option value="">Choose a recipient</option>' + contacts.map(person => {
      const details = [person.accountType, person.location].filter(Boolean).join(' · ');
      return `<option value="${person.id}">${esc(person.name)}${details ? ` — ${esc(details)}` : ''}</option>`;
    }).join('');
    if (selectedId && contacts.some(person => Number(person.id) === Number(selectedId))) {
      select.value = String(selectedId);
    }
    if (!contacts.length) status.textContent = 'No other AgriLink accounts matched. Try a different name or town.';
  } catch (error) {
    if (requestNumber === contactSearchSequence) status.textContent = error.message;
  } finally {
    if (requestNumber === contactSearchSequence) select.disabled = false;
  }
}
async function openMessageComposer(recipientId = '', recipientName = '') {
  if (!state.user) {
    openAuth('login');
    toast('Sign in to send a message.');
    return;
  }
  $('#messageForm').reset();
  $('#messageFormStatus').textContent = '';
  $('#contactQuery').value = recipientName;
  openModal('messageModal');
  await loadMessageContacts(recipientName, recipientId);
  $('#messageBody').focus();
}
function sendMessage() { openMessageComposer(); }
async function logout(){try{if(state.token)await apiRequest('/auth/logout',{method:'POST'})}catch(error){console.warn('Could not end the server session.',error)}state.token=null;state.user=null;localStorage.removeItem('agrilink_server_token');updateHeader();closeModals();toast('You have logged out.')}
$('#authForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,fd=new FormData(f),isReg=state.authMode==='register';const payload={email:fd.get('email'),password:fd.get('password')};if(isReg)Object.assign(payload,{fullName:fd.get('fullName'),phone:fd.get('phone'),accountType:fd.get('accountType'),providerType:fd.get('providerType'),region:fd.get('region'),town:fd.get('town')});$('#authSubmit').disabled=true;$('#authMessage').textContent='Please waitâ€¦';try{const data=await apiRequest(isReg?'/auth/register':'/auth/login',{method:'POST',body:JSON.stringify(payload)});state.token=data.token;state.user=data.user;localStorage.setItem('agrilink_server_token',state.token);closeModals();updateHeader();toast(isReg?'Your AgriLink account is ready.':'Welcome back.');}catch(err){$('#authMessage').textContent=err.message}finally{$('#authSubmit').disabled=false}});
$('#switchAuth').onclick=()=>openAuth(state.authMode==='register'?'login':'register');
$('#quickSearch').onsubmit=e=>{e.preventDefault();const q=$('#globalSearch').value.trim();if($('#searchType').value==='equipment'){state.equipmentQuery=q;loadEquipment();location.hash='#equipment'}else{state.productQuery=q;$('#productSearch').value=q;loadProducts();location.hash='#marketplace'}};
$('#productSearchBtn').onclick=()=>{state.productQuery=$('#productSearch').value.trim();loadProducts()};$('#productLocationFilter').onchange=loadProducts;$('#productMaxPrice').onchange=loadProducts;$('#applyEquipmentFilters').onclick=loadEquipment;$('#productSearch').addEventListener('keydown',e=>{if(e.key==='Enter'){state.productQuery=e.target.value.trim();loadProducts()}});$('#refreshProducts').onclick=loadProducts;
$('#listingForm').addEventListener('submit',submitListing);
$('#rentalForm').addEventListener('submit',submitRentalToCart);
$('#searchContactsBtn').onclick=()=>loadMessageContacts($('#contactQuery').value);
$('#contactQuery').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();loadMessageContacts(event.currentTarget.value)}});
$('#messageForm').addEventListener('submit',async event=>{event.preventDefault();const button=$('#sendMessageSubmit');const status=$('#messageFormStatus');const recipientId=Number($('#messageRecipient').value);const body=$('#messageBody').value.trim();if(!recipientId||!body){status.textContent='Choose a recipient and write a message.';return}button.disabled=true;status.textContent='Sending message...';try{await apiRequest('/messages',{method:'POST',body:JSON.stringify({recipientId,body})});closeModals();toast('Message sent and saved.');openDashboard('messages')}catch(error){status.textContent=error.message}finally{button.disabled=false}});$('#checkoutCartBtn').onclick=checkoutCart;$('#logoutBtn').onclick=logout;$('#addProductBtn').onclick=()=>openListing('product');$('#addEquipmentBtn').onclick=()=>openListing('equipment');
$('#dashboardTabs').onclick=e=>{const b=e.target.closest('[data-tab]');if(!b)return;state.dashboardTab=b.dataset.tab;$$('#dashboardTabs button').forEach(x=>x.classList.toggle('active',x===b));renderDashboard()};
$('#mobileMenu').onclick=()=>$('#mainNav').classList.toggle('open');$$('[data-open-auth]').forEach(b=>b.onclick=()=>openAuth(b.dataset.openAuth));$$('[data-close-modal]').forEach(b=>b.onclick=closeModals);$$('.modal-backdrop').forEach(m=>m.addEventListener('click',e=>{if(e.target===m)closeModals()}));document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModals()});
async function startApp(){if(state.token){try{state.user=await apiRequest('/auth/me')}catch{state.token=null;localStorage.removeItem('agrilink_server_token')}}updateHeader();await loadCategories();await Promise.all([loadProducts(),loadEquipment()])}
$('#year').textContent=new Date().getFullYear();startApp();
