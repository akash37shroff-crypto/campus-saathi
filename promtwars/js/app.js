import {
  DAYS,
  loadState,
  saveState,
  resetState,
  getAttendanceStats,
  getOverallAttendance,
  getOffsetDateISO,
  getTodayDayShort,
  uid
} from './data.js';
import { checkBackendHealth, generateSaathiReply } from './ai.js';

let state = loadState();
let currentSection = 'dashboard';
let timetableMode = 'week'; // 'week' | 'day'
let selectedTimetableDay = DAYS.includes(getTodayDayShort()) ? getTodayDayShort() : 'Mon';

let plannerFilters = {
  status: 'all',
  subjectId: 'all',
  priority: 'all',
  search: ''
};

let resourceFilter = {
  category: 'All',
  search: ''
};

let aiPermissions = {
  planner: true,
  attendance: true,
  timetable: true
};

// Focus timer runtime
let timerState = {
  minutesPreset: 25,
  mode: 'Focus',
  secondsLeft: 25 * 60,
  running: false,
  intervalId: null,
  taskTitle: 'General Deep Study Session'
};

// ============================================================================
// Utilities & Escaping
// ============================================================================

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRichText(raw) {
  const safe = esc(raw);
  return safe
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}

function getSubject(subjectId) {
  return state.subjects.find((s) => s.id === subjectId) || {
    id: subjectId,
    code: 'GEN',
    name: 'General',
    instructor: 'Faculty',
    color: '#4f46e5'
  };
}

function showToast(message) {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3200);
}

function commitState() {
  saveState(state);
  renderAll();
}

// ============================================================================
// Navigation & Theme
// ============================================================================

const SECTION_META = {
  dashboard: { title: 'Student Dashboard', subtitle: 'Your Human-AI academic command center' },
  assistant: { title: 'Saathi AI Assistant', subtitle: 'Transparent, human-in-the-loop study co-pilot' },
  planner: { title: 'Study Planner', subtitle: 'Subjects, assignments, and AI study scheduling' },
  timetable: { title: 'Class Timetable', subtitle: 'Weekly schedule with one-tap attendance logging' },
  attendance: { title: 'Attendance Tracker', subtitle: 'Live percentages and recovery math' },
  resources: { title: 'Student Resources', subtitle: 'Notes, cheat sheets, tools, and saved links' }
};

function navigateTo(section) {
  if (!SECTION_META[section]) return;
  currentSection = section;

  document.querySelectorAll('.view-section').forEach((el) => {
    el.classList.toggle('active', el.id === `section-${section}`);
  });

  document.querySelectorAll('.nav-item').forEach((btn) => {
    const active = btn.dataset.section === section;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  document.querySelectorAll('.mobile-nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.section === section);
  });

  document.getElementById('page-title').textContent = SECTION_META[section].title;
  document.getElementById('page-subtitle').textContent = SECTION_META[section].subtitle;

  closeMobileSidebar();
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.theme);
  const isDark = state.theme === 'dark';
  document.getElementById('theme-icon-moon').classList.toggle('hidden', isDark);
  document.getElementById('theme-icon-sun').classList.toggle('hidden', !isDark);
  document.getElementById('theme-label').textContent = isDark ? 'Light Mode' : 'Dark Mode';
}

function openMobileSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-backdrop').classList.add('open');
}

function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-backdrop').classList.remove('open');
}

// ============================================================================
// Modal System
// ============================================================================

function openModal(title, htmlContent, onBind) {
  const overlay = document.getElementById('modal-overlay');
  document.getElementById('modal-title').textContent = title;
  const body = document.getElementById('modal-body');
  body.innerHTML = htmlContent;
  overlay.classList.remove('hidden');
  if (onBind) onBind(body);
  const firstInput = body.querySelector('input, select, textarea, button');
  if (firstInput) firstInput.focus();
}

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
  document.getElementById('modal-body').innerHTML = '';
}

// ============================================================================
// Profile, Notifications & Sidebar Badges
// ============================================================================

function renderSidebarAndAlerts() {
  const { name, program, semester } = state.profile;
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0].toUpperCase())
    .join('');

  document.getElementById('student-avatar').textContent = initials || 'ST';
  document.getElementById('student-name').textContent = name;
  document.getElementById('student-meta').textContent = `${program} • ${semester}`;

  const pendingCount = state.tasks.filter((t) => !t.completed).length;
  document.getElementById('nav-pending-count').textContent = pendingCount;

  const atRiskSubjects = state.subjects.filter(
    (s) => getAttendanceStats(s, state.attendanceTarget).pct < state.attendanceTarget
  );
  const alertBadge = document.getElementById('nav-attendance-alert');
  alertBadge.classList.toggle('hidden', atRiskSubjects.length === 0);
  if (atRiskSubjects.length > 0) alertBadge.textContent = atRiskSubjects.length;

  // Notifications list
  const alerts = [];
  atRiskSubjects.forEach((s) => {
    const st = getAttendanceStats(s, state.attendanceTarget);
    alerts.push({
      type: st.status === 'danger' ? 'danger' : 'warning',
      title: `${s.name} attendance at ${st.pct}%`,
      desc: st.advice,
      target: 'attendance'
    });
  });

  const todayISO = getOffsetDateISO(0);
  const tomorrowISO = getOffsetDateISO(1);
  state.tasks
    .filter((t) => !t.completed && t.dueDate <= tomorrowISO)
    .forEach((t) => {
      alerts.push({
        type: t.dueDate <= todayISO ? 'danger' : 'warning',
        title: `Due ${t.dueDate === todayISO ? 'Today' : t.dueDate < todayISO ? 'Overdue' : 'Tomorrow'}: ${t.title}`,
        desc: `${getSubject(t.subjectId).name} • ${t.priority} Priority`,
        target: 'planner'
      });
    });

  document.getElementById('notif-dot').classList.toggle('hidden', alerts.length === 0);
  document.getElementById('notif-count-label').textContent = `${alerts.length} alert${alerts.length === 1 ? '' : 's'}`;

  const notifList = document.getElementById('notifications-list');
  if (alerts.length === 0) {
    notifList.innerHTML = '<div class="empty-state">All caught up! No urgent academic alerts.</div>';
  } else {
    notifList.innerHTML = alerts
      .map(
        (a) => `
      <div class="notif-item ${a.type}" data-jump="${a.target}">
        <strong>${esc(a.title)}</strong>
        <div class="muted-text" style="font-size:0.76rem;margin-top:2px;">${esc(a.desc)}</div>
      </div>`
      )
      .join('');
    notifList.querySelectorAll('[data-jump]').forEach((el) => {
      el.addEventListener('click', () => {
        document.getElementById('notifications-popover').classList.add('hidden');
        navigateTo(el.dataset.jump);
      });
    });
  }
}

// ============================================================================
// 1. Dashboard Rendering & Focus Timer
// ============================================================================

