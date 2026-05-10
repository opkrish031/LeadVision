const STAGES = [
  { id: 'new', name: 'New Discovery' },
  { id: 'sent', name: 'Outreach Sent' },
  { id: 'replied', name: 'Active Dialogue' },
  { id: 'interested', name: 'High Intent' },
  { id: 'negotiating', name: 'Negotiation' },
  { id: 'closed', name: 'Conversion Success' },
  { id: 'referral', name: 'Referral Pipeline' }
];

let leads = JSON.parse(localStorage.getItem('leadVision_leads')) || [];
let currentLeadId = null;
const API_BASE = '';

async function initLeads() {
  try {
    const res = await fetch(`${API_BASE}/api/leads/fetch`);
    const data = await res.json();
    if (data.leads && data.leads.length > 0) {
      leads = data.leads;
      localStorage.setItem('leadVision_leads', JSON.stringify(leads));
    } else {
      leads = JSON.parse(localStorage.getItem('leadVision_leads')) || [];
    }
  } catch (e) {
    leads = JSON.parse(localStorage.getItem('leadVision_leads')) || [];
  }
  renderAllLeads();
  renderDailyMission();
}

function saveLeads() {
  localStorage.setItem('leadVision_leads', JSON.stringify(leads));
  syncWithBackend();
}

async function syncWithBackend() {
  try {
    if (!leads.length) return;
    await fetch(`${API_BASE}/api/leads/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leads })
    });
  } catch (e) { console.log('Backend sync skipped'); }
}

function logActivity(leadId, action) {
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;
  if (!lead.activities) lead.activities = [];
  lead.activities.unshift({
    date: new Date().toISOString(),
    action: action
  });
  saveLeads();
}

function showView(viewName) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(b => b.classList.remove('active'));
  
  const targetView = document.getElementById(viewName + 'View');
  if (targetView) targetView.classList.add('active');
  
  const btn = Array.from(document.querySelectorAll('.nav-link')).find(b => 
    b.textContent.toLowerCase().includes(viewName) || 
    (viewName === 'hunt' && b.textContent.includes('Acquisition')) ||
    (viewName === 'crm' && b.textContent.includes('Pipeline')) ||
    (viewName === 'analytics' && b.textContent.includes('Intelligence'))
  );
  if (btn) btn.classList.add('active');
  
  if (viewName === 'crm') renderCRM();
  else if (viewName === 'analytics') renderAnalytics();
  else renderAllLeads();
}

async function renderAnalytics() {
  const container = document.getElementById('analyticsView');
  container.innerHTML = `<div style="text-align:center; padding: 4rem;"><span class="pulse-dot"></span> CALCULATING MARKET INTELLIGENCE...</div>`;
  
  try {
    const res = await fetch(`${API_BASE}/api/analytics`);
    const data = await res.json();
    
    container.innerHTML = `
      <div class="stats-row">
        <div class="stat-card" style="border-color: var(--accent);">
          <div class="stat-num">${data.styleStats.find(s=>s.name==='question')?.rate || 0}%</div>
          <div class="stat-label">Style B (Question) Reply Rate</div>
        </div>
        <div class="stat-card">
          <div class="stat-num">${data.styleStats.find(s=>s.name==='observation')?.rate || 0}%</div>
          <div class="stat-label">Style A (Observation) Reply Rate</div>
        </div>
      </div>
      
      <div class="leads-header" style="margin-top: 3rem;">
        <div class="leads-title">Sector Performance Index</div>
      </div>
      <div class="analytics-grid">
        ${data.nicheStats.map(n => `
          <div class="lead-card" style="padding: 1.5rem; display: flex; justify-content: space-between; align-items: center;">
            <div>
              <h3 style="text-transform: capitalize; margin: 0;">${n.name}s</h3>
              <p style="font-family: var(--font-mono); font-size: 0.7rem; color: var(--text-muted); margin-top: 0.5rem;">
                SENT: ${n.sent} • REPLIED: ${n.replied}
              </p>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 1.5rem; font-weight: 800; color: ${n.rate > 30 ? '#10b981' : 'var(--accent)'}">${n.rate}%</div>
              <div style="font-size: 0.6rem; color: var(--text-muted); text-transform: uppercase;">Reply Rate</div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  } catch (e) {
    container.innerHTML = `<div style="text-align:center; padding: 4rem;">INTELLIGENCE FEED UNAVAILABLE.</div>`;
  }
}

async function startHunt() {
  const niche = document.getElementById('nicheSelect').value;
  const city = document.getElementById('cityInput').value || 'Jodhpur';
  const count = parseInt(document.getElementById('countSelect').value);
  const btn = document.getElementById('huntBtn');
  
  btn.disabled = true;
  btn.innerHTML = '<span class="pulse-dot"></span> SCANNING SECTOR...';
  
  try {
    const response = await fetch(`${API_BASE}/api/hunt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ niche, city, count })
    });
    
    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.error || 'Server internal error');
    }

    const newLeads = await response.json();
    
    newLeads.forEach(nl => {
      if (!leads.find(l => l.name === nl.name)) {
        const lead = { 
          ...nl, 
          notes: '', 
          followUpDate: '', 
          activities: [{ date: new Date().toISOString(), action: 'Target identified in market scan.' }] 
        };
        leads.unshift(lead);
      }
    });

    saveLeads();
    renderAllLeads();
    updateStats();
    showToast(`Intelligence report updated with ${newLeads.length} leads.`);
  } catch (e) {
    console.error('HUNT ERROR:', e);
    showToast(`Scan failed: ${e.message}`);
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'Initiate Market Scan';
  }
}

