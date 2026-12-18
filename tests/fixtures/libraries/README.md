Libraries in the shapes earlier SanctuaryCue versions stored them, for the migration tests (`tests/e2e.mjs`,
"library migrations"). Each must load, keep everything the person made, and come out the same if migrated twice.
Add one here whenever the library format changes.

`v1.27.json` and `v1.32.json` start from what those versions' own `freshDB()` and `migrate()` stored (run from the
tagged sources), with content added in the shapes those versions saved: scripture themes, a playlist, YouTube and
countdown items (1.27); a USB and a network camera with presets, a layout and scenes, one turning stream privacy on (1.32).

`v1.36.json` (1.37): the four screens with a chosen display number, an Alternate output with its own theme and
layers, and a Foldback with its own layout: they must come through untouched, with the four built-in outputs added.
`v1.37.json`: built-in outputs (one renamed) and two of the church's own (a pastor monitor and a lobby loop with a
custom size and a field from a later version), which must be kept exactly.
