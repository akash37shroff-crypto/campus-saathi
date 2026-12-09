/**
 * Campus Saathi – Human-AI Assistant Engine
 * Tries the secure local backend proxy (/api/chat) when configured with an API key,
 * and seamlessly falls back to a live context-aware local co-pilot.
 */

import { getAttendanceStats, getOverallAttendance, getOffsetDateISO, getTodayDayShort } from './data.js';

let backendAvailable = false;
let backendLiveAI = false;

export async function checkBackendHealth() {
  try {
    const res = await fetch('/api/health', { method: 'GET' });
    if (!res.ok) return { backend: false, liveAI: false, provider: 'Local Engine' };
    const data = await res.json();
    backendAvailable = true;
    backendLiveAI = Boolean(data.live_ai);
    return {
      backend: true,
      liveAI: backendLiveAI,
      provider: data.provider || 'Smart Local AI'
    };
  } catch {
    backendAvailable = false;
    backendLiveAI = false;
    return { backend: false, liveAI: false, provider: 'Smart Local AI' };
  }
}

export function buildContextPayload(state, permissions) {
  const ctx = {
    student: state.profile,
    todayDay: getTodayDayShort(),
    todayDate: getOffsetDateISO(0)
  };

  if (permissions.planner) {
    ctx.pendingTasks = state.tasks
      .filter((t) => !t.completed)
      .map((t) => {
        const sub = state.subjects.find((s) => s.id === t.subjectId);
        return {
          title: t.title,
          subject: sub ? sub.name : 'General',
          priority: t.priority,
          dueDate: t.dueDate,
          estHours: t.estHours
        };
      });
  }

  if (permissions.attendance) {
    ctx.attendanceTarget = state.attendanceTarget;
    ctx.overallAttendance = getOverallAttendance(state.subjects);
    ctx.attendance = state.subjects.map((s) => {
      const stats = getAttendanceStats(s, state.attendanceTarget);
      return {
        subject: s.name,
        code: s.code,
        attended: s.attended,
        total: s.total,
        percent: stats.pct,
        status: stats.status,
        advice: stats.advice
      };
    });
  }

  if (permissions.timetable) {
    const today = getTodayDayShort();
    ctx.todayClasses = state.timetable
      .filter((slot) => slot.day === today)
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((slot) => {
        const sub = state.subjects.find((s) => s.id === slot.subjectId);
        return {
          time: `${slot.start}–${slot.end}`,
          subject: sub ? sub.name : 'Class',
          room: slot.room,
          type: slot.type
        };
      });
  }

  return ctx;
}

export async function generateSaathiReply(userMessage, state, permissions) {
  const contextPayload = buildContextPayload(state, permissions);

  // 1. Call /api/chat (Vercel serverless function or local server.py) when backend is reachable
  if (backendAvailable) {
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userMessage,
          context: contextPayload,
          history: state.chatHistory.slice(-8).map((m) => ({
            role: m.role,
            text: m.text
          }))
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data && data.reply) {
          return {
            text: data.reply,
            action: detectProposedAction(userMessage, state),
            source: data.provider || (backendLiveAI ? 'Live AI' : 'Smart Local AI')
          };
        }
      }
    } catch {
      // Fallback cleanly to client-side context-aware engine
    }
  }

  // 2. Smart Context-Aware Local Co-Pilot (works offline & without API key)
  return {
    text: runLocalCoPilot(userMessage, state, permissions, contextPayload),
    action: detectProposedAction(userMessage, state),
    source: 'Smart Local AI'
  };
}

