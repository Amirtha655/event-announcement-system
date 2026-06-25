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

let allFeedback     = [];   // raw feedback items from /get-feedback
let feedbackMap     = {};   // eventId -> { avg, count, comments: [] }
let activeEventId   = null;  // event currently open in the feedback modal
let selectedRating  = 0;     // star rating selected in the modal

// Round 2 features
let attendeeCounts  = {};   // { eventId: count } from /get-attendee-counts
let allCategories   = ['General'];
const REMINDER_KEY  = 'eventHubReminders';   // localStorage key

// ── HELPER: Show a status message ──
function showMsg(el, text, type) {
    el.textContent = text;
    el.className = `form-msg ${type}`;
    setTimeout(() => { el.textContent = ''; el.className = 'form-msg'; }, 5000);
}

// ═══════════════════════════════════════════════════════════
//  GATE / AUTH  (Attendee vs Organizer, browser-only accounts)
// ═══════════════════════════════════════════════════════════
const USERS_KEY   = 'eventHubUsers';     // { email: password }
const SESSION_KEY = 'eventHubSession';   // { role, email }
let authMode = 'login';                  // 'login' | 'register'

function getUsers()      { try { return JSON.parse(localStorage.getItem(USERS_KEY) || '{}'); } catch { return {}; } }
function saveUsers(u)    { localStorage.setItem(USERS_KEY, JSON.stringify(u)); }
function getSession()    { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; } }
function saveSession(s)  { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); }
function clearSession()  { localStorage.removeItem(SESSION_KEY); }

// show one of: 'gate' | 'attendee' | 'organizer'
function showScreen(which) {
    document.getElementById('gateScreen').style.display   = which === 'gate'      ? 'flex'  : 'none';
    document.getElementById('attendeeApp').style.display  = which === 'attendee'  ? 'block' : 'none';
    document.getElementById('organizerApp').style.display = which === 'organizer' ? 'block' : 'none';
}

// Step 1 — pick a role
function chooseRole(role) {
    document.getElementById('roleChoice').style.display    = 'none';
    document.getElementById('attendeeAuth').style.display  = role === 'attendee'  ? 'block' : 'none';
    document.getElementById('organizerAuth').style.display = role === 'organizer' ? 'block' : 'none';
}

function backToRoles() {
    document.getElementById('roleChoice').style.display    = 'block';
    document.getElementById('attendeeAuth').style.display  = 'none';
    document.getElementById('organizerAuth').style.display = 'none';
    document.getElementById('authMsg').textContent = '';
    document.getElementById('orgMsg').textContent  = '';
}

// toggle login <-> register for attendee
function toggleAuthMode() {
    authMode = authMode === 'login' ? 'register' : 'login';
    const isReg = authMode === 'register';
    document.getElementById('authConfirm').style.display     = isReg ? 'block' : 'none';
    document.getElementById('attendeeAuthTitle').textContent = isReg ? 'Create Account' : 'Attendee Login';
    document.getElementById('attendeeAuthSub').textContent   = isReg
        ? 'Register with an email and password to get started.'
        : 'Sign in to subscribe and RSVP with your email.';
    document.getElementById('attendeeAuthBtn').textContent   = isReg ? 'Register' : 'Login';
    document.getElementById('authToggleText').textContent    = isReg ? 'Already have an account?' : 'New to Event Hub?';
    document.getElementById('authToggleBtn').textContent     = isReg ? 'Sign in instead' : 'Create an account';
    document.getElementById('authMsg').textContent = '';
}

// Attendee login/register submit
document.getElementById('attendeeAuthForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const msg      = document.getElementById('authMsg');
    const email    = document.getElementById('authEmail').value.trim().toLowerCase();
    const password = document.getElementById('authPassword').value;
    const confirm  = document.getElementById('authConfirm').value;
    if (!email || !password) return;

    const users = getUsers();

    if (authMode === 'register') {
        if (users[email])          { showMsg(msg, '✗ That email is already registered. Try signing in.', 'error'); return; }
        if (password.length < 4)   { showMsg(msg, '✗ Password must be at least 4 characters.', 'error'); return; }
        if (password !== confirm)  { showMsg(msg, '✗ Passwords do not match.', 'error'); return; }
        users[email] = password;
        saveUsers(users);
    } else {
        if (!users[email])              { showMsg(msg, '✗ No account found. Please register first.', 'error'); return; }
        if (users[email] !== password)  { showMsg(msg, '✗ Incorrect password.', 'error'); return; }
    }

    enterAttendee(email);
}

);

// Organizer password submit
document.getElementById('organizerAuthForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const msg = document.getElementById('orgMsg');
    const pw  = document.getElementById('orgPassword').value;
    if (pw !== ADMIN_KEY) {
        showMsg(msg, '✗ Incorrect admin password.', 'error');
        document.getElementById('orgPassword').value = '';
        return;
    }
    enterOrganizer();
});

// Forgot-password (in-browser reset, since accounts live in localStorage)
function showForgot() {
    document.getElementById('attendeeAuth').style.display = 'none';
    document.getElementById('forgotAuth').style.display   = 'block';
    document.getElementById('forgotMsg').textContent = '';
}
function backToAttendeeLogin() {
    document.getElementById('forgotAuth').style.display   = 'none';
    document.getElementById('attendeeAuth').style.display = 'block';
}
document.getElementById('forgotForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const msg     = document.getElementById('forgotMsg');
    const email   = document.getElementById('forgotEmail').value.trim().toLowerCase();
    const pw      = document.getElementById('forgotPassword').value;
    const confirm = document.getElementById('forgotConfirm').value;
    const users   = getUsers();

    if (!users[email])         { showMsg(msg, '✗ No account found for that email.', 'error'); return; }
    if (pw.length < 4)         { showMsg(msg, '✗ Password must be at least 4 characters.', 'error'); return; }
    if (pw !== confirm)        { showMsg(msg, '✗ Passwords do not match.', 'error'); return; }

    users[email] = pw;
    saveUsers(users);
    showMsg(msg, '✓ Password reset. You can now log in.', 'success');
    setTimeout(backToAttendeeLogin, 1200);
});

// Enter the attendee experience
function enterAttendee(email) {
    saveSession({ role: 'attendee', email });
    sessionStorage.setItem('subscriberEmail', email);   // RSVP pre-fill
    const badge = document.getElementById('userbarEmail');
    if (badge) badge.textContent = email;
    showScreen('attendee');
    initAttendeeDashboard();
    window.scrollTo({ top: 0 });
}

// Enter the organizer dashboard
function enterOrganizer() {
    adminUnlocked = true;
    saveSession({ role: 'organizer' });
    showScreen('organizer');
    initAdminDashboard();
    window.scrollTo({ top: 0 });
}

// Logout — clear session, back to gate
function logout() {
    clearSession();
    adminUnlocked = false;
    backToRoles();
    showScreen('gate');
}

