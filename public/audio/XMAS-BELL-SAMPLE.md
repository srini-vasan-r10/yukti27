# The Christmas bell sample

`xmas-bell.ogg` (Vorbis, mono 44.1 kHz) and `xmas-bell.mp3` (LAME, mono 44.1 kHz)
are the same 0.74 second bell jingle. The ogg is served first, the mp3 is the
fallback for browsers without Vorbis (older Safari).

## Source

- File: "Soothing jingling little bells ambience.ogg"
- Source page: https://commons.wikimedia.org/wiki/File:Soothing_jingling_little_bells_ambience.ogg
- Direct file: https://upload.wikimedia.org/wikipedia/commons/9/9a/Soothing_jingling_little_bells_ambience.ogg
- Author: stephan (original upload from pdsounds.org)
- Licence: Public domain, no attribution required, commercial use allowed
  (the file page carries the public domain template: https://commons.wikimedia.org/wiki/Template:PD)

## What was done to it

One jingle was cut from the 43.8 second ambience: 1.320 s to 2.060 s of the
original, a single shake of the bells. Converted to mono, faded in over 4 ms,
faded out over 193 ms so it ends in silence (no click at either end), peak
normalised to -3.4 dBFS. Level on the site is set by a gain node at 0.3, not
baked into the file.

Nothing else was changed: no pitch shifting, no reverb, no layering.