function renderDashboard() {
  const hour = new Date().getHours();
  const timeGreet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = state.profile.name.split(' ')[0];
  document.getElementById('greeting-heading').textContent = `${timeGreet}, ${firstName}!`;

  const overallAtt = getOverallAttendance(state.subjects);
  const atRisk = state.subjects.filter(
    (s) => getAttendanceStats(s, state.attendanceTarget).pct < state.attendanceTarget
  );
  const pendingTasks = state.tasks.filter((t) => !t.completed);
  const completedTasks = state.tasks.filter((t) => t.completed);
  const highPriorityPending = pendingTasks.filter((t) => t.priority === 'High');

  const todayDay = getTodayDayShort();
  const todayClasses = state.timetable
    .filter((c) => c.day === todayDay)
    .sort((a, b) => a.start.localeCompare(b.start));

  // Dynamic Human-AI Briefing Summary
  const briefingParts = [];
  if (todayClasses.length > 0) {
    briefingParts.push(`You have ${todayClasses.length} class${todayClasses.length > 1 ? 'es' : ''} scheduled today (${todayDay})`);
  } else {
    briefingParts.push(`No classes scheduled today (${todayDay})`);
  }
  if (highPriorityPending.length > 0) {
    briefingParts.push(`${highPriorityPending.length} high-priority task${highPriorityPending.length > 1 ? 's' : ''} awaiting action`);
  }
  if (atRisk.length > 0) {
    briefingParts.push(`watch attendance in ${atRisk.map((s) => s.code).join(', ')} (below ${state.attendanceTarget}%)`);
  } else {
    briefingParts.push(`all subjects are safely above ${state.attendanceTarget}% attendance`);
  }
  document.getElementById('ai-briefing-summary').textContent = briefingParts.join(' • ') + '.';

  // KPIs
  document.getElementById('kpi-attendance').textContent = `${overallAtt}%`;
  document.getElementById('kpi-attendance-sub').textContent =
    atRisk.length > 0 ? `${atRisk.length} subject(s) below ${state.attendanceTarget}%` : `All subjects ≥ ${state.attendanceTarget}%`;

  document.getElementById('kpi-tasks').textContent = `${completedTasks.length} / ${state.tasks.length}`;
  document.getElementById('kpi-tasks-sub').textContent = `${highPriorityPending.length} high priority pending`;

  document.getElementById('kpi-classes').textContent = String(todayClasses.length);
  document.getElementById('kpi-classes-sub').textContent =
    todayClasses.length > 0 ? `Next: ${getSubject(todayClasses[0].subjectId).code} at ${todayClasses[0].start}` : 'Free day for deep study';

  document.getElementById('kpi-focus').textContent = `${state.focusMinutes}m`;

  // Today's Schedule Snapshot
  document.getElementById('today-date-label').textContent = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric'
  });

  const schedList = document.getElementById('dashboard-schedule-list');
  if (todayClasses.length === 0) {
    schedList.innerHTML = `<div class="empty-state">No classes on ${todayDay}. Great time for your Study Planner!</div>`;
  } else {
    schedList.innerHTML = todayClasses
      .map((slot) => {
        const sub = getSubject(slot.subjectId);
        return `
        <div class="schedule-row">
          <div class="schedule-time">${esc(slot.start)} – ${esc(slot.end)}</div>
          <div class="schedule-info">
            <div class="schedule-title">${esc(sub.name)}</div>
            <div class="schedule-meta">${esc(slot.type)} • Room ${esc(slot.room)}</div>
          </div>
          <span class="chip chip-indigo">${esc(sub.code)}</span>
        </div>`;
      })
      .join('');
  }

  // Priority Tasks Queue
  const dashTasks = document.getElementById('dashboard-tasks-list');
  const sortedPending = [...pendingTasks].sort((a, b) => {
    const pw = { High: 0, Medium: 1, Low: 2 };
    return pw[a.priority] - pw[b.priority] || a.dueDate.localeCompare(b.dueDate);
  });

  if (sortedPending.length === 0) {
    dashTasks.innerHTML = '<div class="empty-state">All study tasks completed! Add a new task anytime.</div>';
  } else {
    dashTasks.innerHTML = sortedPending
      .slice(0, 4)
      .map((t) => {
        const sub = getSubject(t.subjectId);
        const prioClass = t.priority === 'High' ? 'chip-danger' : t.priority === 'Medium' ? 'chip-warning' : 'chip-teal';
        return `
        <div class="mini-task-row">
          <input type="checkbox" class="task-checkbox" data-toggle-task="${esc(t.id)}" aria-label="Mark ${esc(t.title)} complete" />
          <div class="mini-task-info">
            <div class="mini-task-title">${esc(t.title)}</div>
            <div class="mini-task-meta">${esc(sub.code)} • Due ${esc(t.dueDate)} • ${t.estHours}h</div>
          </div>
          <span class="chip ${prioClass}">${esc(t.priority)}</span>
          <button class="icon-btn small" data-focus-task="${esc(t.id)}" title="Start Focus Timer for this task" aria-label="Start focus timer">▶</button>
        </div>`;
      })
      .join('');

    dashTasks.querySelectorAll('[data-toggle-task]').forEach((cb) => {
      cb.addEventListener('change', () => toggleTaskCompletion(cb.dataset.toggleTask));
    });
    dashTasks.querySelectorAll('[data-focus-task]').forEach((btn) => {
      btn.addEventListener('click', () => startFocusForTask(btn.dataset.focusTask));
    });
  }

  // Attendance Health Mini
  const attMini = document.getElementById('dashboard-attendance-list');
  attMini.innerHTML = state.subjects
    .map((s) => {
      const st = getAttendanceStats(s, state.attendanceTarget);
      return `
      <div>
        <div class="att-mini-head">
          <span>${esc(s.name)}</span>
          <span>${st.pct}% (${s.attended}/${s.total})</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${st.status}" style="width: ${Math.min(100, st.pct)}%"></div>
        </div>
      </div>`;
    })
    .join('');
}

function updateTimerDisplay() {
  const mins = String(Math.floor(timerState.secondsLeft / 60)).padStart(2, '0');
  const secs = String(timerState.secondsLeft % 60).padStart(2, '0');
  document.getElementById('timer-display').textContent = `${mins}:${secs}`;
  document.getElementById('focus-mode-chip').textContent = `${timerState.mode} • ${timerState.minutesPreset}m`;
  document.getElementById('focus-task-label').textContent = timerState.taskTitle;
  document.getElementById('timer-start-btn').textContent = timerState.running ? 'Pause Session' : 'Start Session';
}

function startFocusForTask(taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;
  timerState.taskTitle = task.title;
  if (timerState.running) {
    clearInterval(timerState.intervalId);
    timerState.running = false;
  }
  timerState.minutesPreset = 25;
  timerState.mode = 'Focus';
  timerState.secondsLeft = 25 * 60;
  navigateTo('dashboard');
  updateTimerDisplay();
  toggleTimerRunning();
  showToast(`Focus timer started for "${task.title}"`);
}

function toggleTimerRunning() {
  if (timerState.running) {
    clearInterval(timerState.intervalId);
    timerState.running = false;
    updateTimerDisplay();
    return;
  }

  timerState.running = true;
  updateTimerDisplay();
  timerState.intervalId = setInterval(() => {
    if (timerState.secondsLeft <= 1) {
      clearInterval(timerState.intervalId);
      timerState.running = false;
      if (timerState.mode !== 'Break') {
        state.focusMinutes += timerState.minutesPreset;
        commitState();
        showToast(`Great session! +${timerState.minutesPreset} focus minutes logged.`);
      } else {
        showToast('Break complete! Ready for your next focus block.');
      }
      timerState.secondsLeft = timerState.minutesPreset * 60;
      updateTimerDisplay();
      return;
    }
    timerState.secondsLeft -= 1;
    updateTimerDisplay();
  }, 1000);
}

// ============================================================================
// 2. AI Chat Assistant Rendering & Interaction
// ============================================================================

