"use strict";
const byId = id => document.getElementById(id);
const episodes = JSON.parse(byId("story-data").textContent);
const player = byId("player"), clip = byId("clip"), videoShell = byId("video-shell");
const doorDialog = byId("door-dialog");
const manualPlay = byId("manual-play"), errorLine = byId("play-error");
const start = byId("start"), previous = byId("previous"), next = byId("next");
const watchFull = byId("watch-full"), download = byId("download"), song = byId("song");
const modeSwitch = byId("mode-switch"), helpButton = byId("mode-help"), helpText = byId("help-text");
const slider = byId("date-slider");

const seenKey = "granvik-avsnitt-v1";
const testKey = "granvik-test-julstjarnan-v1";
const fullVideo = "Den-forsvunna-julstjarnan-Hela-julkalendern.mp4";

function loadDays(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || "[]");
    return new Set(stored.filter(d => Number.isInteger(d) && d >= 1 && d <= episodes.length));
  } catch { return new Set(); }
}
const seen = loadDays(seenKey), tried = loadDays(testKey);
let testMode = false, fakeDay = 0, active = 0, openDay = 0;
let flipping = false, playbackAttempt = 0, sound, opener;

// ---------- Dates and progress ----------
function currentDay() {
  if (testMode) return fakeDay;
  const now = new Date();
  return now.getMonth() === 11 ? now.getDate() : 0;
}
const unlockedDay = () => Math.min(currentDay(), episodes.length);
const songUnlocked = () => currentDay() === 24;
const marks = () => (testMode ? tried : seen);
const nextUnseen = () => episodes.find(ep => ep.day <= unlockedDay() && !marks().has(ep.day));

function markSeen(day) {
  const set = marks();
  set.add(day);
  try { localStorage.setItem(testMode ? testKey : seenKey, JSON.stringify([...set])); } catch {}
  render();
}

// ---------- Build the doors and episode cards ----------
function listItem(child) {
  const item = document.createElement("li");
  item.append(child);
  return item;
}
function makeButton(className, html, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.innerHTML = html;
  button.addEventListener("click", onClick);
  return button;
}
const doors = episodes.map(ep => makeButton("door",
  `<span class="door-inner"><span class="door-front">${ep.day}</span><span class="door-back">★</span></span>`,
  () => openDoor(ep.day)));
const cards = episodes.map(ep => {
  const card = makeButton("episode", `
    <span class="thumb" aria-hidden="true">
      <span class="blinds"></span>
      <span class="number">${String(ep.day).padStart(2, "0")}</span>
      <span class="media-symbol"></span>
    </span>
    <span class="episode-name">${ep.title}</span>`,
    () => showEpisode(ep.day, card));
  return card;
});
byId("calendar-list").replaceChildren(...doors.map(listItem));
byId("episode-grid").replaceChildren(...cards.map(listItem));

// ---------- Calendar (doors) ----------
function openDoor(day) {
  if (flipping || day > unlockedDay()) return;
  flipping = true;
  const door = doors[day - 1];
  door.classList.add("flipped");
  const wait = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 650;
  setTimeout(() => {
    flipping = false;
    if (day > unlockedDay() || player.open || byId("pane-kalender").hidden) {
      door.classList.remove("flipped");
      return;
    }
    openDay = day;
    byId("door-date").textContent = `${day} december`;
    byId("door-title").textContent = episodes[day - 1].title;
    byId("door-text").textContent = episodes[day - 1].beats.join(" ");
    doorDialog.showModal();
    markSeen(day);
  }, wait);
}
byId("door-close").addEventListener("click", () => doorDialog.close());
byId("door-watch").addEventListener("click", () => {
  doorDialog.close();
  showEpisode(openDay, doors[openDay - 1]);
});
doorDialog.addEventListener("click", event => {
  if (event.target === doorDialog) doorDialog.close();
});
doorDialog.addEventListener("close", () => {
  doors.forEach(door => door.classList.remove("flipped"));
});

