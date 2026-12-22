# The Christmas sleigh-bell loop

`xmas-bell-loop.mp3` is the sleigh-bell loop the committee chose. Nothing was
cut, faded, re-encoded or edited here: the file is the 96 kbps encode of the
original that the committee supplied (6.024 s, 48 kHz stereo, 73 KB).

## Source

- Title: Sleigh Bells Steady Shake Loop
- Author: Vadim_Makes_Sound (https://pixabay.com/users/vadim_makes_sound-54823268/)
- Item: Pixabay sound effect 632056
- Page: https://pixabay.com/sound-effects/sleigh-bells-steady-shake-loop-632056/
  (Pixabay blocks automated fetches, so the title and author were confirmed from
  Pixabay's own sleigh-bells listing rather than by loading the item page.)
- Licence: Pixabay Content License, free for commercial use, attribution not
  required, no permission needed. Terms: https://pixabay.com/service/license-summary/

## Why it loops cleanly

The recording starts and ends in near-silence (about 47 ms at the head and 20 ms
at the tail, with first and last samples at zero), so the seam between the end
and the start of the loop is a quiet gap rather than a click. The site loops it
in Web Audio, which repeats the decoded buffer sample-accurately.

The earlier Wikimedia Commons bell (public domain) was replaced at the
committee's request and its files and licence note were removed with it.

## The single ring

`xmas-bell-ring.mp3` (5 KB, 0.56 s, mono) is one shake cut from the loop for
the chat greeting: 1.52 s to 2.08 s of the loop, faded in over 4 ms and out
over 140 ms so it starts and ends in silence, at about -4 dBFS peak. It is
played once, on the Christmas or New Year greeting, and never loops.