function renderChat() {
  const sharedCount = Object.values(aiPermissions).filter(Boolean).length;
  document.getElementById('chat-context-badge').textContent = `${sharedCount} context${sharedCount === 1 ? '' : 's'} shared`;

  const container = document.getElementById('chat-messages');
  container.innerHTML = state.chatHistory
    .map((msg) => {
      const actionHtml =
        msg.action && msg.action.type === 'add_task'
          ? `
          <div class="chat-action-card">
            <div>
              <strong>Suggested Task:</strong> ${esc(msg.action.payload.title)}
              <div class="muted-text" style="font-size:0.76rem;">
                ${esc(getSubject(msg.action.payload.subjectId).name)} • ${esc(msg.action.payload.priority)} • Due ${esc(msg.action.payload.dueDate)}
              </div>
            </div>
            <button class="btn btn-sm ${msg.action.applied ? 'btn-secondary' : 'btn-primary'}" data-apply-action="${esc(msg.id)}" ${msg.action.applied ? 'disabled' : ''}>
              ${msg.action.applied ? '✓ Added' : esc(msg.action.label)}
            </button>
          </div>`
          : '';

      const feedbackHtml =
        msg.role === 'assistant'
          ? `
          <div class="msg-actions">
            <span class="msg-time">${esc(msg.timestamp)}</span>
            <button class="msg-feedback-btn ${msg.feedback === 'up' ? 'active' : ''}" data-fb-id="${esc(msg.id)}" data-fb="up" aria-label="Helpful response">👍 Helpful</button>
            <button class="msg-feedback-btn ${msg.feedback === 'down' ? 'active' : ''}" data-fb-id="${esc(msg.id)}" data-fb="down" aria-label="Needs improvement">👎</button>
            <button class="msg-feedback-btn" data-copy-msg="${esc(msg.id)}">Copy</button>
          </div>`
          : `<div class="msg-actions"><span class="msg-time">${esc(msg.timestamp)}</span></div>`;

      return `
      <div class="msg-row ${msg.role}">
        <div class="msg-bubble"><div class="msg-text">${formatRichText(msg.text)}</div>${actionHtml}</div>
        ${feedbackHtml}
      </div>`;
    })
    .join('');

  container.scrollTop = container.scrollHeight;

  container.querySelectorAll('[data-fb-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = state.chatHistory.find((x) => x.id === btn.dataset.fbId);
      if (!m) return;
      m.feedback = m.feedback === btn.dataset.fb ? null : btn.dataset.fb;
      commitState();
    });
  });

  container.querySelectorAll('[data-copy-msg]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const m = state.chatHistory.find((x) => x.id === btn.dataset.copyMsg);
      if (!m) return;
      try {
        await navigator.clipboard.writeText(m.text);
        showToast('Copied AI response to clipboard');
      } catch {
        showToast('Copy not supported in this browser context');
      }
    });
  });

  container.querySelectorAll('[data-apply-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = state.chatHistory.find((x) => x.id === btn.dataset.applyAction);
      if (!m || !m.action || m.action.applied) return;
      const p = m.action.payload;
      state.tasks.unshift({
        id: uid('tsk'),
        title: p.title,
        subjectId: p.subjectId,
        priority: p.priority,
        dueDate: p.dueDate,
        estHours: p.estHours,
        completed: false,
        notes: p.notes
      });
      m.action.applied = true;
      commitState();
      showToast(`Added "${p.title}" to Study Planner!`);
    });
  });
}

async function handleSendChat(text) {
  const clean = text.trim();
  if (!clean) return;

  const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  state.chatHistory.push({
    id: uid('msg'),
    role: 'user',
    text: clean,
    timestamp: nowLabel
  });
  renderChat();

  const sendBtn = document.getElementById('chat-send-btn');
  sendBtn.disabled = true;

  const reply = await generateSaathiReply(clean, state, aiPermissions);
  state.chatHistory.push({
    id: uid('msg'),
    role: 'assistant',
    text: reply.text,
    timestamp: `${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • ${reply.source}`,
    feedback: null,
    action: reply.action
  });

  sendBtn.disabled = false;
  commitState();
}

// ============================================================================
// 3. Study Planner Rendering & Actions
// ============================================================================

function toggleTaskCompletion(taskId) {
  const t = state.tasks.find((x) => x.id === taskId);
  if (!t) return;
  t.completed = !t.completed;
  commitState();
  showToast(t.completed ? `Completed "${t.title}"` : `Reopened "${t.title}"`);
}

function renderPlanner() {
  // Subjects Grid
  const subjectsGrid = document.getElementById('subjects-grid');
  subjectsGrid.innerHTML = state.subjects
    .map((s) => {
      const subTasks = state.tasks.filter((t) => t.subjectId === s.id);
      const done = subTasks.filter((t) => t.completed).length;
      const pct = subTasks.length ? Math.round((done / subTasks.length) * 100) : 0;
      return `
      <article class="subject-card" style="border-top-color:${esc(s.color)}">
        <div class="subject-card-head">
          <div>
            <div class="subject-code">${esc(s.code)}</div>
            <div class="subject-title">${esc(s.name)}</div>
          </div>
          <button class="icon-btn small" data-del-subject="${esc(s.id)}" title="Delete subject" aria-label="Delete ${esc(s.name)}">✕</button>
        </div>
        <div class="muted-text" style="font-size:0.78rem;">${esc(s.instructor)}</div>
        <div class="att-mini-head" style="margin-top:4px;font-size:0.77rem;">
          <span>${done}/${subTasks.length} tasks done</span>
          <span>${pct}%</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill safe" style="width:${pct}%;background:${esc(s.color)}"></div>
        </div>
      </article>`;
    })
    .join('');

  subjectsGrid.querySelectorAll('[data-del-subject]').forEach((btn) => {
    btn.addEventListener('click', () => confirmDeleteSubject(btn.dataset.delSubject));
  });

  // Populate Subject Filter dropdown
  const subSelect = document.getElementById('planner-subject-filter');
  const prevVal = plannerFilters.subjectId;
  subSelect.innerHTML =
    '<option value="all">All Subjects</option>' +
    state.subjects.map((s) => `<option value="${esc(s.id)}">${esc(s.code)} — ${esc(s.name)}</option>`).join('');
  subSelect.value = state.subjects.some((s) => s.id === prevVal) ? prevVal : 'all';

  // Filtered Tasks
  const filtered = state.tasks
    .filter((t) => {
      if (plannerFilters.status === 'pending' && t.completed) return false;
      if (plannerFilters.status === 'completed' && !t.completed) return false;
      if (plannerFilters.subjectId !== 'all' && t.subjectId !== plannerFilters.subjectId) return false;
      if (plannerFilters.priority !== 'all' && t.priority !== plannerFilters.priority) return false;
      if (plannerFilters.search) {
        const q = plannerFilters.search.toLowerCase();
        const subName = getSubject(t.subjectId).name.toLowerCase();
        if (!t.title.toLowerCase().includes(q) && !t.notes.toLowerCase().includes(q) && !subName.includes(q)) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => Number(a.completed) - Number(b.completed) || a.dueDate.localeCompare(b.dueDate));

  const listEl = document.getElementById('planner-tasks-list');
  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="empty-state">No matching tasks found. Try adjusting filters or add a new task!</div>';
    return;
  }

  listEl.innerHTML = filtered
    .map((t) => {
      const sub = getSubject(t.subjectId);
      const prioClass = t.priority === 'High' ? 'chip-danger' : t.priority === 'Medium' ? 'chip-warning' : 'chip-teal';
      return `
      <div class="task-card ${t.completed ? 'completed' : ''}">
        <div class="task-left">
          <input type="checkbox" class="task-checkbox" ${t.completed ? 'checked' : ''} data-planner-toggle="${esc(t.id)}" aria-label="Toggle ${esc(t.title)}" />
          <div>
            <div class="task-card-title">${esc(t.title)}</div>
            ${t.notes ? `<div class="task-card-notes">${esc(t.notes)}</div>` : ''}
            <div class="task-meta-row">
              <span class="chip chip-indigo">${esc(sub.code)} • ${esc(sub.name)}</span>
              <span class="chip ${prioClass}">${esc(t.priority)}</span>
              <span class="muted-text" style="font-size:0.78rem;">Due: ${esc(t.dueDate)} • Est. ${t.estHours}h</span>
            </div>
          </div>
        </div>
        <div class="task-actions">
          <button class="btn btn-secondary btn-sm" data-planner-focus="${esc(t.id)}" title="Focus Timer">Focus</button>
          <button class="icon-btn small" data-planner-edit="${esc(t.id)}" title="Edit task" aria-label="Edit task">✎</button>
          <button class="icon-btn small" data-planner-del="${esc(t.id)}" title="Delete task" aria-label="Delete task">🗑</button>
        </div>
      </div>`;
    })
    .join('');

  listEl.querySelectorAll('[data-planner-toggle]').forEach((cb) => {
    cb.addEventListener('change', () => toggleTaskCompletion(cb.dataset.plannerToggle));
  });
  listEl.querySelectorAll('[data-planner-focus]').forEach((btn) => {
    btn.addEventListener('click', () => startFocusForTask(btn.dataset.plannerFocus));
  });
  listEl.querySelectorAll('[data-planner-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openTaskModal(btn.dataset.plannerEdit));
  });
  listEl.querySelectorAll('[data-planner-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tasks = state.tasks.filter((x) => x.id !== btn.dataset.plannerDel);
      commitState();
      showToast('Task removed');
    });
  });
}