function renderAllLeads() {
  const list = document.getElementById('leadsList');
  if (leads.length === 0) {
    list.innerHTML = `<div style="text-align:center; padding: 6rem; color: var(--text-muted); font-family:var(--font-mono); font-size: 0.8rem; letter-spacing: 0.1em;">NO TARGETS ACQUIRED. INITIATE SCAN TO BEGIN.</div>`;
    return;
  }
  list.innerHTML = '';
  leads.forEach((lead, index) => {
    const card = document.createElement('div');
    card.className = 'lead-card';
    card.innerHTML = `
      <div class="lead-body" onclick="toggleMsg('${lead.id}')">
        <div class="lead-rank">${(index + 1).toString().padStart(2, '0')}</div>
        <div class="lead-main">
          <h3>${lead.name}</h3>
          <div class="badges">
            <span class="badge ${lead.hot ? 'badge-hot' : 'badge-site'}">${lead.hot ? '🔥 High Intent' : 'Discovery'}</span>
            <span class="badge ${lead.website ? 'badge-site' : 'badge-no-site'}">${lead.website ? '🌐 Website Active' : '⚠ No Digital Presence'}</span>
            <span class="badge" style="background:rgba(255,255,255,0.03); border: 1px solid var(--border);">⭐ ${lead.rating} (${lead.reviews} Intel)</span>
          </div>
        </div>
        <div class="match-score">
          <span class="val">${lead.score}%</span>
          <span class="lbl">Match Index</span>
        </div>
      </div>
      <div class="messenger" id="msg-${lead.id}">
        <div class="msg-bubble" id="msgbox-${lead.id}">${lead.message || 'Initializing Gemini Intelligence...'}</div>
        <div class="action-row">
          <div style="display:flex; gap: 0.5rem; width: 100%;">
            <button class="btn-ui btn-whatsapp" style="flex: 2;" onclick="openWA('${lead.id}')">📲 Send A</button>
            <button class="btn-ui btn-whatsapp" style="flex: 2;" onclick="generateForLead('${lead.id}', 'question')">📲 Send B</button>
            <button class="btn-ui" style="flex: 1;" onclick="openDetails('${lead.id}')">📝 Info</button>
            <button class="btn-ui" style="flex:0; padding: 1rem;" onclick="generateForLead('${lead.id}', 'observation')">⟳</button>
          </div>
        </div>
      </div>
    `;
    list.appendChild(card);
  });
  updateStats();
}

