/*
 * Browser-only AgriLink data layer.
 * All records stay in this browser's IndexedDB; there is no server or shared account database.
 */
(() => {
  'use strict';

  const DB_NAME = 'agrilink-browser-demo';
  const STORE_NAME = 'app';
  const DATA_KEY = 'state';
  const productCategories = [
    ['Grains', 'Cereals and grains'], ['Vegetables', 'Fresh vegetables'],
    ['Fruits', 'Fresh fruits'], ['Pulses', 'Beans, peas and lentils'],
    ['Oilseeds', 'Oil crops and seeds'], ['Coffee & Spices', 'Coffee and spices'],
    ['Dairy & Eggs', 'Milk, dairy and eggs'], ['Other', 'Other farm products']
  ];
  const equipmentCategories = [
    ['Tractors', 'Farm tractors'], ['Harvesters', 'Harvesting machines'],
    ['Water Pumps', 'Water pumps and irrigation'], ['Planters', 'Seed planters'],
    ['Sprayers', 'Agricultural sprayers'], ['Threshers', 'Threshing machines'],
    ['Trailers', 'Farm trailers'], ['Other', 'Other farm equipment']
  ];
  let dbPromise;
  let queue = Promise.resolve();

  const categories = (rows) => rows.map(([name, description], i) => ({id: i + 1, name, description}));
  const productCats = categories(productCategories);
  const equipmentCats = categories(equipmentCategories);
  const nowIso = () => new Date().toISOString();
  const safeCopy = (value) => value == null ? value : JSON.parse(JSON.stringify(value));

  function openDb() {
    if (!window.indexedDB) return Promise.reject(new Error('This browser does not support local data storage. Try a recent version of Chrome, Edge, Firefox, or Safari.'));
    if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('Could not open AgriLink local storage. Check that browser storage is enabled.'));
      request.onblocked = () => reject(new Error('AgriLink local storage is busy in another tab. Close the other tab and reload.'));
    });
    return dbPromise;
  }

  function readState(db) {
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(DATA_KEY);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(new Error('Could not read AgriLink data from this browser.'));
    });
  }

  function writeState(db, data) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(data, DATA_KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(new Error('Could not save AgriLink data. Your browser may be low on storage.'));
      tx.onabort = () => reject(new Error('Saving AgriLink data was cancelled by the browser.'));
    });
  }

  async function passwordDigest(value) {
    const bytes = new TextEncoder().encode(String(value));
    if (window.crypto?.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, '0')).join('');
    }
    // This fallback is only for local demos on browsers without Web Crypto.
    let hash = 2166136261;
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619);
    return `demo-${(hash >>> 0).toString(16)}`;
  }

  function seedProduct(id, name, categoryId, price, quantity, unit, location, farmerName, farmerLocation, image, description) {
    return {id, farmerId: 1, farmerName, farmerLocation, farmerPhone: '0911000001', sellerNationalIdLast4: '4821',
      name, categoryId, category: productCats[categoryId - 1].name, description, price, quantity, unit, location, images: [image], status: 'AVAILABLE'};
  }

  function seedEquipment(id, name, categoryId, rentalPrice, priceUnit, location, image, description) {
    return {id, ownerId: 1, ownerName: 'Abebe Mekonnen', ownerPhone: '0911000001', sellerNationalIdLast4: '4821',
      categoryId, category: equipmentCats[categoryId - 1].name, name, description, rentalPrice, priceUnit, condition: 'GOOD', location, images: [image], status: 'AVAILABLE'};
  }

  async function makeSeed() {
    return {
      version: 3,
      next: {user: 3, product: 6, equipment: 4, cart: 1, order: 1, rental: 1, message: 1, notification: 1, review: 1, payment: 1},
      users: [
        {id: 1, fullName: 'Abebe Mekonnen', email: 'farmer@agrilink.demo', passwordHash: await passwordDigest('agrilink123'),
          phone: '0911000001', accountType: 'FARMER', providerType: 'INDIVIDUAL', region: 'Amhara', town: 'Bahir Dar'},
        {id: 2, fullName: 'Sara Bekele', email: 'customer@agrilink.demo', passwordHash: await passwordDigest('agrilink123'),
          phone: '0911000002', accountType: 'CUSTOMER', providerType: 'INDIVIDUAL', region: 'Amhara', town: 'Debre Berhan'}
      ],
      products: [
        seedProduct(1, 'Red teff', 1, 7800, 24, 'QUINTAL', 'Bahir Dar', 'Abebe Mekonnen', 'Bahir Dar', 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=900&q=80', 'Carefully cleaned red teff from this season’s harvest.'),
        seedProduct(2, 'Fresh tomatoes', 2, 95, 180, 'KG', 'Debre Berhan', 'Abebe Mekonnen', 'Bahir Dar', 'https://images.unsplash.com/photo-1560493676-04071c5f467b?auto=format&fit=crop&w=900&q=80', 'Ripe tomatoes picked fresh and ready for collection.'),
        seedProduct(3, 'Arabica coffee beans', 6, 680, 90, 'KG', 'Jimma', 'Abebe Mekonnen', 'Bahir Dar', 'https://images.unsplash.com/photo-1595841696677-6489ff3f8cd1?auto=format&fit=crop&w=900&q=80', 'Aromatic Arabica coffee beans from Ethiopian farms.'),
        seedProduct(4, 'Yellow maize', 1, 5400, 40, 'QUINTAL', 'Hawassa', 'Abebe Mekonnen', 'Bahir Dar', 'https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&w=900&q=80', 'Dry, sorted maize available in bulk.'),
        seedProduct(5, 'Red onions', 2, 72, 250, 'KG', 'Bahir Dar', 'Abebe Mekonnen', 'Bahir Dar', 'https://images.unsplash.com/photo-1501436513145-30f24e19fcc4?auto=format&fit=crop&w=900&q=80', 'Firm red onions available by the kilogram.')
      ],
      equipment: [
        seedEquipment(1, 'Massey Ferguson tractor', 1, 4500, 'DAILY', 'Bahir Dar', 'https://images.unsplash.com/photo-1530267981375-f0de937f5f13?auto=format&fit=crop&w=900&q=80', 'Reliable tractor suitable for ploughing and general farm work.'),
        seedEquipment(2, 'Portable water pump', 3, 550, 'DAILY', 'Debre Berhan', 'https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&w=900&q=80', 'Portable irrigation pump with hoses included.'),
        seedEquipment(3, 'Small grain thresher', 6, 1200, 'DAILY', 'Hawassa', 'https://images.unsplash.com/photo-1589923188900-85dae523342b?auto=format&fit=crop&w=900&q=80', 'Well-maintained thresher for small and medium farms.')
      ],
      carts: [], orders: [], rentals: [], messages: [], notifications: [], reviews: [], payments: []
    };
  }

  async function withState(action) {
    const operation = queue.then(async () => {
      const db = await openDb();
      let data = await readState(db);
      if (!data) {
        data = await makeSeed();
        await writeState(db, data);
      } else {
        let migrated = false;
        if (data.version < 2) {
          for (const product of data.products || []) {
            product.farmerPhone ||= getUser(data, product.farmerId)?.phone || '';
            if (!product.sellerNationalIdLast4 && product.farmerId === 1) product.sellerNationalIdLast4 = '4821';
          }
          for (const equipment of data.equipment || []) {
            equipment.ownerPhone ||= getUser(data, equipment.ownerId)?.phone || '';
            if (!equipment.sellerNationalIdLast4 && equipment.ownerId === 1) equipment.sellerNationalIdLast4 = '4821';
          }
          data.version = 2;
          migrated = true;
        }
        if (data.version < 3) {
          for (const notification of data.notifications || []) notification.read = false;
          data.version = 3;
          migrated = true;
        }
        if (migrated) await writeState(db, data);
      }
      const result = await action(data);
      if (result.changed) {
        await writeState(db, data);
        window.dispatchEvent(new Event('agrilink:updated'));
      }
      return safeCopy(result.value);
    });
    queue = operation.catch(() => undefined);
    return operation;
  }

  function currentUser(data) {
    let saved;
    try { saved = JSON.parse(localStorage.getItem('agrilink_local_user') || 'null'); } catch { saved = null; }
    return saved ? data.users.find((user) => user.id === Number(saved.id)) || null : null;
  }

  function publicUser(user) {
    if (!user) return null;
    return {id: user.id, fullName: user.fullName, email: user.email, phone: user.phone,
      accountType: user.accountType, providerType: user.providerType,
      location: [user.town, user.region].filter(Boolean).join(', '), town: user.town, region: user.region};
  }

  function requireUser(user) {
    if (!user) throw new Error('Please sign in to continue.');
    return user;
  }

  function requireFarmer(user) {
    requireUser(user);
    if (user.accountType !== 'FARMER') throw new Error('Only farmer accounts can publish products and equipment.');
    return user;
  }

  function notify(data, userId, title, body) {
    if (!userId) return;
    data.notifications.unshift({id: data.next.notification++, userId, title, body, read: false, createdAt: nowIso()});
  }

  function getProduct(data, id) { return data.products.find((item) => item.id === Number(id)); }
  function getEquipment(data, id) { return data.equipment.find((item) => item.id === Number(id)); }
  function getUser(data, id) { return data.users.find((item) => item.id === Number(id)); }
  function nationalIdLastFour(value) {
    const normalized = String(value || '').replace(/[^a-z\d]/gi, '');
    if (normalized.length < 4) throw new Error('Enter at least four characters for the seller National ID.');
    return normalized.slice(-4);
  }
  function productCart(data, user) {
    const lines = data.carts.filter((line) => line.userId === user.id).map((line) => {
      const product = getProduct(data, line.productId);
      if (!product) return null;
      return {id: line.id, productId: product.id, productName: product.name, farmerName: product.farmerName,
        farmerId: product.farmerId, imageUrl: product.images?.[0], price: product.price, unit: product.unit,
        quantity: line.quantity, subtotal: Number((line.quantity * product.price).toFixed(2))};
    }).filter(Boolean);
    return {items: lines, total: Number(lines.reduce((sum, item) => sum + item.subtotal, 0).toFixed(2))};
  }

  function calcRental(equipment, startText, endText) {
    const start = new Date(startText);
    const end = new Date(endText);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) throw new Error('Choose a valid rental start and end.');
    if (equipment.priceUnit === 'HOURLY') {
      const hours = Math.max(1, Math.floor((end - start) / 3600000));
      if (end <= start) throw new Error('Invalid rental period.');
      return Number((equipment.rentalPrice * hours).toFixed(2));
    }
    const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    const days = Math.max(1, Math.floor((endDay - startDay) / 86400000) + 1);
    if (endDay < startDay) throw new Error('Invalid rental period.');
    const periods = equipment.priceUnit === 'WEEKLY' ? Math.max(1, Math.ceil(days / 7)) : days;
    return Number((equipment.rentalPrice * periods).toFixed(2));
  }

  function rentalOverlaps(data, equipmentId, startText, endText) {
    const start = new Date(startText).getTime();
    const end = new Date(endText).getTime();
    return data.rentals.some((rental) => rental.equipmentId === Number(equipmentId) &&
      !['REJECTED', 'CANCELLED'].includes(rental.status) && start < new Date(rental.endAt).getTime() && new Date(rental.startAt).getTime() < end);
  }

  function makeOrder(data, user, product, quantity, details) {
    if (!product || product.status === 'REMOVED') throw new Error('This product is no longer available.');
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Enter a valid quantity.');
    if (quantity > Number(product.quantity)) throw new Error(`Only ${product.quantity} ${product.unit.toLowerCase()} available for ${product.name}.`);
    product.quantity = Number((product.quantity - quantity).toFixed(2));
    if (product.quantity <= 0) product.status = 'SOLD_OUT';
    const order = {id: data.next.order++, customerId: user.id, customerName: user.fullName,
      farmerId: product.farmerId, farmerName: product.farmerName, productId: product.id,
      productName: product.name, quantity, unit: product.unit, total: Number((quantity * product.price).toFixed(2)),
      deliveryAddress: details.deliveryAddress, notes: details.notes || '', buyerIdentityProvided: Boolean(details.nationalId),
      status: 'PENDING', createdAt: nowIso()};
    data.orders.unshift(order);
    notify(data, product.farmerId, 'New product order', `${user.fullName} placed an order for ${product.name}.`);
    notify(data, user.id, 'Order placed', `Your order for ${product.name} was sent to ${product.farmerName}.`);
    return order;
  }

  function makeRental(data, user, equipment, details) {
    if (!equipment || equipment.status === 'REMOVED') throw new Error('This equipment is no longer available.');
    if (equipment.ownerId === user.id) throw new Error('You cannot rent your own equipment.');
    const estimatedCost = calcRental(equipment, details.startAt, details.endAt);
    const startDate = new Date(details.startAt).toISOString().slice(0, 10);
    const endDate = new Date(details.endAt).toISOString().slice(0, 10);
    if (equipment.availableFrom && startDate < equipment.availableFrom) throw new Error('The equipment is not available that early.');
    if (equipment.availableTo && endDate > equipment.availableTo) throw new Error('The equipment is not available that late.');
    if (rentalOverlaps(data, equipment.id, details.startAt, details.endAt)) throw new Error('This equipment already has a request for part of that period.');
    const rental = {id: data.next.rental++, equipmentId: equipment.id, equipmentName: equipment.name,
      renterId: user.id, renterName: user.fullName, ownerId: equipment.ownerId, ownerName: equipment.ownerName,
      startAt: details.startAt, endAt: details.endAt, estimatedCost, notes: details.notes || '',
      status: 'PENDING', createdAt: nowIso()};
    data.rentals.unshift(rental);
    notify(data, equipment.ownerId, 'New rental request', `${user.fullName} requested ${equipment.name}.`);
    notify(data, user.id, 'Rental request sent', `Your request for ${equipment.name} was sent to ${equipment.ownerName}.`);
    return rental;
  }

  function filteredListings(rows, params, type) {
    const q = (params.get('q') || '').trim().toLowerCase();
    const categoryId = params.get('categoryId');
    const location = (params.get('location') || '').trim().toLowerCase();
    const maxPrice = Number(params.get('maxPrice'));
    return rows.filter((item) => item.status !== 'REMOVED' &&
      (type !== 'product' || item.quantity > 0) &&
      (!q || `${item.name} ${item.description} ${item.category} ${item.location} ${item.farmerName || item.ownerName}`.toLowerCase().includes(q)) &&
      (!categoryId || Number(item.categoryId) === Number(categoryId)) &&
      (!location || String(item.location).toLowerCase().includes(location)) &&
      (!params.has('maxPrice') || !Number.isFinite(maxPrice) || (type === 'product' ? item.price : item.rentalPrice) <= maxPrice));
  }

  function updateOrderStatus(data, user, id, status) {
    const order = data.orders.find((item) => item.id === Number(id));
    if (!order) throw new Error('Order not found.');
    if (order.farmerId !== user.id) throw new Error('Only this listing’s farmer can update the order.');
    const allowed = ['ACCEPTED', 'PROCESSING', 'READY', 'COMPLETED', 'REJECTED'];
    if (!allowed.includes(status)) throw new Error('Invalid order status.');
    if (order.status === 'REJECTED' && status !== 'REJECTED') throw new Error('A rejected order cannot be reopened.');
    if (status === 'REJECTED' && order.status !== 'REJECTED') {
      const product = getProduct(data, order.productId);
      if (product) { product.quantity = Number((product.quantity + order.quantity).toFixed(2)); if (product.quantity > 0) product.status = 'AVAILABLE'; }
    }
    order.status = status;
    notify(data, order.customerId, 'Order updated', `Your ${order.productName} order is now ${status.toLowerCase()}.`);
    return order;
  }

  function updateRentalStatus(data, user, id, status) {
    const rental = data.rentals.find((item) => item.id === Number(id));
    if (!rental) throw new Error('Rental request not found.');
    const owner = rental.ownerId === user.id;
    const renter = rental.renterId === user.id;
    if (!owner && !renter) throw new Error('You cannot update this rental request.');
    const allowed = owner ? ['APPROVED', 'REJECTED', 'ACTIVE', 'RETURNED', 'COMPLETED'] : ['CANCELLED'];
    if (!allowed.includes(status)) throw new Error('Invalid rental status.');
    if (status === 'APPROVED' && rentalOverlaps(data, rental.equipmentId, rental.startAt, rental.endAt)) {
      const conflicts = data.rentals.some((other) => other.id !== rental.id && other.equipmentId === rental.equipmentId &&
        !['REJECTED', 'CANCELLED'].includes(other.status) && new Date(rental.startAt) < new Date(other.endAt) && new Date(other.startAt) < new Date(rental.endAt));
      if (conflicts) throw new Error('Another rental request now overlaps this period.');
    }
    rental.status = status;
    notify(data, owner ? rental.renterId : rental.ownerId, 'Rental updated', `The ${rental.equipmentName} request is now ${status.toLowerCase()}.`);
    return rental;
  }

  async function dispatch(data, path, method, body) {
    const url = new URL(path, window.location.href);
    const pathname = url.pathname.replace(/\/$/, '') || '/';
    const user = currentUser(data);
    const segments = pathname.split('/').filter(Boolean);
    const id = Number(segments[segments.length - 1]);

    if (pathname === '/product-categories' && method === 'GET') return {value: productCats};
    if (pathname === '/equipment-categories' && method === 'GET') return {value: equipmentCats};

    if (pathname === '/auth/register' && method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!email || data.users.some((item) => item.email.toLowerCase() === email)) throw new Error('An account with that email already exists.');
      if (String(body.password || '').length < 8) throw new Error('Use a password with at least 8 characters.');
      const record = {id: data.next.user++, fullName: String(body.fullName || '').trim(), email,
        passwordHash: await passwordDigest(body.password), phone: String(body.phone || '').trim(),
        accountType: body.accountType === 'FARMER' ? 'FARMER' : 'CUSTOMER', providerType: body.providerType || 'INDIVIDUAL',
        region: String(body.region || '').trim(), town: String(body.town || '').trim()};
      data.users.push(record);
      return {value: {token: `local-${record.id}`, user: publicUser(record)}, changed: true};
    }
    if (pathname === '/auth/login' && method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      const record = data.users.find((item) => item.email.toLowerCase() === email);
      if (!record || record.passwordHash !== await passwordDigest(body.password || '')) throw new Error('Email or password is incorrect.');
      return {value: {token: `local-${record.id}`, user: publicUser(record)}};
    }
    if (pathname === '/auth/me' && method === 'GET') return {value: publicUser(requireUser(user))};

    if (pathname === '/products' && method === 'GET') return {value: filteredListings(data.products, url.searchParams, 'product')};
    if (pathname === '/equipment' && method === 'GET') return {value: filteredListings(data.equipment, url.searchParams, 'equipment')};
    if (pathname === '/rentals/quote' && method === 'GET') {
      const equipment = getEquipment(data, url.searchParams.get('equipmentId'));
      if (!equipment) throw new Error('Equipment listing not found.');
      return {value: {estimatedCost: calcRental(equipment, url.searchParams.get('startAt'), url.searchParams.get('endAt'))}};
    }

    if (pathname === '/cart' && method === 'GET') return {value: productCart(data, requireUser(user))};
    if (pathname === '/cart/items' && method === 'POST') {
      requireUser(user);
      const product = getProduct(data, body.productId);
      if (!product || product.status === 'REMOVED' || product.quantity <= 0) throw new Error('This product is no longer available.');
      if (product.farmerId === user.id) throw new Error('You cannot add your own listing to your cart.');
      const quantity = Number(body.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Enter a valid quantity.');
      const existing = data.carts.find((line) => line.userId === user.id && line.productId === product.id);
      const nextQuantity = (existing?.quantity || 0) + quantity;
      if (nextQuantity > product.quantity) throw new Error(`Only ${product.quantity} ${product.unit.toLowerCase()} available.`);
      if (existing) existing.quantity = nextQuantity;
      else data.carts.push({id: data.next.cart++, userId: user.id, productId: product.id, quantity});
      return {value: productCart(data, user), changed: true};
    }
    if (pathname.startsWith('/cart/items/') && method === 'PATCH') {
      requireUser(user);
      const line = data.carts.find((item) => item.id === id && item.userId === user.id);
      if (!line) throw new Error('Cart item not found.');
      const quantity = Number(body.quantity);
      const product = getProduct(data, line.productId);
      if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Quantity must be greater than zero.');
      if (quantity > product.quantity) throw new Error(`Only ${product.quantity} ${product.unit.toLowerCase()} available.`);
      line.quantity = quantity;
      return {value: productCart(data, user), changed: true};
    }
    if (pathname.startsWith('/cart/items/') && method === 'DELETE') {
      requireUser(user);
      const before = data.carts.length;
      data.carts = data.carts.filter((item) => !(item.id === id && item.userId === user.id));
      return {value: null, changed: data.carts.length !== before};
    }
    if (pathname === '/cart/checkout' && method === 'POST') {
      requireUser(user);
      const lines = data.carts.filter((item) => item.userId === user.id);
      if (!lines.length) return {value: []};
      for (const line of lines) {
        const product = getProduct(data, line.productId);
        if (!product || line.quantity > product.quantity) throw new Error(`${product?.name || 'A product'} no longer has enough stock.`);
      }
      const grouped = new Map();
      for (const line of lines) {
        const product = getProduct(data, line.productId);
        const group = grouped.get(product.farmerId) || [];
        group.push({product, quantity: line.quantity});
        grouped.set(product.farmerId, group);
      }
      const orders = [];
      for (const items of grouped.values()) {
        const farmer = items[0].product;
        const order = {id: data.next.order++, customerId: user.id, customerName: user.fullName,
          farmerId: farmer.farmerId, farmerName: farmer.farmerName, productId: null,
          productName: `${items.length} product item${items.length === 1 ? '' : 's'}`,
          total: 0, deliveryAddress: body.deliveryAddress, notes: body.notes || '',
          buyerIdentityProvided: Boolean(body.nationalId), status: 'PENDING', createdAt: nowIso()};
        order.items = items.map(({product, quantity}) => {
          product.quantity = Number((product.quantity - quantity).toFixed(2));
          if (product.quantity <= 0) product.status = 'SOLD_OUT';
          return {productId: product.id, productName: product.name, quantity, unit: product.unit, price: product.price};
        });
        order.total = Number(order.items.reduce((sum, item) => sum + item.quantity * item.price, 0).toFixed(2));
        data.orders.unshift(order);
        notify(data, farmer.farmerId, 'New product order', `${user.fullName} placed an order for ${order.productName}.`);
        notify(data, user.id, 'Order placed', `Your order for ${order.productName} was sent to ${farmer.farmerName}.`);
        orders.push(order);
      }
      data.carts = data.carts.filter((item) => item.userId !== user.id);
      return {value: orders, changed: true};
    }

    if (pathname === '/orders' && method === 'POST') {
      requireUser(user);
      const order = makeOrder(data, user, getProduct(data, body.productId), Number(body.quantity), body);
      return {value: order, changed: true};
    }
    if (pathname === '/orders/mine' && method === 'GET') return {value: data.orders.filter((item) => item.customerId === requireUser(user).id)};
    if (pathname === '/orders/sales' && method === 'GET') return {value: data.orders.filter((item) => item.farmerId === requireUser(user).id)};
    if (segments[0] === 'orders' && segments[2] === 'status' && method === 'PATCH') {
      const updated = updateOrderStatus(data, requireUser(user), segments[1], body.status);
      return {value: updated, changed: true};
    }

    if (pathname === '/my/products' && method === 'GET') return {value: data.products.filter((item) => item.farmerId === requireUser(user).id)};
    if (pathname === '/my/equipment' && method === 'GET') return {value: data.equipment.filter((item) => item.ownerId === requireUser(user).id)};
    if ((pathname === '/products' || pathname === '/equipment') && method === 'POST') {
      const owner = requireFarmer(user);
      const product = pathname === '/products';
      const categorySet = product ? productCats : equipmentCats;
      const category = categorySet.find((item) => item.id === Number(body.categoryId));
      if (!category) throw new Error('Choose a valid category.');
      const record = product ? {
        id: data.next.product++, farmerId: owner.id, farmerName: owner.fullName, farmerLocation: [owner.town, owner.region].filter(Boolean).join(', '),
        farmerPhone: owner.phone, sellerNationalIdLast4: nationalIdLastFour(body.nationalId),
        name: String(body.name || '').trim(), description: body.description || '', categoryId: category.id, category: category.name,
        price: Number(body.price), quantity: Number(body.quantity), unit: body.unit || 'KG', location: body.location || '',
        images: body.imageUrls || [], status: 'AVAILABLE'
      } : {
        id: data.next.equipment++, ownerId: owner.id, ownerName: owner.fullName, ownerPhone: owner.phone,
        sellerNationalIdLast4: nationalIdLastFour(body.nationalId), name: String(body.name || '').trim(), description: body.description || '',
        categoryId: category.id, category: category.name, rentalPrice: Number(body.rentalPrice), priceUnit: body.priceUnit || 'DAILY',
        condition: body.condition || 'GOOD', location: body.location || '', availableFrom: body.availableFrom, availableTo: body.availableTo,
        instructions: body.instructions || '', images: body.imageUrls || [], status: 'AVAILABLE'
      };
      if (!record.name || !(product ? record.price > 0 && record.quantity > 0 : record.rentalPrice > 0)) throw new Error('Complete the required listing details.');
      (product ? data.products : data.equipment).unshift(record);
      return {value: record, changed: true};
    }
    if ((segments[0] === 'products' || segments[0] === 'equipment') && segments.length === 2 && ['PUT', 'DELETE'].includes(method)) {
      const owner = requireFarmer(user);
      const product = segments[0] === 'products';
      const item = product ? getProduct(data, segments[1]) : getEquipment(data, segments[1]);
      if (!item || (product ? item.farmerId : item.ownerId) !== owner.id) throw new Error('Listing not found or does not belong to your account.');
      if (method === 'DELETE') item.status = 'REMOVED';
      else {
        const category = (product ? productCats : equipmentCats).find((row) => row.id === Number(body.categoryId));
        if (!category) throw new Error('Choose a valid category.');
        const {nationalId, ...listingBody} = body;
        Object.assign(item, listingBody, {categoryId: category.id, category: category.name, images: body.imageUrls || item.images,
          sellerNationalIdLast4: nationalId ? nationalIdLastFour(nationalId) : item.sellerNationalIdLast4});
        if (product) { item.price = Number(body.price); item.quantity = Number(body.quantity); }
        else item.rentalPrice = Number(body.rentalPrice);
      }
      return {value: item, changed: true};
    }

    if (pathname === '/rentals' && method === 'POST') {
      const rental = makeRental(data, requireUser(user), getEquipment(data, body.equipmentId), body);
      return {value: rental, changed: true};
    }
    if (pathname === '/rentals/mine' && method === 'GET') return {value: data.rentals.filter((item) => item.renterId === requireUser(user).id)};
    if (pathname === '/rentals/received' && method === 'GET') return {value: data.rentals.filter((item) => item.ownerId === requireUser(user).id)};
    if (segments[0] === 'rentals' && segments[2] === 'status' && method === 'PATCH') {
      const updated = updateRentalStatus(data, requireUser(user), segments[1], body.status);
      return {value: updated, changed: true};
    }

    if (pathname === '/messages/contacts' && method === 'GET') {
      const me = requireUser(user);
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      return {value: data.users.filter((item) => item.id !== me.id && (!q || `${item.fullName} ${item.email} ${item.phone} ${item.town} ${item.region}`.toLowerCase().includes(q)))
        .map((item) => ({id: item.id, name: item.fullName, email: item.email, accountType: item.accountType, location: [item.town, item.region].filter(Boolean).join(', ')}))};
    }
    if (pathname === '/messages' && method === 'GET') {
      const me = requireUser(user);
      return {value: data.messages.filter((item) => item.senderId === me.id || item.recipientId === me.id)};
    }
    if (pathname === '/messages' && method === 'POST') {
      const me = requireUser(user);
      const recipient = getUser(data, body.recipientId);
      if (!recipient) throw new Error('Choose a contact that exists in this browser.');
      if (!String(body.body || '').trim()) throw new Error('Write a message before sending.');
      const message = {id: data.next.message++, senderId: me.id, senderName: me.fullName,
        recipientId: recipient.id, recipientName: recipient.fullName, body: String(body.body).trim(), createdAt: nowIso()};
      data.messages.unshift(message);
      notify(data, recipient.id, 'New message', `${me.fullName} sent you a message.`);
      return {value: message, changed: true};
    }
    if (pathname === '/notifications/read' && method === 'PATCH') {
      const me = requireUser(user);
      let changed = false;
      for (const notification of data.notifications) {
        if (notification.userId === me.id && !notification.read) { notification.read = true; changed = true; }
      }
      return {value: null, changed};
    }
    if (pathname === '/notifications' && method === 'GET') return {value: data.notifications.filter((item) => item.userId === requireUser(user).id)};

    if (pathname === '/reviews' && method === 'POST') {
      const me = requireUser(user);
      const order = body.orderId ? data.orders.find((item) => item.id === Number(body.orderId) && item.customerId === me.id && item.status === 'COMPLETED') : null;
      const rental = body.rentalId ? data.rentals.find((item) => item.id === Number(body.rentalId) && item.renterId === me.id && item.status === 'COMPLETED') : null;
      if (!order && !rental) throw new Error('Reviews are available after an order or rental is completed.');
      const rating = Number(body.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('Rating must be between 1 and 5.');
      if (data.reviews.some((review) => review.userId === me.id && (review.orderId || null) === (order?.id || null) && (review.rentalId || null) === (rental?.id || null))) throw new Error('You have already reviewed this activity.');
      const review = {id: data.next.review++, userId: me.id, reviewerName: me.fullName,
        orderId: order?.id || null, rentalId: rental?.id || null, rating, comment: String(body.comment || '').trim(), createdAt: nowIso()};
      data.reviews.unshift(review);
      return {value: review, changed: true};
    }
    if (pathname === '/payments' && method === 'GET') return {value: data.payments.filter((item) => item.userId === requireUser(user).id)};
    if (segments[0] === 'payments' && segments.length === 3 && method === 'POST') {
      const me = requireUser(user);
      const type = segments[1];
      const itemId = Number(segments[2]);
      const order = type === 'order' ? data.orders.find((item) => item.id === itemId && item.customerId === me.id) : null;
      const rental = type === 'rental' ? data.rentals.find((item) => item.id === itemId && item.renterId === me.id) : null;
      if (!order && !rental) throw new Error('Payment activity not found.');
      const methodName = String(body.method || '').trim().toUpperCase();
      if (!['TELEBIRR', 'BANK_TRANSFER', 'CASH_ON_DELIVERY'].includes(methodName)) throw new Error('Choose TELEBIRR, BANK_TRANSFER, or CASH_ON_DELIVERY.');
      const payment = {id: data.next.payment++, userId: me.id, orderId: order?.id || null, rentalId: rental?.id || null,
        amount: order?.total ?? rental?.estimatedCost, method: methodName, referenceCode: String(body.referenceCode || '').trim(),
        status: 'PENDING', createdAt: nowIso()};
      data.payments.unshift(payment);
      return {value: payment, changed: true};
    }

    throw new Error(`This local demo does not recognize ${method} ${pathname}.`);
  }

  async function request(path, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    let body = options.body || {};
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    return withState((data) => dispatch(data, path, method, body));
  }

  window.AgriLinkStore = {request};
})();