// On load: resume a saved session, else show the gate
function bootstrapSession() {
    const s = getSession();
    if (s && s.role === 'attendee' && s.email) {
        enterAttendee(s.email);
    } else if (s && s.role === 'organizer') {
        enterOrganizer();
    } else {
        showScreen('gate');
    }
}

// ── ADMIN KEY (organizer password + lambda gate) ──
const ADMIN_KEY = 'admin@123';   // change this to your own secret key

// (The old standalone subscribe form was replaced by per-category subscribe
//  buttons in the attendee dashboard — see subscribeCategory() below.)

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
        const categories = [...document.getElementById('eventCategories').selectedOptions]
            .map(o => o.value)
            .filter(Boolean);

        const res = await fetch(`${API_BASE}/create-event`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title,
                date,
                description,
                status,
                categories: categories.length ? categories : ['General']
            })
            // date is in YYYY-MM-DD format from the date picker
        });
        const data = await res.json();

        if (res.ok) {
            showMsg(eventMsg, '✓ ' + data.message, 'success');
            eventForm.reset();
            loadEvents();           // refresh the feed immediately
            if (adminUnlocked) loadAdminStats();   // refresh stats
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
    if (eventsGrid) eventsGrid.innerHTML = '<p class="loading-text">Loading events...</p>';

    try {
        // Fetch events, feedback, and attendee counts together
        const [eventsRes] = await Promise.all([
            fetch(`${API_BASE}/get-events`),
            loadFeedback(),
            loadAttendeeCounts()
        ]);

        if (!eventsRes.ok) throw new Error('Bad response from server');

        allEvents = await eventsRes.json();
        renderEvents(allEvents);   // no-ops if the flat feed isn't present
        handleDeepLink();
        processReminders();   // fire any due browser reminders

    } catch (err) {
        if (eventsGrid) eventsGrid.innerHTML = `
            <p class="loading-text" style="color:var(--error)">
                Could not load events. Make sure your API_BASE URL is set correctly in app.js.
            </p>`;
    }
}

// ── LOAD ATTENDEE COUNTS ──
async function loadAttendeeCounts() {
    try {
        const res = await fetch(`${API_BASE}/get-attendee-counts`);
        if (!res.ok) throw new Error('bad');
        attendeeCounts = await res.json();
    } catch (err) {
        attendeeCounts = {};   // non-critical
    }
}

// ── LOAD FEEDBACK & AGGREGATE ──
async function loadFeedback() {
    try {
        const res = await fetch(`${API_BASE}/get-feedback`);
        if (!res.ok) throw new Error('Bad feedback response');
        allFeedback = await res.json();
    } catch (err) {
        allFeedback = [];   // feedback is non-critical — fail silently
    }
    feedbackMap = buildFeedbackMap(allFeedback);
}

function buildFeedbackMap(list) {
    const map = {};
    list.forEach(f => {
        const id = f.eventId;
        if (!id) return;
        if (!map[id]) map[id] = { sum: 0, count: 0, comments: [] };
        const rating = Number(f.rating) || 0;
        map[id].sum   += rating;
        map[id].count += 1;
        if (f.comment) map[id].comments.push({ rating, comment: f.comment, createdAt: f.createdAt });
    });
    // finalise: compute average and sort comments newest-first
    Object.values(map).forEach(m => {
        m.avg = m.count ? (m.sum / m.count) : 0;
        m.comments.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    });
    return map;
}

// ── DEEP LINK (?event=<id>) ──
function handleDeepLink() {
    const id = new URLSearchParams(window.location.search).get('event');
    if (!id) return;
    // make sure the target event is on the current (first) page, then highlight it
    const card = document.querySelector(`.event-card[data-id="${CSS.escape(id)}"]`);
    if (card) {
        card.classList.add('highlight');
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => card.classList.remove('highlight'), 3000);
    }
}

// ── RENDER EVENTS ──
function renderEvents(events) {
    filteredEvents = events;
    currentPage    = 1;
    renderPage();
}