function generateAIStudyScheduleBanner() {
  const pending = state.tasks.filter((t) => !t.completed);
  const banner = document.getElementById('ai-plan-banner');
  const content = document.getElementById('ai-plan-content');

  if (pending.length === 0) {
    showToast('No pending tasks to schedule!');
    return;
  }

  const pWeight = { High: 0, Medium: 1, Low: 2 };
  const ranked = [...pending]
    .sort((a, b) => pWeight[a.priority] - pWeight[b.priority] || a.dueDate.localeCompare(b.dueDate))
    .slice(0, 3);

  const slots = ['Block 1 • 5:00 PM – 6:30 PM', 'Block 2 • 7:00 PM – 8:15 PM', 'Block 3 • Tomorrow Morning'];
  content.innerHTML = ranked
    .map((t, i) => {
      const sub = getSubject(t.subjectId);
      return `
      <div class="ai-plan-slot">
        <div class="chip chip-teal" style="margin-bottom:6px;">${slots[i]}</div>
        <div style="font-weight:700;font-size:0.92rem;">${esc(t.title)}</div>
        <div class="muted-text" style="font-size:0.78rem;margin:4px 0 8px;">${esc(sub.name)} • ${esc(t.priority)} Priority • ${t.estHours}h</div>
        <button class="btn btn-sm btn-secondary" data-plan-focus="${esc(t.id)}">Start Focus Session</button>
      </div>`;
    })
    .join('');

  content.querySelectorAll('[data-plan-focus]').forEach((btn) => {
    btn.addEventListener('click', () => startFocusForTask(btn.dataset.planFocus));
  });

  banner.classList.remove('hidden');
  showToast('Saathi generated your prioritized study blocks!');
}

function openSubjectModal() {
  openModal(
    'Add New Subject',
    `<form id="subject-form" class="form-grid">
      <div class="form-row-2">
        <div class="form-field">
          <label for="sub-code">Subject Code</label>
          <input id="sub-code" required placeholder="e.g. CS506" />
        </div>
        <div class="form-field">
          <label for="sub-color">Tag Color</label>
          <input id="sub-color" type="color" value="#4f46e5" />
        </div>
      </div>
      <div class="form-field">
        <label for="sub-name">Subject Name</label>
        <input id="sub-name" required placeholder="e.g. Distributed Systems" />
      </div>
      <div class="form-field">
        <label for="sub-inst">Instructor</label>
        <input id="sub-inst" placeholder="e.g. Dr. Ananya Rao" />
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="modal-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Subject</button>
      </div>
    </form>`,
    (body) => {
      body.querySelector('#modal-cancel').addEventListener('click', closeModal);
      body.querySelector('#subject-form').addEventListener('submit', (e) => {
        e.preventDefault();
        state.subjects.push({
          id: uid('sub'),
          code: body.querySelector('#sub-code').value.trim().toUpperCase(),
          name: body.querySelector('#sub-name').value.trim(),
          instructor: body.querySelector('#sub-inst').value.trim() || 'Faculty',
          color: body.querySelector('#sub-color').value,
          attended: 0,
          total: 0
        });
        closeModal();
        commitState();
        showToast('Subject added to planner & attendance tracker');
      });
    }
  );
}

function confirmDeleteSubject(subjectId) {
  if (state.subjects.length <= 1) {
    showToast('Keep at least one subject in your workspace.');
    return;
  }
  const sub = getSubject(subjectId);
  openModal(
    'Delete Subject?',
    `<p class="muted-text">Remove <strong>${esc(sub.name)} (${esc(sub.code)})</strong>? Associated tasks and timetable slots will also be removed.</p>
     <div class="modal-actions">
       <button class="btn btn-secondary" id="cancel-del-sub">Cancel</button>
       <button class="btn btn-primary" style="background:var(--danger)" id="confirm-del-sub">Delete</button>
     </div>`,
    (body) => {
      body.querySelector('#cancel-del-sub').addEventListener('click', closeModal);
      body.querySelector('#confirm-del-sub').addEventListener('click', () => {
        state.subjects = state.subjects.filter((s) => s.id !== subjectId);
        state.tasks = state.tasks.filter((t) => t.subjectId !== subjectId);
        state.timetable = state.timetable.filter((c) => c.subjectId !== subjectId);
        closeModal();
        commitState();
        showToast(`Deleted ${sub.name}`);
      });
    }
  );
}

function openTaskModal(editTaskId = null) {
  const existing = editTaskId ? state.tasks.find((t) => t.id === editTaskId) : null;
  const subjectOptions = state.subjects
    .map(
      (s) =>
        `<option value="${esc(s.id)}" ${existing && existing.subjectId === s.id ? 'selected' : ''}>${esc(s.code)} — ${esc(s.name)}</option>`
    )
    .join('');

  openModal(
    existing ? 'Edit Study Task' : 'New Study Task',
    `<form id="task-form" class="form-grid">
      <div class="form-field">
        <label for="task-title">Task Title</label>
        <input id="task-title" required value="${existing ? esc(existing.title) : ''}" placeholder="e.g. Complete OS Lab Assignment" />
      </div>
      <div class="form-row-2">
        <div class="form-field">
          <label for="task-subject">Subject</label>
          <select id="task-subject">${subjectOptions}</select>
        </div>
        <div class="form-field">
          <label for="task-priority">Priority</label>
          <select id="task-priority">
            <option ${existing?.priority === 'High' ? 'selected' : ''}>High</option>
            <option ${!existing || existing?.priority === 'Medium' ? 'selected' : ''}>Medium</option>
            <option ${existing?.priority === 'Low' ? 'selected' : ''}>Low</option>
          </select>
        </div>
      </div>
      <div class="form-row-2">
        <div class="form-field">
          <label for="task-due">Due Date</label>
          <input id="task-due" type="date" required value="${existing ? esc(existing.dueDate) : getOffsetDateISO(1)}" />
        </div>
        <div class="form-field">
          <label for="task-hours">Estimated Hours</label>
          <input id="task-hours" type="number" step="0.5" min="0.5" max="20" value="${existing ? existing.estHours : 1.5}" />
        </div>
      </div>
      <div class="form-field">
        <label for="task-notes">Notes (optional)</label>
        <textarea id="task-notes" rows="2" placeholder="Chapters, deliverables, or links...">${existing ? esc(existing.notes) : ''}</textarea>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="modal-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${existing ? 'Update Task' : 'Create Task'}</button>
      </div>
    </form>`,
    (body) => {
      body.querySelector('#modal-cancel').addEventListener('click', closeModal);
      body.querySelector('#task-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const payload = {
          title: body.querySelector('#task-title').value.trim(),
          subjectId: body.querySelector('#task-subject').value,
          priority: body.querySelector('#task-priority').value,
          dueDate: body.querySelector('#task-due').value,
          estHours: Number(body.querySelector('#task-hours').value) || 1,
          notes: body.querySelector('#task-notes').value.trim()
        };
        if (existing) {
          Object.assign(existing, payload);
          showToast('Task updated');
        } else {
          state.tasks.unshift({ id: uid('tsk'), completed: false, ...payload });
          showToast('New study task added');
        }
        closeModal();
        commitState();
      });
    }
  );
}