function detectProposedAction(message, state) {
  const lower = message.toLowerCase();
  const wantsTask =
    /\b(add|create|make|schedule|remind)\b/.test(lower) &&
    /\b(task|revision|assignment|study|todo|homework|practice)\b/.test(lower);

  if (!wantsTask) return null;

  // Infer subject if mentioned
  let matchedSub = state.subjects[0];
  for (const sub of state.subjects) {
    const nameLower = sub.name.toLowerCase();
    const codeLower = sub.code.toLowerCase();
    if (
      lower.includes(nameLower) ||
      lower.includes(codeLower) ||
      (nameLower.includes('database') && lower.includes('dbms')) ||
      (nameLower.includes('operating') && lower.includes('os')) ||
      (nameLower.includes('machine') && lower.includes('ml')) ||
      (nameLower.includes('human') && lower.includes('hai')) ||
      (nameLower.includes('network') && lower.includes('cn'))
    ) {
      matchedSub = sub;
      break;
    }
  }

  const priority = lower.includes('high') || lower.includes('urgent') ? 'High' : lower.includes('low') ? 'Low' : 'Medium';
  const dueOffset = lower.includes('today') ? 0 : lower.includes('tomorrow') ? 1 : 2;
  const cleanedTitle = message
    .replace(/^(please\s+)?(add|create|make|schedule)\s+(a\s+)?(high|medium|low)?\s*(priority\s+)?/i, '')
    .replace(/\bdue\s+(today|tomorrow)\b/gi, '')
    .replace(/[.!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const title = cleanedTitle
    ? cleanedTitle.charAt(0).toUpperCase() + cleanedTitle.slice(1).slice(0, 72)
    : `Revise ${matchedSub ? matchedSub.name : 'Course'} Key Topics`;

  return {
    type: 'add_task',
    label: 'Add to Study Planner',
    payload: {
      title,
      subjectId: matchedSub ? matchedSub.id : state.subjects[0]?.id,
      priority,
      dueDate: getOffsetDateISO(dueOffset),
      estHours: 1.5,
      notes: 'Suggested via Saathi AI Chat (Human-approved)'
    }
  };
}

function runLocalCoPilot(userMessage, state, permissions, ctx) {
  const q = userMessage.toLowerCase();

  // Attendance analysis
  if (q.includes('attendance') || q.includes('bunk') || q.includes('miss') || q.includes('75')) {
    if (!permissions.attendance) {
      return 'Attendance context is currently **turned off** in your Human-AI Transparency panel on the left. Enable **Attendance Stats** so I can analyze your live subject percentages.';
    }
    const atRisk = ctx.attendance.filter((a) => a.percent < state.attendanceTarget);
    const lines = ctx.attendance.map(
      (a) => `• **${a.subject} (${a.code})**: ${a.percent}% (${a.attended}/${a.total}) — ${a.advice}`
    );
    const header =
      atRisk.length > 0
        ? `Your overall attendance is **${ctx.overallAttendance}%**, with **${atRisk.length} subject${atRisk.length > 1 ? 's' : ''} below your ${state.attendanceTarget}% target**:`
        : `Great job! Your overall attendance is **${ctx.overallAttendance}%**, and all subjects meet your **${state.attendanceTarget}%** target:`;
    return `${header}\n\n${lines.join('\n')}`;
  }

  // Study plan / tasks / evening schedule
  if (q.includes('plan') || q.includes('task') || q.includes('study') || q.includes('deadline') || q.includes('priority')) {
    if (!permissions.planner) {
      return 'Study Planner context is currently **turned off** on the left panel. Toggle **Study Planner** on if you want me to inspect your deadlines and tasks.';
    }
    const pending = [...ctx.pendingTasks].sort((a, b) => {
      const pWeight = { High: 0, Medium: 1, Low: 2 };
      return pWeight[a.priority] - pWeight[b.priority] || a.dueDate.localeCompare(b.dueDate);
    });

    if (pending.length === 0) {
      return 'You have **0 pending tasks** right now! You can add a new study goal in the Study Planner or use the Focus Timer for ahead-of-schedule revision.';
    }

    const top = pending.slice(0, 4);
    const blocks = top.map(
      (t, idx) => `${idx + 1}. **${t.title}** (${t.subject}) — *${t.priority} priority*, due ${t.dueDate} (~${t.estHours}h)`
    );
    return `Here is a balanced, human-paced study plan based on your **${pending.length} pending tasks**:\n\n${blocks.join('\n')}\n\n**Tip:** Use the **25m Focus / 5m Break** timer on your Dashboard for the #1 item first.`;
  }

  // Timetable / classes today
  if (q.includes('class') || q.includes('timetable') || q.includes('schedule') || q.includes('today')) {
    if (!permissions.timetable) {
      return 'Timetable context is currently **turned off** on the left panel. Enable **Timetable** so I can see today’s lectures and labs.';
    }
    if (!ctx.todayClasses || ctx.todayClasses.length === 0) {
      return `Today is **${ctx.todayDay}** — you have **no scheduled classes** on your timetable! It’s a great window for deep work on your high-priority tasks.`;
    }
    const list = ctx.todayClasses.map(
      (c) => `• **${c.time}** — ${c.subject} (${c.type}, Room: ${c.room})`
    );
    return `Here is your schedule for **${ctx.todayDay}**:\n\n${list.join('\n')}\n\nClick any slot in the **Timetable** tab to mark today's attendance in one tap.`;
  }

  // Human-AI Interaction educational prompt
  if (q.includes('human-ai') || q.includes('hai') || q.includes('interaction')) {
    return `**Human-AI Interaction (HAI)** focuses on designing AI systems that augment human judgment rather than replacing it:\n\n• **Transparency**: Show what data the AI uses (like the Context Sharing toggles in Campus Saathi).\n• **Human-in-the-Loop Control**: AI proposes actions (e.g., suggesting a task or study order), and you confirm before anything changes.\n• **Graceful Fallbacks**: When cloud APIs aren't connected, the assistant degrades gracefully to local deterministic intelligence.\n• **Feedback Loops**: Thumbs up/down ratings help calibrate trust and usefulness.`;
  }

  // Task creation acknowledgement
  if (q.includes('add') && (q.includes('task') || q.includes('revision'))) {
    return `I've drafted a study task based on your request. Review the details below and click **Add to Study Planner** to confirm!`;
  }

  // General helpful summary
  const summaryParts = [];
  if (permissions.attendance) summaryParts.push(`Overall attendance: **${ctx.overallAttendance}%**`);
  if (permissions.planner) summaryParts.push(`Pending tasks: **${ctx.pendingTasks.length}**`);
  if (permissions.timetable) summaryParts.push(`Classes today (${ctx.todayDay}): **${ctx.todayClasses.length}**`);

  return `I'm ready to help, ${state.profile.name.split(' ')[0]}! Right now I can see: ${summaryParts.join(' • ') || 'no shared context yet'}.\n\nTry asking me:\n• "Analyze my attendance risk"\n• "Build an evening study plan"\n• "What classes do I have today?"\n• "Create a high priority DBMS revision task"`;
}
