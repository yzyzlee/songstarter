/* ============================================================================
   SongStarter Forge — Studio Application Engine (app.js)
   Web Audio Synthesizer · Autocorrelation Pitch Detector · BandRoom Exporter
   iOS Safari Audio Unlock · pointerdown Touch Handlers · localStorage Drafts
   ============================================================================ */

(function () {
  'use strict';

  const D = window.SongStarterData;
  const STORAGE_DRAFTS = 'songstarter_forge_drafts_v1';
  const STORAGE_ACTIVE = 'songstarter_forge_active_v1';
  const TOTAL_STEPS = 32; // 4 bars × 8 eighth-note subdivisions

  /* ==========================================================================
     Safe localStorage Helpers (graceful inside sandboxed iframes)
     ========================================================================== */
  function safeGet(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function safeSet(key, val) {
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (_) {
      return false;
    }
  }

  /* ==========================================================================
     Web Audio Synthesizer & iOS Safari Audio Unlock
     ========================================================================== */
  class StudioAudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.noiseBuffer = null;
      this.unlocked = false;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.85;
        this.master.connect(this.ctx.destination);

        // Pre-build 1s noise buffer for snare & hi-hat
        const len = Math.floor(this.ctx.sampleRate * 1.0);
        this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const ch = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.unlocked) {
        try {
          const buf = this.ctx.createBuffer(1, 1, 22050);
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          src.connect(this.ctx.destination);
          src.start(0);
          this.unlocked = true;
        } catch (_) {}
      }
      return this.ctx;
    }

    playMelodyNote(midi, time, dur = 0.28, vel = 0.72) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = time ?? ctx.currentTime;
      const freq = D.midiToFreq(midi);

      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc.type = 'triangle';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc2.frequency.setValueAtTime(freq * 2, t);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3200, t);
      lp.frequency.exponentialRampToValueAtTime(1100, t + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.28 * vel, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);

      const g2 = ctx.createGain();
      g2.gain.value = 0.22;

      osc.connect(lp);
      osc2.connect(g2);
      g2.connect(lp);
      lp.connect(g);
      g.connect(this.master);

      osc.start(t);
      osc2.start(t);
      osc.stop(t + dur + 0.03);
      osc2.stop(t + dur + 0.03);
    }

    playChord(chordSymbol, time, dur = 0.9, vel = 0.55) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = time ?? ctx.currentTime;
      const notes = D.getChordMidiNotes(chordSymbol, 4);

      notes.forEach((midi, idx) => {
        const st = t + idx * 0.014;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(D.midiToFreq(midi), st);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1900, st);
        lp.frequency.exponentialRampToValueAtTime(650, st + dur);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(0.11 * vel, st + 0.018);
        g.gain.exponentialRampToValueAtTime(0.001, st + dur);

        osc.connect(lp);
        lp.connect(g);
        g.connect(this.master);
        osc.start(st);
        osc.stop(st + dur + 0.03);
      });
    }

    playBass(midi, time, dur = 0.28, vel = 0.78) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = time ?? ctx.currentTime;
      const freq = D.midiToFreq(midi);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(680, t);
      lp.frequency.exponentialRampToValueAtTime(190, t + Math.min(dur, 0.22));

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.28 * vel, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(lp);
      lp.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }

    playKick(time, vel = 0.9) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = time ?? ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
      g.gain.setValueAtTime(0.62 * vel, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.28);
    }

    playSnare(time, vel = 0.7) {
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;
      const t = time ?? ctx.currentTime;

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1750;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.38 * vel, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.master);
      src.start(t);
      src.stop(t + 0.17);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.08);
      og.gain.setValueAtTime(0.24 * vel, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      osc.connect(og);
      og.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.12);
    }

    playHiHat(time, vel = 0.45) {
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;
      const t = time ?? ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18 * vel, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.master);
      src.start(t);
      src.stop(t + 0.06);
    }

    playClick(time, isDownbeat = false) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = time ?? ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(isDownbeat ? 1320 : 880, t);
      g.gain.setValueAtTime(isDownbeat ? 0.35 : 0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.06);
    }
  }

  /* ==========================================================================
     Autocorrelation Pitch Detector (for Hum-to-Melody Microphone Input)
     ========================================================================== */
  function detectPitchAutocorrelation(buf, sampleRate) {
    const size = buf.length;
    let rms = 0;
    for (let i = 0; i < size; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / size);
    if (rms < 0.015) return { freq: -1, rms };

    // Trim silence at edges to stabilize correlation
    let r1 = 0, r2 = size - 1;
    const thres = 0.2;
    for (let i = 0; i < size / 2; i++) {
      if (Math.abs(buf[i]) < thres) { r1 = i; break; }
    }
    for (let i = 1; i < size / 2; i++) {
      if (Math.abs(buf[size - i]) < thres) { r2 = size - i; break; }
    }
    const trimmed = buf.slice(r1, r2);
    const len = trimmed.length;
    if (len < 64) return { freq: -1, rms };

    const c = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      let sum = 0;
      for (let j = 0; j < len - i; j++) sum += trimmed[j] * trimmed[j + i];
      c[i] = sum;
    }

    let d = 0;
    while (d < len - 1 && c[d] > c[d + 1]) d++;
    let maxval = -1, maxpos = -1;
    for (let i = d; i < len; i++) {
      if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
    }
    if (maxpos <= 0 || maxval < c[0] * 0.45) return { freq: -1, rms };

    // Parabolic interpolation for sub-sample accuracy
    let T0 = maxpos;
    if (maxpos > 0 && maxpos < len - 1) {
      const x1 = c[maxpos - 1], x2 = c[maxpos], x3 = c[maxpos + 1];
      const a = (x1 + x3 - 2 * x2) / 2;
      const b = (x3 - x1) / 2;
      if (a) T0 = maxpos - b / (2 * a);
    }

    const freq = sampleRate / T0;
    // Human humming vocal range (~85 Hz to 950 Hz)
    if (freq < 85 || freq > 950) return { freq: -1, rms };
    return { freq, rms };
  }

  /* ==========================================================================
     Application State
     ========================================================================== */
  const audio = new StudioAudioEngine();

  const initialSpark = D.SPARK_IDEAS.upbeat_pop[0];
  const state = {
    title: initialSpark.title,
    bpm: initialSpark.bpm,
    style: 'upbeat_pop',
    octaveBase: 4, // 4 => C4 (60) to C5 (72); 3 => C3 (48) to C4 (60)
    melody: initialSpark.melody.slice(), // 32 steps (null or MIDI note)
    selectedFlavor: 'pop', // 'pop' | 'ballad' | 'indie'
    lyricTheme: initialSpark.theme,
    lyrics: initialSpark.lyricLines.join('\n'),
    sparkCounters: { upbeat_pop: 0, acoustic_indie: -1, kpop_synth: -1, chill_lofi: -1, pop_rock: -1 },

    // Derived harmony
    detectedKey: null,
    flavors: [],

    // Step-record & playback
    stepRecordOn: true,
    stepCursor: 0,
    isPlaying: false,
    loopEnabled: true,
    playStep: -1,
    tracks: { melody: true, chords: true, bass: true, drums: true },

    // Hum recording
    isRecording: false,
    micStream: null,
    analyser: null,
    recSamplesByStep: [],

    // Saved drafts
    drafts: []
  };

  let playTimer = null;
  let nextStepTime = 0;
  let schedStep = 0;
  let recTimer = null;
  let recRaf = null;
  let toastTimer = null;

  /* ==========================================================================
     Core Helpers
     ========================================================================== */
  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function getActiveFlavor() {
    return state.flavors.find(f => f.id === state.selectedFlavor) || state.flavors[0];
  }

  function getActiveChords() {
    const fl = getActiveFlavor();
    return fl ? fl.chords : ['C', 'G', 'Am', 'F'];
  }

  function getGridPitches() {
    // 13 semitones from top (C5/C4) down to bottom (C4/C3)
    const low = state.octaveBase * 12 + 12; // C4=60, C3=48
    const arr = [];
    for (let m = low + 12; m >= low; m--) arr.push(m);
    return arr;
  }

  function persistActiveState() {
    safeSet(STORAGE_ACTIVE, {
      title: state.title,
      bpm: state.bpm,
      style: state.style,
      octaveBase: state.octaveBase,
      melody: state.melody,
      selectedFlavor: state.selectedFlavor,
      lyricTheme: state.lyricTheme,
      lyrics: state.lyrics
    });
  }

  function loadPersistedState() {
    state.drafts = safeGet(STORAGE_DRAFTS, []);
    const saved = safeGet(STORAGE_ACTIVE, null);
    if (saved && Array.isArray(saved.melody) && saved.melody.length === TOTAL_STEPS) {
      state.title = saved.title || state.title;
      state.bpm = Math.max(65, Math.min(160, Number(saved.bpm) || state.bpm));
      state.style = D.STYLES[saved.style] ? saved.style : state.style;
      state.octaveBase = saved.octaveBase === 3 ? 3 : 4;
      state.melody = saved.melody.slice();
      state.selectedFlavor = saved.selectedFlavor || 'pop';
      state.lyricTheme = saved.lyricTheme || state.lyricTheme;
      state.lyrics = typeof saved.lyrics === 'string' ? saved.lyrics : state.lyrics;
    }
  }

  /* ==========================================================================
     Module 2: Re-analyze Key & 3 Harmonization Flavors
     ========================================================================== */
  function analyzeHarmony() {
    state.detectedKey = D.detectKeyFromMelody(state.melody);
    state.flavors = D.matchChordProgressions(state.melody, state.detectedKey);
    renderHeaderMeta();
    renderBarChordSlots();
    renderFlavorCards();
  }

  /* ==========================================================================
     Rendering Functions
     ========================================================================== */
  function renderHeaderMeta() {
    const titleInput = document.getElementById('song-title-input');
    if (titleInput && document.activeElement !== titleInput) {
      titleInput.value = state.title;
    }
    document.getElementById('bpm-value').textContent = String(state.bpm);
    document.getElementById('detected-key-label').textContent = state.detectedKey.label;
    document.getElementById('key-confidence').textContent = state.detectedKey.confidence + '%';
    document.getElementById('harmony-summary').textContent = 'Harmonized to ' + state.detectedKey.label;
    document.getElementById('draft-count').textContent = String(state.drafts.length);

    const styleCfg = D.STYLES[state.style] || D.STYLES.upbeat_pop;
    const grooveText = /groove$/i.test(styleCfg.label) ? styleCfg.label : (styleCfg.label + ' Groove');
    document.getElementById('active-groove-badge').textContent = grooveText;
  }

  function renderBarChordSlots() {
    const wrap = document.getElementById('bar-chord-slots');
    const chords = getActiveChords();
    const activeBar = state.playStep >= 0 ? Math.floor(state.playStep / 8) : -1;
    wrap.innerHTML = chords.map((ch, idx) => `
      <div class="bar-chord-cell ${activeBar === idx ? 'playing' : ''}" data-bar-slot="${idx}">
        <span class="bar-num">Bar ${idx + 1}</span>
        <span class="bar-chord-name">${escapeHtml(ch)}</span>
      </div>
    `).join('');
  }

  function renderPianoRoll() {
    const grid = document.getElementById('piano-roll-grid');
    const pitches = getGridPitches();
    const useFlats = state.detectedKey && state.detectedKey.shortKey.includes('b');
    const frag = document.createDocumentFragment();

    pitches.forEach(midi => {
      const pc = midi % 12;
      const isSharp = [1, 3, 6, 8, 10].includes(pc);

      const labelBtn = document.createElement('button');
      labelBtn.type = 'button';
      labelBtn.className = 'pr-pitch-label' + (isSharp ? ' sharp' : '');
      labelBtn.textContent = D.midiToNoteLabel(midi, useFlats);
      labelBtn.dataset.midi = String(midi);
      labelBtn.setAttribute('aria-label', 'Preview ' + labelBtn.textContent);
      frag.appendChild(labelBtn);

      for (let step = 0; step < TOTAL_STEPS; step++) {
        const cell = document.createElement('button');
        cell.type = 'button';
        let cls = 'pr-cell';
        if (isSharp) cls += ' sharp-row';
        if (step % 8 === 0) cls += ' bar-start';
        else if (step % 2 === 0) cls += ' beat-start';
        if (state.melody[step] === midi) cls += ' active';
        if (state.stepRecordOn && state.stepCursor === step) cls += ' step-cursor';
        if (state.playStep === step) cls += ' playhead';
        cell.className = cls;
        cell.dataset.midi = String(midi);
        cell.dataset.step = String(step);
        cell.setAttribute('aria-label', `Bar ${Math.floor(step / 8) + 1} step ${(step % 8) + 1} ${D.midiToNoteLabel(midi, useFlats)}`);
        frag.appendChild(cell);
      }
    });

    grid.innerHTML = '';
    grid.appendChild(frag);
    document.getElementById('step-cursor-badge').textContent = `Step ${state.stepCursor + 1} / ${TOTAL_STEPS}`;
  }

  function updatePlayheadVisuals(step) {
    state.playStep = step;
    const cells = document.querySelectorAll('#piano-roll-grid .pr-cell.playhead');
    cells.forEach(c => c.classList.remove('playhead'));
    if (step >= 0) {
      document.querySelectorAll(`#piano-roll-grid .pr-cell[data-step="${step}"]`)
        .forEach(c => c.classList.add('playhead'));
    }

    const activeBar = step >= 0 ? Math.floor(step / 8) : -1;
    document.querySelectorAll('.bar-chord-cell').forEach((el, idx) => {
      el.classList.toggle('playing', idx === activeBar);
    });
    document.querySelectorAll('#bar-progress-pills .bpill').forEach((el, idx) => {
      el.classList.toggle('active', idx === activeBar);
    });
  }

  function renderOnScreenPiano() {
    const wrap = document.getElementById('onscreen-piano');
    const low = state.octaveBase * 12 + 12; // C4 or C3
    const whiteOffsets = [0, 2, 4, 5, 7, 9, 11, 12];
    const blackSpecs = [
      { offset: 1, leftPct: 12.5 },
      { offset: 3, leftPct: 25.0 },
      { offset: 6, leftPct: 50.0 },
      { offset: 8, leftPct: 62.5 },
      { offset: 10, leftPct: 75.0 }
    ];

    let html = '';
    whiteOffsets.forEach(off => {
      const midi = low + off;
      html += `<button type="button" class="piano-key-white" data-piano-midi="${midi}">${D.midiToNoteLabel(midi, false)}</button>`;
    });
    blackSpecs.forEach(b => {
      const midi = low + b.offset;
      html += `<button type="button" class="piano-key-black" data-piano-midi="${midi}" style="left:${b.leftPct}%">${D.pcToName(midi % 12, false)}</button>`;
    });
    wrap.innerHTML = html;
  }

  function renderStylePills() {
    const wrap = document.getElementById('style-pills');
    wrap.innerHTML = Object.values(D.STYLES).map(st => `
      <button type="button" class="style-pill ${st.id === state.style ? 'active' : ''}" data-style="${st.id}" aria-pressed="${st.id === state.style}">
        ${escapeHtml(st.label)}
      </button>
    `).join('');
  }

  function renderSparkCard() {
    document.getElementById('lyric-theme-text').textContent = state.lyricTheme;
    const ta = document.getElementById('student-lyrics');
    if (document.activeElement !== ta) ta.value = state.lyrics;
  }

  function renderFlavorCards() {
    const wrap = document.getElementById('flavor-list');
    wrap.innerHTML = state.flavors.map(fl => {
      const isSel = fl.id === state.selectedFlavor;
      return `
        <button type="button" class="flavor-card ${isSel ? 'selected' : ''}" data-flavor="${fl.id}" role="radio" aria-checked="${isSel}">
          <div class="flavor-top">
            <div class="flavor-title-wrap">
              <span class="flavor-badge">${escapeHtml(fl.badge)}</span>
              <span class="flavor-name">${escapeHtml(fl.name)}</span>
            </div>
            <span class="flavor-fit">${fl.fit}% match</span>
          </div>
          <div class="flavor-chords-row">
            ${fl.chords.map((c, i) => `
              <div class="chord-chip">
                <strong>${escapeHtml(c)}</strong>
                <span>${escapeHtml(fl.romans[i])}</span>
              </div>
            `).join('')}
          </div>
          <span class="flavor-vibe">${escapeHtml(fl.vibe)}</span>
        </button>
      `;
    }).join('');
  }

  function renderDraftsList() {
    const wrap = document.getElementById('drafts-list');
    if (!state.drafts.length) {
      wrap.innerHTML = '<div class="empty-drafts">No saved song drafts yet. Click "Save Draft" in the header to store your idea locally.</div>';
      return;
    }
    wrap.innerHTML = state.drafts.map(dr => `
      <div class="draft-item">
        <div class="draft-info">
          <strong>${escapeHtml(dr.title)}</strong>
          <span>${dr.bpm} BPM · ${escapeHtml(dr.keyLabel || 'C Major')} · ${(dr.chords || []).join(' – ')}</span>
        </div>
        <div class="draft-actions">
          <button type="button" class="btn btn-primary btn-sm" data-load-draft="${dr.id}">Load</button>
          <button type="button" class="btn btn-subtle btn-sm" data-delete-draft="${dr.id}">Delete</button>
        </div>
      </div>
    `).join('');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ==========================================================================
     Module 1: Hum-to-Melody Microphone Recording (1-Bar Count-In + 4-Bar Capture)
     ========================================================================== */
  async function toggleHumRecording() {
    audio.ensureContext();
    if (state.isRecording) {
      stopHumRecording(true);
      return;
    }

    if (state.isPlaying) stopBandPlayback();

    const btn = document.getElementById('btn-hum-record');
    const statusPill = document.getElementById('hum-status-pill');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      statusPill.innerHTML = 'Mic unavailable — use the <strong>Click Grid</strong> or <strong>Piano</strong> below';
      showToast('Microphone not available here. Tap the grid or piano keys instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      state.micStream = stream;
      const ctx = audio.ensureContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      state.analyser = analyser;

      state.isRecording = true;
      btn.classList.add('recording');
      btn.setAttribute('aria-pressed', 'true');
      document.getElementById('hum-btn-label').textContent = 'Stop Hum';
      statusPill.textContent = '1-bar count-in... listen for 4 clicks!';

      runCountInAndRecord();
    } catch (_) {
      statusPill.innerHTML = 'No mic permission — tap the <strong>Grid</strong> or <strong>Piano</strong> below';
      showToast('Mic permission denied. Use the Click-to-Place Grid or On-Screen Piano.');
    }
  }

  function runCountInAndRecord() {
    const banner = document.getElementById('countin-banner');
    const phaseEl = document.getElementById('countin-phase');
    const hintEl = document.getElementById('countin-hint');
    banner.hidden = false;
    banner.classList.remove('live-rec');

    const stepMs = (60 / state.bpm / 2) * 1000; // 1 eighth-note in ms
    const beatMs = (60 / state.bpm) * 1000;
    let countBeat = 0;

    // Live pitch tuner loop runs immediately
    const buf = new Float32Array(state.analyser.fftSize);
    let currentRecStep = -1;
    state.recSamplesByStep = Array.from({ length: TOTAL_STEPS }, () => []);

    function pitchLoop() {
      if (!state.isRecording || !state.analyser) return;
      state.analyser.getFloatTimeDomainData(buf);
      const { freq, rms } = detectPitchAutocorrelation(buf, audio.ctx.sampleRate);

      // Update level meter
      const levelPct = Math.min(100, Math.round(rms * 380));
      document.getElementById('mic-level-fill').style.width = levelPct + '%';

      if (freq > 0) {
        const midiFloat = D.freqToMidiFloat(freq);
        const midiRound = Math.round(midiFloat);
        const cents = Math.round((midiFloat - midiRound) * 100);
        document.getElementById('tuner-note').textContent = D.midiToNoteLabel(midiRound, false);
        document.getElementById('tuner-hz').textContent = Math.round(freq) + ' Hz';
        const needlePct = Math.max(4, Math.min(96, 50 + cents * 0.9));
        document.getElementById('tuner-needle').style.left = needlePct + '%';

        if (currentRecStep >= 0 && currentRecStep < TOTAL_STEPS) {
          // Fold detected vocal pitch neatly into active 1-octave grid range
          const low = state.octaveBase * 12 + 12;
          const high = low + 12;
          let folded = midiRound;
          while (folded < low) folded += 12;
          while (folded > high) folded -= 12;
          state.recSamplesByStep[currentRecStep].push(folded);
        }
      } else {
        document.getElementById('tuner-hz').textContent = state.isRecording ? 'Listening...' : 'Mic Ready';
      }

      recRaf = requestAnimationFrame(pitchLoop);
    }
    recRaf = requestAnimationFrame(pitchLoop);

    // 1-bar count-in (4 quarter beats)
    function tickCountIn() {
      if (!state.isRecording) return;
      countBeat++;
      audio.playClick(audio.ctx.currentTime, countBeat === 1);
      phaseEl.textContent = 'Count-In';
      hintEl.textContent = `Get ready to hum... (${countBeat} / 4)`;
      document.querySelectorAll('#countin-beats .cbeat').forEach(el => {
        el.classList.toggle('active', Number(el.dataset.b) === countBeat);
      });

      if (countBeat < 4) {
        recTimer = setTimeout(tickCountIn, beatMs);
      } else {
        recTimer = setTimeout(startFourBarCapture, beatMs);
      }
    }

    function startFourBarCapture() {
      if (!state.isRecording) return;
      banner.classList.add('live-rec');
      phaseEl.textContent = 'Recording';
      document.getElementById('hum-status-pill').textContent = 'Humming live! Sing your 4-bar hook...';
      // Clear grid before capturing fresh hum
      state.melody = new Array(TOTAL_STEPS).fill(null);
      renderPianoRoll();

      currentRecStep = 0;

      function tickRecStep() {
        if (!state.isRecording) return;
        const barIdx = Math.floor(currentRecStep / 8);
        const beatInBar = Math.floor((currentRecStep % 8) / 2) + 1;
        if (currentRecStep % 2 === 0) {
          audio.playClick(audio.ctx.currentTime, currentRecStep % 8 === 0);
        }
        hintEl.textContent = `Bar ${barIdx + 1} of 4 · Beat ${beatInBar}`;
        document.querySelectorAll('#countin-beats .cbeat').forEach(el => {
          el.classList.toggle('active', Number(el.dataset.b) === beatInBar);
        });
        updatePlayheadVisuals(currentRecStep);

        // Quantize previous step if samples collected
        if (currentRecStep > 0) {
          quantizeCapturedStep(currentRecStep - 1);
        }

        currentRecStep++;
        if (currentRecStep < TOTAL_STEPS) {
          recTimer = setTimeout(tickRecStep, stepMs);
        } else {
          recTimer = setTimeout(() => {
            quantizeCapturedStep(TOTAL_STEPS - 1);
            stopHumRecording(false);
            analyzeHarmony();
            renderPianoRoll();
            persistActiveState();
            showToast('Captured your 4-bar hum and matched 3 chord progressions.');
          }, stepMs);
        }
      }

      tickRecStep();
    }

    tickCountIn();
  }

  function quantizeCapturedStep(stepIdx) {
    const samples = state.recSamplesByStep[stepIdx];
    if (!samples || samples.length < 2) return;
    // Mode (most frequent pitch in this eighth-note window)
    const counts = {};
    let bestMidi = samples[0];
    let bestCount = 0;
    samples.forEach(m => {
      counts[m] = (counts[m] || 0) + 1;
      if (counts[m] > bestCount) { bestCount = counts[m]; bestMidi = m; }
    });
    state.melody[stepIdx] = bestMidi;
    const cell = document.querySelector(`#piano-roll-grid .pr-cell[data-step="${stepIdx}"][data-midi="${bestMidi}"]`);
    if (cell) cell.classList.add('active');
  }

  function stopHumRecording(cancelled) {
    state.isRecording = false;
    clearTimeout(recTimer);
    cancelAnimationFrame(recRaf);
    if (state.micStream) {
      state.micStream.getTracks().forEach(t => t.stop());
      state.micStream = null;
    }
    state.analyser = null;

    const btn = document.getElementById('btn-hum-record');
    btn.classList.remove('recording');
    btn.setAttribute('aria-pressed', 'false');
    document.getElementById('hum-btn-label').textContent = 'Hum 4 Bars (Mic)';
    document.getElementById('countin-banner').hidden = true;
    document.getElementById('mic-level-fill').style.width = '0%';
    document.getElementById('tuner-note').textContent = '--';
    document.getElementById('tuner-hz').textContent = 'Mic Ready';
    document.getElementById('tuner-needle').style.left = '50%';
    updatePlayheadVisuals(-1);

    if (cancelled) {
      document.getElementById('hum-status-pill').innerHTML = 'Recording stopped — edit notes or tap <strong>Hum 4 Bars</strong>';
    } else {
      document.getElementById('hum-status-pill').innerHTML = '4 bars quantized — pick a chord flavor and hit <strong>Play</strong>';
    }
  }

  /* ==========================================================================
     Module 4: Live Band Audition Lookahead Scheduler
     ========================================================================== */
  function toggleBandPlayback() {
    audio.ensureContext();
    if (state.isRecording) stopHumRecording(true);
    if (state.isPlaying) {
      stopBandPlayback();
      return;
    }

    state.isPlaying = true;
    schedStep = 0;
    nextStepTime = audio.ctx.currentTime + 0.05;
    updatePlayButtonUI();
    playTimer = setInterval(schedulerTick, 25);
  }

  function stopBandPlayback() {
    state.isPlaying = false;
    clearInterval(playTimer);
    playTimer = null;
    updatePlayheadVisuals(-1);
    updatePlayButtonUI();
  }

  function updatePlayButtonUI() {
    const btn = document.getElementById('btn-play-band');
    btn.classList.toggle('playing', state.isPlaying);
    btn.setAttribute('aria-pressed', String(state.isPlaying));
    document.getElementById('play-icon').textContent = state.isPlaying ? '■' : '▶';
    document.getElementById('play-label').textContent = state.isPlaying ? 'Stop Band' : 'Play Full Band';
  }

  function schedulerTick() {
    if (!state.isPlaying || !audio.ctx) return;
    const stepDur = 60 / state.bpm / 2; // eighth-note duration in seconds
    while (nextStepTime < audio.ctx.currentTime + 0.12) {
      scheduleBandStep(schedStep, nextStepTime, stepDur);
      nextStepTime += stepDur;
      schedStep++;
      if (schedStep >= TOTAL_STEPS) {
        if (state.loopEnabled) {
          schedStep = 0;
        } else {
          const endDelay = Math.max(50, (nextStepTime - audio.ctx.currentTime) * 1000);
          setTimeout(() => { if (state.isPlaying) stopBandPlayback(); }, endDelay);
          clearInterval(playTimer);
          playTimer = null;
          break;
        }
      }
    }
  }

  function scheduleBandStep(stepIdx, time, stepDur) {
    const barIdx = Math.floor(stepIdx / 8);
    const posInBar = stepIdx % 8;
    const chords = getActiveChords();
    const chordSym = chords[barIdx] || 'C';
    const parsed = D.parseChord(chordSym);
    const styleCfg = D.STYLES[state.style] || D.STYLES.upbeat_pop;

    // 1. Melody Lead
    if (state.tracks.melody && state.melody[stepIdx] !== null && state.melody[stepIdx] !== undefined) {
      audio.playMelodyNote(state.melody[stepIdx], time, stepDur * 1.45, 0.8);
    }

    // 2. Chords (downbeat + groove push on beat 3 / upbeat)
    if (state.tracks.chords) {
      if (posInBar === 0) {
        audio.playChord(chordSym, time, stepDur * 4.2, 0.62);
      } else if (posInBar === 4 && (state.style === 'upbeat_pop' || state.style === 'pop_rock' || state.style === 'kpop_synth')) {
        audio.playChord(chordSym, time, stepDur * 3.4, 0.45);
      } else if (posInBar === 3 && state.style === 'acoustic_indie') {
        audio.playChord(chordSym, time, stepDur * 2.8, 0.4);
      }
    }

    // 3. Bassline
    if (state.tracks.bass) {
      const bassOff = styleCfg.bassPattern[posInBar];
      if (bassOff !== undefined && bassOff >= 0) {
        const bassMidi = 36 + parsed.rootPc + bassOff; // C2 register
        audio.playBass(bassMidi > 55 ? bassMidi - 12 : bassMidi, time, stepDur * 1.15, 0.78);
      }
    }

    // 4. Drum Groove
    if (state.tracks.drums) {
      if (styleCfg.drums.kick[posInBar])  audio.playKick(time, posInBar === 0 ? 0.95 : 0.78);
      if (styleCfg.drums.snare[posInBar]) audio.playSnare(time, 0.72);
      if (styleCfg.drums.hat[posInBar])   audio.playHiHat(time, posInBar % 2 === 0 ? 0.5 : 0.32);
    }

    // Sync visual playhead on the main thread
    const delayMs = Math.max(0, (time - audio.ctx.currentTime) * 1000);
    setTimeout(() => {
      if (state.isPlaying) updatePlayheadVisuals(stepIdx);
    }, delayMs);
  }

  /* ==========================================================================
     Module 3: Spark a Starter Idea Generator
     ========================================================================== */
  function sparkStarterIdea() {
    audio.ensureContext();
    const list = D.SPARK_IDEAS[state.style] || D.SPARK_IDEAS.upbeat_pop;
    const nextIdx = ((state.sparkCounters[state.style] ?? -1) + 1) % list.length;
    state.sparkCounters[state.style] = nextIdx;
    const spark = list[nextIdx];

    state.title = spark.title;
    state.bpm = spark.bpm;
    state.octaveBase = 4;
    state.melody = spark.melody.slice();
    state.selectedFlavor = spark.flavor || 'pop';
    state.lyricTheme = spark.theme;
    state.lyrics = spark.lyricLines.join('\n');
    state.stepCursor = 0;

    updateOctaveButtons();
    analyzeHarmony();
    renderPianoRoll();
    renderOnScreenPiano();
    renderSparkCard();
    persistActiveState();
    showToast(`Sparked "${spark.title}" (${D.STYLES[state.style].label})!`);
  }

  /* ==========================================================================
     Module 4: BandRoom Forge Export (?song= Base64 URL & .JSON File)
     ========================================================================== */
  function openBandRoomModal() {
    const chords = getActiveChords();
    const brSong = D.buildBandRoomSongObject(state, chords, state.detectedKey.shortKey);
    const param = D.encodeBandRoomSongParam(brSong);

    const summary = document.getElementById('br-export-summary');
    summary.innerHTML = `
      <span class="summary-pill">Title: ${escapeHtml(brSong.title)}</span>
      <span class="summary-pill">Key: ${escapeHtml(brSong.key)}</span>
      <span class="summary-pill">${brSong.bpm} BPM</span>
      <span class="summary-pill">Chords: ${escapeHtml(chords.join(' | '))}</span>
    `;

    const baseInput = document.getElementById('br-base-url');
    const urlInput = document.getElementById('br-encoded-url');
    const updateUrl = () => {
      const base = (baseInput.value || '').trim().split('?')[0];
      urlInput.value = base ? `${base}?song=${param}` : `?song=${param}`;
    };
    updateUrl();
    baseInput.oninput = updateUrl;

    // Attach latest object to modal for JSON download
    window.__lastBandRoomExport = { brSong, param };
    document.getElementById('modal-bandroom').hidden = false;
  }

  function downloadBandRoomJson() {
    const chords = getActiveChords();
    const brSong = D.buildBandRoomSongObject(state, chords, state.detectedKey.shortKey);
    const payload = {
      app: 'BandRoom Forge',
      source: 'SongStarter Forge',
      version: 1,
      exportedAt: new Date().toISOString(),
      songs: [brSong],
      songstarterDraft: {
        title: state.title,
        bpm: state.bpm,
        style: state.style,
        octaveBase: state.octaveBase,
        melody: state.melody,
        selectedFlavor: state.selectedFlavor,
        lyricTheme: state.lyricTheme,
        lyrics: state.lyrics
      }
    };
    const slug = (state.title || 'original-song').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'original-song';
    triggerJsonDownload(payload, `${slug}-bandroom-song.json`);
    showToast(`Downloaded ${slug}-bandroom-song.json for BandRoom Forge.`);
  }

  function triggerJsonDownload(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ==========================================================================
     Drafts Management (localStorage + .json Export / Import)
     ========================================================================== */
  function saveCurrentDraft() {
    const chords = getActiveChords();
    const draft = {
      id: 'draft-' + Date.now().toString(36),
      savedAt: new Date().toISOString(),
      title: (state.title || 'Untitled Song').trim(),
      bpm: state.bpm,
      style: state.style,
      octaveBase: state.octaveBase,
      melody: state.melody.slice(),
      selectedFlavor: state.selectedFlavor,
      lyricTheme: state.lyricTheme,
      lyrics: state.lyrics,
      keyLabel: state.detectedKey.label,
      chords: chords.slice()
    };
    const existingIdx = state.drafts.findIndex(d => d.title.toLowerCase() === draft.title.toLowerCase());
    if (existingIdx >= 0) state.drafts[existingIdx] = draft;
    else state.drafts.unshift(draft);

    safeSet(STORAGE_DRAFTS, state.drafts);
    renderHeaderMeta();
    renderDraftsList();
    showToast(`Saved "${draft.title}" to drafts.`);
  }

  function loadDraftById(id) {
    const dr = state.drafts.find(d => d.id === id);
    if (!dr) return;
    if (state.isPlaying) stopBandPlayback();
    state.title = dr.title || 'Untitled Song';
    state.bpm = Math.max(65, Math.min(160, Number(dr.bpm) || 110));
    state.style = D.STYLES[dr.style] ? dr.style : 'upbeat_pop';
    state.octaveBase = dr.octaveBase === 3 ? 3 : 4;
    state.melody = Array.isArray(dr.melody) && dr.melody.length === TOTAL_STEPS
      ? dr.melody.slice()
      : new Array(TOTAL_STEPS).fill(null);
    state.selectedFlavor = dr.selectedFlavor || 'pop';
    state.lyricTheme = dr.lyricTheme || '';
    state.lyrics = dr.lyrics || '';
    state.stepCursor = 0;

    updateOctaveButtons();
    renderStylePills();
    renderSparkCard();
    analyzeHarmony();
    renderPianoRoll();
    renderOnScreenPiano();
    persistActiveState();
    document.getElementById('modal-drafts').hidden = true;
    showToast(`Loaded draft "${state.title}".`);
  }

  function updateOctaveButtons() {
    document.getElementById('btn-oct-mid').classList.toggle('active', state.octaveBase === 4);
    document.getElementById('btn-oct-low').classList.toggle('active', state.octaveBase === 3);
  }

  /* ==========================================================================
     Event Wiring (pointerdown Touch Handlers + iOS Safari Audio Unlock)
     ========================================================================== */
  function bindEvents() {
    // Global first-gesture iOS Safari Web Audio unlock
    const unlockOnce = () => {
      audio.ensureContext();
      window.removeEventListener('pointerdown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });

    // Title & BPM
    document.getElementById('song-title-input').addEventListener('input', e => {
      state.title = e.target.value;
      persistActiveState();
    });

    document.getElementById('btn-bpm-down').addEventListener('pointerdown', e => {
      e.preventDefault();
      audio.ensureContext();
      state.bpm = Math.max(65, state.bpm - 2);
      renderHeaderMeta();
      persistActiveState();
    });

    document.getElementById('btn-bpm-up').addEventListener('pointerdown', e => {
      e.preventDefault();
      audio.ensureContext();
      state.bpm = Math.min(160, state.bpm + 2);
      renderHeaderMeta();
      persistActiveState();
    });

    // Octave Switcher
    document.querySelectorAll('[data-octave]').forEach(btn => {
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        audio.ensureContext();
        const nextOct = Number(btn.dataset.octave);
        if (nextOct === state.octaveBase) return;
        const shift = (nextOct - state.octaveBase) * 12;
        state.octaveBase = nextOct;
        state.melody = state.melody.map(m => (m !== null && m !== undefined ? m + shift : null));
        updateOctaveButtons();
        renderPianoRoll();
        renderOnScreenPiano();
        persistActiveState();
      });
    });

    // Clear Melody Grid
    document.getElementById('btn-clear-melody').addEventListener('pointerdown', e => {
      e.preventDefault();
      state.melody = new Array(TOTAL_STEPS).fill(null);
      state.stepCursor = 0;
      analyzeHarmony();
      renderPianoRoll();
      persistActiveState();
      showToast('Cleared 4-bar melody grid.');
    });

    // Hum-to-Melody Record Button
    document.getElementById('btn-hum-record').addEventListener('pointerdown', e => {
      e.preventDefault();
      toggleHumRecording();
    });

    // Piano Roll Click-to-Place (pointerdown for zero-latency iPad taps)
    document.getElementById('piano-roll-grid').addEventListener('pointerdown', e => {
      const pitchBtn = e.target.closest('.pr-pitch-label');
      if (pitchBtn) {
        e.preventDefault();
        audio.playMelodyNote(Number(pitchBtn.dataset.midi), null, 0.35, 0.8);
        return;
      }
      const cell = e.target.closest('.pr-cell');
      if (!cell) return;
      e.preventDefault();
      audio.ensureContext();

      const step = Number(cell.dataset.step);
      const midi = Number(cell.dataset.midi);

      if (state.melody[step] === midi) {
        state.melody[step] = null;
      } else {
        state.melody[step] = midi;
        audio.playMelodyNote(midi, null, 0.3, 0.8);
      }
      state.stepCursor = (step + 1) % TOTAL_STEPS;
      analyzeHarmony();
      renderPianoRoll();
      persistActiveState();
    });

    // On-Screen Piano Fallback (pointerdown)
    document.getElementById('onscreen-piano').addEventListener('pointerdown', e => {
      const key = e.target.closest('[data-piano-midi]');
      if (!key) return;
      e.preventDefault();
      audio.ensureContext();
      const midi = Number(key.dataset.pianoMidi);
      key.classList.add('pressed');
      setTimeout(() => key.classList.remove('pressed'), 160);
      audio.playMelodyNote(midi, null, 0.38, 0.82);

      if (state.stepRecordOn) {
        state.melody[state.stepCursor] = midi;
        state.stepCursor = (state.stepCursor + 1) % TOTAL_STEPS;
        analyzeHarmony();
        renderPianoRoll();
        persistActiveState();
      }
    });

    document.getElementById('btn-step-rec').addEventListener('pointerdown', e => {
      e.preventDefault();
      state.stepRecordOn = !state.stepRecordOn;
      const btn = e.currentTarget;
      btn.classList.toggle('active', state.stepRecordOn);
      btn.setAttribute('aria-pressed', String(state.stepRecordOn));
      document.getElementById('step-rec-state').textContent = state.stepRecordOn ? 'ON' : 'OFF';
      renderPianoRoll();
    });

    document.getElementById('btn-step-rest').addEventListener('pointerdown', e => {
      e.preventDefault();
      state.melody[state.stepCursor] = null;
      state.stepCursor = (state.stepCursor + 1) % TOTAL_STEPS;
      analyzeHarmony();
      renderPianoRoll();
      persistActiveState();
    });

    document.getElementById('btn-step-reset').addEventListener('pointerdown', e => {
      e.preventDefault();
      state.stepCursor = 0;
      renderPianoRoll();
    });

    // Module 3: Style Selector & Spark Idea
    document.getElementById('style-pills').addEventListener('pointerdown', e => {
      const pill = e.target.closest('[data-style]');
      if (!pill) return;
      e.preventDefault();
      audio.ensureContext();
      state.style = pill.dataset.style;
      state.bpm = D.STYLES[state.style].defaultBpm;
      renderStylePills();
      renderHeaderMeta();
      persistActiveState();
    });

    document.getElementById('btn-spark-idea').addEventListener('pointerdown', e => {
      e.preventDefault();
      sparkStarterIdea();
    });

    document.getElementById('student-lyrics').addEventListener('input', e => {
      state.lyrics = e.target.value;
      persistActiveState();
    });

    // Module 2: Chord Progression Flavor Cards
    document.getElementById('flavor-list').addEventListener('pointerdown', e => {
      const card = e.target.closest('[data-flavor]');
      if (!card) return;
      e.preventDefault();
      audio.ensureContext();
      state.selectedFlavor = card.dataset.flavor;
      renderFlavorCards();
      renderBarChordSlots();
      persistActiveState();
      // Audition the first chord of the chosen progression immediately
      const ch = getActiveChords()[0];
      if (ch) audio.playChord(ch, null, 0.75, 0.65);
    });

    // Module 4: Live Band Transport & Mini-Mixer
    document.getElementById('btn-play-band').addEventListener('pointerdown', e => {
      e.preventDefault();
      toggleBandPlayback();
    });

    document.getElementById('btn-loop-toggle').addEventListener('pointerdown', e => {
      e.preventDefault();
      state.loopEnabled = !state.loopEnabled;
      const btn = e.currentTarget;
      btn.classList.toggle('active', state.loopEnabled);
      btn.setAttribute('aria-pressed', String(state.loopEnabled));
    });

    document.querySelectorAll('.mix-chip').forEach(btn => {
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        const tr = btn.dataset.track;
        state.tracks[tr] = !state.tracks[tr];
        btn.classList.toggle('active', state.tracks[tr]);
        btn.setAttribute('aria-pressed', String(state.tracks[tr]));
      });
    });

    // Module 4: Send to BandRoom Forge
    document.getElementById('btn-send-bandroom').addEventListener('pointerdown', e => {
      e.preventDefault();
      openBandRoomModal();
    });

    document.getElementById('btn-copy-br-url').addEventListener('pointerdown', e => {
      e.preventDefault();
      const input = document.getElementById('br-encoded-url');
      input.select();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(input.value).then(() => {
          showToast('Copied BandRoom Forge ?song= link to clipboard.');
        }).catch(() => showToast('Link selected — press Ctrl+C / Cmd+C to copy.'));
      } else {
        showToast('Link selected — press Ctrl+C / Cmd+C to copy.');
      }
    });

    document.getElementById('btn-download-br-json').addEventListener('pointerdown', e => {
      e.preventDefault();
      downloadBandRoomJson();
    });

    // Header Drafts & JSON Backup
    document.getElementById('btn-save-draft').addEventListener('pointerdown', e => {
      e.preventDefault();
      saveCurrentDraft();
    });

    document.getElementById('btn-open-drafts').addEventListener('pointerdown', e => {
      e.preventDefault();
      renderDraftsList();
      document.getElementById('modal-drafts').hidden = false;
    });

    document.getElementById('drafts-list').addEventListener('pointerdown', e => {
      const loadBtn = e.target.closest('[data-load-draft]');
      if (loadBtn) {
        e.preventDefault();
        loadDraftById(loadBtn.dataset.loadDraft);
        return;
      }
      const delBtn = e.target.closest('[data-delete-draft]');
      if (delBtn) {
        e.preventDefault();
        state.drafts = state.drafts.filter(d => d.id !== delBtn.dataset.deleteDraft);
        safeSet(STORAGE_DRAFTS, state.drafts);
        renderHeaderMeta();
        renderDraftsList();
        showToast('Draft deleted.');
      }
    });

    document.getElementById('btn-export-drafts-json').addEventListener('pointerdown', e => {
      e.preventDefault();
      const payload = {
        app: 'SongStarter Forge',
        version: 1,
        exportedAt: new Date().toISOString(),
        activeSong: {
          title: state.title,
          bpm: state.bpm,
          style: state.style,
          octaveBase: state.octaveBase,
          melody: state.melody,
          selectedFlavor: state.selectedFlavor,
          lyricTheme: state.lyricTheme,
          lyrics: state.lyrics
        },
        drafts: state.drafts
      };
      triggerJsonDownload(payload, 'songstarter-forge-drafts.json');
      showToast('Exported drafts backup (.json).');
    });

    document.getElementById('input-import-drafts').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (Array.isArray(parsed.drafts)) {
            state.drafts = parsed.drafts;
            safeSet(STORAGE_DRAFTS, state.drafts);
            renderHeaderMeta();
            renderDraftsList();
          }
          const incoming = parsed.activeSong || parsed.songstarterDraft;
          if (incoming && Array.isArray(incoming.melody) && incoming.melody.length === TOTAL_STEPS) {
            state.title = incoming.title || state.title;
            state.bpm = Number(incoming.bpm) || state.bpm;
            state.style = D.STYLES[incoming.style] ? incoming.style : state.style;
            state.octaveBase = incoming.octaveBase === 3 ? 3 : 4;
            state.melody = incoming.melody.slice();
            state.selectedFlavor = incoming.selectedFlavor || 'pop';
            state.lyricTheme = incoming.lyricTheme || '';
            state.lyrics = incoming.lyrics || '';
            updateOctaveButtons();
            renderStylePills();
            renderSparkCard();
            analyzeHarmony();
            renderPianoRoll();
            renderOnScreenPiano();
            persistActiveState();
          }
          showToast('Imported SongStarter Forge JSON backup.');
        } catch (_) {
          showToast('Could not read JSON file.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Modal Close Handlers
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        document.getElementById(btn.dataset.closeModal).hidden = true;
      });
    });

    document.querySelectorAll('.modal-backdrop').forEach(bg => {
      bg.addEventListener('pointerdown', e => {
        if (e.target === bg) bg.hidden = true;
      });
    });
  }

  /* ==========================================================================
     Bootstrap
     ========================================================================== */
  function init() {
    loadPersistedState();
    updateOctaveButtons();
    renderStylePills();
    renderSparkCard();
    analyzeHarmony();
    renderPianoRoll();
    renderOnScreenPiano();
    bindEvents();
  }

  init();
})();
