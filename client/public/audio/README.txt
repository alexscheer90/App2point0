School songs: lyrics only for now.

The Songs screen shows the words of each MAC fight song and alma mater.
The words live in client/src/data/macSchoolSounds.ts (the lyrics field).

There is no playback yet, and no audio files are in this folder on purpose.
The files that used to sit here were 4 KB test tones, not music, so they were removed.

When real recordings arrive, save each one here as:
  <school>-fight.mp3
  <school>-alma.mp3
Use the same school ids as the data file (akron, ballstate, bowlinggreen,
buffalo, centralmichigan, easternmichigan, kentstate, massachusetts, miamioh,
ohio, toledo, westernmichigan).

Then add the path back to the matching entry, for example:
  audioUrl: "/audio/akron-fight.mp3"

Only add a file you have the right to use. Record where it came from and
whether permission was given. Mono, 64-96 kbps, 60-90 seconds keeps the app small.