// ============================================================================
// 4. Timetable Rendering & Actions
// ============================================================================

function renderTimetable() {
  const today = getTodayDayShort();
  const dayTabs = document.getElementById('timetable-day-tabs');
  dayTabs.classList.toggle('hidden', timetableMode === 'week');
  dayTabs.innerHTML = DAYS.map(
    (d) => `<button class="chip-btn ${d === selectedTimetableDay ? 'active' : ''}" data-tt-day="${d}">${d}${d === today ? ' (Today)' : ''}</button>`
  ).join('');

  dayTabs.querySelectorAll('[data-tt-day]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedTimetableDay = btn.dataset.ttDay;
      renderTimetable();
    });
  });

  const container = document.getElementById('timetable-container');

  if (timetableMode === 'week') {
    container.innerHTML = `<div class="timetable-grid">${DAYS.map((day) => {
      const slots = state.timetable
        .filter((s) => s.day === day)
        .sort((a, b) => a.start.localeCompare(b.start));
      return `
      <div class="tt-day-col ${day === today ? 'today' : ''}">
        <div class="tt-day-header">
          <span>${day}</span>
          ${day === today ? '<span class="chip chip-indigo">Today</span>' : `<span class="muted-text" style="font-size:0.75rem;">${slots.length} cls</span>`}
        </div>
        ${
          slots.length === 0
            ? '<div class="muted-text" style="font-size:0.8rem;padding:12px 4px;">No classes</div>'
            : slots
                .map((slot) => {
                  const sub = getSubject(slot.subjectId);
                  return `
                  <div class="tt-slot-card" style="border-left-color:${esc(sub.color)}" data-slot-id="${esc(slot.id)}">
                    <div class="tt-slot-time">${esc(slot.start)} – ${esc(slot.end)}</div>
                    <div class="tt-slot-title">${esc(sub.name)}</div>
                    <div class="tt-slot-meta">${esc(slot.type)} • ${esc(slot.room)}</div>
                  </div>`;
                })
                .join('')
        }
      </div>`;
    }).join('')}</div>`;
  } else {
    const slots = state.timetable
      .filter((s) => s.day === selectedTimetableDay)
      .sort((a, b) => a.start.localeCompare(b.start));
    container.innerHTML =
      slots.length === 0
        ? `<div class="card empty-state">No classes scheduled for ${selectedTimetableDay}. Click "+ Add Class Slot" to add one.</div>`
        : `<div class="tt-day-list">${slots
            .map((slot) => {
              const sub = getSubject(slot.subjectId);
              return `
              <div class="tt-slot-card card" style="border-left-color:${esc(sub.color)}" data-slot-id="${esc(slot.id)}">
                <div class="tt-slot-time">${esc(slot.day)} • ${esc(slot.start)} – ${esc(slot.end)}</div>
                <div class="tt-slot-title">${esc(sub.name)} (${esc(sub.code)})</div>
                <div class="tt-slot-meta">${esc(slot.type)} • Room ${esc(slot.room)} • ${esc(sub.instructor)}</div>
              </div>`;
            })
            .join('')}</div>`;
  }

  container.querySelectorAll('[data-slot-id]').forEach((card) => {
    card.addEventListener('click', () => openSlotQuickModal(card.dataset.slotId));
  });
}

function openSlotQuickModal(slotId) {
  const slot = state.timetable.find((s) => s.id === slotId);
  if (!slot) return;
  const sub = getSubject(slot.subjectId);

  openModal(
    `${sub.name} (${slot.day})`,
    `<div class="form-grid">
      <p class="muted-text"><strong>Time:</strong> ${esc(slot.start)} – ${esc(slot.end)} • <strong>Room:</strong> ${esc(slot.room)} • <strong>Type:</strong> ${esc(slot.type)}</p>
      <div class="att-card-actions">
        <button class="btn btn-primary" id="slot-mark-present">✓ Mark Present</button>
        <button class="btn btn-secondary" id="slot-mark-absent">✕ Mark Absent</button>
      </div>
      <div class="divider"></div>
      <div class="modal-actions" style="margin-top:0;justify-content:space-between;">
        <button class="btn btn-ghost" style="color:var(--danger)" id="slot-delete">Delete Slot</button>
        <button class="btn btn-secondary" id="slot-edit">Edit Class Details</button>
      </div>
    </div>`,
    (body) => {
      body.querySelector('#slot-mark-present').addEventListener('click', () => {
        markAttendance(sub.id, true);
        closeModal();
      });
      body.querySelector('#slot-mark-absent').addEventListener('click', () => {
        markAttendance(sub.id, false);
        closeModal();
      });
      body.querySelector('#slot-delete').addEventListener('click', () => {
        state.timetable = state.timetable.filter((s) => s.id !== slotId);
        closeModal();
        commitState();
        showToast('Class slot removed');
      });
      body.querySelector('#slot-edit').addEventListener('click', () => {
        closeModal();
        openClassModal(slotId);
      });
    }
  );
}

function openClassModal(editSlotId = null) {
  const existing = editSlotId ? state.timetable.find((s) => s.id === editSlotId) : null;
  const subjectOptions = state.subjects
    .map(
      (s) =>
        `<option value="${esc(s.id)}" ${existing && existing.subjectId === s.id ? 'selected' : ''}>${esc(s.code)} — ${esc(s.name)}</option>`
    )
    .join('');
  const dayOptions = DAYS.map(
    (d) => `<option value="${d}" ${(existing ? existing.day : selectedTimetableDay) === d ? 'selected' : ''}>${d}</option>`
  ).join('');

  openModal(
    existing ? 'Edit Class Slot' : 'Add Class Slot',
    `<form id="class-form" class="form-grid">
      <div class="form-row-2">
        <div class="form-field">
          <label for="cls-subject">Subject</label>
          <select id="cls-subject">${subjectOptions}</select>
        </div>
        <div class="form-field">
          <label for="cls-day">Day</label>
          <select id="cls-day">${dayOptions}</select>
        </div>
      </div>
      <div class="form-row-2">
        <div class="form-field">
          <label for="cls-start">Start Time</label>
          <input id="cls-start" type="time" required value="${existing ? existing.start : '09:00'}" />
        </div>
        <div class="form-field">
          <label for="cls-end">End Time</label>
          <input id="cls-end" type="time" required value="${existing ? existing.end : '10:00'}" />
        </div>
      </div>
      <div class="form-row-2">
        <div class="form-field">
          <label for="cls-room">Room / Lab</label>
          <input id="cls-room" required value="${existing ? esc(existing.room) : 'LH-101'}" />
        </div>
        <div class="form-field">
          <label for="cls-type">Type</label>
          <select id="cls-type">
            <option ${existing?.type === 'Lecture' ? 'selected' : ''}>Lecture</option>
            <option ${existing?.type === 'Lab' ? 'selected' : ''}>Lab</option>
            <option ${existing?.type === 'Tutorial' ? 'selected' : ''}>Tutorial</option>
            <option ${existing?.type === 'Workshop' ? 'selected' : ''}>Workshop</option>
          </select>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="modal-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${existing ? 'Update Slot' : 'Add to Timetable'}</button>
      </div>
    </form>`,
    (body) => {
      body.querySelector('#modal-cancel').addEventListener('click', closeModal);
      body.querySelector('#class-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const start = body.querySelector('#cls-start').value;
        const end = body.querySelector('#cls-end').value;
        const day = body.querySelector('#cls-day').value;

        if (end <= start) {
          showToast('End time must be after start time.');
          return;
        }

        const conflict = state.timetable.find(
          (s) => s.id !== editSlotId && s.day === day && start < s.end && end > s.start
        );
        if (conflict) {
          showToast(`Time conflict with ${getSubject(conflict.subjectId).code} (${conflict.start}–${conflict.end})`);
          return;
        }

        const payload = {
          subjectId: body.querySelector('#cls-subject').value,
          day,
          start,
          end,
          room: body.querySelector('#cls-room').value.trim(),
          type: body.querySelector('#cls-type').value
        };

        if (existing) {
          Object.assign(existing, payload);
          showToast('Timetable slot updated');
        } else {
          state.timetable.push({ id: uid('tt'), ...payload });
          showToast('Class slot added to timetable');
        }
        closeModal();
        commitState();
      });
    }
  );
}

