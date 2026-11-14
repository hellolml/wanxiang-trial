# Combat rules verification

Run from the repository root using the installed Godot 4.7.2 binary:

```sh
/Applications/Godot.app/Contents/MacOS/Godot --headless --path game --script "$PWD/tests/combat/test_combat_rules.gd"
/Applications/Godot.app/Contents/MacOS/Godot --headless --path game --script "$PWD/tests/combat/test_guard_actor.gd"
/Applications/Godot.app/Contents/MacOS/Godot --headless --path game --script "$PWD/tests/combat/test_arena_flow.gd"
```

Each script returns exit code 0 only when all its assertions pass. The 91 rule assertions cover actual-block-only charge, targetless discharge, guard → shield → HP order, independent shield/guard resources, rolling shared resource caps, expiry, death and stale event rejection, and deterministic finite chain selection. The 16 actor assertions cover configuration-driven timings and blocking angle, idempotent discharge, broken-guard cleanup, dead input rejection, and respawn state cleanup. No renderer or input simulation is needed.

`game/data/slice_config.json` is the single balance source for this first slice. Tests use a temporary per-instance override only when reaching a cap would otherwise require unrealistic input; they do not edit the shipped data.

Scene integration must validate current blocking intent, facing, teams, collision and line of sight before invoking these rules. `select_chain` expects **aim direction**, and its optional sixth parameter is the already-visited entity ID list, including the initial conductor. It does not perform 3D raycasts. The world should process each returned conductor at most once and stop if a live-world condition invalidates a selected hop.

`on_conductor_visited(root_id)` accepts only a root ID returned from that same instance's successful `release_charge`. Roots expire after 10 seconds to bound retained state. The current slice resolves arcs immediately; longer-lived effects need an explicit revised event lifecycle.

The 43 scene integration assertions load the real main scene, including HUD signals, actors and physics geometry. They cover two-conductor damage falloff, shield feedback, invalid deployment, death with queued equipment, modal pauses, reward deduplication, conductor removal, and continuing after the completion screen without triggering it again. They control simulation ticks directly so they run headlessly without OS input automation.

## Courtyard v0.18

`test_courtyard_craft.gd` checks that the 12 new scene assets retain their opaque PBR color/normal textures after Godot import, that the relocated workshop does not overlap gallery footprints, that the main/side/merchant routes remain connected in all eight rooms, and that a real actor sweep hits the workbench collider. Run it with the same `--headless --path game --script` pattern above. It also runs against the exported PCK with `--main-pack`.

`test_floor_depth.gd`, `test_academy_navigation.gd`, `test_refined_visuals.gd` and `test_visual_motion.gd` cover floor separation, training collision/routes, imported heroes/UI/camera and movement regressions. Headless checks cannot validate GLSL compilation or art quality; `tools/capture_courtyard_craft.gd` captures the real Compatibility renderer for that review. Set `SCENE_CAPTURE_BENCH=1` to add warmed-up per-view frame timings; these are scene inspection measurements, not combat-load benchmarks.

## Open courtyard v0.19

`test_open_courtyard.gd` exercises actual player collision sweeps across all four old boundaries in every room, visible outer-wall collision, routes to events/exits, trial spawn clearance, merchant/workshop alignment, gate locking and route token deduplication, camp departure, enemy pursuit across the old boundary, and complete Tab-camera framing. It can also run against the exported PCK. `test_chapter_run.gd` now checks that combat rewards lead to exploration and that entering the north portal is required before route selection. `test_hub.gd` covers loading the existing checkpoint schema into the new map.

`tools/capture_open_courtyard.gd` records actual movement beyond the old boundaries and captures the gate/menu/overview from the runtime renderer. It freezes enemy AI for inspection and writes a scratch profile under work; its timing samples exclude PNG readback/compression and do not represent combat stress testing.