function renderPage() {
    if (!eventsGrid) return;   // attendee page no longer has the flat feed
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

    const reminderIds = new Set(getReminders().map(r => r.eventId));

    eventsGrid.innerHTML = pageItems.map((ev, i) => {
        const s = statusMap[ev.status || 'upcoming'] || statusMap.upcoming;
        const id = escapeHtml(ev.eventId);
        const deleteBtn = adminUnlocked
            ? `<button class="btn-delete" title="Delete event" onclick="deleteEvent('${id}', this)">✕</button>`
            : '';

        // calendar button only when the date is a real parseable date
        const calButtons = parseEventDate(ev.date)
            ? `<button class="btn-cal" onclick="window.open(googleCalUrl('${id}'), '_blank')">📅 Calendar</button>`
            : '';

        // rating summary line
        const fb = feedbackMap[ev.eventId];
        const ratingLine = fb && fb.count
            ? `<span class="rating-stars">${'★'.repeat(Math.round(fb.avg))}${'☆'.repeat(5 - Math.round(fb.avg))}</span>
               <span class="rating-num">${fb.avg.toFixed(1)} (${fb.count})</span>`
            : `<span class="rating-empty">No ratings yet</span>`;

        // category chips
        const cats = Array.isArray(ev.categories) && ev.categories.length ? ev.categories : ['General'];
        const catChips = cats.map(c => `<span class="cat-chip">${escapeHtml(c)}</span>`).join('');

        // RSVP button (only for upcoming/ongoing)
        const status = ev.status || 'upcoming';
        const rsvpCount = attendeeCounts[ev.eventId] || 0;
        const rsvpBtn = (status === 'upcoming' || status === 'ongoing')
            ? `<button class="btn-rsvp" onclick="rsvpEvent('${id}', this)">🎟️ I'm attending <span class="rsvp-count">${rsvpCount}</span></button>`
            : `<span class="rsvp-readonly">🎟️ ${rsvpCount} attended</span>`;

        // reminder bell (only when event has a parseable date and is not past)
        const evDate = parseEventDate(ev.date);
        const isFuture = evDate && evDate >= new Date(new Date().toDateString());
        const remOn = reminderIds.has(ev.eventId);
        const remindBtn = isFuture
            ? `<button class="btn-remind ${remOn ? 'on' : ''}" title="${remOn ? 'Reminder set — click to remove' : 'Remind me on the event day'}" onclick="toggleReminder('${id}', this)">${remOn ? '🔔' : '🔕'}</button>`
            : '';

        return `
            <article class="event-card" style="animation-delay:${i * 0.07}s" data-id="${id}">
                <div class="card-header">
                    <span class="event-tag">EVENT</span>
                    <div class="card-header-right">
                        <span class="status-badge ${s.cls}">${s.label}</span>
                        ${remindBtn}
                        ${deleteBtn}
                    </div>
                </div>
                <h3>${escapeHtml(ev.title)}</h3>
                <p class="event-date">📅 ${formatDate(ev.date)}</p>
                ${ev.description ? `<p class="event-desc">${escapeHtml(ev.description)}</p>` : ''}
                <div class="cat-chips">${catChips}</div>
                <div class="rating-line">${ratingLine}</div>
                <div class="card-actions">
                    ${calButtons}
                    ${rsvpBtn}
                    <button class="btn-review" onclick="openFeedbackModal('${id}')">💬 Rate & Reviews</button>
                </div>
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

// ── SEARCH / FILTER (legacy flat feed; only if present) ──
function filterEvents() {
    const search = document.getElementById('searchInput');
    if (!search) return;
    const query    = search.value.trim().toLowerCase();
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

// ═══════════════════════════════════════════════════════════
//  CALENDAR
// ═══════════════════════════════════════════════════════════

// Returns a Date object for YYYY-MM-DD (or any parseable date), else null
function parseEventDate(dateStr) {
    if (!dateStr) return null;
    const d = new Date(dateStr + 'T00:00:00');
    return isNaN(d) ? null : d;
}

// Date -> YYYYMMDD (for all-day calendar entries)
function toCalDate(d) {
    const y  = d.getFullYear();
    const m  = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    return `${y}${m}${da}`;
}

// Build a Google Calendar "add event" URL for the given event id
function googleCalUrl(eventId) {
    const ev = allEvents.find(e => e.eventId === eventId);
    if (!ev) return '#';
    const start = parseEventDate(ev.date);
    if (!start) return '#';
    const end = new Date(start);
    end.setDate(end.getDate() + 1); // all-day event spans one day

    const params = new URLSearchParams({
        action:  'TEMPLATE',
        text:    ev.title || 'Event',
        dates:   `${toCalDate(start)}/${toCalDate(end)}`,
        details: ev.description || ''
    });
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

// ═══════════════════════════════════════════════════════════
//  FEEDBACK / REVIEWS
// ═══════════════════════════════════════════════════════════

const feedbackModal = document.getElementById('feedbackModal');

// Wire up the interactive star selector once
document.querySelectorAll('#starRating span').forEach(star => {
    star.addEventListener('click', () => {
        selectedRating = Number(star.dataset.val);
        paintStars(selectedRating);
    });
    star.addEventListener('mouseenter', () => paintStars(Number(star.dataset.val)));
});
document.getElementById('starRating').addEventListener('mouseleave', () => paintStars(selectedRating));

function paintStars(n) {
    document.querySelectorAll('#starRating span').forEach(s => {
        s.classList.toggle('active', Number(s.dataset.val) <= n);
    });
}

function openFeedbackModal(eventId) {
    const ev = allEvents.find(e => e.eventId === eventId);
    activeEventId  = eventId;
    selectedRating = 0;
    paintStars(0);
    document.getElementById('feedbackComment').value = '';
    document.getElementById('feedbackMsg').textContent = '';
    document.getElementById('modalEventTitle').textContent = ev ? `Rate: ${ev.title}` : 'Rate this event';

    renderReviews(eventId);
    feedbackModal.style.display = 'flex';
}

function closeFeedbackModal() {
    // Inner modal clicks call event.stopPropagation(), so reaching here means
    // either the overlay backdrop or the × button was clicked — close in both cases.
    feedbackModal.style.display = 'none';
    activeEventId = null;
}

function renderReviews(eventId) {
    const list = document.getElementById('reviewList');
    const fb   = feedbackMap[eventId];
    if (!fb || !fb.comments.length) {
        list.innerHTML = '<p class="loading-text">No reviews yet. Be the first!</p>';
        return;
    }
    list.innerHTML = fb.comments.map(c => `
        <div class="review-item">
            <span class="review-stars">${'★'.repeat(c.rating)}${'☆'.repeat(5 - c.rating)}</span>
            <p class="review-text">${escapeHtml(c.comment)}</p>
            <span class="review-time">${timeAgo(c.createdAt)}</span>
        </div>
    `).join('');
}

async function submitFeedback() {
    if (!activeEventId) return;
    const msg = document.getElementById('feedbackMsg');

    if (selectedRating < 1) {
        msg.textContent = '✗ Please select a star rating.';
        msg.className   = 'form-msg error';
        return;
    }

    const comment = document.getElementById('feedbackComment').value.trim();
    const btn     = document.getElementById('feedbackSubmitBtn');
    btn.disabled    = true;
    btn.textContent = 'Submitting...';

    try {
        const res = await fetch(`${API_BASE}/submit-feedback`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ eventId: activeEventId, rating: selectedRating, comment })
        });
        const data = await res.json();

        if (res.ok) {
            msg.textContent = '✓ Thanks for your feedback!';
            msg.className   = 'form-msg success';
            await loadFeedback();          // refresh aggregates
            renderReviews(activeEventId);  // update modal review list
            renderPage();                  // update card rating summary (organizer/legacy)
            // attendee dashboard: refresh open detail rating + admin reviews if present
            const det = document.getElementById('udetail');
            if (det && det.style.display !== 'none') {
                const ev = allEvents.find(e => e.eventId === activeEventId);
                if (ev) det.innerHTML = eventDetailCard(ev);
            }
            if (typeof renderAdminReviews === 'function' && adminUnlocked) renderAdminReviews();
            selectedRating = 0;
            paintStars(0);
            document.getElementById('feedbackComment').value = '';
        } else {
            msg.textContent = '✗ ' + (data.message || 'Failed to submit');
            msg.className   = 'form-msg error';
        }
    } catch (err) {
        msg.textContent = '✗ Network error while submitting.';
        msg.className   = 'form-msg error';
    } finally {
        btn.disabled    = false;
        btn.textContent = 'Submit Review';
    }
}

// Close modal on Escape
document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && feedbackModal.style.display === 'flex') closeFeedbackModal();
});

// ═══════════════════════════════════════════════════════════
//  RSVP
// ═══════════════════════════════════════════════════════════
async function rsvpEvent(eventId, btn) {
    let email = sessionStorage.getItem('subscriberEmail') || '';
    if (!email) {
        email = prompt("Enter your email to RSVP (we won't share it):") || '';
        email = email.trim();
    }
    if (!email || !email.includes('@')) return;

    const originalText = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = 'Saving…';

    try {
        const res = await fetch(`${API_BASE}/rsvp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ eventId, email })
        });
        const data = await res.json();

        if (res.ok) {
            sessionStorage.setItem('subscriberEmail', email);
            if (!data.duplicate) {
                attendeeCounts[eventId] = (attendeeCounts[eventId] || 0) + 1;
            }
            btn.innerHTML = `✓ Going · <span class="rsvp-count">${attendeeCounts[eventId] || 1}</span>`;
            setTimeout(() => { btn.innerHTML = originalText.replace(/>\d+</, `>${attendeeCounts[eventId] || 1}<`); btn.disabled = false; }, 1800);
        } else {
            alert(data.message || 'Could not RSVP');
            btn.innerHTML = originalText;
            btn.disabled = false;
        }
    } catch (err) {
        alert('Network error — RSVP failed');
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

// ═══════════════════════════════════════════════════════════
//  CATEGORIES
// ═══════════════════════════════════════════════════════════
async function loadCategories() {
    try {
        const res = await fetch(`${API_BASE}/get-categories`);
        if (!res.ok) throw new Error('bad');
        const list = await res.json();
        if (Array.isArray(list) && list.length) allCategories = list;
    } catch (err) {
        allCategories = ['General'];   // fallback
    }
    populateCategorySelects();
    if (adminUnlocked) renderCategoryChips();
}

function populateCategorySelects() {
    const subSel = document.getElementById('subscribeCategory');
    const evSel  = document.getElementById('eventCategories');
    if (subSel) {
        subSel.innerHTML = '<option value="All">All categories</option>' +
            allCategories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    }
    if (evSel) {
        evSel.innerHTML = allCategories.map(c =>
            `<option value="${escapeHtml(c)}" ${c === 'General' ? 'selected' : ''}>${escapeHtml(c)}</option>`
        ).join('');
    }
}

function renderCategoryChips() {
    const wrap = document.getElementById('categoryChips');
    if (!wrap) return;
    wrap.innerHTML = allCategories.map(c => `
        <span class="manage-chip">
            ${escapeHtml(c)}
            ${c === 'General' ? '' : `<button onclick="removeCategory('${escapeHtml(c)}')" title="Remove">×</button>`}
        </span>
    `).join('');
}

async function addCategory() {
    const input = document.getElementById('newCategoryInput');
    const msg   = document.getElementById('categoryMsg');
    const name  = input.value.trim();
    if (!name) return;

    try {
        const res = await fetch(`${API_BASE}/add-category`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, adminKey: ADMIN_KEY })
        });
        const data = await res.json();

        if (res.ok) {
            input.value = '';
            showMsg(msg, '✓ ' + data.message, 'success');
            await loadCategories();
        } else {
            showMsg(msg, '✗ ' + (data.message || 'Failed'), 'error');
        }
    } catch (err) {
        showMsg(msg, '✗ Network error', 'error');
    }
}

