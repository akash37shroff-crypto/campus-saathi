/**
 * Campus Saathi – Data Store & Academic Calculations
 * Uses localStorage with realistic sample student data for demonstration.
 */

const STORAGE_KEY = 'campus_saathi_state_v1';

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function getOffsetDateISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayDayShort() {
  const jsDay = new Date().getDay(); // 0 Sun .. 6 Sat
  const map = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return map[jsDay];
}

export function createInitialState() {
  return {
    theme: 'light',
    profile: {
      name: 'Aarav Sharma',
      program: 'B.Tech CSE',
      semester: 'Sem 5',
      college: 'National Institute of Technology'
    },
    focusMinutes: 95,
    attendanceTarget: 75,
    subjects: [
      {
        id: 'sub-hai',
        code: 'CS501',
        name: 'Human-AI Interaction',
        instructor: 'Dr. Meera Nair',
        color: '#4f46e5',
        attended: 26,
        total: 30
      },
      {
        id: 'sub-dbms',
        code: 'CS502',
        name: 'Database Management Systems',
        instructor: 'Prof. Rajesh Verma',
        color: '#0d9488',
        attended: 20,
        total: 29
      },
      {
        id: 'sub-os',
        code: 'CS503',
        name: 'Operating Systems',
        instructor: 'Dr. Kavita Kulkarni',
        color: '#f59e0b',
        attended: 23,
        total: 31
      },
      {
        id: 'sub-ml',
        code: 'CS504',
        name: 'Machine Learning',
        instructor: 'Prof. Arjun Menon',
        color: '#8b5cf6',
        attended: 27,
        total: 32
      },
      {
        id: 'sub-cn',
        code: 'CS505',
        name: 'Computer Networks',
        instructor: 'Dr. Sneha Iyer',
        color: '#ec4899',
        attended: 22,
        total: 28
      }
    ],
    tasks: [
      {
        id: 'tsk-1',
        title: 'Design HAI Mixed-Initiative Prototype Wireframe',
        subjectId: 'sub-hai',
        priority: 'High',
        dueDate: getOffsetDateISO(0),
        estHours: 2.5,
        completed: false,
        notes: 'Include human-in-the-loop override controls and transparency badges.'
      },
      {
        id: 'tsk-2',
        title: 'Revise BCNF & 3NF Normalization Problems',
        subjectId: 'sub-dbms',
        priority: 'High',
        dueDate: getOffsetDateISO(1),
        estHours: 2,
        completed: false,
        notes: 'Solve past 5 university paper questions.'
      },
      {
        id: 'tsk-3',
        title: 'Implement Banker’s Algorithm Lab Simulation',
        subjectId: 'sub-os',
        priority: 'Medium',
        dueDate: getOffsetDateISO(2),
        estHours: 1.5,
        completed: false,
        notes: 'Test deadlock-free sequence output.'
      },
      {
        id: 'tsk-4',
        title: 'Train & Evaluate Logistic Regression Notebook',
        subjectId: 'sub-ml',
        priority: 'Medium',
        dueDate: getOffsetDateISO(3),
        estHours: 2,
        completed: true,
        notes: 'Compare precision-recall curve across thresholds.'
      },
      {
        id: 'tsk-5',
        title: 'Summarize TCP Congestion Control Notes',
        subjectId: 'sub-cn',
        priority: 'Low',
        dueDate: getOffsetDateISO(4),
        estHours: 1,
        completed: true,
        notes: 'Focus on AIMD, Slow Start, and Fast Retransmit.'
      },
      {
        id: 'tsk-6',
        title: 'Prepare 3-Min Demo Pitch for Campus Hackathon',
        subjectId: 'sub-hai',
        priority: 'High',
        dueDate: getOffsetDateISO(1),
        estHours: 1.5,
        completed: false,
        notes: 'Highlight usability, accessibility, and AI safety.'
      }
    ],
    timetable: [
      { id: 'tt-1', day: 'Mon', start: '09:00', end: '10:00', subjectId: 'sub-hai', room: 'LH-204', type: 'Lecture' },
      { id: 'tt-2', day: 'Mon', start: '10:15', end: '11:15', subjectId: 'sub-dbms', room: 'LH-108', type: 'Lecture' },
      { id: 'tt-3', day: 'Mon', start: '14:00', end: '16:00', subjectId: 'sub-os', room: 'Systems Lab 2', type: 'Lab' },

      { id: 'tt-4', day: 'Tue', start: '09:30', end: '10:30', subjectId: 'sub-ml', room: 'LH-302', type: 'Lecture' },
      { id: 'tt-5', day: 'Tue', start: '11:00', end: '12:00', subjectId: 'sub-cn', room: 'LH-201', type: 'Lecture' },
      { id: 'tt-6', day: 'Tue', start: '15:00', end: '16:30', subjectId: 'sub-hai', room: 'Design Studio', type: 'Tutorial' },

      { id: 'tt-7', day: 'Wed', start: '09:00', end: '10:00', subjectId: 'sub-dbms', room: 'LH-108', type: 'Lecture' },
      { id: 'tt-8', day: 'Wed', start: '11:15', end: '12:15', subjectId: 'sub-os', room: 'LH-205', type: 'Lecture' },
      { id: 'tt-9', day: 'Wed', start: '14:00', end: '16:00', subjectId: 'sub-ml', room: 'AI Lab 1', type: 'Lab' },

      { id: 'tt-10', day: 'Thu', start: '10:00', end: '11:00', subjectId: 'sub-hai', room: 'LH-204', type: 'Lecture' },
      { id: 'tt-11', day: 'Thu', start: '11:30', end: '12:30', subjectId: 'sub-cn', room: 'LH-201', type: 'Lecture' },
      { id: 'tt-12', day: 'Thu', start: '14:30', end: '16:30', subjectId: 'sub-dbms', room: 'DB Lab', type: 'Lab' },

      { id: 'tt-13', day: 'Fri', start: '09:00', end: '10:00', subjectId: 'sub-os', room: 'LH-205', type: 'Lecture' },
      { id: 'tt-14', day: 'Fri', start: '10:15', end: '11:15', subjectId: 'sub-ml', room: 'LH-302', type: 'Lecture' },
      { id: 'tt-15', day: 'Fri', start: '13:30', end: '14:30', subjectId: 'sub-cn', room: 'Net Lab', type: 'Tutorial' },

      { id: 'tt-16', day: 'Sat', start: '10:00', end: '12:00', subjectId: 'sub-hai', room: 'Innovation Hub', type: 'Workshop' }
    ],
    attendanceLog: [
      { id: 'log-1', subjectId: 'sub-hai', status: 'Present', timestamp: 'Yesterday, 10:00 AM' },
      { id: 'log-2', subjectId: 'sub-dbms', status: 'Absent', timestamp: '2 days ago, 02:30 PM' },
      { id: 'log-3', subjectId: 'sub-ml', status: 'Present', timestamp: '2 days ago, 09:30 AM' }
    ],
    resources: [
      {
        id: 'res-1',
        title: 'Human-AI Interaction Guidelines (18 Design Principles)',
        category: 'Notes',
        subjectId: 'sub-hai',
        url: 'https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines/',
        summary: 'Key principles for transparent, controllable, and feedback-driven AI interfaces: make clear what the system can do, show confidence, and support human override.',
        saved: true
      },
      {
        id: 'res-2',
        title: 'SQL & Normalization (1NF to BCNF) Cheat Sheet',
        category: 'Cheat Sheets',
        subjectId: 'sub-dbms',
        url: 'https://www.postgresql.org/docs/current/tutorial.html',
        summary: 'Quick reference for functional dependencies, lossless join decomposition, indexing, and ACID transaction isolation levels.',
        saved: true
      },
      {
        id: 'res-3',
        title: 'OS Scheduling & Deadlock Solved Past Papers',
        category: 'Past Papers',
        subjectId: 'sub-os',
        url: 'https://pages.cs.wisc.edu/~remzi/OSTEP/',
        summary: 'Worked solutions for Round Robin, SJF, Banker’s Algorithm, page replacement (LRU/FIFO), and semaphore synchronization.',
        saved: false
      },
      {
        id: 'res-4',
        title: 'Scikit-Learn & Model Evaluation Metrics Guide',
        category: 'AI & Tools',
        subjectId: 'sub-ml',
        url: 'https://scikit-learn.org/stable/modules/model_evaluation.html',
        summary: 'Compare confusion matrix, F1 score, ROC-AUC, cross-validation, and bias-variance tradeoffs in ML experiments.',
        saved: false
      },
      {
        id: 'res-5',
        title: 'Computer Networks OSI & TCP/IP Protocol Map',
        category: 'Cheat Sheets',
        subjectId: 'sub-cn',
        url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview',
        summary: 'Layer-by-layer breakdown of Subnetting, ARP, DNS, TCP handshake, Congestion Window, and HTTP/2 vs HTTP/3.',
        saved: false
      },
      {
        id: 'res-6',
        title: 'WCAG 2.1 Web Accessibility Checklist for Hackathons',
        category: 'AI & Tools',
        subjectId: 'sub-hai',
        url: 'https://www.w3.org/WAI/WCAG21/quickref/',
        summary: 'Essential checklist for keyboard navigation, color contrast ratios, ARIA labels, and responsive focus rings.',
        saved: true
      }
    ],
    chatHistory: [
      {
        id: 'msg-welcome',
        role: 'assistant',
        text: "Hi Aarav! I'm **Saathi**, your Human-AI academic co-pilot.\n\nI can inspect your live Study Planner, Timetable, and Attendance (with your permission on the left panel) to help you prioritize deadlines, calculate attendance recovery, or build focused study plans.\n\nWhat would you like to tackle first?",
        timestamp: 'Just now',
        feedback: null,
        action: null
      }
    ]
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);
    return { ...createInitialState(), ...parsed };
  } catch {
    return createInitialState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Could not save state to localStorage:', err);
  }
}

