(() => {
  "use strict";

  const STORAGE_KEY = "bc1";
  const COLORS = {
    forest: [2, 70, 46],
    gold: [254, 199, 0],
    orange: [180, 102, 23],
    ink: [35, 44, 38],
    muted: [105, 113, 107],
    line: [222, 226, 220],
    pale: [244, 246, 241],
    white: [255, 255, 255]
  };
  const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const round = value => Math.round(Number(value) || 0);
  const currentMonth = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  };
  const toMonthDate = (month, day) => `${month}-${String(day).padStart(2, "0")}`;
  const localDate = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const dateFromParts = date => new Date(`${date}T12:00:00`);
  const getMonthDays = month => {
    const [year, value] = month.split("-").map(Number);
    return new Date(year, value, 0).getDate();
  };
  const isValidMonth = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
  const nonDeleted = row => row && !row.deleted_at;
  const text = value => String(value == null ? "" : value)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "?")
    .replace(/\s+/g, " ")
    .trim();
  const toLocalDate = value => {
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const date = typeof value === "number" ? new Date(value) : new Date(String(value || ""));
    return Number.isNaN(date.getTime()) ? "" : localDate(date);
  };
  const formatMinutes = minutes => {
    const value = Math.max(0, round(minutes));
    const hours = Math.floor(value / 60);
    const rest = value % 60;
    return hours ? `${hours} h ${rest} min` : `${rest} min`;
  };
  const formatDate = date => {
    const parsed = dateFromParts(date);
    return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString("en", {
      weekday: "short", month: "short", day: "numeric"
    });
  };
  const getPdfConstructor = () => {
    const namespace = window.jspdf;
    return (namespace && namespace.jsPDF) || window.jsPDF || null;
  };
  const readData = () => {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Compass data is not in the expected format.");
    }
    return parsed;
  };

  function collectReport(data, month) {
    const rp = data.rp && typeof data.rp === "object" ? data.rp : {};
    const motivators = (Array.isArray(rp.m) ? rp.m : [])
      .filter(item => item && item.n && String(item.n).trim())
      .map(item => ({ id: String(item.i), name: String(item.n).trim() }));
    const exercises = (Array.isArray(rp.e) ? rp.e : [])
      .filter(item => item && item.n && String(item.n).trim())
      .map(item => ({ id: String(item.i), name: String(item.n).trim() }));
    const motivatorIds = new Set(motivators.map(item => item.id));
    const exerciseIds = new Set(exercises.map(item => item.id));
    const plans = rp.p && typeof rp.p === "object" ? rp.p : {};
    const gymTicks = (Array.isArray(rp.t) ? rp.t : [])
      .filter(nonDeleted)
      .map(item => ({
        date: String(item.d || ""),
        motivatorId: String(item.m),
        exerciseId: String(item.e),
        reps: Math.max(0, round(item.r)),
        at: item.at
      }));
    const tasks = (Array.isArray(data.tasks) ? data.tasks : [])
      .filter(item => item && (!item.deleted_at || toLocalDate(item.deleted_at) >= `${month}-01`))
      .map(item => ({
        id: String(item.id),
        title: String(item.title || "Untitled task"),
        minutes: Math.max(0, round(item.minutes)),
        startTime: String(item.start_time || ""),
        daysMask: Number(item.days_mask) || 0,
        deletedAt: item.deleted_at || null
      }));
    const taskTicks = (Array.isArray(data.task_ticks) ? data.task_ticks : [])
      .filter(nonDeleted)
      .map(item => ({
        date: String(item.date || ""),
        taskId: String(item.task_id),
        motivatorId: String(item.motivator_id)
      }));
    const daysInMonth = getMonthDays(month);
    const today = localDate(new Date());
    const isCurrentMonth = month === today.slice(0, 7);
    const byDate = new Map();
    const daily = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const date = toMonthDate(month, day);
      const weekday = dateFromParts(date).getDay();
      const rawPlan = plans[date] && typeof plans[date] === "object" ? plans[date] : {};
      const plannedExercises = (Array.isArray(rawPlan.e) ? rawPlan.e : [])
        .map(item => item && String(item.e))
        .filter(id => exerciseIds.has(id));
      const gymAllowed = weekday !== 5 || !!rawPlan.any;
      const expectedGymExercises = gymAllowed ? plannedExercises : [];
      const dueTasks = tasks.filter(task => {
        if (task.deletedAt && toLocalDate(task.deletedAt) < date) return false;
        if (weekday === 5 && data.task_friday_any && data.task_friday_any[date]) return true;
        return !!(task.daysMask & (1 << weekday));
      });
      const expectedGym = expectedGymExercises.length * motivators.length;
      const expectedTasks = dueTasks.length * motivators.length;
      const dayGymTicks = gymTicks.filter(tick => tick.date === date &&
        motivatorIds.has(tick.motivatorId) && exerciseIds.has(tick.exerciseId) &&
        expectedGymExercises.includes(tick.exerciseId));
      const uniqueGymTicks = new Set(dayGymTicks.map(tick => `${tick.motivatorId}:${tick.exerciseId}`));
      const dayTaskTicks = taskTicks.filter(tick => tick.date === date &&
        motivatorIds.has(tick.motivatorId) &&
        dueTasks.some(task => task.id === tick.taskId));
      const uniqueTaskTicks = new Set(dayTaskTicks.map(tick => `${tick.taskId}:${tick.motivatorId}`));
      const expected = expectedGym + expectedTasks;
      const done = uniqueGymTicks.size + uniqueTaskTicks.size;
      const gymReps = dayGymTicks.reduce((sum, tick) => sum + tick.reps, 0);
      const completedTaskMinutes = dayTaskTicks.reduce((sum, tick) => {
        const task = dueTasks.find(item => item.id === tick.taskId);
        return sum + (task ? task.minutes : 0);
      }, 0);
      const plannedTaskMinutes = dueTasks.reduce((sum, task) => sum + task.minutes * motivators.length, 0);
      const entry = {
        date, day, weekday, dueTasks, expected, done,
        expectedGym, gymDone: uniqueGymTicks.size,
        taskDone: uniqueTaskTicks.size, gymReps,
        plannedTaskMinutes, completedTaskMinutes,
        percent: expected ? Math.min(1, done / expected) : 0,
        eligible: date <= today,
        full: expected > 0 && done >= expected,
        trained: uniqueGymTicks.size > 0 || uniqueTaskTicks.size > 0
      };
      byDate.set(date, entry);
      daily.push(entry);
    }

    const elapsedDays = daily.filter(entry => entry.eligible);
    const trainedDays = elapsedDays.filter(entry => entry.trained).length;
    const fullDays = elapsedDays.filter(entry => entry.full).length;
    const expectedGymTicks = elapsedDays.reduce((sum, entry) => sum + entry.expectedGym, 0);
    const completedGymTicks = elapsedDays.reduce((sum, entry) => sum + entry.gymDone, 0);
    const expectedTaskTicks = elapsedDays.reduce((sum, entry) => sum + entry.dueTasks.length * motivators.length, 0);
    const completedTaskTicks = elapsedDays.reduce((sum, entry) => sum + entry.taskDone, 0);
    const plannedTaskMinutes = elapsedDays.reduce((sum, entry) => sum + entry.plannedTaskMinutes, 0);
    const completedTaskMinutes = elapsedDays.reduce((sum, entry) => sum + entry.completedTaskMinutes, 0);
    const gymReps = elapsedDays.reduce((sum, entry) => sum + entry.gymReps, 0);
    const missedDays = elapsedDays.filter(entry => entry.expected > 0 && !entry.trained);
    const chartDays = elapsedDays.filter(entry => entry.expected > 0);
    const weekdayRates = DAY_NAMES.map((name, weekday) => {
      const entries = elapsedDays.filter(entry => entry.weekday === weekday && entry.expected > 0);
      return {
        name, weekday, count: entries.length,
        rate: entries.length ? entries.reduce((sum, entry) => sum + entry.percent, 0) / entries.length : null
      };
    }).filter(item => item.rate !== null);
    const orderedWeekdays = weekdayRates.slice().sort((a, b) => b.rate - a.rate);
    const currentStreakEnd = isCurrentMonth ? today : toMonthDate(month, daysInMonth);
    const currentStreak = calculateCurrentStreak(
      currentStreakEnd, byDate, plans, tasks, motivators, gymTicks, taskTicks,
      exerciseIds, today
    );
    let bestStreak = 0;
    let run = 0;
    daily.forEach(entry => {
      if (!entry.eligible) return;
      if (entry.full) {
        run += 1;
        bestStreak = Math.max(bestStreak, run);
      } else if (entry.weekday !== 5 || entry.expected > 0) {
        run = 0;
      }
    });

    const motivatorBars = motivators.map(motivator => {
      let expected = 0;
      let done = 0;
      elapsedDays.forEach(entry => {
        const datePlan = plans[entry.date] || {};
        const dayExercises = entry.weekday === 5 && !datePlan.any ? [] :
          (Array.isArray(datePlan.e) ? datePlan.e : []);
        const exerciseIdsToday = dayExercises.map(item => item && String(item.e))
          .filter(id => exerciseIds.has(id));
        expected += exerciseIdsToday.length;
        done += new Set(gymTicks.filter(tick => tick.date === entry.date &&
          tick.motivatorId === motivator.id && exerciseIdsToday.includes(tick.exerciseId))
          .map(tick => tick.exerciseId)).size;
      });
      return { name: motivator.name, expected, done, ratio: expected ? done / expected : 0 };
    });
    const taskBars = tasks.map(task => {
      let expected = 0;
      let done = 0;
      elapsedDays.forEach(entry => {
        if (!entry.dueTasks.some(item => item.id === task.id)) return;
        expected += motivators.length;
        done += new Set(taskTicks.filter(tick => tick.date === entry.date &&
          tick.taskId === task.id && motivatorIds.has(tick.motivatorId))
          .map(tick => tick.motivatorId)).size;
      });
      return { name: task.title, minutes: task.minutes, expected, done, ratio: expected ? done / expected : 0 };
    });
    const improvements = makeImprovements(motivatorBars, taskBars, missedDays, chartDays);
    const focusSessions = (Array.isArray(data.focus_sessions) ? data.focus_sessions : [])
      .filter(session => session && !session.deleted_at && session.finished_at &&
        toLocalDate(session.finished_at).slice(0, 7) === month);
    const focusMinutes = focusSessions.reduce((sum, session) =>
      sum + Math.max(0, Number(session.focused_ms) || 0) / 60000, 0);
    const summits = focusSessions.filter(session => {
      const planned = Math.max(0, Number(session.planned_min) || 0);
      const focused = Math.max(0, Number(session.focused_ms) || 0);
      return !!session.completed && planned >= 10 && focused >= planned * 60000 * 0.9;
    }).length;

    return {
      month, monthLabel: new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)
        .toLocaleDateString("en", { month: "long", year: "numeric" }),
      name: String(data.name || "").trim(),
      daysInMonth, daily, byDate, motivators, exercises, tasks, chartDays,
      trainedDays, fullDays, bestStreak, currentStreak, missedDays,
      expectedGymTicks, completedGymTicks, gymReps,
      expectedTaskTicks, completedTaskTicks, plannedTaskMinutes, completedTaskMinutes,
      weekdayBest: orderedWeekdays[0] || null,
      weekdayWorst: orderedWeekdays[orderedWeekdays.length - 1] || null,
      motivatorBars, taskBars, improvements, focusSessions, focusMinutes, summits
    };
  }

  function calculateCurrentStreak(endDate, byDate, plans, tasks, motivators, gymTicks, taskTicks, exerciseIds, today) {
    let date = endDate;
    let count = 0;
    for (let index = 0; index < 900; index++) {
      const weekday = dateFromParts(date).getDay();
      const entry = byDate.get(date);
      const historical = entry || historicalDay(date, weekday, plans, tasks, motivators, gymTicks, taskTicks, exerciseIds);
      const expected = historical.expected;
      const full = historical.full;
      if (date === today && !full) {
        date = shiftDate(date, -1);
        continue;
      }
      if (weekday === 5 && expected === 0) {
        date = shiftDate(date, -1);
        continue;
      }
      if (!full || expected === 0) break;
      count += 1;
      date = shiftDate(date, -1);
    }
    return count;
  }

  function historicalDay(date, weekday, plans, tasks, motivators, gymTicks, taskTicks, exerciseIds) {
    const plan = plans[date] || {};
    const exerciseList = weekday === 5 && !plan.any ? [] :
      (Array.isArray(plan.e) ? plan.e : []).map(item => item && String(item.e))
        .filter(id => exerciseIds.has(id));
    const dueTasks = tasks.filter(task => (!task.deletedAt || toLocalDate(task.deletedAt) >= date) &&
      !!(task.daysMask & (1 << weekday)));
    const expected = (exerciseList.length + dueTasks.length) * motivators.length;
    const motivatorIds = new Set(motivators.map(item => item.id));
    const gymDone = new Set(gymTicks.filter(tick => tick.date === date &&
      motivatorIds.has(tick.motivatorId) && exerciseList.includes(tick.exerciseId))
      .map(tick => `${tick.motivatorId}:${tick.exerciseId}`));
    const taskDone = new Set(taskTicks.filter(tick => tick.date === date &&
      motivatorIds.has(tick.motivatorId) && dueTasks.some(task => task.id === tick.taskId))
      .map(tick => `${tick.taskId}:${tick.motivatorId}`));
    return { expected, full: expected > 0 && gymDone.size + taskDone.size >= expected };
  }

  function shiftDate(date, amount) {
    const parsed = dateFromParts(date);
    parsed.setDate(parsed.getDate() + amount);
    return localDate(parsed);
  }

  function makeImprovements(motivators, tasks, missedDays, chartDays) {
    const weakestMotivator = motivators.filter(item => item.expected)
      .sort((a, b) => a.ratio - b.ratio || a.done - b.done)[0];
    const weakestTask = tasks.filter(item => item.expected)
      .sort((a, b) => a.ratio - b.ratio || a.done - b.done)[0];
    const partialDays = chartDays.filter(entry => entry.done > 0 && !entry.full);
    return [
      weakestMotivator
        ? `Prioritize ${text(weakestMotivator.name)}: ${weakestMotivator.done} of ${weakestMotivator.expected} planned gym ticks were completed. Put its first set at the start of your next gym block.`
        : "Name at least one motivator and plan an exercise so gym progress can be measured.",
      weakestTask
        ? `Make ${text(weakestTask.name)} easier to start: ${weakestTask.done} of ${weakestTask.expected} scheduled task ticks were completed. Begin with a 2-minute version.`
        : "Schedule one small recurring task and protect its first 2-minute start.",
      missedDays.length
        ? `Plan for the ${missedDays.length} missed ${missedDays.length === 1 ? "day" : "days"}${missedDays.length <= 3 ? ` (${missedDays.map(item => item.date.slice(5)).join(", ")})` : ""}: prepare the next day's first step in advance.`
        : partialDays.length
          ? `Close the gap on ${partialDays[0].date}: finish one remaining item before adding more to the plan.`
          : "Keep the plan sustainable: choose a specific rest day and protect your scheduled training days."
    ];
  }

  function loadStyles() {
    if (document.getElementById("compass-report-styles")) return;
    const style = document.createElement("style");
    style.id = "compass-report-styles";
    style.textContent = `
      .compass-report{display:grid;grid-template-columns:minmax(150px,220px) auto;gap:12px;align-items:end;margin:16px 0}
      .compass-report label{display:grid;gap:6px;font-size:.88rem;font-weight:600}
      .compass-report input,.compass-report button{font:inherit;min-height:44px;border-radius:10px}
      .compass-report input{padding:8px 10px;border:1px solid #aeb8af;background:var(--card,#fff);color:inherit}
      .compass-report button{padding:9px 16px;border:1px solid #02462e;background:#02462e;color:#fec700;font-weight:700;cursor:pointer}
      .compass-report button:disabled{opacity:.6;cursor:wait}
      .compass-report-status{grid-column:1/-1;min-height:1.4em;margin:0;font-size:.9rem}
      .compass-report-status[data-error="true"]{color:#a33b17;font-weight:600}
      @media(max-width:520px){.compass-report{grid-template-columns:1fr}.compass-report-status{grid-column:auto}}
    `;
    document.head.appendChild(style);
  }

  function mount(container) {
    if (!container || typeof container.appendChild !== "function") {
      throw new TypeError("CompassReport.mount needs a DOM container.");
    }
    loadStyles();
    const root = document.createElement("section");
    root.className = "compass-report";
    root.setAttribute("data-compass-report", "");
    root.innerHTML = `
      <label>Report month
        <input type="month" data-report-month value="${currentMonth()}" aria-label="Report month">
      </label>
      <button type="button" data-report-download>Download PDF</button>
      <p class="compass-report-status" data-report-status role="status" aria-live="polite"></p>
    `;
    container.appendChild(root);
    const monthInput = root.querySelector("[data-report-month]");
    const button = root.querySelector("[data-report-download]");
    const status = root.querySelector("[data-report-status]");
    const setStatus = (message, isError) => {
      status.textContent = message;
      status.dataset.error = isError ? "true" : "false";
      status.setAttribute("role", isError ? "alert" : "status");
    };
    button.addEventListener("click", () => {
      button.disabled = true;
      setStatus("Preparing your private report on this device...", false);
      try {
        const selectedMonth = monthInput.value;
        if (!isValidMonth(selectedMonth)) throw new Error("Choose a valid report month.");
        const jsPDF = getPdfConstructor();
        if (!jsPDF) {
          throw new Error("The local jsPDF bundle is not loaded. Load public/assets/js/vendor/jspdf.umd.min.js before report.js.");
        }
        const report = collectReport(readData(), selectedMonth);
        createPdf(jsPDF, report);
        setStatus(`Downloaded compass-${selectedMonth}.pdf. Your profile data stayed on this device.`, false);
      } catch (error) {
        setStatus(`PDF not created: ${error && error.message ? error.message : "Unexpected report error."}`, true);
      } finally {
        button.disabled = false;
      }
    });
    try {
      readData();
    } catch (error) {
      setStatus(`Report unavailable: ${error.message}`, true);
    }
    return root;
  }

  function createPdf(JsPDF, report) {
    const pdf = new JsPDF({ orientation: "portrait", unit: "pt", format: "letter", compress: true });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 42;
    const contentWidth = pageWidth - margin * 2;
    let y = margin;
    let pageCount = 1;

    const setColor = (name, method) => pdf[method](...COLORS[name]);
    const ensureSpace = height => {
      if (y + height > pageHeight - margin - 24) {
        pdf.addPage();
        pageCount += 1;
        y = margin;
      }
    };
    const section = title => {
      ensureSpace(28);
      y += 7;
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(11);
      setColor("forest", "setTextColor");
      pdf.text(text(title), margin, y);
      y += 7;
      setColor("line", "setDrawColor");
      pdf.setLineWidth(0.6);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 12;
    };
    const paragraph = (value, options = {}) => {
      const fontSize = options.fontSize || 8.5;
      const lineHeight = options.lineHeight || fontSize * 1.4;
      const indent = options.indent || 0;
      pdf.setFont("helvetica", options.bold ? "bold" : "normal");
      pdf.setFontSize(fontSize);
      setColor(options.color || "ink", "setTextColor");
      const lines = pdf.splitTextToSize(text(value), contentWidth - indent);
      ensureSpace(lines.length * lineHeight + 3);
      pdf.text(lines, margin + indent, y);
      y += lines.length * lineHeight + 3;
    };
    const metric = (label, value, x, top, width) => {
      pdf.setFillColor(...COLORS.pale);
      pdf.roundedRect(x, top, width, 43, 5, 5, "F");
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7);
      setColor("muted", "setTextColor");
      pdf.text(text(label).toUpperCase(), x + 8, top + 13);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(15);
      setColor("forest", "setTextColor");
      pdf.text(text(value), x + 8, top + 33);
    };
    const horizontalBars = (title, items, formatter) => {
      section(title);
      if (!items.length) {
        paragraph("No named items or scheduled data for this month.", { color: "muted" });
        return;
      }
      const labelWidth = contentWidth * 0.39;
      const barWidth = contentWidth * 0.37;
      items.forEach(item => {
        ensureSpace(18);
        const ratio = item.expected ? Math.max(0, Math.min(1, item.done / item.expected)) : 0;
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7.5);
        setColor("ink", "setTextColor");
        const label = pdf.splitTextToSize(text(item.name), labelWidth - 6)[0] || "";
        pdf.text(label, margin, y + 8);
        const barX = margin + labelWidth;
        pdf.setFillColor(...COLORS.pale);
        pdf.roundedRect(barX, y + 2, barWidth, 8, 3, 3, "F");
        pdf.setFillColor(...(ratio >= 0.5 ? COLORS.gold : COLORS.orange));
        if (ratio > 0) pdf.roundedRect(barX, y + 2, Math.max(2, barWidth * ratio), 8, 3, 3, "F");
        setColor("muted", "setTextColor");
        pdf.text(text(formatter(item)), barX + barWidth + 7, y + 8);
        y += 17;
      });
    };

    const monthTitle = report.monthLabel;
    pdf.setFillColor(...COLORS.forest);
    pdf.rect(0, 0, pageWidth, 105, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(21);
    pdf.setTextColor(...COLORS.gold);
    pdf.text("BLUEPRINT COMPASS", margin, 42);
    pdf.setFontSize(15);
    pdf.setTextColor(...COLORS.white);
    pdf.text("Monthly performance report", margin, 66);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.text(text(`${monthTitle}${report.name ? `  |  ${report.name}` : ""}`), margin, 85);
    y = 124;

    section("At a glance");
    const metrics = [
      ["Days trained", String(report.trainedDays)],
      ["Full days", String(report.fullDays)],
      ["Best streak", `${report.bestStreak} days`],
      ["Current streak", `${report.currentStreak} days`],
      ["Gym ticks / reps", `${report.completedGymTicks} / ${report.gymReps}`],
      ["Task ticks", `${report.completedTaskTicks}/${report.expectedTaskTicks}`]
    ];
    const gap = 8;
    const metricWidth = (contentWidth - gap * 2) / 3;
    metrics.forEach((item, index) => {
      const row = Math.floor(index / 3);
      const col = index % 3;
      metric(item[0], item[1], margin + col * (metricWidth + gap), y + row * 50, metricWidth);
    });
    y += 105;
    paragraph(`Task time completed: ${formatMinutes(report.completedTaskMinutes)}  |  Planned task time: ${formatMinutes(report.plannedTaskMinutes)}`);
    if (!report.daily.some(entry => entry.eligible)) {
      paragraph("No elapsed days are available yet for this month.", { color: "muted" });
    }

    section("Month grid");
    const gridGap = 4;
    const cellWidth = (contentWidth - gridGap * 6) / 7;
    const cellHeight = 28;
    const offset = dateFromParts(toMonthDate(report.month, 1)).getDay();
    DAY_NAMES.forEach((day, index) => {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7);
      setColor("muted", "setTextColor");
      pdf.text(day, margin + index * (cellWidth + gridGap) + 2, y + 7);
    });
    y += 12;
    const rows = Math.ceil((offset + report.daysInMonth) / 7);
    for (let index = 0; index < rows * 7; index++) {
      const dayNumber = index - offset + 1;
      const x = margin + (index % 7) * (cellWidth + gridGap);
      const rowY = y + Math.floor(index / 7) * (cellHeight + gridGap);
      if (dayNumber < 1 || dayNumber > report.daysInMonth) continue;
      const date = toMonthDate(report.month, dayNumber);
      const entry = report.byDate.get(date);
      pdf.setFillColor(...COLORS.white);
      setColor("line", "setDrawColor");
      pdf.roundedRect(x, rowY, cellWidth, cellHeight, 3, 3, "FD");
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7);
      setColor("ink", "setTextColor");
      pdf.text(String(dayNumber), x + 5, rowY + 11);
      const squareColor = entry.full ? COLORS.gold :
        entry.done ? COLORS.orange : entry.eligible ? COLORS.line : COLORS.white;
      pdf.setFillColor(...squareColor);
      pdf.roundedRect(x + cellWidth - 16, rowY + 5, 10, 10, 2, 2, "F");
      pdf.setFontSize(6);
      setColor("muted", "setTextColor");
      pdf.text(entry.expected ? `${entry.done}/${entry.expected}` : "-", x + 5, rowY + 22);
    }
    y += rows * (cellHeight + gridGap) + 7;
    pdf.setFillColor(...COLORS.gold);
    pdf.rect(margin, y, 7, 7, "F");
    pdf.setFontSize(7);
    setColor("muted", "setTextColor");
    pdf.text("Full day", margin + 11, y + 6);
    pdf.setFillColor(...COLORS.orange);
    pdf.rect(margin + 75, y, 7, 7, "F");
    pdf.text("Partial day", margin + 86, y + 6);
    y += 15;

    section("Daily completion");
    const graphTop = y;
    const graphHeight = 82;
    const graphBase = graphTop + graphHeight;
    const graphWidth = contentWidth - 4;
    setColor("line", "setDrawColor");
    pdf.line(margin, graphBase, margin + graphWidth, graphBase);
    const points = report.chartDays;
    if (!points.length) {
      paragraph("No planned activities have elapsed this month.", { color: "muted" });
    } else {
      const gapWidth = 2;
      const barWidth = Math.max(2, (graphWidth - (points.length - 1) * gapWidth) / points.length);
      points.forEach((entry, index) => {
        const height = Math.max(2, graphHeight * entry.percent);
        const x = margin + index * (barWidth + gapWidth);
        const color = entry.percent >= 0.5 ? COLORS.gold : COLORS.orange;
        pdf.setFillColor(...color);
        pdf.rect(x, graphBase - height, barWidth, height, "F");
        if (points.length <= 16) {
          pdf.setFontSize(6);
          setColor("muted", "setTextColor");
          pdf.text(String(entry.day), x + Math.max(0, barWidth / 2 - 2), graphBase + 9);
        }
      });
      y = graphBase + (points.length <= 16 ? 22 : 12);
      pdf.setFillColor(...COLORS.gold);
      pdf.rect(margin, y, 7, 7, "F");
      pdf.setFontSize(7);
      setColor("muted", "setTextColor");
      pdf.text("Good day (50%+)", margin + 11, y + 6);
      pdf.setFillColor(...COLORS.orange);
      pdf.rect(margin + 100, y, 7, 7, "F");
      pdf.text("Under 50%", margin + 111, y + 6);
      y += 14;
    }

    horizontalBars("By motivator", report.motivatorBars, item => `${item.done}/${item.expected}`);
    horizontalBars("By task", report.taskBars, item =>
      `${item.done}/${item.expected}  |  ${formatMinutes(item.done * item.minutes)}`);

    section("Weekday pattern");
    if (report.weekdayBest && report.weekdayWorst) {
      paragraph(`Best: ${report.weekdayBest.name} (${Math.round(report.weekdayBest.rate * 100)}% average completion across ${report.weekdayBest.count} planned day${report.weekdayBest.count === 1 ? "" : "s"}).`);
      paragraph(`Lowest: ${report.weekdayWorst.name} (${Math.round(report.weekdayWorst.rate * 100)}% average completion across ${report.weekdayWorst.count} planned day${report.weekdayWorst.count === 1 ? "" : "s"}).`);
    } else {
      paragraph("There is not enough scheduled activity to compare weekdays.", { color: "muted" });
    }

    section("Missed days");
    if (report.missedDays.length) {
      const missedText = report.missedDays.map(entry => formatDate(entry.date)).join("  |  ");
      paragraph(missedText);
    } else {
      paragraph("No planned day was completely missed.", { color: "muted" });
    }

    section("Rule-based improvements");
    report.improvements.forEach((item, index) => paragraph(`${index + 1}. ${item}`));

    section("Tasks due and durations");
    const scheduled = report.daily.filter(entry => entry.dueTasks.length);
    if (!scheduled.length) {
      paragraph("No tasks were scheduled during this month.", { color: "muted" });
    } else {
      scheduled.forEach(entry => {
        const dueDescription = entry.dueTasks.map(task => {
          const total = task.minutes * report.motivators.length;
          const time = task.startTime ? ` at ${task.startTime}` : "";
          return `${text(task.title)}${time}: ${task.minutes} min per motivator, ${formatMinutes(total)} total`;
        }).join("; ");
        paragraph(`${formatDate(entry.date)}  |  ${dueDescription}`, { fontSize: 7.5 });
      });
    }

    section("Focus and Summits");
    paragraph(`${report.focusSessions.length} finished session${report.focusSessions.length === 1 ? "" : "s"}  |  ${formatMinutes(report.focusMinutes)} focused  |  ${report.summits} Summit${report.summits === 1 ? "" : "s"}`);

    const totalPages = pdf.internal.getNumberOfPages ? pdf.internal.getNumberOfPages() : pageCount;
    for (let page = 1; page <= totalPages; page++) {
      pdf.setPage(page);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7);
      setColor("muted", "setTextColor");
      pdf.text("Generated locally from this device's Compass data.", margin, pageHeight - 22);
      pdf.text(`${page} / ${totalPages}`, pageWidth - margin, pageHeight - 22, { align: "right" });
    }
    pdf.save(`compass-${report.month}.pdf`);
  }

  window.CompassReport = { mount };
})();