async function removeCategory(name) {
    if (!confirm(`Remove category "${name}"?`)) return;
    const msg = document.getElementById('categoryMsg');

    try {
        const res = await fetch(`${API_BASE}/remove-category`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, adminKey: ADMIN_KEY })
        });
        const data = await res.json();

        if (res.ok) {
            showMsg(msg, '✓ ' + data.message, 'success');
            await loadCategories();
        } else {
            showMsg(msg, '✗ ' + (data.message || 'Failed'), 'error');
        }
    } catch (err) {
        showMsg(msg, '✗ Network error', 'error');
    }
}

// ═══════════════════════════════════════════════════════════
//  BROWSER PUSH REMINDERS (localStorage + Notification API)
// ═══════════════════════════════════════════════════════════
function getReminders() {
    try { return JSON.parse(localStorage.getItem(REMINDER_KEY) || '[]'); }
    catch { return []; }
}
function saveReminders(list) {
    localStorage.setItem(REMINDER_KEY, JSON.stringify(list));
}

async function toggleReminder(eventId, btn) {
    const ev = allEvents.find(e => e.eventId === eventId);
    if (!ev) return;
    let list = getReminders();
    const exists = list.find(r => r.eventId === eventId);

    if (exists) {
        list = list.filter(r => r.eventId !== eventId);
        saveReminders(list);
        btn.classList.remove('on');
        btn.textContent = '🔕';
        btn.title = 'Remind me on the event day';
        return;
    }

    // Adding — first request permission
    if ('Notification' in window) {
        if (Notification.permission === 'default') {
            const result = await Notification.requestPermission();
            if (result !== 'granted') {
                alert("Notification permission was denied. We'll still save the reminder, but you won't see a popup.");
            }
        } else if (Notification.permission === 'denied') {
            alert("Notifications are blocked. Enable them in your browser settings to get reminders.");
        }
    }

    list.push({ eventId, title: ev.title, date: ev.date });
    saveReminders(list);
    btn.classList.add('on');
    btn.textContent = '🔔';
    btn.title = 'Reminder set — click to remove';
}

function processReminders() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const today = new Date().toISOString().slice(0, 10);   // YYYY-MM-DD
    let list = getReminders();
    let changed = false;

    list = list.filter(r => {
        if (r.date === today) {
            try {
                new Notification(`📅 Event Today: ${r.title}`, {
                    body: 'Your saved event is happening today. Have fun!',
                    icon: '/favicon.ico'
                });
            } catch (e) { /* ignore */ }
            changed = true;
            return false;   // remove after firing
        }
        if (r.date && r.date < today) {
            changed = true;
            return false;   // stale, drop
        }
        return true;
    });

    if (changed) saveReminders(list);
}

// ═══════════════════════════════════════════════════════════
//  ADMIN STATS
// ═══════════════════════════════════════════════════════════
async function loadAdminStats() {
    if (!adminUnlocked) return;
    const row = document.getElementById('adminStats');

    try {
        const res = await fetch(`${API_BASE}/admin-stats?adminKey=${encodeURIComponent(ADMIN_KEY)}`);
        if (!res.ok) throw new Error('stats failed');
        const s = await res.json();

        document.getElementById('statSubs').textContent    = s.subscriberCount ?? 0;
        document.getElementById('statEvents').textContent  = s.eventCount      ?? 0;
        document.getElementById('statReviews').textContent = s.reviewCount     ?? 0;
        document.getElementById('statRsvps').textContent   = s.rsvpCount       ?? 0;
        row.style.display = 'grid';
    } catch (err) {
        // hide silently if stats endpoint isn't deployed yet
        row.style.display = 'none';
    }
}

// ═══════════════════════════════════════════════════════════
//  ADMIN DASHBOARD  (sub-tabs, events manager, subscribers
//  explorer, events-in-demand, reviews, edit modal)
// ═══════════════════════════════════════════════════════════

// extra admin state
let allSubscribers = [];          // [{email, categories, status}]
let attendeesMap   = {};          // { eventId: [{email,status}] }  (admin only)
let explorerCat    = null;        // currently drilled-into category

// ── Sub-tab navigation (sidebar links) ──
function switchAdminSub(name) {
    document.querySelectorAll('.subpanel').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('[data-sub]').forEach(b => b.classList.remove('active'));
    document.getElementById('sub-' + name).classList.add('active');
    document.querySelectorAll(`[data-sub="${name}"]`).forEach(b => b.classList.add('active'));
    const dashMain = document.querySelector('.dash-main');
    if (dashMain) dashMain.scrollTop = 0;
}

// ── Master loader: pull everything the dashboard needs ──
async function initAdminDashboard() {
    loadAdminStats();
    renderCategoryChips();
    renderPage();                 // delete buttons on browse cards
    renderEventsAdminTable();     // uses allEvents (+ counts)

    await Promise.all([loadSubscribers(), loadAdminAttendees()]);

    renderEventsAdminTable();     // re-render now that counts are richer
    renderDemandList();
    renderExplorerCategories();
    renderAdminReviews();
}

function refreshAdminData() {
    explorerCat = null;
    Promise.all([loadEvents(), loadFeedback()]).then(() => initAdminDashboard());
}

