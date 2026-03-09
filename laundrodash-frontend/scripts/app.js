/**
 * LaundroDash Unified Application Logic
 * Supports Customer, Laundry Partner, and Delivery Partner Profiles
 * Integrated with Python FastAPI Backend
 */

const API_URL = "https://laundrodash-backend.onrender.com";

// Master Catalog
const CATALOG = {
    daily: [
        { id: 'd1', name: 'Shirt / T-Shirt', price: 20, icon: 'fa-shirt' },
        { id: 'd2', name: 'Trousers / Jeans', price: 30, icon: 'fa-socks' },
        { id: 'd3', name: 'Undergarments', price: 10, icon: 'fa-shirt' },
        { id: 'd4', name: 'Sweater / Hoodies', price: 40, icon: 'fa-vest' }
    ],
    premium: [
        { id: 'p1', name: 'Saree / Heavy Suit', price: 150, icon: 'fa-person-dress' },
        { id: 'p2', name: 'Lehenga', price: 250, icon: 'fa-crown' },
        { id: 'p3', name: 'Blazer / Tuxedo', price: 200, icon: 'fa-user-tie' }
    ]
};

const LOCALITY_MULTIPLIERS = {
    'Central': 1.0,
    'Suburban': 0.9,
    'Premium': 1.2
};

