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

## Installation

- **PF1 v12:** version 1.0.5, source in the repository root.

Download the appropriate ZIP from the repository’s [Releases](../../releases) page. Shut down Foundry and extract it. Place the extracted module folder in `Data/modules`; if the archive contains files at its root, place those files inside a `Data/modules/pf1-lighting-obstruction` folder. Confirm that `Data/modules/pf1-lighting-obstruction/module.json` exists. Enable the module and its required dependencies in the world. Install only the distribution matching your PF1 and Foundry versions; both release lines use the same module ID.

These repositories are private, so Foundry cannot use an unauthenticated GitHub release URL as an automatic installation or update manifest. Download the ZIP from GitHub when updating.

---

## Usage

Select an Obstructions preset in a light’s settings, or add an Obstruction behavior to a Region. Configure actor rules under **Senses → Obstruction sight** and item rules under **Changes → Obstruction Sight**. See the [detailed guide](docs/previous-readme.md) for visibility, presets, and migration from PF1 Vision.

---

## License

See [LICENSE](LICENSE) for the GNU General Public License.

---

## Credits

An add-on to [PF1 Lighting](https://github.com/Hamilcarbarcas/pf1-lighting) by Hamilcarbarcas. It relies on PF1 Lighting for the underlying illumination features.