// normalise an attendee row that may be a plain email string (old lambda) or
// a {email, status} object (new lambda) — keeps the dashboard working either way
function normAttendee(r) {
    return (typeof r === 'string')
        ? { email: r, status: 'going' }
        : { email: r.email, status: r.status || 'going' };
}

// helper: attendee count for an event (people GOING; prefer full admin map)
function rsvpCountFor(eventId) {
    const rows = attendeesMap[eventId];
    if (rows) return rows.map(normAttendee).filter(r => r.status === 'going').length;
    return attendeeCounts[eventId] || 0;
}

// ── Load full subscriber list (admin) ──
async function loadSubscribers() {
    try {
        const res = await fetch(`${API_BASE}/get-subscribers?adminKey=${encodeURIComponent(ADMIN_KEY)}`);
        if (!res.ok) throw new Error('subs failed');
        const data = await res.json();
        allSubscribers = data.subscribers || [];
    } catch (err) {
        allSubscribers = [];
    }
}

// ── Load full attendee lists (admin) ──
async function loadAdminAttendees() {
    try {
        const res = await fetch(`${API_BASE}/get-attendees?adminKey=${encodeURIComponent(ADMIN_KEY)}`);
        if (!res.ok) throw new Error('attendees failed');
        const data = await res.json();
        attendeesMap = data.attendees || {};
    } catch (err) {
        attendeesMap = {};
    }
}

// ═══ EVENTS MANAGER TABLE ═══
function renderEventsAdminTable() {
    const wrap = document.getElementById('eventsAdminTable');
    if (!wrap) return;
    if (!allEvents.length) {
        wrap.innerHTML = '<p class="loading-text">No events yet.</p>';
        return;
    }

    const rows = allEvents.map(ev => {
        const id  = escapeHtml(ev.eventId);
        const cats = (Array.isArray(ev.categories) && ev.categories.length ? ev.categories : ['General'])
            .map(c => `<span class="cat-chip">${escapeHtml(c)}</span>`).join(' ');
        return `
            <tr>
                <td data-label="Title"><strong>${escapeHtml(ev.title)}</strong></td>
                <td data-label="Date">${formatDate(ev.date)}</td>
                <td data-label="Status"><span class="status-badge status-${ev.status || 'upcoming'}">${ev.status || 'upcoming'}</span></td>
                <td data-label="Categories">${cats}</td>
                <td data-label="RSVPs"><span class="rsvp-count">${rsvpCountFor(ev.eventId)}</span></td>
                <td data-label="Actions" class="row-actions">
                    <button class="mini-btn edit" onclick="openEditModal('${id}')">✏️ Edit</button>
                    <button class="mini-btn del" onclick="deleteEvent('${id}', this)">🗑️ Delete</button>
                </td>
            </tr>`;
    }).join('');

    wrap.innerHTML = `
        <table class="admin-table">
            <thead><tr>
                <th>Title</th><th>Date</th><th>Status</th><th>Categories</th><th>RSVPs</th><th>Actions</th>
            </tr></thead>
            <tbody>${rows}</tbody>
        </table>`;
}

// ═══ EDIT EVENT MODAL ═══
function openEditModal(eventId) {
    const ev = allEvents.find(e => e.eventId === eventId);
    if (!ev) return;
    document.getElementById('editEventId').value = ev.eventId;
    document.getElementById('editTitle').value   = ev.title || '';
    document.getElementById('editDate').value    = ev.date || '';
    document.getElementById('editDesc').value    = ev.description || '';
    document.getElementById('editStatus').value  = ev.status || 'upcoming';

    // populate categories multi-select, pre-selecting current ones
    const sel = document.getElementById('editCategories');
    const current = Array.isArray(ev.categories) ? ev.categories : ['General'];
    sel.innerHTML = allCategories.map(c =>
        `<option value="${escapeHtml(c)}" ${current.includes(c) ? 'selected' : ''}>${escapeHtml(c)}</option>`
    ).join('');

    document.getElementById('editMsg').textContent = '';
    document.getElementById('editModal').style.display = 'flex';
}

function closeEditModal(e) {
    if (e && e.target !== e.currentTarget) return;
    document.getElementById('editModal').style.display = 'none';
}

document.getElementById('editForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('editMsg');
    const btn = e.target.querySelector('button');
    const eventId = document.getElementById('editEventId').value;
    const categories = Array.from(document.getElementById('editCategories').selectedOptions).map(o => o.value);

    btn.disabled = true; btn.textContent = 'Saving…';
    try {
        const res = await fetch(`${API_BASE}/update-event`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                adminKey:    ADMIN_KEY,
                eventId,
                title:       document.getElementById('editTitle').value.trim(),
                date:        document.getElementById('editDate').value.trim(),
                description: document.getElementById('editDesc').value.trim(),
                status:      document.getElementById('editStatus').value,
                categories:  categories.length ? categories : ['General']
            })
        });
        const data = await res.json();
        if (res.ok) {
            showMsg(msg, '✓ ' + data.message, 'success');
            await loadEvents();          // refresh cards + data
            renderEventsAdminTable();
            renderDemandList();
            setTimeout(closeEditModal, 800);
        } else {
            showMsg(msg, '✗ ' + (data.message || 'Update failed'), 'error');
        }
    } catch (err) {
        showMsg(msg, '✗ Network error', 'error');
    } finally {
        btn.disabled = false; btn.textContent = 'Save Changes';
    }
});

