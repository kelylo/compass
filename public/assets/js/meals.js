(() => {
  const root = () => document.querySelector("#mn");
  const weekdays = [
    ["monday", "Monday"],
    ["tuesday", "Tuesday"],
    ["wednesday", "Wednesday"],
    ["thursday", "Thursday"],
    ["friday", "Friday"],
    ["saturday", "Saturday"],
    ["sunday", "Sunday"],
  ];
  const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
  const request = async (path, options = {}) => {
    const response = await fetch(path, {
      credentials: "same-origin",
      ...options,
      headers: { "content-type": "application/json", ...(options.headers || {}) },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(result.error || "The mock meal service could not complete that request.");
      error.status = response.status;
      throw error;
    }
    return result;
  };

  let catalog;
  let dashboard;
  let routine;
  let selectedDate = "";
  let overrideDraft = {};
  let busy = false;
  let statusMessage = "";
  let statusIsError = false;

  const mealLabel = key => catalog.meals.find(meal => meal.key === key)?.name || key;
  const restaurantLabel = id => catalog.restaurants.find(item => item.id === id)?.name || "Unknown sample restaurant";
  const dateLabel = date => {
    const weekday = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    return weekday[new Date(`${date}T00:00:00.000Z`).getUTCDay()];
  };
  const zonedTimeLabel = value => new Intl.DateTimeFormat(undefined, {
    timeZone: dashboard.timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
  const setStatus = (message, isError = false) => {
    statusMessage = message;
    statusIsError = isError;
  };
  const selectOptions = selectedId => catalog.restaurants.map(restaurant => `
    <option value="${escapeHtml(restaurant.id)}" ${restaurant.id === selectedId ? "selected" : ""}>
      ${escapeHtml(restaurant.name)}
    </option>`).join("");
  const renderRoutine = () => weekdays.map(([dayKey, dayName]) => `
    <article class="card meal-routine-day">
      <h3>${dayName}</h3>
      ${catalog.meals.map(meal => {
        const setting = routine[dayKey][meal.key];
        return `<div class="meal-routine-row">
          <label class="ck">
            <input type="checkbox" data-routine-enabled="${dayKey}" data-meal="${meal.key}" ${setting.enabled ? "checked" : ""}>
            <span>${escapeHtml(meal.name)} <small>${escapeHtml(meal.startTime)}</small></span>
          </label>
          <label class="meal-sr-only" for="routine-${dayKey}-${meal.key}">Restaurant for ${dayName} ${meal.name}</label>
          <select class="in" id="routine-${dayKey}-${meal.key}" data-routine-restaurant="${dayKey}" data-meal="${meal.key}">
            ${selectOptions(setting.restaurantId)}
          </select>
        </div>`;
      }).join("")}
    </article>`).join("");
  const renderOverrides = () => {
    const current = dashboard.overrides[selectedDate] || {};
    return catalog.meals.map(meal => {
      const base = routine[weekdays[new Date(`${selectedDate}T00:00:00Z`).getUTCDay() === 0
        ? 6
        : new Date(`${selectedDate}T00:00:00Z`).getUTCDay() - 1][0]][meal.key];
      const stored = overrideDraft[meal.key] || current[meal.key];
      const action = stored?.action || "routine";
      const restaurantId = stored?.restaurantId || base.restaurantId;
      const options = base.enabled
        ? [["routine", "Follow weekly routine"], ["skip", "Skip this date"], ["change", "Change restaurant"]]
        : [["routine", "Keep weekly setting (off)"], ["add", "Add this meal"], ["skip", "Skip this date"]];
      return `<div class="meal-override-row">
        <label class="l" for="override-${meal.key}">${escapeHtml(meal.name)}</label>
        <select class="in" id="override-${meal.key}" data-override-action="${meal.key}">
          ${options.map(([value, label]) => `<option value="${value}" ${action === value ? "selected" : ""}>${label}</option>`).join("")}
        </select>
        ${action === "change" || action === "add" ? `
          <label class="meal-sr-only" for="override-restaurant-${meal.key}">Restaurant for ${meal.name} on ${selectedDate}</label>
          <select class="in" id="override-restaurant-${meal.key}" data-override-restaurant="${meal.key}">
            ${selectOptions(restaurantId)}
          </select>` : ""}
      </div>`;
    }).join("");
  };
  const statusLabel = status => ({
    CONFIRMED: "Confirmed · mock verified",
    MISSING: "Missing",
    PENDING: "Pending",
    FAILED: "Failed",
    UNCERTAIN: "Uncertain · review needed",
  })[status] || status;
  const renderDay = day => `
    <article class="card meal-day">
      <header><div><small>${escapeHtml(day.date)}</small><h3>${escapeHtml(dateLabel(day.date))}</h3></div>
        <span>${day.slots.length} planned</span></header>
      ${day.slots.length ? `<ul class="meal-day-list">${day.slots.map(slot => `
        <li>
          <div><b>${escapeHtml(mealLabel(slot.mealKey))}</b><span>${escapeHtml(restaurantLabel(slot.restaurantId))}</span></div>
          <span class="meal-status meal-status-${slot.status.toLowerCase()}">${escapeHtml(statusLabel(slot.status))}</span>
          <small>${escapeHtml(slot.reason)}</small>
        </li>`).join("")}</ul>` : '<p class="meal-empty">No meals enabled for this date.</p>'}
    </article>`;
  const renderAttempts = () => dashboard.attemptHistory.length
    ? `<ul class="meal-attempt-list">${dashboard.attemptHistory.slice().reverse().slice(0, 20).map(attempt => `
        <li><b>${escapeHtml(statusLabel(attempt.status))}</b><span>${escapeHtml(attempt.slotKey)}</span>
          <small>${escapeHtml(zonedTimeLabel(attempt.at))}${attempt.reason ? ` · ${escapeHtml(attempt.reason)}` : ""}</small>
        </li>`).join("")}</ul>`
    : '<p class="meal-empty">Booking attempts will be recorded here by the scheduled mock runner.</p>';
  const renderNotifications = () => dashboard.notifications.length
    ? `<ul class="meal-notifications">${dashboard.notifications.map(event => `
        <li><b>${escapeHtml(event.status)}</b> · ${escapeHtml(event.message)}
          <small>${escapeHtml(zonedTimeLabel(event.createdAt))}</small>
        </li>`).join("")}</ul>`
    : '<p class="meal-empty">No simulated notifications yet.</p>';
  const renderReservationHistory = () => dashboard.reservations.length
    ? `<ul class="meal-attempt-list">${dashboard.reservations.map(reservation => `
        <li><b>${escapeHtml(statusLabel("CONFIRMED"))}</b>
          <span>${escapeHtml(reservation.serviceDate)} · ${escapeHtml(mealLabel(reservation.mealKey))} · ${escapeHtml(restaurantLabel(reservation.restaurantId))}</span>
          <small>${escapeHtml(reservation.source || "COMPASS_MOCK")}</small>
        </li>`).join("")}</ul>`
    : '<p class="meal-empty">No mock reservations recorded yet.</p>';

  const render = () => {
    const host = root();
    if (!host || !catalog || !dashboard) return;
    const lastSync = dashboard.lastSyncAt ? zonedTimeLabel(dashboard.lastSyncAt) : "Not run yet";
    const nextRun = zonedTimeLabel(dashboard.nextScheduledRunAt);
    host.innerHTML = `
      <header class="hero meal-hero">
        <small>MEALS · PRIVATE ACCOUNT · MOCK BACKEND</small>
        <h1>Compass Meals</h1>
        <p>Set your normal week once. The server checks today and the next two days every morning, even when this PWA is closed.</p>
        <span class="meal-demo-badge" role="status">SIMULATED ONLY · NO UNIVERSITY OR TELEGRAM REQUESTS</span>
      </header>
      <div class="ban meal-safety" role="note">All restaurants, reservations and notifications are sample data. Confirmed means verified against Compass’s mock reservation list only.</div>
      <section class="grid meal-sync-summary" aria-label="Automation status">
        <article class="card"><small>Last synchronization</small><b>${escapeHtml(lastSync)}</b></article>
        <article class="card"><small>Next scheduled run</small><b>${escapeHtml(nextRun)}</b><span>${escapeHtml(dashboard.runTime)} · ${escapeHtml(dashboard.timeZone)}</span></article>
        <article class="card"><small>Automatic operation</small><b>Cloudflare scheduled job</b><span>Not tied to browser timers or app usage.</span></article>
      </section>
      <section class="sec" aria-labelledby="meal-routine-title">
        <small>STEP 1 · WEEKLY ROUTINE</small>
        <h2 id="meal-routine-title">Monday–Sunday</h2>
        <p class="lead">Enable breakfast, lunch and dinner independently and choose a sample restaurant for each enabled meal.</p>
        <form id="meal-routine-form">
          <div class="grid meal-routine-grid">${renderRoutine()}</div>
          <div class="row"><button class="btn" type="submit" ${busy ? "disabled" : ""}>Save weekly routine</button></div>
        </form>
      </section>
      <section class="sec" aria-labelledby="meal-overrides-title">
        <small>STEP 2 · DATE-SPECIFIC EXCEPTIONS</small>
        <h2 id="meal-overrides-title">Change one date only</h2>
        <p class="lead">Skip a routine meal, add a meal on an off day, or change its restaurant. Other dates and the weekly routine stay unchanged.</p>
        <label class="l" for="meal-override-date">Date</label>
        <input class="in meal-override-date" id="meal-override-date" type="date" min="${escapeHtml(dashboard.days[0].date)}" value="${escapeHtml(selectedDate)}">
        <div class="grid meal-override-grid">${renderOverrides()}</div>
        <div class="row">
          <button class="btn sm" type="button" data-meal-action="save-overrides" ${busy ? "disabled" : ""}>Save date exceptions</button>
          <button class="btn sm o" type="button" data-meal-action="clear-overrides" ${busy ? "disabled" : ""}>Clear exceptions for this date</button>
        </div>
      </section>
      <section class="sec" aria-labelledby="meal-window-title">
        <small>STEP 3 · ROLLING RESERVATION WINDOW</small>
        <h2 id="meal-window-title">Today and the next two days</h2>
        <p class="lead">The scheduled backend builds the plan from your routine and overrides, checks existing mock reservations, applies the 24-hour cutoff, and verifies each mock result.</p>
        <div class="grid meal-window">${dashboard.days.map(renderDay).join("")}</div>
      </section>
      <section class="sec">
        <details class="card meal-details">
          <summary>Booking attempts and recovery</summary>
          ${renderAttempts()}
        </details>
      </section>
      <section class="sec">
        <details class="card meal-details">
          <summary>Confirmed mock reservation history</summary>
          ${renderReservationHistory()}
        </details>
      </section>
      <section class="sec">
        <article class="card">
          <small>TELEGRAM · SIMULATED EVENTS</small>
          <h2>Notifications</h2>
          <p>Confirmation, failure, uncertainty, session-expiry, and daily reminder events are stored as mock Telegram events. No bot credentials or real delivery are configured.</p>
          <button class="btn sm" type="button" data-meal-action="telegram-test" ${busy ? "disabled" : ""}>Record test notification</button>
          ${renderNotifications()}
        </article>
      </section>
      ${statusMessage ? `<p id="meal-status" role="${statusIsError ? "alert" : "status"}" aria-live="polite" data-error="${statusIsError}">${escapeHtml(statusMessage)}</p>` : '<p id="meal-status" role="status" aria-live="polite"></p>'}`;

    host.querySelector("#meal-override-date").addEventListener("change", event => {
      selectedDate = event.target.value || dashboard.days[0].date;
      overrideDraft = {};
      render();
    });
    host.querySelectorAll("[data-routine-enabled]").forEach(input => {
      input.addEventListener("change", event => {
        const day = event.target.dataset.routineEnabled;
        const meal = event.target.dataset.meal;
        routine[day][meal].enabled = event.target.checked;
      });
    });
    host.querySelectorAll("[data-routine-restaurant]").forEach(input => {
      input.addEventListener("change", event => {
        routine[event.target.dataset.routineRestaurant][event.target.dataset.meal].restaurantId = event.target.value;
      });
    });
    host.querySelectorAll("[data-override-action]").forEach(input => {
      input.addEventListener("change", event => {
        const mealKey = event.target.dataset.overrideAction;
        const currentRestaurant = host.querySelector(`[data-override-restaurant="${mealKey}"]`)?.value;
        const saved = dashboard.overrides[selectedDate]?.[mealKey];
        overrideDraft[mealKey] = {
          action: event.target.value,
          restaurantId: currentRestaurant || saved?.restaurantId || catalog.restaurants[0].id,
        };
        render();
      });
    });
    host.querySelector("#meal-routine-form").addEventListener("submit", saveRoutine);
    host.querySelectorAll("[data-meal-action]").forEach(button => {
      button.addEventListener("click", async event => {
        const action = event.currentTarget.dataset.mealAction;
        if (action === "save-overrides") await saveOverrides();
        if (action === "clear-overrides") await clearOverrides();
        if (action === "telegram-test") await recordTestNotification();
      });
    });
  };

  const loadDashboard = async () => {
    const [nextCatalog, nextDashboard] = await Promise.all([
      request("/api/meals/catalog"),
      request("/api/meals/dashboard"),
    ]);
    if (nextCatalog.mode !== "MOCK" || nextDashboard.mode !== "MOCK") {
      throw new Error("Compass Meals refused a response that was not explicitly marked MOCK.");
    }
    catalog = nextCatalog;
    dashboard = nextDashboard;
    routine = structuredClone(dashboard.routine);
    overrideDraft = {};
    if (!selectedDate || selectedDate < dashboard.days[0].date) selectedDate = dashboard.days[0].date;
  };
  async function saveRoutine(event) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    render();
    try {
      await request("/api/meals/routine", {
        method: "PUT",
        body: JSON.stringify({ routine }),
      });
      await loadDashboard();
      setStatus("Weekly routine saved to your private Compass account.");
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      busy = false;
      render();
    }
  }
  const readOverrideEditor = () => {
    const host = root();
    const overrides = {};
    for (const meal of catalog.meals) {
      const action = host.querySelector(`[data-override-action="${meal.key}"]`)?.value || "routine";
      if (action === "routine") continue;
      if (action === "skip") {
        overrides[meal.key] = { action };
        continue;
      }
      const restaurantId = host.querySelector(`[data-override-restaurant="${meal.key}"]`)?.value;
      if (!restaurantId) throw new Error(`Choose a restaurant for ${meal.name.toLowerCase()}.`);
      overrides[meal.key] = { action, restaurantId };
    }
    return overrides;
  };
  const saveOverrides = async () => {
    if (busy) return;
    let overrides;
    try {
      overrides = readOverrideEditor();
    } catch (error) {
      setStatus(error.message, true);
      render();
      return;
    }
    busy = true;
    render();
    try {
      await request("/api/meals/overrides", {
        method: "PUT",
        body: JSON.stringify({ date: selectedDate, overrides }),
      });
      await loadDashboard();
      setStatus(`Date-specific exceptions saved for ${selectedDate}.`);
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      busy = false;
      render();
    }
  };
  const clearOverrides = async () => {
    if (busy) return;
    busy = true;
    render();
    try {
      await request(`/api/meals/overrides?date=${encodeURIComponent(selectedDate)}`, { method: "DELETE" });
      await loadDashboard();
      setStatus(`Exceptions cleared for ${selectedDate}; the weekly routine is unchanged.`);
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      busy = false;
      render();
    }
  };
  const recordTestNotification = async () => {
    if (busy) return;
    busy = true;
    render();
    try {
      await request("/api/meals/notifications/test", { method: "POST", body: "{}" });
      await loadDashboard();
      setStatus("Test notification stored in the Telegram mock; no message was sent.");
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      busy = false;
      render();
    }
  };

  const renderMealReservations = async () => {
    const host = root();
    if (!host) return;
    document.title = "Meals · Blueprint Compass";
    host.innerHTML = '<section class="sec"><p role="status">Loading your private meal schedule…</p></section>';
    try {
      await loadDashboard();
      statusMessage = "";
      render();
    } catch (error) {
      if (error.status === 401) {
        host.innerHTML = `
          <header class="hero meal-hero"><small>MEALS · PRIVATE ACCOUNT</small><h1>Compass Meals</h1><p>Sign in with the owner’s account or a friend invite to manage a private routine.</p></header>
          <article class="card"><p class="meal-error" role="alert">${escapeHtml(error.message)}</p>
            <a class="btn sm" href="index.html?p=settings">Open account sign-in</a></article>`;
        return;
      }
      host.innerHTML = `
        <header class="hero meal-hero"><small>MEALS · PRIVATE ACCOUNT</small><h1>Compass Meals</h1><p>Your routine will run automatically once private account setup is complete.</p></header>
        <article class="card"><p class="meal-error" role="alert">${escapeHtml(error.message)}</p>
          <button class="btn sm" type="button" id="meal-retry">Try again</button>
          <a class="btn sm o" href="index.html?p=settings">Account settings</a></article>`;
      host.querySelector("#meal-retry").addEventListener("click", renderMealReservations);
    }
  };

  window.renderMealReservations = renderMealReservations;
})();