// ============================================================================
// 5. Attendance Tracker Rendering & Actions
// ============================================================================

function markAttendance(subjectId, isPresent) {
  const sub = state.subjects.find((s) => s.id === subjectId);
  if (!sub) return;
  sub.total += 1;
  if (isPresent) sub.attended += 1;

  const stamp = new Date().toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  state.attendanceLog.unshift({
    id: uid('log'),
    subjectId: sub.id,
    status: isPresent ? 'Present' : 'Absent',
    timestamp: stamp
  });
  state.attendanceLog = state.attendanceLog.slice(0, 25);

  commitState();
  showToast(`Marked ${isPresent ? 'Present' : 'Absent'} for ${sub.code}`);
}

function renderAttendance() {
  document.getElementById('attendance-threshold-select').value = String(state.attendanceTarget);

  const overall = getOverallAttendance(state.subjects);
  const totalAtt = state.subjects.reduce((acc, s) => acc + s.attended, 0);
  const totalCls = state.subjects.reduce((acc, s) => acc + s.total, 0);
  const atRiskCount = state.subjects.filter(
    (s) => getAttendanceStats(s, state.attendanceTarget).pct < state.attendanceTarget
  ).length;

  document.getElementById('attendance-summary-banner').innerHTML = `
    <div>
      <span class="kpi-label">Aggregate Semester Attendance</span>
      <div style="display:flex;align-items:baseline;gap:12px;margin-top:4px;">
        <span style="font-size:2rem;font-weight:800;font-family:'Plus Jakarta Sans',sans-serif;">${overall}%</span>
        <span class="muted-text">${totalAtt} attended out of ${totalCls} total classes</span>
      </div>
    </div>
    <div>
      <span class="chip ${atRiskCount > 0 ? 'chip-danger' : 'chip-success'}">
        ${atRiskCount > 0 ? `${atRiskCount} subject(s) below ${state.attendanceTarget}% target` : `All subjects meet ${state.attendanceTarget}% target`}
      </span>
    </div>
  `;

  const grid = document.getElementById('attendance-cards-grid');
  grid.innerHTML = state.subjects
    .map((s) => {
      const st = getAttendanceStats(s, state.attendanceTarget);
      const badgeClass = st.status === 'safe' ? 'chip-success' : st.status === 'warn' ? 'chip-warning' : 'chip-danger';
      return `
      <article class="att-card">
        <div class="att-card-top">
          <div>
            <span class="subject-code">${esc(s.code)}</span>
            <h3 style="font-size:1.02rem;margin-top:2px;">${esc(s.name)}</h3>
            <span class="muted-text" style="font-size:0.78rem;">${s.attended} / ${s.total} classes</span>
          </div>
          <div style="text-align:right;">
            <div class="att-percent-big">${st.pct}%</div>
            <span class="chip ${badgeClass}">${st.status === 'safe' ? 'Safe' : st.status === 'warn' ? 'Borderline' : 'At Risk'}</span>
          </div>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${st.status}" style="width:${Math.min(100, st.pct)}%"></div>
        </div>
        <div class="att-insight">${esc(st.advice)}</div>
        <div class="att-card-actions">
          <button class="btn btn-primary btn-sm" data-att-present="${esc(s.id)}">+ Present</button>
          <button class="btn btn-secondary btn-sm" data-att-absent="${esc(s.id)}">+ Absent</button>
          <button class="icon-btn small" data-att-edit="${esc(s.id)}" title="Edit counts" aria-label="Edit attendance counts">✎</button>
        </div>
      </article>`;
    })
    .join('');

  grid.querySelectorAll('[data-att-present]').forEach((btn) => {
    btn.addEventListener('click', () => markAttendance(btn.dataset.attPresent, true));
  });
  grid.querySelectorAll('[data-att-absent]').forEach((btn) => {
    btn.addEventListener('click', () => markAttendance(btn.dataset.attAbsent, false));
  });
  grid.querySelectorAll('[data-att-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openEditAttendanceModal(btn.dataset.attEdit));
  });

  // Attendance Log
  const logList = document.getElementById('attendance-log-list');
  if (state.attendanceLog.length === 0) {
    logList.innerHTML = '<div class="empty-state">No recent attendance updates logged.</div>';
  } else {
    logList.innerHTML = state.attendanceLog
      .map((entry) => {
        const sub = getSubject(entry.subjectId);
        return `
        <div class="att-log-row">
          <div>
            <strong>${esc(sub.code)} — ${esc(sub.name)}</strong>
            <div class="muted-text" style="font-size:0.75rem;">${esc(entry.timestamp)}</div>
          </div>
          <span class="chip ${entry.status === 'Present' ? 'chip-success' : 'chip-danger'}">${esc(entry.status)}</span>
        </div>`;
      })
      .join('');
  }
}

function openEditAttendanceModal(subjectId) {
  const sub = state.subjects.find((s) => s.id === subjectId);
  if (!sub) return;
  openModal(
    `Adjust Counts — ${sub.code}`,
    `<form id="att-edit-form" class="form-grid">
      <div class="form-row-2">
        <div class="form-field">
          <label for="att-attended">Attended Classes</label>
          <input id="att-attended" type="number" min="0" required value="${sub.attended}" />
        </div>
        <div class="form-field">
          <label for="att-total">Total Classes</label>
          <input id="att-total" type="number" min="0" required value="${sub.total}" />
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="modal-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Counts</button>
      </div>
    </form>`,
    (body) => {
      body.querySelector('#modal-cancel').addEventListener('click', closeModal);
      body.querySelector('#att-edit-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const att = Number(body.querySelector('#att-attended').value);
        const tot = Number(body.querySelector('#att-total').value);
        if (att > tot) {
          showToast('Attended classes cannot exceed total classes.');
          return;
        }
        sub.attended = att;
        sub.total = tot;
        closeModal();
        commitState();
        showToast(`Updated counts for ${sub.code}`);
      });
    }
  );
}

// ============================================================================
// 6. Student Resources Rendering & Actions
// ============================================================================