// ═══ EVENTS IN DEMAND ═══
function renderDemandList() {
    const wrap = document.getElementById('demandList');
    if (!wrap) return;
    const ranked = [...allEvents]
        .map(ev => ({ ev, count: rsvpCountFor(ev.eventId) }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);

    if (!ranked.length || ranked.every(r => r.count === 0)) {
        wrap.innerHTML = '<p class="loading-text">No RSVPs yet — once people start attending, your hottest events show here.</p>';
        return;
    }

    const max = ranked[0].count || 1;
    wrap.innerHTML = ranked.map((r, i) => {
        const pct = Math.round((r.count / max) * 100);
        return `
            <div class="demand-row">
                <span class="demand-rank">#${i + 1}</span>
                <div class="demand-main">
                    <div class="demand-title">${escapeHtml(r.ev.title)}</div>
                    <div class="demand-bar"><span style="width:${pct}%"></span></div>
                </div>
                <span class="demand-count">${r.count} 🎟️</span>
            </div>`;
    }).join('');
}

// ═══ SUBSCRIBERS EXPLORER (categories → events → audience) ═══

// count confirmed subscribers who would receive a given category
function subsForCategory(cat) {
    return allSubscribers.filter(s =>
        s.status === 'confirmed' &&
        (s.categories.includes('All') || s.categories.includes(cat))
    );
}

function renderExplorerCategories() {
    explorerCat = null;
    const grid = document.getElementById('explorerCategories');
    document.getElementById('explorerEvents').style.display = 'none';
    document.getElementById('explorerDetail').style.display = 'none';
    grid.style.display = 'grid';
    document.getElementById('explorerCrumb').innerHTML = '';

    if (!grid) return;
    grid.innerHTML = allCategories.map(cat => {
        const subCount = subsForCategory(cat).length;
        const evCount  = allEvents.filter(ev =>
            (Array.isArray(ev.categories) ? ev.categories : ['General']).includes(cat)
        ).length;
        return `
            <button class="explorer-card" onclick="openExplorerCategory('${escapeHtml(cat)}')">
                <span class="explorer-card-icon">🏷️</span>
                <span class="explorer-card-title">${escapeHtml(cat)}</span>
                <span class="explorer-card-meta">${evCount} event${evCount !== 1 ? 's' : ''} · ${subCount} subscriber${subCount !== 1 ? 's' : ''}</span>
            </button>`;
    }).join('');
}

function openExplorerCategory(cat) {
    explorerCat = cat;
    document.getElementById('explorerCategories').style.display = 'none';
    document.getElementById('explorerDetail').style.display = 'none';
    const grid = document.getElementById('explorerEvents');
    grid.style.display = 'grid';

    document.getElementById('explorerCrumb').innerHTML =
        `<button class="crumb-link" onclick="renderExplorerCategories()">All categories</button> <span class="crumb-sep">›</span> <span class="crumb-current">${escapeHtml(cat)}</span>`;

    const evs = allEvents.filter(ev =>
        (Array.isArray(ev.categories) ? ev.categories : ['General']).includes(cat)
    );

    if (!evs.length) {
        grid.innerHTML = '<p class="loading-text">No events in this category yet.</p>';
        return;
    }

    grid.innerHTML = evs.map(ev => `
        <button class="explorer-card" onclick="openExplorerEvent('${escapeHtml(ev.eventId)}')">
            <span class="explorer-card-icon">📅</span>
            <span class="explorer-card-title">${escapeHtml(ev.title)}</span>
            <span class="explorer-card-meta">${formatDate(ev.date)} · ${rsvpCountFor(ev.eventId)} attending</span>
        </button>`).join('');
}

function openExplorerEvent(eventId) {
    const ev = allEvents.find(e => e.eventId === eventId);
    if (!ev) return;
    document.getElementById('explorerCategories').style.display = 'none';
    document.getElementById('explorerEvents').style.display = 'none';
    const box = document.getElementById('explorerDetail');
    box.style.display = 'block';

    const cats = Array.isArray(ev.categories) ? ev.categories : ['General'];

    document.getElementById('explorerCrumb').innerHTML =
        `<button class="crumb-link" onclick="renderExplorerCategories()">All categories</button> <span class="crumb-sep">›</span> ` +
        `<button class="crumb-link" onclick="openExplorerCategory('${escapeHtml(explorerCat || cats[0])}')">${escapeHtml(explorerCat || cats[0])}</button> ` +
        `<span class="crumb-sep">›</span> <span class="crumb-current">${escapeHtml(ev.title)}</span>`;

    // audience = confirmed subscribers receiving any of this event's categories
    const audience = allSubscribers.filter(s =>
        s.status === 'confirmed' &&
        (s.categories.includes('All') || cats.some(c => s.categories.includes(c)))
    );
    const audienceEmails = audience.map(s => s.email);

    // RSVP rows now carry a status: split into attending (going) / not attending (notgoing).
    // normAttendee tolerates the old (string) and new ({email,status}) lambda shapes.
    const rows = (attendeesMap[eventId] || []).map(normAttendee);
    const attending    = rows.filter(r => r.status === 'going').map(r => r.email);
    const notAttending = rows.filter(r => r.status === 'notgoing').map(r => r.email);

    const list = (arr, empty) => arr.length
        ? `<ul class="people-list">${arr.map(e => `<li>${escapeHtml(e)}</li>`).join('')}</ul>`
        : `<p class="people-empty">${empty}</p>`;

    box.innerHTML = `
        <div class="detail-card">
            <h4 class="detail-title">${escapeHtml(ev.title)}</h4>
            <div class="detail-meta">
                <span class="status-badge status-${ev.status || 'upcoming'}">${ev.status || 'upcoming'}</span>
                <span>📅 ${formatDate(ev.date)}</span>
                <span>${cats.map(c => `<span class="cat-chip">${escapeHtml(c)}</span>`).join(' ')}</span>
            </div>
            ${ev.description ? `<p class="detail-desc">${escapeHtml(ev.description)}</p>` : ''}

            <div class="audience-grid">
                <div class="audience-col">
                    <div class="audience-head">✅ Attending <span class="audience-num">${attending.length}</span></div>
                    ${list(attending, 'No RSVPs yet.')}
                </div>
                <div class="audience-col">
                    <div class="audience-head">🚫 Not attending <span class="audience-num">${notAttending.length}</span></div>
                    ${list(notAttending, 'Nobody marked not attending.')}
                </div>
                <div class="audience-col">
                    <div class="audience-head">📨 Receives this <span class="audience-num">${audienceEmails.length}</span></div>
                    ${list(audienceEmails, 'No subscribers match these categories.')}
                </div>
            </div>
        </div>`;
}

// ═══ ADMIN REVIEWS (all, grouped by event) ═══
function renderAdminReviews() {
    const wrap = document.getElementById('adminReviews');
    if (!wrap) return;
    if (!allFeedback.length) {
        wrap.innerHTML = '<p class="loading-text">No reviews yet.</p>';
        return;
    }

    // group by eventId
    const byEvent = {};
    allFeedback.forEach(f => { (byEvent[f.eventId] = byEvent[f.eventId] || []).push(f); });

    const titleFor = id => {
        const ev = allEvents.find(e => e.eventId === id);
        return ev ? ev.title : 'Unknown event';
    };

    wrap.innerHTML = Object.keys(byEvent).map(id => {
        const items = byEvent[id].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        const avg = (items.reduce((s, f) => s + (f.rating || 0), 0) / items.length).toFixed(1);
        const reviews = items.map(f => `
            <div class="admin-review">
                <span class="review-stars">${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)}</span>
                ${f.comment ? `<p class="review-text">${escapeHtml(f.comment)}</p>` : '<p class="review-text muted">No comment</p>'}
                <span class="review-time">${timeAgo(f.createdAt)}</span>
            </div>`).join('');
        return `
            <div class="review-group">
                <div class="review-group-head">
                    <strong>${escapeHtml(titleFor(id))}</strong>
                    <span class="rating-num">★ ${avg} · ${items.length} review${items.length !== 1 ? 's' : ''}</span>
                </div>
                ${reviews}
            </div>`;
    }).join('');
}

// Close edit modal on Escape
document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.getElementById('editModal').style.display === 'flex') closeEditModal();
});

// ═══════════════════════════════════════════════════════════
//  ATTENDEE DASHBOARD  (Browse / My Subscriptions / In Demand)
// ═══════════════════════════════════════════════════════════

