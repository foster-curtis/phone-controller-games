# Viewer

The monkey's private live view (SPEC §2, §4): the host's snapshot stream (~15–20 Hz, latest-only), interpolation of the other characters, and the monkey's client-side prediction (the same `src/shared/sim/` code the host runs). No game imports here, so it can move into `@pcg/net-client` once a second game uses live snapshots. Empty until the build plan adds it.
