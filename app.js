// ── CONFIGURATION ──
// IMPORTANT: Replace this with YOUR actual API Gateway Invoke URL from Phase 6 Step 16
const API_BASE = 'https://s44915o2i8.execute-api.ap-south-1.amazonaws.com/prod';

// ── ELEMENT REFERENCES ──
const subscribeForm = document.getElementById('subscribeForm');
const subscribeMsg  = document.getElementById('subscribeMsg');
const eventForm     = document.getElementById('eventForm');
const eventMsg      = document.getElementById('eventMsg');
const eventsGrid    = document.getElementById('eventsGrid');

// ── STATE ──
let allEvents      = [];
let filteredEvents = [];
let currentPage    = 1;
const PAGE_SIZE    = 6;
let adminUnlocked  = false;

// ── HELPER: Show a status message ──
function showMsg(el, text, type) {
    el.textContent = text;
    el.className = `form-msg ${type}`;
    setTimeout(() => { el.textContent = ''; el.className = 'form-msg'; }, 5000);
}

// ── ADMIN LOCK / UNLOCK ──
const ADMIN_KEY = 'admin@123';   // change this to your own secret key

function unlockAdmin() {
    const input = document.getElementById('adminKeyInput').value;
    const msg   = document.getElementById('lockMsg');
    if (input === ADMIN_KEY) {
        adminUnlocked = true;
        document.getElementById('adminLock').style.display  = 'none';
        document.getElementById('adminPanel').style.display = 'block';
        sessionStorage.setItem('adminUnlocked', 'true');
    } else {
        msg.textContent = '✗ Incorrect admin key.';
        msg.className   = 'form-msg error';
        setTimeout(() => { msg.textContent = ''; msg.className = 'form-msg'; }, 3000);
        document.getElementById('adminKeyInput').value = '';
    }
}

function lockAdmin() {
    adminUnlocked = false;
    sessionStorage.removeItem('adminUnlocked');
    document.getElementById('adminLock').style.display  = 'block';
    document.getElementById('adminPanel').style.display = 'none';
    document.getElementById('adminKeyInput').value = '';
}

// Keep unlocked across soft refreshes within same browser tab
if (sessionStorage.getItem('adminUnlocked') === 'true') {
    adminUnlocked = true;
    document.getElementById('adminLock').style.display  = 'none';
    document.getElementById('adminPanel').style.display = 'block';
}

// Allow pressing Enter in the key input
document.getElementById('adminKeyInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); unlockAdmin(); }
});

// ── SUBSCRIBE FORM ──
subscribeForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('emailInput').value.trim();
    const btn = subscribeForm.querySelector('button');

    btn.textContent = 'Subscribing...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_BASE}/subscribe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        const data = await res.json();

        if (res.ok) {
            showMsg(subscribeMsg, '✓ ' + data.message, 'success');
            subscribeForm.reset();
        } else {
            showMsg(subscribeMsg, '✗ ' + (data.message || 'Something went wrong'), 'error');
        }
    } catch (err) {
        showMsg(subscribeMsg, '✗ Network error — check your API URL in app.js', 'error');
    } finally {
        btn.textContent = 'Subscribe';
        btn.disabled = false;
    }
});

// ── CREATE EVENT FORM ──
eventForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title       = document.getElementById('eventTitle').value.trim();
    const date        = document.getElementById('eventDate').value.trim();
    const description = document.getElementById('eventDesc').value.trim();
    const btn = eventForm.querySelector('button');

    btn.textContent = 'Publishing...';
    btn.disabled = true;

    try {
        const status = document.getElementById('eventStatus').value;
        const res = await fetch(`${API_BASE}/create-event`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, date, description, status })
            // date is in YYYY-MM-DD format from the date picker
        });
        const data = await res.json();

        if (res.ok) {
            showMsg(eventMsg, '✓ ' + data.message, 'success');
            eventForm.reset();
            loadEvents(); // refresh the feed immediately
        } else {
            showMsg(eventMsg, '✗ ' + (data.message || 'Failed to create event'), 'error');
        }
    } catch (err) {
        showMsg(eventMsg, '✗ Network error — check your API URL in app.js', 'error');
    } finally {
        btn.textContent = 'Publish Event';
        btn.disabled = false;
    }
});

// ── LOAD & RENDER EVENTS ──
async function loadEvents() {
    eventsGrid.innerHTML = '<p class="loading-text">Loading events...</p>';

    try {
        const res = await fetch(`${API_BASE}/get-events`);

        if (!res.ok) throw new Error('Bad response from server');

        allEvents = await res.json();
        renderEvents(allEvents);

    } catch (err) {
        eventsGrid.innerHTML = `
            <p class="loading-text" style="color:var(--error)">
                Could not load events. Make sure your API_BASE URL is set correctly in app.js.
            </p>`;
    }
}

