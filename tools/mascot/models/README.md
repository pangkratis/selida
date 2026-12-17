# Selida friends: canonical 3D models

The five friends (circle, square, triangle, tall one, blob) are defined once, here. Every
render, clip or sprite sheet should start from these `.blend` files, never from a fresh
script build, so the characters never drift.

## Files

| File | What it is |
| --- | --- |
| `friends.json` | The single source of truth: colours, body size and shape, face positions, arm and foot sizes, bend heights. Metres, ground at z=0, characters face -Y. |
| `friends_build.py` | Builds `blend/friend-<name>.blend` from `friends.json`. Deterministic: same JSON, same model. |
| `blend/friend-*.blend` | The saved models (Blender 5.0). Open these to animate or render. |
| `friends_render.py` | Renders the turnaround, the expression poses and the cast line-up from the saved files. |
| `friends_sheet.py` | Lays the renders out as review sheets on white and dark (Pillow only). |

Suggested place in the repo: `tools/mascot/models/` for everything above (the `.blend` files are
about 2 MB each; use Git LFS if the repo gets heavy). The app keeps using only the exported sprite
sheets in `assets/`.

## What is inside each .blend

* `RIG_<name>`, an armature with these bones:
  * `root` moves the whole friend.
  * `body` (pivot at the hips) squashes, stretches and leans. Scale Y is height.
  * `upper` bends the top half softly; the face and arms ride on it.
  * `eye.L` / `eye.R` blink (scale Y) or go wide (scale all).
  * `arm.L` / `arm.R` swing from the shoulder.
  * `foot.L` / `foot.R` hang off `root`, so a walk is just moving the feet and bobbing `body`.
* Custom properties on the rig (keyable):
  * `eyes`: 0 open dots, 1 happy arcs, 2 closed (sleepy).
  * `mouth`: 0 smile, 1 open grin, 2 small "o".
* `BODY_<name>` is the clay body. It is evenly remeshed so it can bend, weighted between `body`
  and `upper`, with Subdivision on top for renders.
* Face parts are separate named objects (`EYE_L_OPEN`, `EYE_L_SHINE`, `EYE_L_HAPPY`,
  `EYE_L_CLOSED`, `BLUSH_L`, `MOUTH_SMILE`, `MOUTH_OPEN`, `MOUTH_OPEN_TONGUE`, `MOUTH_O`, and the
  same for R), each suffixed with the friend's name (`EYE_L_OPEN_circle`) so several friends can share one scene. The `eyes` and `mouth` properties switch them.
* `LOOKDEV` collection: the canonical camera, three area lights and world. Render with these to
  keep the look identical.

Why bones and not a full skin rig: the friends are simple shapes, so two body bones give the
soft bend and squash, and limbs stay separate rounded pieces. That keeps the look clean and is
enough for walk, celebrate, hide, sleep and point. Bendy elbows or fingers would need more.

## How to tweak a character

1. Edit the friend's entry in `friends.json` (for example `color`, `eyes.z`, `body.size`).
2. Rebuild just that friend: `blender -b -P friends_build.py -- circle`
   (or `python friends_build.py circle` with the `bpy` pip module, Python 3.11).
3. Check it: `blender -b -P friends_render.py -- circle previews/`, then
   `python friends_sheet.py previews/ previews/` after rendering all five and the line-up
   (`friends_render.py -- lineup previews/`).
4. Bump `version` in `friends.json` when a change is approved, and re-export any clips that use
   that friend.

Do not edit the `.blend` by hand for shape or colour changes: the next rebuild would undo it.
Animation (actions) can live in separate files that link the friend in.

Quick reference: `eyes.x/z` place the eyes on the face (raycast onto the body); `blush.size`
is the visible pink area; `mouth.w` is half the smile width, `mouth.sag` its depth; `arms.pivot`
is the shoulder, `arms.tip` the hand end; `feet.y` moves the feet forward (negative) or back;
`bend` is the height range where the body blends from `body` to `upper`.
