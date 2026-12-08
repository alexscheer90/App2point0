Fight song / alma mater audio for the Sounds sections.

Each file here is served at /audio/<name>.mp3 and is referenced by
client/src/data/macSchoolSounds.ts (audioUrl). The .mp3 files currently in this
folder are generated test tones shipped with the original scaffold - replace
them with real recordings using the existing file names and nothing else needs
to change. Ending a file with .mp3 is what matters; the player in
SchoolSoundCard reads the audioUrl straight from the data file.