// ---------- Rendering ----------
function render() {
  const limit = unlockedDay(), done = marks();
  episodes.forEach(({ day, title }, i) => {
    const watched = done.has(day), locked = day > limit;
    const card = cards[i], door = doors[i];
    card.parentElement.hidden = locked;
    card.dataset.seen = watched;
    card.querySelector(".media-symbol").innerHTML = watched ? "✓" : '<span class="play"></span>';
    card.setAttribute("aria-label", `${day} december, ${title}${watched ? ", sedd" : ""}`);
    door.disabled = locked;
    door.dataset.seen = watched;
    door.setAttribute("aria-label", `Lucka ${day}${locked ? ", låst" : watched ? ", sedd" : ""}`);
  });
  byId("count").textContent = `${done.size} av ${episodes.length} ${testMode ? "provade" : "sedda"}`;
  byId("progress").value = done.size;
  const upcoming = nextUnseen();
  start.disabled = limit === 0;
  byId("start-label").textContent =
    limit === 0 ? "Öppnar 1 december" :
    done.size === 0 ? "Öppna första luckan" :
    upcoming ? `Fortsätt med lucka ${upcoming.day}` : "Visa alla luckor";
  document.querySelectorAll(".empty-note").forEach(note => { note.hidden = limit > 0; });
  byId("date-label").textContent = fakeDay === 0 ? "30 november" : `${fakeDay} december`;

  const songOk = songUnlocked();
  watchFull.hidden = !songOk;
  byId("song-player").hidden = !songOk;
  byId("song-locked").hidden = songOk;
  if (!songOk) song.pause();
}

// ---------- Player ----------
function clearMedia() {
  ++playbackAttempt;
  manualPlay.hidden = true;
  clip.pause();
  clip.removeAttribute("src");
  clip.load();
  download.removeAttribute("href");
}
function startPlayback() {
  const attempt = ++playbackAttempt;
  clip.muted = false;
  manualPlay.hidden = true;
  clip.play().catch(() => {
    if (attempt === playbackAttempt && player.open && clip.getAttribute("src") && !clip.error) {
      manualPlay.hidden = false;
    }
  });
}
function ringBell() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (clip.muted || !AudioContext) return;
  try {
    sound ??= new AudioContext();
    const playNotes = () => {
      if (sound.state !== "running") return;
      for (const [offset, frequency] of [[0, 783.99], [0.08, 1174.66]]) {
        const when = sound.currentTime + offset;
        const note = sound.createOscillator();
        const volume = sound.createGain();
        note.type = "sine";
        note.frequency.value = frequency;
        volume.gain.setValueAtTime(0.0001, when);
        volume.gain.exponentialRampToValueAtTime(0.058, when + 0.02);
        volume.gain.exponentialRampToValueAtTime(0.0001, when + 0.44);
        note.connect(volume).connect(sound.destination);
        note.start(when);
        note.stop(when + 0.46);
      }
    };
    if (sound.state === "running") playNotes();
    else sound.resume().then(playNotes).catch(() => {});
  } catch {}
}
// The full calendar has no previous/next door and no transcript
function setFullMode(on) {
  previous.hidden = next.hidden = byId("transcript").hidden = on;
}
function openVideo(path, label) {
  clip.setAttribute("aria-label", label);
  errorLine.hidden = true;
  if (!player.open) player.showModal();
  player.scrollTop = 0;
  download.href = path;
  download.download = path.split("/").pop();
  clip.src = path;
  videoShell.classList.remove("opening");
  void videoShell.offsetWidth; // restart the door animation
  videoShell.classList.add("opening");
  startPlayback();
  ringBell();
}
function showEpisode(day, from) {
  const episode = episodes[day - 1];
  const limit = unlockedDay();
  if (!episode || day > limit) return;
  song.pause();
  if (from) opener = from;
  clearMedia();
  setFullMode(false);
  active = day;
  byId("player-date").textContent = `${day} december`;
  byId("player-title").textContent = episode.title;
  byId("lines").replaceChildren(...episode.beats.map(line => {
    const paragraph = document.createElement("p");
    paragraph.textContent = line;
    return paragraph;
  }));
  byId("transcript").open = false;
  const focused = document.activeElement;
  previous.disabled = day === 1;
  next.disabled = day >= limit;
  if (focused === previous && previous.disabled) next.focus();
  if (focused === next && next.disabled) previous.focus();
  openVideo("Klipp/" + episode.filename, episode.title);
}
function showFull() {
  if (!songUnlocked()) return;
  song.pause();
  opener = watchFull;
  clearMedia();
  setFullMode(true);
  active = 0; // not a single door, so nothing gets marked as seen
  byId("player-date").textContent = "24 december";
  byId("player-title").textContent = "Hela julkalendern";
  openVideo(fullVideo, "Hela julkalendern");
}
watchFull.addEventListener("click", showFull);
manualPlay.addEventListener("click", startPlayback);
clip.addEventListener("playing", () => {
  manualPlay.hidden = true;
});
clip.addEventListener("ended", () => {
  if (!active) return; // the full calendar doesn't count
  let watched = 0;
  for (let i = 0; i < clip.played.length; i++) {
    watched += clip.played.end(i) - clip.played.start(i);
  }
  if (watched >= clip.duration * 0.95) markSeen(active);
});
clip.addEventListener("error", () => {
  if (clip.getAttribute("src")) errorLine.hidden = false;
});
start.addEventListener("click", () => {
  selectTab(byId("tab-kalender"));
  byId("calendar-list").scrollIntoView({ behavior: "smooth", block: "start" });
  const day = nextUnseen()?.day;
  if (day) doors[day - 1].focus({ preventScroll: true });
});
previous.addEventListener("click", () => showEpisode(active - 1));
next.addEventListener("click", () => showEpisode(active + 1));
byId("close").addEventListener("click", () => player.close());
player.addEventListener("click", event => {
  if (event.target !== player) return;
  const rect = player.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) player.close();
});
player.addEventListener("close", () => {
  clearMedia();
  active = 0;
  opener?.focus({ preventScroll: true });
});

