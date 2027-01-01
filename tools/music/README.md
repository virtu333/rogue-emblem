# tools/music — the score, composed in code

The game's soundtrack is written here as Python scores and rendered to MP3 by a
small orchestral engine. See `SCORE.md` for the music itself (leitmotifs, cue list,
the adaptive battle layers).

## Setup

```bash
pip install numpy scipy numba soundfile pyloudnorm mido matplotlib
sudo apt-get install ffmpeg fluidsynth          # mp3 encoding, SoundFont rendering
bash tools/music/fetch_libraries.sh              # the free sample libraries -> References/music-libs/
```

The first run also needs `sfizz_render` (build it from https://github.com/sfztools/sfizz
with `-DSFIZZ_RENDER=ON`) for the drum kit, bass guitar and grand piano.

## Build

```bash
python3 tools/music/build.py battle_act1 --preview   # one score, + jump previews
python3 tools/music/build.py --all                   # every score (drafts: `DRAFT = True`, left out)
python3 tools/music/build.py --stingers levelup      # one ceremony cue, in every key
python3 tools/music/build.py --stingers              # every ceremony cue
```

This writes `assets/audio/music/<key>.mp3` (plus `<key>_calm.mp3` for adaptive
battle themes and `<key>_enrage_<boss>.mp3` for boss themes) and regenerates
`src/utils/musicLoops.js`. Stingers go to `assets/audio/stingers/` and
`src/utils/musicStingers.js`: a keyed stinger (`KEYED = True`) is written in D and
rendered once per tonic the scores declare; an unkeyed one may name a fixed `TONIC`.
A hinge cue declares `HANDOFF_BARS`: the build records `handoff`, the time the next
track's first downbeat falls (the Entity's finale starts there, sample-aligned). A score
can also ship a stem as its own variant (the finale's `_hum`), which the game plays as
an additive layer.
Before rendering, a form check refuses any score with a bar in which nothing sounds
(declare intended silences in `score.silent_ok`). Then run `npm run sync-assets`
to copy the files to `public/`, then `npm run build:audio` to update the checked-in
audio manifest and local hashed-file staging. Reload an already-running dev server
after a render. `npm run build` performs both packaging steps automatically.
The app requests immutable hashed filenames and verifies music/stinger bytes before
decoding; `npm run check:audio` detects a stale manifest. For iOS, set
`ER_MUSIC_ASSET_DIR` to the complete compact music directory before building so the
bundled manifest hashes the final re-encoded files. Set `ER_PRUNE_LEGACY_AUDIO=1`
only for TestFlight packaging to remove duplicate legacy files. Web releases keep
those paths available for old tabs waiting to accept an update.
`--preview` also writes files to `References/music-preview/`
that play through the loop jump, so you can listen to the seam.

Rendered stems are cached in `References/music-cache/` (or `MUSIC_CACHE`), shared by
every score and by builds running side by side. A render keeps the newest stem of each of
its own parts and never deletes another score's. Nothing else is evicted unless you ask:
`build.py --prune-cache DAYS` deletes stems (of any score) unused for that many days.

## Tools

| Script | Purpose |
|---|---|
| `build.py` | Render scores and export game-ready loops |
| `lint.py <score> [--variant v]` | Symbolic check: sustained semitone clashes between parts, for catching typos and wrong octaves |
| `pitchcheck.py <file.mp3>` | The strongest pitch classes per window of a rendered file: is the cue in the key it should be? |
| `onsetcheck.py [insts…] [--legato] [--measure]` | How late or early notes speak through the engine, per key and dynamic (after onset compensation, 0 is on the beat); `--measure` fills `onsets.json` |
| `tunecheck.py [insts…] [--write] [--verify]` | Measure the tuning of every sample the palette can reach and write the correction table `tuning.json` (see below) |
| `analyze.py <score> [--png]` | Per-part levels in each mix variant, tonal balance, width, spectrogram |
| `solo.py <score> <parts…>` | Audition a subset of parts |
| `listen.py <files…> --prompt` | Ask a Gemini audio model for a critique. It is useful for glaring problems only; its detailed perception is unreliable |
| `ab.py` | Blind A/B test of an engine tweak through the critic |

## Engine (`engine/`)

- `score.py`: the note-string notation (`D5q F#4e. [D4 F4 A4]h~ @mf %spic`), parts,
  tempo map, meter changes (`s.meter_change(bar, (5, 8))`: bars from `bar` on are in the
  new meter; `bar()`, the form check, drum grids and lint follow it), loop structure and
  mix variants.
- `patterns.py`: chord charts to pads with voice leading, arpeggios, ostinati, bass
  lines, drum grids and the split `Kit`.
- `sampler.py`: an SFZ sampler for VSCO-2 CE. It adds velocity-layer crossfades,
  velocity-to-tone, attack sharpening for slow samples, legato transitions with a pitch
  glide, bow and breath swells, brass blare and round-robin emulation.
- `sfzrender.py` / `sf2render.py`: full-spec SFZ through `sfizz_render` (drums, bass,
  piano) and SoundFonts through FluidSynth (choir, taiko, nylon guitar, accordion).
  The sfizz instruments render from a copy of their program with the needed samples held
  in memory (written to a temporary folder for the render, then deleted). Left to itself,
  `sfizz_render` streams sample data from a thread it does not reliably wait for, and on
  a busy machine notes longer than about 0.19 s can fall silent part-way. The in-memory
  render is bit-identical to a clean streamed render. `MUSIC_SFIZZ_RAM=0` turns it off
  (plain streaming, for comparison).
- `tuning.py`: a pitch meter and the tuning corrections. Some library samples are
  recorded off pitch (a VSCO tuba staccato 58 cents flat, the Growlybass low E 15-45
  cents sharp). `tunecheck.py` measures every sample any key of an instrument's range can
  reach (partials looked for near the expected pitch, so no octave errors; the
  autocorrelation period as a second opinion; the energy-weighted median over the note)
  and writes `tuning.json`: cents per sample for SFZ instruments (the sampler adds them
  to the region's `tune`; sfizz programs get a retuned copy) and cents per key for
  SoundFont presets (sent as a MIDI Tuning Standard key table, so chords stay in tune note
  by note; a part with its own `key_cents` table uses that instead, never both). Errors under 12 cents are left
  alone, and so is any reading the meter cannot trust (drums, bells and the piano are
  not measured at all). The glockenspiel's samples sound an octave above their keys and
  are all sharp: each one is corrected.
- `onsets.py`: onset compensation. A sampled note starts early by the time it takes to
  speak (its envelope coming within 10 dB of its early peak), so what is heard lands on
  the beat. That time depends on the key and the velocity (the GeneralUser choir speaks
  far later at pp than at f; a soft solo-violin bow bites later than a hard one), so
  it is measured per articulation over every key and a grid of velocities (every MIDI
  velocity for a SoundFont), and looked up per note. A slurred note is pulled early by
  the time it takes to take over from the note before it, and the old note's fade is
  lined up with the new note's start. Tables live in `onsets.json` with a signature of
  the articulation, preset or program they were measured on; a changed instrument is
  measured again at its next render (or with `onsetcheck.py --measure`). SoundFont and
  sfizz notes pulled before 0 are rendered after a lead-in that is then cut, the way the
  sampler crops them.
- `synth.py`: sub, the thread shimmer, the Entity's drone, risers, booms.
- `guitar.py`: the electric guitar (Karoryfer Emilyguitar, clean DI samples) and its amp,
  written here: a noise gate, a tight/mid-push pre-EQ, two 4x-oversampled asymmetric
  clipping stages, a tone stack and a 4x12-style cabinet EQ, with an optional stereo
  chorus and echo. A part runs it with `amp=dict(rig=True, gain_db=..., palm=..., ...)`
  (`gain_db` 0 is about clean, 20 crunch, 30 high gain; `palm=True` damps the strings
  for palm mutes). Double tracking: `egtr2`/`egtr3` (and `egtr_pm2`) play the same
  program with its round robins rotated, so a second take never repeats the first
  take's samples (sfizz's round-robin draw is the same on every render). In a loop, give
  the chorus a `chorus_rate` with a whole number of cycles per loop.
- `edm.py`: electronic voices (`supersaw` stacks, plucks and pads with a resonant filter
  envelope and a tempo LFO for future-bass wobble, `sub808`, a `kick_synth` layer,
  `noise_riser`, `downlifter`, `impact`) and two part options: `sweep=[(bar, hz), ...]`
  (a moving 24 dB/oct low-pass) and `pump=dict(beats=[...], depth_db, release)`
  (sidechain pumping keyed to given beats). A synth part may carry its own voice
  settings (`synth=dict(...)`).
- Other part options: `fader=[(bar, dB), ...]` moves a part's level after its processing
  (for level changes a velocity cannot make, such as a distorted guitar's);
  `reverse=[(bar, end), ...]` plays those windows of the part backwards, so the notes
  written there swell into `end`'s downbeat. A score's `mp3_quality` overrides the encode.
- `render.py`: per-part rendering with auto-calibrated levels and onset pre-roll, role
  leveling, expression lanes, loop-periodic performance drift, sends to a synthetic
  hall and a drum room, kick sidechain, lead ducking, master glue, loudness and a
  true-peak limiter, and loop export with a seam check.

## The palette: which library plays each instrument

`engine/palette.py` decides, at render time, which sample library plays each instrument.
The registry in `engine/instruments.py` is the legacy palette (VSCO 2 CE, GeneralUser GS,
the sfizz kits). The game ships the **house palette** (`HOUSE`): the sound lab's verdicts
from two rounds of blind A/B. It uses Sonatina Symphonic Orchestra 4 for the string
sections, the solo violin, oboe, celesta and the choir (and its "oohs"), Virtual Playing
Orchestra 3 for the horns, trumpets and trombones, and the legacy instruments for
everything else. A score can change an instrument for itself (`s.palette = {'taiko':
'vcsl_frame'}` in the colosseum; the Emperor's theme keeps the legacy strings, brass and
choir, the village its legacy fiddle, the Act III map an unshaped violin). Credits and licences: `docs/music-credits.md` (the soundtrack is CC BY-SA 4.0).

```bash
python3 tools/music/solo.py --list-palette                       # the candidates
python3 tools/music/solo.py title solo --bars 5 13 --out a.mp3   # an excerpt, house palette
python3 tools/music/solo.py title solo --bars 5 13 --palette lab:solo_violin=sso --why --out b.mp3
python3 tools/music/solo.py boss_emperor '*' --variant full --bars 5 17 \
    --palette lab:choir=sso_mixed --bitrate 192 --out c.mp3
MUSIC_PALETTE=lab:choir=sso_mixed python3 tools/music/build.py battle_act3   # an audition
```

- Syntax: nothing or `house` (what ships), `legacy` (the registry, no lab instruments),
  `lab:choir=vpo_mixed` (the house palette with one change; `lab:violins=legacy` puts one
  back), `lab:choir,solo_violin` (first candidate of each), `lab` (every first candidate).
- Anything but the house palette is an audition. It writes to `References/music-lab/out`,
  keeps its own stem cache (`References/music-lab/cache`), and never touches the game's
  assets or loop tables.
- Lab instruments are `kind: 'lab'` (`engine/labrender.py`). Each one plays one or more
  SFZ programs through `sfizz_render`. The programs are flattened and tweaked copies of the
  library's own (`engine/sfzlab.py`), written to `References/music-lab/sfz/`. Dynamics and
  the part's expression lane go to the program's CC1. Each stream is calibrated like the
  legacy palette (an mf note at -20 dBFS). A lab instrument keeps the seat of the part it
  replaces (pan, depth, bus, role levelling), so only the sound source changes. An
  articulation a library lacks can stay on the legacy instrument (`keep_arts`: VPO3 has no
  muted brass, so muted notes play VSCO's).
- `engine/perform.py` is the performer: an articulation state machine for solo lines
  (legato, new bows, spiccato/staccato, round robins on repeats, phrase dynamics,
  humanised entrances). `--why` prints its decision for each note. The house violin uses
  its `clean` style, with plain note changes: no finger slides, no marcato bite unless the
  score writes `^`, and no swell inside a note.
- `--bars A B` renders bars A to B-1 as a one-shot excerpt (`engine/excerpt.py`). This
  saves CPU on a shared machine.
- The lab's own programs always load their samples into memory (see `sfzrender.py` above).
- Licences: the legacy set is CC0 / free for commercial music. SSO4 is CC Sampling Plus
  (attribution; no advertising anything but the music), and VPO3's brass carries CC BY-SA
  sources. Read `docs/music-credits.md` before adopting another candidate.

## Libraries (all free for commercial music; see `docs/music-credits.md`)

| Library | License | Used for |
|---|---|---|
| Sonatina Symphonic Orchestra 4 (Mattias Westlund and contributors) | CC Sampling Plus 1.0 | string sections, solo violin, oboe, celesta, choir, oohs |
| Virtual Playing Orchestra 3 (Paul Battersby; samples by Jeff Glatt, Mattias Westlund) | CC BY-SA samples | horns, trumpets, trombones |
| VCSL (Versilian Studios) | CC0 | the colosseum's frame drum |
| VSCO-2 Community Edition (Versilian Studios) | CC0 | the rest of the orchestra |
| Virtuosity Drums | CC0 | drum kit |
| Karoryfer Growlybass | CC0 | bass guitar |
| Karoryfer Emilyguitar | CC0 | electric guitar (drafts only so far) |
| Splendid Grand Piano (AKAI) | Public domain | piano |
| GeneralUser GS (S. Christian Collins) | Free for commercial music | taiko, nylon guitar, accordion; the Emperor's choir |