// ── RENDER EVENTS ──
function renderEvents(events) {
    filteredEvents = events;
    currentPage    = 1;
    renderPage();
}

function renderPage() {
    const countEl    = document.getElementById('eventCount');
    const pagination = document.getElementById('pagination');
    const totalPages = Math.ceil(filteredEvents.length / PAGE_SIZE);
    const start      = (currentPage - 1) * PAGE_SIZE;
    const pageItems  = filteredEvents.slice(start, start + PAGE_SIZE);

    countEl.textContent = filteredEvents.length
        ? `${filteredEvents.length} Event${filteredEvents.length !== 1 ? 's' : ''}`
        : '';

    if (!filteredEvents.length) {
        eventsGrid.innerHTML = '<p class="loading-text">No events found.</p>';
        pagination.style.display = 'none';
        return;
    }

    const statusMap = {
        upcoming:  { label: 'Upcoming',  cls: 'status-upcoming'  },
        ongoing:   { label: 'Ongoing',   cls: 'status-ongoing'   },
        completed: { label: 'Completed', cls: 'status-completed' }
    };

    eventsGrid.innerHTML = pageItems.map((ev, i) => {
        const s = statusMap[ev.status || 'upcoming'] || statusMap.upcoming;
        const deleteBtn = adminUnlocked
            ? `<button class="btn-delete" title="Delete event" onclick="deleteEvent('${escapeHtml(ev.eventId)}', this)">✕</button>`
            : '';
        return `
            <article class="event-card" style="animation-delay:${i * 0.07}s" data-id="${escapeHtml(ev.eventId)}">
                <div class="card-header">
                    <span class="event-tag">EVENT</span>
                    <div class="card-header-right">
                        <span class="status-badge ${s.cls}">${s.label}</span>
                        ${deleteBtn}
                    </div>
                </div>
                <h3>${escapeHtml(ev.title)}</h3>
                <p class="event-date">📅 ${formatDate(ev.date)}</p>
                ${ev.description ? `<p class="event-desc">${escapeHtml(ev.description)}</p>` : ''}
                <p class="event-timestamp">${timeAgo(ev.createdAt)}</p>
            </article>
        `;
    }).join('');

    // pagination controls
    if (totalPages > 1) {
        pagination.style.display = 'flex';
        document.getElementById('pageInfo').textContent = `Page ${currentPage} of ${totalPages}`;
        document.getElementById('prevBtn').disabled = currentPage === 1;
        document.getElementById('nextBtn').disabled = currentPage === totalPages;
    } else {
        pagination.style.display = 'none';
    }
}

function changePage(dir) {
    const totalPages = Math.ceil(filteredEvents.length / PAGE_SIZE);
    currentPage = Math.max(1, Math.min(currentPage + dir, totalPages));
    renderPage();
    document.querySelector('.events-section').scrollIntoView({ behavior: 'smooth' });
}

// ── SEARCH / FILTER ──
function filterEvents() {
    const query    = document.getElementById('searchInput').value.trim().toLowerCase();
    const filtered = query ? allEvents.filter(ev => ev.title.toLowerCase().includes(query)) : allEvents;
    renderEvents(filtered);
}

// ── DATE FORMATTER ──
function formatDate(dateStr) {
    if (!dateStr) return '';
    // handles both YYYY-MM-DD (date picker) and legacy free text
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d)) return escapeHtml(dateStr);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

// ── TIMESTAMP ──
function timeAgo(isoString) {
    if (!isoString) return '';
    const diff = Math.floor((Date.now() - new Date(isoString + 'Z')) / 1000);
    if (diff < 60)     return 'Posted just now';
    if (diff < 3600)   return `Posted ${Math.floor(diff / 60)}m ago`;
    if (diff < 86400)  return `Posted ${Math.floor(diff / 3600)}h ago`;
    return `Posted ${Math.floor(diff / 86400)}d ago`;
}

// ── DELETE EVENT ──
async function deleteEvent(eventId, btn) {
    if (!confirm('Delete this event?')) return;

    btn.disabled = true;
    btn.textContent = '…';

    try {
        const res = await fetch(`${API_BASE}/delete-event`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ eventId })
        });
        const data = await res.json();

        if (res.ok) {
            const card = btn.closest('.event-card');
            card.style.transition = 'opacity 0.3s, transform 0.3s';
            card.style.opacity = '0';
            card.style.transform = 'scale(0.95)';
            setTimeout(() => card.remove(), 300);
        } else {
            alert('Failed to delete: ' + (data.message || 'Unknown error'));
            btn.disabled = false;
            btn.textContent = '✕';
        }
    } catch (err) {
        alert('Network error while deleting.');
        btn.disabled = false;
        btn.textContent = '✕';
    }
}

// ── SAFETY: Prevent XSS when rendering user data ──
function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ── INIT: Load events on page open ──
loadEvents();