// ---------- Tabs ----------
const tabs = [...document.querySelectorAll(".view-tabs button")];
function selectTab(selected) {
  tabs.forEach(tab => {
    const on = tab === selected;
    tab.setAttribute("aria-selected", on);
    tab.tabIndex = on ? 0 : -1;
    byId(tab.getAttribute("aria-controls")).hidden = !on;
  });
  if (selected.id !== "tab-julsang") song.pause();
}
tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", event => {
    const n = tabs.length;
    const jump = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[event.key];
    if (jump === undefined) return;
    event.preventDefault();
    selectTab(tabs[jump]);
    tabs[jump].focus();
  });
});

// ---------- Test mode ----------
function showHelp(on) {
  helpText.hidden = !on;
  helpButton.setAttribute("aria-expanded", on);
}
function switchMode(on) {
  if (player.open) player.close();
  if (doorDialog.open) doorDialog.close();
  testMode = false;
  fakeDay = unlockedDay(); // the slider starts on the real date, at most 24
  slider.value = fakeDay;
  testMode = on;
  byId("date-tester").hidden = !on;
  modeSwitch.setAttribute("aria-checked", on);
  showHelp(false);
  render();
}
slider.addEventListener("input", () => {
  fakeDay = Number(slider.value);
  render();
});
helpButton.addEventListener("click", () => showHelp(helpText.hidden));
modeSwitch.addEventListener("click", () => {
  switchMode(!testMode);
  try { history.replaceState(null, "", testMode ? "#testlage" : location.pathname + location.search); } catch {}
});
window.addEventListener("hashchange", () => switchMode(location.hash === "#testlage"));

// ---------- Lyrics highlight ----------
const verses = Array.from({ length: 8 }, (_, n) => byId("verse-" + n));
function followSong() {
  const line = Math.floor((song.currentTime + 0.08) / 4.8) - 1;
  verses.forEach((verse, i) => verse.classList.toggle("current", i === line && !song.ended));
}
["timeupdate", "seeked", "ended"].forEach(type => song.addEventListener(type, followSong));

switchMode(location.hash === "#testlage");
setInterval(render, 60000); // unlocks the new day at midnight