async function generateForLead(id, style = 'observation') {
  const lead = leads.find(l => l.id === id);
  const msgBox = document.getElementById(`msgbox-${id}`);
  if (msgBox) msgBox.textContent = "Synthesizing custom outreach strategy...";
  try {
    const response = await fetch(`${API_BASE}/api/generate-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead, style })
    });
    const data = await response.json();
    lead.message = data.message;
    if (msgBox) msgBox.textContent = lead.message;
    logActivity(id, `AI generated ${style} outreach draft.`);
    saveLeads();
    
    if (style === 'question') {
      openWA(id);
    }
  } catch (e) { if (msgBox) msgBox.textContent = "Intelligence synthesis failed."; }
}

function toggleMsg(id) {
  const el = document.getElementById(`msg-${id}`);
  const lead = leads.find(l=>l.id === id);
  const allMessengers = document.querySelectorAll('.messenger');
  
  // Close others
  allMessengers.forEach(m => {
    if (m.id !== `msg-${id}`) m.classList.remove('active');
  });

  el.classList.toggle('active');
  if (el.classList.contains('active') && !lead.message) generateForLead(id);
}

function openWA(id) {
  const lead = leads.find(l => l.id === id);
  if (lead.status === 'new') { 
    lead.status = 'sent'; 
    // Auto follow-up 3 days later
    const followUp = new Date();
    followUp.setDate(followUp.getDate() + 3);
    lead.followUpDate = followUp.toISOString().split('T')[0];
    logActivity(id, 'Outreach executed. Follow-up set for 3 days.');
  }
  saveLeads();
  window.open(`https://wa.me/91${lead.phone.replace(/\D/g,'')}?text=${encodeURIComponent(lead.message)}`, '_blank');
  renderAllLeads();
  renderDailyMission();
}

function renderCRM() {
  const container = document.getElementById('crmPipeline');
  container.innerHTML = '';
  STAGES.forEach(stage => {
    const stageLeads = leads.filter(l => l.status === stage.id);
    const col = document.createElement('div');
    col.className = 'column';
    col.innerHTML = `
      <div class="column-head">
        <span class="column-title">${stage.name}</span>
        <span class="column-count">${stageLeads.length}</span>
      </div>
      <div class="column-body" id="col-${stage.id}">
        ${stageLeads.map(lead => `
          <div class="crm-card">
            <div onclick="openDetails('${lead.id}')">
              <h4 style="margin-right: 2rem;">${lead.name}</h4>
              <p>${lead.niche} • ${lead.city}</p>
              ${lead.dealValue ? `<div style="margin-top:0.5rem; color:#10b981; font-weight:700; font-size:0.8rem;">₹${parseFloat(lead.dealValue).toLocaleString()}</div>` : ''}
              <div style="margin-top:0.5rem; font-family:var(--font-mono); font-size:0.6rem; color:var(--accent);">${lead.score}% Match Index</div>
            </div>
            ${lead.status === 'sent' ? `<button class="btn-ui" style="margin-top: 1rem; font-size: 0.6rem; padding: 0.5rem;" onclick="markReplied('${lead.id}')">🎯 Log Response</button>` : ''}
            <button class="delete-lead-btn" onclick="deleteLead('${lead.id}')" title="Remove Lead">&times;</button>
          </div>
        `).join('')}
      </div>`;
    container.appendChild(col);
  });
}

function deleteLead(id) {
  if (confirm('Are you sure you want to remove this target from intelligence?')) {
    leads = leads.filter(l => l.id !== id);
    saveLeads();
    if (document.getElementById('crmView').classList.contains('active')) renderCRM();
    else renderAllLeads();
    showToast('Target removed from database.');
  }
}

function openDetails(id) {
  const lead = leads.find(l => l.id === id);
  currentLeadId = id;
  
  document.getElementById('modalTitle').textContent = lead.name;
  document.getElementById('modalScore').textContent = `${lead.score}%`;
  document.getElementById('leadNotes').value = lead.notes || '';
  document.getElementById('dealValue').value = lead.dealValue || '';
  document.getElementById('followUpDate').value = lead.followUpDate || '';
  document.getElementById('statusSelect').value = lead.status || 'new';
  
  document.getElementById('modalBusinessInfo').innerHTML = `
    <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 1rem; font-family:var(--font-mono); font-size:0.8rem;">
      <div><span style="color:var(--text-muted)">SECTOR:</span> ${lead.niche}</div>
      <div><span style="color:var(--text-muted)">REGION:</span> ${lead.city}</div>
      <div><span style="color:var(--text-muted)">RATING:</span> ${lead.rating} ⭐</div>
      <div><span style="color:var(--text-muted)">REVIEWS:</span> ${lead.reviews}</div>
      <div style="grid-column: span 2;"><span style="color:var(--text-muted)">WEB:</span> ${lead.website ? `<a href="${lead.website}" target="_blank" style="color:var(--accent)">${lead.website}</a>` : 'NOT DETECTED'}</div>
      ${lead.webIssues ? `<div style="grid-column: span 2; color:#ef4444;"><span style="color:var(--text-muted)">AUDIT:</span> ${lead.webIssues.join(', ')}</div>` : ''}
    </div>
  `;

  renderActivityLog(id);
  document.getElementById('detailsOverlay').style.display = 'flex';
}

function renderActivityLog(id) {
  const lead = leads.find(l => l.id === id);
  const logContainer = document.getElementById('activityLog');
  if (!lead.activities || lead.activities.length === 0) {
    logContainer.innerHTML = '<div style="color:var(--text-muted); font-size:0.8rem;">No activity recorded yet.</div>';
    return;
  }
  logContainer.innerHTML = lead.activities.map(act => `
    <div class="activity-item">
      <div class="activity-date">${new Date(act.date).toLocaleString()}</div>
      <div>${act.action}</div>
    </div>
  `).join('');
}

function closeDetails() { document.getElementById('detailsOverlay').style.display = 'none'; }

function saveLeadDetails() {
  const lead = leads.find(l => l.id === currentLeadId);
  const newNotes = document.getElementById('leadNotes').value;
  const newDate = document.getElementById('followUpDate').value;
  const newValue = document.getElementById('dealValue').value;
  
  if (newNotes !== lead.notes) {
    logActivity(currentLeadId, 'Team Intelligence updated: ' + (newNotes.substring(0, 30) + '...'));
  }
  if (newValue !== lead.dealValue) {
    logActivity(currentLeadId, `Strategic deal value updated to ₹${parseFloat(newValue).toLocaleString()}`);
  }
  
  lead.notes = newNotes;
  lead.followUpDate = newDate;
  lead.dealValue = newValue;
  saveLeads(); 
  showToast('Strategic data synchronized.');
  renderActivityLog(currentLeadId);
  renderDailyMission();
}

function updateLeadStatus() {
  const lead = leads.find(l => l.id === currentLeadId);
  const newStatus = document.getElementById('statusSelect').value;
  if (lead.status !== newStatus) {
    const stageName = STAGES.find(s => s.id === newStatus).name;
    logActivity(currentLeadId, `Status evolved to: ${stageName}`);
    lead.status = newStatus;
    
    // Auto follow-up if sent
    if (newStatus === 'sent' && !lead.followUpDate) {
      const followUp = new Date();
      followUp.setDate(followUp.getDate() + 3);
      lead.followUpDate = followUp.toISOString().split('T')[0];
    }

    saveLeads();
    renderActivityLog(currentLeadId);
    showToast(`Lead moved to ${stageName}`);
    renderDailyMission();
  }
}

function openWAFromModal() { openWA(currentLeadId); }
function generateForLeadFromModal() { generateForLead(currentLeadId).then(() => renderActivityLog(currentLeadId)); }

function updateStats() {
  const capturedRevenue = leads
    .filter(l => l.status === 'closed' && l.dealValue)
    .reduce((sum, l) => sum + parseFloat(l.dealValue), 0);

  document.getElementById('statTotal').textContent = leads.length;
  document.getElementById('statHot').textContent = leads.filter(l => l.hot).length;
  document.getElementById('statRevenue').textContent = `₹${capturedRevenue.toLocaleString()}`;
}

function renderDailyMission() {
  const missionBox = document.getElementById('dailyMissionBox');
  if (!missionBox) return;

  const today = new Date().toISOString().split('T')[0];
  const followUps = leads.filter(l => l.followUpDate === today && l.status !== 'closed');
  const hotLeads = leads.filter(l => l.status === 'new' && l.hot);
  const outreachesToday = leads.filter(l => {
    const sentActivity = l.activities?.find(a => a.action.includes('Outreach executed') && a.date.startsWith(today));
    return !!sentActivity;
  }).length;

  missionBox.innerHTML = `
    <div class="mission-header">
      <span>TODAY'S MISSION</span>
      <span>${new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span>
    </div>
    <div class="mission-body">
      ${followUps.length > 0 ? `<div class="mission-item">📤 Follow up with: ${followUps[0].name} ${followUps.length > 1 ? `(+${followUps.length - 1} more)` : ''}</div>` : '<div class="mission-item" style="color:var(--text-muted)">✅ No follow-ups due today</div>'}
      ${hotLeads.length > 0 ? `<div class="mission-item">🔥 ${hotLeads.length} hot leads waiting for first message</div>` : ''}
      <div class="mission-item" style="margin-top:0.5rem; font-weight:700;">🎯 Goal: 5 outreaches today · ${outreachesToday} done</div>
    </div>
  `;
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3000);
}

function exportCSV() {
  if (!leads.length) return showToast('No data to export.');
  const headers = ['Name', 'Niche', 'City', 'Score', 'Hot', 'Website', 'Rating', 'Reviews', 'Status', 'Notes'];
  const rows = leads.map(l => [
    l.name, l.niche, l.city, l.score, l.hot, l.website || '', l.rating, l.reviews, l.status, (l.notes || '').replace(/,/g, ';')
  ]);
  let csvContent = "data:text/csv;charset=utf-8," + headers.join(",") + "\n" + rows.map(e => e.join(",")).join("\n");
  const link = document.createElement("a");
  link.setAttribute("href", encodeURI(csvContent));
  link.setAttribute("download", `leadVision_intel_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
}

function clearLeads() {
  if (confirm('CAUTION: This will purge all discovered intelligence. Proceed?')) {
    leads = [];
    saveLeads();
    renderAllLeads();
    showToast('Intelligence database purged.');
    renderDailyMission();
  }
}

window.onload = () => { initLeads(); };
