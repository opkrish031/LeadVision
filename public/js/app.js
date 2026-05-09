const STAGES = [
  { id: 'new', name: 'New Discovery' },
  { id: 'sent', name: 'Outreach Sent' },
  { id: 'replied', name: 'Active Dialogue' },
  { id: 'interested', name: 'High Intent' },
  { id: 'negotiating', name: 'Negotiation' },
  { id: 'closed', name: 'Conversion Success' }
];

let leads = JSON.parse(localStorage.getItem('leadVision_leads')) || [];
let currentLeadId = null;
const API_BASE = '';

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
    (viewName === 'crm' && b.textContent.includes('Pipeline'))
  );
  if (btn) btn.classList.add('active');
  
  if (viewName === 'crm') renderCRM();
  else renderAllLeads();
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
    showToast('Network error during scan.');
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
          <button class="btn-ui btn-whatsapp" onclick="openWA('${lead.id}')">📲 Execute Outreach</button>
          <button class="btn-ui" onclick="openDetails('${lead.id}')">📝 Strategic Profile</button>
          <button class="btn-ui" style="flex:0; padding: 1rem;" onclick="generateForLead('${lead.id}')">⟳</button>
        </div>
      </div>
    `;
    list.appendChild(card);
  });
  updateStats();
}

async function generateForLead(id) {
  const lead = leads.find(l => l.id === id);
  const msgBox = document.getElementById(`msgbox-${id}`);
  if (msgBox) msgBox.textContent = "Synthesizing custom outreach strategy...";
  try {
    const response = await fetch(`${API_BASE}/api/generate-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead })
    });
    const data = await response.json();
    lead.message = data.message;
    if (msgBox) msgBox.textContent = lead.message;
    logActivity(id, 'AI generated hyper-personalized outreach draft.');
    saveLeads();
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
    logActivity(id, 'Outreach executed via WhatsApp.');
  }
  saveLeads();
  window.open(`https://wa.me/91${lead.phone.replace(/\D/g,'')}?text=${encodeURIComponent(lead.message)}`, '_blank');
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
}

function updateLeadStatus() {
  const lead = leads.find(l => l.id === currentLeadId);
  const newStatus = document.getElementById('statusSelect').value;
  if (lead.status !== newStatus) {
    const stageName = STAGES.find(s => s.id === newStatus).name;
    logActivity(currentLeadId, `Status evolved to: ${stageName}`);
    lead.status = newStatus;
    saveLeads();
    renderActivityLog(currentLeadId);
    showToast(`Lead moved to ${stageName}`);
  }
}

function openWAFromModal() { openWA(currentLeadId); }
function generateForLeadFromModal() { generateForLead(currentLeadId).then(() => renderActivityLog(currentLeadId)); }

function updateStats() {
  const today = new Date().toISOString().split('T')[0];
  const capturedRevenue = leads
    .filter(l => l.status === 'closed' && l.dealValue)
    .reduce((sum, l) => sum + parseFloat(l.dealValue), 0);

  document.getElementById('statTotal').textContent = leads.length;
  document.getElementById('statHot').textContent = leads.filter(l => l.hot).length;
  document.getElementById('statRevenue').textContent = `₹${capturedRevenue.toLocaleString()}`;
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
  }
}

window.onload = () => { renderAllLeads(); };
