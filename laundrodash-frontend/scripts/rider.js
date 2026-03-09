/**
 * LaundroDash Rider Application Logic
 */

const riderApp = {
    isOnline: false,
    // Mock Rider Location (Central London, near the customer mocker)
    location: {
        lat: 51.5074,
        lng: -0.1278
    },
    refreshInterval: null,

    init() {
        this.updateUI();
    },

    updateUI() {
        const dot = document.getElementById('statusDot');
        const text = document.getElementById('statusText');

        if (this.isOnline) {
            dot.className = 'status-dot online';
            text.textContent = 'Online & Searching';
            document.getElementById('locationFeedback').innerHTML = `<i class="fa-solid fa-location-crosshairs btn-accent" style="padding: 10px; border-radius: 50%; color: white"></i><br/>Active at [Lat: ${this.location.lat}, Lng: ${this.location.lng}]`;

            this.fetchOrders();
            // Poll every 3 seconds for new orders
            this.refreshInterval = setInterval(() => this.fetchOrders(), 3000);
        } else {
            dot.className = 'status-dot offline';
            text.textContent = 'Offline';
            document.getElementById('locationFeedback').innerHTML = `Offline`;

            clearInterval(this.refreshInterval);
            document.getElementById('pickupList').innerHTML = `
        <div class="text-center" style="padding: 2rem; color: #64748B;">
          <i class="fa-solid fa-bed" style="font-size: 2rem; margin-bottom: 1rem; opacity: 0.5"></i>
          <p>You are offline. Go online to receive orders.</p>
        </div>
      `;
        }
    },

    toggleStatus() {
        this.isOnline = !this.isOnline;
        this.updateUI();
    },

    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371e3; // metres
        const φ1 = lat1 * Math.PI / 180;
        const φ2 = lat2 * Math.PI / 180;
        const Δφ = (lat2 - lat1) * Math.PI / 180;
        const Δλ = (lon2 - lon1) * Math.PI / 180;

        const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

        return R * c;
    },

    fetchOrders() {
        const allOrders = JSON.parse(localStorage.getItem('ld_orders') || '[]');

        // Filter for pending pickups AND within 500m radius
        const nearbyOrders = allOrders.filter(order => {
            if (order.status !== 'pickup_pending') return false;

            const distance = this.calculateDistance(
                this.location.lat,
                this.location.lng,
                order.lat,
                order.lng
            );

            order.distance = Math.round(distance);
            return distance <= 500;
        });

        this.renderOrders(nearbyOrders);
    },

    renderOrders(orders) {
        const container = document.getElementById('pickupList');

        if (orders.length === 0) {
            container.innerHTML = `
        <div class="text-center" style="padding: 2rem; color: #64748B;">
          <i class="fa-solid fa-spinner fa-spin" style="font-size: 2rem; margin-bottom: 1rem; opacity: 0.5"></i>
          <p>Scanning 500m radius for new pickups...</p>
        </div>
      `;
            return;
        }

        let html = '';
        orders.forEach(order => {
            // Calculate total pieces for the badge
            const totalPieces = order.items.reduce((sum, item) => sum + item.qty, 0);

            // Build a small string with the items
            let itemPreview = order.items.slice(0, 2).map(i => `${i.qty}x ${i.name}`).join(', ');
            if (order.items.length > 2) itemPreview += '...';

            html += `
        <div class="order-item" style="border-left-color: var(--accent-color)">
          <div class="order-details" style="flex:1;">
            <h4>#${order.id} - ${order.customer.name}</h4>
            <div style="font-size: 0.9rem; color: #64748B; margin-bottom: 0.5rem">
              <i class="fa-solid fa-location-dot"></i> ${order.distance}m away &bull; ${order.customer.address}
            </div>
            <div style="font-size: 0.85rem; color: #1A1F2C; margin-bottom: 0.5rem; max-width: 250px;">
              <strong>Items:</strong> ${itemPreview}
            </div>
            <div class="badge" style="background:#E5F0FF; color:#0066FF;">
              ${totalPieces} Items &bull; ₹${order.totalCost} (${order.paymentMethod})
            </div>
          </div>
          <div style="margin-left:1rem;">
            <button class="btn btn-accent" onclick="riderApp.acceptOrder('${order.id}')">Accept <i class="fa-solid fa-check"></i></button>
          </div>
        </div>
      `;
        });

        container.innerHTML = html;
    },

    acceptOrder(orderId) {
        let allOrders = JSON.parse(localStorage.getItem('ld_orders') || '[]');
        const index = allOrders.findIndex(o => o.id === orderId);

        if (index > -1) {
            allOrders[index].status = 'in_facility';
            localStorage.setItem('ld_orders', JSON.stringify(allOrders));
            this.fetchOrders();
            alert(`Order ${orderId} Accepted! Proceed to pickup.`);
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    riderApp.init();
});