// ── Per-user profile (browser-only accounts) ──
function profileKey() {
    const s = getSession();
    return 'eventHubProfile:' + ((s && s.email) || 'guest');
}
function getProfile() {
    try {
        return Object.assign({ categories: [], events: [], rsvp: {} },
                             JSON.parse(localStorage.getItem(profileKey()) || '{}'));
    } catch { return { categories: [], events: [], rsvp: {} }; }
}
function saveProfile(p) { localStorage.setItem(profileKey(), JSON.stringify(p)); }
function isEventSaved(id)  { return getProfile().events.includes(id); }
function isCatSubscribed(c){ return getProfile().categories.includes(c); }
function getRsvpStatus(id) { return getProfile().rsvp[id] || null; }
function attendeeEmail()  { const s = getSession(); return (s && s.email) || sessionStorage.getItem('subscriberEmail') || ''; }

// ── Sidebar tab nav ──
function switchUserTab(name) {
    document.querySelectorAll('.upanel').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('[data-utab]').forEach(b => b.classList.remove('active'));
    const panel = document.getElementById('utab-' + name);
    if (panel) panel.classList.add('active');
    document.querySelectorAll(`[data-utab="${name}"]`).forEach(b => b.classList.add('active'));
    const dm = document.querySelector('#attendeeApp .dash-main');
    if (dm) dm.scrollTop = 0;
}

// ── Master init (called from enterAttendee) ──
function initAttendeeDashboard() {
    renderUserCategories();
    renderMySubs();
    renderUserDemand();
    switchUserTab('browse');
}

// ── BROWSE: categories → events → detail ──
function renderUserCategories() {
    const grid = document.getElementById('ucatGrid');
    if (!grid) return;
    document.getElementById('ueventGrid').style.display = 'none';
    document.getElementById('udetail').style.display = 'none';
    grid.style.display = 'grid';
    document.getElementById('ucrumb').innerHTML = '';

    grid.innerHTML = allCategories.map(cat => {
        const evCount = allEvents.filter(ev =>
            (Array.isArray(ev.categories) ? ev.categories : ['General']).includes(cat)).length;
        const sub = isCatSubscribed(cat);
        return `
            <div class="explorer-card" onclick="openUserCategory('${escapeHtml(cat)}')">
                <span class="explorer-card-icon">🏷️</span>
                <span class="explorer-card-title">${escapeHtml(cat)}</span>
                <span class="explorer-card-meta">${evCount} event${evCount !== 1 ? 's' : ''}${sub ? ' · ✓ subscribed' : ''}</span>
                <button class="btn-rsvp ${sub ? 'no' : ''}" style="margin-top:8px"
                    onclick="event.stopPropagation(); ${sub ? `unsubscribeCategory('${escapeHtml(cat)}')` : `subscribeCategory('${escapeHtml(cat)}')`}">
                    ${sub ? '🔕 Unsubscribe' : '🔔 Subscribe'}
                </button>
            </div>`;
    }).join('');
}

function openUserCategory(cat) {
    document.getElementById('ucatGrid').style.display = 'none';
    document.getElementById('udetail').style.display = 'none';
    const grid = document.getElementById('ueventGrid');
    grid.style.display = 'grid';
    document.getElementById('ucrumb').innerHTML =
        `<button class="crumb-link" onclick="renderUserCategories()">All categories</button> <span class="crumb-sep">›</span> <span class="crumb-current">${escapeHtml(cat)}</span>`;

    const evs = allEvents.filter(ev =>
        (Array.isArray(ev.categories) ? ev.categories : ['General']).includes(cat));
    if (!evs.length) { grid.innerHTML = '<p class="loading-text">No events in this category yet.</p>'; return; }

    grid.innerHTML = evs.map(ev => `
        <button class="explorer-card" onclick="openUserEvent('${escapeHtml(ev.eventId)}','${escapeHtml(cat)}')">
            <span class="explorer-card-icon">📅</span>
            <span class="explorer-card-title">${escapeHtml(ev.title)}</span>
            <span class="explorer-card-meta">${formatDate(ev.date)} · ${attendeeCounts[ev.eventId] || 0} attending</span>
        </button>`).join('');
}

function openUserEvent(id, fromCat) {
    const ev = allEvents.find(e => e.eventId === id);
    if (!ev) return;
    document.getElementById('ucatGrid').style.display = 'none';
    document.getElementById('ueventGrid').style.display = 'none';
    const box = document.getElementById('udetail');
    box.style.display = 'block';

    document.getElementById('ucrumb').innerHTML =
        `<button class="crumb-link" onclick="renderUserCategories()">All categories</button> <span class="crumb-sep">›</span> ` +
        (fromCat ? `<button class="crumb-link" onclick="openUserCategory('${escapeHtml(fromCat)}')">${escapeHtml(fromCat)}</button> <span class="crumb-sep">›</span> ` : '') +
        `<span class="crumb-current">${escapeHtml(ev.title)}</span>`;

    box.innerHTML = eventDetailCard(ev);
}

// Build a full event detail card with all attendee actions
function eventDetailCard(ev) {
    const id   = escapeHtml(ev.eventId);
    const cats = Array.isArray(ev.categories) && ev.categories.length ? ev.categories : ['General'];
    const status = ev.status || 'upcoming';
    const fb = feedbackMap[ev.eventId];
    const ratingLine = fb && fb.count
        ? `<span class="rating-stars">${'★'.repeat(Math.round(fb.avg))}${'☆'.repeat(5 - Math.round(fb.avg))}</span> <span class="rating-num">${fb.avg.toFixed(1)} (${fb.count})</span>`
        : `<span class="rating-empty">No ratings yet</span>`;

    return `
        <div class="detail-card">
            <h4 class="detail-title">${escapeHtml(ev.title)}</h4>
            <div class="detail-meta">
                <span class="status-badge status-${status}">${status}</span>
                <span>📅 ${formatDate(ev.date)}</span>
                <span>${cats.map(c => `<span class="cat-chip">${escapeHtml(c)}</span>`).join(' ')}</span>
            </div>
            ${ev.description ? `<p class="detail-desc">${escapeHtml(ev.description)}</p>` : ''}
            <div class="rating-line" style="margin-bottom:14px">${ratingLine}</div>
            ${eventActionRow(ev)}
        </div>`;
}

