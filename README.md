# PF1 Lighting: Obstructions

## Project versions

| System | Source | Version |
| --- | --- | --- |
| PF1 v12 | repository root | 1.0.0-alpha.3 |

The versioned distributions are in `dist/`. Pre-release versions are marked `alpha`.


An independent add-on for Foundry VTT 14.371+, Pathfinder 1e 12 and [PF1 Lighting](https://github.com/Hamilcarbarcas/pf1-lighting) 0.3.0 or later. This build targets the 0.3.0 API and configuration sheets.

## Install

1. Back up the world before switching from PF1 Vision. Disable PF1 Vision in Manage Modules.
2. Install PF1 Lighting. Extract the **pf1-v12** ZIP into `Data/modules/pf1-lighting-obstruction/` so that folder directly contains `module.json`.
3. Restart Foundry, enable **PF1 Lighting** and **PF1 Lighting: Obstructions**, then reload connected clients. Foundry lists PF1 Lighting as a required module. Keep PF1 Vision disabled.

The **project** ZIP contains the source directory, tests, build script and the installable ZIP in `dist/`. Extract it under your Code directory for development.

## Configure an area

- In an ambient light or a token's light settings, select a preset from **Obstructions** in PF1 Lighting's preset list, or choose **Obstruction** as the type. Use the normal radius, angle, rotation, walls and activation controls. Native coloration animations such as fog can show the area without illuminating it.
- For an irregular shape, draw a Region and add the **Obstruction** behavior. Configure the Region's bottom and top elevations. Both boundaries are inclusive. Holes stay clear. Disabled behaviors have no effect.
- Edit the shared table in **Configure Settings → PF1 Lighting: Obstructions → Obstruction Presets**. Presets supply starting values. Editing a preset leaves previously placed areas unchanged.
- On a character or NPC, open **Senses → Obstruction sight**. Saving actor senses keeps temporary grants on their items.
- On an item's **Changes** tab, select the edit icon beside **Obstruction Sight**, just below **Enabled Flags**. Rules apply while the item or buff is active and obstruction sight is enabled.
- Turn on **Show light level** in PF1 Lighting or press **Alt+L**. Hover over an area or a token to see the obstruction name and any rules notes below the light level. A blank name uses the category. Overlapping areas share the chip. Players only see visible areas, and PF1 Lighting's GM-only setting applies.
- In rules notes, `{depth}` displays the configured depth in scene units. Miss chances, movement costs and penalties are reminders.

## Visibility

Limited visibility counts distance inside the area. A viewer 20 ft from a fog bank with 5 ft of visibility can see 25 ft along that line. A thinner patch may be seen through. Clear gaps and holes cost no distance. Islands of the same Region share one depth allowance. Separate areas have independent allowances. When entering or standing inside, depth starts beyond the token's outer edge.

Blocked areas stop sight on entry, including darkvision. Reduced visibility retains a percentage of a manual depth or the observer's available range. For example, 25% of darkvision 60 ft gives 15 ft of depth in darkness. Unlimited ordinary sight remains unlimited in sufficient light. **No sight cutoff** only displays the notes.

A rule can ignore specified categories, ignore them within a range, set a minimum depth, or multiply the depth. The best applicable benefit wins. Magical status, creator and a designated target can qualify a rule. A target-only exception applies to detection of that target and leaves the terrain hidden. Nonvisual detection remains with PF1 and PF1 Lighting.

## Switching from Vision

The add-on reads existing permanent rules at `system.traits.senses.obstruction`, legacy Ignore text, and earlier item and area flags. New item and light edits use the add-on's own namespace. A previous PF1 Vision world preset table supplies obstruction entries until you save the add-on's own table. The add-on does not rewrite the old table or the lighting module's presets.

Earlier Obstruction and Adjust Vision behaviors set to obstruction are read where Foundry retains the inactive module's data. For editing, recreate those behaviors as **Obstruction** and disable or remove the old behavior. Check them on a backup scene before using them in play. Lighting tiers, spells, Sightless and other PF1 Vision settings are outside this transfer. Configure those in PF1 Lighting.

## Development and checks

Use Node 24 with the development dependencies from `package.json`. Run `npm test` for the independent tests. Run `npm run test:lighting` for a separate process that imports the installed Lighting API, visibility and form code and uses the PF1 source map. It defaults to the Windows Foundry data directory. Set `FOUNDRY_DATA` to a different Data directory when needed. Foundry and PIXI objects are simulated in these checks. Run `pwsh -NoProfile -File build.ps1` to build both archives.

For a live check, give one observer Mistsight and another ordinary sight. Place a target more than 5 ft inside Fog and check both viewpoints. Toggle a Goz Mask buff, try a Region with a hole, move a token carrying fog, and switch its light back to Torch. Verify light and sight on a second client.

## Credits

The obstruction engine, controls and tests derive from PF1 Vision 3.0.0-alpha.5 and the earlier PF1 Lighting: Obstructions extension. PF1 Lighting by Hamilcarbarcas supplies the lighting model, source handling and visibility masks. This add-on is independent of the upstream author. The add-on is distributed under GPL-3.0. See LICENSE.
