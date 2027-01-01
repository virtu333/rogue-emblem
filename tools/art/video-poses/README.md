# Attack poses from a video

Map sprites strike in poses cut from their own standing picture (`docs/specs/combat-poses.md`).
This tool gives a sprite a set drawn for it instead, taken from a short clip of the sprite
fighting. Edric's strike to the side is the first.

    node tools/art/video-poses/build.mjs            write src/art/spriteRig/drawnPoses.json
    node tools/art/video-poses/build.mjs --check    only compare
    node tools/art/video-poses/build.mjs --sheet sheet.png    and a picture of every pose

`recipes.mjs` names the frames and what each needs. The frames it reads are in
`docs/art/sprite-candidates-2027-01-01/edric-slash/` (`start.png` is the picture the clip began
with). Run it again after the standing sprite is re-traced: its colours come from there.

## Filming another move

1. Put the sprite's source drawing on flat magenta and use it as the first and the last picture.
   Kling 4.5 at 480p (draft, 3 seconds, precision) then keeps it as pixel art, each drawing held
   for two frames, face and outfit unchanged.
2. Describe one move by the clock: wind-up, strike, hold, return. Say which way the figure faces,
   that the camera and the backdrop never change, and that there are no effects.
3. Pick six frames: `cock`, `coil` (the blow gathering), `swing`, `hit`, `follow`, `recover`.
4. Find `pitch` and `corner` by laying the standing sprite over the clip's first frame, then mark
   the blade's line in each frame. The build puts back what a clip spoils: the blade's edge, the
   dark outline the backdrop stains, a pale streak nobody asked for.

One clip is one move in one direction. A strike up, a strike down and an outfit with another
shape each need their own; an outfit in other colours only needs a line in `looks`.
