# Avolites Titan Pro

Controls Avolites Titan consoles and Titan PC over the Titan WebAPI (port 4430), with **playback groups** on top of everything the standard Titan module does.

Works with Titan 14 and later (built for v19). The WebAPI needs a T2 dongle or better, or a console. It does **not** work with Titan One, T1 or Editor Keys.

## Setup

1. Enter the console's IP address. Leave the port at 4430.
2. **Status refresh** is how often the module reads which playbacks are live (default 1000 ms).
3. **Groups**: list the playbacks that should never be up together, by user number. Write each group as `Name: members` and separate groups with `;`. Ranges are allowed.

   `Looks: 37-42; Specials: 50, 51, 55`

   Mirror the Playback Groups you have on the console here.

## Playback group actions

- **Group: Fire playback exclusively**: releases the other playbacks of the group, then fires this one, in a single action. This replaces _Release all playbacks_ + _Wait_ + _Playback @ Percentage_.
  - _If this playback is already live_: leave it on, refire it from the top, or release it (toggle).
  - _Release_: only the other playbacks in this group (default), or every playback on the console (the old behaviour, without the separate wait action).
  - Release fade time / master release time, and an optional pause between release and fire.
  - Choose **Custom list…** as the group to type the members straight into the action.
- **Group: Fire next / previous playback in the group**: steps through the group, wrapping around.
- **Group: Release every playback in the group**
- **Playback: Toggle on / off**
- **Playback: Fire like a console button press**: fires through Titan's own playback logic, so a Playback Group set up on the console can release its other members by itself.

When Titan reports which playbacks are live, only the live members of a group are released. If it does not, every other member is released, which is always safe.

## Feedbacks and variables

- **Playback is live** (by user number)
- **Group: this playback is the live one**
- **Group: any playback is live**
- Variables per group: `group_<name>_active` (user number), `group_<name>_active_legend`, `group_<name>_active_count`

Buttons change as soon as you press them, and are corrected from the console at the refresh interval, so changes made on the console itself show up too.

## Presets

Each group gets a **Group: <name>** preset category: one button per playback (fire exclusively, lit green while live, labelled with the console legend), plus PREV, NEXT and OFF.

## Everything else

All actions, feedbacks and presets from the standard Titan module are included: playback @ percentage, flash, swop, release, cue lists, chases, palettes, groups, masters, timelines, timecode, programmer, blackout and more.
