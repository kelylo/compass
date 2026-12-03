(() => {
  const SESSION_KEY = "bc.meals.mockSession";
  const root = () => document.querySelector("#mn");
  const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
  const today = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const newSessionId = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
  };
  const sessionId = () => {
    let value = localStorage.getItem(SESSION_KEY);
    if (!/^[a-f0-9]{32}$/.test(value || "")) {
      value = newSessionId();
      localStorage.setItem(SESSION_KEY, value);
    }
    return value;
  };
  const request = async (path, body) => {
    const response = await fetch(path, {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify({ ...body, sessionId: sessionId() }) : undefined,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "The mock meal service could not complete that request.");
    return result;
  };

  let catalog;
  let state;
  let slots = [];
  let preview = null;
  let statusMessage = "";
  let statusIsError = false;
  let busy = false;

  const setStatus = (message, isError = false) => {
    statusMessage = message;
    statusIsError = isError;
    const status = root()?.querySelector("#meal-status");
    if (status) {
      status.textContent = message;
      status.dataset.error = String(isError);
    }
  };
  const menuName = id => catalog.menus.find(item => item.id === id)?.name || "Unknown sample meal";
  const depotName = id => catalog.restaurants.find(item => item.id === id)?.name || "Unknown sample restaurant";
  const slotSignature = slot => JSON.stringify([slot.serviceDate, slot.menuTypeId, slot.depotId]);
  const groupSlots = items => {
    const groups = new Map();
    for (const slot of items) {
      if (!groups.has(slot.depotId)) groups.set(slot.depotId, []);
      groups.get(slot.depotId).push(slot);
    }
    return [...groups.entries()].sort(([left], [right]) => left.localeCompare(right));
  };
  const groupedSlotsMarkup = items => groupSlots(items).map(([depotId, group]) => `
    <article class="card meal-group">
      <small>RESTAURANT GROUP</small>
      <h3>${escapeHtml(depotName(depotId))}</h3>
      <ul class="meal-list">${group.map(slot => `<li><b>${escapeHtml(slot.serviceDate)}</b> · ${escapeHtml(menuName(slot.menuTypeId))}</li>`).join("")}</ul>
    </article>`).join("");
  const renderReservation = reservation => `
    <article class="card meal-record">
      <div>
        <small>${escapeHtml(reservation.serviceDate)} · ${escapeHtml(menuName(reservation.menuTypeId))}</small>
        <h3>${escapeHtml(depotName(reservation.depotId))}</h3>
        <span class="meal-status">${escapeHtml(reservation.status.replaceAll("_", " "))}</span>
      </div>
      ${reservation.status === "BOOKED_VERIFIED" && reservation.serviceDate >= today()
        ? `<button class="btn sm o" type="button" data-meal-action="cancel" data-reservation="${escapeHtml(reservation.id)}">Cancel mock reservation</button>`
        : ""}
    </article>`;

  const renderRows = () => slots.map((slot, index) => `
    <fieldset class="meal-slot">
      <legend>Meal ${index + 1}</legend>
      <label class="l" for="meal-date-${index}">Date</label>
      <input class="in" id="meal-date-${index}" type="date" min="${today()}" value="${escapeHtml(slot.serviceDate)}" data-meal-field="serviceDate" data-slot="${index}" required>
      <label class="l" for="meal-type-${index}">Meal</label>
      <select class="in" id="meal-type-${index}" data-meal-field="menuTypeId" data-slot="${index}">
        ${catalog.menus.map(menu => `<option value="${escapeHtml(menu.id)}" ${menu.id === slot.menuTypeId ? "selected" : ""}>${escapeHtml(menu.name)}</option>`).join("")}
      </select>
      <label class="l" for="meal-restaurant-${index}">Restaurant</label>
      <select class="in" id="meal-restaurant-${index}" data-meal-field="depotId" data-slot="${index}">
        ${catalog.restaurants.map(depot => `<option value="${escapeHtml(depot.id)}" ${depot.id === slot.depotId ? "selected" : ""}>${escapeHtml(depot.name)}</option>`).join("")}
      </select>
      ${slots.length > 1 ? `<button class="btn sm o" type="button" data-meal-action="remove" data-slot="${index}">Remove meal</button>` : ""}
    </fieldset>`).join("");

  const render = () => {
    const host = root();
    if (!host || !catalog || !state) return;
    const upcoming = state.reservations
      .filter(item => item.status === "BOOKED_VERIFIED" && item.serviceDate >= today())
      .sort((a, b) => a.serviceDate.localeCompare(b.serviceDate));
    const history = state.reservations
      .filter(item => item.status !== "BOOKED_VERIFIED" || item.serviceDate < today())
      .sort((a, b) => b.serviceDate.localeCompare(a.serviceDate));
    const duplicates = new Set(slots.map(slotSignature)).size !== slots.length;
    const previewMarkup = preview ? `
      <section class="sec" id="meal-preview" aria-labelledby="meal-preview-title">
        <small>REVIEW BEFORE CONFIRMING · MOCK ONLY</small>
        <h2 id="meal-preview-title">Reservation preview</h2>
        <p>These sample meals are grouped by restaurant. Confirming changes only the mock data in this app; it does not contact WebEtu or ONOU.</p>
        <div class="grid">${groupedSlotsMarkup(preview.slots)}</div>
        <p class="note">Preview expires ${escapeHtml(new Date(preview.expiresAt).toLocaleTimeString())}. Plan version ${preview.version} · hash ${escapeHtml(preview.hash.slice(0, 12))}…</p>
        <label class="ck meal-confirm">
          <input type="checkbox" id="meal-confirm-checkbox">
          <span>I reviewed these sample reservations and explicitly confirm this mock simulation.</span>
        </label>
        <button class="btn" type="button" id="meal-confirm-button" data-meal-action="confirm" ${busy ? "disabled" : ""}>Confirm mock reservations</button>
      </section>` : "";
    const telegramEvents = state.notifications.map(event => `
      <li><b>${escapeHtml(event.status)}</b> · ${escapeHtml(event.message)}<small>${escapeHtml(new Date(event.createdAt).toLocaleString())}</small></li>`).join("");

    host.innerHTML = `
      <header class="hero meal-hero">
        <small>MEALS · DEMO BACKEND ONLY</small>
        <h1>Meal reservations</h1>
        <p>Build a plan, review it by restaurant, and confirm the simulation. No university login, live booking, or Telegram message is used.</p>
        <span class="meal-demo-badge" role="status">MOCK MODE · LIVE BOOKING IS NOT IMPLEMENTED</span>
      </header>
      <div class="ban meal-safety" role="note">Sample meals and restaurant IDs are fixtures, not real WebEtu/ONOU options. No credential or token is requested or stored.</div>
      <section class="sec" aria-labelledby="meal-planner-title">
        <small>STEP 1 · BUILD A PLAN</small>
        <h2 id="meal-planner-title">Choose your meals</h2>
        <p class="lead">Add one or more sample meals. You can combine restaurants; the preview groups your choices for easy review.</p>
        <form id="meal-plan-form">
          <div class="meal-slots">${renderRows()}</div>
          <div class="row">
            <button class="btn sm o" type="button" data-meal-action="add" ${slots.length >= 30 ? "disabled" : ""}>Add another meal</button>
            <button class="btn sm" type="submit" ${busy || duplicates ? "disabled" : ""}>Create reservation preview</button>
          </div>
          ${duplicates ? '<p class="meal-error" role="alert">This plan repeats the same date, meal, and restaurant. Remove the duplicate before previewing.</p>' : ""}
        </form>
        ${statusMessage ? `<p id="meal-status" role="${statusIsError ? "alert" : "status"}" aria-live="polite" data-error="${statusIsError}">${escapeHtml(statusMessage)}</p>` : '<p id="meal-status" role="status" aria-live="polite"></p>'}
      </section>
      ${previewMarkup}
      <section class="sec" aria-labelledby="meal-upcoming-title">
        <small>CONFIRMED IN THIS MOCK</small>
        <h2 id="meal-upcoming-title">Upcoming meals</h2>
        <div class="grid">${upcoming.map(renderReservation).join("") || '<p class="card">No upcoming mock reservations yet. Create a preview and confirm a simulation to see one here.</p>'}</div>
      </section>
      <section class="sec" aria-labelledby="meal-history-title">
        <small>STATUS TRACKING</small>
        <h2 id="meal-history-title">Reservation history</h2>
        <div class="grid">${history.map(renderReservation).join("") || '<p class="card">Cancelled or past mock reservations will appear here.</p>'}</div>
      </section>
      <section class="sec" aria-labelledby="meal-telegram-title">
        <small>TELEGRAM · MOCK EVENTS ONLY</small>
        <h2 id="meal-telegram-title">Notifications</h2>
        <article class="card">
          <p>Confirmation events appear here as simulated Telegram notifications. No Telegram bot, token, webhook, or external message delivery is configured.</p>
          <button class="btn sm" type="button" data-meal-action="telegram-test" ${busy ? "disabled" : ""}>Send test Telegram notification</button>
          <ul class="meal-notifications">${telegramEvents || "<li>No mock notifications yet.</li>"}</ul>
        </article>
      </section>`;

    const checkbox = host.querySelector("#meal-confirm-checkbox");
    const confirmButton = host.querySelector("#meal-confirm-button");
    if (checkbox && confirmButton) {
      confirmButton.disabled = busy || !checkbox.checked;
      checkbox.addEventListener("change", () => { confirmButton.disabled = busy || !checkbox.checked; });
    }
  };

  const refreshState = async () => {
    state = await request(`/api/mock-meals/state?sessionId=${encodeURIComponent(sessionId())}`);
  };
  const createPreview = async event => {
    event.preventDefault();
    if (busy) return;
    const duplicates = new Set(slots.map(slotSignature));
    if (duplicates.size !== slots.length) {
      setStatus("The plan repeats a date, meal, and restaurant. Remove the duplicate first.", true);
      render();
      return;
    }
    busy = true;
    render();
    try {
      const result = await request("/api/mock-meals/plans", { slots: slots.map(slot => ({ ...slot })) });
      preview = result.plan;
      setStatus("Preview created. Check each sample meal and restaurant before confirming.", false);
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      busy = false;
      render();
    }
  };
  const confirmPreview = async () => {
    if (!preview || busy) return;
    const checkbox = root()?.querySelector("#meal-confirm-checkbox");
    if (!checkbox?.checked) {
      setStatus("Tick the explicit confirmation box before running the mock simulation.", true);
      return;
    }
    busy = true;
    render();
    try {
      await request(`/api/mock-meals/plans/${encodeURIComponent(preview.id)}/confirm`, {
        planHash: preview.hash,
        explicit: true,
      });
      preview = null;
      await refreshState();
      setStatus("Mock reservations confirmed and verified. This was a simulation only; no real service was contacted.");
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      busy = false;
      render();
    }
  };
  const cancelReservation = async reservationId => {
    if (busy || !window.confirm("Cancel this sample reservation? This changes mock data only and will not contact the university.")) return;
    busy = true;
    render();
    try {
      await request(`/api/mock-meals/reservations/${encodeURIComponent(reservationId)}/cancel`, {});
      await refreshState();
      setStatus("Sample reservation cancelled. A mock notification was recorded.");
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      busy = false;
      render();
    }
  };
  const sendTelegramTest = async () => {
    if (busy) return;
    busy = true;
    render();
    try {
      await request("/api/mock-meals/telegram/test", {});
      await refreshState();
      setStatus("Test event recorded in the Telegram mock. No Telegram message was sent.");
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
    host.innerHTML = '<section class="sec"><p role="status">Loading the mock meal catalog…</p></section>';
    try {
      [catalog, state] = await Promise.all([
        request("/api/mock-meals/catalog"),
        request(`/api/mock-meals/state?sessionId=${encodeURIComponent(sessionId())}`),
      ]);
      if (catalog.mode !== "mock") throw new Error("The meal catalog did not identify itself as mock data.");
      slots = [{
        serviceDate: today(),
        menuTypeId: catalog.menus[0].id,
        depotId: catalog.restaurants[0].id,
      }];
      preview = null;
      statusMessage = "";
      render();
    } catch (error) {
      host.innerHTML = `
        <header class="hero meal-hero"><small>MEALS · DEMO BACKEND ONLY</small><h1>Meal reservations</h1><p>Connect to the Compass mock service to use the reservation simulator.</p></header>
        <p class="meal-error card" role="alert">${escapeHtml(error.message)}</p>
        <button class="btn sm" type="button" id="meal-retry">Try again</button>`;
      host.querySelector("#meal-retry").addEventListener("click", renderMealReservations);
      return;
    }

    host.addEventListener("change", event => {
      const field = event.target.closest("[data-meal-field]");
      if (!field) return;
      slots[Number(field.dataset.slot)][field.dataset.mealField] = field.value;
      preview = null;
      render();
    });
    host.addEventListener("click", async event => {
      const button = event.target.closest("[data-meal-action]");
      if (!button) return;
      const action = button.dataset.mealAction;
      if (action === "add" && slots.length < 30) {
        slots.push({ serviceDate: today(), menuTypeId: catalog.menus[0].id, depotId: catalog.restaurants[0].id });
        preview = null;
        render();
      } else if (action === "remove") {
        slots.splice(Number(button.dataset.slot), 1);
        preview = null;
        render();
      } else if (action === "confirm") {
        await confirmPreview();
      } else if (action === "cancel") {
        await cancelReservation(button.dataset.reservation);
      } else if (action === "telegram-test") {
        await sendTelegramTest();
      }
    });
    host.addEventListener("submit", createPreview);
  };

  window.renderMealReservations = renderMealReservations;
})();