export function resetState() {
  const fresh = createInitialState();
  saveState(fresh);
  return fresh;
}

export function getAttendanceStats(subject, targetPercent = 75) {
  const { attended, total } = subject;
  const pct = total > 0 ? Math.round((attended / total) * 1000) / 10 : 100;
  const targetRatio = targetPercent / 100;

  let status = 'safe';
  if (pct < targetPercent - 5) status = 'danger';
  else if (pct < targetPercent) status = 'warn';

  let advice = '';
  if (total === 0) {
    advice = 'No classes recorded yet.';
  } else if (pct >= targetPercent) {
    // How many consecutive classes can be missed while staying >= target?
    // attended / (total + x) >= targetRatio  => x <= attended/targetRatio - total
    const safeMiss = Math.floor(attended / targetRatio - total);
    advice =
      safeMiss > 0
        ? `On track! You can safely miss up to ${safeMiss} class${safeMiss === 1 ? '' : 'es'} and stay ≥ ${targetPercent}%.`
        : `Right at the ${targetPercent}% border — avoid missing the next class.`;
  } else {
    // How many consecutive classes must be attended to reach target?
    // (attended + y) / (total + y) >= targetRatio => y >= (targetRatio*total - attended)/(1 - targetRatio)
    const needed = Math.ceil((targetRatio * total - attended) / (1 - targetRatio));
    advice = `Below ${targetPercent}%! Attend the next ${needed} class${needed === 1 ? '' : 'es'} in a row to recover.`;
  }

  return { pct, status, advice };
}

export function getOverallAttendance(subjects) {
  const totals = subjects.reduce(
    (acc, s) => {
      acc.attended += s.attended;
      acc.total += s.total;
      return acc;
    },
    { attended: 0, total: 0 }
  );
  if (totals.total === 0) return 100;
  return Math.round((totals.attended / totals.total) * 1000) / 10;
}

export function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