function renderResources() {
  const filtered = state.resources.filter((r) => {
    if (resourceFilter.category === 'Saved' && !r.saved) return false;
    if (resourceFilter.category !== 'All' && resourceFilter.category !== 'Saved' && r.category !== resourceFilter.category) {
      return false;
    }
    if (resourceFilter.search) {
      const q = resourceFilter.search.toLowerCase();
      const subName = getSubject(r.subjectId).name.toLowerCase();
      if (!r.title.toLowerCase().includes(q) && !r.summary.toLowerCase().includes(q) && !subName.includes(q)) {
        return false;
      }
    }
    return true;
  });

  const grid = document.getElementById('resources-grid');
  if (filtered.length === 0) {
    grid.innerHTML = '<div class="card empty-state" style="grid-column:1/-1;">No resources match your filter. Add a custom note or link!</div>';
    return;
  }

  grid.innerHTML = filtered
    .map((r) => {
      const sub = getSubject(r.subjectId);
      return `
      <article class="resource-card">
        <div class="resource-card-head">
          <span class="chip chip-indigo">${esc(r.category)}</span>
          <div style="display:flex;gap:6px;">
            <button class="icon-btn small" data-res-save="${esc(r.id)}" title="${r.saved ? 'Remove bookmark' : 'Bookmark resource'}" aria-label="Toggle bookmark">
              ${r.saved ? '★' : '☆'}
            </button>
            <button class="icon-btn small" data-res-del="${esc(r.id)}" title="Delete resource" aria-label="Delete resource">✕</button>
          </div>
        </div>
        <h3 class="resource-title">${esc(r.title)}</h3>
        <p class="resource-desc">${esc(r.summary)}</p>
        <div class="resource-footer">
          <span class="muted-text" style="font-size:0.78rem;">${esc(sub.code)} • ${esc(sub.name)}</span>
          <button class="btn btn-secondary btn-sm" data-res-open="${esc(r.id)}">Open Guide</button>
        </div>
      </article>`;
    })
    .join('');

  grid.querySelectorAll('[data-res-save]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = state.resources.find((x) => x.id === btn.dataset.resSave);
      if (!r) return;
      r.saved = !r.saved;
      commitState();
      showToast(r.saved ? 'Resource bookmarked' : 'Removed from Saved');
    });
  });

  grid.querySelectorAll('[data-res-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.resources = state.resources.filter((x) => x.id !== btn.dataset.resDel);
      commitState();
      showToast('Resource deleted');
    });
  });

  grid.querySelectorAll('[data-res-open]').forEach((btn) => {
    btn.addEventListener('click', () => openResourceViewerModal(btn.dataset.resOpen));
  });
}

