/* ============================================================================
   SongStarter Forge — Offline Music Theory, Groove & Spark Data (data.js)
   Zero external dependencies · 100% offline classroom songwriting library
   ============================================================================ */

window.SongStarterData = (function () {
  'use strict';

  const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const NOTE_NAMES_FLAT  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
  const MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 10]; // Natural Minor

  // Keys that prefer flat spellings for readability in school bands
  const FLAT_MAJOR_KEYS = new Set([5, 10, 3, 8, 1]); // F, Bb, Eb, Ab, Db
  const FLAT_MINOR_KEYS = new Set([2, 7, 0, 5, 10]); // Dm, Gm, Cm, Fm, Bbm

  // Chord quality intervals (semitones from chord root)
  const CHORD_INTERVALS = {
    '':     [0, 4, 7],
    'm':    [0, 3, 7],
    '7':    [0, 4, 7, 10],
    'maj7': [0, 4, 7, 11],
    'm7':   [0, 3, 7, 10],
    'sus4': [0, 5, 7],
    'sus2': [0, 2, 7],
    'add9': [0, 4, 7, 14],
    'dim':  [0, 3, 6]
  };

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function freqToMidiFloat(freq) {
    return 69 + 12 * Math.log2(freq / 440);
  }

  function pcToName(pc, useFlats) {
    const idx = ((pc % 12) + 12) % 12;
    return useFlats ? NOTE_NAMES_FLAT[idx] : NOTE_NAMES_SHARP[idx];
  }

  function midiToNoteLabel(midi, useFlats) {
    const oct = Math.floor(midi / 12) - 1;
    return pcToName(midi % 12, useFlats) + oct;
  }

  function nameToPc(name) {
    if (!name) return 0;
    const m = String(name).trim().match(/^([A-G])([#b]?)/);
    if (!m) return 0;
    const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]];
    const acc = m[2] === '#' ? 1 : (m[2] === 'b' ? -1 : 0);
    return (base + acc + 12) % 12;
  }

  function parseChord(symbol) {
    const clean = String(symbol || 'C').trim();
    const m = clean.match(/^([A-G][#b]?)(maj7|m7|sus4|sus2|add9|dim|m|7)?/);
    if (!m) return { symbol: 'C', rootPc: 0, rootName: 'C', quality: '', intervals: [0, 4, 7] };
    const rootName = m[1];
    const quality = m[2] || '';
    const rootPc = nameToPc(rootName);
    const intervals = CHORD_INTERVALS[quality] || [0, 4, 7];
    return { symbol: rootName + quality, rootPc, rootName, quality, intervals };
  }

  function getChordMidiNotes(symbol, baseOctave) {
    const parsed = parseChord(symbol);
    const base = (baseOctave || 4) * 12 + 12; // C4 = 60 -> baseOctave=4 => 60
    const root = base + parsed.rootPc;
    // Keep voicings warm in middle register (C3–G4)
    const adjRoot = root > 67 ? root - 12 : root;
    return parsed.intervals.map(iv => adjRoot + iv);
  }

  function getScalePcs(rootPc, mode) {
    const ints = mode === 'minor' ? MINOR_INTERVALS : MAJOR_INTERVALS;
    return ints.map(i => (rootPc + i) % 12);
  }

  function formatKeyLabel(rootPc, mode) {
    const useFlats = mode === 'minor' ? FLAT_MINOR_KEYS.has(rootPc) : FLAT_MAJOR_KEYS.has(rootPc);
    return pcToName(rootPc, useFlats) + (mode === 'minor' ? ' Minor' : ' Major');
  }

  function formatKeyShort(rootPc, mode) {
    const useFlats = mode === 'minor' ? FLAT_MINOR_KEYS.has(rootPc) : FLAT_MAJOR_KEYS.has(rootPc);
    return pcToName(rootPc, useFlats) + (mode === 'minor' ? 'm' : '');
  }

  /* ==========================================================================
     Smart Key Detector & 3-Flavor Chord Progression Matcher
     Analyzes 4-bar melody (array of 32 eighth-note steps, null or MIDI number)
     ========================================================================== */
  function detectKeyFromMelody(steps) {
    const weights = new Array(12).fill(0);
    let totalNotes = 0;
    let firstPc = null;
    let lastPc = null;

    steps.forEach((midi, idx) => {
      if (midi === null || midi === undefined) return;
      const pc = ((midi % 12) + 12) % 12;
      // Strong beats (beat 1 = step 0,8,16,24; beat 3 = step 4,12,20,28) weigh more
      const posInBar = idx % 8;
      const w = posInBar === 0 ? 3.0 : (posInBar === 4 ? 2.0 : (posInBar % 2 === 0 ? 1.4 : 0.9));
      weights[pc] += w;
      totalNotes++;
      if (firstPc === null) firstPc = pc;
      lastPc = pc;
    });

    if (totalNotes === 0) {
      return { rootPc: 0, mode: 'major', label: 'C Major', shortKey: 'C', confidence: 100 };
    }

    let best = { rootPc: 0, mode: 'major', score: -Infinity };
    for (let root = 0; root < 12; root++) {
      for (const mode of ['major', 'minor']) {
        const scale = getScalePcs(root, mode);
        const scaleSet = new Set(scale);
        let inKey = 0;
        let outKey = 0;
        for (let pc = 0; pc < 12; pc++) {
          if (scaleSet.has(pc)) inKey += weights[pc];
          else outKey += weights[pc];
        }
        // Tonic, mediant, and dominant anchor bonuses
        let score = inKey * 2.2 - outKey * 3.1;
        const thirdPc = (root + (mode === 'minor' ? 3 : 4)) % 12;
        score += weights[root] * 0.7;
        score += weights[thirdPc] * 0.35;
        score += weights[(root + 7) % 12] * 0.35;
        if (lastPc === root) score += 1.8;
        else if (lastPc === thirdPc) score += 0.85;
        if (firstPc === root) score += 1.0;
        else if (firstPc === thirdPc) score += 0.55;
        // Slight preference for common classroom keys on ties
        if (mode === 'major' && [0, 7, 5, 2, 9].includes(root)) score += 0.25;
        if (mode === 'minor' && [9, 4, 2, 11].includes(root)) score += 0.12;

        if (score > best.score) {
          best = { rootPc: root, mode, score };
        }
      }
    }

    // Compute percentage of notes inside detected scale
    const bestSet = new Set(getScalePcs(best.rootPc, best.mode));
    let inCount = 0;
    steps.forEach(m => {
      if (m !== null && m !== undefined && bestSet.has(((m % 12) + 12) % 12)) inCount++;
    });
    const confidence = Math.round((inCount / totalNotes) * 100);

    return {
      rootPc: best.rootPc,
      mode: best.mode,
      label: formatKeyLabel(best.rootPc, best.mode),
      shortKey: formatKeyShort(best.rootPc, best.mode),
      confidence
    };
  }

  // Build chord symbol from scale degree (1..7) and quality override
  function buildDegreeChord(rootPc, mode, degreeIdx, qualityOverride) {
    const scale = getScalePcs(rootPc, mode);
    const useFlats = mode === 'minor' ? FLAT_MINOR_KEYS.has(rootPc) : FLAT_MAJOR_KEYS.has(rootPc);
    const chordRootPc = scale[degreeIdx % 7];
    const defaultMajorQuals = ['', 'm', 'm', '', '', 'm', 'dim'];
    const defaultMinorQuals = ['m', 'dim', '', 'm', 'm', '', ''];
    const qual = qualityOverride !== undefined
      ? qualityOverride
      : (mode === 'minor' ? defaultMinorQuals[degreeIdx % 7] : defaultMajorQuals[degreeIdx % 7]);
    return pcToName(chordRootPc, useFlats) + qual;
  }

  // Score how well a 4-bar chord progression fits the melody's strong beats
  function scoreProgressionFit(chords, steps) {
    let matched = 0;
    let totalWeight = 0;
    for (let bar = 0; bar < 4; bar++) {
      const parsed = parseChord(chords[bar]);
      const chordPcs = new Set(parsed.intervals.map(iv => (parsed.rootPc + iv) % 12));
      for (let s = 0; s < 8; s++) {
        const midi = steps[bar * 8 + s];
        if (midi === null || midi === undefined) continue;
        const pc = ((midi % 12) + 12) % 12;
        const w = s === 0 ? 3.0 : (s === 4 ? 2.2 : (s % 2 === 0 ? 1.3 : 0.7));
        totalWeight += w;
        if (chordPcs.has(pc)) {
          matched += w;
        } else {
          // Passing tone / color tone (9th or 6th) gets partial credit
          const rel = (pc - parsed.rootPc + 12) % 12;
          if (rel === 2 || rel === 9 || rel === 5) matched += w * 0.45;
        }
      }
    }
    if (totalWeight === 0) return 92;
    return Math.min(99, Math.max(62, Math.round((matched / totalWeight) * 100)));
  }

  // Generate 3 distinct harmonization flavors for the detected (or chosen) key & melody
  function matchChordProgressions(steps, keyInfo) {
    const k = keyInfo || detectKeyFromMelody(steps);
    const r = k.rootPc;
    const isMin = k.mode === 'minor';

    // Candidate templates per flavor — we pick the highest-scoring template for the student's melody!
    const popCandidates = isMin
      ? [
          { romans: ['i', 'VI', 'III', 'VII'], degs: [[0, 'm'], [5, ''], [2, ''], [6, '']] },
          { romans: ['III', 'VII', 'i', 'VI'], degs: [[2, ''], [6, ''], [0, 'm'], [5, '']] },
          { romans: ['i', 'III', 'VII', 'VI'], degs: [[0, 'm'], [2, ''], [6, ''], [5, '']] }
        ]
      : [
          { romans: ['I', 'V', 'vi', 'IV'], degs: [[0, ''], [4, ''], [5, 'm'], [3, '']] },
          { romans: ['I', 'IV', 'V', 'IV'], degs: [[0, ''], [3, ''], [4, ''], [3, '']] },
          { romans: ['I', 'vi', 'IV', 'V'], degs: [[0, ''], [5, 'm'], [3, ''], [4, '']] },
          { romans: ['IV', 'V', 'I', 'vi'], degs: [[3, ''], [4, ''], [0, ''], [5, 'm']] }
        ];

    const balladCandidates = isMin
      ? [
          { romans: ['i', 'iv', 'VI', 'V'],  degs: [[0, 'm'], [3, 'm'], [5, ''], [4, '']] },
          { romans: ['VI', 'VII', 'i', 'v'], degs: [[5, ''], [6, ''], [0, 'm'], [4, 'm']] },
          { romans: ['i', 'VII', 'VI', 'iv'], degs: [[0, 'm'], [6, ''], [5, ''], [3, 'm']] }
        ]
      : [
          { romans: ['vi', 'IV', 'I', 'V'],  degs: [[5, 'm'], [3, ''], [0, ''], [4, '']] },
          { romans: ['vi', 'V', 'IV', 'I'],  degs: [[5, 'm'], [4, ''], [3, ''], [0, '']] },
          { romans: ['IV', 'I', 'V', 'vi'],  degs: [[3, ''], [0, ''], [4, ''], [5, 'm']] }
        ];

    const indieCandidates = isMin
      ? [
          { romans: ['i7', 'VImaj7', 'IIImaj7', 'VIIsus4'], degs: [[0, 'm7'], [5, 'maj7'], [2, 'maj7'], [6, 'sus4']] },
          { romans: ['iv7', 'i7', 'VImaj7', 'v7'],          degs: [[3, 'm7'], [0, 'm7'], [5, 'maj7'], [4, 'm7']] },
          { romans: ['VImaj7', 'v7', 'iv7', 'i7'],          degs: [[5, 'maj7'], [4, 'm7'], [3, 'm7'], [0, 'm7']] }
        ]
      : [
          { romans: ['Imaj7', 'Vsus4', 'vi7', 'IVmaj7'], degs: [[0, 'maj7'], [4, 'sus4'], [5, 'm7'], [3, 'maj7']] },
          { romans: ['IVmaj7', 'iii7', 'ii7', 'Imaj7'],  degs: [[3, 'maj7'], [2, 'm7'], [1, 'm7'], [0, 'maj7']] },
          { romans: ['ii7', 'Vsus4', 'Imaj7', 'vi7'],    degs: [[1, 'm7'], [4, 'sus4'], [0, 'maj7'], [5, 'm7']] }
        ];

    function pickBest(candidates) {
      let top = null;
      candidates.forEach((cand, idx) => {
        const chords = cand.degs.map(([d, q]) => buildDegreeChord(r, k.mode, d, q));
        const fit = scoreProgressionFit(chords, steps);
        // Tiny tie-breaker favoring canonical first template
        const adjusted = fit - idx * 0.2;
        if (!top || adjusted > top.adjusted) {
          top = { chords, romans: cand.romans, fit, adjusted };
        }
      });
      return top;
    }

    const optA = pickBest(popCandidates);
    const optB = pickBest(balladCandidates);
    const optC = pickBest(indieCandidates);

    return [
      {
        id: 'pop',
        badge: 'Option A',
        name: 'Mainstream Pop Anthem',
        vibe: 'Bright, uplifting diatonic chords built for big choruses',
        accent: 'var(--accent-mint)',
        chords: optA.chords,
        romans: optA.romans,
        fit: optA.fit
      },
      {
        id: 'ballad',
        badge: 'Option B',
        name: 'Emotional / Moody Ballad',
        vibe: 'Relative minor lift & heartfelt progressions',
        accent: 'var(--accent-coral)',
        chords: optB.chords,
        romans: optB.romans,
        fit: optB.fit
      },
      {
        id: 'indie',
        badge: 'Option C',
        name: 'Indie / R&B Color',
        vibe: 'Lush maj7, m7, and sus4 voicings for modern warmth',
        accent: 'var(--accent-violet)',
        chords: optC.chords,
        romans: optC.romans,
        fit: optC.fit
      }
    ];
  }

  /* ==========================================================================
     5 Style Grooves & BandRoom Forge Export Presets
     ========================================================================== */
  const STYLES = {
    upbeat_pop: {
      id: 'upbeat_pop',
      label: 'Upbeat Pop',
      defaultBpm: 118,
      genre: 'Upbeat Pop',
      drumTier: 'tier2',
      drumFill: true,
      strumPreset: 'pop_rock',
      strumSlots: ['>', '-', 'D', 'U', '-', 'U', 'D', 'U'],
      kbTier: 2,
      kbStyle: 'pop_push',
      bassStyle: 'pop',
      // 8 eighth-note steps per bar for Web Audio drum groove
      drums: {
        kick:  [1, 0, 0, 0, 0, 1, 0, 0],
        snare: [0, 0, 1, 0, 0, 0, 1, 0],
        hat:   [1, 1, 1, 1, 1, 1, 1, 1]
      },
      bassPattern: [0, -1, 0, -1, 7, -1, 0, -1] // semitone offset from root, -1 = rest
    },
    acoustic_indie: {
      id: 'acoustic_indie',
      label: 'Acoustic Indie',
      defaultBpm: 96,
      genre: 'Acoustic Indie',
      drumTier: 'tier1',
      drumFill: false,
      strumPreset: 'ballad',
      strumSlots: ['D', '-', 'D', 'U', '-', 'U', 'D', '-'],
      kbTier: 3,
      kbStyle: 'ballad_arp',
      bassStyle: 'ballad',
      drums: {
        kick:  [1, 0, 0, 1, 0, 0, 0, 0],
        snare: [0, 0, 1, 0, 0, 0, 1, 0],
        hat:   [1, 0, 1, 0, 1, 0, 1, 1]
      },
      bassPattern: [0, -1, -1, -1, 7, -1, 0, -1]
    },
    kpop_synth: {
      id: 'kpop_synth',
      label: 'K-Pop / Synth Groove',
      defaultBpm: 124,
      genre: 'K-Pop / Synth',
      drumTier: 'tier3_funk',
      drumFill: true,
      strumPreset: 'chuck',
      strumSlots: ['>', 'X', 'U', '-', '>', 'X', 'U', 'D'],
      kbTier: 3,
      kbStyle: 'funk_octave',
      bassStyle: 'funk',
      drums: {
        kick:  [1, 0, 1, 0, 1, 0, 1, 0], // four-on-the-floor pulse
        snare: [0, 0, 1, 0, 0, 0, 1, 0],
        hat:   [1, 1, 1, 1, 1, 1, 1, 1]
      },
      bassPattern: [0, 12, 0, -1, 0, 12, 7, 10]
    },
    chill_lofi: {
      id: 'chill_lofi',
      label: 'Chill Lo-Fi',
      defaultBpm: 82,
      genre: 'Chill Lo-Fi',
      drumTier: 'tier1',
      drumFill: false,
      strumPreset: 'ballad',
      strumSlots: ['D', '-', '-', 'U', '-', '-', 'D', '-'],
      kbTier: 3,
      kbStyle: 'ballad_arp',
      bassStyle: 'ballad',
      drums: {
        kick:  [1, 0, 0, 0, 0, 1, 0, 0],
        snare: [0, 0, 1, 0, 0, 0, 1, 0],
        hat:   [1, 0, 1, 1, 1, 0, 1, 0]
      },
      bassPattern: [0, -1, -1, 7, 0, -1, -1, -1]
    },
    pop_rock: {
      id: 'pop_rock',
      label: 'Pop-Rock',
      defaultBpm: 128,
      genre: 'Pop-Rock',
      drumTier: 'tier2',
      drumFill: true,
      strumPreset: 'four_down',
      strumSlots: ['>', '-', 'D', '-', '>', '-', 'D', 'U'],
      kbTier: 2,
      kbStyle: 'pop_push',
      bassStyle: 'rock',
      drums: {
        kick:  [1, 0, 0, 1, 1, 0, 0, 0],
        snare: [0, 0, 1, 0, 0, 0, 1, 0],
        hat:   [1, 1, 1, 1, 1, 1, 1, 1]
      },
      bassPattern: [0, 0, 0, 0, 7, 7, 5, 7]
    }
  };

  /* ==========================================================================
     Module 3: Offline Starter Hook & Lyric Spark Library (5 Styles × 3 Sparks)
     Each melody is 32 eighth-note steps (MIDI numbers, C4=60 .. C5=72)
     ========================================================================== */
  const SPARK_IDEAS = {
    upbeat_pop: [
      {
        title: 'Rooftop Neon',
        bpm: 118,
        flavor: 'pop',
        theme: 'Friday after school — racing the sunset with your best friends',
        lyricLines: [
          'Bells ring out, we drop our bags and run into the gold,',
          'Turn the speakers up until the streetlights start to glow.'
        ],
        melody: [
          64, null, 67, null, 69, null, 67, 64,
          62, null, 67, null, 71, null, 67, null,
          69, null, 72, null, 69, null, 64, null,
          65, null, 69, null, 67, null, 64, null
        ]
      },
      {
        title: 'Paper Airplane Summer',
        bpm: 116,
        flavor: 'pop',
        theme: 'Passing notes in class and dreaming of the long holiday break',
        lyricLines: [
          'Fold the page and watch it glide across the sunny room,',
          'Counting down the minutes till the afternoon is ours.'
        ],
        melody: [
          67, null, 64, 67, 72, null, 71, null,
          67, null, 62, 67, 69, null, 67, null,
          64, null, 69, null, 72, null, 69, 67,
          65, null, 67, null, 69, null, 64, null
        ]
      },
      {
        title: 'Headphones On Loud',
        bpm: 120,
        flavor: 'pop',
        theme: 'Walking home in the rain feeling like the main character',
        lyricLines: [
          'Raindrops tapping on the bus stop glass in 4/4 time,',
          'Press play on the chorus and the whole street starts to shine.'
        ],
        melody: [
          60, null, 64, null, 67, 67, 69, null,
          67, null, 64, null, 62, null, 67, null,
          69, null, 64, 69, 67, null, 64, null,
          65, null, 64, 62, 60, null, null, null
        ]
      }
    ],
    acoustic_indie: [
      {
        title: 'Hallway Echoes',
        bpm: 94,
        flavor: 'ballad',
        theme: 'The quiet moment before a big performance or saying goodbye to a school year',
        lyricLines: [
          'Empty lockers hum a song we never wrote down,',
          'Sneakers squeak on wooden floors as shadows stretch out.'
        ],
        melody: [
          64, null, 60, null, 69, null, 67, null,
          65, null, 64, null, 60, null, null, null,
          64, null, 67, null, 72, null, 71, null,
          67, null, 62, null, 64, null, null, null
        ]
      },
      {
        title: 'Polaroid Locker',
        bpm: 98,
        flavor: 'indie',
        theme: 'Looking at old photos from camp and realizing how fast everyone grew up',
        lyricLines: [
          'Taped inside the metal door, a faded beach in June,',
          'We laughed until we lost our voice beneath a silver moon.'
        ],
        melody: [
          69, null, 67, null, 64, null, 60, null,
          62, null, 64, 67, 64, null, null, null,
          65, null, 69, null, 67, null, 64, null,
          62, null, 60, null, 64, null, null, null
        ]
      },
      {
        title: 'Coffee Shop Sketchbook',
        bpm: 92,
        flavor: 'indie',
        theme: 'Doodling lyrics in the margins of a math notebook on a rainy Tuesday',
        lyricLines: [
          'Margins full of half-drawn stars and melodies in ink,',
          'Every chord says something that I am too shy to speak.'
        ],
        melody: [
          67, null, 64, null, 62, null, 64, 67,
          69, null, 67, null, 64, null, null, null,
          65, null, 64, null, 62, null, 60, null,
          62, null, 64, null, 67, null, null, null
        ]
      }
    ],
    kpop_synth: [
      {
        title: 'Starlight Encore',
        bpm: 124,
        flavor: 'pop',
        theme: 'Stepping onto the school talent-show stage with zero fear',
        lyricLines: [
          'Spotlight hits the sneakers, hear the bassline count us in,',
          'Hands up to the ceiling — this is where we begin.'
        ],
        melody: [
          69, 69, null, 67, 64, null, 67, null,
          72, null, 71, 69, 67, null, null, null,
          65, 65, null, 64, 62, null, 64, 67,
          69, null, 67, null, 64, null, null, null
        ]
      },
      {
        title: 'Pixel Crush',
        bpm: 126,
        flavor: 'indie',
        theme: 'Late-night co-op gaming & sending playlists back and forth',
        lyricLines: [
          'Neon screen at 8 PM, you sent another track,',
          'Every synth arpeggio keeps pulling my heart back.'
        ],
        melody: [
          72, null, 69, 67, 64, null, 67, 69,
          67, null, 62, null, 67, null, null, null,
          69, null, 64, 67, 69, null, 72, null,
          65, null, 67, 69, 67, null, null, null
        ]
      },
      {
        title: 'Arcade Afterglow',
        bpm: 122,
        flavor: 'pop',
        theme: 'Chasing high scores with your squad on a Saturday night',
        lyricLines: [
          'Tokens clink and colors flash, we level up again,',
          'Dancing on the rhythm pad like time will never end.'
        ],
        melody: [
          64, 67, 69, null, 67, null, 64, null,
          62, 67, 71, null, 67, null, null, null,
          69, 72, 69, null, 67, null, 64, null,
          65, 69, 67, null, 64, null, null, null
        ]
      }
    ],
    chill_lofi: [
      {
        title: 'Midnight Study Lamp',
        bpm: 82,
        flavor: 'indie',
        theme: 'Cozy late-night revision with lo-fi beats and warm tea',
        lyricLines: [
          'Amber desk lamp glowing low, the city hums outside,',
          'Flipping through the pages while the sleepy chords collide.'
        ],
        melody: [
          64, null, null, 67, 69, null, 67, null,
          62, null, null, 64, 67, null, null, null,
          60, null, null, 64, 67, null, 64, null,
          65, null, 64, null, 62, null, null, null
        ]
      },
      {
        title: 'Window Seat Bus Ride',
        bpm: 80,
        flavor: 'indie',
        theme: 'Watching streetlamps blur past on the evening bus home',
        lyricLines: [
          'Head against the chilly glass, the traffic lights turn green,',
          'Humming out a quiet hook inside a daydream scene.'
        ],
        melody: [
          69, null, 67, null, 64, null, null, 62,
          64, null, 67, null, 64, null, null, null,
          65, null, 64, null, 60, null, null, 62,
          64, null, 62, null, 60, null, null, null
        ]
      },
      {
        title: 'Cloudy Sunday Hoodie',
        bpm: 84,
        flavor: 'ballad',
        theme: 'No alarms, no homework rush, just sketching beats on a rainy afternoon',
        lyricLines: [
          'Oversized grey hoodie and a half-charged tablet screen,',
          'Dropping gentle chords into the calmest little dream.'
        ],
        melody: [
          69, null, null, 64, 67, null, 64, null,
          65, null, null, 60, 64, null, null, null,
          67, null, null, 64, 60, null, 64, null,
          62, null, null, 67, 64, null, null, null
        ]
      }
    ],
    pop_rock: [
      {
        title: 'Garage Band Loud',
        bpm: 128,
        flavor: 'pop',
        theme: 'Plugging in amps after school and writing your first band anthem',
        lyricLines: [
          'Count it off on drumsticks, let the power chords ignite,',
          'Neighbors hear the chorus echoing into the night.'
        ],
        melody: [
          67, null, 67, 69, 67, null, 64, null,
          62, null, 62, 64, 67, null, null, null,
          69, null, 69, 72, 69, null, 67, null,
          65, null, 64, 62, 60, null, null, null
        ]
      },
      {
        title: 'Skatepark Anthem',
        bpm: 132,
        flavor: 'ballad',
        theme: 'Falling down, getting back up, and never letting doubters win',
        lyricLines: [
          'Scraped-up shoes and stubborn hearts, we try the trick again,',
          'Loud guitars and stadium drums — we are not giving in.'
        ],
        melody: [
          69, null, 64, 69, 67, null, 64, null,
          65, null, 65, 67, 69, null, null, null,
          67, null, 64, 67, 72, null, 71, null,
          67, null, 69, 67, 64, null, null, null
        ]
      },
      {
        title: 'Last Bell Rebellion',
        bpm: 126,
        flavor: 'pop',
        theme: 'Celebrating the final exam bell with your whole homeroom',
        lyricLines: [
          'Three o-clock electric shock, we burst right through the gate,',
          'Every drumbeat shouting out that nothing makes us wait.'
        ],
        melody: [
          60, 64, 67, null, 67, null, 69, null,
          67, 64, 62, null, 67, null, null, null,
          69, 69, 72, null, 69, null, 67, null,
          65, 67, 69, null, 67, null, null, null
        ]
      }
    ]
  };

  /* ==========================================================================
     BandRoom Forge ?song= Base64URL Encoder (100% compatible with BandRoom Forge)
     ========================================================================== */
  function toBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(b64) {
    let norm = String(b64 || '').replace(/-/g, '+').replace(/_/g, '/');
    while (norm.length % 4) norm += '=';
    const bin = atob(norm);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function buildBandRoomSongObject(draft, chords, keyShort) {
    const styleCfg = STYLES[draft.style] || STYLES.upbeat_pop;
    return {
      id: 'songstarter-' + Date.now().toString(36),
      title: (draft.title || 'My Original Song').trim(),
      genre: styleCfg.genre,
      key: keyShort || 'C',
      bpm: Math.max(40, Math.min(220, Number(draft.bpm) || styleCfg.defaultBpm)),
      drumTier: styleCfg.drumTier,
      drumFill: Boolean(styleCfg.drumFill),
      strumPreset: styleCfg.strumPreset,
      customStrum: styleCfg.strumSlots.slice(),
      kbTier: styleCfg.kbTier,
      kbStyle: styleCfg.kbStyle,
      bassStyle: styleCfg.bassStyle,
      sections: [
        { name: 'Main Hook', bars: chords.slice(0, 4) }
      ],
      riffTab: []
    };
  }

  function encodeBandRoomSongParam(bandRoomSong) {
    const payload = {
      t: bandRoomSong.title,
      g: bandRoomSong.genre || 'Pop / Rock',
      k: bandRoomSong.key || 'C',
      b: bandRoomSong.bpm || 108,
      dt: bandRoomSong.drumTier || 'tier2',
      df: bandRoomSong.drumFill ? 1 : 0,
      sp: bandRoomSong.strumPreset || 'pop_rock',
      cs: bandRoomSong.customStrum || null,
      kt: bandRoomSong.kbTier || 2,
      ks: bandRoomSong.kbStyle || 'pop_push',
      bs: bandRoomSong.bassStyle || 'pop',
      tr: 0,
      cp: 0,
      s: (bandRoomSong.sections || []).map(sec => [sec.name, sec.bars]),
      r: (bandRoomSong.riffTab || []).map(n => [n.string, n.fret, n.beat])
    };
    return toBase64Url(JSON.stringify(payload));
  }

  return {
    NOTE_NAMES_SHARP,
    NOTE_NAMES_FLAT,
    STYLES,
    SPARK_IDEAS,
    midiToFreq,
    freqToMidiFloat,
    pcToName,
    midiToNoteLabel,
    nameToPc,
    parseChord,
    getChordMidiNotes,
    getScalePcs,
    formatKeyLabel,
    formatKeyShort,
    detectKeyFromMelody,
    matchChordProgressions,
    toBase64Url,
    fromBase64Url,
    buildBandRoomSongObject,
    encodeBandRoomSongParam
  };
})();
