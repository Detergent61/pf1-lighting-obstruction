# PF1 Lighting: Obstructions

Adds environmental obstruction presets to ambient lights and token lights, plus an Obstruction region behavior for irregular areas. Presets can set visibility depth and display rules notes without producing light.

---

## Requirements

- Pathfinder 1e 12.x on Foundry VTT 14.371 or later in v14.
- [PF1 Lighting](https://github.com/Hamilcarbarcas/pf1-lighting) 0.3.0 or later is required.
- PF1 Vision conflicts with this add-on and must be disabled.

---

## Obstruction Areas

Adds environmental obstruction presets to ambient lights and token lights, plus an Obstruction region behavior for irregular areas. Presets can set visibility depth and display rules notes without producing light.

---

## Obstruction Sight

Actor and item sight rules can ignore categories, grant a minimum depth, or alter visibility under configured conditions. Multiple areas and region holes are accounted for when determining sight.

---

## Light-Level Readout

PF1 Lighting’s light-level chip can display obstruction names and notes on hover. Its preset menu separates illumination and obstruction presets under their own headings.

---

## Creating an Obstruction

### Lights and regions

For a circular or directional area, open an ambient light or token light's configuration and choose a preset under **Obstructions**, or choose the Obstruction type. Radius, angle, walls and activation use the normal light controls; an obstruction can use a visual animation without providing illumination. The preset menu keeps **Custom** above the separate **Illumination** and **Obstructions** headings.

For an irregular area, draw a Region and add the **Obstruction** behavior. Configure its elevation, visibility and notes on the behavior. Region holes stay clear. Edit the shared starting values under **Configure Settings → PF1 Lighting: Obstructions → Obstruction Presets**; changing a preset does not rewrite areas already placed.

Built-in area presets cover fog, mist, smoke, rain, heavy rain, downpour, snow, heavy snow, sleet, hail, light through severe wind, severe storm, duststorm, snowstorm, thunderstorm, blizzard, windstorm, hurricane, tornado, Sleet Storm, Ash Storm, sandstorm, murky water, clear water, and light or heavy undergrowth. The water and sandstorm presets include rolled-depth options.

### Visibility and sight

Limited visibility measures distance **inside** an obstruction, rather than the total distance to it. For example, a viewer 20 feet from fog with 5 feet of visibility can see approximately 25 feet along a line through the fog. Clear gaps do not consume the fog's allowance. Blocked areas stop sight on entry; **No sight cutoff** leaves visibility unchanged and shows the configured notes. Reduced visibility can use a percentage of a manual depth or of an observer's available range.

On an actor, configure exceptions under **Senses → Obstruction sight**. On an active item or buff, open **Changes → Obstruction Sight**. Rules can ignore selected categories, ignore them within a range, set a minimum depth or multiply the available depth; the best applicable benefit wins. Rules can also be qualified by magical status, creator or a designated target.

Sight presets include Mistsight, Fog Vision, Mist Vision, Smoke Vision, Snow Vision, Greensight, Water Sight, Windsight, Murksight, Smog Sight, Smokesight, Firesight, Gaze of Flames, Snow Shroud, Stormwalker, Eyes of the Storm, Goz Mask, Fog-Cutting Lenses, Habit of the Winter Explorer, Rod of Spellsight, Grit Goggles, Ashen Path and Hunter's Eye. Choose custom obstructions or ignore all listed categories when needed. These presets supply sight rules; the associated abilities and their other effects remain on their PF1 items.

### Readout and existing worlds

Enable PF1 Lighting's **Show light level** setting or use **Alt+L**, then hover over an area or token to see obstruction names and notes. `{depth}` in a note displays the configured depth in scene units. Miss chances, movement costs and penalties in notes are reminders.

The add-on can read several legacy PF1 Vision obstruction settings and flags. Older region behaviors may need to be recreated as the add-on's **Obstruction** behavior for editing. See the [detailed guide](docs/previous-readme.md) for migration and visibility rules.

---

## Installation

- **PF1 v12:** version 1.0.5, source in the repository root.

To install through Foundry, open **Add-on Modules → Install Module** and paste the appropriate manifest URL:

- **PF1 v12 / Foundry 14:** `https://raw.githubusercontent.com/Detergent61/pf1-lighting-obstruction/main/module.json`

Enable the module and its required dependencies in the world. Foundry uses this manifest to check the corresponding release line for updates. Install only the distribution matching your PF1 and Foundry versions.

Existing copies installed from an older ZIP may not have update metadata. To enable updates, install the appropriate manifest or replace the module once with the matching `-foundry.zip` from [Releases](../../releases). For manual installation, shut down Foundry and ensure the extracted files are in `Data/modules/pf1-lighting-obstruction/` with `module.json` directly inside that folder.

For maintainers, see [Publishing Foundry releases](RELEASING.md) for the steps required when publishing a new version.

---

## Usage

Select an Obstructions preset in a light’s settings, or add an Obstruction behavior to a Region. Configure actor rules under **Senses → Obstruction sight** and item rules under **Changes → Obstruction Sight**. See the [detailed guide](docs/previous-readme.md) for visibility, presets, and migration from PF1 Vision.

---

## License

See [LICENSE](LICENSE) for the GNU General Public License.

---

## Credits

An add-on to [PF1 Lighting](https://github.com/Hamilcarbarcas/pf1-lighting) by Hamilcarbarcas. It relies on PF1 Lighting for the underlying illumination features.
