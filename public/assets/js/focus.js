(() => {
  "use strict";

  const STORE_KEY = "bc1";
  const AUDIO_DB = "CompassFocusAudio";
  const AUDIO_STORE = "files";
  const MAX_FILE_BYTES = 100 * 1024 * 1024;
  const UNLOCK_HOURS = [1, 5, 10, 25, 50, 100];
  const VIEWS = [
    { key: "original", title: "Original", hours: 0 },
    { key: "sunrise", title: "Sunrise", hours: 1 },
    { key: "snowy", title: "Snowy peak", hours: 5 },
    { key: "autumn", title: "Autumn", hours: 10 },
    { key: "starry", title: "Starry night", hours: 25 },
    { key: "cherry", title: "Cherry blossoms", hours: 50 },
    { key: "golden", title: "Golden hour", hours: 100 }
  ];
  const FOCUS_SETTING_KEYS = [
    "focus_default_minutes", "focus_scene", "focus_volume", "focus_auto_tick",
    "focus_end_ping", "focus_unlocked"
  ];
  const $ = (id) => document.getElementById(id);
  const els = {
    setup: $("setup"), session: $("session"), duration: $("duration"), durationReadout: $("duration-readout"),
    scene: $("scene"), task: $("task"), sound: $("sound"), fileOptions: $("file-options"), linkOptions: $("link-options"),
    view: $("view"),
    fileInput: $("audio-files"), fileStatus: $("file-status"), trackSelect: $("track-select"), shuffle: $("shuffle"),
    removeFile: $("remove-file"),
    loop: $("loop"), linkKind: $("link-kind"), linkUrl: $("link-url"), linkTitle: $("link-title"),
    linkSelect: $("link-select"), saveLink: $("save-link"), openYoutube: $("open-youtube"),
    removeLink: $("remove-link"), youtubeMiniRow: $("youtube-mini-row"), youtubeMini: $("youtube-mini"),
    volume: $("volume"), volumeReadout: $("volume-readout"), mute: $("mute"), start: $("start"),
    volumeRow: $("volume-row"), sessionSoundControl: $("session-sound-control"),
    autoTick: $("auto-tick"), endChime: $("end-chime"), setupStatus: $("setup-status"), sceneArt: $("scene-art"),
    sessionTask: $("session-task"), timer: $("timer"), timerStatus: $("timer-status"),
    progress: $("progress"), progressBar: $("progress-bar"), pause: $("pause"), end: $("end"),
    fullscreen: $("fullscreen"), sessionMute: $("session-mute"), sessionVolume: $("session-volume"),
    wakeHint: $("wake-hint"), sessionStatus: $("session-status"), controls: $("controls"),
    youtubePlayer: $("youtube-player"), finishCard: $("finish-card"), finishTitle: $("finish-title"),
    finishCopy: $("finish-copy"), finishStats: $("finish-stats"), rest: $("rest"),
    another: $("another"), done: $("done"), undo: $("undo"), celebration: $("celebration"),
    skipCelebration: $("skip-celebration"), audio: $("audio"), taskChip: $("task-chip")
  };
  const localToday = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const iso = (ms) => new Date(ms).toISOString();
  const uuid = () => globalThis.crypto?.randomUUID ? crypto.randomUUID() :
    "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === "x" ? r : (r & 3 | 8)).toString(16);
    });
  const activeRows = (rows) => (Array.isArray(rows) ? rows : []).filter(row => row && !row.deleted_at);
  let data = {};
  try { data = JSON.parse(localStorage.getItem(STORE_KEY) || "{}") || {}; } catch (_) { data = {}; }
  data.tasks = Array.isArray(data.tasks) ? data.tasks : [];
  data.task_ticks = Array.isArray(data.task_ticks) ? data.task_ticks : [];
  data.focus_sessions = Array.isArray(data.focus_sessions) ? data.focus_sessions : [];
  data.focus_tracks = Array.isArray(data.focus_tracks) ? data.focus_tracks : [];
  data.settings = data.settings && typeof data.settings === "object" ? data.settings : {};
  data._focus_ui = data._focus_ui && typeof data._focus_ui === "object" ? data._focus_ui : {};
  const settings = data.settings;
  if (["light", "dark", "auto"].includes(data.theme)) document.documentElement.dataset.t = data.theme;
  if (!Number.isFinite(Number(settings.focus_default_minutes))) settings.focus_default_minutes = 25;
  settings.focus_default_minutes = Math.min(180, Math.max(1, Math.round(Number(settings.focus_default_minutes))));
  if (!["bear", "panda"].includes(settings.focus_scene)) settings.focus_scene = "bear";
  if (typeof settings.focus_auto_tick !== "boolean") settings.focus_auto_tick = true;
  if (typeof settings.focus_end_ping !== "boolean") settings.focus_end_ping = false;
  if (!Array.isArray(settings.focus_unlocked)) settings.focus_unlocked = [];
  if (typeof settings.focus_volume === "number") settings.focus_volume = { all: settings.focus_volume };
  if (!settings.focus_volume || typeof settings.focus_volume !== "object") settings.focus_volume = {};
  const volumes = settings.focus_volume;
  const defaultVolume = 0.35;
  let active = data._focus_active || null;
  let ticker = 0;
  let idleTimer = 0;
  let undoTimer = 0;
  let celebrationTimer = 0;
  let wakeLock = null;
  let audioContext = null;
  let masterGain = null;
  let noiseSources = [];
  let selectedTrackObjectUrl = "";
  let muted = false;
  let undoTickId = "";
  let lastAnnouncedMinute = null;

  function persist() {
    try {
      let current = {};
      try { current = JSON.parse(localStorage.getItem(STORE_KEY) || "{}") || {}; } catch (_) {}
      const mergeRows = (latest, changed) => {
        const rows = new Map((Array.isArray(latest) ? latest : []).filter(row => row?.id).map(row => [String(row.id), row]));
        (Array.isArray(changed) ? changed : []).forEach(row => {
          if (!row?.id) return;
          const previous = rows.get(String(row.id));
          if (!previous || Number(row.updated_at || 0) >= Number(previous.updated_at || 0)) rows.set(String(row.id), row);
        });
        return [...rows.values()];
      };
      const next = { ...data, ...current };
      next.task_ticks = mergeRows(current.task_ticks, data.task_ticks);
      next.focus_sessions = mergeRows(current.focus_sessions, data.focus_sessions);
      next.focus_tracks = mergeRows(current.focus_tracks, data.focus_tracks);
      next._focus_active = data._focus_active;
      next._focus_ui = data._focus_ui;
      next.settings = { ...(data.settings || {}), ...(current.settings || {}) };
      FOCUS_SETTING_KEYS.forEach(key => {
        if (Object.prototype.hasOwnProperty.call(settings, key)) next.settings[key] = settings[key];
      });
      next.tasks = Array.isArray(current.tasks) ? current.tasks : data.tasks;
      Object.assign(settings, next.settings);
      next.settings = settings;
      Object.keys(data).forEach(key => { if (!Object.prototype.hasOwnProperty.call(next, key)) delete data[key]; });
      Object.assign(data, next);
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    }
    catch (_) { setSetupStatus("Could not save on this device. Free some browser storage and try again."); }
  }
  function localDateKey(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }
  function playEndChime() {
    if (!data._focus_ui.endChime) return;
    try {
      setupAudioGraph();
      const now = audioContext.currentTime;
      const oscillator = audioContext.createOscillator();
      const envelope = audioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(660, now);
      oscillator.frequency.setValueAtTime(880, now + .18);
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(.14 * currentVolume("builtin"), now + .04);
      envelope.gain.exponentialRampToValueAtTime(.001, now + .8);
      oscillator.connect(envelope);
      envelope.connect(masterGain);
      oscillator.start(now);
      oscillator.stop(now + .85);
      audioContext.resume().catch(() => {});
    } catch (_) {}
  }
  function setSetupStatus(message, isError = false) {
    els.setupStatus.textContent = message || "";
    els.setupStatus.style.color = isError ? "#9a3412" : "";
  }
  function setSessionStatus(message) { els.sessionStatus.textContent = message || ""; }
  function activeTasks() {
    return activeRows(data.tasks).sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")));
  }
  function taskById(id) { return activeTasks().find(task => String(task.id) === String(id)); }
  function trackById(id) { return activeRows(data.focus_tracks).find(track => String(track.id) === String(id)); }
  function taskTitle(task) { return String(task?.title || "Task"); }
  function validMinutes(value) { return Math.min(180, Math.max(1, Math.round(Number(value) || 25))); }
  function populateTasks() {
    const prior = els.task.value;
    const fromQuery = new URLSearchParams(location.search).get("task");
    const selected = taskById(prior) ? prior : taskById(fromQuery) ? fromQuery : "";
    els.task.replaceChildren(new Option("No task", ""));
    activeTasks().forEach(task => els.task.add(new Option(taskTitle(task), String(task.id))));
    if (selected) els.task.value = selected;
    els.taskChip.hidden = !selected;
    els.taskChip.textContent = selected ? taskTitle(taskById(selected)) : "";
  }
  function fillTrackSelect(select, tracks, emptyText) {
    const selected = select.value;
    select.replaceChildren(new Option(emptyText, ""));
    tracks.forEach(track => select.add(new Option(track.title || "Untitled audio", String(track.id))));
    if (tracks.some(track => String(track.id) === selected)) select.value = selected;
  }
  function fileTracks() { return activeRows(data.focus_tracks).filter(track => track.kind === "file"); }
  function linkTracks() { return activeRows(data.focus_tracks).filter(track => track.kind === "audio_url" || track.kind === "youtube"); }
  function refreshTracks() {
    fillTrackSelect(els.trackSelect, fileTracks(), fileTracks().length ? "Choose a track" : "No audio files saved");
    fillTrackSelect(els.linkSelect, linkTracks(), linkTracks().length ? "Choose a link" : "No links saved");
    els.removeFile.hidden = !trackById(els.trackSelect.value || data._focus_ui.fileTrackId);
    const picked = trackById(els.linkSelect.value);
    els.openYoutube.hidden = !picked || picked.kind !== "youtube";
    els.removeLink.hidden = !picked;
    els.youtubeMiniRow.hidden = !picked || picked.kind !== "youtube";
  }
  function refreshViews() {
    const selected = data._focus_ui.view || "original";
    els.view.replaceChildren();
    VIEWS.forEach(view => {
      const unlocked = view.hours === 0 || settings.focus_unlocked.includes(view.hours);
      const option = new Option(unlocked ? view.title : `${view.title} · ${view.hours} h`, view.key);
      option.disabled = !unlocked;
      els.view.add(option);
    });
    const stillUnlocked = VIEWS.some(view => view.key === selected &&
      (view.hours === 0 || settings.focus_unlocked.includes(view.hours)));
    els.view.value = stillUnlocked ? selected : "original";
  }
  function selectedTrack() {
    if (els.sound.value === "file") return trackById(els.trackSelect.value || data._focus_ui.fileTrackId);
    if (els.sound.value === "link") return trackById(els.linkSelect.value || data._focus_ui.linkTrackId);
    return null;
  }
  function currentVolume(source = els.sound.value) {
    const stored = Number(volumes[source]);
    return Number.isFinite(stored) ? Math.min(1, Math.max(0, stored)) : defaultVolume;
  }
  function saveUiChoices() {
    data._focus_ui = {
      ...data._focus_ui,
      source: els.sound.value,
      view: els.view.value,
      fileTrackId: els.trackSelect.value || data._focus_ui.fileTrackId || "",
      linkTrackId: els.linkSelect.value || data._focus_ui.linkTrackId || "",
      shuffle: els.shuffle.checked,
      loop: els.loop.checked,
      youtubeMini: els.youtubeMini.checked
    };
    settings.focus_default_minutes = validMinutes(els.duration.value);
    settings.focus_scene = els.scene.value;
    settings.focus_auto_tick = els.autoTick.checked;
    persist();
  }
  function selectedSourceForVolume() {
    const track = selectedTrack();
    if (track?.kind === "file") return "file";
    if (track?.kind === "audio_url") return "audio_url";
    if (track?.kind === "youtube") return "youtube";
    if (["rain", "brown", "pink", "white"].includes(els.sound.value)) return "builtin";
    return els.sound.value;
  }
  function paintVolume() {
    const volume = Math.round(currentVolume(selectedSourceForVolume()) * 100);
    els.volume.value = volume;
    els.sessionVolume.value = volume;
    els.volumeReadout.textContent = `${volume}%`;
  }
  function setVolume(value) {
    const source = active?.soundType || selectedSourceForVolume();
    const normalized = Math.min(1, Math.max(0, Number(value) / 100));
    volumes[source] = normalized;
    els.volume.value = String(Math.round(normalized * 100));
    els.sessionVolume.value = String(Math.round(normalized * 100));
    els.volumeReadout.textContent = `${Math.round(normalized * 100)}%`;
    if (masterGain && audioContext) masterGain.gain.setTargetAtTime(muted ? 0 : normalized, audioContext.currentTime, .04);
    els.audio.volume = muted ? 0 : normalized;
    persist();
  }
  function updateDuration(value, persistChoice = true) {
    const minutes = validMinutes(value);
    els.duration.value = minutes;
    els.durationReadout.textContent = `${minutes} min`;
    document.querySelectorAll(".preset").forEach(button => {
      const selected = Number(button.dataset.minutes) === minutes;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    if (persistChoice) {
      settings.focus_default_minutes = minutes;
      persist();
    }
  }
  function updateSoundFields() {
    els.fileOptions.hidden = els.sound.value !== "file";
    els.linkOptions.hidden = els.sound.value !== "link";
    paintVolume();
    els.volumeRow.hidden = selectedSourceForVolume() === "youtube";
    els.sessionSoundControl.hidden = !active || ["none", "youtube"].includes(active.soundType);
    saveUiChoices();
    if (els.sound.value === "file") prepareSelectedAudio();
    if (els.sound.value === "link" && els.linkSelect.value) updateLinkActions();
  }
  function updateLinkActions() {
    const track = trackById(els.linkSelect.value);
    els.openYoutube.hidden = !track || track.kind !== "youtube";
    els.removeLink.hidden = !track;
    els.youtubeMiniRow.hidden = !track || track.kind !== "youtube";
  }

  const bearSvg = `<svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustrated bear walking up a mountain trail">
    <defs><linearGradient id="bear-sky" x2="0" y2="1"><stop stop-color="#f6c982"/><stop offset="1" stop-color="#fff0c8"/></linearGradient></defs>
    <rect width="1200" height="800" fill="url(#bear-sky)"/><circle cx="950" cy="145" r="66" fill="#FEC700"/>
    <g class="cloud" fill="#fff9e9" opacity=".8"><ellipse cx="225" cy="165" rx="80" ry="25"/><ellipse cx="270" cy="148" rx="44" ry="31"/><ellipse cx="320" cy="167" rx="62" ry="20"/></g>
    <path d="M0 465 190 265l120 126 186-258 178 234 155-153 371 296v290H0Z" fill="#9bb28c"/>
    <path d="m496 133 80 108-64-18-36 37-30-28 50-99Zm331 81 56 70-56-20-42 33-27-31 69-52Z" fill="#fff3d3" opacity=".9"/>
    <path d="M0 540 290 360l206 170 219-182 198 174 165-116 122 90v304H0Z" fill="#557a59"/>
    <g fill="#315c43"><path d="m98 494 48-130 49 130h-27v56h-43v-56Zm880 32 41-110 43 110h-24v49h-37v-49Z"/><path d="m165 554 37-93 37 93h-20v40h-34v-40Zm845 62 32-80 32 80h-17v35h-30v-35Z"/></g>
    <path d="M0 670q240-155 460-70t420-22q150-54 320 22v200H0Z" fill="#739763"/>
    <path d="M0 760q240-98 471-49t390-37q189-62 339 3" fill="none" stroke="#e4c381" stroke-width="42" stroke-linecap="round"/>
    <g class="bear-hill"><g class="bear-walk" transform="translate(130 545)">
      <path d="M40 118q17 32 13 61l-1 35h34l9-38q7-19-2-45" fill="#68412d" stroke="#3b291e" stroke-width="7" stroke-linejoin="round"/>
      <path class="bear-leg-a" d="M99 130q20 23 19 48l-8 39h32l17-41q5-22-9-53" fill="#805437" stroke="#3b291e" stroke-width="7" stroke-linejoin="round"/>
      <ellipse cx="94" cy="106" rx="80" ry="57" fill="#a96f43" stroke="#3b291e" stroke-width="8"/>
      <path d="M46 70q-24-20-18-47 20-20 42 13m68 20q26-22 20-49-25-16-43 18" fill="#a96f43" stroke="#3b291e" stroke-width="8"/>
      <ellipse cx="153" cy="82" rx="43" ry="36" fill="#bb8151" stroke="#3b291e" stroke-width="7"/>
      <ellipse cx="177" cy="91" rx="20" ry="14" fill="#ead0a6"/><circle cx="185" cy="83" r="5" fill="#21180f"/>
      <path d="M71 66q39 4 57 47l-47 16-33-46Z" fill="#315c43" stroke="#203f2d" stroke-width="6"/>
      <path d="m85 88 34 32m-30-44 37 34" stroke="#e2bb62" stroke-width="6"/>
      <path d="M38 104q-24 19-17 42" fill="none" stroke="#68412d" stroke-width="12" stroke-linecap="round"/>
    </g></g>
    <g class="summit-flag"><path d="m1093 475 22 63h-44Z" fill="#FEC700"/><path d="M1115 471v79" stroke="#fff9e9" stroke-width="6"/><path d="M1118 474h55l-25 23 25 22h-55Z" fill="#FEC700"/></g>
  </svg>`;
  const pandaSvg = `<svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustrated calm panda sitting on a lotus over still water">
    <defs><linearGradient id="panda-sky" x2="0" y2="1"><stop stop-color="#c1ded8"/><stop offset="1" stop-color="#e8e9d1"/></linearGradient></defs>
    <rect width="1200" height="800" fill="url(#panda-sky)"/><circle cx="952" cy="142" r="56" fill="#fff5c8" opacity=".85"/>
    <path d="M0 465q180-50 355 0t360 0 485 0v335H0Z" fill="#a6c8b7"/>
    <path d="M0 540q190-40 390 0t410 0 400 0" fill="none" stroke="#eef3df" stroke-width="7" opacity=".7"/>
    <path d="M0 620q220-45 430 0t420 0 350 0" fill="none" stroke="#eef3df" stroke-width="5" opacity=".6"/>
    <g class="leaf" transform="translate(170 275)"><path d="M0 56q43-82 105-53-16 74-105 53Z" fill="#6d9c69"/><path d="m8 54 80-42" stroke="#d4e4ae" stroke-width="4"/></g>
    <g class="leaf" transform="translate(920 320) scale(.8)"><path d="M0 56q43-82 105-53-16 74-105 53Z" fill="#6d9c69"/><path d="m8 54 80-42" stroke="#d4e4ae" stroke-width="4"/></g>
    <g fill="#e9b5b4" stroke="#d88f94" stroke-width="4">
      <path class="petal" d="M600 560q-96-104-5-165 82 73 5 165Z"/>
      <path class="petal" d="M600 560q24-143 125-112 8 103-125 112Z"/>
      <path class="petal" d="M600 560q118-83 169 4-64 87-169-4Z"/>
      <path class="petal" d="M600 560q144 14 114 116-102 13-114-116Z"/>
      <path class="petal" d="M600 560q78 121-11 168-84-70 11-168Z"/>
      <path class="petal" d="M600 560q-23 142-123 111-8-101 123-111Z"/>
      <path class="petal" d="M600 560q-121 81-169-5 65-88 169 5Z"/>
      <path class="petal" d="M600 560q-144-15-113-116 103-13 113 116Z"/>
    </g>
    <ellipse cx="600" cy="580" rx="170" ry="31" fill="#76a77b" stroke="#527c5c" stroke-width="7"/>
    <g class="panda-breathe">
      <ellipse cx="600" cy="471" rx="111" ry="124" fill="#fffdf3" stroke="#233d36" stroke-width="9"/>
      <circle cx="527" cy="375" r="36" fill="#263832"/><circle cx="675" cy="375" r="36" fill="#263832"/>
      <ellipse cx="551" cy="471" rx="25" ry="34" fill="#253b34" transform="rotate(22 551 471)"/>
      <ellipse cx="650" cy="471" rx="25" ry="34" fill="#253b34" transform="rotate(-22 650 471)"/>
      <path class="panda-eyes-closed" d="M565 454q15 14 30 0m13 0q15 14 30 0" fill="none" stroke="#243832" stroke-width="6" stroke-linecap="round"/>
      <path class="panda-eyes-open" d="M574 448v15m54-15v15" fill="none" stroke="#243832" stroke-width="7" stroke-linecap="round"/>
      <ellipse cx="601" cy="482" rx="11" ry="8" fill="#263832"/><path d="M601 490q-3 17-17 16m17-16q3 17 17 16" fill="none" stroke="#263832" stroke-width="5" stroke-linecap="round"/>
      <path d="M539 539q60 43 121 0l38 41q-89 66-188 0Z" fill="#273c35"/>
      <path d="M536 578q-50-14-75 21 51 24 98 0m105-21q50-14 75 21-51 24-98 0" fill="#fffdf3" stroke="#233d36" stroke-width="7"/>
    </g>
  </svg>`;
  function drawScene(scene) {
    els.session.dataset.scene = scene;
    els.session.dataset.view = active?.view || data._focus_ui.view || "original";
    els.sceneArt.innerHTML = scene === "panda" ? pandaSvg : bearSvg;
  }
  function elapsedMs(now = Date.now()) {
    if (!active) return 0;
    const end = active.pausedAt || now;
    const paused = (active.pauses || []).reduce((total, pause) => {
      const start = Number(pause.startedAt) || 0;
      const finish = Number(pause.endedAt) || end;
      return total + Math.max(0, Math.min(end, finish) - start);
    }, 0);
    if (active.pausedAt && active.pauseStartedAt) {
      return Math.max(0, end - Number(active.startedMs) - paused);
    }
    return Math.max(0, end - Number(active.startedMs) - paused);
  }
  function timeRemaining() {
    return Math.max(0, Number(active?.plannedMs || 0) - elapsedMs());
  }
  function totalPausedMs() {
    if (!active) return 0;
    return (active.pauses || []).reduce((total, pause) => {
      return total + Math.max(0, Number(pause.endedAt || Date.now()) - Number(pause.startedAt || 0));
    }, 0);
  }
  function formatTime(ms) {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds % 3600 / 60);
    const secs = seconds % 60;
    return hours ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}` :
      `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  function showSession() {
    els.setup.hidden = true;
    els.session.hidden = false;
    els.finishCard.hidden = true;
    els.celebration.hidden = true;
    els.session.dataset.paused = String(Boolean(active?.pausedAt));
    els.pause.textContent = active?.pausedAt ? "Resume" : "Pause";
    els.timerStatus.textContent = active?.pausedAt ? "Paused. Take the time you need." : "One breath. One next step.";
    els.sessionTask.textContent = active?.task_id ? taskTitle(taskById(active.task_id)) : "";
    drawScene(active?.scene || settings.focus_scene);
    els.session.dataset.complete = "false";
    els.sessionVolume.value = String(Math.round(currentVolume(active?.soundType || "none") * 100));
    updateSessionDisplay(true);
    revealControls();
  }
  function updateSessionDisplay(forceAnnounce = false) {
    if (!active || active.isBreak) return;
    const remaining = timeRemaining();
    const text = formatTime(remaining);
    els.timer.textContent = text;
    els.timer.setAttribute("aria-label", `${text} remaining`);
    const progress = Math.min(100, Math.max(0, elapsedMs() / active.plannedMs * 100));
    els.progress.setAttribute("aria-valuenow", String(Math.round(progress)));
    els.progressBar.style.width = `${progress}%`;
    els.sceneArt.style.setProperty("--progress", `${progress}%`);
    els.sceneArt.style.setProperty("--bear-offset", `${progress * 3.8}%`);
    const flag = els.sceneArt.querySelector(".summit-flag");
    if (flag) flag.style.opacity = String(Math.max(.12, progress / 100));
    els.sceneArt.querySelectorAll(".petal").forEach((petal, index) => {
      const growth = Math.max(0, Math.min(1, progress / 100 * (1.45 - index * .07)));
      petal.style.opacity = String(.12 + growth * .88);
      petal.style.transform = `scale(${.68 + growth * .32})`;
    });
    els.session.dataset.complete = String(progress >= 100);
    const minute = Math.ceil(remaining / 60000);
    if (forceAnnounce || minute !== lastAnnouncedMinute) {
      els.timer.setAttribute("aria-live", "polite");
      window.setTimeout(() => els.timer.setAttribute("aria-live", "off"), 800);
      lastAnnouncedMinute = minute;
    }
    if (remaining <= 0) finishSession(true);
  }
  function startTicker() {
    clearInterval(ticker);
    ticker = window.setInterval(() => {
      if (active?.isBreak) {
        const remaining = timeRemaining();
        els.timer.textContent = formatTime(remaining);
        els.timer.setAttribute("aria-label", `${formatTime(remaining)} remaining`);
        els.progressBar.style.width = `${Math.min(100, elapsedMs() / active.plannedMs * 100)}%`;
        if (remaining <= 0) finishBreak();
      } else if (active && !active.pausedAt) updateSessionDisplay();
    }, 250);
  }

  function dbOpen() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("This browser does not support local audio storage."));
      const request = indexedDB.open(AUDIO_DB, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(AUDIO_STORE)) request.result.createObjectStore(AUDIO_STORE, { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open local audio storage."));
    });
  }
  async function dbPut(record) {
    const db = await dbOpen();
    return new Promise((resolve, reject) => {
      const request = db.transaction(AUDIO_STORE, "readwrite").objectStore(AUDIO_STORE).put(record);
      request.onsuccess = () => { db.close(); resolve(); };
      request.onerror = () => { db.close(); reject(request.error); };
    });
  }
  async function dbGet(id) {
    const db = await dbOpen();
    return new Promise((resolve, reject) => {
      const request = db.transaction(AUDIO_STORE, "readonly").objectStore(AUDIO_STORE).get(id);
      request.onsuccess = () => { db.close(); resolve(request.result || null); };
      request.onerror = () => { db.close(); reject(request.error); };
    });
  }
  async function dbDelete(id) {
    const db = await dbOpen();
    return new Promise((resolve, reject) => {
      const request = db.transaction(AUDIO_STORE, "readwrite").objectStore(AUDIO_STORE).delete(id);
      request.onsuccess = () => { db.close(); resolve(); };
      request.onerror = () => { db.close(); reject(request.error); };
    });
  }
  async function prepareSelectedAudio() {
    const track = trackById(els.trackSelect.value || data._focus_ui.fileTrackId);
    els.removeFile.hidden = !track || track.kind !== "file";
    if (!track || track.kind !== "file") return;
    try {
      const stored = await dbGet(track.id);
      if (!stored?.file) {
        els.fileStatus.textContent = "Add this file on this device to play it.";
        return;
      }
      if (selectedTrackObjectUrl) URL.revokeObjectURL(selectedTrackObjectUrl);
      selectedTrackObjectUrl = URL.createObjectURL(stored.file);
      els.audio.src = selectedTrackObjectUrl;
      els.audio.loop = false;
      els.fileStatus.textContent = `${track.title} is ready on this device.`;
    } catch (error) {
      els.fileStatus.textContent = `${error.message || "Local file storage is unavailable"} Add an audio URL instead.`;
    }
  }
  async function chooseFiles(files) {
    const list = [...files];
    if (!list.length) return;
    setSetupStatus("");
    let saved = 0;
    for (const file of list) {
      if (file.size > MAX_FILE_BYTES) {
        setSetupStatus(`${file.name} is over 100 MB and was skipped.`, true);
        continue;
      }
      const mime = file.type || "";
      const extension = file.name.split(".").pop().toLowerCase();
      const likelyAudio = mime.startsWith("audio/") || ["mp3", "m4a", "aac", "wav", "ogg", "flac"].includes(extension);
      if (!likelyAudio || (mime && els.audio.canPlayType(mime) === "" && ["mp3", "m4a", "aac", "wav"].includes(extension))) {
        setSetupStatus(`${file.name} may not play in this browser. Try an mp3 or m4a file.`, true);
        if (!likelyAudio) continue;
      }
      try {
        if (navigator.storage?.estimate) {
          const estimate = await navigator.storage.estimate();
          if (estimate.quota && estimate.usage + file.size > estimate.quota) {
            setSetupStatus("There may not be enough browser storage for this file. Remove audio or choose a smaller file.", true);
            continue;
          }
        }
        if (navigator.storage?.persist) await navigator.storage.persist().catch(() => false);
        const id = uuid();
        await dbPut({ id, file, name: file.name, size: file.size, type: mime, saved_at: Date.now() });
        const now = Date.now();
        data.focus_tracks.push({ id, kind: "file", title: file.name, url: null, updated_at: now, deleted_at: null });
        saved++;
      } catch (_) {
        setSetupStatus("Could not save this audio file in local browser storage.", true);
      }
    }
    refreshTracks();
    if (saved) {
      els.sound.value = "file";
      els.trackSelect.value = fileTracks().slice(-saved)[0]?.id || "";
      data._focus_ui.fileTrackId = els.trackSelect.value;
      await prepareSelectedAudio();
      setSetupStatus(`${saved} audio file${saved === 1 ? "" : "s"} saved on this device only.`);
    }
    persist();
    els.fileInput.value = "";
  }
  async function removeSelectedFile() {
    const track = trackById(els.trackSelect.value || data._focus_ui.fileTrackId);
    if (!track || track.kind !== "file" || !confirm(`Remove “${track.title}” from this device?`)) return;
    try { await dbDelete(track.id); } catch (_) {}
    track.deleted_at = Date.now();
    track.updated_at = Date.now();
    if (selectedTrackObjectUrl) URL.revokeObjectURL(selectedTrackObjectUrl);
    selectedTrackObjectUrl = "";
    els.audio.pause();
    els.audio.removeAttribute("src");
    data._focus_ui.fileTrackId = "";
    refreshTracks();
    saveUiChoices();
    els.fileStatus.textContent = "File removed from this device.";
  }
  function parseYoutube(raw) {
    let url;
    try { url = new URL(raw); } catch (_) { return null; }
    if (!["https:", "http:"].includes(url.protocol)) return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    let videoId = "";
    let playlistId = url.searchParams.get("list") || "";
    if (host === "youtu.be") videoId = url.pathname.split("/").filter(Boolean)[0] || "";
    else if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
      if (url.pathname === "/watch") videoId = url.searchParams.get("v") || "";
      else {
        const parts = url.pathname.split("/").filter(Boolean);
        if (["shorts", "live", "embed"].includes(parts[0])) videoId = parts[1] || "";
      }
    } else return null;
    if (videoId && !/^[\w-]{11}$/.test(videoId)) return null;
    if (!videoId && !playlistId) return null;
    return { videoId, playlistId, url: url.href };
  }
  function youtubeEmbedUrl(track) {
    const parsed = parseYoutube(track.url);
    if (!parsed) return "";
    if (parsed.videoId) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(parsed.videoId)}?playsinline=1&rel=0`;
    return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(parsed.playlistId)}&playsinline=1`;
  }
  function addOrUpdateLink() {
    const kind = els.linkKind.value;
    const raw = els.linkUrl.value.trim();
    if (!raw) return setSetupStatus("Paste an audio or YouTube link first.", true);
    let url;
    let title = els.linkTitle.value.trim();
    if (kind === "audio_url") {
      try { url = new URL(raw); } catch (_) { return setSetupStatus("Enter a valid direct .mp3 or .m4a URL.", true); }
      if (!["https:", "http:"].includes(url.protocol) || !/\.(mp3|m4a)$/i.test(url.pathname)) {
        return setSetupStatus("Use a direct link to an .mp3 or .m4a audio file.", true);
      }
      if (url.protocol === "http:" && location.protocol === "https:") {
        return setSetupStatus("This page cannot play an insecure audio link. Use an https URL.", true);
      }
      url = url.href;
    } else {
      const parsed = parseYoutube(raw);
      if (!parsed) return setSetupStatus("Enter a YouTube watch, youtu.be, shorts, live or playlist link.", true);
      url = parsed.url;
    }
    if (!title) title = kind === "youtube" ? "YouTube focus track" : new URL(url).pathname.split("/").pop() || "Audio link";
    const existing = activeRows(data.focus_tracks).find(track => track.kind === kind && track.url === url);
    const now = Date.now();
    let selectedId;
    if (existing) {
      existing.title = title;
      existing.updated_at = now;
      selectedId = existing.id;
    } else {
      const id = uuid();
      data.focus_tracks.push({ id, kind, title, url, updated_at: now, deleted_at: null });
      selectedId = id;
    }
    els.sound.value = "link";
    refreshTracks();
    els.linkSelect.value = selectedId;
    data._focus_ui.linkTrackId = selectedId;
    updateLinkActions();
    els.linkUrl.value = url;
    els.linkTitle.value = title;
    saveUiChoices();
    setSetupStatus("Link saved in this device's Compass data.");
  }
  function removeCurrentLink() {
    const track = trackById(els.linkSelect.value);
    if (!track || !confirm(`Remove “${track.title}” from this device?`)) return;
    track.deleted_at = Date.now();
    track.updated_at = Date.now();
    if (data._focus_ui.linkTrackId === track.id) data._focus_ui.linkTrackId = "";
    refreshTracks();
    saveUiChoices();
    setSetupStatus("Link removed.");
  }

  function audioKind(track, sound) {
    if (track?.kind === "file") return "file";
    if (track?.kind === "audio_url") return "audio_url";
    if (track?.kind === "youtube") return "youtube";
    return ["rain", "brown", "pink", "white"].includes(sound) ? "builtin" : "none";
  }
  function setupAudioGraph() {
    if (!audioContext) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) throw new Error("Built-in audio is not supported in this browser.");
      audioContext = new AudioContext();
      masterGain = audioContext.createGain();
      masterGain.connect(audioContext.destination);
    }
    masterGain.gain.setValueAtTime(muted ? 0 : currentVolume(active.soundType), audioContext.currentTime);
  }
  function makeNoiseBuffer() {
    const length = audioContext.sampleRate * 5;
    const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) channel[i] = Math.random() * 2 - 1;
    return buffer;
  }
  function startBuiltinNoise(type) {
    setupAudioGraph();
    const context = audioContext;
    const buffer = makeNoiseBuffer();
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    let node = source;
    if (type === "brown" || type === "rain") {
      const low = context.createBiquadFilter();
      low.type = "lowpass";
      low.frequency.value = type === "rain" ? 4200 : 650;
      low.Q.value = .2;
      node.connect(low);
      node = low;
    } else if (type === "pink") {
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 3400;
      node.connect(filter);
      node = filter;
    }
    if (type === "rain") {
      const high = context.createBiquadFilter();
      high.type = "highpass";
      high.frequency.value = 750;
      node.connect(high);
      node = high;
    }
    const gain = context.createGain();
    gain.gain.value = type === "white" ? .075 : type === "rain" ? .16 : .12;
    node.connect(gain);
    gain.connect(masterGain);
    source.start();
    noiseSources = [source];
    context.resume().catch(() => {});
  }
  function startAudio() {
    const track = selectedTrack();
    const sound = els.sound.value;
    active.soundType = audioKind(track, sound);
    active.track_id = track?.id || null;
    if (active.soundType === "none" || active.soundType === "youtube") return;
    if (["rain", "brown", "pink", "white"].includes(sound)) {
      try { startBuiltinNoise(sound); } catch (error) { setSessionStatus(error.message); }
      return;
    }
    if (track?.kind === "audio_url") {
      els.audio.src = track.url;
      els.audio.loop = els.loop.checked;
    }
    if (track?.kind === "file" && selectedTrackObjectUrl) {
      els.audio.src = selectedTrackObjectUrl;
      els.audio.loop = false;
    }
    if (!els.audio.src) {
      setSessionStatus("Choose a saved file or link before starting sound.");
      return;
    }
    els.audio.volume = muted ? 0 : currentVolume(active.soundType);
    els.audio.play().catch(() => setSessionStatus("Audio could not start. Pause and resume to retry, or choose another track."));
  }
  function stopAudio(fade = false) {
    if (audioContext && masterGain) {
      const now = audioContext.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(masterGain.gain.value, now);
      if (fade) masterGain.gain.linearRampToValueAtTime(0, now + 3);
      else masterGain.gain.setValueAtTime(0, now);
      noiseSources.forEach(source => { try { source.stop(now + (fade ? 3 : 0)); } catch (_) {} });
      noiseSources = [];
      if (!fade) audioContext.suspend().catch(() => {});
    }
    if (!els.audio.paused) {
      if (fade) {
        const initial = els.audio.volume;
        const started = Date.now();
        const fadeId = window.setInterval(() => {
          const ratio = Math.max(0, 1 - (Date.now() - started) / 3000);
          els.audio.volume = initial * ratio;
          if (!ratio) { clearInterval(fadeId); els.audio.pause(); }
        }, 100);
      } else els.audio.pause();
    }
  }
  function pauseAudio() {
    if (audioContext?.state === "running") audioContext.suspend().catch(() => {});
    els.audio.pause();
  }
  function resumeAudio() {
    if (active?.soundType === "builtin" && audioContext?.state === "suspended") audioContext.resume().catch(() => {});
    else if (active?.soundType === "file" || active?.soundType === "audio_url") {
      els.audio.volume = muted ? 0 : currentVolume(active.soundType);
      els.audio.play().catch(() => {});
    }
  }
  function showYoutubePlayer(track) {
    const src = youtubeEmbedUrl(track);
    if (!src) return setSessionStatus("That YouTube link could not be opened in the mini player.");
    els.youtubePlayer.replaceChildren();
    const frame = document.createElement("iframe");
    frame.title = `${track.title || "YouTube video"} · official YouTube player`;
    frame.src = src;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    frame.allowFullscreen = true;
    els.youtubePlayer.append(frame);
    els.youtubePlayer.hidden = false;
    els.session.dataset.youtube = "true";
    setSessionStatus("Press Play in the official YouTube player to start video and sound.");
  }

  function requestFullscreen() {
    const target = document.documentElement;
    if (document.fullscreenElement || !target.requestFullscreen) return;
    try {
      const request = target.requestFullscreen({ navigationUI: "hide" });
      if (request?.catch) request.catch(() => {});
    } catch (_) {}
  }
  async function requestWakeLock() {
    if (!("wakeLock" in navigator)) {
      els.wakeHint.hidden = false;
      return;
    }
    if (wakeLock) return;
    els.wakeHint.hidden = true;
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } catch (_) {
      els.wakeHint.hidden = false;
    }
  }
  function releaseWakeLock() {
    if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
  }
  function configureMediaSession(state) {
    if (!("mediaSession" in navigator)) return;
    try {
      if (state === "none") {
        navigator.mediaSession.playbackState = "none";
        navigator.mediaSession.setActionHandler("play", null);
        navigator.mediaSession.setActionHandler("pause", null);
        return;
      }
      if ("MediaMetadata" in window) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: active?.task_id ? taskTitle(taskById(active.task_id)) : "Focus session",
          artist: "Blueprint Compass",
          album: `${Math.round(Number(active?.plannedMs || 0) / 60000)} minute focus`
        });
      }
      navigator.mediaSession.playbackState = state;
      navigator.mediaSession.setActionHandler("play", resumeSession);
      navigator.mediaSession.setActionHandler("pause", () => pauseSession());
    } catch (_) {}
  }
  function beginSession(isBreak = false) {
    saveUiChoices();
    if (!isBreak) {
      const selected = selectedTrack();
      if (els.sound.value === "file" && (!selected || !selectedTrackObjectUrl)) {
        setSetupStatus("Choose an audio file stored on this device, or choose another sound.", true);
        return;
      }
      if (els.sound.value === "link" && !selected) {
        setSetupStatus("Save or select a link first.", true);
        return;
      }
    }
    requestFullscreen();
    const now = Date.now();
    const minutes = isBreak ? 5 : validMinutes(els.duration.value);
    const task = isBreak ? null : taskById(els.task.value);
    active = {
      id: uuid(),
      startedAt: iso(now),
      startedMs: now,
      plannedMs: minutes * 60000,
      pauses: [],
      pausedAt: null,
      pauseStartedAt: null,
      scene: isBreak ? settings.focus_scene : els.scene.value,
      view: data._focus_ui.view || "original",
      task_id: task?.id || null,
      track_id: null,
      soundType: "none",
      isBreak
    };
    lastAnnouncedMinute = null;
    data._focus_active = active;
    persist();
    showSession();
    els.sessionSoundControl.hidden = isBreak || ["none", "youtube"].includes(active.soundType);
    els.timerStatus.textContent = isBreak ? "Rest your eyes. Let the next block wait." : "One breath. One next step.";
    if (isBreak) {
      els.sessionLabel.textContent = "REST · 5 MINUTES";
      els.sessionTask.textContent = "";
      els.timer.textContent = formatTime(active.plannedMs);
      els.timer.setAttribute("aria-label", "05:00 remaining");
    } else {
      els.sessionLabel.textContent = "FOCUS BLOCK";
      startAudio();
      els.sessionSoundControl.hidden = ["none", "youtube"].includes(active.soundType);
      paintVolume();
      configureMediaSession("playing");
      data._focus_active = active;
      persist();
      if (active.soundType === "youtube" && els.youtubeMini.checked) showYoutubePlayer(selectedTrack());
      else if (active.soundType === "youtube") setSessionStatus("YouTube stays in its video player. No audio is extracted.");
      if (active.soundType === "none") setSessionStatus("");
    }
    els.pause.focus();
    requestWakeLock();
    startTicker();
  }
  function pauseSession(auto = false) {
    if (!active || active.pausedAt) return;
    const now = Date.now();
    active.pausedAt = now;
    active.pauseStartedAt = now;
    active.pauses.push({ startedAt: now, endedAt: null });
    data._focus_active = active;
    els.session.dataset.paused = "true";
    els.pause.textContent = "Resume";
    els.timerStatus.textContent = auto ? "Paused while this tab was hidden." : "Paused. Take the time you need.";
    if (active.soundType === "youtube" && els.youtubeMini.checked) {
      setSessionStatus("Timer paused. Pause YouTube in its player too.");
    }
    configureMediaSession("paused");
    pauseAudio();
    releaseWakeLock();
    persist();
    revealControls();
  }
  function resumeSession() {
    if (!active?.pausedAt) return;
    const now = Date.now();
    const openPause = active.pauses[active.pauses.length - 1];
    if (openPause && !openPause.endedAt) openPause.endedAt = now;
    active.pausedAt = null;
    active.pauseStartedAt = null;
    data._focus_active = active;
    els.session.dataset.paused = "false";
    els.pause.textContent = "Pause";
    els.timerStatus.textContent = "One breath. One next step.";
    if (active.soundType === "youtube" && els.youtubeMini.checked) {
      setSessionStatus("Resume YouTube in its player when you are ready.");
    }
    configureMediaSession("playing");
    persist();
    requestWakeLock();
    resumeAudio();
    updateSessionDisplay(true);
    revealControls();
  }
  function mondayOf(date) {
    const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const day = (copy.getDay() + 6) % 7;
    copy.setDate(copy.getDate() - day);
    copy.setHours(0, 0, 0, 0);
    return copy;
  }
  function sumFocusBetween(start, end) {
    return activeRows(data.focus_sessions).filter(session => {
      const at = Date.parse(session.finished_at || "");
      return Number.isFinite(at) && at >= start && at < end;
    }).reduce((sum, session) => sum + Math.max(0, Number(session.focused_ms) || 0), 0);
  }
  function focusDayStreak() {
    const minutesByDate = new Map();
    activeRows(data.focus_sessions).forEach(session => {
      const date = localDateKey(session.finished_at);
      if (date) minutesByDate.set(date, (minutesByDate.get(date) || 0) + (Number(session.focused_ms) || 0) / 60000);
    });
    const today = localToday();
    const cursor = new Date();
    cursor.setHours(0, 0, 0, 0);
    let streak = 0;
    let missedYesterday = false;
    for (let days = 0; days < 730; days++) {
      const date = localDateKey(cursor);
      const friday = cursor.getDay() === 5;
      if (friday && !data.task_friday_any?.[date]) {
        cursor.setDate(cursor.getDate() - 1);
        continue;
      }
      if ((minutesByDate.get(date) || 0) >= 15) {
        streak++;
        missedYesterday = false;
      } else if (date === today && streak === 0) {
        cursor.setDate(cursor.getDate() - 1);
        continue;
      } else if (missedYesterday) break;
      else missedYesterday = true;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }
  function checkUnlocks(totalMinutes) {
    const unlocked = settings.focus_unlocked;
    const newly = [];
    UNLOCK_HOURS.forEach(hours => {
      if (totalMinutes >= hours * 60 && !unlocked.includes(hours)) {
        unlocked.push(hours);
        newly.push(hours);
      }
    });
    settings.focus_unlocked = unlocked;
    return newly;
  }
  function nextMotivator(taskId, date) {
    const motivators = activeRows(data.motivators);
    if (!motivators.length) return null;
    const used = new Set(activeRows(data.task_ticks)
      .filter(tick => String(tick.task_id) === String(taskId) && tick.date === date)
      .map(tick => String(tick.motivator_id)));
    return motivators.find(motivator => !used.has(String(motivator.id))) || null;
  }
  function addTaskTick(taskId) {
    if (!taskId || !settings.focus_auto_tick) return null;
    const date = localToday();
    const motivator = nextMotivator(taskId, date);
    if (!motivator) return null;
    const now = Date.now();
    const tick = {
      id: uuid(), task_id: taskId, motivator_id: motivator.id, date,
      at: iso(now), updated_at: now, deleted_at: null
    };
    data.task_ticks.push(tick);
    persist();
    return tick;
  }
  function displayUndo(tick) {
    if (!tick) return;
    undoTickId = tick.id;
    els.undo.hidden = false;
    els.undo.replaceChildren(document.createTextNode("Task motivator ticked. "));
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Undo";
    button.setAttribute("aria-label", "Undo task motivator tick");
    button.addEventListener("click", undoTaskTick, { once: true });
    els.undo.append(button);
    clearTimeout(undoTimer);
    undoTimer = window.setTimeout(() => {
      els.undo.hidden = true;
      undoTickId = "";
    }, 5000);
  }
  function undoTaskTick() {
    if (!undoTickId) return;
    const tick = data.task_ticks.find(row => row.id === undoTickId && !row.deleted_at);
    if (tick) {
      const now = Date.now();
      tick.deleted_at = now;
      tick.updated_at = now;
      persist();
      els.undo.textContent = "Task motivator tick undone.";
      window.setTimeout(() => { els.undo.hidden = true; }, 1800);
    }
    clearTimeout(undoTimer);
    undoTickId = "";
  }
  function appendStat(label, value) {
    const item = document.createElement("div");
    const number = document.createElement("b");
    number.textContent = value;
    const caption = document.createElement("span");
    caption.textContent = label;
    item.append(number, caption);
    els.finishStats.append(item);
  }
  function finishSession(natural = false) {
    if (!active || active.isBreak) return;
    const ending = active;
    const now = Date.now();
    const focused = Math.min(ending.plannedMs, elapsedMs(now));
    const focusedMinutes = Math.floor(focused / 60000);
    const plannedMinutes = Math.round(ending.plannedMs / 60000);
    const isComplete = Boolean(natural && focused >= ending.plannedMs);
    const finishedAt = iso(now);
    const endedAt = Number(ending.startedMs) + ending.plannedMs + totalPausedMs();
    const sessionRow = {
      id: ending.id,
      task_id: ending.task_id || null,
      scene: ending.scene,
      planned_min: plannedMinutes,
      focused_ms: Math.round(focused),
      started_at: ending.startedAt,
      ends_at: iso(endedAt),
      finished_at: finishedAt,
      completed: isComplete,
      track_id: ending.track_id || null,
      updated_at: now,
      deleted_at: null
    };
    data.focus_sessions.push(sessionRow);
    active = null;
    data._focus_active = null;
    persist();
    clearInterval(ticker);
    stopAudio(true);
    configureMediaSession("none");
    releaseWakeLock();
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    const totalMs = activeRows(data.focus_sessions).reduce((sum, row) => sum + (Number(row.focused_ms) || 0), 0);
    const totalMinutes = Math.floor(totalMs / 60000);
    const newUnlocks = checkUnlocks(totalMinutes);
    refreshViews();
    persist();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const tomorrow = new Date(todayStart);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const todayMs = sumFocusBetween(todayStart.getTime(), tomorrow.getTime());
    const thisMonday = mondayOf(new Date());
    const nextMonday = new Date(thisMonday);
    nextMonday.setDate(nextMonday.getDate() + 7);
    const prevMonday = new Date(thisMonday);
    prevMonday.setDate(prevMonday.getDate() - 7);
    const thisWeekMinutes = Math.floor(sumFocusBetween(thisMonday.getTime(), nextMonday.getTime()) / 60000);
    const lastWeekMinutes = Math.floor(sumFocusBetween(prevMonday.getTime(), thisMonday.getTime()) / 60000);
    const summitsToday = activeRows(data.focus_sessions).filter(row => localDateKey(row.finished_at) === localToday() && earnedSummit(row)).length;
    const summitsTotal = activeRows(data.focus_sessions).filter(earnedSummit).length;
    els.finishTitle.textContent = isComplete ? "Beautiful work." : "Good work showing up.";
    els.finishCopy.textContent = isComplete
      ? `${plannedMinutes} minutes of focus${earnedSummit(sessionRow) ? " · Summit earned" : ""}.`
      : `${focusedMinutes} focused minute${focusedMinutes === 1 ? "" : "s"} recorded. Early finishes do not earn a Summit.`;
    els.finishStats.replaceChildren();
    appendStat("Focused today", `${Math.floor(todayMs / 60000)} min`);
    appendStat("This week", `${thisWeekMinutes} min`);
    appendStat("Week vs last", `${thisWeekMinutes - lastWeekMinutes >= 0 ? "+" : ""}${thisWeekMinutes - lastWeekMinutes} min`);
    appendStat("Summits today", String(summitsToday));
    appendStat("Summits total", String(summitsTotal));
    appendStat("Focus-day streak", `${focusDayStreak()} days`);
    appendStat("Total focus", `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`);
    els.finishCard.hidden = false;
    els.finishCard.focus();
    els.session.dataset.paused = "true";
    els.pause.disabled = true;
    els.end.disabled = true;
    const viewNames = { 1: "Sunrise", 5: "Snowy peak", 10: "Autumn", 25: "Starry night", 50: "Cherry blossoms", 100: "Golden hour" };
    els.sessionStatus.textContent = newUnlocks.length
      ? `New view unlocked: ${newUnlocks.map(hour => `${viewNames[hour]} (${hour} hour${hour === 1 ? "" : "s"})`).join(", ")} total focus.`
      : "";
    displayUndo(addTaskTick(ending.task_id));
    if (isComplete) {
      const youtubeVisible = ending.soundType === "youtube" && !els.youtubePlayer.hidden;
      els.celebration.hidden = youtubeVisible;
      if (!youtubeVisible) {
        clearTimeout(celebrationTimer);
        celebrationTimer = window.setTimeout(() => { els.celebration.hidden = true; }, 2600);
      }
      if ("vibrate" in navigator) navigator.vibrate([50, 35, 75]);
    } else els.celebration.hidden = true;
    playEndChime();
  }
  function earnedSummit(row) {
    return Boolean(row.completed && Number(row.planned_min) >= 10 &&
      Number(row.focused_ms) >= Number(row.planned_min) * 60000 * .9);
  }
  function finishBreak() {
    if (!active?.isBreak) return;
    active = null;
    data._focus_active = null;
    persist();
    clearInterval(ticker);
    configureMediaSession("none");
    releaseWakeLock();
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    els.finishTitle.textContent = "Rest complete.";
    els.finishCopy.textContent = "Your five-minute pause is over. Return when you are ready.";
    els.finishStats.replaceChildren();
    appendStat("Rested", "5 min");
    els.finishCard.hidden = false;
    els.finishCard.focus();
    els.pause.disabled = true;
    els.end.disabled = true;
  }
  function endEarly() {
    if (!active) return;
    if (active.isBreak) {
      if (confirm("End this rest timer now?")) finishBreak();
      return;
    }
    const minutes = Math.floor(elapsedMs() / 60000);
    if (!confirm("End this focus session early? The time will be recorded, but an early finish does not earn a Summit.")) return;
    finishSession(false);
    if (minutes < 5) els.finishCopy.textContent = "Less than five minutes focused. This short block is saved locally, without a Summit.";
  }
  function startRest() {
    const source = els.sound.value;
    els.finishCard.hidden = true;
    els.pause.disabled = false;
    els.end.disabled = false;
    els.setup.hidden = false;
    els.session.hidden = true;
    els.sound.value = "none";
    updateSoundFields();
    beginSession(true);
    els.sound.value = source;
    updateSoundFields();
    saveUiChoices();
  }
  function backToSetup() {
    clearTimeout(celebrationTimer);
    els.celebration.hidden = true;
    els.finishCard.hidden = true;
    els.pause.disabled = false;
    els.end.disabled = false;
    els.session.hidden = true;
    els.setup.hidden = false;
    els.youtubePlayer.replaceChildren();
    els.youtubePlayer.hidden = true;
    els.session.dataset.youtube = "false";
    releaseWakeLock();
    els.start.focus();
    if (location.search) history.replaceState(null, "", location.pathname);
  }
  function revealControls() {
    els.session.classList.remove("controls-hidden");
    clearTimeout(idleTimer);
    if (active && !active.pausedAt && els.finishCard.hidden && !els.session.hidden) {
      idleTimer = window.setTimeout(() => els.session.classList.add("controls-hidden"), 5000);
    }
  }
  function restoreActive() {
    if (!active || !Number.isFinite(Number(active.startedMs)) || !Number.isFinite(Number(active.plannedMs))) {
      active = null;
      data._focus_active = null;
      persist();
      return;
    }
    if (active.isBreak) {
      active = null;
      data._focus_active = null;
      persist();
      return;
    }
    if (!active.pauses) active.pauses = [];
    showSession();
    if (!active) return;
    configureMediaSession(active.pausedAt ? "paused" : "playing");
    if (active.soundType === "file" && active.track_id) {
      els.sound.value = "file";
      els.trackSelect.value = active.track_id;
      prepareSelectedAudio().then(() => { if (!active?.pausedAt) resumeAudio(); });
    } else if (active.soundType === "audio_url" && active.track_id) {
      const track = trackById(active.track_id);
      if (track) els.audio.src = track.url;
      if (!active.pausedAt) resumeAudio();
    } else if (active.soundType === "youtube" && active.track_id) {
      const track = trackById(active.track_id);
      if (els.youtubeMini.checked && track) showYoutubePlayer(track);
    } else if (active.soundType === "builtin" && !active.pausedAt) {
      try { startBuiltinNoise(data._focus_ui.source || "rain"); } catch (_) {}
    }
    if (active.pausedAt) releaseWakeLock();
    else requestWakeLock();
    startTicker();
    if (active.pausedAt) setSessionStatus("Your saved session is paused.");
    else setSessionStatus("Session resumed from its saved timestamp.");
  }
  function init() {
    const requestedTask = new URLSearchParams(location.search).get("task");
    populateTasks();
    const ui = data._focus_ui;
    updateDuration(requestedTask && taskById(requestedTask) ? taskById(requestedTask).minutes : settings.focus_default_minutes, false);
    els.scene.value = settings.focus_scene;
    els.autoTick.checked = settings.focus_auto_tick;
    els.sound.value = ["none", "rain", "brown", "pink", "white", "file", "link"].includes(ui.source) ? ui.source : "none";
    els.shuffle.checked = Boolean(ui.shuffle);
    els.loop.checked = ui.loop !== false;
    els.youtubeMini.checked = Boolean(ui.youtubeMini);
    els.task.value = taskById(requestedTask)?.id || ui.taskId || "";
    populateTasks();
    if (requestedTask && taskById(requestedTask)) updateDuration(taskById(requestedTask).minutes, false);
    refreshTracks();
    els.trackSelect.value = ui.fileTrackId || "";
    els.linkSelect.value = ui.linkTrackId || "";
    refreshTracks();
    if (trackById(els.linkSelect.value)) {
      els.linkUrl.value = trackById(els.linkSelect.value).url || "";
      els.linkTitle.value = trackById(els.linkSelect.value).title || "";
      els.linkKind.value = trackById(els.linkSelect.value).kind;
    }
    els.youtubeMini.checked = Boolean(ui.youtubeMini);
    updateLinkActions();
    els.volumeRow.hidden = selectedSourceForVolume() === "youtube";
    els.sessionSoundControl.hidden = true;
    els.fileOptions.hidden = els.sound.value !== "file";
    els.linkOptions.hidden = els.sound.value !== "link";
    els.duration.addEventListener("input", () => updateDuration(els.duration.value));
    document.querySelectorAll(".preset").forEach(button => button.addEventListener("click", () => updateDuration(button.dataset.minutes)));
    els.scene.addEventListener("change", () => { settings.focus_scene = els.scene.value; persist(); });
    refreshViews();
    els.view.addEventListener("change", () => { data._focus_ui.view = els.view.value; persist(); });
    els.task.addEventListener("change", () => {
      populateTasks();
      data._focus_ui.taskId = els.task.value;
      const task = taskById(els.task.value);
      if (task) updateDuration(task.minutes);
      saveUiChoices();
    });
    els.sound.addEventListener("change", updateSoundFields);
    els.trackSelect.addEventListener("change", () => {
      data._focus_ui.fileTrackId = els.trackSelect.value;
      saveUiChoices();
      prepareSelectedAudio();
      paintVolume();
    });
    els.removeFile.addEventListener("click", removeSelectedFile);
    els.linkSelect.addEventListener("change", () => {
      data._focus_ui.linkTrackId = els.linkSelect.value;
      const selected = trackById(els.linkSelect.value);
      if (selected) {
        els.linkUrl.value = selected.url || "";
        els.linkTitle.value = selected.title || "";
        els.linkKind.value = selected.kind;
      }
      saveUiChoices();
      updateLinkActions();
      els.volumeRow.hidden = selectedSourceForVolume() === "youtube";
      paintVolume();
    });
    els.loop.addEventListener("change", () => { els.audio.loop = els.loop.checked; saveUiChoices(); });
    els.shuffle.addEventListener("change", saveUiChoices);
    els.youtubeMini.addEventListener("change", saveUiChoices);
    els.autoTick.addEventListener("change", () => { settings.focus_auto_tick = els.autoTick.checked; persist(); });
    els.endChime.checked = Boolean(ui.endChime);
    els.endChime.addEventListener("change", () => { data._focus_ui.endChime = els.endChime.checked; persist(); });
    els.volume.addEventListener("input", () => setVolume(els.volume.value));
    els.sessionVolume.addEventListener("input", () => setVolume(els.sessionVolume.value));
    els.mute.addEventListener("click", () => {
      muted = !muted;
      els.mute.textContent = muted ? "Unmute" : "Mute";
      els.mute.setAttribute("aria-pressed", String(muted));
      els.sessionMute.textContent = muted ? "Sound off" : "Sound on";
      els.sessionMute.setAttribute("aria-pressed", String(muted));
      setVolume(els.volume.value);
    });
    els.sessionMute.addEventListener("click", () => els.mute.click());
    els.audio.addEventListener("ended", async () => {
      if (!active || active.soundType !== "file") return;
      const tracks = fileTracks();
      if (!tracks.length) return;
      const currentIndex = tracks.findIndex(track => String(track.id) === String(active.track_id));
      let nextIndex = currentIndex + 1;
      if (els.shuffle.checked && tracks.length > 1) {
        do { nextIndex = Math.floor(Math.random() * tracks.length); } while (nextIndex === currentIndex);
      } else if (nextIndex >= tracks.length) {
        if (!els.loop.checked) return;
        nextIndex = 0;
      }
      els.trackSelect.value = tracks[nextIndex].id;
      data._focus_ui.fileTrackId = tracks[nextIndex].id;
      active.track_id = tracks[nextIndex].id;
      persist();
      await prepareSelectedAudio();
      if (active && !active.pausedAt) {
        els.audio.volume = muted ? 0 : currentVolume("file");
        els.audio.play().catch(() => setSessionStatus("The next playlist track could not start."));
      }
    });
    els.audio.addEventListener("error", () => {
      if (active?.soundType === "audio_url") setSessionStatus("This host could not play the audio link. Check that the direct file URL is public and try another link.");
      else if (active?.soundType === "file") setSessionStatus("This audio format could not be played here. Try an mp3 or m4a file.");
    });
    els.fileInput.addEventListener("change", () => chooseFiles(els.fileInput.files));
    const panel = document.querySelector(".panel");
    panel.addEventListener("dragover", event => { event.preventDefault(); panel.classList.add("dragging"); });
    panel.addEventListener("dragleave", event => { if (!panel.contains(event.relatedTarget)) panel.classList.remove("dragging"); });
    panel.addEventListener("drop", event => {
      event.preventDefault();
      panel.classList.remove("dragging");
      if (event.dataTransfer?.files?.length) chooseFiles(event.dataTransfer.files);
    });
    els.linkKind.addEventListener("change", () => {
      els.linkUrl.placeholder = els.linkKind.value === "youtube" ? "https://youtu.be/…" : "https://example.com/audio.mp3";
    });
    els.saveLink.addEventListener("click", addOrUpdateLink);
    els.openYoutube.addEventListener("click", () => {
      const track = trackById(els.linkSelect.value);
      if (track?.kind === "youtube") window.open(track.url, "_blank", "noopener,noreferrer");
    });
    els.removeLink.addEventListener("click", removeCurrentLink);
    els.start.addEventListener("click", () => beginSession(false));
    els.pause.addEventListener("click", () => active?.pausedAt ? resumeSession() : pauseSession());
    els.end.addEventListener("click", endEarly);
    els.fullscreen.addEventListener("click", () => {
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else requestFullscreen();
    });
    els.rest.addEventListener("click", startRest);
    els.another.addEventListener("click", backToSetup);
    els.done.addEventListener("click", () => { backToSetup(); location.href = "index.html"; });
    els.skipCelebration.addEventListener("click", () => { clearTimeout(celebrationTimer); els.celebration.hidden = true; });
    document.addEventListener("keydown", event => {
      if (!active || els.finishCard.hidden === false) return;
      if (event.key === "Escape") { event.preventDefault(); endEarly(); }
      else if (event.key.toLowerCase() === "m" && !/INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) {
        event.preventDefault();
        els.mute.click();
      } else if (event.code === "Space" && !/BUTTON|INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) {
        event.preventDefault();
        els.pause.click();
      }
      revealControls();
    });
    ["pointermove", "pointerdown", "touchstart"].forEach(name => document.addEventListener(name, () => {
      if (!els.session.hidden) revealControls();
    }, { passive: true }));
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && active && !active.pausedAt) pauseSession(true);
      else if (!document.hidden && active && !active.pausedAt) requestWakeLock();
    });
    window.addEventListener("storage", event => {
      if (event.key !== STORE_KEY || !event.newValue) return;
      try {
        const remote = JSON.parse(event.newValue);
        if (!active && Array.isArray(remote.tasks)) {
          data.tasks = remote.tasks;
          populateTasks();
        }
      } catch (_) {}
    });
    window.addEventListener("pagehide", releaseWakeLock);
    els.fullscreen.hidden = !document.documentElement.requestFullscreen;
    paintVolume();
    const discoveredViews = checkUnlocks(Math.floor(activeRows(data.focus_sessions)
      .reduce((sum, row) => sum + (Number(row.focused_ms) || 0), 0) / 60000));
    refreshViews();
    if (discoveredViews.length) {
      setSetupStatus(`New scene palette unlocked: ${discoveredViews.map(hour => VIEWS.find(view => view.hours === hour)?.title).filter(Boolean).join(", ")}.`);
    }
    if (els.sound.value === "file") prepareSelectedAudio();
    if (active) restoreActive();
    persist();
  }

  init();
})();