function openResourceViewerModal(resId) {
  const r = state.resources.find((x) => x.id === resId);
  if (!r) return;
  const sub = getSubject(r.subjectId);

  openModal(
    r.title,
    `<div class="form-grid">
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <span class="chip chip-indigo">${esc(r.category)}</span>
        <span class="chip chip-teal">${esc(sub.code)} — ${esc(sub.name)}</span>
      </div>
      <p style="line-height:1.6;">${esc(r.summary)}</p>
      ${
        r.url
          ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">Open External Reference ↗</a>`
          : ''
      }
      <div class="divider"></div>
      <div class="modal-actions" style="margin-top:0;justify-content:space-between;">
        <button class="btn btn-ai" id="ask-saathi-res">Ask Saathi AI About This</button>
        <button class="btn btn-primary" id="close-res-modal">Done</button>
      </div>
    </div>`,
    (body) => {
      body.querySelector('#close-res-modal').addEventListener('click', closeModal);
      body.querySelector('#ask-saathi-res').addEventListener('click', () => {
        closeModal();
        navigateTo('assistant');
        handleSendChat(`Summarize key exam takeaways for "${r.title}" (${sub.name}).`);
      });
    }
  );
}

function openAddResourceModal() {
  const subjectOptions = state.subjects
    .map((s) => `<option value="${esc(s.id)}">${esc(s.code)} — ${esc(s.name)}</option>`)
    .join('');

  openModal(
    'Add Student Resource',
    `<form id="res-form" class="form-grid">
      <div class="form-field">
        <label for="res-title">Resource Title</label>
        <input id="res-title" required placeholder="e.g. DBMS Transaction Concurrency Notes" />
      </div>
      <div class="form-row-2">
        <div class="form-field">
          <label for="res-cat">Category</label>
          <select id="res-cat">
            <option>Notes</option>
            <option>Cheat Sheets</option>
            <option>Past Papers</option>
            <option>AI & Tools</option>
          </select>
        </div>
        <div class="form-field">
          <label for="res-sub">Subject</label>
          <select id="res-sub">${subjectOptions}</select>
        </div>
      </div>
      <div class="form-field">
        <label for="res-url">Reference URL (optional)</label>
        <input id="res-url" type="url" placeholder="https://..." />
      </div>
      <div class="form-field">
        <label for="res-summary">Summary / Study Key Points</label>
        <textarea id="res-summary" rows="3" required placeholder="Key formulas, concepts, or quick notes..."></textarea>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="modal-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Resource</button>
      </div>
    </form>`,
    (body) => {
      body.querySelector('#modal-cancel').addEventListener('click', closeModal);
      body.querySelector('#res-form').addEventListener('submit', (e) => {
        e.preventDefault();
        state.resources.unshift({
          id: uid('res'),
          title: body.querySelector('#res-title').value.trim(),
          category: body.querySelector('#res-cat').value,
          subjectId: body.querySelector('#res-sub').value,
          url: body.querySelector('#res-url').value.trim(),
          summary: body.querySelector('#res-summary').value.trim(),
          saved: true
        });
        closeModal();
        commitState();
        showToast('Resource added & bookmarked');
      });
    }
  );
}

// ============================================================================
// Profile & Reset Modals
// ============================================================================

function openEditProfileModal() {
  openModal(
    'Edit Student Profile',
    `<form id="profile-form" class="form-grid">
      <div class="form-field">
        <label for="prof-name">Full Name</label>
        <input id="prof-name" required value="${esc(state.profile.name)}" />
      </div>
      <div class="form-row-2">
        <div class="form-field">
          <label for="prof-prog">Program</label>
          <input id="prof-prog" required value="${esc(state.profile.program)}" />
        </div>
        <div class="form-field">
          <label for="prof-sem">Semester</label>
          <input id="prof-sem" required value="${esc(state.profile.semester)}" />
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="modal-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Profile</button>
      </div>
    </form>`,
    (body) => {
      body.querySelector('#modal-cancel').addEventListener('click', closeModal);
      body.querySelector('#profile-form').addEventListener('submit', (e) => {
        e.preventDefault();
        state.profile.name = body.querySelector('#prof-name').value.trim();
        state.profile.program = body.querySelector('#prof-prog').value.trim();
        state.profile.semester = body.querySelector('#prof-sem').value.trim();
        closeModal();
        commitState();
        showToast('Student profile updated');
      });
    }
  );
}

// ============================================================================
// Render Orchestrator & Event Binding
// ============================================================================

function renderAll() {
  applyTheme();
  renderSidebarAndAlerts();
  renderDashboard();
  renderChat();
  renderPlanner();
  renderTimetable();
  renderAttendance();
  renderResources();
  updateTimerDisplay();
}

function bindEvents() {
  // Navigation
  document.querySelectorAll('[data-section]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.section));
  });
  document.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.jump));
  });

  // Mobile sidebar
  document.getElementById('open-sidebar-btn').addEventListener('click', openMobileSidebar);
  document.getElementById('close-sidebar-btn').addEventListener('click', closeMobileSidebar);
  document.getElementById('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

  // Theme & Reset
  document.getElementById('theme-toggle-btn').addEventListener('click', () => {
    state.theme = state.theme === 'light' ? 'dark' : 'light';
    commitState();
  });

  document.getElementById('reset-demo-btn').addEventListener('click', () => {
    openModal(
      'Reset Sample Student Data?',
      `<p class="muted-text">This restores the default demonstration student data (subjects, tasks, timetable, attendance, and resources).</p>
       <div class="modal-actions">
         <button class="btn btn-secondary" id="cancel-reset">Cancel</button>
         <button class="btn btn-primary" id="confirm-reset">Reset Data</button>
       </div>`,
      (body) => {
        body.querySelector('#cancel-reset').addEventListener('click', closeModal);
        body.querySelector('#confirm-reset').addEventListener('click', () => {
          state = resetState();
          closeModal();
          renderAll();
          showToast('Sample student data restored');
        });
      }
    );
  });

  document.getElementById('edit-profile-btn').addEventListener('click', openEditProfileModal);

  // Notifications Popover
  const notifBtn = document.getElementById('notifications-btn');
  const notifPop = document.getElementById('notifications-popover');
  notifBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = notifPop.classList.toggle('hidden');
    notifBtn.setAttribute('aria-expanded', String(!isHidden));
  });
  document.addEventListener('click', (e) => {
    if (!notifPop.contains(e.target) && e.target !== notifBtn) {
      notifPop.classList.add('hidden');
      notifBtn.setAttribute('aria-expanded', 'false');
    }
  });

  // Global Search
  document.getElementById('global-search-input').addEventListener('input', (e) => {
    const val = e.target.value.trim();
    if (!val) return;
    const matchTask = state.tasks.some((t) => t.title.toLowerCase().includes(val.toLowerCase()));
    const matchRes = state.resources.some((r) => r.title.toLowerCase().includes(val.toLowerCase()));
    if (matchTask) {
      plannerFilters.search = val;
      document.getElementById('planner-search').value = val;
      navigateTo('planner');
      renderPlanner();
    } else if (matchRes) {
      resourceFilter.search = val;
      document.getElementById('resource-search').value = val;
      navigateTo('resources');
      renderResources();
    }
  });

  // Quick Add Task & Modal Close
  document.getElementById('quick-add-task-btn').addEventListener('click', () => openTaskModal());
  document.getElementById('modal-close-btn').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'modal-overlay') closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  // Focus Timer Controls
  document.querySelectorAll('.timer-presets .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (timerState.running) {
        clearInterval(timerState.intervalId);
        timerState.running = false;
      }
      document.querySelectorAll('.timer-presets .chip-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      timerState.minutesPreset = Number(btn.dataset.minutes);
      timerState.mode = btn.dataset.mode;
      timerState.secondsLeft = timerState.minutesPreset * 60;
      updateTimerDisplay();
    });
  });
  document.getElementById('timer-start-btn').addEventListener('click', toggleTimerRunning);
  document.getElementById('timer-reset-btn').addEventListener('click', () => {
    clearInterval(timerState.intervalId);
    timerState.running = false;
    timerState.secondsLeft = timerState.minutesPreset * 60;
    timerState.taskTitle = 'General Deep Study Session';
    updateTimerDisplay();
  });

  // AI Chat Controls
  ['planner', 'attendance', 'timetable'].forEach((key) => {
    document.getElementById(`ctx-${key}`).addEventListener('change', (e) => {
      aiPermissions[key] = e.target.checked;
      renderChat();
    });
  });

  document.querySelectorAll('.prompt-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      handleSendChat(chip.dataset.prompt);
    });
  });

  document.getElementById('chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('chat-input');
    const val = input.value;
    input.value = '';
    handleSendChat(val);
  });

  document.getElementById('chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      document.getElementById('chat-form').dispatchEvent(new Event('submit'));
    }
  });

  document.getElementById('clear-chat-btn').addEventListener('click', () => {
    state.chatHistory = [
      {
        id: uid('msg'),
        role: 'assistant',
        text: `Conversation cleared! How can I assist you next, ${state.profile.name.split(' ')[0]}?`,
        timestamp: 'Just now',
        feedback: null,
        action: null
      }
    ];
    commitState();
    showToast('Chat conversation cleared');
  });

  document.getElementById('export-chat-btn').addEventListener('click', () => {
    const lines = state.chatHistory.map(
      (m) => `[${m.timestamp}] ${m.role === 'user' ? state.profile.name : 'Saathi AI'}:\n${m.text}\n`
    );
    const blob = new Blob([lines.join('\n---\n\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `campus-saathi-chat-${getOffsetDateISO(0)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported chat transcript');
  });

  // Planner Controls
  document.getElementById('add-subject-btn').addEventListener('click', openSubjectModal);
  document.getElementById('add-task-btn').addEventListener('click', () => openTaskModal());
  document.getElementById('ai-suggest-plan-btn').addEventListener('click', generateAIStudyScheduleBanner);
  document.getElementById('close-ai-plan-btn').addEventListener('click', () => {
    document.getElementById('ai-plan-banner').classList.add('hidden');
  });

  document.querySelectorAll('.filter-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.filter-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      plannerFilters.status = tab.dataset.status;
      renderPlanner();
    });
  });

  document.getElementById('planner-subject-filter').addEventListener('change', (e) => {
    plannerFilters.subjectId = e.target.value;
    renderPlanner();
  });
  document.getElementById('planner-priority-filter').addEventListener('change', (e) => {
    plannerFilters.priority = e.target.value;
    renderPlanner();
  });
  document.getElementById('planner-search').addEventListener('input', (e) => {
    plannerFilters.search = e.target.value.trim();
    renderPlanner();
  });

  // Timetable Controls
  document.getElementById('add-class-btn').addEventListener('click', () => openClassModal());
  document.getElementById('tt-week-view-btn').addEventListener('click', () => {
    timetableMode = 'week';
    document.getElementById('tt-week-view-btn').classList.add('active');
    document.getElementById('tt-day-view-btn').classList.remove('active');
    renderTimetable();
  });
  document.getElementById('tt-day-view-btn').addEventListener('click', () => {
    timetableMode = 'day';
    document.getElementById('tt-day-view-btn').classList.add('active');
    document.getElementById('tt-week-view-btn').classList.remove('active');
    renderTimetable();
  });

  // Attendance Controls
  document.getElementById('attendance-threshold-select').addEventListener('change', (e) => {
    state.attendanceTarget = Number(e.target.value);
    commitState();
    showToast(`Attendance target set to ${state.attendanceTarget}%`);
  });
  document.getElementById('add-attendance-subject-btn').addEventListener('click', openSubjectModal);
  document.getElementById('clear-att-log-btn').addEventListener('click', () => {
    state.attendanceLog = [];
    commitState();
    showToast('Attendance log cleared');
  });

  // Resources Controls
  document.getElementById('add-resource-btn').addEventListener('click', openAddResourceModal);
  document.querySelectorAll('#resource-category-pills .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#resource-category-pills .chip-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      resourceFilter.category = btn.dataset.category;
      renderResources();
    });
  });
  document.getElementById('resource-search').addEventListener('input', (e) => {
    resourceFilter.search = e.target.value.trim();
    renderResources();
  });
}

// ============================================================================
// Initialize Application
// ============================================================================

async function init() {
  bindEvents();
  renderAll();

  const health = await checkBackendHealth();
  const dot = document.getElementById('ai-mode-dot');
  const label = document.getElementById('ai-mode-label');
  const desc = document.getElementById('ai-mode-desc');
  const chatSub = document.getElementById('chat-engine-subtitle');

  if (health.liveAI) {
    dot.classList.add('live');
    label.textContent = `Live ${health.provider}`;
    desc.textContent = 'Connected via secure env proxy';
    chatSub.textContent = `Powered by ${health.provider} (Human-in-the-Loop)`;
  } else if (health.backend) {
    label.textContent = 'Smart Local AI';
    desc.textContent = 'Server ready • Add API key in .env for LLM';
    chatSub.textContent = 'Context-Aware Local Co-Pilot';
  }
}

init();