// Action buttons row (subscribe / RSVP / review / calendar) — re-rendered in place
function eventActionRow(ev) {
    const id     = escapeHtml(ev.eventId);
    const status = ev.status || 'upcoming';
    const saved  = isEventSaved(ev.eventId);
    const rsvp   = getRsvpStatus(ev.eventId);
    const count  = attendeeCounts[ev.eventId] || 0;

    const calBtn = parseEventDate(ev.date)
        ? `<button class="btn-cal" onclick="window.open(googleCalUrl('${id}'),'_blank')">📅 Calendar</button>` : '';

    const saveBtn = `<button class="btn-rsvp ${saved ? 'no' : ''}" onclick="toggleEventSave('${id}', this)">${saved ? '🔕 Unsubscribe' : '🔔 Subscribe to event'}</button>`;

    let rsvpBtns = '';
    if (status === 'completed') {
        rsvpBtns = `<span class="rsvp-readonly">🎟️ ${count} attended</span>`;
    } else {
        rsvpBtns =
            `<button class="rsvp-choice go ${rsvp === 'going' ? 'active' : ''}" onclick="setRsvp('${id}','going', this)">✅ Attending <span class="rsvp-count">${count}</span></button>
             <button class="rsvp-choice no ${rsvp === 'notgoing' ? 'active' : ''}" onclick="setRsvp('${id}','notgoing', this)">🚫 Not attending</button>`;
    }

    // review allowed only once attended (going) or event completed
    const canReview = rsvp === 'going' || status === 'completed';
    const reviewBtn = canReview
        ? `<button class="btn-review" onclick="openFeedbackModal('${id}')">💬 Rate & Review</button>`
        : `<button class="btn-review" disabled title="Mark yourself attending first">💬 Review (after attending)</button>`;

    return `<div class="card-actions" data-actions-for="${id}">${calBtn}${saveBtn}${rsvpBtns}${reviewBtn}</div>`;
}

// Re-render just the action row(s) for an event wherever it appears
function refreshEventActions(id) {
    const ev = allEvents.find(e => e.eventId === id);
    if (!ev) return;
    document.querySelectorAll(`[data-actions-for="${CSS.escape(id)}"]`).forEach(row => {
        row.outerHTML = eventActionRow(ev);
    });
}

// ── Subscribe / unsubscribe to a CATEGORY (real SNS emails) ──
async function subscribeCategory(cat) {
    const email = attendeeEmail();
    if (!email) return;
    try {
        const res = await fetch(`${API_BASE}/subscribe`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, category: cat })
        });
        const data = await res.json();
        alert(res.ok ? ('✓ ' + (data.message || `Subscribed to ${cat}. Check your inbox to confirm.`))
                     : ('✗ ' + (data.message || 'Failed')));
        if (res.ok) {
            const p = getProfile();
            if (!p.categories.includes(cat)) p.categories.push(cat);
            saveProfile(p);
            renderUserCategories(); renderMySubs();
        }
    } catch { alert('✗ Network error'); }
}

async function unsubscribeCategory(cat) {
    const email = attendeeEmail();
    if (!email) return;
    if (!confirm(`Stop receiving "${cat}" event emails?`)) return;
    try {
        const res = await fetch(`${API_BASE}/unsubscribe`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, category: cat })
        });
        const data = await res.json();
        alert(res.ok ? ('✓ ' + (data.message || 'Unsubscribed.')) : ('✗ ' + (data.message || 'Failed')));
        if (res.ok) {
            const p = getProfile();
            p.categories = p.categories.filter(c => c !== cat);
            saveProfile(p);
            renderUserCategories(); renderMySubs();
        }
    } catch { alert('✗ Network error'); }
}

// ── Save / remove an EVENT (local watchlist) ──
function toggleEventSave(id, btn) {
    const p = getProfile();
    if (p.events.includes(id)) p.events = p.events.filter(e => e !== id);
    else p.events.push(id);
    saveProfile(p);
    refreshEventActions(id);
    renderMySubs();
}

// ── RSVP attending / not attending ──
async function setRsvp(id, status, btn) {
    // 1) optimistic: save + repaint immediately so the choice reflects at once
    const p = getProfile();
    p.rsvp[id] = status;
    saveProfile(p);
    refreshEventActions(id);
    renderMySubs();

    // 2) persist to the backend (both 'going' and 'notgoing' are stored)
    const email = attendeeEmail();
    if (!email) return;
    try {
        const res = await fetch(`${API_BASE}/rsvp`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ eventId: id, email, status })
        });
        if (res.ok) {
            await loadAttendeeCounts();   // resync the "N attending" count
            refreshEventActions(id);
            renderUserDemand();
        }
    } catch { /* count is non-critical; UI already reflects the choice */ }
}

// ── MY SUBSCRIPTIONS ──
function renderMySubs() {
    // categories: show ALL, subscribed highlighted, each with a toggle
    const catWrap = document.getElementById('allCatList');
    if (catWrap) {
        const subbed = getProfile().categories;
        const ordered = [...allCategories].sort((a, b) =>
            (subbed.includes(b) ? 1 : 0) - (subbed.includes(a) ? 1 : 0));
        catWrap.innerHTML = ordered.map(cat => {
            const sub = subbed.includes(cat);
            return `<span class="manage-chip ${sub ? 'subbed' : ''}">
                ${sub ? '✓ ' : ''}${escapeHtml(cat)}
                <button title="${sub ? 'Unsubscribe' : 'Subscribe'}"
                    onclick="${sub ? `unsubscribeCategory('${escapeHtml(cat)}')` : `subscribeCategory('${escapeHtml(cat)}')`}">
                    ${sub ? '×' : '+'}
                </button>
            </span>`;
        }).join('');
    }

    // saved events
    const evWrap = document.getElementById('mySubEvents');
    if (evWrap) {
        const ids = getProfile().events;
        const evs = ids.map(id => allEvents.find(e => e.eventId === id)).filter(Boolean);
        evWrap.innerHTML = evs.length
            ? evs.map(ev => `<div class="detail-card" style="margin-bottom:14px">
                    <h4 class="detail-title">${escapeHtml(ev.title)}</h4>
                    <div class="detail-meta">
                        <span class="status-badge status-${ev.status || 'upcoming'}">${ev.status || 'upcoming'}</span>
                        <span>📅 ${formatDate(ev.date)}</span>
                    </div>
                    ${eventActionRow(ev)}
                </div>`).join('')
            : '<p class="loading-text">No saved events yet. Subscribe to an event from Browse.</p>';
    }
}

// ── IN DEMAND (ranked by RSVP count, public counts) ──
function renderUserDemand() {
    const wrap = document.getElementById('uDemandList');
    if (!wrap) return;
    const ranked = [...allEvents]
        .map(ev => ({ ev, count: attendeeCounts[ev.eventId] || 0 }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);

    if (!ranked.length || ranked.every(r => r.count === 0)) {
        wrap.innerHTML = '<p class="loading-text">No RSVPs yet — be the first to attend an event!</p>';
        return;
    }
    const max = ranked[0].count || 1;
    wrap.innerHTML = ranked.map((r, i) => {
        const pct = Math.round((r.count / max) * 100);
        return `<div class="demand-row">
            <span class="demand-rank">#${i + 1}</span>
            <div class="demand-main">
                <div class="demand-title">${escapeHtml(r.ev.title)}</div>
                <div class="demand-bar"><span style="width:${pct}%"></span></div>
            </div>
            <span class="demand-count">${r.count} 🎟️</span>
        </div>`;
    }).join('');
}

// ── INIT: load data in background, then resume session / show gate ──
loadCategories().finally(async () => {
    await loadEvents();
    bootstrapSession();   // organizer session re-runs initAdminDashboard itself
});