const app = {
    currentUser: null,
    role: null, // 'customer', 'laundry', 'delivery'
    isPartnerOnline: false,
    partnerRefreshInterval: null,

    // Customer Specifics
    cart: {},
    selectedPayment: 'UPI',

    // Master Views Directory
    views: [
        'role-select',
        'auth-customer', 'auth-laundry', 'auth-delivery',
        'home', 'cart', 'tracker',
        'partner-laundry', 'partner-delivery'
    ],

    init() {
        this.renderCatalog();

        // Check for existing session
        const savedSession = localStorage.getItem('ld_session');
        if (savedSession) {
            const session = JSON.parse(savedSession);
            this.currentUser = session.user;
            this.role = session.role;
            this.routeRoleDashboard();
        } else {
            this.navigate('role-select');
        }
    },

    navigate(viewId) {
        this.views.forEach(v => {
            const el = document.getElementById(`view-${v}`);
            if (el) {
                el.classList.add('hidden');
                el.classList.remove('element-reveal');
            }
        });

        const target = document.getElementById(`view-${viewId}`);
        if (target) {
            target.classList.remove('hidden');
            void target.offsetWidth;
            target.classList.add('element-reveal');
        }

        const header = document.getElementById('mainHeader');
        // Hide header on Auth/Entry screens
        if (viewId.includes('auth') || viewId === 'role-select') {
            header.classList.add('hidden');
        } else {
            header.classList.remove('hidden');
        }

        if (viewId === 'cart') this.renderCart();
        this.updateCartFloat();
        this.updateHeaderUI();
    },

    navigateAuth(roleIdentifier) {
        this.navigate(`auth-${roleIdentifier}`);
    },

    async handleAuth(e, role) {
        e.preventDefault();
        this.role = role;

        let payload = {
            role: role,
            lat: 51.5074 + (Math.random() - 0.5) * 0.01,
            lng: -0.1278 + (Math.random() - 0.5) * 0.01
        };

        if (role === 'customer') {
            payload.name = document.getElementById('authNameCustomer').value;
            payload.locality = document.getElementById('authLocalityCustomer').value;
            payload.address = document.getElementById('authAddressCustomer').value;
        } else if (role === 'laundry') {
            payload.name = document.getElementById('authNameLaundry').value;
            payload.lat = 51.5074; // Centered
            payload.lng = -0.1278;
        } else if (role === 'delivery') {
            payload.name = document.getElementById('authNameDelivery').value;
            payload.vehicle = document.getElementById('authVehicleDelivery').value;
            payload.lat = 51.5074;
            payload.lng = -0.1278;
        }

        try {
            const response = await fetch(`${API_URL}/users`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await response.json();

            this.currentUser = data;
            localStorage.setItem('ld_session', JSON.stringify({ user: this.currentUser, role: this.role }));
            this.routeRoleDashboard();

        } catch (err) {
            console.error("API Error during Auth", err);
            alert("Failed to connect to the backend API. Ensure python main.py is running!");
        }
    },

    logout() {
        if (this.partnerRefreshInterval) clearInterval(this.partnerRefreshInterval);
        this.currentUser = null;
        this.role = null;
        this.cart = {};
        this.isPartnerOnline = false;
        localStorage.removeItem('ld_session');
        this.navigate('role-select');
    },

    routeRoleDashboard() {
        if (this.role === 'customer') {
            this.navigate('home');
        } else if (this.role === 'laundry') {
            this.navigate('partner-laundry');
            this.initPartnerLogic();
        } else if (this.role === 'delivery') {
            this.navigate('partner-delivery');
            this.initPartnerLogic();
        }
    },

    updateHeaderUI() {
        if (!this.currentUser) return;

        let headerName = '';
        const toggleBtn = document.getElementById('partnerStatusToggle');

        if (this.role === 'customer') {
            headerName = `Hi, ${this.currentUser.name}`;
            toggleBtn.style.display = 'none';
            if (document.getElementById('cartFloatBtn')) document.getElementById('cartFloatBtn').style.display = 'flex';
        }
        else if (this.role === 'laundry') {
            headerName = `Facility: ${this.currentUser.facilityName || this.currentUser.name}`;
            toggleBtn.style.display = 'inline-flex';
            if (document.getElementById('cartFloatBtn')) document.getElementById('cartFloatBtn').style.display = 'none';
        }
        else if (this.role === 'delivery') {
            headerName = `Rider: ${this.currentUser.name}`;
            toggleBtn.style.display = 'inline-flex';
            if (document.getElementById('cartFloatBtn')) document.getElementById('cartFloatBtn').style.display = 'none';
        }

        document.getElementById('welcomeName').textContent = headerName;
    },

    /* =====================================================================
     * CUSTOMER LOGIC (Cart & Checkout)
     * ===================================================================== */

    renderCatalog() {
        this.renderGrid('dailyWearGrid', CATALOG.daily, false);
        this.renderGrid('premiumWearGrid', CATALOG.premium, true);
    },

    renderGrid(containerId, items, isPremium) {
        const container = document.getElementById(containerId);
        if (!container) return;

        let html = '';
        items.forEach(item => {
            const isCarted = this.cart[item.id] ? this.cart[item.id].qty : 0;
            html += `
        <div class="item-card ${isPremium ? 'premium' : ''}">
          <div class="item-icon"><i class="fa-solid ${item.icon}"></i></div>
          <div class="item-name">${item.name}</div>
          <div class="item-price">₹${item.price} <span style="font-size:0.8rem;color:#64748B;font-weight:400">/ pc</span></div>
          
          <div class="qty-controls">
            <button class="btn-icon" onclick="app.updateQuantity('${item.id}', -1, '${item.name}', ${item.price})"><i class="fa-solid fa-minus"></i></button>
            <span class="qty-value" id="qty-${item.id}">${isCarted}</span>
            <button class="btn-icon" onclick="app.updateQuantity('${item.id}', 1, '${item.name}', ${item.price})"><i class="fa-solid fa-plus"></i></button>
          </div>
        </div>
      `;
        });
        container.innerHTML = html;
    },

    updateQuantity(id, delta, name, price) {
        if (!this.cart[id]) {
            this.cart[id] = { id, name, price, qty: 0, fabric: 'Cotton', detergent: 'Standard' };
        }

        this.cart[id].qty += delta;
        if (this.cart[id].qty <= 0) delete this.cart[id];

        const qtyEl = document.getElementById(`qty-${id}`);
        if (qtyEl) qtyEl.textContent = this.cart[id] ? this.cart[id].qty : 0;

        this.updateCartFloat();
    },

    updateCartFloat() {
        const floatBtn = document.getElementById('cartFloatBtn');
        if (!floatBtn) return;

        let totalItems = Object.values(this.cart).reduce((sum, item) => sum + item.qty, 0);

        if (this.role === 'customer' && totalItems > 0 && !document.getElementById('view-home').classList.contains('hidden')) {
            floatBtn.style.display = 'flex';
            document.getElementById('cartCount').textContent = totalItems;
        } else {
            floatBtn.style.display = 'none';
        }
    },

    renderCart() {
        const container = document.getElementById('cartItemsContainer');
        const items = Object.values(this.cart);

        if (items.length === 0) {
            container.innerHTML = `<div class="text-center" style="padding:2rem;"><p>Your cart is empty.</p></div>`;
            this.updateTotals();
            return;
        }

        let html = '';
        items.forEach(item => {
            html += `
        <div class="cart-item">
          <div class="cart-item-header">
            <div>
              <h4 style="margin:0">${item.name}</h4>
              <small class="text-muted">₹${item.price} × ${item.qty} pcs = ₹${item.price * item.qty}</small>
            </div>
            <div style="font-weight:700; color:var(--primary-color);">₹${item.price * item.qty}</div>
          </div>
          
          <div class="cart-item-config">
            <div>
              <label style="font-size:0.85rem;font-weight:600;display:block;margin-bottom:0.25rem;">Fabric Type</label>
              <select class="form-control" style="padding:0.4rem;" onchange="app.updateItemConfig('${item.id}', 'fabric', this.value)">
                <option value="Cotton" ${item.fabric === 'Cotton' ? 'selected' : ''}>Cotton</option>
                <option value="Wool/Silk" ${item.fabric === 'Wool/Silk' ? 'selected' : ''}>Wool/Silk (+₹10/pc)</option>
                <option value="Delicate" ${item.fabric === 'Delicate' ? 'selected' : ''}>Delicate (+₹15/pc)</option>
                <option value="Mixed" ${item.fabric === 'Mixed' ? 'selected' : ''}>Mixed Fabrics</option>
              </select>
            </div>
            <div>
              <label style="font-size:0.85rem;font-weight:600;display:block;margin-bottom:0.25rem;">Detergent</label>
              <select class="form-control" style="padding:0.4rem;" onchange="app.updateItemConfig('${item.id}', 'detergent', this.value)">
                <option value="Standard" ${item.detergent === 'Standard' ? 'selected' : ''}>Standard Free</option>
                <option value="Hypoallergenic" ${item.detergent === 'Hypoallergenic' ? 'selected' : ''}>Hypoallergenic (+₹5/pc)</option>
                <option value="Liquid Premium" ${item.detergent === 'Liquid Premium' ? 'selected' : ''}>Liquid Premium (+₹8/pc)</option>
              </select>
            </div>
          </div>
        </div>
      `;
        });
        container.innerHTML = html;
        this.updateTotals();
    },

    updateItemConfig(id, key, value) {
        if (this.cart[id]) {
            this.cart[id][key] = value;
            this.updateTotals();
        }
    },

    selectPayment(element, type) {
        const siblings = element.parentElement.children;
        for (let i = 0; i < siblings.length; i++) siblings[i].classList.remove('active');
        element.classList.add('active');
        this.selectedPayment = type;
    },

    updateTotals() {
        let subtotal = 0;
        let itemsCount = 0;

        Object.values(this.cart).forEach(item => {
            let unitCost = item.price;
            if (item.fabric === 'Wool/Silk') unitCost += 10;
            if (item.fabric === 'Delicate') unitCost += 15;
            if (item.detergent === 'Hypoallergenic') unitCost += 5;
            if (item.detergent === 'Liquid Premium') unitCost += 8;

            subtotal += (unitCost * item.qty);
            itemsCount += item.qty;
        });

        const locality = this.currentUser ? this.currentUser.locality : 'Central';
        const multiplier = LOCALITY_MULTIPLIERS[locality] || 1.0;
        const finalTotal = subtotal * multiplier;
        const surcharge = finalTotal - subtotal;

        document.getElementById('summaryCount').textContent = itemsCount;
        document.getElementById('summarySubtotal').textContent = Math.round(subtotal);
        document.getElementById('summaryLocalityName').textContent = locality;

        const surchargeEl = document.getElementById('summarySurcharge');
        if (surcharge >= 0) {
            surchargeEl.textContent = `+ ₹${Math.round(surcharge)}`;
            surchargeEl.style.color = "white";
        } else {
            surchargeEl.textContent = `- ₹${Math.abs(Math.round(surcharge))}`;
            surchargeEl.style.color = "var(--accent-color)";
        }

        document.getElementById('summaryTotal').textContent = Math.round(finalTotal);
        this.finalPayable = Math.round(finalTotal);
    },

    async submitOrder(e) {
        e.preventDefault();
        const items = Object.values(this.cart);
        if (items.length === 0) return alert("Please add items to cart first!");

        const notes = document.getElementById('orderNotes').value;

        const payload = {
            customer_id: this.currentUser.id,
            items: items,
            total_cost: this.finalPayable,
            payment_method: this.selectedPayment,
            notes: notes,
            lat: this.currentUser.lat,
            lng: this.currentUser.lng
        };

        try {
            const response = await fetch(`${API_URL}/orders`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await response.json();

            document.getElementById('trackOrderId').textContent = data.id.replace('LD-', '');
            document.getElementById('trackPaymentBadge').innerHTML = `${this.selectedPayment} &bull; ₹${this.finalPayable}`;

            this.cart = {};
            this.renderCatalog();
            document.getElementById('orderNotes').value = '';

            this.navigate('tracker');

            // Auto-refresh tracker based on backend polling could be here
            // For demo we still just fake the UI progress visually or wait for real updates
        } catch (err) {
            console.error("API Error during Order Submission", err);
            alert("Failed to submit order.");
        }
    },

    /* =====================================================================
     * PARTNER LOGIC (Laundry 1km + Delivery 500m)
     * ===================================================================== */

    togglePartnerStatus() {
        this.isPartnerOnline = !this.isPartnerOnline;
        const dot = document.getElementById('statusDot');
        const text = document.getElementById('statusText');

        if (this.isPartnerOnline) {
            dot.className = 'status-dot online';
            text.textContent = 'Online';
            this.pollOrders();
            this.partnerRefreshInterval = setInterval(() => this.pollOrders(), 3000);
        } else {
            dot.className = 'status-dot offline';
            text.textContent = 'Offline';
            clearInterval(this.partnerRefreshInterval);

            const blankState = `
        <div class="text-center" style="padding: 2rem; color: #64748B;">
          <i class="fa-solid fa-bed" style="font-size: 2rem; margin-bottom: 1rem; opacity: 0.5"></i>
          <p>You are offline. Go online to receive orders.</p>
        </div>
      `;
            if (this.role === 'laundry') document.getElementById('laundryList').innerHTML = blankState;
            if (this.role === 'delivery') document.getElementById('deliveryList').innerHTML = blankState;
        }
    },

    initPartnerLogic() {
        this.isPartnerOnline = false;
        this.togglePartnerStatus();
    },

    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371e3;
        const φ1 = lat1 * Math.PI / 180;
        const φ2 = lat2 * Math.PI / 180;
        const Δφ = (lat2 - lat1) * Math.PI / 180;
        const Δλ = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    },

    async pollOrders() {
        try {
            // Refresh current user state from API (to get latest active_orders count)
            const userRes = await fetch(`${API_URL}/users/${this.currentUser.id}`);
            if (userRes.ok) {
                this.currentUser = await userRes.json();
                localStorage.setItem('ld_session', JSON.stringify({ user: this.currentUser, role: this.role }));
            }

            const res = await fetch(`${API_URL}/orders?partner_id=${this.currentUser.id}`);
            const availableOrders = await res.json();

            if (this.role === 'laundry') {
                document.getElementById('laundryActiveCount').textContent = this.currentUser.activeOrders || 0;

                // Frontend Haversine filter (1000m)
                const nearby = availableOrders.filter(order => {
                    order.distance = Math.round(this.calculateDistance(this.currentUser.lat, this.currentUser.lng, order.lat, order.lng));
                    return order.distance <= 1000;
                });

                this.renderOrdersList('laundryList', nearby, 'laundry');
            }

            else if (this.role === 'delivery') {
                const nearby = availableOrders.filter(order => {
                    order.distance = Math.round(this.calculateDistance(this.currentUser.lat, this.currentUser.lng, order.lat, order.lng));
                    return order.distance <= 500;
                });
                this.renderOrdersList('deliveryList', nearby, 'delivery');
            }
        } catch (err) {
            console.error("Polling Error", err);
        }
    },

    renderOrdersList(containerId, orders, roleContext) {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (orders.length === 0) {
            container.innerHTML = `
        <div class="text-center" style="padding: 2rem; color: #64748B;">
          <i class="fa-solid fa-spinner fa-spin" style="font-size: 2rem; margin-bottom: 1rem; opacity: 0.5"></i>
          <p>Scanning radius for available orders...</p>
        </div>
      `;
            return;
        }

        let html = '';
        orders.forEach(order => {
            const totalPieces = order.items.reduce((sum, item) => sum + item.qty, 0);

            html += `
        <div class="order-item" style="border-left-color: var(--accent-color)">
          <div class="order-details" style="flex:1;">
            <h4>${order.id} - ${order.customer.name}</h4>
            <div style="font-size: 0.9rem; color: #64748B; margin-bottom: 0.5rem">
              <i class="fa-solid fa-location-dot"></i> ${order.distance}m away &bull; ${order.customer.address}
            </div>
            <div class="badge" style="background:#E5F0FF; color:#0066FF;">
              ${totalPieces} Items &bull; ₹${order.totalCost}
            </div>
          </div>
          <div style="margin-left:1rem;">
            <button class="btn btn-accent" onclick="app.acceptPartnerOrder('${order.id}', '${roleContext}')">
              Accept <i class="fa-solid fa-check"></i>
            </button>
          </div>
        </div>
      `;
        });
        container.innerHTML = html;
    },

    async acceptPartnerOrder(orderId, roleContext) {
        let newStatus = '';
        if (roleContext === 'laundry') newStatus = 'pending_pickup';
        if (roleContext === 'delivery') newStatus = 'in_transit';

        try {
            await fetch(`${API_URL}/orders/${orderId}/status`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: newStatus, partner_id: this.currentUser.id })
            });

            this.pollOrders();
            if (roleContext === 'laundry') alert(`Laundry Order Accepted! Wait for a rider to bring the clothes.`);
            if (roleContext === 'delivery') alert(`Delivery Accepted! Navigate to the customer.`);

        } catch (err) {
            console.error("Accept Order Error", err);
        }
    }

};

document.addEventListener('DOMContentLoaded', () => {
    app.init();
});
